import { existsSync, readFileSync, readdirSync } from 'fs';
import path from 'path';

import type { InternalFramework } from '../generate/generator/types';
import { diffHunks } from './lineDiff';

export interface ParityException {
    pattern: string;
    reason: string;
    examples: string[];
}

export interface ParityExceptionFile {
    exceptions: ParityException[];
}

export interface DifferenceGroup {
    /** Sorted unique normalised hunks shared by every example in the group. */
    hunks: string[];
    /** Per hunk, the index of the exception that claims it, or `null` when none does. */
    explainedBy: (number | null)[];
    explained: boolean;
    examples: string[];
}

export interface ExceptionMismatch {
    index: number;
    pattern: string;
    expected: string[];
    actual: string[];
}

export interface FrameworkComparison {
    framework: InternalFramework;
    examplesCompared: number;
    identical: number;
    groups: DifferenceGroup[];
    exceptionMismatches: ExceptionMismatch[];
}

export interface ComparisonReport {
    ok: boolean;
    frameworks: FrameworkComparison[];
}

const EXAMPLES_DIR = '_examples';
const CONTENTS_FILE = 'contents.json';
const FIELDS_LABEL = 'contents.json (fields)';
const HUNK_SEPARATOR = '\n\u0000\n';

const sorted = (values: Iterable<string>): string[] => [...new Set(values)].sort();

function listDirs(dir: string): string[] {
    if (!existsSync(dir)) {
        return [];
    }
    return readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
}

function listExampleIds(root: string): string[] {
    return listDirs(root).flatMap((page) =>
        listDirs(path.join(root, page, EXAMPLES_DIR)).map((example) => `${page}/${example}`)
    );
}

function readContents(root: string, exampleId: string, framework: InternalFramework): string | undefined {
    const [page, example] = exampleId.split('/');
    const file = path.join(root, page, EXAMPLES_DIR, example, framework, CONTENTS_FILE);
    return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

function sortKeys(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(sortKeys);
    }
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])])
        );
    }
    return value;
}

function labelHunks(label: string, oldText: string | undefined, newText: string | undefined): string[] {
    const suffix = oldText === undefined ? ' (missing in old)' : newText === undefined ? ' (missing in new)' : '';
    return diffHunks(oldText, newText).map((hunk) => `${label}${suffix}\n${hunk}`);
}

