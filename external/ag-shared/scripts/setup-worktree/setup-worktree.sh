#!/bin/bash
# external/ag-shared/scripts/setup-worktree/setup-worktree.sh
#
# Install dependencies in a new git worktree, the fast way when possible.
#
# Usage: setup-worktree.sh [worktree-path]   (defaults to the current directory)
#
# Called by claude-worktree-create.sh and Cursor's worktree setup, and by hand
# after a manual `git worktree add`. Strategy:
#   0. Wait until no other install is writing this worktree's node_modules
#      (see below).
#   1. Run preinstall-worktree.sh — it fixes external symlinks, COW-clones
#      node_modules, .nx cache, and plugins/*/dist, and writes
#      node_modules/.ag-worktree-fast-path-ok when the COW'd state is
#      equivalent to a full `yarn install`. The post-checkout git hook has
#      usually done this already; running it again is a quick no-op.
#   2. If the marker is present → skip `yarn install` and just run the
#      postinstall chain with AG_WORKTREE_FAST_PATH=1. Expensive steps
#      (patches, plugin-build, nx daemon reset) self-skip via that env
#      var; cheap idempotent steps (git hooks, setup-prompts) still run.
#      Future postinstall steps run by default unless explicitly gated.
#   3. If the marker is missing → fall back to a full install, with
#      AG_PREINSTALL_ACTIVE=1 so preinstall-worktree.sh does not run twice:
#      `npm run bootstrap` where the repo defines it (ag-grid, ag-studio), since
#      it sets the AG registry and only runs approved install scripts, otherwise
#      `yarn install`, offline first.
#
# Exits non-zero when the install or postinstall fails, or another install here
# outlasts the wait, so callers do not report a worktree ready without them.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${1:-$PWD}" && pwd)"

log() { echo "[setup-worktree] $*"; }

if [[ ! -f "$REPO_ROOT/package.json" ]]; then
    log "ERROR: no package.json in ${REPO_ROOT}" >&2
    exit 1
fi

export AG_SKIP_NATIVE_DEP_VERSION_CHECK=1

cd "$REPO_ROOT"

# Two installs writing one node_modules at once break each other (ENOENT in yarn's link step), so wait for any
# other here, for at most AG_SETUP_WORKTREE_WAIT_SECONDS. An install that starts after this one is not caught.
WAIT_SECONDS=${AG_SETUP_WORKTREE_WAIT_SECONDS:-1200}
WAIT_DEADLINE=$((SECONDS + WAIT_SECONDS))
REPO_REAL=$(pwd -P)
# A bare `yarn`, `yarn install` or `npm run bootstrap`, run directly or by node, bash or sh; the yarn file is
# `yarn`, `yarn.js`, `yarn.cjs` or `yarn-<version>.cjs`, so `less yarn.lock` and `vim yarn` do not match.
INSTALL_RE='^(([^ ]*/)?(node|bash|sh) )?([^ ]*/)?(yarn([.]c?js|-[0-9][^ /]*[.]cjs)?( install( |$)|$)|npm run bootstrap( |$))'

wait_or_fail() {
    if ((SECONDS >= WAIT_DEADLINE)); then
        log "ERROR: $1 is still running after ${WAIT_SECONDS}s. Rerun this script once it has finished." >&2
        exit 1
    fi
    sleep 2
}

# The kernel drops the lock however the script exits, so it never goes stale. Commands run under it get `8>&-`,
# so a daemon they leave behind cannot hold it.
try_setup_lock() {
    if command -v flock >/dev/null; then
        flock -n 8
    else
        perl -MFcntl=:flock -e 'open(my $fh, ">&=", 8) or exit 1; flock($fh, LOCK_EX | LOCK_NB) or exit 1'
    fi
}

if GIT_DIR_PATH=$(git rev-parse --absolute-git-dir 2>/dev/null) &&
    { command -v flock || command -v perl; } >/dev/null && exec 8>>"$GIT_DIR_PATH/ag-setup-worktree.lock"; then
    until try_setup_lock; do
        [[ -n "${LOCK_WAIT_LOGGED:-}" ]] || log "Waiting for another setup-worktree.sh in this worktree" \
            "(pid $(cat "$GIT_DIR_PATH/ag-setup-worktree.lock" 2>/dev/null || true))..."
        LOCK_WAIT_LOGGED=1
        wait_or_fail "Another setup-worktree.sh in this worktree"
    done
    echo $$ >"$GIT_DIR_PATH/ag-setup-worktree.lock"
else
    log "WARNING: no git dir, flock or perl; not waiting for other setups in this worktree" >&2
fi

process_cwd() {
    if [[ -d /proc/self ]]; then
        readlink "/proc/$1/cwd"
    else
        lsof -a -p "$1" -d cwd -Fn | sed -n 's/^n//p'
    fi
}

# The worktree a directory belongs to, so an install in a worktree nested inside this one is not ours; this
# one when git cannot tell.
worktree_root() {
    local top
    top=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null) && cd -P "$top" 2>/dev/null && pwd || echo "$REPO_REAL"
}

# Installs running in this worktree that are not this script's own ancestors.
foreign_install_pids() {
    local pid cwd
    for pid in $(ps -A -ww -o pid=,ppid=,args= | awk -v me=$$ -v re="$INSTALL_RE" '
        { parent[$1] = $2; args = $0; sub(/^ *[0-9]+ +[0-9]+ +/, "", args); if (args ~ re) hit[$1] = 1 }
        END { for (p = me; p > 1 && (p in parent); p = parent[p]) delete hit[p]; for (p in hit) print p }'); do
        cwd=$(process_cwd "$pid" 2>/dev/null) || continue
        if [[ "$cwd" == "$REPO_REAL" || "$cwd" == "$REPO_REAL"/* ]] && [[ "$(worktree_root "$cwd")" == "$REPO_REAL" ]]; then
            echo "$pid"
        fi
    done
}

while INSTALL_PIDS=$(foreign_install_pids) && [[ -n "$INSTALL_PIDS" ]]; do
    [[ -n "${INSTALL_WAIT_LOGGED:-}" ]] ||
        log "Waiting for an install already running in this worktree (pid $(echo $INSTALL_PIDS))..."
    INSTALL_WAIT_LOGGED=1
    wait_or_fail "The install in this worktree (pid $(echo $INSTALL_PIDS))"
done

log "Running preinstall (COW clone + symlink fix)..."
bash "$SCRIPT_DIR/preinstall-worktree.sh" 8>&- || true

if [[ -f "$REPO_ROOT/node_modules/.ag-worktree-fast-path-ok" ]]; then
    log "Fast path: skipping yarn install, running gated postinstall chain..."
    AG_WORKTREE_FAST_PATH=1 yarn run postinstall 8>&-
elif node -e 'process.exit(require("./package.json").scripts?.bootstrap ? 0 : 1)' 8>&-; then
    log "Slow path: running npm run bootstrap..."
    AG_PREINSTALL_ACTIVE=1 npm run bootstrap 8>&-
else
    log "Slow path: running yarn install --immutable (offline)..."
    AG_PREINSTALL_ACTIVE=1 YARN_ENABLE_NETWORK=false yarn install --immutable 8>&- ||
        AG_PREINSTALL_ACTIVE=1 yarn install 8>&-
fi

log "Worktree ready at: ${REPO_ROOT}"
