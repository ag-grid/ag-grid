#!/usr/bin/env bash

##########################################################################################
## Decides whether this run reviews every file or only the files changed since the last complete
## review, and writes the commit to diff from as the base_sha step output (empty for a full review).
##
## REVIEW_MODE:
##   full     review every file
##   changed  review files changed since the last complete review, or every file if there is none
##   auto     changed for scheduled runs, full otherwise
##
## The last complete review is the newest successful run of this workflow on the same branch
## (GITHUB_REF_NAME) that covered every shard this run reviews. The consumer workflow's run-name
## says what a run covered:
##
##   "$RUN_NAME"                     scheduled run, every shard
##   "$RUN_NAME (full)"              manual run, every shard
##   "$RUN_NAME (changed)"           manual run, every shard
##   "$RUN_NAME (full <shard>)"      manual run of one shard: counts only for a run of that shard
##   "$RUN_NAME (changed <shard>)"
##
## A successful run means every review finished and the findings repo was updated, so nothing
## before its commit is left unreviewed. A successful changed-files run is complete too: it
## reviewed everything changed since its own base.
##
## Falls back to a full review when there is no such run, or its commit is not an ancestor of HEAD
## (e.g. after a force push). Needs the history back to the base: check out with fetch-depth: 0.
##########################################################################################

set -euo pipefail

: "${SHARDS_FILE:?}" "${PLAN_SCRIPT:?}" "${REVIEW_MODE:?}" "${GH_TOKEN:?}" "${GITHUB_REPOSITORY:?}" "${GITHUB_WORKFLOW_REF:?}" "${GITHUB_EVENT_NAME:?}" "${GITHUB_REF_NAME:?}" "${RUN_NAME:?}"

full() {
    echo "$1"
    echo "base_sha=" >> "$GITHUB_OUTPUT"
    exit 0
}

case "$REVIEW_MODE" in
    full) full "Full review: review-mode is full" ;;
    auto) [ "$GITHUB_EVENT_NAME" = schedule ] || full "Full review: not a scheduled run" ;;
    changed) ;;
    *)
        echo "::error::review-mode must be full, changed or auto, got [$REVIEW_MODE]"
        exit 1
        ;;
esac

# The run names that count as a complete review for this run
titles=$(jq -cn --arg name "$RUN_NAME" --arg shard "${SHARD_FILTER:-}" \
    '[$name, "\($name) (full)", "\($name) (changed)"] + (if $shard == "" then [] else ["\($name) (full \($shard))", "\($name) (changed \($shard))"] end)')

# owner/repo/.github/workflows/name.yml@refs/heads/branch -> name.yml
workflow_file=$(basename "${GITHUB_WORKFLOW_REF%%@*}")

base_sha=$(gh api -X GET "repos/${GITHUB_REPOSITORY}/actions/workflows/${workflow_file}/runs" \
    -f branch="$GITHUB_REF_NAME" -f status=success -F per_page=100 \
    --jq "[.workflow_runs[] | select(.display_title as \$t | ${titles} | index(\$t))][0].head_sha // empty")

if [ -z "$base_sha" ]
then
    full "Full review: no earlier complete review on ${GITHUB_REF_NAME}${SHARD_FILTER:+ covering shard ${SHARD_FILTER}}"
fi
if ! [[ "$base_sha" =~ ^[0-9a-f]{40}$ ]] || ! git merge-base --is-ancestor "$base_sha" HEAD 2> /dev/null
then
    full "Full review: the last complete review's commit ${base_sha} is not in this branch's history"
fi

# A changed shards file or planner can bring unchanged files into scope, and a changed prompt can add
# checks, which a changed-files review would never apply to unchanged files
# Compared by object ID, which needs only trees: a blob:none checkout has no old file contents to diff
changed_config=
for f in "$SHARDS_FILE" "$PLAN_SCRIPT" "$PROMPT_FILE"
do
    path=$(git ls-files --full-name -- "$f")
    if [ "$(git rev-parse -q --verify "$base_sha:$path" || true)" != "$(git rev-parse -q --verify "HEAD:$path" || true)" ]
    then
        changed_config=1
    fi
done
if [ -n "$changed_config" ]
then
    full "Full review: the shards file, review planner or review prompt changed since the last complete review"
fi

echo "Changed-files review: files changed since ${base_sha}, the commit of the last complete review"
echo "base_sha=${base_sha}" >> "$GITHUB_OUTPUT"
