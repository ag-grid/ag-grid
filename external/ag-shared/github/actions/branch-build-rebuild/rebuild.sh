#!/usr/bin/env bash
# Rebuilds the TeamCity branch build that the Branch Builds extension made for a branch, after a push to
# that branch, so its deploy on testing.ag-grid.com shows the new commit. It also saves the PR's number,
# title and author on the build, for branch-builds.ag-grid.com to show, when they're missing or changed.
#
# Environment:
#   PRODUCT         grid, charts or studio
#   BRANCH          the branch pushed to
#   COMMIT          the commit pushed, for the build's comment
#   REPOSITORY      owner/repo, for the open PR check
#   GH_TOKEN        GitHub token that can list the repo's PRs
#   TEAMCITY_URL    e.g. https://teamcity.ag-grid.com
#   TEAMCITY_TOKEN  TeamCity access token; when empty, nothing is rebuilt
set -euo pipefail

ACTION_NAME='Branch build rebuild'
# shellcheck source=../branch-build-lib/teamcity.sh
source "$(dirname "${BASH_SOURCE[0]}")/../branch-build-lib/teamcity.sh"

# parameter <name>: prints the branch build's parameter, or nothing when it has none.
parameter() {
    jq -r --arg name "$1" '.parameters.property[]? | select(.name == $name) | .value' <<<"$branch_build_config"
}

# save_pull_request <pull request JSON>: saves the PR on the branch build where it differs. A failure only
# warns, as the rebuild matters more.
save_pull_request() {
    local key name value status problem
    for key in number title author; do
        name="pullRequest${key^}"
        value="$(jq -r --arg key "$key" '.[$key] | tostring' <<<"$1")"
        [[ "$(parameter "$name")" != "$value" ]] || continue
        # --data-raw, as --data-binary would read a file named by a title starting with @.
        if ! status="$(REQUEST_TYPE=text/plain try_request PUT "buildTypes/id:$BUILD_TYPE_ID/parameters/$name/value" --data-raw "$value")"; then
            problem="$(cat "$curl_error")"
        elif [[ "$status" != 2?? ]]; then
            problem="TeamCity answered $status: $(teamcity_message)"
        else
            echo "Saved $name on $BUILD_TYPE_ID: $value"
            continue
        fi
        echo "::warning::Couldn't save $name on $BUILD_TYPE_ID: $(command_escape "$problem")"
        return
    done
}

# The clean-up deletes the build once the branch's last PR closes, so a push after that, or one racing
# the clean-up, mustn't queue it again.
open_pulls="$(open_pull_requests)"
if [[ "$(jq length <<<"$open_pulls")" == 0 ]]; then
    echo "$BRANCH has no open PR, so its branch build, if any, isn't rebuilt"
    exit 0
fi

find_branch_build || exit 0

# Builds made on branch-builds.ag-grid.com have no PR saved. Keep the saved PR while it's open, else the oldest.
save_pull_request "$(jq -c --arg saved "$(parameter pullRequestNumber)" \
    'first(.[] | select((.number | tostring) == $saved)) // .[0]' <<<"$open_pulls")"

# A queued build fetches the branch when it starts, so it covers this push. A running one may not, but is
# left to finish its deploy, with another build queued after it.
queued="$(teamcity GET "buildQueue?locator=buildType:(id:$BUILD_TYPE_ID)&fields=build(id)")"
queued_build="$(jq -r '.build[0].id // empty' <<<"$queued")"
if [[ -n "$queued_build" ]]; then
    echo "$BUILD_TYPE_ID already has build $queued_build queued, which will build ${COMMIT:0:7} or later"
    exit 0
fi

rebuild_request="$(jq -n --arg buildType "$BUILD_TYPE_ID" --arg comment "Rebuilt for ${COMMIT:0:7}, pushed to $BRANCH" '{
    buildType: {id: $buildType},
    comment: {text: $comment}
}')"
rebuild="$(teamcity POST buildQueue -d "$rebuild_request")"
rebuild_id="$(jq -r '.id // empty' <<<"$rebuild")"
rebuild_url="$TEAMCITY_URL/viewLog.html?buildId=$rebuild_id"

# A PR closed since the check above may have a clean-up that has already looked for builds to stop, so
# this one is stopped here. A PR closed after this check has a clean-up that will find it.
open_prs="$(open_pr_count)"
if ((open_prs == 0)); then
    cancel_comment="Branch build rebuild: the PR closed while it was being queued"
    cancel "buildQueue/id:$rebuild_id" "$cancel_comment" || cancel "builds/id:$rebuild_id" "$cancel_comment" ||
        fail "Couldn't stop build $rebuild_id of $BUILD_TYPE_ID, queued as $BRANCH's PR closed, so it may deploy after the clean-up: $rebuild_url"
    echo "::notice::Stopped build $rebuild_id of $BUILD_TYPE_ID, as $BRANCH's PR closed while it was being queued: $rebuild_url"
    exit 0
fi

# Actions logs are public in ag-grid and ag-charts, so the build's address on testing.ag-grid.com isn't
# logged; the Branch Builds extension and site show it.
echo "::notice::Queued build $rebuild_id of $BUILD_TYPE_ID, the branch build of $BRANCH, for ${COMMIT:0:7}: $rebuild_url"
printf '### Branch build rebuilding\n\nQueued build [%s](%s) of `%s`, the branch build of `%s`, for `%s`.\n' \
    "$rebuild_id" "$rebuild_url" "$BUILD_TYPE_ID" "$BRANCH" "${COMMIT:0:7}" | summary
