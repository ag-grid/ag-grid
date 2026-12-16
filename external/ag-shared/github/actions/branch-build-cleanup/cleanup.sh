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

ACTION_NAME='Branch build clean-up'
# shellcheck source=../branch-build-lib/teamcity.sh
source "$(dirname "${BASH_SOURCE[0]}")/../branch-build-lib/teamcity.sh"

# The TeamCity build that deletes a deployPath from S3 and the build agent.
DELETE_BUILD_TYPE_ID=SourceDeleteDeployedDocs
POLL_SECONDS=15
DEADLINE=$((SECONDS + ${WAIT_MINUTES:-45} * 60))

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

find_branch_build || exit 0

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
