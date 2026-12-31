// Moves the JIRA tickets a merged PR names, following the keywords in the PR body:
//   `Fix #KEY-123` / `Fixes KEY-123`        moves the ticket to the project's `fix` column (e.g. QA).
//   `Reverts #KEY-123` / `Revert KEY-123`   moves the ticket back to the project's `revert` column, from any status.
//   a plain `KEY-123`                       only adds a "mentioned in PR" comment.
// When a PR names a ticket more than once, Reverts wins over Fix, and Fix over a plain mention.
// Run from actions/github-script; see action.yml for the inputs.
import {
    addJiraComment,
    getCurrentJiraUser,
    getJiraIssue,
    getJiraTransitions,
    transitionJiraIssue,
    unwatchJiraIssue,
} from '../../../scripts/ci/_utils.mjs';

// Statuses a `Fix` never moves a ticket out of: it is already past review.
const PAST_REVIEW = ['DONE', 'PENDING RC', 'POST RELEASE', 'READY TO VERIFY', 'ARCHIVE', 'TESTS PASSED'];
const ACTION_RANK = { mention: 0, fix: 1, revert: 2 };

const upper = (s) => (s ?? '').toUpperCase();
const paragraph = (content) => ({ type: 'paragraph', content: Array.isArray(content) ? content : [content] });
const txt = (text) => ({ text, type: 'text' });
const link = (text, url) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href: url, title: text } }] });

// Adds the actions `body` asks for to `actions`, keeping the higher-ranked one per ticket.
export function parseTicketActions(body, projectKeys, actions = {}) {
    // An optional whole-word keyword, then the key as its own token (not inside `XAG-123` or `AG-1234-5`).
    const regex = new RegExp(
        `(?:\\b(fix(?:es)?|reverts?)\\s+)?\\[?#?(?<![\\w-])((?:${projectKeys.join('|')})-\\d+)(?![\\w-])`,
        'gi'
    );
    for (const [, keyword, key] of body.matchAll(regex)) {
        const ticket = upper(key);
        const action = !keyword ? 'mention' : /^revert/i.test(keyword) ? 'revert' : 'fix';
        if (!actions[ticket] || ACTION_RANK[action] > ACTION_RANK[actions[ticket]]) {
            actions[ticket] = action;
        }
    }
    return actions;
}

