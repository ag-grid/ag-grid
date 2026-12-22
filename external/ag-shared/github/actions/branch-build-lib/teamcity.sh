# Shared by the branch-build actions (branch-build-cleanup and branch-build-rebuild): calling TeamCity,
# reporting failures, and finding the build the Branch Builds extension made for a branch.
#
# Source it from a script that has `set -euo pipefail` and sets:
#   ACTION_NAME     what the script does, e.g. "Branch build clean-up", for its failures
#   PRODUCT         grid, charts or studio
#   BRANCH          the branch
#   TEAMCITY_URL    e.g. https://teamcity.ag-grid.com
#   TEAMCITY_TOKEN  TeamCity access token; when empty, the script stops here with a warning
export LC_ALL=C

# The same check as the TeamCity templates and the repos' deploy scripts.
DEPLOY_PATH_PATTERN="^${PRODUCT}/[A-Za-z0-9][A-Za-z0-9._-]{0,199}-[a-z0-9]{10}\$"

# Workflow commands end at a line break, so a message's own breaks must be escaped.
command_escape() {
    local text="${1//'%'/%25}"
    text="${text//$'\r'/%0D}"
    printf '%s' "${text//$'\n'/%0A}"
}

# Adds its input to the run's summary. Only a change or a failure writes one, so most runs have none.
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
        printf '### %s failed\n\n%s\n' "$ACTION_NAME" "$message"
        [[ -z "$details" ]] || printf '\n```text\n%s\n```\n' "$details"
    } | summary
    exit 1
}

if [[ -z "${TEAMCITY_TOKEN:-}" ]]; then
    echo "::warning::$ACTION_NAME is skipped: there's no TeamCity token"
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

# try_request <method> <path> [curl args]: a TeamCity REST call, in JSON or REQUEST_TYPE. Prints the HTTP status, with
# the answer in $answer; when TeamCity can't be reached, returns 1, with curl's error in $curl_error.
try_request() {
    local method="$1" path="$2" type="${REQUEST_TYPE:-application/json}"
    shift 2
    curl -sS -g --max-time 30 -o "$answer" -w '%{http_code}' -X "$method" \
        -H "Authorization: Bearer $TEAMCITY_TOKEN" \
        -H "Accept: $type" \
        -H "Content-Type: $type" \
        "$@" "$TEAMCITY_URL/app/rest/$path" 2>"$curl_error"
}

# request <method> <path> [curl args]: as try_request, but stops when TeamCity can't be reached.
request() {
    try_request "$@" || fail "Couldn't reach TeamCity for $1 $2" "$(cat "$curl_error")"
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

# open_pull_requests: prints the branch's open PRs from this repo, oldest first, as a JSON array of
# {number, title, author}; fork PRs can't use its build. Needs REPOSITORY and GH_TOKEN.
open_pull_requests() {
    gh api -X GET "repos/$REPOSITORY/pulls" -f head="${REPOSITORY%%/*}:$BRANCH" -f state=open \
        -f sort=created -f direction=asc \
        --jq '[.[] | select(.head.repo.full_name == env.REPOSITORY) | {number, title, author: (.user.login // "")}]' \
        2>"$work/gh-error" ||
        fail "Couldn't list the open PRs from $BRANCH" "$(cat "$work/gh-error")"
}

# open_pr_count: prints how many open PRs the branch has from this repo.
open_pr_count() {
    open_pull_requests | jq length
}

# cancel <path> <comment>: stops a queued or running build. It may have started or finished meanwhile, so
# TeamCity refusing returns 1, and is only an error when the token is refused.
cancel() {
    local status cancel_request
    cancel_request="$(jq -n --arg comment "$2" '{comment: $comment, readdIntoQueue: false}')"
    status="$(request POST "$1" -d "$cancel_request")" || exit 1
    case "$status" in
        2??) echo "Stopping $1" ;;
        401 | 403) fail "TeamCity refused to stop $1 ($status)" "$(teamcity_message)" ;;
        *)
            echo "TeamCity answered $status to stopping $1: $(teamcity_message)"
            return 1
            ;;
    esac
}

# find_branch_build: sets BUILD_TYPE_ID, deploy_path and branch_build_config (its JSON) to the extension's
# build for the branch, or says why not and returns 1. A config using the ID for anything else is left alone.
find_branch_build() {
    local status branch_name
    BUILD_TYPE_ID="$(build_type_id)"
    status="$(request GET "buildTypes/id:$BUILD_TYPE_ID?fields=id,parameters(property(name,value))")" || exit 1
    case "$status" in
        200) branch_build_config="$(cat "$answer")" ;;
        404)
            echo "$BRANCH has no branch build ($BUILD_TYPE_ID)"
            return 1
            ;;
        *) fail "TeamCity answered $status for $BUILD_TYPE_ID" "$(teamcity_message)" ;;
    esac
    branch_name="$(jq -r '.parameters.property[]? | select(.name == "branchName") | .value' <<<"$branch_build_config")"
    deploy_path="$(jq -r '.parameters.property[]? | select(.name == "deployPath") | .value' <<<"$branch_build_config")"
    if [[ "$branch_name" != "$BRANCH" ]]; then
        echo "::warning::$BUILD_TYPE_ID builds [$branch_name], not [$BRANCH], so it is left alone"
        return 1
    fi
    if ! [[ "$deploy_path" =~ $DEPLOY_PATH_PATTERN ]] || [[ "$deploy_path" == *..* ]]; then
        echo "::warning::$BUILD_TYPE_ID has a deployPath that isn't a ${PRODUCT}/ path, so it is left alone"
        return 1
    fi
}
