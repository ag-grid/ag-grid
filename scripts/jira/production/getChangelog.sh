echo "Starting" >> changelog.log

JIRA_CREDENTIALS=$JIRA_CREDENTIALS /opt/node/current/bin/node /home/ubuntu/jira_reports/getChangelog.js

# Generate the LLM markdown twin from the freshly-downloaded JSON, served at /changelog.md.
/opt/node/current/bin/node /home/ubuntu/jira_reports/jiraDataToMarkdown.mjs changelog /var/www/html/changelog/changelog.json /var/www/html/changelog.md >> changelog.log 2>&1
