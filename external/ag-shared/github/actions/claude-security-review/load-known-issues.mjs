// Loads this repo's tracked findings from the findings repo, so each review can be told which issues
// are already open for its files and which the team has accepted ("wont do").
//
//   FINDINGS_REPO=ag-grid/security-findings FINDINGS_TOKEN=… node load-known-issues.mjs
//
// Writes OUT_DIR/known-issues.json: [{number, state, wontDo, fingerprint, file, category, symbol, …}].
// Prints only counts.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createClient, toKnownIssue } from './findings-repo.mjs';

const { FINDINGS_REPO, FINDINGS_TOKEN, GITHUB_REPOSITORY, OUT_DIR } = process.env;
const repoName = GITHUB_REPOSITORY.split('/')[1];

try {
    const client = createClient({ token: FINDINGS_TOKEN, repo: FINDINGS_REPO });
    const known = (await client.listIssues(`repo:${repoName}`)).map(toKnownIssue).filter(Boolean);
    writeFileSync(join(OUT_DIR, 'known-issues.json'), JSON.stringify(known));
    const open = known.filter((k) => k.state === 'open' && !k.wontDo).length;
    const wontDo = known.filter((k) => k.wontDo).length;
    console.log(`Known issues for ${repoName}: ${open} open, ${wontDo} wont do, ${known.length} in all`);
} catch (error) {
    console.log(`::error::Could not load the known issues from ${FINDINGS_REPO}: ${error.message}`);
    process.exit(1);
}
