/**
 * Generates every docs example with the old and the new generator and compares the written output.
 *
 *   nx run ag-grid-generate-example-files:compare-generators [--framework typescript,vanilla]
 *       [--examples '<glob of example dirs>'] [--mode dev|prod]
 *
 * Exits non-zero on a difference no parity exception explains, or when an exception's matched
 * examples change. Runs from the workspace root against the plugin's built `dist/`.
 */
import { globSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import { parseArgs } from 'util';

import type { ComparisonReport } from '../dist/src/executors/compare/compareGeneratedTrees';
import {
    compareGeneratedTrees,
    readParityExceptions,
    renderComparisonMarkdown,
} from '../dist/src/executors/compare/compareGeneratedTrees';
import type { GenerateExamplesResult } from '../dist/src/executors/generate-all/executor';
import { exampleOutputPath, generateExamples } from '../dist/src/executors/generate-all/executor';
import type { GeneratorKind, GeneratorSelection } from '../dist/src/executors/generate/generator/generatorSelection';
import { NEW_GENERATOR_FRAMEWORKS } from '../dist/src/executors/generate/generator/generatorSelection';
import type { InternalFramework } from '../dist/src/executors/generate/generator/types';
import { FRAMEWORKS } from '../dist/src/executors/generate/generator/types';

const PARENT_PROJECT = 'ag-grid-docs';
const DEFAULT_EXAMPLES = `documentation/${PARENT_PROJECT}/src/content/docs/*/_examples/*`;
const PLUGIN_DIR = 'plugins/ag-grid-generate-example-files';
const OUTPUT_DIR = 'tmp/compare-generators';

function parseOptions() {
    const { values } = parseArgs({
        options: {
            framework: { type: 'string' },
            examples: { type: 'string' },
            mode: { type: 'string', default: 'dev' },
        },
    });
    const frameworks = (values.framework?.split(',').map((f) => f.trim()) ??
        NEW_GENERATOR_FRAMEWORKS) as InternalFramework[];
    for (const framework of frameworks) {
        if (!NEW_GENERATOR_FRAMEWORKS.includes(framework)) {
            throw new Error(
                `--framework: '${framework}' has no new generator. Choose from: ${NEW_GENERATOR_FRAMEWORKS.join(', ')}`
            );
        }
    }
    if (values.mode !== 'dev' && values.mode !== 'prod') {
        throw new Error(`--mode must be dev or prod, not '${values.mode}'`);
    }
    return { frameworks, examplesGlob: values.examples, mode: values.mode as 'dev' | 'prod' };
}

function selection(frameworks: InternalFramework[], kind: GeneratorKind): GeneratorSelection {
    return Object.fromEntries(
        FRAMEWORKS.map((framework) => [framework, frameworks.includes(framework) ? kind : 'old'])
    ) as GeneratorSelection;
}

function newestMtime(dir: string, include: (file: string) => boolean): number {
    let newest = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
        const file = path.join(entry.parentPath, entry.name);
        if (entry.isFile() && include(file)) {
            newest = Math.max(newest, statSync(file).mtimeMs);
        }
    }
    return newest;
}

function assertDistIsFresh() {
    const isSource = (file: string) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('.d.ts');
    const newestSource = newestMtime(path.join(PLUGIN_DIR, 'src'), isSource);
    const newestBuild = newestMtime(path.join(PLUGIN_DIR, 'dist/src'), (file) => file.endsWith('.js'));
    if (newestBuild < newestSource) {
        throw new Error(`${PLUGIN_DIR}/dist is older than its sources: build the plugin first`);
    }
}

function assertGeneratorsUsed(
    result: GenerateExamplesResult,
    frameworks: InternalFramework[],
    expected: GeneratorKind
) {
    if (result.failures.length > 0) {
        throw new Error(`${expected} generation failed:\n  ${result.failures.slice(0, 20).join('\n  ')}`);
    }
    for (const framework of frameworks) {
        const kinds = Object.values(result.generators).map((used) => used[framework]);
        const wrong = kinds.filter((kind) => kind !== undefined && kind !== expected);
        if (wrong.length > 0 || !kinds.includes(expected)) {
            throw new Error(`The ${expected} run did not use the ${expected} generator for ${framework}`);
        }
    }
}

async function generateTree(
    side: GeneratorKind,
    mode: 'dev' | 'prod',
    entryFiles: string[],
    frameworks: InternalFramework[]
) {
    const outputBasePath = path.join(OUTPUT_DIR, mode, side);
    rmSync(outputBasePath, { recursive: true, force: true });
    const result = await generateExamples({
        mode,
        entryFiles,
        parentProject: PARENT_PROJECT,
        outputBasePath,
        generatorSelection: selection(frameworks, side),
        frameworks,
    });
    assertGeneratorsUsed(result, frameworks, side);

    for (const entryFilePath of entryFiles) {
        const { outputPath } = exampleOutputPath({ entryFilePath, parentProject: PARENT_PROJECT, outputBasePath });
        for (const framework of frameworks) {
            statSync(path.join(outputPath, framework, 'contents.json'));
        }
    }
    return path.join(outputBasePath, PARENT_PROJECT, 'docs');
}

function exampleId(entryFilePath: string) {
    const exampleDir = path.dirname(entryFilePath).split(path.sep);
    return `${exampleDir.at(-3)}/${exampleDir.at(-1)}`;
}

async function main() {
    const { frameworks, examplesGlob, mode } = parseOptions();
    assertDistIsFresh();

    // Formatting is otherwise skipped in dev mode, so both modes compare formatted output.
    process.env.AG_EXAMPLE_FORMAT = 'true';

    const entryFiles = globSync(`${examplesGlob ?? DEFAULT_EXAMPLES}/main.ts`)
        .map((file) => file.split(path.sep).join('/'))
        .sort();
    if (entryFiles.length === 0) {
        throw new Error(`No examples match '${examplesGlob ?? DEFAULT_EXAMPLES}'`);
    }

    const oldRoot = await generateTree('old', mode, entryFiles, frameworks);
    const newRoot = await generateTree('new', mode, entryFiles, frameworks);

    const report: ComparisonReport = compareGeneratedTrees({
        oldRoot,
        newRoot,
        frameworks,
        exceptions: readParityExceptions(path.join(PLUGIN_DIR, 'parity-exceptions'), frameworks),
        examples: examplesGlob ? entryFiles.map(exampleId) : undefined,
    });

    const reportDir = path.join(OUTPUT_DIR, mode);
    mkdirSync(reportDir, { recursive: true });
    const markdown = renderComparisonMarkdown(report);
    writeFileSync(path.join(reportDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(path.join(reportDir, 'report.md'), markdown);

    console.info(markdown);
    console.info(`Report written to ${reportDir}/report.{json,md}`);
    if (!report.ok) {
        process.exitCode = 1;
    }
}

main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
