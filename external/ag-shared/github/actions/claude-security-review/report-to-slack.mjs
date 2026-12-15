// Posts the Claude security review results to Slack: one summary message, with threaded replies.
//
// With a findings repo that was updated (SYNC_OUTCOME success), only changes are posted: each new
// or reopened issue as a reply, and the closed issues in one reply, all linked to their issues.
// Without one, or when the sync failed, every finding (at or above MIN_SEVERITY) is posted, since
// the findings are deleted from the runner afterwards.
//
// Reads OUT_DIR/plan.json, status.jsonl and <review>.json written by run-shards.sh, and
// changes.json written by sync-issues.mjs.
// Never prints findings - the workflow log may be public. Slack errors are reported by error code only.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { sendSlackMessage } from '../../../scripts/slack/send-slack-message.mjs';

const {
    SLACK_BOT_OAUTH_TOKEN,
    SLACK_CHANNEL,
    PRODUCT_NAME,
    OUT_DIR,
    RUN_URL,
    GITHUB_REPOSITORY,
    GITHUB_SHA,
    GITHUB_REF_NAME,
    FINDINGS_REPO,
    SYNC_OUTCOME,
} = process.env;
const MIN_SEVERITY = process.env.MIN_SEVERITY || 'medium';
const TRACK_SEVERITY = process.env.TRACK_SEVERITY || 'medium';

const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const SEVERITY_EMOJI = {
    critical: ':red_circle:',
    high: ':large_orange_circle:',
    medium: ':large_yellow_circle:',
    low: ':white_circle:',
};
// Slack allows about one message per second per channel, so posts are spaced out. Rate limits and
// transient failures (network errors, Slack outages) are retried. Findings are deleted from the
// runner after this step, so one finding that can't be posted must not stop the others.
const POST_INTERVAL_MS = 1100;
const RATE_LIMIT_BACKOFF_MS = 30_000;
const TRANSIENT_BACKOFF_MS = 10_000;
const MAX_RETRIES = 5;
// Slack Web API errors worth retrying. The shared helper reports a network failure as an error
// starting "Failed to send Slack message".
const TRANSIENT_ERRORS = new Set(['internal_error', 'fatal_error', 'service_unavailable', 'request_timeout']);
// Slack limits a section block to 3000 characters and a header to 150
const MAX_FIELD_LENGTH = 2800;
const MAX_HEADER_LENGTH = 150;

