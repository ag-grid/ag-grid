#!/usr/bin/env bash
# Deletes the TeamCity branch build that the Branch Builds extension made for a branch, and what it
# deployed to testing.ag-grid.com, once the branch has no open PR left.
#
# Environment:
#   PRODUCT         grid, charts or studio
#   BRANCH          the closed PR's head branch
#   REPOSITORY      owner/repo, for the open PR check
#   GH_TOKEN        GitHub token that can list the repo's PRs
#   TEAMCITY_URL    e.g. https://teamcity.ag-grid.com
#   TEAMCITY_TOKEN  TeamCity access token; when empty, nothing is cleaned up
#   WAIT_MINUTES    how long to wait in all for TeamCity to stop builds and run the delete build
set -euo pipefail
export LC_ALL=C

# The TeamCity build that deletes a deployPath from S3 and the build agent.
DELETE_BUILD_TYPE_ID=SourceDeleteDeployedDocs
# The same check as the TeamCity templates and the repos' deploy scripts.
DEPLOY_PATH_PATTERN="^${PRODUCT}/[A-Za-z0-9][A-Za-z0-9._-]{0,199}-[a-z0-9]{10}\$"
POLL_SECONDS=15
DEADLINE=$((SECONDS + ${WAIT_MINUTES:-45} * 60))

if [[ -z "${TEAMCITY_TOKEN:-}" ]]; then
    echo "::warning::No TeamCity token, so branch builds are not cleaned up"
    exit 0
fi

case "$PRODUCT" in
    grid | charts | studio) ;;
    *)
        echo "::error::Unknown product [$PRODUCT]: expected grid, charts or studio"
        exit 1
        ;;
esac

# Must match the extension. The hash keeps apart branch names that sanitise the same, like feature/x and
# feature-x; the 80-byte cut keeps IDs short, as TeamCity documents no maximum.
build_type_id() {
    local name hash
    name="$(printf '%s' "$BRANCH" | tr -c 'A-Za-z0-9' '_' | cut -c1-80)"
    hash="$(printf '%s' "$BRANCH" | sha256sum | cut -c1-8)"
    printf 'BranchBuild_%s_%s_%s' "$PRODUCT" "$name" "$hash"
}

# teamcity <method> <path> [curl args]: a TeamCity REST call that fails on any HTTP error.
teamcity() {
    local method="$1" path="$2"
    shift 2
    curl -sS -g --fail-with-body --max-time 30 -X "$method" \
        -H "Authorization: Bearer $TEAMCITY_TOKEN" \
        -H 'Accept: application/json' \
        -H 'Content-Type: application/json' \
        "$@" "$TEAMCITY_URL/app/rest/$path"
}

wait_or_fail() {
    if ((SECONDS >= DEADLINE)); then
        echo "::error::Gave up after ${WAIT_MINUTES:-45} minutes waiting for TeamCity: $1"
        exit 1
    fi
    sleep "$POLL_SECONDS"
}

# Another open PR from the same branch of this repo still uses the build; fork PRs cannot.
keep_if_open_pr() {
    local open_prs
    open_prs="$(gh pr list --repo "$REPOSITORY" --head "$BRANCH" --state open --json headRepository \
        --jq '[.[] | select(.headRepository.nameWithOwner == env.REPOSITORY)] | length')"
    if ((open_prs > 0)); then
        echo "$BRANCH has an open PR, so its branch build is kept"
        exit 0
    fi
}

# cancel <path>: stops a queued or running build. It may have started or finished since it was listed,
# so TeamCity refusing is only an error when the token is refused; the caller lists the builds again.
cancel() {
    local status
    status="$(curl -sS -g --max-time 30 -o /dev/null -w '%{http_code}' -X POST \
        -H "Authorization: Bearer $TEAMCITY_TOKEN" -H 'Content-Type: application/json' \
        -d "$cancel_request" "$TEAMCITY_URL/app/rest/$1")"
    case "$status" in
        2??) echo "Stopping $1" ;;
        401 | 403)
            echo "::error::TeamCity refused to stop $1 ($status)"
            exit 1
            ;;
        *) echo "TeamCity answered $status to stopping $1, so it checks again" ;;
    esac
}

keep_if_open_pr

