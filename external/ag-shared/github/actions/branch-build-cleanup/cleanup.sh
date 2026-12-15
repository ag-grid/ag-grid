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

# Workflow commands end at a line break, so a message's own breaks must be escaped.
command_escape() {
    local text="${1//'%'/%25}"
    text="${text//$'\r'/%0D}"
    printf '%s' "${text//$'\n'/%0A}"
}

# Adds its input to the run's summary. Only a delete or a failure writes one, so most runs have none.
summary() {
    if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
        cat >>"$GITHUB_STEP_SUMMARY"
    else
        cat >/dev/null
    fi
}

# fail <message> [details]: stops with an error, shown on the job and in the run's summary.
fail() {
    local message="$1" details="${2:-}"
    echo "::error::$(command_escape "$message${details:+: $details}")" >&2
    {
        printf '### Branch build clean-up failed\n\n%s\n' "$message"
        [[ -z "$details" ]] || printf '\n```text\n%s\n```\n' "$details"
    } | summary
    exit 1
}

if [[ -z "${TEAMCITY_TOKEN:-}" ]]; then
    echo "::warning::No TeamCity token, so branch builds are not cleaned up"
    exit 0
fi

case "$PRODUCT" in
    grid | charts | studio) ;;
    *) fail "Unknown product [$PRODUCT]: expected grid, charts or studio" ;;
esac

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
answer="$work/answer"
curl_error="$work/curl-error"

# Must match the extension. The hash keeps apart branch names that sanitise the same, like feature/x and
# feature-x; the 80-byte cut keeps IDs short, as TeamCity documents no maximum.
build_type_id() {
    local name hash
    name="$(printf '%s' "$BRANCH" | tr -c 'A-Za-z0-9' '_' | cut -c1-80)"
    hash="$(printf '%s' "$BRANCH" | sha256sum | cut -c1-8)"
    printf 'BranchBuild_%s_%s_%s' "$PRODUCT" "$name" "$hash"
}

# request <method> <path> [curl args]: a TeamCity REST call. Prints the HTTP status; the answer is in $answer.
request() {
    local method="$1" path="$2"
    shift 2
    curl -sS -g --max-time 30 -o "$answer" -w '%{http_code}' -X "$method" \
        -H "Authorization: Bearer $TEAMCITY_TOKEN" \
        -H 'Accept: application/json' \
        -H 'Content-Type: application/json' \
        "$@" "$TEAMCITY_URL/app/rest/$path" 2>"$curl_error" ||
        fail "Couldn't reach TeamCity for $method $path" "$(cat "$curl_error")"
}

# What TeamCity said went wrong: the messages in its JSON error, or else the answer as it is.
teamcity_message() {
    local message
    message="$(jq -r '[.errors[]?.message // empty] | join("\n")' "$answer" 2>/dev/null)" || message=''
    if [[ -z "$message" ]]; then
        message="$(head -c 2000 "$answer")"
    fi
    printf '%s' "$message"
}

# teamcity <method> <path> [curl args]: prints the answer to a TeamCity REST call, and stops on any HTTP error.
teamcity() {
    local status
    status="$(request "$@")" || exit 1
    if [[ "$status" != 2?? ]]; then
        fail "TeamCity answered $status to $1 $2" "$(teamcity_message)"
    fi
    cat "$answer"
}

wait_or_fail() {
    if ((SECONDS >= DEADLINE)); then
        fail "Gave up after ${WAIT_MINUTES:-45} minutes waiting for TeamCity: $1"
    fi
    sleep "$POLL_SECONDS"
}

# Another open PR from the same branch of this repo still uses the build; fork PRs cannot.
keep_if_open_pr() {
    local open_prs
    open_prs="$(gh pr list --repo "$REPOSITORY" --head "$BRANCH" --state open --json headRepository \
        --jq '[.[] | select(.headRepository.nameWithOwner == env.REPOSITORY)] | length' 2>"$work/gh-error")" ||
        fail "Couldn't list the open PRs from $BRANCH" "$(cat "$work/gh-error")"
    if ((open_prs > 0)); then
        echo "$BRANCH has an open PR, so its branch build is kept"
        exit 0
    fi
}

# cancel <path>: stops a queued or running build. It may have started or finished since it was listed,
# so TeamCity refusing is only an error when the token is refused; the caller lists the builds again.
cancel() {
    local status
    status="$(request POST "$1" -d "$cancel_request")" || exit 1
    case "$status" in
        2??) echo "Stopping $1" ;;
        401 | 403) fail "TeamCity refused to stop $1 ($status)" "$(teamcity_message)" ;;
        *) echo "TeamCity answered $status to stopping $1, so it checks again: $(teamcity_message)" ;;
    esac
}

keep_if_open_pr

BUILD_TYPE_ID="$(build_type_id)"

status="$(request GET "buildTypes/id:$BUILD_TYPE_ID?fields=id,parameters(property(name,value))")" || exit 1
case "$status" in
    200) config="$(cat "$answer")" ;;
    404)
        echo "$BRANCH has no branch build ($BUILD_TYPE_ID)"
        exit 0
        ;;
    *) fail "TeamCity answered $status for $BUILD_TYPE_ID" "$(teamcity_message)" ;;
esac

parameter() {
    jq -r --arg name "$1" '.parameters.property[] | select(.name == $name) | .value' <<<"$config"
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
    echo "::warning::$BUILD_TYPE_ID has a deployPath that isn't a ${PRODUCT}/ path, so it is kept"
    exit 0
fi
# Actions logs are public in ag-grid and ag-charts, so a build's address is only logged once it's gone.
echo "Deleting $BUILD_TYPE_ID"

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
delete_build_url="$TEAMCITY_URL/viewLog.html?buildId=$delete_build"
echo "Queued delete build $delete_build: $delete_build_url"

# The config is the only record of deployPath, so it is kept until the delete build succeeds.
while :; do
    build="$(teamcity GET "builds?locator=id:$delete_build,state:any,defaultFilter:false&fields=build(state,status,statusText)")"
    state="$(jq -r '.build[0].state // ""' <<<"$build")"
    result="$(jq -r '.build[0].status // ""' <<<"$build")"
    [[ "$state" == finished ]] && break
    wait_or_fail "delete build $delete_build"
done
if [[ "$result" != SUCCESS ]]; then
    reason="$(jq -r '.build[0].statusText // ""' <<<"$build")"
    message="Delete build $delete_build finished with $result${reason:+ ($reason)}, so $BUILD_TYPE_ID is kept to try again: $delete_build_url"
    succeeded="$(teamcity GET "builds?locator=buildType:(id:$BUILD_TYPE_ID),status:SUCCESS,defaultFilter:false,count:1&fields=count")"
    if [[ "$(jq -r '.count // 0' <<<"$succeeded")" == 0 ]]; then
        message+=$'\n\nNo build of the branch build ever succeeded, so it may never have deployed anything. If the delete'
        message+=' build says "Nothing deployed", delete it on https://branch-builds.ag-grid.com/ rather than re-running this job.'
    fi
    fail "$message"
fi

teamcity DELETE "buildTypes/id:$BUILD_TYPE_ID" >/dev/null
echo "::notice::Deleted $BUILD_TYPE_ID, the branch build of $BRANCH, and its deploy at testing.ag-grid.com/$deploy_path/"
printf '### Branch build deleted\n\nDeleted `%s`, the branch build of `%s`, and its deploy on testing.ag-grid.com (delete build [%s](%s)).\n' \
    "$BUILD_TYPE_ID" "$BRANCH" "$delete_build" "$delete_build_url" | summary
