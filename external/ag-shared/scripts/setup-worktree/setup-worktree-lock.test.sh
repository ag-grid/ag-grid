#!/bin/bash
# external/ag-shared/scripts/setup-worktree/setup-worktree-lock.test.sh
# Regression tests for setup-worktree.sh waiting for other installs in its worktree. A stub yarn stands in for the
# install and records any overlap, so nothing is installed. Run by hand: bash setup-worktree-lock.test.sh
# Takes about 40 seconds; on Linux it runs every case twice, the second time with flock hidden, which is the
# perl path macOS takes.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

T=$(mktemp -d)
T=$(cd -P "$T" && pwd)
PIDS=()
cleanup() {
    ((${#PIDS[@]})) && kill "${PIDS[@]}" 2>/dev/null
    pkill -f "$T/" 2>/dev/null
    rm -rf -- "$T"
}
trap cleanup EXIT

FAILED=0
pass() { echo "ok   $*"; }
fail() {
    echo "FAIL $*"
    FAILED=1
}
expect() {
    local name=$1
    shift
    if "$@"; then pass "$name"; else fail "$name"; fi
}

# A copy of the script with a no-op preinstall, so only the stub install runs.
mkdir -p "$T/scripts" "$T/bin"
cp "$SCRIPT_DIR/setup-worktree.sh" "$T/scripts/"
printf '#!/bin/bash\n' >"$T/scripts/preinstall-worktree.sh"
chmod +x "$T/scripts/setup-worktree.sh"
SETUP="$T/scripts/setup-worktree.sh"

# The stub install takes STUB_SECONDS. It holds a directory while running, so a second one at the same time records
# an overlap; with STUB_DAEMON set it also leaves a process running, as an nx daemon would.
cat >"$T/bin/yarn" <<'EOF'
#!/bin/bash
mkdir "$STUB_STATE/running" 2>/dev/null || touch "$STUB_STATE/overlap"
echo x >>"$STUB_STATE/installs"
[[ -n "${STUB_DAEMON:-}" ]] && { sleep 60 & echo $! >"$STUB_STATE/daemon"; }
sleep "${STUB_SECONDS:-3}"
rmdir "$STUB_STATE/running" 2>/dev/null
exit 0
EOF
chmod +x "$T/bin/yarn"

REPO=0
new_repo() {
    REPO=$((REPO + 1))
    R="$T/repo$REPO"
    mkdir -p "$R"
    git -C "$R" init -q
    echo '{"name": "stub"}' >"$R/package.json"
    export STUB_STATE="$T/state$REPO"
    mkdir -p "$STUB_STATE"
}
installs() { [[ -f "$STUB_STATE/installs" ]] && wc -l <"$STUB_STATE/installs" | tr -d ' ' || echo 0; }
no_overlap() { [[ ! -e "$STUB_STATE/overlap" ]]; }
# Waits up to 10 seconds for a stub install to start; the state directory defaults to the current repo's.
wait_running() {
    local i
    for i in $(seq 50); do
        [[ -d "${1:-$STUB_STATE}/running" ]] && return 0
        sleep 0.2
    done
    return 1
}

run_cases() {
    local mode=$1 a b start out

    # 1. Two runs started together: both succeed, installs never overlap.
    new_repo
    STUB_SECONDS=3 "$SETUP" "$R" >"$T/a.log" 2>&1 &
    a=$!
    STUB_SECONDS=3 "$SETUP" "$R" >"$T/b.log" 2>&1 &
    b=$!
    wait $a && wait $b
    expect "$mode: two runs together both succeed" test $? -eq 0
    expect "$mode: two runs together do not overlap" no_overlap
    expect "$mode: two runs together both install" test "$(installs)" -eq 2
    expect "$mode: the second run says it is waiting" grep -q "Waiting for another setup-worktree.sh" "$T/a.log" "$T/b.log"

    # 2. The lock owner is killed mid-install: the next run starts at once, with no stale lock to clear.
    #    Job control gives the run its own process group, so the kill takes its install with it.
    new_repo
    set -m
    STUB_SECONDS=30 "$SETUP" "$R" >/dev/null 2>&1 &
    a=$!
    set +m
    PIDS+=($a)
    wait_running
    kill -9 -- -$a 2>/dev/null
    wait $a 2>/dev/null
    rmdir "$STUB_STATE/running" 2>/dev/null
    start=$SECONDS
    STUB_SECONDS=1 AG_SETUP_WORKTREE_WAIT_SECONDS=20 "$SETUP" "$R" >"$T/b.log" 2>&1
    expect "$mode: run after a killed owner succeeds" test $? -eq 0
    expect "$mode: run after a killed owner does not wait" test $((SECONDS - start)) -lt 5

    # 3. Timeout: the lock is held for longer than the wait allows. The run fails, says why, and installs nothing.
    new_repo
    set -m
    STUB_SECONDS=30 "$SETUP" "$R" >/dev/null 2>&1 &
    a=$!
    set +m
    PIDS+=($a)
    wait_running
    start=$SECONDS
    STUB_SECONDS=1 AG_SETUP_WORKTREE_WAIT_SECONDS=3 "$SETUP" "$R" >"$T/b.log" 2>&1
    expect "$mode: timeout fails" test $? -ne 0
    expect "$mode: timeout names what it waited for" grep -q "Another setup-worktree.sh in this worktree is still running after 3s" "$T/b.log"
    expect "$mode: timeout is honoured" test $((SECONDS - start)) -lt 8
    expect "$mode: timeout installs nothing" test "$(installs)" -eq 1
    kill -- -$a 2>/dev/null
    wait $a 2>/dev/null

    # 4. A plain install already running in the worktree (a setup hook's `yarn install`): the script waits for it.
    #    The worktree is reached through a symlink, so the match must compare real paths.
    new_repo
    ln -s "$R" "$T/link$REPO"
    (cd "$R" && STUB_SECONDS=4 exec yarn install) &
    a=$!
    wait_running
    out=$(cd "$T/link$REPO" && STUB_SECONDS=1 "$SETUP" 2>&1)
    expect "$mode: run during a plain install succeeds" test $? -eq 0
    wait $a
    expect "$mode: run during a plain install does not overlap" no_overlap
    expect "$mode: run during a plain install says it is waiting" grep -q "Waiting for an install already running" <<<"$out"

    # 5. A plain install in another worktree is not waited for.
    new_repo
    local other=$R other_state=$STUB_STATE
    new_repo
    (cd "$other" && STUB_STATE=$other_state STUB_SECONDS=6 exec yarn install) &
    a=$!
    wait_running "$other_state"
    start=$SECONDS
    STUB_SECONDS=1 "$SETUP" "$R" >"$T/b.log" 2>&1
    expect "$mode: an install in another worktree is not waited for" test $((SECONDS - start)) -lt 4
    wait $a

    # 6. A process the install leaves running does not hold the lock.
    new_repo
    STUB_DAEMON=1 STUB_SECONDS=1 "$SETUP" "$R" >/dev/null 2>&1
    start=$SECONDS
    STUB_SECONDS=1 AG_SETUP_WORKTREE_WAIT_SECONDS=10 "$SETUP" "$R" >"$T/b.log" 2>&1
    expect "$mode: a leftover daemon does not hold the lock" test $? -eq 0 -a $((SECONDS - start)) -lt 5
    kill "$(cat "$STUB_STATE/daemon")" 2>/dev/null

    # 7. An install in a worktree nested inside this one (e.g. .claude/worktrees/<name>) is not waited for.
    new_repo
    local inner="$R/.claude/worktrees/inner" inner_state="$T/state${REPO}-inner"
    mkdir -p "$inner" "$inner_state"
    git -C "$inner" init -q
    (cd "$inner" && STUB_STATE=$inner_state STUB_SECONDS=6 exec yarn install) &
    a=$!
    wait_running "$inner_state"
    start=$SECONDS
    STUB_SECONDS=1 "$SETUP" "$R" >"$T/b.log" 2>&1
    expect "$mode: an install in a nested worktree is not waited for" test $((SECONDS - start)) -lt 4
    wait $a
}

# Which command lines count as an install, through awk as the script uses it. y = must match, n = must not.
INSTALL_RE=$(sed -n "s/^INSTALL_RE='\(.*\)'$/\1/p" "$SETUP")
while IFS='|' read -r want cmd; do
    awk -v re="$INSTALL_RE" 'BEGIN { exit !(ARGV[1] ~ re) }' "$cmd" && got=y || got=n
    expect "install pattern: $want '$cmd'" test "$got" = "$want"
done <<'EOF'
y|yarn
y|yarn install --immutable
y|node /usr/local/bin/yarn install
y|node /wt/.yarn/releases/yarn-4.9.2.cjs install
y|node /wt/.yarn/releases/yarn-4.9.2.cjs
y|/opt/homebrew/bin/node /usr/local/lib/node_modules/corepack/dist/yarn.js install
y|/Users/x/.volta/bin/yarn
y|bash /tmp/stub/bin/yarn install
y|npm run bootstrap
n|yarn run postinstall
n|yarn dev
n|yarn add
n|yarn installer
n|workspaces foreach install
n|tail -f yarn.log
n|less yarn.lock
n|vim yarn.lock
n|vim yarn
n|cat yarn.lock
n|/bin/bash /x/yarn-helper.sh
n|bash -lc yarn install
n|zsh -c cd /x && yarn install
EOF

export PATH="$T/bin:$PATH"
if command -v flock >/dev/null; then
    run_cases flock
    # Hide flock: a bin directory with everything else on PATH.
    mkdir -p "$T/noflock"
    IFS=: read -ra dirs <<<"$PATH"
    for d in "${dirs[@]}"; do
        for f in "$d"/*; do
            [[ -x "$f" && "${f##*/}" != flock && ! -e "$T/noflock/${f##*/}" ]] && ln -s "$f" "$T/noflock/${f##*/}"
        done
    done
    PATH="$T/noflock" run_cases perl
else
    run_cases perl
fi

exit $FAILED