BUILD_TYPE_ID="$(build_type_id)"
response="$(mktemp)"
trap 'rm -f "$response"' EXIT

status="$(curl -sS -g --max-time 30 -o "$response" -w '%{http_code}' \
    -H "Authorization: Bearer $TEAMCITY_TOKEN" -H 'Accept: application/json' \
    "$TEAMCITY_URL/app/rest/buildTypes/id:$BUILD_TYPE_ID?fields=id,parameters(property(name,value))")"
case "$status" in
    200) ;;
    404)
        echo "$BRANCH has no branch build ($BUILD_TYPE_ID)"
        exit 0
        ;;
    *)
        echo "::error::TeamCity answered $status for $BUILD_TYPE_ID: $(cat "$response")"
        exit 1
        ;;
esac

parameter() {
    jq -r --arg name "$1" '.parameters.property[] | select(.name == $name) | .value' "$response"
}
branch_name="$(parameter branchName)"
deploy_path="$(parameter deployPath)"

# Only delete a build that is the extension's build for this branch: branch builds made in the
# branch-builds app have their own IDs and deploy to a JIRA key.
if [[ "$branch_name" != "$BRANCH" ]]; then
    echo "::warning::$BUILD_TYPE_ID builds [$branch_name], not [$BRANCH], so it is kept"
    exit 0
fi
if ! [[ "$deploy_path" =~ $DEPLOY_PATH_PATTERN ]] || [[ "$deploy_path" == *..* ]]; then
    echo "::warning::$BUILD_TYPE_ID has deployPath [$deploy_path], not a ${PRODUCT}/ path, so it is kept"
    exit 0
fi
echo "Deleting $BUILD_TYPE_ID, deployed to testing.ag-grid.com/$deploy_path/"

# Stop the branch's builds first, so none deploys after the delete. Builds can start, finish or be queued
# meanwhile, so this repeats until there are none. Responses go into variables so set -e sees failures.
cancel_request='{"comment":"Branch build clean-up: the PR was closed","readdIntoQueue":false}'
while :; do
    queued="$(teamcity GET "buildQueue?locator=buildType:(id:$BUILD_TYPE_ID)&fields=build(id)")"
    running="$(teamcity GET "builds?locator=buildType:(id:$BUILD_TYPE_ID),running:true&fields=build(id)")"
    queued_ids="$(jq -r '.build[]?.id' <<<"$queued")"
    running_ids="$(jq -r '.build[]?.id' <<<"$running")"
    if [[ -z "$queued_ids$running_ids" ]]; then
        break
    fi
    for id in $queued_ids; do
        cancel "buildQueue/id:$id"
    done
    for id in $running_ids; do
        cancel "builds/id:$id"
    done
    wait_or_fail "the branch build to stop"
done

# Stopping the builds can take most of the wait, and the PR may have been reopened meanwhile.
keep_if_open_pr

delete_request="$(jq -n --arg buildType "$DELETE_BUILD_TYPE_ID" --arg deployPath "$deploy_path" '{
    buildType: {id: $buildType},
    comment: {text: "Branch build clean-up: the PR was closed"},
    properties: {property: [{name: "deployPath", value: $deployPath}, {name: "jira", value: ""}]}
}')"
queued_delete="$(teamcity POST buildQueue -d "$delete_request")"
delete_build="$(jq -r .id <<<"$queued_delete")"
echo "Queued delete build $delete_build: $TEAMCITY_URL/viewLog.html?buildId=$delete_build"

# The config is the only record of deployPath, so it is kept until the delete build succeeds.
while :; do
    build="$(teamcity GET "builds?locator=id:$delete_build,state:any,defaultFilter:false&fields=build(state,status)")"
    state="$(jq -r '.build[0].state // ""' <<<"$build")"
    result="$(jq -r '.build[0].status // ""' <<<"$build")"
    [[ "$state" == finished ]] && break
    wait_or_fail "delete build $delete_build"
done
if [[ "$result" != SUCCESS ]]; then
    echo "::error::Delete build $delete_build finished with $result, so $BUILD_TYPE_ID is kept to try again"
    exit 1
fi

teamcity DELETE "buildTypes/id:$BUILD_TYPE_ID" >/dev/null
echo "Deleted $BUILD_TYPE_ID"
