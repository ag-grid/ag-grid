#!/usr/bin/env bash

##########################################################################################
## Runs read-only Claude security reviews over the shards in $SHARDS_FILE.
##
## plan-reviews.mjs first splits the shards into reviews small enough for one session to read in
## full (at most $CHUNK_MAX_FILES files / $CHUNK_MAX_LINES lines each, named <shard>-<n>). With
## $BASE_SHA set, only files changed since that commit are reviewed. The plan is $OUT_DIR/plan.json.
##
## For each review it writes, under $OUT_DIR:
##   <review>.json  the findings, matching findings.schema.json (only when the review succeeds)
##   status.jsonl   one {"shard", "status", "paths"} line per review, where "shard" is the review
##                  name and "paths" its files
##                  (status: ok | failed | timeout | invalid-output | incomplete | out-of-time)
##
## Each review is Claude Code in headless mode (`claude -p`) with only the Read, Grep and Glob
## tools: no shell, no edits, no network. `--bare` skips the repo's CLAUDE.md, hooks, plugins and
## MCP servers, so nothing in the reviewed repo configures or runs inside the review.
##
## Up to $PARALLEL_SHARDS reviews run at once. Each mostly waits on the Anthropic API, so this cuts
## the run to roughly the slowest reviews rather than the sum of all of them.
##
## A review that the API rate-limits (429) or reports overloaded (529) is retried up to
## $RATE_LIMIT_RETRIES times, waiting $RATE_LIMIT_BACKOFF_SECONDS, then twice that, and so on
## (plus up to 30s of jitter so retrying reviews don't line up again).
##
## All reviews share a budget of $REVIEW_BUDGET_MINUTES, so the job still has time to report what
## finished before it hits its own timeout. Each review gets at most $SHARD_TIMEOUT_MINUTES or what
## is left of the budget, and reviews with less than 5 minutes left are not started (out-of-time).
##
## Nothing Claude produces is printed: the repo may be public, and so is this log. stdout and
## stderr go to files under $OUT_DIR, and only file paths, counts, costs and canned error
## classifications reach the log.
##
## Exits non-zero only for configuration errors. Failed reviews are listed in the
## failed_shards step output so the report still runs and the action fails afterwards.
##########################################################################################

set -euo pipefail

: "${SHARDS_FILE:?}" "${PROMPT_FILE:?}" "${SCHEMA_FILE:?}" "${OUT_DIR:?}" "${CLAUDE_HOME:?}" "${MODEL:?}" "${PLAN_SCRIPT:?}"

for f in "$SHARDS_FILE" "$PROMPT_FILE" "$SCHEMA_FILE" "$PLAN_SCRIPT"
do
    if [ ! -f "$f" ]
    then
        echo "::error::File not found: $f"
        exit 1
    fi
done

mkdir -p "$OUT_DIR" "$CLAUDE_HOME"
: > "$OUT_DIR/status.jsonl"

SHARD_BUDGET_USD=${SHARD_BUDGET_USD:-25}
if ! [[ "$SHARD_BUDGET_USD" =~ ^[0-9]+(\.[0-9]+)?$ ]]
then
    echo "::error::SHARD_BUDGET_USD must be a number of US dollars, got [$SHARD_BUDGET_USD]"
    exit 1
fi

SHARD_TIMEOUT_MINUTES=${SHARD_TIMEOUT_MINUTES:-45}
REVIEW_BUDGET_MINUTES=${REVIEW_BUDGET_MINUTES:-300}
PARALLEL_SHARDS=${PARALLEL_SHARDS:-3}
RATE_LIMIT_RETRIES=${RATE_LIMIT_RETRIES:-3}
RATE_LIMIT_BACKOFF_SECONDS=${RATE_LIMIT_BACKOFF_SECONDS:-60}
# Written by load-known-issues.mjs when a findings repo is configured; absent otherwise
KNOWN_ISSUES_FILE=${KNOWN_ISSUES_FILE:-$OUT_DIR/known-issues.json}
MIN_SHARD_MINUTES=5

# A zero, negative or non-numeric value would hang the scheduler or break the time budget
for setting in SHARD_TIMEOUT_MINUTES REVIEW_BUDGET_MINUTES PARALLEL_SHARDS
do
    if ! [[ "${!setting}" =~ ^[1-9][0-9]*$ ]]
    then
        echo "::error::$setting must be a positive integer, got [${!setting}]"
        exit 1
    fi
done
for setting in RATE_LIMIT_RETRIES RATE_LIMIT_BACKOFF_SECONDS
do
    if ! [[ "${!setting}" =~ ^[0-9]+$ ]]
    then
        echo "::error::$setting must be a non-negative integer, got [${!setting}]"
        exit 1
    fi
done

