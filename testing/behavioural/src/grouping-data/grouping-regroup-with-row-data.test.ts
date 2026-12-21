import { TestGridsManager } from 'ag-test-utils';
import { afterEach, describe, expect, test } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, RowSelectionModule } from 'ag-grid-community';
import { PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

interface Medal {
    id: string;
    country: string;
    sport: string;
}

const topGroups = (api: GridApi<Medal>) => {
    const keys: string[] = [];
    api.forEachNodeAfterFilterAndSort((node) => {
        if (node.group && node.level === 0) {
            keys.push(node.key!);
        }
    });
    return keys;
};

describe('regrouping and new rowData in one call', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });
    afterEach(() => gridsManager.reset());

    test.each([
        ['columnDefs first', false, false],
        ['rowData first', true, false],
        ['columnDefs first, groupMaintainOrder', false, true],
    ])('keeps the existing groups in place and appends new ones (%s)', (_name, rowDataFirst, groupMaintainOrder) => {
        const api = gridsManager.createGrid<Medal>('regroup-with-row-data', {
            getRowId: (params) => params.data.id,
            groupMaintainOrder,
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'sport' }],
            rowData: [
                { id: '1', country: 'UK', sport: 'Swimming' },
                { id: '2', country: 'US', sport: 'Rowing' },
                { id: '3', country: 'FR', sport: 'Cycling' },
            ],
        });

        const columnDefs: ColDef<Medal>[] = [
            { field: 'country', rowGroup: true },
            { field: 'sport', rowGroup: true },
        ];
        const rowData = [
            { id: '1', country: 'UK', sport: 'Swimming' },
            { id: '3', country: 'FR', sport: 'Cycling' },
            { id: '2', country: 'US', sport: 'Rowing' },
            { id: '4', country: 'DE', sport: 'Rowing' },
        ];
        api.updateGridOptions(rowDataFirst ? { rowData, columnDefs } : { columnDefs, rowData });

        expect(topGroups(api)).toEqual(['UK', 'US', 'FR', 'DE']);
    });
});

interface Scenario {
    initialColumns: ColDef<Medal>[];
    columns: ColDef<Medal>[];
    rowData: Medal[];
    groupMaintainOrder?: boolean;
    /** What a user did before the call. */
    before?: (api: GridApi<Medal>) => void;
}

const medal = (id: string, country: string, sport: string): Medal => ({ id, country, sport });
const initialRows = [
    medal('1', 'UK', 'Swimming'),
    medal('2', 'US', 'Rowing'),
    medal('3', 'FR', 'Cycling'),
    medal('4', 'US', 'Cycling'),
    medal('5', 'IT', 'Rowing'),
];
const byCountry: ColDef<Medal>[] = [{ field: 'country', rowGroup: true }, { field: 'sport' }];
const bySport: ColDef<Medal>[] = [{ field: 'country' }, { field: 'sport', rowGroup: true }];
const byCountryAndSport: ColDef<Medal>[] = [
    { field: 'country', rowGroup: true },
    { field: 'sport', rowGroup: true },
];

/** Every row as displayed in order: group key or row id, level, expanded, selected. */
const displayedRows = (api: GridApi<Medal>) => {
    const rows: string[] = [];
    api.forEachNodeAfterFilterAndSort((node) => {
        const name = node.group ? `group ${node.key}` : `row ${node.data!.id}`;
        rows.push(`${name} level:${node.level} expanded:${!!node.expanded} selected:${!!node.isSelected()}`);
    });
    return rows;
};

