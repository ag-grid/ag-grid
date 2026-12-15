// Minimal JIRA REST client for the update-jira-ticket action. Reads `JIRA_API_AUTH` (base64 `email:token`).
const JIRA_SITE = 'https://ag-grid.atlassian.net';

async function jiraFetch(path, options = {}) {
    const response = await fetch(`${JIRA_SITE}${path}`, {
        headers: { 'Content-Type': 'application/json', Authorization: `Basic ${process.env.JIRA_API_AUTH}` },
        ...options,
    });
    if (!response.ok) {
        throw new Error(`HTTP error ${response.status} ${response.statusText} ${await response.text()}`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : {};
}

export const getJiraIssue = (issueKey) => jiraFetch(`/rest/api/2/issue/${issueKey}`);

export const getJiraTransitions = async (issueKey) =>
    (await jiraFetch(`/rest/api/2/issue/${issueKey}/transitions`)).transitions ?? [];

// Transitioning can clear the assignee, so it is set back afterwards.
export async function transitionJiraIssue(issue, transitionId) {
    await jiraFetch(`/rest/api/2/issue/${issue.key}/transitions`, {
        method: 'POST',
        body: JSON.stringify({ transition: { id: transitionId } }),
    });
    const accountId = issue.fields.assignee?.accountId;
    if (accountId) {
        await jiraFetch(`/rest/api/2/issue/${issue.key}`, {
            method: 'PUT',
            body: JSON.stringify({ fields: { assignee: { accountId } } }),
        });
    }
    console.log(`Issue ${issue.key} transitioned successfully`);
}

export const addJiraComment = (issueKey, body) =>
    jiraFetch(`/rest/api/3/issue/${issueKey}/comment`, { method: 'POST', body: JSON.stringify({ body }) });

export const getCurrentJiraUser = async () => (await jiraFetch('/rest/api/2/myself')).accountId;

export const unwatchJiraIssue = (issueKey, accountId) =>
    jiraFetch(`/rest/api/3/issue/${issueKey}/watchers?accountId=${accountId}`, { method: 'DELETE' });
