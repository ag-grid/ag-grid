// Splits the shards in SHARDS_FILE into reviews small enough for one Claude session to read in full.
//
//   node plan-reviews.mjs > reviews.json
//
// 1. Lists each shard's source files with `git ls-files`, keeping reviewable source and dropping
//    tests, test helpers, fixtures, type declarations, docs examples and build output (see isReviewable).
//    A shard's optional "exclude" paths (files or directories) are left out of that shard.
// 2. Gives every file to one shard only: when two shards cover it (e.g. `src/browser` and
//    `src/browser/ai`), the shard with the longer, more specific path wins.
// 3. When BASE_SHA is set, keeps only files changed since that commit (`git diff BASE_SHA..HEAD`;
//    the checkout needs history back to it). An empty BASE_SHA reviews every file.
// 4. Packs each shard's files, in path order so a directory stays together, into reviews of at most
//    CHUNK_MAX_FILES files and CHUNK_MAX_LINES lines. A file over the line limit is a review of its own.
//
// Prints {"mode", "baseSha", "totalFiles", "reviews": [{"name", "shard", "focus", "files"}]}.
// Review names are <shard>-<n>. Prints only paths and counts, never file contents.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const { SHARDS_FILE, SHARD_FILTER = '', BASE_SHA = '' } = process.env;
const CHUNK_MAX_FILES = Number(process.env.CHUNK_MAX_FILES || 40);
const CHUNK_MAX_LINES = Number(process.env.CHUNK_MAX_LINES || 8000);

const fail = (message) => {
    console.error(`::error::${message}`);
    process.exit(1);
};

if (BASE_SHA && !/^[0-9a-f]{40}$/.test(BASE_SHA)) {
    fail(`BASE_SHA must be a full commit SHA, got [${BASE_SHA}]`);
}
for (const [name, value] of Object.entries({
    CHUNK_MAX_FILES,
    CHUNK_MAX_LINES,
})) {
    if (!Number.isInteger(value) || value < 1) {
        fail(`${name} must be a positive integer, got [${value}]`);
    }
}

const SOURCE_EXTENSIONS = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue|astro|svelte|html|php|py|sh|ya?ml)$/;
// Docs examples: _examples, and the helpers and data under a docs content _shared folder that are symlinked into them
const NOT_REVIEWED = [
    /\.d\.ts$/,
    /(^|\/)(__snapshots__|dist|build|node_modules)\//,
    /(^|\/)_examples\//,
    /(^|\/)content\/_shared\//,
    /\.min\.js$/,
];
// Tests, test helpers, fixtures and benchmarks, wherever they are. A word in a directory name, split on - _ or .:
// tests/, testing/, map-test/, ag-charts-test/, test-utils/, test-harness/, type-tests/, e2e/, __mocks__/,
// map-layering-fixtures/, benchmarks/, ag-studio-ui-benchmarks/. In a file name: x.test.ts, x.spec.ts, x.test-d.ts, x.test-utils.ts, main-test.ts,
// test-utils.ts, test.ts, fixtures.ts, rowDataFixture.ts, bench.mjs, benchmarkHarness.ts, and vitest, jest, karma and playwright config.
// Not .github: CI workflows and actions are reviewed whatever they are called (doc-tests.yml).
// camelCase words are left alone, so product code such as iTestIdService.ts is still reviewed.
const TEST_WORD = '(tests?|testing|spec|fixtures?|mocks?|e2e|benche?s?|benchmarks?|test-utils|test-harness|type-tests)';
const TESTS_AND_FIXTURES = [
    new RegExp(`(^|\\/)(__tests__|__mocks__|([^/]*[-_.])?${TEST_WORD}([-_.][^/]*)?)\\/`, 'i'),
    new RegExp(`(^|\\/)([^/]*[-_.])?${TEST_WORD}([-_.][^/]*)?\\.[^./]+$`, 'i'),
    /Fixtures?\.[^/]+$/,
    /(^|\/)benchmarks?[A-Z][^/]*$/,
    /(^|\/)(vitest|jest|karma|playwright)\.[^/]+$/,
];
// JSON that runs commands or configures CI: package scripts, Nx targets and anything under .github
const EXECUTABLE_JSON = /(^|\/)(package|project|nx)\.json$|^\.github\/.*\.json$/;
const isTestOrFixture = (file) =>
    !file.startsWith('.github/') && TESTS_AND_FIXTURES.some((pattern) => pattern.test(file));
