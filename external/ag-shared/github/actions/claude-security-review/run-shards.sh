#!/usr/bin/env bash

##########################################################################################
## Runs one read-only Claude security review per shard in $SHARDS_FILE.
##
## For each shard it writes, under $OUT_DIR:
##   <shard>.json   the findings, matching findings.schema.json (only when the review succeeds)
##   status.jsonl   one {"shard", "status", "paths"} line per shard
##                  (status: ok | failed | timeout | invalid-output | out-of-time)
##
## Each review is Claude Code in headless mode (`claude -p`) with only the Read, Grep and Glob
## tools: no shell, no edits, no network. `--bare` skips the repo's CLAUDE.md, hooks, plugins and
## MCP servers, so nothing in the reviewed repo configures or runs inside the review.
##
## Up to $PARALLEL_SHARDS shards run at once. Each review mostly waits on the Anthropic API, so
## this cuts the run to roughly the slowest shards rather than the sum of all of them.
##
## A shard that the API rate-limits (429) or reports overloaded (529) is retried up to
## $RATE_LIMIT_RETRIES times, waiting $RATE_LIMIT_BACKOFF_SECONDS, then twice that, and so on
## (plus up to 30s of jitter so retrying shards don't line up again).
##
## All shards share a budget of $REVIEW_BUDGET_MINUTES, so the job still has time to report what
## finished before it hits its own timeout. Each shard gets at most $SHARD_TIMEOUT_MINUTES or what
## is left of the budget, and shards with less than 5 minutes left are not started (out-of-time).
##
## Nothing Claude produces is printed: the repo may be public, and so is this log. stdout and
## stderr go to files under $OUT_DIR, and on failure only a canned classification is printed.
##
## Exits non-zero only for configuration errors. Failed shards are listed in the
## failed_shards step output so the report still runs and the action fails afterwards.
##########################################################################################

set -euo pipefail

: "${SHARDS_FILE:?}" "${PROMPT_FILE:?}" "${SCHEMA_FILE:?}" "${OUT_DIR:?}" "${CLAUDE_HOME:?}" "${MODEL:?}"

for f in "$SHARDS_FILE" "$PROMPT_FILE" "$SCHEMA_FILE"
do
    if [ ! -f "$f" ]
    then
        echo "::error::File not found: $f"
        exit 1
    fi
done

mkdir -p "$OUT_DIR" "$CLAUDE_HOME"
: > "$OUT_DIR/status.jsonl"

CONTEXT=$(jq -r '.context // ""' "$SHARDS_FILE")
SHARD_NAMES=$(jq -r '.shards[].name' "$SHARDS_FILE")

if [ -n "${SHARD_FILTER:-}" ] && ! grep -qxF "$SHARD_FILTER" <<< "$SHARD_NAMES"
then
    echo "::error::No shard named [$SHARD_FILTER] in $SHARDS_FILE. Shards: $(echo $SHARD_NAMES)"
    exit 1
fi

SHARD_BUDGET_USD=${SHARD_BUDGET_USD:-25}
if ! [[ "$SHARD_BUDGET_USD" =~ ^[0-9]+(\.[0-9]+)?$ ]]
then
    echo "::error::SHARD_BUDGET_USD must be a number of US dollars, got [$SHARD_BUDGET_USD]"
    exit 1
fi

READ_ONLY_TOOLS=Read,Grep,Glob
CLAUDE_ARGS=(
    -p
    --bare
    --model "$MODEL"
    --tools "$READ_ONLY_TOOLS"
    --allowedTools "$READ_ONLY_TOOLS"
    --permission-mode dontAsk
    --strict-mcp-config
    --no-session-persistence
    --effort "${EFFORT:-xhigh}"
    --max-budget-usd "$SHARD_BUDGET_USD"
    # stream-json, so the runner can count the files Claude actually read (see review_shard)
    --output-format stream-json
    --verbose
    --json-schema "$(jq -c . "$SCHEMA_FILE")"
)

# Each shard writes its own status file, since shards finish in any order. They are combined into
# status.jsonl in shard order at the end.
record_status() {
    jq -cn --arg shard "$1" --arg status "$2" --argjson paths "$3" '{shard: $shard, status: $status, paths: $paths}' > "$OUT_DIR/$1.status.json"
}

SHARD_TIMEOUT_MINUTES=${SHARD_TIMEOUT_MINUTES:-45}
REVIEW_BUDGET_MINUTES=${REVIEW_BUDGET_MINUTES:-300}
PARALLEL_SHARDS=${PARALLEL_SHARDS:-2}
RATE_LIMIT_RETRIES=${RATE_LIMIT_RETRIES:-3}
RATE_LIMIT_BACKOFF_SECONDS=${RATE_LIMIT_BACKOFF_SECONDS:-60}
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

# The HTTP status of the API error that ended a run, or empty. Read from the CLI's JSON result,
# never printed beyond the number.
api_error_status() { jq -r '.api_error_status // empty | tostring' "$1" 2> /dev/null || true; }

