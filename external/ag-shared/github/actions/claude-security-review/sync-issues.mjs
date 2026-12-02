// Brings the findings repo's issues in line with this run's reviews.
//
//   1. New finding (at or above TRACK_SEVERITY) with no issue for its fingerprint: open an issue.
//   2. Finding whose issue is open: keep it open, and update its severity label if that changed.
//   3. Finding whose issue was closed: reopen it as a regression.
//   4. Finding whose issue is labelled "wont do", open or closed: ignore it, now and in every later run.
//   5. Open issue that a review judged `fixed`: close it as completed. A review that also reported the
//      same fingerprint as a finding wins, and the issue stays open.
//   6. Open issue whose file no longer exists: close it as completed.
//
// Only reviews that completed (status ok) can close issues; a review that skipped files (incomplete)
// still opens and reopens issues for what it found, and a failed review does nothing. Closing and
// reopening happen only on DEFAULT_BRANCH, so a test run from a branch can't close issues for code
// that is still on the default branch; elsewhere they are counted as skipped.
//
// Reads OUT_DIR/plan.json, status.jsonl and <review>.json, and the issues from the findings repo. Writes
// OUT_DIR/changes.json for the Slack report. Prints only counts and error codes.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
    SEVERITIES,
    WONT_DO_LABEL,
    createClient,
    fingerprintOf,
    metadataComment,
    normaliseFile,
    toKnownIssue,
} from './findings-repo.mjs';

const {
    FINDINGS_REPO,
    FINDINGS_TOKEN,
    GITHUB_REPOSITORY,
    GITHUB_SHA,
    GITHUB_REF_NAME,
    DEFAULT_BRANCH,
    OUT_DIR,
    RUN_URL,
} = process.env;
// Not the Slack threshold: tracking must not depend on how one run was reported, or a run with a
// higher threshold would become the base of the next changed-files review with findings untracked
const TRACK_SEVERITY = process.env.TRACK_SEVERITY || 'medium';
if (!SEVERITIES.includes(TRACK_SEVERITY)) {
    console.log(`::error::Unknown track-severity [${TRACK_SEVERITY}] - expected one of ${SEVERITIES.join(', ')}`);
    process.exit(1);
}
const repoName = GITHUB_REPOSITORY.split('/')[1];
const canClose = Boolean(DEFAULT_BRANCH) && GITHUB_REF_NAME === DEFAULT_BRANCH;
const shortSha = (GITHUB_SHA ?? '').slice(0, 10);
const commitLink = `[${shortSha}](https://github.com/${GITHUB_REPOSITORY}/commit/${GITHUB_SHA})`;

const LABEL_COLOURS = { critical: 'b60205', high: 'd93f0b', medium: 'fbca04', low: 'c5def5' };

const readJson = (file, fallback) =>
    existsSync(join(OUT_DIR, file)) ? JSON.parse(readFileSync(join(OUT_DIR, file), 'utf8')) : fallback;
const asList = (value) =>
    (Array.isArray(value) ? value : [value]).map((item) => String(item ?? '').trim()).filter(Boolean);