export default async function run({ github, context }) {
    const env = process.env;
    // { "<KEY>": { "fix": ["QA", ...], "revert": "To Do" } }; `revert` is optional.
    const projects = JSON.parse(env.JIRA_PROJECTS);
    const skipComponents = (env.SKIP_COMPONENTS ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
    const userMapping = JSON.parse(env.GH_USER_JIRA_MAPPING || '{}');
    const { owner, repo } = context.repo;
    const pull_number = env.PR_ID || context.payload.pull_request?.number;
    const runUrl = env.JOB_URL || '#';
    const prUrl = `https://github.com/${owner}/${repo}/pull/${pull_number}`;

    const mention = (ghUser) => {
        const [id, text] = userMapping[ghUser] ?? [];
        if (!id) {
            // Named by GitHub login rather than dropped, which left "Reviewed by ." behind
            console.warn(`No JIRA mapping found for GitHub user: ${ghUser}`);
            return txt(ghUser);
        }
        return { type: 'mention', attrs: { id, text, userType: 'APP' } };
    };

    if (!pull_number && !env.DEBUG_JIRA_TICKET) {
        throw new Error('Must provide a PR ID or a JIRA ticket.');
    }
    const pr = pull_number ? (await github.rest.pulls.get({ owner, repo, pull_number })).data : {};
    if (!pr.merged_at && !env.DEBUG_SKIP_MERGE_CHECK) {
        console.log(`PR #${pull_number} is not merged, skipping JIRA ticket update.`);
        return;
    }
    const issueActions = env.DEBUG_JIRA_TICKET ? { [upper(env.DEBUG_JIRA_TICKET)]: 'fix' } : {};
    if (pr.body) {
        parseTicketActions(pr.body, Object.keys(projects), issueActions);
    } else if (!env.DEBUG_JIRA_TICKET) {
        console.log(`PR #${pull_number} body is empty, cannot find JIRA ticket.`);
        return;
    }
    if (!Object.keys(issueActions).length) {
        throw new Error('No JIRA ticket found in PR body.');
    }

    const reviewLine = [];
    if (pull_number) {
        const author = pr.user?.login || '';
        const reviews = await github.paginate(github.rest.pulls.listReviews, { owner, repo, pull_number, per_page: 100 });
        // A deleted account leaves a review with no user
        const reviewers = [...new Set(reviews.map((r) => r.user?.login))].filter((r) => r && r !== author);
        const mergedBy = pr.merged_by?.login || '';
        const samePerson = reviewers.length === 1 && reviewers[0] === mergedBy;
        if (reviewers.length) {
            reviewLine.push(txt(samePerson ? 'Reviewed and merged by ' : 'Reviewed by '));
            reviewLine.push(...reviewers.flatMap((r, i) => (i ? [txt(', '), mention(r)] : [mention(r)])));
            reviewLine.push(txt('. '));
        }
        if (mergedBy && !samePerson) {
            reviewLine.push(txt('Merged by '), mention(mergedBy), txt('. '));
        }
    }

    let ghCommentBody = '';
    await Promise.all(
        Object.entries(issueActions).map(async ([issueKey, action]) => {
            const issue = await getJiraIssue(issueKey).catch((e) => console.warn(`JIRA ticket ${issueKey}: ${e.message}`));
            if (!issue) {
                console.warn(`JIRA ticket ${issueKey} not found.`);
                return;
            }
            const project = projects[issueKey.split('-')[0]];
            if (!project) {
                console.warn(`JIRA ticket ${issueKey} is not in a configured project.`);
                return;
            }
            const fixColumns = new Set((project.fix ?? []).map(upper));
            const components = issue.fields.components || [];
            const skipped =
                components.length > 0 && components.every((c) => skipComponents.includes(c.name));
            if (skipped) {
                console.log(`::warning:: JIRA ticket ${issueKey} only has skipped components, skipping transition.`);
            }
            const isRevert = action === 'revert';
            if (isRevert && !project.revert) {
                console.log(`::warning:: No revert column configured for ${issueKey}, only commenting.`);
            }
            const currentStatus = upper(issue.fields.status.name);
            const isTransitioning =
                !skipped &&
                (isRevert
                    ? !!project.revert && currentStatus !== upper(project.revert)
                    : action === 'fix' && !PAST_REVIEW.includes(currentStatus) && !fixColumns.has(currentStatus));

            const content = reviewLine.length ? [paragraph(reviewLine)] : [];
            let nextTransition;
            if (isTransitioning) {
                const transitions = (await getJiraTransitions(issueKey)) ?? [];
                // Match the status a transition leads to, or its name: projects name transitions differently.
                const leadsTo = (tr, names) => names.has(upper(tr.to?.name)) || names.has(upper(tr.name));
                nextTransition = transitions.find((tr) =>
                    leadsTo(tr, isRevert ? new Set([upper(project.revert)]) : fixColumns)
                );
                if (!nextTransition) {
                    console.warn(
                        `::warning:: No matching transition found for JIRA ticket ${issueKey} from '${issue.fields.status.name}'.`
                    );
                }
            }
            if (nextTransition) {
                const from = issue.fields.status.name;
                const to = nextTransition.to?.name ?? nextTransition.name;
                content.push(
                    paragraph(
                        isRevert
                            ? [
                                  txt('[This issue was '),
                                  link(`reverted in PR #${pull_number}`, prUrl),
                                  txt(` and transitioned from '${from}' to '${to}' column by `),
                                  link('CI workflow', runUrl),
                                  txt('.]'),
                              ]
                            : [
                                  txt('[This issue was '),
                                  link('transitioned', prUrl),
                                  txt(` from '${from}' to '${to}' column by `),
                                  link('CI workflow', runUrl),
                                  txt('.]'),
                              ]
                    )
                );
                await transitionJiraIssue(issue, nextTransition.id);
                ghCommentBody ||= 'Transitioned JIRA ticket(s):\n';
                ghCommentBody += `- [${issueKey}](https://ag-grid.atlassian.net/browse/${issueKey}) ${isRevert ? 'reverted to' : 'to'} ${to}\n`;
            } else {
                content.push(
                    paragraph([
                        txt('[This issue was '),
                        link(`mentioned in PR #${pull_number}`, prUrl),
                        txt(' by '),
                        link('CI workflow', runUrl),
                        txt('.]'),
                    ])
                );
            }
            const isWatchingAlready = issue.fields.watches?.isWatching || false;
            await addJiraComment(issueKey, { content, type: 'doc', version: 1 });
            if (!isWatchingAlready) {
                await unwatchJiraIssue(issueKey, await getCurrentJiraUser());
            }
        })
    );
    if (ghCommentBody && pull_number) {
        ghCommentBody += `\n\nThis comment was added by the [${env.PRODUCT_NAME} CI workflow](${runUrl}).`;
        await github.rest.issues.createComment({ issue_number: pull_number, owner, repo, body: ghCommentBody });
    }
}
