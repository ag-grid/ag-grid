import fs from 'fs';
import path from 'path';
import ts from 'typescript';

import { parser } from './grid-vanilla-src-parser';

const html = '<div id="myGrid"></div>';
const repoRoot = path.resolve(__dirname, '../../../../../../..');
const docsRoot = path.join(repoRoot, 'documentation/ag-grid-docs/src/content/docs');

function parseGridOptionUpdates(source: string, examplePath = 'example/_examples/example') {
    return parser(examplePath, source, html, {}, {}).typedBindings.gridOptionUpdates;
}

function findSetGridOptionStarts(source: string): number[] {
    const sourceFile = ts.createSourceFile('main.ts', source, ts.ScriptTarget.Latest, true);
    const starts: number[] = [];
    const visit = (node: ts.Node) => {
        if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'setGridOption'
        ) {
            starts.push(node.getStart());
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return starts;
}

const header = `
import type { GridApi, GridOptions } from 'ag-grid-community';
import { createGrid } from 'ag-grid-community';

let gridApi: GridApi;
`;

const createGridOnLoad = `
document.addEventListener('DOMContentLoaded', () => {
    gridApi = createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions);
});
`;

const callSources = {
    onGridReady: (call: string) => `${header}
const gridOptions: GridOptions = {
    onGridReady: (params) => {
        ${call};
    },
};
${createGridOnLoad}`,
    dataFetchCallback: (call: string) => `${header}
const gridOptions: GridOptions = {};

document.addEventListener('DOMContentLoaded', () => {
    gridApi = createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions);
    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data) => ${call});
});
`,
    eventHandler: (call: string) => `${header}
const gridOptions: GridOptions = {
    onFirstDataRendered: (params) => {
        ${call};
    },
};
${createGridOnLoad}`,
    externalFunction: (call: string) => `${header}
const gridOptions: GridOptions = {};

function onBtUpdate() {
    ${call};
}
${createGridOnLoad}`,
};

const optionCalls = {
    rowData: { receiver: 'gridApi!', value: 'data' },
    columnDefs: { receiver: 'gridApi!', value: "[{ field: 'athlete' }, { field: 'country' }]" },
    pivotMode: { receiver: 'gridApi!', value: 'true' },
};

const unitCases = Object.entries(callSources).flatMap(([kind, buildSource]) =>
    Object.entries(optionCalls).map(([option, { receiver, value }]) => ({
        kind,
        option,
        receiver,
        value,
        source: buildSource(`${receiver}.setGridOption('${option}', ${value})`),
    }))
);

describe('parser gridOptionUpdates', () => {
    test.each(unitCases)('captures $option set in $kind', ({ kind, option, receiver, value, source }) => {
        const [update, ...others] = parseGridOptionUpdates(source);

        expect(others).toEqual([]);
        expect(update).toMatchObject({ option, optionExpression: `'${option}'`, value, receiver });
        expect(update.callSite.kind).toBe(kind);
        expect(source.slice(update.start, update.end)).toBe(`${receiver}.setGridOption('${option}', ${value})`);
    });

    test('classifies a top-level statement as moduleScope', () => {
        const source = `${header}
const gridOptions: GridOptions = {};
gridApi = createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions);
gridApi.setGridOption('pivotMode', true);
`;

        const [update] = parseGridOptionUpdates(source);

        expect(update.callSite).toEqual({ kind: 'moduleScope' });
    });

    test('classifies a non-event function inside the grid options as gridOptionCallback', () => {
        const source = `${header}
const gridOptions: GridOptions = {
    statusBar: {
        statusPanels: [
            {
                statusPanel: 'agCustomPanel',
                statusPanelParams: { action: () => gridApi!.setGridOption('pivotMode', true) },
            },
        ],
    },
};
${createGridOnLoad}`;

        const [update] = parseGridOptionUpdates(source);

        expect(update.callSite).toEqual({ kind: 'gridOptionCallback', functionName: 'action' });
    });

    test('classifies a fetch inside onGridReady as dataFetchCallback enclosed by onGridReady', () => {
        const source = `${header}
const gridOptions: GridOptions = {
    onGridReady: (params) => {
        fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
            .then((response) => response.json())
            .then((data) => params.api.setGridOption('rowData', data));
    },
};
${createGridOnLoad}`;

        const [update] = parseGridOptionUpdates(source);

        expect(update.receiver).toBe('params.api');
        expect(update.callSite).toEqual({
            kind: 'dataFetchCallback',
            functionName: 'onGridReady',
            enclosing: ['onGridReady'],
        });
    });

    test('classifies the callback of a data loader promise as dataFetchCallback, unlike a grid API promise', () => {
        const source = `${header}
declare function getData(): Promise<any[]>;
const gridOptions: GridOptions = {
    onGridReady: (params) => {
        getData().then((rowData) => params.api.setGridOption('rowData', rowData));
        params.api.getColumnFilterInstance('name').then(() => params.api.setGridOption('pivotMode', true));
    },
};
${createGridOnLoad}`;

        const [loaded, filtered] = parseGridOptionUpdates(source);

        expect(loaded.callSite).toMatchObject({ kind: 'dataFetchCallback', enclosing: ['onGridReady'] });
        expect(filtered.callSite.kind).toBe('onGridReady');
    });

    test('classifies a top-level function used as a grid event handler as eventHandler', () => {
        const source = `${header}
const gridOptions: GridOptions = {
    onSelectionChanged: mySelectionHandler,
};

function mySelectionHandler(event) {
    event.api.setGridOption('pivotMode', false);
}
${createGridOnLoad}`;

        const [update] = parseGridOptionUpdates(source);

        expect(update.receiver).toBe('event.api');
        expect(update.callSite).toEqual({ kind: 'eventHandler', functionName: 'mySelectionHandler' });
    });

    test('captures a call spread over several lines', () => {
        const call = `gridApi!.setGridOption(
        'columnDefs',
        [{ field: 'athlete' }]
    )`;
        const source = callSources.externalFunction(call);

        const [update] = parseGridOptionUpdates(source);

        expect(update).toMatchObject({ option: 'columnDefs', value: "[{ field: 'athlete' }]", receiver: 'gridApi!' });
        expect(update.callSite).toEqual({ kind: 'externalFunction', functionName: 'onBtUpdate' });
        expect(source.slice(update.start, update.end)).toBe(call);
    });

    test('records a non-literal option name as null with its expression', () => {
        const source = callSources.externalFunction('gridApi!.setGridOption(optionName, true)');

        const [update] = parseGridOptionUpdates(source);

        expect(update).toMatchObject({ option: null, optionExpression: 'optionName', value: 'true' });
    });

    test('captures every setGridOption call in the docs examples', () => {
        const files = fs
            .globSync('*/_examples/*/main.ts', { cwd: docsRoot })
            .filter((file) => !file.split(path.sep).includes('provided'))
            .sort();
        expect(files.length).toBeGreaterThan(0);

        const failures: string[] = [];
        const kindCounts: Record<string, number> = {};
        let totalCalls = 0;
        let filesWithCalls = 0;

        for (const file of files) {
            const source = fs.readFileSync(path.join(docsRoot, file), 'utf8');
            const expectedStarts = findSetGridOptionStarts(source);
            const regexCount = source.match(/\.setGridOption\s*\(/g)?.length ?? 0;
            if (regexCount !== expectedStarts.length) {
                failures.push(`${file}: regex found ${regexCount} calls, AST found ${expectedStarts.length}`);
            }

            const updates = parseGridOptionUpdates(source, path.dirname(file));
            const actualStarts = updates.map((update) => update.start);
            const sameStarts =
                actualStarts.length === expectedStarts.length &&
                new Set(actualStarts).size === actualStarts.length &&
                expectedStarts.every((start) => actualStarts.includes(start));
            if (!sameStarts) {
                failures.push(
                    `${file}: captured starts [${actualStarts.join(', ')}], expected [${expectedStarts.join(', ')}]`
                );
            }

            for (const update of updates) {
                if (update.value === '') {
                    failures.push(`${file}: incomplete update at ${update.start}: ${update.optionExpression}`);
                }
                const kindKey = [update.callSite.kind, ...(update.callSite.enclosing ?? [])].join(' < ');
                kindCounts[kindKey] = (kindCounts[kindKey] ?? 0) + 1;
            }

            totalCalls += updates.length;
            filesWithCalls += updates.length > 0 ? 1 : 0;
        }

        console.info(`setGridOption: ${totalCalls} calls in ${filesWithCalls} of ${files.length} files`, kindCounts);
        expect(failures).toEqual([]);
    }, 60_000);
});