# Reviews one shard. Runs in the background, so it reports only through its status file.
review_shard() {
    local name=$1 shard focus p paths paths_json prompt_file output_file result_file stream_file log_file remaining shard_minutes start exit_code duration api_status subtype
    local attempt=0 delay files_read

    shard=$(jq -c --arg name "$name" '.shards[] | select(.name == $name)' "$SHARDS_FILE")
    focus=$(jq -r '.focus // ""' <<< "$shard")

    # Only review paths that exist on this branch
    paths=()
    while IFS= read -r p
    do
        if [ -e "$p" ]
        then
            paths+=("$p")
        else
            echo "::warning::Shard [$name]: path $p does not exist - skipping it"
        fi
    done < <(jq -r '.paths[]' <<< "$shard")

    if [ "${#paths[@]}" -eq 0 ]
    then
        echo "::error::Shard [$name] has no existing paths"
        record_status "$name" failed '[]'
        return
    fi
    paths_json=$(printf '%s\n' "${paths[@]}" | jq -R . | jq -cs .)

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
        echo "Review only these paths (relative to the repository root, which is your working directory):"
        echo
        printf -- '- `%s`\n' "${paths[@]}"
        if [ -n "$focus" ]
        then
            echo
            echo "Additional focus for this area: $focus"
        fi
    } > "$prompt_file"

    remaining=$(( REVIEW_BUDGET_MINUTES - SECONDS / 60 ))
    if [ "$remaining" -lt "$MIN_SHARD_MINUTES" ]
    then
        echo "::error::Shard [$name] not started: the ${REVIEW_BUDGET_MINUTES}-minute review budget is used up"
        record_status "$name" out-of-time "$paths_json"
        return
    fi

    echo "Reviewing shard [$name]: ${paths[*]}"
    start=$SECONDS
    # Own config directory per shard, so concurrent sessions don't share state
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
                echo "::warning::Shard [$name] got API status ${api_status} - retrying in ${delay}s (retry ${attempt} of ${RATE_LIMIT_RETRIES})"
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
        echo "::error::Shard [$name] timed out after ${shard_minutes} minutes"
        record_status "$name" timeout "$paths_json"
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
        echo "::error::Shard [$name] failed: Claude exited with code ${exit_code} after ${duration}m${subtype}"
        case "$api_status" in
            401 | 403)
                echo "::error::Shard [$name]: authentication failure - the ANTHROPIC_API_KEY secret is likely invalid or revoked"
                ;;
            429 | 529)
                echo "::error::Shard [$name]: the Anthropic API was still rate limited or overloaded (${api_status}) after ${attempt} retries"
                ;;
            '')
                ;;
            *)
                echo "::error::Shard [$name]: the Anthropic API returned status ${api_status}"
                ;;
        esac
        record_status "$name" failed "$paths_json"
    elif ! jq -e '.structured_output.findings | type == "array"' "$result_file" > /dev/null 2>&1
    then
        echo "::error::Shard [$name] produced output that does not match the findings schema"
        record_status "$name" invalid-output "$paths_json"
    else
        jq '.structured_output' "$result_file" > "$output_file"
        # Counts and cost are numbers, safe to print, and show how much reviewing the shard did
        files_read=$(jq -r 'select(.type == "assistant") | .message.content[]? | select(.type == "tool_use" and .name == "Read") | .input.file_path' "$stream_file" 2> /dev/null | sort -u | wc -l | tr -d ' ')
        echo "Shard [$name] completed in ${duration}m: ${files_read} files read, $(jq -r '"\(.num_turns // "?") turns, $\(.total_cost_usd // 0 | . * 100 | round / 100)"' "$result_file")"
        record_status "$name" ok "$paths_json"
    fi
}

while IFS= read -r name
do
    if [ -n "${SHARD_FILTER:-}" ] && [ "$name" != "$SHARD_FILTER" ]
    then
        continue
    fi
    # Wait for a free slot
    while [ "$(jobs -rp | wc -l)" -ge "$PARALLEL_SHARDS" ]
    do
        wait -n || true
    done
    review_shard "$name" < /dev/null &
done <<< "$SHARD_NAMES"
wait

FAILED=()
while IFS= read -r name
do
    status_file="$OUT_DIR/$name.status.json"
    if [ -n "${SHARD_FILTER:-}" ] && [ "$name" != "$SHARD_FILTER" ]
    then
        continue
    fi
    if [ ! -f "$status_file" ]
    then
        # The shard's subshell died before recording a result
        echo "::error::Shard [$name] ended without a result"
        record_status "$name" failed '[]'
    fi
    cat "$status_file" >> "$OUT_DIR/status.jsonl"
    if [ "$(jq -r .status "$status_file")" != ok ]
    then
        FAILED+=("$name")
    fi
done <<< "$SHARD_NAMES"

echo "failed_shards=${FAILED[*]:-}" >> "$GITHUB_OUTPUT"
