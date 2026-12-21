#!/usr/bin/env bash

# once tested this script will replace createAndDeployDocsToTC.sh

set -euo pipefail

: "${SSH_KEY_LOCATION:?SSH_KEY_LOCATION is required}"
: "${SSH_USER:?SSH_USER is required}"
: "${SSH_HOST:?SSH_HOST is required}"
: "${WWW_ROOT_DIR:?WWW_ROOT_DIR is required}"
: "${SSH_KNOWN_HOSTS:?SSH_KNOWN_HOSTS is required: the staging host key as a verified known_hosts line}"
: "${STAGING_INSTANCE_ID:?STAGING_INSTANCE_ID is required: the build server instance ID, for Session Manager}"
: "${STAGING_BUNDLE_BUCKET:?STAGING_BUNDLE_BUCKET is required: the S3 bucket the bundle is handed over through}"

ZIP_PREFIX=`date +%Y%m%d`

echo "Deploying Docs to Build Server"

if [ ! -d "documentation/ag-grid-docs/dist" ];
then
  echo "documentation/ag-grid-docs/dist does NOT EXIST. Exiting with error."
  exit 1
fi

cd documentation/ag-grid-docs/dist

FILENAME=release_"$ZIP_PREFIX"_v"$ZIP_PREFIX".zip
echo "Creating $FILENAME"
zip -qr ../../../$FILENAME *
# The glob above skips dot-prefixed entries, so add them explicitly:
# - the generated .htaccess (present on staging/production builds)
# - the .well-known directory (e.g. the MCP discovery card, SE-79)
if [ -f .htaccess ]; then
  zip -q ../../../$FILENAME .htaccess
fi
if [ -d .well-known ]; then
  zip -qr ../../../$FILENAME .well-known
fi

cd ../../../

# per-run temp files, so concurrent runs on the same agent cannot overwrite each other
KNOWN_HOSTS_FILE="$(mktemp)"
REMOTE_SCRIPT="$(mktemp)"
trap 'rm -f "$KNOWN_HOSTS_FILE" "$REMOTE_SCRIPT"' EXIT

# Only connect to a host presenting the key supplied by the workflow, so an impersonating
# server can't receive the bundle or report a deploy that never happened
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$KNOWN_HOSTS_FILE"
SSH_OPTS=(-i "$SSH_KEY_LOCATION" -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$KNOWN_HOSTS_FILE")
# Reach the build server through AWS Session Manager rather than port 22. SSH_HOST stays the server's
# address so the known_hosts check above still applies; the ProxyCommand only carries the connection.
SSH_OPTS+=(-o "ProxyCommand=aws ssm start-session --region eu-west-1 --target $STAGING_INSTANCE_ID --document-name AWS-StartSSHSession --parameters portNumber=%p")

# The bundle goes through S3 rather than the Session Manager tunnel, which is slow for large files. The
# build server downloads it in the final step, as its instance role: never the ubuntu user's default
# AWS keys (docs-branch-builds), which can't read this bucket.
BUNDLE_URI="s3://$STAGING_BUNDLE_BUCKET/grid/${GITHUB_RUN_ID:-manual}-${GITHUB_RUN_ATTEMPT:-1}/$FILENAME"
echo "Uploading $FILENAME to $BUNDLE_URI"
aws s3 cp --only-show-errors "$FILENAME" "$BUNDLE_URI"
FETCH_BUNDLE="env -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY -u AWS_SESSION_TOKEN -u AWS_PROFILE AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_CONFIG_FILE=/dev/null aws s3 cp --only-show-errors --region eu-west-1 $BUNDLE_URI $FILENAME"

sed "s#\@WWW_ROOT_DIR\@#$WWW_ROOT_DIR#g" ./scripts/deployments/updateGridStagingRemote.sh |  sed "s#\@FILENAME\@#$FILENAME#g" > "$REMOTE_SCRIPT"

scp "${SSH_OPTS[@]}" "$REMOTE_SCRIPT" "$SSH_USER@$SSH_HOST:$WWW_ROOT_DIR/updateGridStagingRemote.sh"

echo "Updating Grid Staging with $FILENAME"
ssh "${SSH_OPTS[@]}" "$SSH_USER@$SSH_HOST" "cd $WWW_ROOT_DIR && ${FETCH_BUNDLE} && chmod +x updateGridStagingRemote.sh && ./updateGridStagingRemote.sh"
