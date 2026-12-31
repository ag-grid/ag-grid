// Shared by load-known-issues.mjs and sync-issues.mjs: the GitHub API client for the private findings
// repo, and how a finding is identified across reviews.
//
// Every finding is one issue. Its identity is a fingerprint of repo + file + category + symbol + sink
// (the operation where it happens), so separate vulnerabilities in one function get separate issues: the
// line is left out because unrelated edits move it. The fingerprint and the fields it is made from
// are kept in a hidden comment at the end of the issue body:
//
//   <!-- security-finding {"fingerprint":"…","repo":"ag-grid","file":"…","category":"xss","symbol":"…"} -->
//
// Labels: severity:<level>, repo:<repo>, shard:<shard>, and "wont do" when the team has accepted the
// risk. An issue labelled "wont do" suppresses its fingerprint for good, whether open or closed.
//
// Never prints issue titles or bodies: the consumer repo's workflow log may be public.
import { createHash } from 'node:crypto';

export const WONT_DO_LABEL = 'wont do';
export const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const METADATA_PATTERN = /<!-- security-finding (\{.*?\}) -->/gs;
const METADATA_FIELDS = ['fingerprint', 'repo', 'file', 'category', 'symbol', 'sink'];

export const normaliseFile = (file) => String(file ?? '').replace(/^\.?\//, '');

// Symbols differ only in punctuation and case between reviews ("Foo.bar()" vs "foo.bar"), so those don't count
const normaliseSymbol = (symbol) =>
    String(symbol ?? '')
        .toLowerCase()
        .replace(/\(.*?\)/g, '')
        .replace(/[^a-z0-9_$.<>#-]/g, '');

export function fingerprintOf(repo, { file, category, symbol, sink }) {
    const key = [repo, normaliseFile(file), category, normaliseSymbol(symbol), normaliseSymbol(sink)].join('\n');
    return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

// <, > and & are written as JSON \u escapes, so model-written text (e.g. a symbol containing "-->") can't
// end the comment and render as HTML. JSON.parse reads them back unchanged.
export const metadataComment = (metadata) =>
    `<!-- security-finding ${JSON.stringify(metadata).replace(/[<>&]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)} -->`;

// The marker this action writes is always last in the body, so a marker quoted earlier in the
// finding text (or added in an edit) is ignored. Only the known string fields are taken.
export function parseMetadata(body) {
    const match = [...String(body ?? '').matchAll(METADATA_PATTERN)].pop();
    if (!match) {
        return undefined;
    }
    try {
        const parsed = JSON.parse(match[1]);
        return Object.fromEntries(
            METADATA_FIELDS.filter((key) => typeof parsed[key] === 'string').map((key) => [key, parsed[key]])
        );
    } catch {
        return undefined;
    }
}

export function createClient({ token, repo }) {
    if (!token) {
        throw new Error('No token for the findings repo');
    }
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) {
        throw new Error('The findings repo must be owner/name');
    }

    async function request(method, path, body) {
        for (let attempt = 0; ; attempt++) {
            const response = await fetch(`${process.env.GITHUB_API_URL || 'https://api.github.com'}${path}`, {
                method,
                headers: {
                    Accept: 'application/vnd.github+json',
                    Authorization: `Bearer ${token}`,
                    'X-GitHub-Api-Version': '2022-11-28',
                    'User-Agent': 'claude-security-review',
                },
                body: body === undefined ? undefined : JSON.stringify(body),
            });
            // Secondary rate limits and transient errors: back off and retry a few times
            if ((response.status === 403 || response.status === 429 || response.status >= 500) && attempt < 4) {
                const retryAfter = Number(response.headers.get('retry-after')) || 0;
                await new Promise((resolve) => setTimeout(resolve, Math.max(retryAfter * 1000, 5000 * 2 ** attempt)));
                continue;
            }
            if (!response.ok) {
                // Status and route only: the response body may quote issue content
                const error = new Error(`GitHub API ${method} ${path.split('?')[0]} returned ${response.status}`);
                error.status = response.status;
                throw error;
            }
            return response.status === 204 ? undefined : response.json();
        }
    }

    async function listIssues(label) {
        const issues = [];
        for (let page = 1; ; page++) {
            const batch = await request(
                'GET',
                `/repos/${repo}/issues?state=all&per_page=100&page=${page}&labels=${encodeURIComponent(label)}`
            );
            issues.push(...batch.filter((issue) => !issue.pull_request));
            if (batch.length < 100) {
                return issues;
            }
        }
    }

    async function ensureLabel(name, color, description) {
        try {
            await request('POST', `/repos/${repo}/labels`, { name, color, description });
        } catch (error) {
            // 422: it already exists
            if (error.status !== 422) {
                throw error;
            }
        }
    }

    return {
        listIssues,
        ensureLabel,
        createIssue: (issue) => request('POST', `/repos/${repo}/issues`, issue),
        updateIssue: (number, fields) => request('PATCH', `/repos/${repo}/issues/${number}`, fields),
        comment: (number, body) => request('POST', `/repos/${repo}/issues/${number}/comments`, { body }),
        setLabels: (number, labels) => request('PUT', `/repos/${repo}/issues/${number}/labels`, { labels }),
    };
}

// The tracked view of an issue, as passed to reviews and used to match findings
export function toKnownIssue(issue) {
    const metadata = parseMetadata(issue.body);
    if (!metadata?.fingerprint) {
        return undefined;
    }
    const labels = issue.labels.map((label) => (typeof label === 'string' ? label : label.name));
    // The issue's own fields come last, so metadata can never override them
    return {
        ...metadata,
        number: issue.number,
        url: issue.html_url,
        title: issue.title,
        state: issue.state,
        stateReason: issue.state_reason ?? null,
        wontDo: labels.includes(WONT_DO_LABEL),
        labels,
        severity: SEVERITIES.find((s) => labels.includes(`severity:${s}`)) ?? null,
        // The "What" section, so a review judging the issue sees what the vulnerability is, not only its title
        description: (/### What\n([\s\S]*?)\n### /.exec(issue.body ?? '')?.[1] ?? '').trim().slice(0, 1500),
    };
}