function diffContents(oldRaw: string | undefined, newRaw: string | undefined): string[] {
    if (oldRaw === undefined || newRaw === undefined) {
        return [`${CONTENTS_FILE}: missing in ${oldRaw === undefined ? 'old' : 'new'}`];
    }
    if (oldRaw === newRaw) {
        return [];
    }

    const { files: oldFiles = {}, ...oldFields } = sortKeys(JSON.parse(oldRaw)) as Record<string, any>;
    const { files: newFiles = {}, ...newFields } = sortKeys(JSON.parse(newRaw)) as Record<string, any>;

    const hunks: string[] = [];
    for (const name of sorted([...Object.keys(oldFiles), ...Object.keys(newFiles)])) {
        if (oldFiles[name] !== newFiles[name]) {
            hunks.push(...labelHunks(name, oldFiles[name], newFiles[name]));
        }
    }
    const oldFieldsText = JSON.stringify(oldFields, null, 2);
    const newFieldsText = JSON.stringify(newFields, null, 2);
    if (oldFieldsText !== newFieldsText) {
        hunks.push(...labelHunks(FIELDS_LABEL, oldFieldsText, newFieldsText));
    }
    return hunks;
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normaliseHunk(hunk: string, exampleId: string): string {
    const [page, example] = exampleId.split('/');
    const names: [string, string][] = [
        [page, '<page>'],
        [example, '<example>'],
    ];
    return names.reduce((text, [name, placeholder]) => {
        const escaped = escapeRegExp(name);
        const pathSegment = new RegExp(`(?<=/)${escaped}(?![\\w-])|(?<![\\w-])${escaped}(?=/)`, 'g');
        return text.replace(pathSegment, placeholder);
    }, hunk);
}

function compileExceptions(framework: InternalFramework, exceptions: ParityException[]): RegExp[] {
    return exceptions.map((exception, index) => {
        try {
            return new RegExp(exception.pattern);
        } catch (e) {
            throw new Error(`Invalid pattern in ${framework} parity exception ${index}`, { cause: e });
        }
    });
}

function compareFramework(
    oldRoot: string,
    newRoot: string,
    framework: InternalFramework,
    exampleIds: string[],
    exceptions: ParityException[],
    subset: Set<string> | undefined
): FrameworkComparison {
    const patterns = compileExceptions(framework, exceptions);
    const examplesByKey = new Map<string, string[]>();
    let examplesCompared = 0;
    let identical = 0;

    for (const exampleId of exampleIds) {
        const oldRaw = readContents(oldRoot, exampleId, framework);
        const newRaw = readContents(newRoot, exampleId, framework);
        if (oldRaw === undefined && newRaw === undefined) {
            continue;
        }
        examplesCompared++;
        const hunks = sorted(diffContents(oldRaw, newRaw).map((hunk) => normaliseHunk(hunk, exampleId)));
        if (hunks.length === 0) {
            identical++;
            continue;
        }
        const key = hunks.join(HUNK_SEPARATOR);
        examplesByKey.set(key, [...(examplesByKey.get(key) ?? []), exampleId]);
    }

    const actualByException = exceptions.map(() => new Set<string>());
    const groups = [...examplesByKey.keys()].sort().map((key): DifferenceGroup => {
        const hunks = key.split(HUNK_SEPARATOR);
        const examples = examplesByKey.get(key)!;
        const explainedBy = hunks.map((hunk) => {
            const index = patterns.findIndex((pattern) => pattern.test(hunk));
            return index === -1 ? null : index;
        });
        for (const index of explainedBy) {
            if (index !== null) {
                examples.forEach((exampleId) => actualByException[index].add(exampleId));
            }
        }
        return { hunks, explainedBy, explained: explainedBy.every((index) => index !== null), examples };
    });

    const exceptionMismatches = exceptions.flatMap((exception, index): ExceptionMismatch[] => {
        // A run over a subset of examples can only confirm the recorded examples inside that subset.
        const expected = sorted(exception.examples.filter((exampleId) => !subset || subset.has(exampleId)));
        const actual = sorted(actualByException[index]);
        const sameSet = expected.join('\n') === actual.join('\n');
        const matches = sameSet && (actual.length > 0 || expected.length < exception.examples.length);
        return matches ? [] : [{ index, pattern: exception.pattern, expected, actual }];
    });

    return { framework, examplesCompared, identical, groups, exceptionMismatches };
}

/** Compares two generated example trees (`<root>/<page>/_examples/<example>/<framework>/contents.json`) framework by framework. */
export function compareGeneratedTrees(options: {
    oldRoot: string;
    newRoot: string;
    frameworks: InternalFramework[];
    exceptions: Partial<Record<InternalFramework, ParityException[]>>;
    /** Restricts the comparison to these example ids; exceptions are then checked against this subset only. */
    examples?: string[];
}): ComparisonReport {
    const { oldRoot, newRoot, exceptions } = options;
    const exampleIds = sorted(options.examples ?? [...listExampleIds(oldRoot), ...listExampleIds(newRoot)]);
    const frameworks = (sorted(options.frameworks) as InternalFramework[]).map((framework) =>
        compareFramework(
            oldRoot,
            newRoot,
            framework,
            exampleIds,
            exceptions[framework] ?? [],
            options.examples && new Set(options.examples)
        )
    );
    const ok = frameworks.every(
        ({ groups, exceptionMismatches }) =>
            exceptionMismatches.length === 0 && groups.every((group) => group.explained)
    );
    return { ok, frameworks };
}

/** Reads `<dir>/<framework>.json` parity exception files; a missing file means no exceptions. */
export function readParityExceptions(
    dir: string,
    frameworks: InternalFramework[]
): Partial<Record<InternalFramework, ParityException[]>> {
    return Object.fromEntries(
        frameworks.map((framework) => {
            const file = path.join(dir, `${framework}.json`);
            const parsed: ParityExceptionFile = existsSync(file)
                ? JSON.parse(readFileSync(file, 'utf8'))
                : { exceptions: [] };
            return [framework, parsed.exceptions];
        })
    );
}

const MAX_PRINTED_HUNKS = 10;
const MAX_PRINTED_HUNK_LINES = 40;

function renderHunk(hunk: string): string {
    const lines = hunk.split('\n');
    const shown = lines.slice(0, MAX_PRINTED_HUNK_LINES);
    if (lines.length > shown.length) {
        shown.push(`… (${lines.length - shown.length} more lines)`);
    }
    return ['```diff', ...shown, '```'].join('\n');
}

function renderList(values: string[]): string {
    return values.length === 0 ? '(none)' : values.map((value) => `\`${value}\``).join(', ');
}

/** Renders a comparison report as Markdown: a per-framework summary, unexplained groups and exception mismatches. */
export function renderComparisonMarkdown(report: ComparisonReport): string {
    const out: string[] = [
        `# Generator comparison: ${report.ok ? 'OK' : 'FAILED'}`,
        '',
        '| Framework | Compared | Identical | Groups | Unexplained groups | Exception mismatches |',
        '| --- | --- | --- | --- | --- | --- |',
    ];
    for (const { framework, examplesCompared, identical, groups, exceptionMismatches } of report.frameworks) {
        const unexplained = groups.filter((group) => !group.explained).length;
        out.push(
            `| ${framework} | ${examplesCompared} | ${identical} | ${groups.length} | ${unexplained} | ${exceptionMismatches.length} |`
        );
    }

    for (const { framework, groups, exceptionMismatches } of report.frameworks) {
        groups
            .filter((group) => !group.explained)
            .forEach((group, index) => {
                out.push('', `## ${framework}: unexplained group ${index + 1}`, '');
                out.push(`Examples (${group.examples.length}): ${renderList(group.examples)}`, '');
                const unexplainedHunks = group.hunks.filter((_, hunkIndex) => group.explainedBy[hunkIndex] === null);
                out.push(...unexplainedHunks.slice(0, MAX_PRINTED_HUNKS).map(renderHunk));
                if (unexplainedHunks.length > MAX_PRINTED_HUNKS) {
                    out.push(`… (${unexplainedHunks.length - MAX_PRINTED_HUNKS} more hunks)`);
                }
            });

        for (const { index, pattern, expected, actual } of exceptionMismatches) {
            const missing = expected.filter((exampleId) => !actual.includes(exampleId));
            const unexpected = actual.filter((exampleId) => !expected.includes(exampleId));
            out.push('', `## ${framework}: exception ${index} (\`${pattern}\`) match set changed`, '');
            out.push(`- Matches nothing: ${actual.length === 0 ? 'yes' : 'no'}`);
            out.push(`- Recorded but no longer matched: ${renderList(missing)}`);
            out.push(`- Matched but not recorded: ${renderList(unexpected)}`);
        }
    }
    return out.join('\n') + '\n';
}
