#!/bin/bash
set -euo pipefail

if [[ -f '.env.local' ]]; then
    source .env.local
fi

repo=${1:-""}
if [[ -z "${repo}" ]]; then
    echo "Usage: $0 <repo>"
    echo "Example: $0 ag-charts"
    echo "Warning: jobs on this runner control the host through the Docker socket. Target it with runs-on: ubuntu-debug-$(hostname) and stop it when done."
    exit 1
fi

if [[ "${RUNNER_TOKEN:-}" == "" ]]; then
    echo "RUNNER_TOKEN is not set. Please set it in .env.local or export it as an environment variable."
    echo "Get a new runner token from: https://github.com/ag-grid/${repo}/settings/actions/runners/new?arch=arm64&os=linux"
    exit 1
fi

scriptdir=$(dirname $0)
workdir=$(mktemp -d)
echo "Using workdir: ${workdir}"
cd ${scriptdir}

export REPO_URL="https://github.com/ag-grid/${repo}"
export RUNNER_NAME="${RUNNER_NAME:-$(hostname)}"
# Only a label unique to this machine: a shared or default label lets a fork PR
# route a job here, and the job gets the host's Docker socket (root on this machine).
export LABELS="${RUNNER_LABELS:-ubuntu-debug-${RUNNER_NAME}}"
export RUNNER_TOKEN
trap "echo 'Stopping runner...'; docker compose down" EXIT SIGINT SIGTERM
docker compose up --build -d gha-runner gha-cache
docker compose logs --follow
docker compose down
wait
