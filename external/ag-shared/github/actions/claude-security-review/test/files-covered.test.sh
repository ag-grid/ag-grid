#!/usr/bin/env bash
# Checks files-covered.jq against a recorded Claude Code stream (read-stream.jsonl, paths rewritten to
# /repo): src.txt (300 lines) read from line 250, then in full, then a read of a missing file.
#
#   ./files-covered.test.sh
set -euo pipefail
cd "$(dirname "$0")"

covered() { jq -s -c --argjson scope '["src.txt","missing.txt"]' --argjson roots '["/repo/"]' --argjson lines '{"src.txt":300,"missing.txt":5}' -f ../files-covered.jq "$1"; }
fail=0
check() {
    if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected $3, got $2"; fail=1; fi
}

check 'offset read then full read covers the file; failed read does not count' "$(covered read-stream.jsonl)" '["src.txt"]'

# Only the offset read: lines 250-300 are not the whole file
head -n 2 read-stream.jsonl > /tmp/files-covered-partial.$$
check 'offset read alone does not cover the file' "$(covered /tmp/files-covered-partial.$$)" '[]'

# The same result with "→" between number and line, as the CLI shows it in its own display
sed 's/\\t/→/g' read-stream.jsonl > /tmp/files-covered-arrow.$$
check 'arrow separator is understood' "$(covered /tmp/files-covered-arrow.$$)" '["src.txt"]'

rm -f /tmp/files-covered-partial.$$ /tmp/files-covered-arrow.$$
exit $fail