// Claude's text goes into issue bodies as Markdown, and reviewed code may carry a prompt injection.
// An image or raw HTML would render, so a crafted URL could carry private data out when someone opens
// the issue, and an @name would notify that person. Every Markdown character that could start an
// image, link, HTML or code span is backslash-escaped, with no exception for apparent code spans:
// matching backtick runs the way Markdown does is easy to get wrong. Backticks then show literally.
const safe = (text) =>
    String(text ?? '')
        .replace(/[\\`*_[\]<>!]/g, (c) => `\\${c}`)
        .replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
// Claude may give an absolute path inside the checkout
const repoRoots = [`${process.cwd()}/`, `${realpathSync(process.cwd())}/`];
const toRepoPath = (file) => {
    const path = String(file ?? '');
    const root = repoRoots.find((r) => path.startsWith(r));
    return normaliseFile(root ? path.slice(root.length) : path);
};
// A repository path: no Markdown, HTML or backticks, and no way out of the checkout
// Brackets and parentheses are allowed for route files such as `src/pages/[framework]/[page].astro`;
// where a path goes into Markdown it is escaped for that context
const isSafePath = (file) => /^[A-Za-z0-9_@+.,=~()[\]/-]+$/.test(file) && !file.split('/').includes('..');

const plan = readJson('plan.json', { reviews: [] });
const statuses = existsSync(join(OUT_DIR, 'status.jsonl'))
    ? readFileSync(join(OUT_DIR, 'status.jsonl'), 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
    : [];
// Only complete reviews can judge an issue fixed. A review that skipped files still tracks what it found.
const completed = statuses.filter((s) => s.status === 'ok').map((s) => s.shard);
const withFindings = statuses.filter((s) => s.status === 'ok' || s.status === 'incomplete').map((s) => s.shard);
const reviewsByName = new Map(plan.reviews.map((r) => [r.name, r]));

const client = createClient({ token: FINDINGS_TOKEN, repo: FINDINGS_REPO });

// Loaded again rather than reusing known-issues.json from before the reviews, which can take hours:
// labels added in the meantime (e.g. "wont do") must be respected and kept
const known = (await client.listIssues(`repo:${repoName}`)).map(toKnownIssue).filter(Boolean);

// Several issues can share a fingerprint (e.g. one filed by hand). "wont do" wins, then open, then newest.
const issueFor = new Map();
for (const issue of [...known].sort((a, b) => a.number - b.number)) {
    const current = issueFor.get(issue.fingerprint);
    const rank = (i) => (i.wontDo ? 2 : i.state === 'open' ? 1 : 0);
    if (!current || rank(issue) >= rank(current)) {
        issueFor.set(issue.fingerprint, issue);
    }
}
const issueByNumber = new Map(known.map((k) => [k.number, k]));

const changes = {
    created: [],
    added: [],
    reopened: [],
    closed: [],
    updated: 0,
    suppressed: 0,
    stillOpen: 0,
    skippedClosing: 0,
    invalid: 0,
};
let errors = 0;

async function attempt(description, action) {
    try {
        await action();
        return true;
    } catch (error) {
        errors++;
        console.log(`::error::Could not ${description}: ${error.message}`);
        return false;
    }
}

// Created up front, so "wont do" exists for people to apply even before the first finding
async function ensureLabels(shards) {
    const wanted = [
        ...SEVERITIES.map((s) => [`severity:${s}`, LABEL_COLOURS[s], `${s} severity security finding`]),
        [`repo:${repoName}`, '0e8a16', `Found in ag-grid/${repoName}`],
        ...shards.map((shard) => [`shard:${shard}`, 'ededed', `Found by the ${shard} review shard`]),
        [WONT_DO_LABEL, '000000', 'Accepted risk: security reviews will not report this finding again'],
    ];
    for (const [name, colour, description] of wanted) {
        await client.ensureLabel(name, colour, description);
    }
}
await attempt('create the labels', () => ensureLabels([...new Set(plan.reviews.map((r) => r.shard))]));

function issueBody(f) {
    const file = normaliseFile(f.file);
    const fileUrl = `https://github.com/${GITHUB_REPOSITORY}/blob/${GITHUB_SHA}/${file.split('/').map(encodeURIComponent).join('/')}#L${f.line}`;
    return [
        `**Severity:** ${f.severity} · **Confidence:** ${f.confidence} · **Category:** ${f.category}`,
        `**Location:** [${safe(file)}:${f.line}](${fileUrl}) in \`${String(f.symbol ?? '').replace(/[`\r\n]/g, '')}\``,
        `**Found by:** [security review run](${RUN_URL}) at ${commitLink}, shard \`${f.shard}\``,
        '',
        '### What',
        safe(f.description),
        '',
        '### Exploit',
        ...asList(f.exploit_scenario).map((step, i) => `${i + 1}. ${safe(step)}`),
        '',
        '### Fix',
        ...asList(f.recommendation).map((change) => `- ${safe(change)}`),
        '',
        '---',
        `Close this issue when it is fixed; later reviews also close it once the code no longer has the vulnerability. To accept the risk instead, add the \`${WONT_DO_LABEL}\` label: reviews will then never report this finding again for this file and \`symbol\`.`,
        '',
        metadataComment({
            fingerprint: f.fingerprint,
            repo: repoName,
            file,
            category: f.category,
            symbol: f.symbol,
        }),
    ].join('\n');
}

const issueLabels = (f, existing = []) => [
    ...existing.filter((l) => !/^(severity|shard|repo):/.test(l)),
    `severity:${f.severity}`,
    `repo:${repoName}`,
    `shard:${f.shard}`,
];

// A second vulnerability of the same category in the same function shares the fingerprint, and so
// the issue: one issue per function and category, which is also what "wont do" accepts. Its details
// are added to that issue as a comment rather than dropped.
const issueThisRun = new Map();
async function addInstance(f) {
    const issue = issueThisRun.get(f.fingerprint);
    if (!issue) {
        return;
    }
    if (issue.wontDo) {
        changes.suppressed++;
        return;
    }
    await attempt(`add a finding to #${issue.number}`, async () => {
        await client.comment(
            issue.number,
            [
                `Another ${f.category} finding in the same function, from the [security review](${RUN_URL}) at ${commitLink}: \`${f.file}:${f.line}\`, ${f.severity} severity.`,
                '',
                `**${safe(f.title)}**`,
                '',
                safe(f.description),
                '',
                ...asList(f.exploit_scenario).map((step, i) => `${i + 1}. ${safe(step)}`),
                '',
                ...asList(f.recommendation).map((change) => `- ${safe(change)}`),
            ].join('\n')
        );
        changes.added.push({ ...f, number: issue.number, url: issue.url });
    });
}

