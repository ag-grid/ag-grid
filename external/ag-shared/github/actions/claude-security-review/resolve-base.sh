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
## The last complete review is the newest successful run of this workflow on DEFAULT_BRANCH that
## either was scheduled or has the run name "$FULL_RUN_NAME" (a manual full review of every shard;
## the consumer workflow sets run-name so a one-shard or changed-files dispatch doesn't count).
## Its head commit is the base. A successful run means every review finished and the findings repo
## was updated, so nothing before the base is left unreviewed.
##
## Falls back to a full review when there is no such run, or its commit is not an ancestor of HEAD
## (e.g. after a force push). Needs the history back to the base: check out with fetch-depth: 0.
##########################################################################################

set -euo pipefail

: "${REVIEW_MODE:?}" "${GH_TOKEN:?}" "${GITHUB_REPOSITORY:?}" "${GITHUB_WORKFLOW_REF:?}" "${GITHUB_EVENT_NAME:?}" "${DEFAULT_BRANCH:?}" "${FULL_RUN_NAME:?}"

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

# owner/repo/.github/workflows/name.yml@refs/heads/branch -> name.yml
workflow_file=$(basename "${GITHUB_WORKFLOW_REF%%@*}")

base_sha=$(gh api "repos/${GITHUB_REPOSITORY}/actions/workflows/${workflow_file}/runs?branch=${DEFAULT_BRANCH}&status=success&per_page=100" \
    --jq "[.workflow_runs[] | select(.event == \"schedule\" or .display_title == \"${FULL_RUN_NAME}\")][0].head_sha // empty")

if [ -z "$base_sha" ]
then
    full "Full review: no earlier complete review on ${DEFAULT_BRANCH}"
fi
if ! [[ "$base_sha" =~ ^[0-9a-f]{40}$ ]] || ! git merge-base --is-ancestor "$base_sha" HEAD 2> /dev/null
then
    full "Full review: the last complete review's commit ${base_sha} is not in this branch's history"
fi

echo "Changed-files review: files changed since ${base_sha}, the commit of the last complete review"
echo "base_sha=${base_sha}" >> "$GITHUB_OUTPUT"
