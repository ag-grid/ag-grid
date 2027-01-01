import { readFileSync } from 'fs';
import { join, resolve } from 'path';

import { buildExampleModel } from '../model/exampleModel';
import { parser } from '../transformation-scripts/grid-vanilla-src-parser';
import type { ConfigGenerator } from '../utils/frameworkFilesGenerator';
import { frameworkFilesGenerator } from '../utils/frameworkFilesGenerator';
import { typescriptEmitter } from './typescript';
import { vanillaEmitter } from './vanilla';

const DOCS_ROOT = resolve(__dirname, '../../../../../../../documentation/ag-grid-docs/src/content/docs');
const DOCS_PATH = 'documentation/ag-grid-docs/src/content/docs';

describe('emitter import boundaries', () => {
    it.each(['typescript.ts', 'vanilla.ts'])('%s does not depend on the old generator path', (fileName) => {
        const source = readFileSync(join(__dirname, fileName), 'utf8');

        expect(source).not.toMatch(/grid-vanilla-to-typescript/);
        const generatorImports = source
            .split('\n')
            .filter((line) => /frameworkFilesGenerator/.test(line) && /^\s*(import|export)\b/.test(line));
        for (const line of generatorImports) {
            expect(line).toMatch(/^\s*import type\b/);
        }
    });
});

const examples: { page: string; name: string; componentFiles?: string[] }[] = [
    { page: 'row-numbers', name: 'row-numbers-default' },
    { page: 'accessing-data', name: 'using-for-each' },
    { page: 'accessibility', name: 'accessibility' },
    { page: 'integrated-charts-api-cross-filter-chart', name: 'sales-dashboard' },
    {
        page: 'cell-editing-start-stop',
        name: 'single-click-editing-renderer',
        componentFiles: ['cellRenderer_typescript.ts'],
    },
    { page: 'sparklines-overview', name: 'enabling-sparklines' },
];

const parseExample = (page: string, name: string) => {
    const folder = join(DOCS_ROOT, page, '_examples', name);
    const entryFile = readFileSync(join(folder, 'main.ts'), 'utf8');
    const indexHtml = readFileSync(join(folder, 'index.html'), 'utf8');
    const { bindings, typedBindings } = parser(`${DOCS_PATH}/${page}/_examples/${name}`, entryFile, indexHtml, {}, {});
    return { folder, entryFile, indexHtml, bindings, typedBindings };
};

const runBoth = async (
    framework: 'typescript' | 'vanilla',
    emitter: ConfigGenerator,
    example: ReturnType<typeof parseExample>,
    componentFiles: Record<string, string>
) => {
    const buildParams = () => ({
        entryFile: example.entryFile,
        indexHtml: example.indexHtml,
        isEnterprise: true,
        isDev: true,
        bindings: example.bindings,
        typedBindings: example.typedBindings,
        componentScriptFiles: { ...componentFiles },
        otherScriptFiles: { 'data.ts': 'export const data = [];' },
        styleFiles: {},
        transformEntryFile: ({ entryFile }: { entryFile: string }) => `// prefix\n${entryFile}`,
        exampleConfig: {},
        model: buildExampleModel(example.bindings, example.entryFile),
    });

    const expected = await frameworkFilesGenerator[framework]!(buildParams());
    const actual = await emitter(buildParams());
    return { expected, actual };
};

describe('emitter parity with the old generator path', () => {
    it.each(examples)('$page/$name matches for typescript and vanilla', async ({ page, name, componentFiles }) => {
        const example = parseExample(page, name);
        const components: Record<string, string> = {};
        for (const file of componentFiles ?? []) {
            components[file] = readFileSync(join(example.folder, file), 'utf8');
        }
        components['filterUtils.js'] = 'const isCombined = (model) => isCombinedFilterModel(model);';

        const ts = await runBoth('typescript', typescriptEmitter, example, components);
        expect(ts.actual).toEqual(ts.expected);

        const vanilla = await runBoth('vanilla', vanillaEmitter, example, components);
        expect(vanilla.actual).toEqual(vanilla.expected);
    });

    it('covers external handlers and integrated charts output', async () => {
        const handlers = parseExample('accessing-data', 'using-for-each');
        expect(handlers.bindings.externalEventHandlers.length).toBeGreaterThan(0);

        const charts = parseExample('integrated-charts-api-cross-filter-chart', 'sales-dashboard');
        const { actual } = await runBoth('typescript', typescriptEmitter, charts, {});
        expect(actual.files['main.ts']).toContain('DARK INTEGRATED START');
    });
});