const isReviewable = (file) =>
    (SOURCE_EXTENSIONS.test(file) || EXECUTABLE_JSON.test(file)) &&
    !NOT_REVIEWED.some((pattern) => pattern.test(file)) &&
    !isTestOrFixture(file);

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const normalise = (path) => path.replace(/^\.\//, '').replace(/\/+$/, '');

const { shards } = JSON.parse(readFileSync(SHARDS_FILE, 'utf8'));
if (SHARD_FILTER && !shards.some((s) => s.name === SHARD_FILTER)) {
    fail(`No shard named [${SHARD_FILTER}] in ${SHARDS_FILE}. Shards: ${shards.map((s) => s.name).join(' ')}`);
}

// Every file goes to the shard whose matching path is longest
const owner = new Map();
for (const shard of shards) {
    const excluded = (shard.exclude ?? []).map(normalise);
    const isExcluded = (file) => excluded.some((path) => file === path || file.startsWith(`${path}/`));
    for (const path of shard.paths.map(normalise)) {
        const files = git('ls-files', '-z', '--', path).split('\0').filter(Boolean);
        if (files.length === 0) {
            console.error(`::warning::Shard [${shard.name}]: path ${path} has no tracked files - skipping it`);
        }
        for (const file of files.filter((f) => isReviewable(f) && !isExcluded(f))) {
            const current = owner.get(file);
            if (!current || path.length > current.path.length) {
                owner.set(file, { shard: shard.name, path });
            }
        }
    }
}

// Added and modified files only: a deleted file has nothing left to review. --no-renames, because rename
// detection compares old file contents, which a blob:none checkout would have to fetch, and in a private
// repo it has no credentials to do so. A renamed file shows up as added at its new path.
const changed = BASE_SHA
    ? new Set(
          git('diff', '--name-only', '--no-renames', '-z', '--diff-filter=AM', `${BASE_SHA}..HEAD`)
              .split('\0')
              .filter(Boolean)
      )
    : undefined;

const lineCount = (file) => {
    try {
        return readFileSync(file, 'utf8').split('\n').length;
    } catch {
        return 0;
    }
};

const reviews = [];
let totalFiles = 0;
for (const shard of shards) {
    if (SHARD_FILTER && shard.name !== SHARD_FILTER) {
        continue;
    }
    const files = [...owner]
        .filter(([file, o]) => o.shard === shard.name && (!changed || changed.has(file)))
        .map(([file]) => file)
        .sort();
    totalFiles += files.length;

    let chunk = [];
    let lines = 0;
    const flush = () => {
        if (chunk.length > 0) {
            reviews.push({
                name: `${shard.name}-${reviews.filter((r) => r.shard === shard.name).length + 1}`,
                shard: shard.name,
                focus: shard.focus ?? '',
                files: chunk,
            });
        }
        chunk = [];
        lines = 0;
    };
    for (const file of files) {
        const n = lineCount(file);
        if (chunk.length > 0 && (chunk.length >= CHUNK_MAX_FILES || lines + n > CHUNK_MAX_LINES)) {
            flush();
        }
        chunk.push(file);
        lines += n;
    }
    flush();
}

process.stdout.write(
    JSON.stringify({
        mode: BASE_SHA ? 'changed' : 'full',
        baseSha: BASE_SHA,
        totalFiles,
        reviews,
    })
);