if (!SEVERITIES.includes(MIN_SEVERITY)) {
    console.log(`::error::Unknown min-severity [${MIN_SEVERITY}] - expected one of ${SEVERITIES.join(', ')}`);
    process.exit(1);
}

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Escaped first, then cut: escaping can lengthen the text past Slack's limit. A cut never splits an entity.
const field = (text) => {
    const value = escape(String(text ?? ''));
    return value.length > MAX_FIELD_LENGTH ? `${value.slice(0, MAX_FIELD_LENGTH).replace(/&[a-z]*$/, '')}…` : value;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let lastPostAt = 0;

async function post(text, threadTs, blocks) {
    for (let attempt = 0; ; attempt++) {
        await sleep(Math.max(0, lastPostAt + POST_INTERVAL_MS - Date.now()));
        lastPostAt = Date.now();

        const result = await sendSlackMessage({
            authToken: SLACK_BOT_OAUTH_TOKEN,
            data: {
                channel: SLACK_CHANNEL,
                text,
                blocks,
                thread_ts: threadTs,
                unfurl_links: false,
                unfurl_media: false,
            },
        });
        if (result.ok) {
            return result.ts;
        }
        const error = String(result.error ?? 'unknown_error');
        const transient = TRANSIENT_ERRORS.has(error) || error.startsWith('Failed to send Slack message');
        if ((error === 'ratelimited' || transient) && attempt < MAX_RETRIES) {
            const backoff = error === 'ratelimited' ? RATE_LIMIT_BACKOFF_MS : TRANSIENT_BACKOFF_MS;
            console.log(
                `Slack post failed (${transient ? 'transient error' : error}) - retrying in ${backoff / 1000}s`
            );
            await sleep(backoff);
            continue;
        }
        // Only the error code: a network error message could echo the request
        throw new Error(`Slack chat.postMessage failed: ${transient ? 'transient error, retries used up' : error}`);
    }
}

const statusFile = join(OUT_DIR, 'status.jsonl');
const statuses = existsSync(statusFile)
    ? readFileSync(statusFile, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
    : [];

const readJson = (file) => {
    const path = join(OUT_DIR, file);
    if (!existsSync(path)) {
        return undefined;
    }
    // A step that failed part-way can leave an empty or partial file: report as if it were missing
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
        // The parser's message can quote the file, which may hold findings: keep it out of the log
        console.log(`::warning::${file} is not valid JSON, ignoring it.`);
        return undefined;
    }
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const findings = [];
for (const { shard, status } of statuses) {
    // A review that skipped files still returned real findings
    if (status !== 'ok' && status !== 'incomplete') {
        continue;
    }
    const result = readJson(`${shard}.json`);
    for (const finding of result?.findings ?? []) {
        findings.push({ ...finding, shard });
    }
}

const bySeverity = (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);
const countsOf = (list) =>
    SEVERITIES.map((s) => [s, list.filter((f) => f.severity === s).length])
        .filter(([, n]) => n > 0)
        .map(([s, n]) => `${n} ${s}`)
        .join(', ');

// Tracked: the findings repo was updated, so only what changed there is news
const changes = FINDINGS_REPO && SYNC_OUTCOME === 'success' ? readJson('changes.json') : undefined;
const atOrAbove = (f) => SEVERITIES.indexOf(f.severity) <= SEVERITIES.indexOf(MIN_SEVERITY);
// Findings below the tracking threshold have no issue, so a run asked for them gets them here
const untracked = (f) => SEVERITIES.indexOf(f.severity) > SEVERITIES.indexOf(TRACK_SEVERITY);
const reportable = changes
    ? [
          ...changes.created.map((f) => ({ ...f, change: 'new' })),
          ...changes.reopened.map((f) => ({ ...f, change: 'reopened' })),
          // Found again off the default branch, where issues are not reopened
          ...(changes.foundClosed ?? []).map((f) => ({ ...f, change: 'closed' })),
          ...findings.filter(untracked).map((f) => ({ ...f, change: 'untracked' })),
      ]
          .filter(atOrAbove)
          .sort(bySeverity)
    : findings.filter(atOrAbove).sort(bySeverity);
const closed = changes?.closed ?? [];

const failed = statuses.filter((s) => s.status !== 'ok');
const shortSha = (GITHUB_SHA || '').slice(0, 10);
const commitUrl = `https://github.com/${GITHUB_REPOSITORY}/commit/${GITHUB_SHA}`;

const plan = readJson('plan.json');
let scope;
if (plan?.mode === 'changed') {
    scope = `Files changed since <https://github.com/${GITHUB_REPOSITORY}/commit/${plan.baseSha}|${plan.baseSha.slice(0, 10)}>: ${plural(plan.totalFiles, 'file')} in ${plural(plan.reviews.length, 'review')}`;
} else if (plan) {
    scope = `Full review: ${plural(plan.totalFiles, 'file')} in ${plural(plan.reviews.length, 'review')}`;
}

let result;
if (changes) {
    const parts = [
        reportable.length
            ? `*${reportable.length} new, reopened or untracked* at ${MIN_SEVERITY} severity or above (${countsOf(reportable)})`
            : `No new findings at ${MIN_SEVERITY} severity or above`,
        closed.length ? `${closed.length} closed` : undefined,
        `${changes.stillOpen} found again and still open`,
        changes.suppressed ? `${changes.suppressed} ignored as wont do` : undefined,
    ].filter(Boolean);
    result = `${parts.join(' · ')}.${reportable.length || closed.length ? ' Details in the thread.' : ''}`;
} else if (reportable.length === 0) {
    result = `No findings at ${MIN_SEVERITY} severity or above${failed.length ? ' from the reviews that ran' : ''}.`;
} else {
    result = `*${plural(reportable.length, 'finding')}* (${countsOf(reportable)})${failed.length ? ' from the reviews that ran' : ''} - details in the thread.`;
}

let headline;
if (statuses.length === 0 && !plan) {
    headline = ':x: The review did not run - see the workflow run.';
} else if (failed.length > 0) {
    // Never a tick here: a failed review (expired key, used-up quota, timeout) is not a clean result
    headline = `:warning: *Incomplete review* - ${failed.length} of ${plural(statuses.length, 'review')} failed, so findings may be missing. ${result}`;
} else if (!changes && reportable.length === 0) {
    headline = `:white_check_mark: ${result}`;
} else {
    headline = result;
}

const findingsRepoUrl = FINDINGS_REPO
    ? `https://github.com/${FINDINGS_REPO}/issues?q=${encodeURIComponent(`is:issue is:open label:"repo:${GITHUB_REPOSITORY.split('/')[1]}"`)}`
    : undefined;
const summary = [
    `:shield: *${escape(PRODUCT_NAME)} Claude security review* on \`${escape(GITHUB_REF_NAME)}\` @ <${commitUrl}|${shortSha}>`,
    ...(scope ? [scope] : []),
    headline,
    // Only failures are worth a line: the headline already says whether the review was complete
    ...(failed.length ? [`Failed reviews: ${failed.map((s) => `${escape(s.shard)} (${s.status})`).join(', ')}`] : []),
    ...(FINDINGS_REPO && !changes
        ? [
              `:warning: The findings repo was not updated, so every finding is posted below. It will catch up on the next successful run.`,
          ]
        : []),
    [`<${RUN_URL}|Workflow run>`, ...(findingsRepoUrl ? [`<${findingsRepoUrl}|Open issues>`] : [])].join(' · '),
].join('\n');

// Without the summary there is no thread to post findings into, so this failure ends the step
let threadTs;
try {
    threadTs = await post(summary);
} catch (error) {
    console.log(`::error::Could not post the security review report to ${SLACK_CHANNEL}: ${error.message}`);
    process.exit(1);
}

let unsent = 0;
// Older output, or a model that ignores the schema, may give a string instead of a list
const asList = (value) =>
    (Array.isArray(value) ? value : [value]).map((item) => String(item ?? '').trim()).filter(Boolean);
const section = (text) => ({ type: 'section', text: { type: 'mrkdwn', text } });

// Each finding is a header, a context line and one section per part, so it reads at a glance
function findingBlocks(f, file, fileUrl) {
    // Headers are plain text, so backticks would show literally
    const marker = { reopened: 'Reopened: ', closed: 'Found again, issue still closed: ', untracked: 'Not tracked: ' }[f.change] ?? '';
    const title = `${SEVERITY_EMOJI[f.severity]} ${marker}${String(f.title ?? '').replace(/`/g, '')}`;
    return [
        {
            type: 'header',
            text: {
                type: 'plain_text',
                emoji: true,
                text: title.length > MAX_HEADER_LENGTH ? `${title.slice(0, MAX_HEADER_LENGTH - 1)}…` : title,
            },
        },
        {
            type: 'context',
            elements: [
                {
                    type: 'mrkdwn',
                    text: `*${f.severity.toUpperCase()}* · ${escape(f.confidence)} confidence · ${field(f.category)} · <${fileUrl}|${escape(file)}:${f.line}> · shard ${escape(f.shard)}${f.url ? ` · <${f.url}|issue #${f.number}>` : ''}`,
                },
            ],
        },
        section(`*What*\n${field(f.description)}`),
        section(
            `*Exploit*\n${field(
                asList(f.exploit_scenario)
                    .map((step, i) => `${i + 1}. ${step}`)
                    .join('\n')
            )}`
        ),
        section(
            `*Fix*\n${field(
                asList(f.recommendation)
                    .map((change) => `• ${change}`)
                    .join('\n')
            )}`
        ),
    ];
}

for (const f of reportable) {
    const file = String(f.file).replace(/^\.?\//, '');
    const fileUrl = `https://github.com/${GITHUB_REPOSITORY}/blob/${GITHUB_SHA}/${encodeURI(file)}#L${f.line}`;
    try {
        // text is the notification and fallback; blocks are what the thread shows
        await post(
            `${f.severity.toUpperCase()}: ${field(f.title)} (${escape(file)}:${f.line})`,
            threadTs,
            findingBlocks(f, file, fileUrl)
        );
    } catch (error) {
        unsent++;
        console.log(`::error::Could not post a finding to Slack: ${error.message}`);
    }
}