PLAN="$OUT_DIR/plan.json"
node "$PLAN_SCRIPT" > "$PLAN"
if [ -n "${BASE_SHA:-}" ]
then
    echo "Reviewing files changed since ${BASE_SHA}: $(jq -r '"\(.totalFiles) files in \(.reviews | length) reviews"' "$PLAN")"
else
    echo "Reviewing every file in scope: $(jq -r '"\(.totalFiles) files in \(.reviews | length) reviews"' "$PLAN")"
fi
REVIEW_NAMES=$(jq -r '.reviews[].name' "$PLAN")
if [ -z "$REVIEW_NAMES" ]
then
    echo "failed_shards=" >> "$GITHUB_OUTPUT"
    exit 0
fi

CONTEXT=$(jq -r '.context // ""' "$SHARDS_FILE")

FILES_COVERED_JQ="$(dirname "$0")/files-covered.jq"
# The repository root as Claude may write it in absolute paths, with and without symlinks resolved
REPO_ROOTS=$(jq -cn --arg a "$PWD/" --arg b "$(pwd -P)/" '[$a, $b] | unique')

READ_ONLY_TOOLS=Read,Grep,Glob
# The read tools can open any path, not only the checkout. Deny the places that hold secrets or other
# reviews' data, in case reviewed code carries a prompt injection: process environments (the API key),
# home directory dotfiles, system directories, and this run's prompts, findings and known issues.
# Read rules apply to Grep and Glob too. Paths are absolute, written with a leading // as the rules need.
DENIED_READS=(
    'Read(//proc/**)'
    'Read(//sys/**)'
    'Read(//etc/**)'
    'Read(//root/**)'
    'Read(//var/**)'
    'Read(//run/**)'
    'Read(//tmp/**)'
    'Read(~/.*)'
    'Read(~/.*/**)'
    "Read(/${OUT_DIR}/**)"
    "Read(/${CLAUDE_HOME}/**)"
)
if [ -n "${RUNNER_TEMP:-}" ]
then
    DENIED_READS+=("Read(/${RUNNER_TEMP}/**)")
fi
DENIED_READS_LIST=$(IFS=,; echo "${DENIED_READS[*]}")
CLAUDE_ARGS=(
    -p
    --bare
    --model "$MODEL"
    --tools "$READ_ONLY_TOOLS"
    --allowedTools "$READ_ONLY_TOOLS"
    --disallowedTools "$DENIED_READS_LIST"
    --permission-mode dontAsk
    --strict-mcp-config
    --no-session-persistence
    --effort "${EFFORT:-xhigh}"
    --max-budget-usd "$SHARD_BUDGET_USD"
    # stream-json, so the runner can count the files Claude actually read (see review_part)
    --output-format stream-json
    --verbose
    --json-schema "$(jq -c . "$SCHEMA_FILE")"
)

# Each review writes its own status file, since reviews finish in any order. They are combined into
# status.jsonl in plan order at the end.
record_status() {
    jq -cn --arg shard "$1" --arg status "$2" --argjson paths "$3" '{shard: $shard, status: $status, paths: $paths}' > "$OUT_DIR/$1.status.json"
}

# The HTTP status of the API error that ended a run, or empty. Read from the CLI's JSON result,
# never printed beyond the number.
api_error_status() { jq -r '.api_error_status // empty | tostring' "$1" 2> /dev/null || true; }

# The tracked issues on a review's files (see load-known-issues.mjs), for the prompt's "Known issues"
# section: open ones need a verdict, "wont do" ones must not be reported again
# Numbers of the open known issues on a review's files: the review must return a verdict for each
open_issue_numbers() {
    if [ -s "$KNOWN_ISSUES_FILE" ]
    then
        jq -c --argjson files "$1" '[.[] | select(.state == "open" and (.wontDo | not) and (.file as $f | any($files[]; . == $f))) | .number]' "$KNOWN_ISSUES_FILE"
    else
        echo '[]'
    fi
}

known_issues_section() {
    local list='def entry: "- #\(.number): \(.category) in `\(.file)`, `\(.symbol)`" + (if (.sink // "") != "" then ", at `\(.sink)`" else "" end) + ": \(.title)" + (if (.description // "") != "" then "\n  What it is: \(.description | gsub("\n"; " "))" else "" end);
        [.[] | select(.file as $f | any($files[]; . == $f))]'
    local open accepted
    open=$(jq -r --argjson files "$1" "$list"' | .[] | select(.state == "open" and (.wontDo | not)) | entry' "$KNOWN_ISSUES_FILE")
    accepted=$(jq -r --argjson files "$1" "$list"' | .[] | select(.wontDo) | entry' "$KNOWN_ISSUES_FILE")
    if [ -n "$open" ]
    then
        echo
        echo "## Known issues: open"
        echo
        echo "Return a \`known_issues\` verdict for each of these:"
        echo
        echo "$open"
    fi
    if [ -n "$accepted" ]
    then
        echo
        echo "## Known issues: accepted"
        echo
        echo "The team has accepted these. Do not report them again:"
        echo
        echo "$accepted"
    fi
}