describe('regrouping and new rowData in one call give the rows of the two calls, columns then rows', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, RowSelectionModule],
    });
    afterEach(() => gridsManager.reset());

    const scenarios: [string, Scenario][] = [
        [
            'nested grouping, reordered rows, a new row and a row changing country',
            {
                initialColumns: byCountry,
                columns: byCountryAndSport,
                rowData: [
                    medal('3', 'FR', 'Cycling'),
                    medal('1', 'UK', 'Swimming'),
                    medal('5', 'IT', 'Rowing'),
                    medal('2', 'DE', 'Rowing'),
                    medal('4', 'US', 'Cycling'),
                    medal('6', 'ES', 'Swimming'),
                ],
            },
        ],
        [
            'a removed row and a new top-level grouping',
            {
                initialColumns: byCountry,
                columns: bySport,
                rowData: [medal('5', 'IT', 'Rowing'), medal('3', 'FR', 'Cycling'), medal('1', 'UK', 'Swimming')],
            },
        ],
        [
            'a removed group',
            {
                initialColumns: bySport,
                columns: byCountry,
                rowData: [medal('1', 'UK', 'Swimming'), medal('3', 'FR', 'Cycling'), medal('4', 'US', 'Cycling')],
            },
        ],
        [
            'a group collapsed before the call',
            {
                initialColumns: byCountry,
                columns: byCountryAndSport,
                rowData: [...initialRows].reverse(),
                before: (api) => api.setRowNodeExpanded(api.getRowNode('row-group-country-US')!, false),
            },
        ],
        [
            'a selected row',
            {
                initialColumns: byCountry,
                columns: bySport,
                rowData: [medal('4', 'US', 'Cycling'), ...initialRows.slice(0, 3), medal('7', 'NO', 'Skiing')],
                before: (api) => api.getRowNode('2')!.setSelected(true),
            },
        ],
        [
            'groupMaintainOrder',
            {
                initialColumns: byCountry,
                columns: byCountryAndSport,
                rowData: [medal('6', 'ES', 'Rowing'), ...[...initialRows].reverse()],
                groupMaintainOrder: true,
            },
        ],
    ];

    const byIdAndReload = scenarios.flatMap(([name, scenario]): [string, boolean, Scenario][] => [
        [name, true, scenario],
        [name, false, scenario],
    ]);

    test.each(byIdAndReload)(
        '%s (by row id: %s)',
        (_name, byId, { initialColumns, columns, rowData, groupMaintainOrder, before }) => {
            const createGrid = (id: string) => {
                const api = gridsManager.createGrid<Medal>(id, {
                    getRowId: byId ? (params) => params.data.id : undefined,
                    groupDefaultExpanded: -1,
                    groupMaintainOrder,
                    rowSelection: { mode: 'multiRow' },
                    columnDefs: initialColumns,
                    rowData: initialRows,
                });
                before?.(api);
                return api;
            };
            const twoCalls = createGrid('twoCalls');
            twoCalls.setGridOption('columnDefs', columns);
            twoCalls.setGridOption('rowData', rowData);
            const columnsFirst = createGrid('columnsFirst');
            columnsFirst.updateGridOptions({ columnDefs: columns, rowData });
            const rowDataFirst = createGrid('rowDataFirst');
            rowDataFirst.updateGridOptions({ rowData, columnDefs: columns });

            const expected = displayedRows(twoCalls);
            expect({ columnsFirst: displayedRows(columnsFirst), rowDataFirst: displayedRows(rowDataFirst) }).toEqual({
                columnsFirst: expected,
                rowDataFirst: expected,
            });
        }
    );
});

interface Result {
    id: string;
    country: string;
    gold: number;
}

const result = (id: string, country: string, gold: number): Result => ({ id, country, gold });

/** Every row as displayed in order: group key or row id, level, expanded, aggregated gold. */
const displayedResults = (api: GridApi<Result>) => {
    const rows: string[] = [];
    api.forEachNodeAfterFilterAndSort((node) => {
        const name = node.group ? `group '${node.key}'` : `row ${node.data!.id}`;
        rows.push(`${name} level:${node.level} expanded:${!!node.expanded} gold:${node.aggData?.gold ?? '-'}`);
    });
    return rows;
};

describe('a grouping option and new rowData by id in one call give the rows of a grid created with the final options', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule, PivotModule] });
    afterEach(() => gridsManager.reset());

    const columnDefs: ColDef<Result>[] = [
        { field: 'country', rowGroup: true },
        { field: 'gold', aggFunc: 'sum' },
    ];
    // rows 2 and 5 keep an empty country, row 3 loses its country, row 6 is new with none, row 7 new in US
    const initialResults = [
        result('1', 'UK', 1),
        result('2', '', 2),
        result('3', 'US', 3),
        result('4', 'FR', 4),
        result('5', '', 5),
    ];
    // the same objects for the rows left unchanged
    const newResults = [
        result('1', 'UK', 10),
        initialResults[1],
        result('3', '', 3),
        initialResults[3],
        initialResults[4],
        result('6', '', 6),
        result('7', 'US', 7),
    ];

    type Options = { pivotMode: boolean; groupAllowUnbalanced: boolean };
    const cases: [string, Options, Partial<Options>][] = [
        [
            'pivotMode on, unbalanced groups allowed',
            { pivotMode: false, groupAllowUnbalanced: true },
            { pivotMode: true },
        ],
        [
            'pivotMode off, unbalanced groups allowed',
            { pivotMode: true, groupAllowUnbalanced: true },
            { pivotMode: false },
        ],
        ['pivotMode on', { pivotMode: false, groupAllowUnbalanced: false }, { pivotMode: true }],
        ['pivotMode off', { pivotMode: true, groupAllowUnbalanced: false }, { pivotMode: false }],
        ['groupAllowUnbalanced on', { pivotMode: false, groupAllowUnbalanced: false }, { groupAllowUnbalanced: true }],
        ['groupAllowUnbalanced off', { pivotMode: false, groupAllowUnbalanced: true }, { groupAllowUnbalanced: false }],
    ];

    test.each(cases)('%s', (_name, initialOptions, change) => {
        const createGrid = (id: string, options: Options, rowData: Result[]) =>
            gridsManager.createGrid<Result>(id, {
                getRowId: (params) => params.data.id,
                groupDefaultExpanded: -1,
                columnDefs,
                rowData,
                ...options,
            });
        const optionsFirst = createGrid('optionsFirst', initialOptions, initialResults);
        optionsFirst.updateGridOptions({ ...change, rowData: newResults });
        const rowDataFirst = createGrid('rowDataFirst', initialOptions, initialResults);
        rowDataFirst.updateGridOptions({ rowData: newResults, ...change });
        const created = createGrid('created', { ...initialOptions, ...change }, newResults);

        const expected = displayedResults(created);
        expect({
            optionsFirst: displayedResults(optionsFirst),
            rowDataFirst: displayedResults(rowDataFirst),
        }).toEqual({ optionsFirst: expected, rowDataFirst: expected });
    });
});
