#!/usr/bin/env bash

if [ "$#" -lt 1 ]
  then
    echo "You must supply a deploy path"
    exit 1
fi

TARGET_DIRECTORY=$1

# sync --delete removes anything under the destination that isn't in the build, so only ever target this
# branch's own folder: an empty, relative or bare product value could point at the bucket root or at every
# other branch's build. This matches the check in the TeamCity branch-build template. The deploy path is either
# - a JIRA key, for builds made in the branch-builds app, or
# - grid/<branch slug>-<10 random lowercase letters or digits>, for builds made by the extension
JIRA_PATTERN='^(AG|AS|SE)-[0-9]{3,}$'
DEPLOY_PATH_PATTERN='^grid/[A-Za-z0-9][A-Za-z0-9._-]{0,199}-[a-z0-9]{10}$'
if ! [[ "$TARGET_DIRECTORY" =~ $JIRA_PATTERN ]] &&
    ! { [[ "$TARGET_DIRECTORY" =~ $DEPLOY_PATH_PATTERN ]] && [[ "$TARGET_DIRECTORY" != *..* ]]; }
then
    echo "Invalid deploy path supplied [$TARGET_DIRECTORY]: expected a JIRA key or grid/<branch slug>-<10 random characters>"
    exit 1
fi

cd documentation/ag-grid-docs || exit 1

# sync rather than cp, so files removed from the build since the last deploy of this branch are removed too.
# The trailing slash makes the destination this folder alone, never a longer name that starts with it
aws s3 sync dist "s3://testing.ag-grid.com/$TARGET_DIRECTORY/" --delete
