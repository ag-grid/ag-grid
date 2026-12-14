echo "Starting" >> changelog.log

JIRA_CREDENTIALS=$JIRA_CREDENTIALS /opt/node/current/bin/node /home/ubuntu/jira_reports/getStudioChangelog.js

# Generate the LLM markdown twin from the freshly-downloaded JSON, served at /changelog.md.
/opt/node/current/bin/node /home/ubuntu/jira_reports/jiraDataToMarkdown.mjs changelog /var/www/html/studio/changelog/changelog.json /var/www/html/studio/changelog.md "AG Studio" >> changelog.log 2>&1
