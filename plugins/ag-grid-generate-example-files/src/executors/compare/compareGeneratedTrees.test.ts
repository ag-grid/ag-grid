import fs from 'fs';
import os from 'os';
import path from 'path';

import type { InternalFramework } from '../generate/generator/types';
import type { ParityException } from './compareGeneratedTrees';
import { compareGeneratedTrees, readParityExceptions, renderComparisonMarkdown } from './compareGeneratedTrees';

const MAIN_TS = ['import { createGrid } from "ag-grid-community";', '', 'const a = 1;', 'const b = 2;', 'const c = 3;'];

function contents(main: string[] = MAIN_TS, extra: Record<string, unknown> = {}) {
    return {
        isEnterprise: false,
        entryFileName: 'main.ts',
        files: { 'main.ts': main.join('\n'), 'index.html': '<div id="myGrid"></div>' },
        packageJson: { name: 'ag-grid-example', dependencies: { 'ag-grid-community': '37.0.0' } },
        ...extra,
    };
}

let tmpDir: string;
let oldRoot: string;
let newRoot: string;

function write(root: string, exampleId: string, value: unknown, framework: InternalFramework = 'typescript') {
    const [page, example] = exampleId.split('/');
    const dir = path.join(root, page, '_examples', example, framework);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'contents.json'), typeof value === 'string' ? value : JSON.stringify(value));
}

function writeBoth(exampleId: string, oldValue: unknown, newValue: unknown = oldValue) {
    write(oldRoot, exampleId, oldValue);
    write(newRoot, exampleId, newValue);
}

function compare(exceptions: ParityException[] = [], examples?: string[]) {
    return compareGeneratedTrees({
        oldRoot,
        newRoot,
        frameworks: ['typescript'],
        exceptions: { typescript: exceptions },
        examples,
    });
}

const changedMain = (value: string) => MAIN_TS.map((line) => (line === 'const b = 2;' ? value : line));

beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-generated-trees-'));
    oldRoot = path.join(tmpDir, 'old');
    newRoot = path.join(tmpDir, 'new');
});

afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('compareGeneratedTrees', () => {
    it('reports identical trees as ok', () => {
        writeBoth('grid-api/basic', contents());
        writeBoth('filtering/simple', contents());

        const report = compare();

        expect(report.ok).toBe(true);
        expect(report.frameworks).toEqual([
            { framework: 'typescript', examplesCompared: 2, identical: 2, groups: [], exceptionMismatches: [] },
        ]);
    });

    it('ignores differences in object key order', () => {
        const value = contents();
        const reordered = Object.fromEntries(Object.entries(value).reverse());
        reordered.packageJson = { dependencies: value.packageJson.dependencies, name: value.packageJson.name };
        writeBoth('grid-api/basic', value, reordered);

        const report = compare();

        expect(report.ok).toBe(true);
        expect(report.frameworks[0].identical).toBe(1);
    });

    it('reports a changed file line as an unexplained group naming the example', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain('const b = 20;')));
        writeBoth('filtering/simple', contents());

        const report = compare();

        expect(report.ok).toBe(false);
        expect(report.frameworks[0].identical).toBe(1);
        expect(report.frameworks[0].groups).toEqual([
            {
                hunks: [
                    [
                        'main.ts',
                        ' import { createGrid } from "ag-grid-community";',
                        ' ',
                        ' const a = 1;',
                        '-const b = 2;',
                        '+const b = 20;',
                        ' const c = 3;',
                    ].join('\n'),
                ],
                explainedBy: [null],
                explained: false,
                examples: ['grid-api/basic'],
            },
        ]);
    });

    it('groups examples with the same change once page and example names are normalised', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain("load('grid-api/_examples/basic');")));
        writeBoth('filtering/simple', contents(), contents(changedMain("load('filtering/_examples/simple');")));

        const { groups } = compare().frameworks[0];

        expect(groups).toHaveLength(1);
        expect(groups[0].examples).toEqual(['filtering/simple', 'grid-api/basic']);
        expect(groups[0].hunks[0]).toContain("+load('<page>/_examples/<example>');");
    });

    it('only replaces page and example names that are whole path segments', () => {
        writeBoth(
            'dev-tools/dev',
            contents(),
            contents(changedMain("const dev = devDependencies('dev-tools-extra/_examples/dev/main.ts');"))
        );

        const { groups } = compare().frameworks[0];

        expect(groups[0].hunks[0]).toContain(
            "+const dev = devDependencies('dev-tools-extra/_examples/<example>/main.ts');"
        );
    });

    it('treats contents.json missing on the new side as a difference', () => {
        writeBoth('grid-api/basic', contents());
        write(oldRoot, 'filtering/simple', contents());

        const report = compare();

        expect(report.ok).toBe(false);
        expect(report.frameworks[0].examplesCompared).toBe(2);
        expect(report.frameworks[0].groups).toEqual([
            {
                hunks: ['contents.json: missing in new'],
                explainedBy: [null],
                explained: false,
                examples: ['filtering/simple'],
            },
        ]);
    });

    it('diffs an excluded variant, which has no files, against a generated one', () => {
        writeBoth('grid-api/basic', { excluded: true, supportedFrameworks: ['vanilla'] }, contents());

        const { groups } = compare().frameworks[0];

        expect(groups).toHaveLength(1);
        expect(groups[0].hunks.map((hunk) => hunk.split('\n')[0])).toEqual([
            'contents.json (fields)',
            'index.html (missing in old)',
            'main.ts (missing in old)',
        ]);
    });

    it('is ok when an exception explains the difference for exactly its recorded examples', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain('const b = 20;')));
        writeBoth('filtering/simple', contents(), contents(changedMain('const b = 20;')));

        const report = compare([
            { pattern: '\\+const b = 20;', reason: 'test', examples: ['grid-api/basic', 'filtering/simple'] },
        ]);

        expect(report.ok).toBe(true);
        expect(report.frameworks[0].groups[0]).toMatchObject({ explainedBy: [0], explained: true });
        expect(report.frameworks[0].exceptionMismatches).toEqual([]);
    });

    it('is not ok when an exception matches a different example set than recorded', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain('const b = 20;')));
        writeBoth('filtering/simple', contents(), contents(changedMain('const b = 20;')));

        const report = compare([
            { pattern: '\\+const b = 20;', reason: 'test', examples: ['grid-api/basic', 'grid-api/other'] },
        ]);

        expect(report.ok).toBe(false);
        expect(report.frameworks[0].groups[0].explained).toBe(true);
        expect(report.frameworks[0].exceptionMismatches).toEqual([
            {
                index: 0,
                pattern: '\\+const b = 20;',
                expected: ['grid-api/basic', 'grid-api/other'],
                actual: ['filtering/simple', 'grid-api/basic'],
            },
        ]);
    });

    it('is not ok when an exception matches nothing, even with no recorded examples', () => {
        writeBoth('grid-api/basic', contents());

        const report = compare([{ pattern: 'never', reason: 'stale', examples: [] }]);

        expect(report.ok).toBe(false);
        expect(report.frameworks[0].exceptionMismatches).toEqual([
            { index: 0, pattern: 'never', expected: [], actual: [] },
        ]);
    });

    it('checks exceptions only against the examples of a subset run', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain('const b = 20;')));
        writeBoth('filtering/simple', contents());
        const exception = { pattern: '\\+const b = 20;', reason: 'test', examples: ['grid-api/basic'] };

        expect(compare([exception], ['filtering/simple']).ok).toBe(true);
        expect(compare([exception], ['grid-api/basic']).ok).toBe(true);
        expect(
            compare([{ ...exception, examples: ['grid-api/basic', 'filtering/simple'] }], ['filtering/simple']).ok
        ).toBe(false);
    });

    it('lets the first matching exception in file order claim a hunk', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain('const b = 20;')));

        const report = compare([
            { pattern: 'const b', reason: 'first', examples: ['grid-api/basic'] },
            { pattern: '20', reason: 'second', examples: ['grid-api/basic'] },
        ]);

        expect(report.frameworks[0].groups[0].explainedBy).toEqual([0]);
        expect(report.frameworks[0].exceptionMismatches.map(({ index, actual }) => ({ index, actual }))).toEqual([
            { index: 1, actual: [] },
        ]);
    });

    it('produces a sorted, byte-identical report across runs', () => {
        writeBoth('zeta/b', contents(), contents(changedMain('const b = 20;')));
        writeBoth('alpha/a', contents(), contents(changedMain('const b = 20;')));
        writeBoth('beta/c', contents(), contents(changedMain('const b = 30;')));

        const first = compareGeneratedTrees({
            oldRoot,
            newRoot,
            frameworks: ['vanilla', 'typescript'],
            exceptions: {},
            examples: ['zeta/b', 'beta/c', 'alpha/a'],
        });
        const second = compareGeneratedTrees({
            oldRoot,
            newRoot,
            frameworks: ['typescript', 'vanilla'],
            exceptions: {},
        });

        expect(JSON.stringify(first)).toBe(JSON.stringify(second));
        expect(first.frameworks.map(({ framework }) => framework)).toEqual(['typescript', 'vanilla']);
        expect(first.frameworks[0].groups.map(({ examples }) => examples)).toEqual([['alpha/a', 'zeta/b'], ['beta/c']]);
        expect(JSON.stringify(first)).not.toContain(tmpDir);
    });
});

describe('readParityExceptions', () => {
    it('reads each framework file and treats a missing one as empty', () => {
        const exception = { pattern: 'x', reason: 'y', examples: ['a/b'] };
        fs.writeFileSync(path.join(tmpDir, 'typescript.json'), JSON.stringify({ exceptions: [exception] }));

        expect(readParityExceptions(tmpDir, ['typescript', 'vanilla'])).toEqual({
            typescript: [exception],
            vanilla: [],
        });
    });
});

describe('renderComparisonMarkdown', () => {
    it('lists unexplained groups and exception match-set deltas', () => {
        writeBoth('grid-api/basic', contents(), contents(changedMain('const b = 20;')));
        writeBoth('filtering/simple', contents(), contents(changedMain('const b = 30;')));

        const markdown = renderComparisonMarkdown(
            compare([{ pattern: '\\+const b = 30;', reason: 'test', examples: ['grid-api/other'] }])
        );

        expect(markdown).toContain('| typescript | 2 | 0 | 2 | 1 | 1 |');
        expect(markdown).toContain('Examples (1): `grid-api/basic`');
        expect(markdown).toContain('+const b = 20;');
        expect(markdown).not.toContain('unexplained group 2');
        expect(markdown).toContain('- Recorded but no longer matched: `grid-api/other`');
        expect(markdown).toContain('- Matched but not recorded: `filtering/simple`');
    });
});