# Runs one review. Runs in the background, so it reports only through its status file.
review_part() {
    local name=$1 review focus files_json file_count prompt_file output_file result_file stream_file log_file remaining shard_minutes start exit_code duration api_status subtype
    local attempt=0 delay files_read missing_verdicts line_counts

    review=$(jq -c --arg name "$name" '.reviews[] | select(.name == $name)' "$PLAN")
    focus=$(jq -r '.focus' <<< "$review")
    files_json=$(jq -c '.files' <<< "$review")
    file_count=$(jq 'length' <<< "$files_json")
    # Lines per file: listed in the prompt so a long file is read to its end, and used for the coverage check
    line_counts=$(jq -r '.[]' <<< "$files_json" | while IFS= read -r f; do printf '%s\t%s\n' "$f" "$(awk 'END { print NR }' "$f" 2> /dev/null || echo 0)"; done | jq -Rn '[inputs | split("\t") | {key: .[0], value: (.[1] | tonumber)}] | from_entries')

    prompt_file="$OUT_DIR/$name.prompt.md"
    output_file="$OUT_DIR/$name.json"
    result_file="$OUT_DIR/$name.result.json"
    stream_file="$OUT_DIR/$name.stream.jsonl"
    log_file="$OUT_DIR/$name.log"

    {
        cat "$PROMPT_FILE"
        echo
        echo "## Product context"
        echo
        echo "$CONTEXT"
        echo
        echo "## Scope for this review"
        echo
        echo "Review these ${file_count} files (relative to the repository root, which is your working directory). Read every line of every one of them:"
        echo
        jq -r --argjson lines "$line_counts" '.[] | "- `\(.)` (\($lines[.] // 0) lines)"' <<< "$files_json"
        if [ -n "$focus" ]
        then
            echo
            echo "Additional focus for this area: $focus"
        fi
        if [ -s "$KNOWN_ISSUES_FILE" ]
        then
            known_issues_section "$files_json"
        fi
    } > "$prompt_file"

    remaining=$(( REVIEW_BUDGET_MINUTES - SECONDS / 60 ))
    if [ "$remaining" -lt "$MIN_SHARD_MINUTES" ]
    then
        echo "::error::Review [$name] not started: the ${REVIEW_BUDGET_MINUTES}-minute review budget is used up"
        record_status "$name" out-of-time "$files_json"
        return
    fi

    echo "Reviewing [$name]: ${file_count} files, $(jq -r 'first' <<< "$files_json") to $(jq -r 'last' <<< "$files_json")"
    start=$SECONDS
    # Own config directory per review, so concurrent sessions don't share state
    mkdir -p "$CLAUDE_HOME/$name"

    while true
    do
        remaining=$(( REVIEW_BUDGET_MINUTES - SECONDS / 60 ))
        shard_minutes=$(( remaining < SHARD_TIMEOUT_MINUTES ? remaining : SHARD_TIMEOUT_MINUTES ))

        set +e
        # SIGTERM at the limit, SIGKILL 30s later if Claude hasn't exited
        rm -f "$result_file"
        CLAUDE_CONFIG_DIR="$CLAUDE_HOME/$name" timeout --kill-after=30 "$(( shard_minutes * 60 ))" \
            claude "${CLAUDE_ARGS[@]}" \
            < "$prompt_file" > "$stream_file" 2> "$log_file"
        exit_code=$?
        # The last line of the stream is the result, the same object --output-format json gives
        jq -c 'select(.type == "result")' "$stream_file" 2> /dev/null | tail -n 1 > "$result_file" || true
        set -e

        api_status=$(api_error_status "$result_file")

        # Retry only a rate limit or overload, and only while the retry still leaves a usable slot in the budget
        if [ "$exit_code" -ne 0 ] && [ "$exit_code" -ne 124 ] && [ "$exit_code" -ne 137 ] \
            && { [ "$api_status" = 429 ] || [ "$api_status" = 529 ]; } \
            && [ "$attempt" -lt "$RATE_LIMIT_RETRIES" ]
        then
            delay=$(( RATE_LIMIT_BACKOFF_SECONDS * (1 << attempt) + RANDOM % 30 ))
            if [ $(( REVIEW_BUDGET_MINUTES - (SECONDS + delay) / 60 )) -ge "$MIN_SHARD_MINUTES" ]
            then
                attempt=$(( attempt + 1 ))
                echo "::warning::Review [$name] got API status ${api_status} - retrying in ${delay}s (retry ${attempt} of ${RATE_LIMIT_RETRIES})"
                sleep "$delay"
                continue
            fi
        fi
        break
    done

    duration=$(( (SECONDS - start) / 60 ))

    # 124: stopped at the limit; 137: killed after ignoring the stop
    if [ "$exit_code" -eq 124 ] || [ "$exit_code" -eq 137 ]
    then
        echo "::error::Review [$name] timed out after ${shard_minutes} minutes"
        record_status "$name" timeout "$files_json"
        return
    fi

    # The result's subtype is a fixed CLI value (success, error_max_turns...), so it is safe to print
    subtype=$(jq -r '.subtype // empty' "$result_file" 2> /dev/null || true)
    if ! [[ "$subtype" =~ ^[a-z_]+$ ]]
    then
        subtype=unknown
    fi
    # An API error also reports subtype "success"; only other subtypes say anything
    if [ "$subtype" = success ]
    then
        subtype=
    else
        subtype=" (${subtype})"
    fi

    # Not `.is_error // true`: jq's // treats false as missing. A missing or unreadable result is a failure.
    if [ "$exit_code" -ne 0 ] || [ "$(jq -r '.is_error' "$result_file" 2> /dev/null)" != false ]
    then
        echo "::error::Review [$name] failed: Claude exited with code ${exit_code} after ${duration}m${subtype}"
        case "$api_status" in
            401 | 403)
                echo "::error::Review [$name]: authentication failure - the ANTHROPIC_API_KEY secret is likely invalid or revoked"
                ;;
            429 | 529)
                echo "::error::Review [$name]: the Anthropic API was still rate limited or overloaded (${api_status}) after ${attempt} retries"
                ;;
            '')
                ;;
            *)
                echo "::error::Review [$name]: the Anthropic API returned status ${api_status}"
                ;;
        esac
        record_status "$name" failed "$files_json"
    elif ! jq -e '.structured_output.findings | type == "array"' "$result_file" > /dev/null 2>&1
    then
        echo "::error::Review [$name] produced output that does not match the findings schema"
        record_status "$name" invalid-output "$files_json"
    else
        jq '.structured_output' "$result_file" > "$output_file"
        # Counts and cost are numbers, safe to print, and show how much of its scope the review read
        # Planned files read in full (files-covered.jq): the returned line numbers must cover every line,
        # so a failed read, or only the first page of a long file, doesn't count
        covered=$(jq -s --argjson scope "$files_json" --argjson roots "$REPO_ROOTS" --argjson lines "$line_counts" -f "$FILES_COVERED_JQ" "$stream_file" 2> /dev/null || echo '[]')
        files_read=$(jq 'length' <<< "$covered" 2> /dev/null || echo 0)
        echo "Review [$name] completed in ${duration}m: read ${files_read} of ${file_count} files, $(jq -r '"\(.num_turns // "?") turns, $\(.total_cost_usd // 0 | . * 100 | round / 100)"' "$result_file")"
        # A review that skipped files must not count as complete: the run would become the base of
        # the next changed-files review, and the unread files would not be reviewed again until they change
        # Likewise one without a verdict for each open issue it was given: that issue would go unjudged
        missing_verdicts=$(jq --argjson expected "$(open_issue_numbers "$files_json")" '[.known_issues[]?.issue] as $got | $expected - $got | length' "$output_file")
        if [ "$files_read" -lt "$file_count" ]
        then
            echo "::error::Review [$name] read only ${files_read} of ${file_count} files in full - treating it as incomplete"
            # Paths only, which are public in the repo: no findings
            jq -r --argjson covered "$covered" '(. - $covered)[] | "  Not read in full: \(.)"' <<< "$files_json" 2> /dev/null || true
            record_status "$name" incomplete "$files_json"
        elif [ "$missing_verdicts" -gt 0 ]
        then
            echo "::error::Review [$name] gave no verdict for ${missing_verdicts} open known issues - treating it as incomplete"
            record_status "$name" incomplete "$files_json"
        else
            record_status "$name" ok "$files_json"
        fi
    fi
}

while IFS= read -r name
do
    # Wait for a free slot
    while [ "$(jobs -rp | wc -l)" -ge "$PARALLEL_SHARDS" ]
    do
        wait -n || true
    done
    review_part "$name" < /dev/null &
done <<< "$REVIEW_NAMES"
wait

FAILED=()
while IFS= read -r name
do
    status_file="$OUT_DIR/$name.status.json"
    if [ ! -f "$status_file" ]
    then
        # The review's subshell died before recording a result
        echo "::error::Review [$name] ended without a result"
        record_status "$name" failed '[]'
    fi
    cat "$status_file" >> "$OUT_DIR/status.jsonl"
    if [ "$(jq -r .status "$status_file")" != ok ]
    then
        FAILED+=("$name")
    fi
done <<< "$REVIEW_NAMES"

echo "failed_shards=${FAILED[*]:-}" >> "$GITHUB_OUTPUT"
