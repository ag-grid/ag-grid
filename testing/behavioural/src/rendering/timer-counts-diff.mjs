#!/usr/bin/env node
/**
 * Compares the timer counts two runs of the timer-counts tests printed, such as `latest` against an older release.
 *
 *   AG_TEST_REPORT=1 ./behave.sh --project behavioural timer-counts      # in each checkout; note its log path
 *   node testing/behavioural/src/rendering/timer-counts-diff.mjs <base output.log> <test output.log>
 *
 * Lists every phase whose count differs by over 20% and at least 5, biggest change first. A checkout that fails the
 * tests' ceilings still reports, as the counts print before the check.
 */
import { readFileSync } from 'node:fs';

const KINDS = ['timeout', 'interval', 'raf'];
const MIN_CHANGE = 5;
const CHANGE_FRACTION = 0.2;

const [baseLog, testLog] = process.argv.slice(2);
if (!baseLog || !testLog) {
    console.error('usage: timer-counts-diff.mjs <base output.log> <test output.log>');
    process.exit(2);
}

/** `suite|module|scenario|phase` → counts, from the lines `checkTimerCounts` printed. */
function read(path) {
    const counts = new Map();
    for (const line of readFileSync(path, 'utf-8').split('\n')) {
        const match = /TIMERS\|count\|(.+)\|timeout=(\d+) interval=(\d+) raf=(\d+)\s*$/.exec(line);
        if (match) {
            counts.set(match[1], { timeout: +match[2], interval: +match[3], raf: +match[4] });
        }
    }
    return counts;
}

const base = read(baseLog);
const test = read(testLog);
const changed = (a, b, kind) =>
    Math.abs(b[kind] - a[kind]) >= MIN_CHANGE &&
    Math.abs(b[kind] - a[kind]) > CHANGE_FRACTION * Math.max(a[kind], b[kind]);

const rows = [];
for (const [key, a] of base) {
    const b = test.get(key);
    if (b && KINDS.some((kind) => changed(a, b, kind))) {
        rows.push({ key, a, b, rise: KINDS.reduce((sum, kind) => sum + b[kind] - a[kind], 0) });
    }
}
rows.sort((x, y) => Math.abs(y.rise) - Math.abs(x.rise));

console.log(`${base.size} phases in base, ${test.size} in test, ${rows.length} changed (base → test)`);
for (const { key, a, b } of rows) {
    const cells = KINDS.filter((kind) => changed(a, b, kind)).map((kind) => `${kind} ${a[kind]} → ${b[kind]}`);
    console.log(`  ${cells.join(', ').padEnd(44)} ${key}`);
}
const onlyBase = [...base.keys()].filter((key) => !test.has(key));
const onlyTest = [...test.keys()].filter((key) => !base.has(key));
if (onlyBase.length || onlyTest.length) {
    console.log(`only in base: ${onlyBase.length}, only in test: ${onlyTest.length} (a scenario one side did not run)`);
}