if (closed.length > 0) {
    const lines = closed.map(
        (c) =>
            `• <${c.url}|#${c.number}> ${field(c.title)}${c.severity ? ` (${c.severity})` : ''} - ${c.reason === 'deleted' ? 'file deleted' : 'fixed'}`
    );
    // As many messages as it takes to stay under Slack's section limit, so no closure is cut off
    const chunks = [];
    for (const line of lines) {
        const last = chunks.at(-1);
        if (last && last.join('\n').length + line.length + 1 <= MAX_FIELD_LENGTH - 60) {
            last.push(line);
        } else {
            chunks.push([line]);
        }
    }
    for (const [i, chunk] of chunks.entries()) {
        const heading = `:white_check_mark: *Closed ${plural(closed.length, 'issue')}*${chunks.length > 1 ? ` (${i + 1} of ${chunks.length})` : ''}`;
        try {
            await post(`:white_check_mark: Closed ${plural(closed.length, 'issue')}`, threadTs, [
                section(`${heading}\n${chunk.join('\n')}`),
            ]);
        } catch (error) {
            unsent++;
            console.log(`::error::Could not post the closed issues to Slack: ${error.message}`);
        }
    }
}

if (unsent > 0) {
    try {
        await post(
            // With a findings repo the issues already exist, so a re-run would not post them again
            changes
                ? `:x: ${unsent} of ${reportable.length} findings could not be posted here. They are all in the findings repo: ${findingsRepoUrl}`
                : `:x: ${unsent} of ${reportable.length} findings could not be posted. Re-run the review to get them back.`,
            threadTs
        );
    } catch (error) {
        console.log(`::error::Could not post the unsent-findings notice to Slack: ${error.message}`);
    }
    console.log(`::error::${unsent} of ${reportable.length} findings could not be posted to ${SLACK_CHANNEL}`);
    process.exit(1);
}

console.log(`Posted the security review report to ${SLACK_CHANNEL}`);