// 1-4: findings
const seen = new Set();
for (const name of withFindings) {
    const review = reviewsByName.get(name);
    const result = readJson(`${name}.json`, { findings: [] });
    for (const raw of result.findings ?? []) {
        if (SEVERITIES.indexOf(raw.severity) > SEVERITIES.indexOf(TRACK_SEVERITY)) {
            continue;
        }
        const f = { ...raw, file: toRepoPath(raw.file), shard: review?.shard ?? name };
        // Fail the sync rather than lose it: a failed run is not used as a changed-files base, and the
        // Slack report then posts every finding, this one included
        if (!isSafePath(f.file) || !existsSync(f.file)) {
            changes.invalid++;
            errors++;
            continue;
        }
        f.fingerprint = fingerprintOf(repoName, f);
        if (seen.has(f.fingerprint)) {
            await addInstance(f);
            continue;
        }
        seen.add(f.fingerprint);

        const existing = issueFor.get(f.fingerprint);
        if (existing) {
            issueThisRun.set(f.fingerprint, existing);
        }
        if (existing?.wontDo) {
            changes.suppressed++;
            continue;
        }
        if (existing?.state === 'open') {
            changes.stillOpen++;
            if (existing.severity !== f.severity) {
                if (
                    await attempt(`update the severity of #${existing.number}`, () =>
                        client.setLabels(existing.number, issueLabels(f, existing.labels))
                    )
                ) {
                    changes.updated++;
                }
            }
            continue;
        }
        if (existing) {
            if (!canClose) {
                changes.skippedClosing++;
                continue;
            }
            await attempt(`reopen #${existing.number}`, async () => {
                await client.updateIssue(existing.number, { state: 'open' });
                await client.setLabels(existing.number, issueLabels(f, existing.labels));
                await client.comment(
                    existing.number,
                    `Found again by the [security review](${RUN_URL}) at ${commitLink}, so this has been reopened. Current location: \`${f.file}:${f.line}\`, ${f.severity} severity.`
                );
                changes.reopened.push({ ...f, number: existing.number, url: existing.url });
            });
            continue;
        }
        await attempt('open an issue for a new finding', async () => {
            const issue = await client.createIssue({
                // Titles render only code spans, so only mentions need neutralising
                title: `[${repoName}] ${String(f.title ?? '')
                    .trim()
                    .replace(/@(?=[A-Za-z0-9])/g, '@\u200b')
                    .slice(0, 200)}`,
                body: issueBody(f),
                labels: issueLabels(f),
            });
            changes.created.push({ ...f, number: issue.number, url: issue.html_url });
            issueThisRun.set(f.fingerprint, { number: issue.number, url: issue.html_url, wontDo: false });
        });
    }
}

async function close(issue, reason, comment) {
    if (!canClose) {
        changes.skippedClosing++;
        return;
    }
    await attempt(`close #${issue.number}`, async () => {
        await client.comment(issue.number, comment);
        await client.updateIssue(issue.number, { state: 'closed', state_reason: 'completed' });
        changes.closed.push({
            number: issue.number,
            url: issue.url,
            title: issue.title,
            severity: issue.severity,
            reason,
        });
    });
}

// 5: verdicts on open issues. Only for an issue whose file was in that review.
const closedNumbers = new Set();
for (const name of completed) {
    const review = reviewsByName.get(name);
    const files = new Set(review?.files ?? []);
    const result = readJson(`${name}.json`, { known_issues: [] });
    for (const verdict of result.known_issues ?? []) {
        const issue = issueByNumber.get(verdict.issue);
        // A confirmed open issue counts towards "found again and still open", once
        if (
            verdict.verdict === 'still_present' &&
            issue?.state === 'open' &&
            !issue.wontDo &&
            files.has(issue.file) &&
            !seen.has(issue.fingerprint)
        ) {
            seen.add(issue.fingerprint);
            changes.stillOpen++;
            continue;
        }
        if (
            verdict.verdict !== 'fixed' ||
            !issue ||
            issue.state !== 'open' ||
            issue.wontDo ||
            !files.has(issue.file) ||
            seen.has(issue.fingerprint) ||
            closedNumbers.has(issue.number)
        ) {
            continue;
        }
        closedNumbers.add(issue.number);
        await close(
            issue,
            'fixed',
            `The [security review](${RUN_URL}) at ${commitLink} found this fixed, so it has been closed: ${safe(verdict.reason)}`
        );
    }
}

// 6: open issues on files that no longer exist
for (const issue of known) {
    if (
        issue.state === 'open' &&
        !issue.wontDo &&
        !closedNumbers.has(issue.number) &&
        isSafePath(issue.file) &&
        !existsSync(issue.file)
    ) {
        closedNumbers.add(issue.number);
        await close(issue, 'deleted', `\`${issue.file}\` no longer exists at ${commitLink}, so this has been closed.`);
    }
}

writeFileSync(join(OUT_DIR, 'changes.json'), JSON.stringify(changes));
console.log(
    `Findings repo: ${changes.created.length} opened, ${changes.reopened.length} reopened, ${changes.closed.length} closed, ` +
        `${changes.stillOpen} still open, ${changes.suppressed} suppressed by "${WONT_DO_LABEL}"` +
        (changes.skippedClosing ? `, ${changes.skippedClosing} closes/reopens skipped off ${DEFAULT_BRANCH}` : '') +
        (changes.invalid ? `, ${changes.invalid} findings not tracked: their file path is not a file in the repo` : '')
);
if (errors > 0) {
    console.log(`::error::${errors} findings repo updates failed`);
    process.exit(1);
}
