/**
 * Split from column-mutations.test.ts — see sibling files for related coverage.
 * Tests instantiate the full grid via TestGridsManager and exercise public APIs.
 */
import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    getGridHTMLElement,
    getVisibleTooltips,
    waitForTooltips,
} from 'ag-test-utils';
import { onTestFinished, vi } from 'vitest';

import type { ColDef, ColGroupDef, Column, GridApi, GridOptions } from 'ag-grid-community';
import {
    BigIntFilterModule,
    CellSpanModule,
    ClientSideRowModelModule,
    DateFilterModule,
    NumberFilterModule,
    RowSelectionModule,
    TextFilterModule,
    TooltipModule,
    ValidationModule,
    ValueCacheModule,
    enableDevValidations,
} from 'ag-grid-community';
import {
    MultiFilterModule,
    PivotModule,
    RowGroupingModule,
    RowNumbersModule,
    SetFilterModule,
    TreeDataModule,
} from 'ag-grid-enterprise';

import { allowLegacyTooltipProperties, resetLegacyTooltipProperties } from '../../tooltip/legacyTooltipTestUtils';

/** Silences `console.warn` for the running test, restored after it; reads each warning printed, as one line. */
function captureWarnings(): () => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return () => warnSpy.mock.calls.map((args) => args.join(' '));
}

/** Deprecation #306 for listening to `columnEverythingChanged`. */
const COLUMN_EVERYTHING_CHANGED_DEPRECATED = expect.stringMatching(
    /warning #306 .*`columnEverythingChanged` is deprecated/
);

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

describe('Column Mutations', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            CellSpanModule,
            ClientSideRowModelModule,
            PivotModule,
            RowGroupingModule,
            RowNumbersModule,
            RowSelectionModule,
            TooltipModule,
            TreeDataModule,
            ValueCacheModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    describe('setColumnDefs: instance preservation', () => {
        test('column instances are reused when colId matches', async () => {
            const warnings = captureWarnings();
            const columnDefs1: ColDef[] = [
                { colId: 'a', width: 100 },
                { colId: 'b', width: 200 },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: columnDefs1 });

            // Capture column references
            const colA1 = api.getColumn('a')!;
            const colB1 = api.getColumn('b')!;
            expect(colA1).toBeTruthy();
            expect(colB1).toBeTruthy();

            await new GridColumns(api, 'initial').checkColumns(`
                CENTER
                ├── a width:100
                └── b width:200
            `);

            // Capture grid-level events fired by setGridOption(columnDefs) + col-level colDefChanged.
            const newColsLoadedEvents: any[] = [];
            const gridColsChangedEvents: any[] = [];
            const colEverythingEvents: any[] = [];
            const displayedColsEvents: any[] = [];
            const colDefChangedEvents: any[] = [];
            api.addEventListener('newColumnsLoaded', (e) => newColsLoadedEvents.push(e));
            api.addEventListener('gridColumnsChanged', (e) => gridColsChangedEvents.push(e));
            api.addEventListener('columnEverythingChanged', (e) => colEverythingEvents.push(e));
            api.addEventListener('displayedColumnsChanged', (e) => displayedColsEvents.push(e));
            (colA1 as any).__addEventListener('colDefChanged', (e: any) => colDefChangedEvents.push(e));

            // Update columnDefs with same colIds but different widths
            const columnDefs2: ColDef[] = [
                { colId: 'a', width: 300 },
                { colId: 'b', width: 400 },
            ];
            api.setGridOption('columnDefs', columnDefs2);
            await asyncSetTimeout(0);

            // Same instances should be reused
            const colA2 = api.getColumn('a')!;
            const colB2 = api.getColumn('b')!;
            expect(colA2).toBe(colA1);
            expect(colB2).toBe(colB1);

            await new GridColumns(api, 'after update').checkColumns(`
                CENTER
                ├── a width:300
                └── b width:400
            `);

            expect(newColsLoadedEvents.length).toBeGreaterThan(0);
            expect(colEverythingEvents.length).toBeGreaterThan(0);
            expect(displayedColsEvents.length).toBeGreaterThan(0);
            expect(Array.isArray(gridColsChangedEvents)).toBe(true);
            expect(colDefChangedEvents.length).toBeGreaterThan(0);

            const countAfterRealChange = colDefChangedEvents.length;
            api.setGridOption('columnDefs', [
                { colId: 'a', width: 300 },
                { colId: 'b', width: 400 },
            ]);
            await asyncSetTimeout(0);
            expect(colDefChangedEvents.length).toBe(countAfterRealChange);
            expect(warnings()).toEqual([COLUMN_EVERYTHING_CHANGED_DEPRECATED]);
        });

        test("a column's colDefChanged listener sees every column of the update already redefined", () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', width: 100 },
                    { colId: 'b', width: 200 },
                ],
            });
            const widthsSeenByA: (number | undefined)[] = [];
            api.getColumn('a')!.addEventListener('colDefChanged', () => {
                widthsSeenByA.push(api.getColumn('b')!.getColDef().width);
            });

            api.setGridOption('columnDefs', [
                { colId: 'a', width: 300 },
                { colId: 'b', width: 400 },
            ]);

            expect(widthsSeenByA).toEqual([400]);
        });

        test("a pivot result column's colDefChanged listener can look the column up", async () => {
            const api = await gridsManager.createGridAndWait('myGrid', {
                pivotMode: true,
                columnDefs: [
                    { field: 'country', pivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: [{ country: 'Ireland', gold: 1 }],
            });
            const pivotCol = api.getPivotResultColumns()![0];
            const lookedUp: unknown[] = [];
            pivotCol.addEventListener('colDefChanged', () => {
                lookedUp.push(api.getColumn(pivotCol.getColId()));
            });

            // a new definition of the value column redefines the pivot result columns derived from it
            api.setGridOption('columnDefs', [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum', cellClass: 'gold' },
            ]);

            expect(lookedUp).toEqual([pivotCol]);
        });

        test.each([false, true])(
            'a cell computed from a column redefined later in the same update shows its new value (valueCache: %s)',
            async (valueCache) => {
                // built afresh per update, as an app rebuilding its column definitions would
                const columnDefs = (field: 'a' | 'b'): ColDef[] => [
                    { colId: 'copy', valueGetter: ({ getValue }) => getValue('source') },
                    { colId: 'source', valueGetter: ({ data }) => data[field] },
                ];
                const api = gridsManager.createGrid('myGrid', {
                    valueCache,
                    columnDefs: columnDefs('a'),
                    rowData: [{ a: 'A', b: 'B' }],
                });
                await asyncSetTimeout(0);
                const copyCell = () => getGridHTMLElement(api)!.querySelector('.ag-row .ag-cell[col-id="copy"]')!;
                expect(copyCell().textContent).toBe('A');

                api.setGridOption('columnDefs', columnDefs('b'));
                await asyncSetTimeout(0);

                expect(copyCell().textContent).toBe('B');
                expect(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'copy' })).toBe('B');
            }
        );

        test('a cell computed from a column redefined later shows its new value when new rows come first in the update', async () => {
            const columnDefs = (field: 'a' | 'b'): ColDef[] => [
                { colId: 'copy', valueGetter: ({ getValue }) => getValue('source') },
                { colId: 'source', valueGetter: ({ data }) => data[field] },
            ];
            const api = gridsManager.createGrid('myGrid', {
                valueCache: true,
                columnDefs: columnDefs('a'),
                rowData: [{ a: 'A1', b: 'B1' }],
            });
            await asyncSetTimeout(0);

            // the rows are replaced before the columns are rebuilt, as when both change in one render
            api.updateGridOptions({ rowData: [{ a: 'A2', b: 'B2' }], columnDefs: columnDefs('b') });
            await asyncSetTimeout(0);

            const copyCell = getGridHTMLElement(api)!.querySelector('.ag-row .ag-cell[col-id="copy"]')!;
            expect(copyCell.textContent).toBe('B2');
            expect(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'copy' })).toBe('B2');
        });

        test('column instances are replaced when colId is removed and re-added', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            });

            const colB1 = api.getColumn('b')!;

            // Remove b, then re-add it
            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'c' }]);

            await new GridColumns(api, 'b removed').checkColumns(`
                CENTER
                ├── a width:200
                └── c width:200
            `);

            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }]);

            // b should be a NEW instance since it was destroyed and recreated
            const colB2 = api.getColumn('b')!;
            expect(colB2).not.toBe(colB1);

            await new GridColumns(api, 'b re-added').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
        });

        test('column state is preserved when setColumnDefs with same colIds', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            });

            // Apply state: sort a, pin b, hide c
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc' },
                    { colId: 'b', pinned: 'left' },
                    { colId: 'c', hide: true },
                ],
            });

            await new GridColumns(api, 'state applied').checkColumns(`
                LEFT
                └── b width:200
                CENTER
                └── a width:200 sort:asc
            `);

            // Update columnDefs — state should be preserved for matching colIds
            api.setGridOption('columnDefs', [
                { colId: 'a', headerName: 'Alpha' },
                { colId: 'b', headerName: 'Beta' },
                { colId: 'c', headerName: 'Gamma' },
            ]);

            await new GridColumns(api, 'state preserved').checkColumns(`
                LEFT
                └── b "Beta" width:200
                CENTER
                └── a "Alpha" width:200 sort:asc
            `);
        });
    });

    describe('setColumnDefs: equal definitions set again', () => {
        const filterGridsManager = new TestGridsManager({
            modules: [
                ClientSideRowModelModule,
                TextFilterModule,
                NumberFilterModule,
                DateFilterModule,
                BigIntFilterModule,
                SetFilterModule,
                MultiFilterModule,
            ],
        });
        afterEach(() => {
            filterGridsManager.reset();
        });

        type Label = { l: string };
        const formatLabel = (params: { value: Label | null | undefined }) => params.value?.l ?? '';
        const dataTypeDefinitions: GridOptions['dataTypeDefinitions'] = {
            flag: { baseDataType: 'boolean', extendsDataType: 'boolean' },
            label: {
                baseDataType: 'object',
                extendsDataType: 'object',
                valueFormatter: formatLabel,
                valueParser: (params) => ({ l: params.newValue }),
            },
        };
        const cases: { name: string; colDef: ColDef; value: unknown }[] = [
            { name: 'number', colDef: { cellDataType: 'number' }, value: 1 },
            { name: 'bigint', colDef: { cellDataType: 'bigint' }, value: 1n },
            { name: 'text', colDef: { cellDataType: 'text' }, value: 'a' },
            { name: 'boolean', colDef: { cellDataType: 'boolean' }, value: true },
            { name: 'date', colDef: { cellDataType: 'date' }, value: new Date(2020, 1, 1) },
            { name: 'dateString', colDef: { cellDataType: 'dateString' }, value: '2020-02-01' },
            { name: 'dateTime', colDef: { cellDataType: 'dateTime' }, value: new Date(2020, 1, 1, 10) },
            { name: 'dateTimeString', colDef: { cellDataType: 'dateTimeString' }, value: '2020-02-01T10:00:00' },
            { name: 'object', colDef: { cellDataType: 'object', valueFormatter: formatLabel }, value: { l: 'x' } },
            { name: 'inferred boolean', colDef: {}, value: true },
            { name: 'inferred date', colDef: {}, value: new Date(2020, 1, 1) },
            { name: 'inferred number', colDef: {}, value: 1 },
            { name: 'boolean data type definition', colDef: { cellDataType: 'flag' }, value: true },
            { name: 'object data type definition', colDef: { cellDataType: 'label' }, value: { l: 'x' } },
        ];

        describe.each([
            { name: 'no filter, in a new array', filter: undefined, sameArray: false },
            { name: 'no filter, in the same array', filter: undefined, sameArray: true },
            { name: 'the default filter', filter: true, sameArray: false },
            { name: 'a Set Filter', filter: 'agSetColumnFilter', sameArray: false },
            { name: 'a Text Filter', filter: 'agTextColumnFilter', sameArray: false },
            { name: 'a Multi Filter', filter: 'agMultiColumnFilter', sameArray: false },
        ])('with $name,', (row) => {
            const filter = row.filter;
            const sameArray = row.sameArray;
            test.each(cases)(
                'setting an equal definition again does not redefine a column of type $name',
                async ({ colDef, value }) => {
                    const makeDefs = (): ColDef[] => [{ field: 'v', filter, ...colDef }];
                    const columnDefs = makeDefs();
                    const api = filterGridsManager.createGrid('myGrid', {
                        columnDefs,
                        rowData: [{ v: value }],
                        dataTypeDefinitions,
                    });
                    await asyncSetTimeout(0);
                    let colDefChangedCount = 0;
                    api.getColumn('v')!.addEventListener('colDefChanged', () => ++colDefChangedCount);

                    api.setGridOption('columnDefs', sameArray ? columnDefs : makeDefs());
                    api.setGridOption('columnDefs', sameArray ? columnDefs : makeDefs());
                    await asyncSetTimeout(0);

                    expect(colDefChangedCount).toBe(0);
                }
            );
        });

        test('a kept column keeps its definition object while the definitions are set again equal, and a changed one gets a new one', async () => {
            const makeDefs = (headerName: string): ColDef[] => [
                { field: 'n' },
                { field: 't', filter: 'agTextColumnFilter' },
                { field: 'd' },
                { field: 'x', cellDataType: 'text' },
                { field: 'e' },
                { field: 'b', headerName },
            ];
            const columnDefs = makeDefs('B');
            const api = filterGridsManager.createGrid('myGrid', {
                columnDefs,
                defaultColDef: { filter: true },
                rowData: [{ n: 1, t: 'a', d: new Date(2020, 1, 1), b: true }],
            });
            await asyncSetTimeout(0);
            const colIds = ['n', 't', 'd', 'x', 'e', 'b'];
            const colDefs = () => colIds.map((colId) => api.getColumn(colId)!.getColDef());
            // the first update after creation gives each column the copy of its definition it compares with
            api.setGridOption('columnDefs', makeDefs('B'));
            const before = colDefs();
            const redefined: string[] = [];
            for (const column of api.getColumns()!) {
                column.addEventListener('colDefChanged', () => redefined.push(column.getColId()));
            }

            api.setGridOption('columnDefs', columnDefs);
            const newest = makeDefs('B');
            api.setGridOption('columnDefs', newest);
            const afterEqual = colDefs();
            const matchedBy = colIds.map((colId, i) => api.getColumn(colId)!.getUserProvidedColDef() === newest[i]);
            api.setGridOption('columnDefs', makeDefs('B renamed'));
            const afterChange = colDefs();

            expect({
                keptAfterEqual: afterEqual.map((colDef, i) => colDef === before[i]),
                matchedBy,
                keptAfterChange: afterChange.map((colDef, i) => colDef === before[i]),
                redefined,
                headerName: afterChange[5].headerName,
            }).toEqual({
                keptAfterEqual: [true, true, true, true, true, true],
                matchedBy: [true, true, true, true, true, true],
                keptAfterChange: [true, true, true, true, true, false],
                redefined: ['b'],
                headerName: 'B renamed',
            });
        });
    });

    describe('setColumnDefs: structural changes', () => {
        test('switch flat columns to grouped, to nested groups, and back to flat', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            });

            await new GridColumns(api, 'flat').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);

            api.setGridOption('columnDefs', [
                {
                    headerName: 'Group 1',
                    children: [{ colId: 'a' }, { colId: 'b' }],
                },
                { colId: 'c' },
            ]);

            await new GridColumns(api, 'grouped').checkColumns(`
                CENTER
                ├─┬ "Group 1" GROUP
                │ ├── a width:200
                │ └── b width:200
                └── c width:200
            `);

            api.setGridOption('columnDefs', [
                {
                    headerName: 'Outer',
                    children: [{ headerName: 'Inner', children: [{ colId: 'a' }] }, { colId: 'b' }],
                },
                { colId: 'c' },
            ]);

            await new GridColumns(api, 'nested').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ ├─┬ "Inner" GROUP
                │ │ └── a width:200
                │ └── b width:200
                └── c width:200
            `);

            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }]);

            await new GridColumns(api, 'flat again').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
        });

        test('move a column out of its group while sibling groups remain', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        groupId: 'g1',
                        children: [{ colId: 'a' }, { colId: 'b' }],
                    },
                    {
                        groupId: 'g2',
                        children: [{ colId: 'c' }, { colId: 'd' }],
                    },
                ],
            });

            await new GridColumns(api, 'initial 2 groups').checkColumns(`
                CENTER
                ├─┬ GROUP
                │ ├── a width:200
                │ └── b width:200
                └─┬ GROUP
                  ├── c width:200
                  └── d width:200
            `);

            // Promote `b` to top-level while g1 and g2 remain — exercises the run-emitter's
            // top-level branch that clears a stale `parent` on a previously-grouped col.
            api.setGridOption('columnDefs', [
                {
                    groupId: 'g1',
                    children: [{ colId: 'a' }],
                },
                { colId: 'b' },
                {
                    groupId: 'g2',
                    children: [{ colId: 'c' }, { colId: 'd' }],
                },
            ]);

            await new GridColumns(api, 'b promoted').checkColumns(`
                CENTER
                ├─┬ GROUP
                │ └── a width:200
                ├── b width:200
                └─┬ GROUP
                  ├── c width:200
                  └── d width:200
            `);
        });

        test('add a column, remove one, then replace them all', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            });

            await new GridColumns(api, 'initial 2 cols').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);

            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }]);

            await new GridColumns(api, 'added c').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);

            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'c' }]);

            await new GridColumns(api, 'b removed').checkColumns(`
                CENTER
                ├── a width:200
                └── c width:200
            `);
            expect(api.getColumn('b')).toBeNull();

            api.setGridOption('columnDefs', [{ colId: 'x' }, { colId: 'y' }, { colId: 'z' }]);

            await new GridColumns(api, 'replaced').checkColumns(`
                CENTER
                ├── x width:200
                ├── y width:200
                └── z width:200
            `);
            expect([api.getColumn('x'), api.getColumn('y')]).not.toContain(null);
            expect(api.getColumn('a')).toBeNull();
            expect(api.getColumn('c')).toBeNull();
        });
    });

    describe('column groups structural mutations', () => {
        test('move column between groups', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'G1', children: [{ colId: 'a' }, { colId: 'b' }] },
                    { headerName: 'G2', children: [{ colId: 'c' }] },
                ],
            });

            await new GridColumns(api, 'initial groups').checkColumns(`
                CENTER
                ├─┬ "G1" GROUP
                │ ├── a width:200
                │ └── b width:200
                └─┬ "G2" GROUP
                  └── c width:200
            `);

            // Move b from G1 to G2
            api.setGridOption('columnDefs', [
                { headerName: 'G1', children: [{ colId: 'a' }] },
                { headerName: 'G2', children: [{ colId: 'b' }, { colId: 'c' }] },
            ]);

            await new GridColumns(api, 'b moved to G2').checkColumns(`
                CENTER
                ├─┬ "G1" GROUP
                │ └── a width:200
                └─┬ "G2" GROUP
                  ├── b width:200
                  └── c width:200
            `);
        });

        test('add expandable group with columnGroupShow', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            });

            // Change to expandable group
            api.setGridOption('columnDefs', [
                {
                    headerName: 'Expandable',
                    children: [
                        { colId: 'a' },
                        { colId: 'b', columnGroupShow: 'open' },
                        { colId: 'c', columnGroupShow: 'closed' },
                    ],
                },
            ]);

            await new GridColumns(api, 'expandable group added').checkColumns(`
                CENTER
                └─┬ "Expandable" GROUP closed
                  ├── a width:200
                  ├── b width:200 columnGroupShow:open hidden
                  └── c width:200 columnGroupShow:closed
            `);
        });
    });

    describe('getAllGridColumns vs getAllDisplayedColumns consistency', () => {
        test('a hidden column is in getAllGridColumns and getColumnState but not getAllDisplayedColumns', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b', hide: true }, { colId: 'c' }],
            });

            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'b', 'c']);
            expect(api.getAllDisplayedColumns().map((c: Column) => c.getColId())).toEqual(['a', 'c']);
            const state = api.getColumnState();
            expect(state.length).toBe(3);
            expect(state.find((s: any) => s.colId === 'b')?.hide).toBe(true);

            await new GridColumns(api, 'with hidden col').checkColumns(`
                CENTER
                ├── a width:200
                └── c width:200
            `);
        });
    });

    describe('defaultColDef mutations', () => {
        test('changing defaultColDef recreates column definitions', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                defaultColDef: { width: 100 },
            });

            await new GridColumns(api, 'width 100').checkColumns(`
                CENTER
                ├── a width:100
                └── b width:100
            `);

            // Change default width
            api.setGridOption('defaultColDef', { width: 300 });

            await new GridColumns(api, 'width 300').checkColumns(`
                CENTER
                ├── a width:300
                └── b width:300
            `);
        });

        test('an update of columnDefs and defaultColDef together loads the columns once, with both applied', async () => {
            let newColumnsLoaded = 0;
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 1, b: 2 }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                defaultColDef: { width: 100 },
                onNewColumnsLoaded: () => ++newColumnsLoaded,
            });
            await asyncSetTimeout(0);
            newColumnsLoaded = 0;

            api.updateGridOptions({
                columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
                defaultColDef: { width: 120 },
            });
            await asyncSetTimeout(0);

            expect({
                newColumnsLoaded,
                widths: Object.fromEntries(api.getColumns()!.map((col) => [col.getColId(), col.getActualWidth()])),
            }).toEqual({ newColumnsLoaded: 1, widths: { a: 120, b: 120, c: 120 } });
        });

        test('an update of columnDefs and columnTypes together loads the columns once, with both applied', async () => {
            let newColumnsLoaded = 0;
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 1, b: 2 }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                columnTypes: { t: { width: 90 } },
                onNewColumnsLoaded: () => ++newColumnsLoaded,
            });
            await asyncSetTimeout(0);
            newColumnsLoaded = 0;

            api.updateGridOptions({
                columnDefs: [{ field: 'a', type: 't' }, { field: 'b' }],
                columnTypes: { t: { width: 130 } },
            });
            await asyncSetTimeout(0);

            expect({ newColumnsLoaded, aWidth: api.getColumn('a')!.getActualWidth() }).toEqual({
                newColumnsLoaded: 1,
                aWidth: 130,
            });
        });

        test('defaultColDef sortable affects all columns', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                defaultColDef: { sortable: true },
            });

            // Both columns should be sortable
            expect(api.getColumn('a')!.isSortable()).toBe(true);
            expect(api.getColumn('b')!.isSortable()).toBe(true);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
        });
    });

    describe('suppressFieldDotNotation mutations', () => {
        const rowData = [{ a: { b: 'nested' }, 'a.b': 'flat', x: 'X' }];
        const cellText = (api: GridApi, colId: string) =>
            getGridHTMLElement(api)!.querySelector(`.ag-row .ag-cell[col-id="${colId}"]`)!.textContent;
        const cellValue = (api: GridApi, colKey: string) =>
            api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey });

        test.each([
            { from: false, to: true, before: 'nested', after: 'flat' },
            { from: true, to: false, before: 'flat', after: 'nested' },
        ])(
            'switching suppressFieldDotNotation $from -> $to at runtime re-reads an existing dotted field column',
            async ({ from, to, before, after }) => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [{ field: 'a.b' }],
                    rowData,
                    suppressFieldDotNotation: from,
                });
                await asyncSetTimeout(0);
                expect(cellText(api, 'a.b')).toBe(before);
                expect(cellValue(api, 'a.b')).toBe(before);

                api.setGridOption('suppressFieldDotNotation', to);
                await asyncSetTimeout(0);

                expect(cellText(api, 'a.b')).toBe(after);
                expect(cellValue(api, 'a.b')).toBe(after);
            }
        );

        test('switching suppressFieldDotNotation leaves a dot-free field column unchanged', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a.b' }, { field: 'x' }],
                rowData,
                suppressFieldDotNotation: false,
            });
            await asyncSetTimeout(0);
            let colDefChangedCount = 0;
            api.getColumn('x')!.addEventListener('colDefChanged', () => ++colDefChangedCount);

            api.setGridOption('suppressFieldDotNotation', true);
            await asyncSetTimeout(0);

            expect(colDefChangedCount).toBe(0);
            expect(cellText(api, 'x')).toBe('X');
            expect(cellValue(api, 'x')).toBe('X');
        });

        test('setting the same column definitions again does not redefine a dotted field column', async () => {
            const columnDefs: ColDef[] = [{ field: 'a.b' }, { field: 'x' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs, rowData, suppressFieldDotNotation: false });
            await asyncSetTimeout(0);
            let colDefChangedCount = 0;
            api.getColumn('a.b')!.addEventListener('colDefChanged', () => ++colDefChangedCount);

            api.setGridOption('columnDefs', columnDefs);
            await asyncSetTimeout(0);

            expect(colDefChangedCount).toBe(0);
            expect(cellText(api, 'a.b')).toBe('nested');
            expect(cellValue(api, 'a.b')).toBe('nested');
        });

        test.each([
            { from: false, to: true, before: 'nested', after: 'flat' },
            { from: true, to: false, before: 'flat', after: 'nested' },
        ])(
            'switching suppressFieldDotNotation $from -> $to at runtime re-reads a dotted tooltipField',
            async ({ from, to, before, after }) => {
                allowLegacyTooltipProperties();
                try {
                    const api = gridsManager.createGrid('myGrid', {
                        columnDefs: [{ field: 'x', tooltipField: 'a.b' }],
                        rowData,
                        suppressFieldDotNotation: from,
                        tooltipShowDelay: 0,
                        tooltipSwitchShowDelay: 0,
                    });
                    await asyncSetTimeout(0);
                    const cell = getGridHTMLElement(api)!.querySelector<HTMLElement>('.ag-row .ag-cell[col-id="x"]')!;

                    await userEvent.hover(cell);
                    await waitForTooltips(1);
                    expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual([before]);

                    await userEvent.unhover(cell);
                    await waitFor(() => expect(getVisibleTooltips()).toHaveLength(0));
                    api.setGridOption('suppressFieldDotNotation', to);
                    await asyncSetTimeout(0);

                    await userEvent.hover(cell);
                    await waitForTooltips(1);
                    expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual([after]);
                } finally {
                    resetLegacyTooltipProperties();
                }
            }
        );

        test.each([false, true])(
            'setting the same column definitions again does not redefine tooltipField columns (suppressFieldDotNotation %s)',
            async (suppressFieldDotNotation) => {
                allowLegacyTooltipProperties();
                try {
                    const columnDefs: ColDef[] = [
                        { field: 'x', tooltipField: 'a.b' },
                        { field: 'y', tooltipField: 'x' },
                    ];
                    const api = gridsManager.createGrid('myGrid', { columnDefs, rowData, suppressFieldDotNotation });
                    await asyncSetTimeout(0);
                    const counts = { x: 0, y: 0 };
                    api.getColumn('x')!.addEventListener('colDefChanged', () => ++counts.x);
                    api.getColumn('y')!.addEventListener('colDefChanged', () => ++counts.y);

                    api.setGridOption('columnDefs', columnDefs);
                    await asyncSetTimeout(0);

                    expect(counts).toEqual({ x: 0, y: 0 });
                } finally {
                    resetLegacyTooltipProperties();
                }
            }
        );

        const GROUPS_NESTED = ['0 X', '1 1', '1 3', '0 Y', '1 2'];
        const GROUPS_FLAT = ['0 P', '1 1', '1 2', '0 Q', '1 3'];
        test.each([
            { name: 'on', from: false, to: true, before: GROUPS_NESTED, after: GROUPS_FLAT, sameColumns: false },
            { name: 'off', from: true, to: false, before: GROUPS_FLAT, after: GROUPS_NESTED, sameColumns: false },
            {
                name: 'on, same cols',
                from: false,
                to: true,
                before: GROUPS_NESTED,
                after: GROUPS_FLAT,
                sameColumns: true,
            },
        ])(
            'switching suppressFieldDotNotation $name at runtime regroups rows by the value a dotted field row group column now reads',
            async ({ from, to, before, after, sameColumns }) => {
                const groupRows = [
                    { id: '1', a: { b: 'X' }, 'a.b': 'P' },
                    { id: '2', a: { b: 'Y' }, 'a.b': 'P' },
                    { id: '3', a: { b: 'X' }, 'a.b': 'Q' },
                ];
                const groupColumns = (): ColDef[] => [{ field: 'a.b', rowGroup: true, hide: true }, { field: 'id' }];
                const nodes = (api: GridApi) => {
                    const list: string[] = [];
                    api.forEachNode((node) => list.push(`${node.level} ${node.group ? node.key : node.data.id}`));
                    return list;
                };

                const referenceApi = gridsManager.createGrid('myGrid', {
                    columnDefs: groupColumns(),
                    rowData: groupRows,
                    groupDefaultExpanded: -1,
                    suppressFieldDotNotation: to,
                });
                await asyncSetTimeout(0);
                const expectedFromReference = nodes(referenceApi);
                gridsManager.reset();

                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: groupColumns(),
                    rowData: groupRows,
                    groupDefaultExpanded: -1,
                    suppressFieldDotNotation: from,
                });
                await asyncSetTimeout(0);
                expect(nodes(api)).toEqual(before);

                if (sameColumns) {
                    api.updateGridOptions({ columnDefs: groupColumns(), suppressFieldDotNotation: to });
                } else {
                    api.setGridOption('suppressFieldDotNotation', to);
                }
                await asyncSetTimeout(0);

                expect(nodes(api)).toEqual(expectedFromReference);
                expect(nodes(api)).toEqual(after);
            }
        );
    });

    describe('in-place colDef mutations (same ref)', () => {
        test('a definition mutated in place and set again shows its new headerName and width, and a removed then added property', async () => {
            const colA: any = { colId: 'a', headerName: 'A', width: 100, headerTooltip: 'tip' };
            const colB: any = { colId: 'b', headerName: 'B' };
            const cols = [colA, colB];
            const api = gridsManager.createGrid('myGrid', { columnDefs: cols });

            expect(api.getColumn('a')!.getColDef().headerName).toBe('A');
            expect(api.getColumn('a')!.getActualWidth()).toBe(100);
            expect(api.getColumn('a')!.getColDef().headerTooltip).toBe('tip');
            await new GridColumns(api, 'initial').checkColumns(`
                CENTER
                ├── a "A" width:100
                └── b "B" width:200
            `);

            colA.headerName = 'A renamed';
            colA.width = 250;
            api.setGridOption('columnDefs', cols);

            expect(api.getColumn('a')!.getColDef().headerName).toBe('A renamed');
            expect(api.getColumn('b')!.getColDef().headerName).toBe('B');
            expect(api.getColumn('a')!.getActualWidth()).toBe(250);
            await new GridColumns(api, 'headerName and width mutated').checkColumns(`
                CENTER
                ├── a "A renamed" width:250
                └── b "B" width:200
            `);

            delete colA.headerTooltip;
            api.setGridOption('columnDefs', cols);

            expect(api.getColumn('a')!.getColDef().headerTooltip).toBeUndefined();
            await new GridColumns(api, 'headerTooltip removed').checkColumns(`
                CENTER
                ├── a "A renamed" width:250
                └── b "B" width:200
            `);

            colA.headerTooltip = 'added';
            api.setGridOption('columnDefs', cols);

            expect(api.getColumn('a')!.getColDef().headerTooltip).toBe('added');
            await new GridColumns(api, 'headerTooltip added').checkColumns(`
                CENTER
                ├── a "A renamed" width:250
                └── b "B" width:200
            `);
        });

        test('mutating spanRows in place is picked up by the row-span service', async () => {
            const colA: any = { colId: 'a' };
            const cols = [colA];
            const api = gridsManager.createGrid('myGrid', { columnDefs: cols, enableCellSpan: true });
            await new GridColumns(api, `mutating spanRows in place is picked up by the row-span service setup`)
                .checkColumns(`
                    CENTER
                    └── a width:200
                `);
            await new GridRows(api, `mutating spanRows in place is picked up by the row-span service setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')!.getColDef().spanRows).toBeUndefined();

            colA.spanRows = true;
            api.setGridOption('columnDefs', cols);
            await new GridColumns(
                api,
                `mutating spanRows in place is picked up by the row-span service after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └── a width:200 spanRows
            `);
            await new GridRows(
                api,
                `mutating spanRows in place is picked up by the row-span service after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')!.getColDef().spanRows).toBe(true);
        });
    });

    describe('equal definitions set again: what the next update still picks up and keeps', () => {
        const filterGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, TextFilterModule, MultiFilterModule],
        });
        afterEach(() => {
            filterGridsManager.reset();
        });

        /** Counts the `colDefChanged` events of the column from now on. */
        const countColDefChanged = (api: GridApi, colId: string) => {
            const counter = { count: 0 };
            api.getColumn(colId)!.addEventListener('colDefChanged', () => ++counter.count);
            return counter;
        };

        test('a nested object of a definition mutated in place is picked up when the same array is set again', () => {
            const colA: any = { colId: 'a', cellRendererParams: { suffix: 'one', deep: { level: 1 } } };
            const cols = [colA];
            const api = gridsManager.createGrid('myGrid', { columnDefs: cols });
            expect(api.getColumn('a')!.getColDef().cellRendererParams).toEqual({ suffix: 'one', deep: { level: 1 } });
            const changed = countColDefChanged(api, 'a');

            colA.cellRendererParams.suffix = 'two';
            colA.cellRendererParams.deep.level = 2;
            api.setGridOption('columnDefs', cols);

            expect({ params: api.getColumn('a')!.getColDef().cellRendererParams, changed: changed.count }).toEqual({
                params: { suffix: 'two', deep: { level: 2 } },
                changed: 1,
            });
        });

        test('a column type name pushed in place into the type array of a definition is picked up when the same array is set again', () => {
            const colA: any = { colId: 'a', type: ['first'] };
            const cols = [colA];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: cols,
                columnTypes: { first: { cellClass: 'from-first' }, second: { cellClass: 'from-second' } },
            });
            expect(api.getColumn('a')!.getColDef().cellClass).toBe('from-first');

            colA.type.push('second');
            api.setGridOption('columnDefs', cols);

            expect(api.getColumn('a')!.getColDef().cellClass).toBe('from-second');
        });

        test('a Multi Filter child definition mutated in place is picked up when the same array is set again', async () => {
            const textParams = { caseSensitive: false };
            const colA: any = {
                field: 'a',
                filter: 'agMultiColumnFilter',
                filterParams: { filters: [{ filter: 'agTextColumnFilter', filterParams: textParams }] },
            };
            const cols = [colA];
            const api = filterGridsManager.createGrid('myGrid', {
                columnDefs: cols,
                rowData: [{ a: 'alice' }, { a: 'Alice' }, { a: 'bob' }],
            });
            const shown = async () => {
                await api.setColumnFilterModel('a', {
                    filterType: 'multi',
                    filterModels: [{ filterType: 'text', type: 'contains', filter: 'ALI' }],
                });
                api.onFilterChanged();
                await asyncSetTimeout(0);
                const values: unknown[] = [];
                api.forEachNodeAfterFilter((node) => values.push(node.data.a));
                return values;
            };
            expect(await shown()).toEqual(['alice', 'Alice']);

            colA.filterParams.filters[0].filterParams.caseSensitive = true;
            api.setGridOption('columnDefs', cols);
            await asyncSetTimeout(0);

            expect(await shown()).toEqual([]);
        });

        test('an equal definition holding an array of new objects still raises colDefChanged on each update', () => {
            const makeDefs = (): ColDef[] => [
                { colId: 'a', cellEditorParams: { values: [{ id: 1 }, { id: 2 }] } },
                { colId: 'b' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: makeDefs() });
            const changedA = countColDefChanged(api, 'a');
            const changedB = countColDefChanged(api, 'b');

            api.setGridOption('columnDefs', makeDefs());
            const afterFirst = [changedA.count, changedB.count];
            api.setGridOption('columnDefs', makeDefs());

            expect({ afterFirst, afterSecond: [changedA.count, changedB.count] }).toEqual({
                afterFirst: [1, 0],
                afterSecond: [2, 0],
            });
        });

        test('a value pushed in place into the newest of equal definitions shows once the definitions are set again', () => {
            const makeDefs = (): ColDef[] => [
                { colId: 'a', field: 'a', headerComponentParams: { values: ['x', 'y'] } },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: makeDefs() });
            const values = () => api.getColumn('a')!.getColDef().headerComponentParams.values;
            const newest = makeDefs();
            api.setGridOption('columnDefs', newest);
            newest[0].headerComponentParams.values.push('z');
            const beforeSet = [...values()];

            api.setGridOption('columnDefs', newest);

            expect({ beforeSet, afterSet: values() }).toEqual({ beforeSet: ['x', 'y'], afterSet: ['x', 'y', 'z'] });
        });

        test('a definition holding an array of values keeps its colDef while set again equal, and shows a value pushed into it in place', () => {
            const values = ['x', 'y'];
            const makeDefs = (): ColDef[] => [{ colId: 'a', cellEditorParams: { values } }, { colId: 'b' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: makeDefs() });
            const def = () => api.getColumn('a')!.getColDef();
            api.setGridOption('columnDefs', makeDefs());
            const before = def();
            api.setGridOption('columnDefs', [{ colId: 'a', cellEditorParams: { values: ['x', 'y'] } }, { colId: 'b' }]);
            const keptForEqualArray = def() === before;

            values.push('z');
            api.setGridOption('columnDefs', makeDefs());

            expect({
                keptForEqualArray,
                keptAfterPush: def() === before,
                values: def().cellEditorParams.values,
            }).toEqual({
                keptForEqualArray: true,
                keptAfterPush: true,
                values: ['x', 'y', 'z'],
            });
        });

        test('a definition holding null, a class instance or an array of objects keeps its colDef while set again equal, and takes a value replaced in place', () => {
            const when = new Date(0);
            const params: { rows: { id: number }[] | null } = { rows: [{ id: 1 }] };
            const makeDefs = (): ColDef[] => [
                { colId: 'a', context: { owner: null, when } },
                { colId: 'b', context: { params } },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: makeDefs() });
            const defs = () => ['a', 'b'].map((id) => api.getColumn(id)!.getColDef());
            api.setGridOption('columnDefs', makeDefs());
            const before = defs();
            api.setGridOption('columnDefs', makeDefs());
            const keptWhileEqual = defs().map((def, i) => def === before[i]);

            params.rows = null;
            api.setGridOption('columnDefs', makeDefs());

            expect({ keptWhileEqual, rows: defs()[1].context.params.rows }).toEqual({
                keptWhileEqual: [true, true],
                rows: null,
            });
        });

        test('defaultColDef and columnTypes mutated in place show their new values on the kept columns when equal definitions are set again', () => {
            const makeDefs = (): ColDef[] => [{ colId: 'a', type: 'mine' }, { colId: 'b' }];
            const defaultColDef: ColDef = { headerTooltip: 'default one' };
            const columnTypes: Record<string, ColDef> = { mine: { cellClass: 'type one' } };
            const api = gridsManager.createGrid('myGrid', { columnDefs: makeDefs(), defaultColDef, columnTypes });
            const read = () =>
                ['a', 'b'].map((id) => {
                    const { headerTooltip, cellClass } = api.getColumn(id)!.getColDef();
                    return { id, headerTooltip, cellClass };
                });
            api.setGridOption('columnDefs', makeDefs());
            api.setGridOption('columnDefs', makeDefs());
            const defsBefore = ['a', 'b'].map((id) => api.getColumn(id)!.getColDef());
            api.setGridOption('columnDefs', makeDefs());
            const keptWhileEqual = ['a', 'b'].map((id, i) => api.getColumn(id)!.getColDef() === defsBefore[i]);
            const before = read();

            defaultColDef.headerTooltip = 'default two';
            api.setGridOption('columnDefs', makeDefs());
            const afterDefaults = read();
            api.setGridOption('columnDefs', makeDefs()); // merges nothing new: the columns copy their definitions
            columnTypes.mine.cellClass = 'type two';
            api.setGridOption('columnDefs', makeDefs());

            expect({ keptWhileEqual, before, afterDefaults, afterTypes: read() }).toEqual({
                keptWhileEqual: [true, true],
                before: [
                    { id: 'a', headerTooltip: 'default one', cellClass: 'type one' },
                    { id: 'b', headerTooltip: 'default one', cellClass: undefined },
                ],
                afterDefaults: [
                    { id: 'a', headerTooltip: 'default two', cellClass: 'type one' },
                    { id: 'b', headerTooltip: 'default two', cellClass: undefined },
                ],
                afterTypes: [
                    { id: 'a', headerTooltip: 'default two', cellClass: 'type two' },
                    { id: 'b', headerTooltip: 'default two', cellClass: undefined },
                ],
            });
        });

        test('defaultColDef and columnTypes set to new values show them on the kept columns after equal definitions were set', () => {
            const makeDefs = (): ColDef[] => [
                { colId: 'a', type: 'mine' },
                { colId: 'b' },
                { colId: 'c', headerTooltip: 'own' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: makeDefs(),
                defaultColDef: { headerTooltip: 'default one' },
                columnTypes: { mine: { cellClass: 'type one' } },
            });
            const read = () =>
                ['a', 'b', 'c'].map((id) => {
                    const { headerTooltip, cellClass } = api.getColumn(id)!.getColDef();
                    return { id, headerTooltip, cellClass };
                });
            api.setGridOption('columnDefs', makeDefs());
            api.setGridOption('columnDefs', makeDefs());
            const kept = ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getColDef());
            const before = read();

            api.setGridOption('defaultColDef', { headerTooltip: 'default two' });
            const afterDefaults = read();
            api.setGridOption('columnTypes', { mine: { cellClass: 'type two' } });
            const afterTypes = read();
            api.setGridOption('columnDefs', makeDefs());

            expect({
                kept: kept.map((def, i) => def === api.getColumn(['a', 'b', 'c'][i])!.getColDef()),
                before,
                afterDefaults,
                afterTypes,
                afterDefs: read(),
            }).toEqual({
                kept: [false, false, true],
                before: [
                    { id: 'a', headerTooltip: 'default one', cellClass: 'type one' },
                    { id: 'b', headerTooltip: 'default one', cellClass: undefined },
                    { id: 'c', headerTooltip: 'own', cellClass: undefined },
                ],
                afterDefaults: [
                    { id: 'a', headerTooltip: 'default two', cellClass: 'type one' },
                    { id: 'b', headerTooltip: 'default two', cellClass: undefined },
                    { id: 'c', headerTooltip: 'own', cellClass: undefined },
                ],
                afterTypes: [
                    { id: 'a', headerTooltip: 'default two', cellClass: 'type two' },
                    { id: 'b', headerTooltip: 'default two', cellClass: undefined },
                    { id: 'c', headerTooltip: 'own', cellClass: undefined },
                ],
                afterDefs: [
                    { id: 'a', headerTooltip: 'default two', cellClass: 'type two' },
                    { id: 'b', headerTooltip: 'default two', cellClass: undefined },
                    { id: 'c', headerTooltip: 'own', cellClass: undefined },
                ],
            });
        });

        test('a column of a cell data type takes the new definition of its type when dataTypeDefinitions are set after an equal update', () => {
            const tagType = (prefix: string): GridOptions['dataTypeDefinitions'] => ({
                tag: {
                    baseDataType: 'text',
                    extendsDataType: 'text',
                    valueFormatter: (params) => `${prefix}${params.value}`,
                },
            });
            const defs = (): ColDef[] => [{ field: 'v', cellDataType: 'tag' }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(),
                rowData: [{ v: 'x' }],
                dataTypeDefinitions: tagType('A:'),
            });
            const formatted = () =>
                api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'v', useFormatter: true });
            api.setGridOption('columnDefs', defs());
            const beforeChange = formatted();

            api.setGridOption('dataTypeDefinitions', tagType('B:'));

            expect({ beforeChange, afterChange: formatted() }).toEqual({ beforeChange: 'A:x', afterChange: 'B:x' });
        });

        test('a legacy header checkbox option warns it has no effect with the rowSelection object once that is set and the equal definitions are set again', () => {
            const initial: GridOptions = { rowSelection: 'multiple' };
            const colDef: ColDef = { field: 'a', headerCheckboxSelection: true };
            const changed: GridOptions = { rowSelection: { mode: 'multiRow' } };
            const warning = 'headerCheckboxSelection has no effect with the rowSelection object';
            // 306: the legacy options; 322: the warning expected
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306, 322] });
            const warnings = captureWarnings();
            const count = () => warnings().filter((message) => message.includes(warning)).length;
            const defs = (): ColDef[] => [{ ...colDef }];
            const api = gridsManager.createGrid(
                'myGrid',
                { ...initial, columnDefs: defs(), rowData: [{ a: 1 }] },
                { modules: [ValidationModule] }
            );
            api.setGridOption('columnDefs', defs());
            const beforeChange = count();

            api.updateGridOptions(changed);
            api.setGridOption('columnDefs', defs());

            expect({ beforeChange, afterChange: count() }).toEqual({ beforeChange: 0, afterChange: 1 });
        });
    });

    describe('column tree reuse edge cases', () => {
        test('two cols sharing the same field both materialise (one keeps field, other gets unique colId)', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'sport' }, { field: 'sport' }],
            });

            await new GridColumns(api, 'duplicate fields produce two distinct cols').checkColumns(`
                CENTER
                ├── sport "Sport" width:200
                └── sport_1 "Sport" width:200
            `);
        });

        test('new colId matching prior groupId produces a fresh leaf, not a stale group child', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'x', children: [{ colId: 'leaf1' }, { colId: 'leaf2' }] }],
            });

            await new GridColumns(api, 'before: group x with leaves').checkColumns(`
                CENTER
                └─┬ GROUP
                  ├── leaf1 width:200
                  └── leaf2 width:200
            `);

            // Replace with a single flat col whose colId collides with the old groupId.
            api.setGridOption('columnDefs', [{ colId: 'x', field: 'foo' }]);
            await asyncSetTimeout(0);

            await new GridColumns(api, 'after: flat col x replaces group').checkColumns(`
                CENTER
                └── x "Foo" width:200
            `);
            expect(api.getColumn('x')!.getColDef().field).toBe('foo');
        });
    });

    describe('definitions sharing a field', () => {
        const price = (headerName: string, extra: Partial<ColDef> = {}): ColDef => ({
            field: 'price',
            headerName,
            ...extra,
        });
        const columns = (api: GridApi) =>
            api
                .getColumns()!
                .map((col) => [
                    col.getColId(),
                    col.getColDef().headerName,
                    col.getColDef().cellClass ?? null,
                    col.getActualWidth(),
                    col.getSort() ?? null,
                ]);

        test('keep their columns by headerName as they are reordered, removed, added and renamed', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [price('Bid'), price('Ask')] });
            api.applyColumnState({
                state: [
                    { colId: 'price', width: 101 },
                    { colId: 'price_1', width: 102, sort: 'desc' },
                ],
            });

            api.setGridOption('columnDefs', [price('Ask'), price('Bid')]);
            expect(columns(api)).toEqual([
                ['price_1', 'Ask', null, 102, 'desc'],
                ['price', 'Bid', null, 101, null],
            ]);

            api.setGridOption('columnDefs', [price('Ask')]);
            expect(columns(api)).toEqual([['price_1', 'Ask', null, 102, 'desc']]);

            api.setGridOption('columnDefs', [price('Bid'), price('Ask')]);
            expect(columns(api)).toEqual([
                ['price', 'Bid', null, 200, null],
                ['price_1', 'Ask', null, 102, 'desc'],
            ]);
        });

        test('sharing a headerName too keep their columns by equal definition, then take them in order', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [price('X', { cellClass: 'p' }), price('X', { cellClass: 'q' })],
            });
            api.applyColumnState({
                state: [
                    { colId: 'price', width: 101 },
                    { colId: 'price_1', width: 102 },
                ],
            });

            api.setGridOption('columnDefs', [price('X', { cellClass: 'q' }), price('X', { cellClass: 'p' })]);
            expect(columns(api)).toEqual([
                ['price_1', 'X', 'q', 102, null],
                ['price', 'X', 'p', 101, null],
            ]);

            // the equal definition first, though a changed one comes before it
            api.setGridOption('columnDefs', [price('X', { cellClass: 'r' }), price('X', { cellClass: 'q' })]);
            expect(columns(api)).toEqual([
                ['price', 'X', 'r', 101, null],
                ['price_1', 'X', 'q', 102, null],
            ]);

            // no definition equal: in order
            api.setGridOption('columnDefs', [price('X', { cellClass: 's' }), price('X', { cellClass: 't' })]);
            expect(columns(api)).toEqual([
                ['price', 'X', 's', 101, null],
                ['price_1', 'X', 't', 102, null],
            ]);

            // the first equal to a column's definition takes it, the second the column left by its headerName
            api.setGridOption('columnDefs', [price('X', { cellClass: 't' }), price('X', { cellClass: 't' })]);
            expect(columns(api)).toEqual([
                ['price_1', 'X', 't', 102, null],
                ['price', 'X', 't', 101, null],
            ]);

            // a field repeated only by the new definitions: equal columns in order, the changed one new
            api.setGridOption('columnDefs', [price('X', { cellClass: 't' })]);
            api.setGridOption('columnDefs', [price('X', { cellClass: 'u' }), price('X', { cellClass: 't' })]);
            expect(columns(api)).toEqual([
                ['price', 'X', 'u', 200, null],
                ['price_1', 'X', 't', 102, null],
            ]);
        });

        test('take the column of their equal values in another group before one of their headerName in their own group', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'G2', children: [price('W', { cellClass: 'q' })] },
                    { headerName: 'G1', children: [price('X')] },
                ],
            });
            api.applyColumnState({ state: [{ colId: 'price', width: 101 }] });

            api.setGridOption('columnDefs', [
                { headerName: 'G1', children: [price('W', { cellClass: 'q' })] },
                { headerName: 'G2', children: [price('W')] },
            ]);
            expect(columns(api).map(([colId, header, , width]) => [colId, header, width])).toEqual([
                ['price', 'W', 101],
                ['price_1', 'W', 200],
            ]);
        });

        test('moved to another group keep their columns by headerName', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'G1', children: [price('Bid')] },
                    { headerName: 'G2', children: [price('Ask')] },
                ],
            });
            api.applyColumnState({
                state: [
                    { colId: 'price', width: 101 },
                    { colId: 'price_1', width: 102 },
                ],
            });

            api.setGridOption('columnDefs', [
                { headerName: 'G1', children: [price('Ask')] },
                { headerName: 'G2', children: [price('Bid')] },
            ]);
            expect(columns(api)).toEqual([
                ['price_1', 'Ask', null, 102, null],
                ['price', 'Bid', null, 101, null],
            ]);
        });

        test('with a definition whose colId is the field, before or after it, a definition with only the field keeps its own column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [price('Bid', { colId: 'price' }), price('Ask')],
            });
            api.applyColumnState({
                state: [
                    { colId: 'price', width: 101 },
                    { colId: 'price_1', width: 102 },
                ],
            });

            api.setGridOption('columnDefs', [price('Ask')]);
            expect(columns(api)).toEqual([['price_1', 'Ask', null, 102, null]]);

            // the definition with the colId after the one with only the field
            api.setGridOption('columnDefs', [price('Ask'), price('Bid', { colId: 'price' })]);
            expect(columns(api)).toEqual([
                ['price_1', 'Ask', null, 102, null],
                ['price', 'Bid', null, 200, null],
            ]);
            api.setGridOption('columnDefs', [price('Ask')]);
            expect(columns(api)).toEqual([['price_1', 'Ask', null, 102, null]]);
        });
    });

    describe('column group instance reuse across pinned sections', () => {
        test('group with a leaf that unpins has no stale left-pinned wrapper afterwards', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'g', children: [{ colId: 'a', pinned: 'left' }] }],
            });
            await asyncSetTimeout(0);

            await new GridColumns(api, 'before: leaf a pinned left').checkColumns(`
                LEFT
                └─┬ GROUP
                  └── a width:200
            `);

            api.applyColumnState({ state: [{ colId: 'a', pinned: null }] });
            await asyncSetTimeout(0);

            // The leaf moved to centre; there must be no left-pinned wrapper for group 'g' left.
            await new GridColumns(api, 'after: leaf a unpinned, group sits in centre only').checkColumns(`
                CENTER
                └─┬ GROUP
                  └── a width:200
            `);
        });
    });

    describe('all-leaves padded chain wiring', () => {
        test('mixed-depth siblings: naked leaf in a mixed level gets padded ancestor', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        headerName: 'G',
                        children: [{ headerName: 'Inner', children: [{ colId: 'a' }, { colId: 'b' }] }],
                    },
                    { colId: 'c' },
                ],
            });
            await asyncSetTimeout(0);

            // `c` sits at level 0 while the other branch has depth 2 → c must be wrapped in a
            // padded chain so the tree is balanced. Snapshot shows the padded wrapper visually.
            await new GridColumns(api, 'naked c padded under same depth as Inner').checkColumns(`
                CENTER
                ├─┬ "G" GROUP
                │ └─┬ "Inner" GROUP
                │   ├── a width:200
                │   └── b width:200
                └── c width:200
            `);
        });
    });

    describe('column group run-merging', () => {
        test('two adjacent siblings sharing the same originalParent fold under one display wrapper', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        groupId: 'outer',
                        children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                    },
                ],
            });
            await new GridColumns(
                api,
                `two adjacent siblings sharing the same originalParent fold under one display wra setup`
            ).checkColumns(`
                CENTER
                └─┬ GROUP
                  ├── a width:200
                  ├── b width:200
                  └── c width:200
            `);
            await new GridRows(
                api,
                `two adjacent siblings sharing the same originalParent fold under one display wra setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const groups = api.getAllDisplayedColumnGroups()!;
            const outerWrappers: any[] = [];
            const walk = (nodes: any[]) => {
                for (const n of nodes) {
                    if (n.getGroupId?.() === 'outer') {
                        outerWrappers.push(n);
                    }
                    if (n.getChildren) {
                        walk(n.getChildren() ?? []);
                    }
                }
            };
            walk(groups);
            expect(outerWrappers.length).toBe(1);
            expect(outerWrappers[0].getDisplayedChildren()!.length).toBe(3);
            await new GridRows(
                api,
                `two adjacent siblings sharing the same originalParent fold under one display wra final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });
    });

    describe('column tree building edge cases', () => {
        test('column definitions empty at creation, populated, emptied and populated again leave no stale columns or header DOM', async () => {
            const columnDefs = [
                { colId: 'a', field: 'a' },
                { colId: 'b', field: 'b' },
            ];
            const rowData = [
                { a: 'a1', b: 'b1' },
                { a: 'a2', b: 'b2' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: [], rowData });

            const gridElement = getGridHTMLElement(api)!;
            const headerCellCount = () => gridElement.querySelectorAll('.ag-header-cell[col-id]').length;

            expect(api.getAllGridColumns().length).toBe(0);
            expect(api.getAllDisplayedColumns().length).toBe(0);
            expect(headerCellCount()).toBe(0);
            await new GridColumns(api, 'empty').checkColumns('empty');
            await new GridRows(api, 'empty').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0
                └── LEAF id:1
            `);

            api.setGridOption('columnDefs', columnDefs);
            expect(headerCellCount()).toBe(2);
            await new GridColumns(api, 'populated').checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b "B" width:200
            `);
            await new GridRows(api, 'populated').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"a1" b:"b1"
                └── LEAF id:1 a:"a2" b:"b2"
            `);

            api.setGridOption('columnDefs', []);
            expect(api.getAllGridColumns().length).toBe(0);
            expect(headerCellCount()).toBe(0);
            await new GridColumns(api, 'cleared').checkColumns('empty');
            await new GridRows(api, 'cleared').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0
                └── LEAF id:1
            `);

            api.setGridOption('columnDefs', columnDefs);
            expect(headerCellCount()).toBe(2);
            await new GridColumns(api, 're-added').checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b "B" width:200
            `);
            await new GridRows(api, 're-added').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"a1" b:"b1"
                └── LEAF id:1 a:"a2" b:"b2"
            `);

            api.setGridOption('columnDefs', []);
            expect(api.getAllGridColumns().length).toBe(0);
            expect(headerCellCount()).toBe(0);
            await new GridColumns(api, 'cleared again').checkColumns('empty');
            await new GridRows(api, 'cleared again').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0
                └── LEAF id:1
            `);
        });

        test('column tree depth is consistent across sections', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        headerName: 'Group',
                        children: [{ colId: 'a', pinned: 'left' }, { colId: 'b' }],
                    },
                    { colId: 'c', pinned: 'right' },
                ],
            });

            // Tree balancing should ensure all columns are at same depth
            await new GridColumns(api, 'balanced tree').checkColumns(`
                LEFT
                └─┬ "Group" GROUP
                  └── a width:200
                CENTER
                └─┬ "Group" GROUP
                  └── b width:200
                RIGHT
                └── c width:200
            `);
        });

        test('with row grouping, getAllGridColumns lists the auto column first and getColumns only the user columns', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'group', rowGroup: true }, { colId: 'a' }, { colId: 'b' }],
                rowData: [],
            });

            expect(api.getAllGridColumns().map((c: any) => c.getColId())).toEqual([
                'ag-Grid-AutoColumn',
                'group',
                'a',
                'b',
            ]);
            expect(api.getColumns()!.map((c: any) => c.getColId())).toEqual(['group', 'a', 'b']);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── group width:200 rowGroup
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(api, 'columns').check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('auto columns appear when row grouping is added via setColumnDefs, and go when removeRowGroupColumns clears it', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                rowData: [],
            });

            expect(api.getAllGridColumns().map((c: any) => c.getColId())).not.toContain('ag-Grid-AutoColumn');

            api.setGridOption('columnDefs', [{ colId: 'a', rowGroup: true, enableRowGroup: true }, { colId: 'b' }]);

            expect(api.getAllGridColumns().map((c: any) => c.getColId())).toContain('ag-Grid-AutoColumn');
            await new GridColumns(api, 'with auto group').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── a width:200 rowGroup
                └── b width:200
            `);

            api.removeRowGroupColumns(['a']);

            expect(api.getAllGridColumns().map((c: any) => c.getColId())).not.toContain('ag-Grid-AutoColumn');
            await new GridColumns(api, 'no auto group').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
        });

        test('column order restored via restoreColOrder preserves user reordering', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });

            // Reorder: c, a, b
            api.moveColumns(['c'], 0);

            expect(api.getAllDisplayedColumns().map((c: any) => c.getColId())).toEqual(['c', 'a', 'b']);

            // Update colDefs — order should be preserved
            api.setGridOption('columnDefs', [
                { colId: 'a', headerName: 'A2' },
                { colId: 'b', headerName: 'B2' },
                { colId: 'c', headerName: 'C2' },
            ]);

            expect(api.getAllDisplayedColumns().map((c: any) => c.getColId())).toEqual(['c', 'a', 'b']);

            await new GridColumns(api, 'order preserved').checkColumns(`
                CENTER
                ├── c "C2" width:200
                ├── a "A2" width:200
                └── b "B2" width:200
            `);
        });

        test('locked columns are placed correctly after refreshCols', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', lockPosition: 'left' },
                    { colId: 'b' },
                    { colId: 'c', lockPosition: 'right' },
                ],
            });

            await new GridColumns(api, 'locked positions').checkColumns(`
                CENTER
                ├── a width:200 lockPosition:left
                ├── b width:200
                └── c width:200 lockPosition:right
            `);

            // Add a new column — locked positions should be maintained
            api.setGridOption('columnDefs', [
                { colId: 'a', lockPosition: 'left' },
                { colId: 'new' },
                { colId: 'b' },
                { colId: 'c', lockPosition: 'right' },
            ]);

            await new GridColumns(api, 'after adding column').checkColumns(`
                CENTER
                ├── a width:200 lockPosition:left
                ├── new width:200
                ├── b width:200
                └── c width:200 lockPosition:right
            `);
        });
    });

    describe('deeply nested column group depth', () => {
        test('tree depth reflects 4-level nested groups', async () => {
            const api = gridsManager.createGrid('deepGroups', {
                columnDefs: [
                    {
                        headerName: 'L1',
                        children: [
                            {
                                headerName: 'L2',
                                children: [
                                    {
                                        headerName: 'L3',
                                        children: [{ colId: 'leaf' }],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            });
            await asyncSetTimeout(0);

            await new GridColumns(api, 'four-level nested groups').checkColumns(`
                CENTER
                └─┬ "L1" GROUP
                  └─┬ "L2" GROUP
                    └─┬ "L3" GROUP
                      └── leaf width:200
            `);
            const leaf = api.getColumn('leaf');
            expect(leaf).not.toBeNull();
        });
    });

    describe('balanceColumnTree padding (mixed-depth user trees)', () => {
        test('flat leaf and grouped leaf coexist at the same render depth', async () => {
            const api = gridsManager.createGrid('mixDepth', {
                columnDefs: [
                    { colId: 'flat' },
                    {
                        headerName: 'OuterGroup',
                        children: [{ colId: 'nested' }],
                    },
                ],
            });
            await asyncSetTimeout(0);

            await new GridColumns(api, 'flat + nested coexist').checkColumns(`
                CENTER
                ├── flat width:200
                └─┬ "OuterGroup" GROUP
                  └── nested width:200
            `);

            expect(api.getColumn('flat')).not.toBeNull();
            expect(api.getColumn('nested')).not.toBeNull();
        });

        test('autoGroupCol wraps to match user tree depth when rowGroup is added', async () => {
            const api = gridsManager.createGrid('autoColDepth', {
                columnDefs: [
                    { colId: 'country', rowGroup: true },
                    {
                        headerName: 'Stats',
                        children: [
                            {
                                headerName: 'Medals',
                                children: [{ colId: 'gold' }, { colId: 'silver' }],
                            },
                        ],
                    },
                ],
                rowData: [{ country: 'USA', gold: 1, silver: 2 }],
            });
            await asyncSetTimeout(0);

            await new GridColumns(api, 'auto col wrapped to deep tree').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country width:200 rowGroup
                └─┬ "Stats" GROUP
                  └─┬ "Medals" GROUP
                    ├── gold width:200
                    └── silver width:200
            `);
            expect(api.getColumn('ag-Grid-AutoColumn')).not.toBeNull();
        });
    });

    describe('group reuse by groupId across colDef changes', () => {
        test('AgProvidedColumnGroup with same groupId is reused after setColumnDefs', async () => {
            const api = gridsManager.createGrid('groupReuse', {
                columnDefs: [
                    {
                        headerName: 'G1',
                        groupId: 'g1',
                        children: [{ colId: 'a' }, { colId: 'b' }],
                    },
                ],
            });
            await asyncSetTimeout(0);

            const beforeCount = api.getAllGridColumns().length;
            api.setGridOption('columnDefs', [
                {
                    headerName: 'G1 Renamed',
                    groupId: 'g1',
                    children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                },
            ]);
            await asyncSetTimeout(0);

            const afterCount = api.getAllGridColumns().length;
            expect(afterCount).toBe(beforeCount + 1);
            expect(api.getColumn('c')).not.toBeNull();

            await new GridColumns(api, 'group reused with new child').checkColumns(`
                CENTER
                └─┬ "G1 Renamed" GROUP
                  ├── a width:200
                  ├── b width:200
                  └── c width:200
            `);
        });

        test('a group whose headerName alone changes keeps its instance, a listener on it hearing the new name', async () => {
            const defs = (headerName: string): ColGroupDef[] => [
                { headerName, groupId: 'g1', children: [{ colId: 'a' }, { colId: 'b' }] },
            ];
            const api = gridsManager.createGrid('groupRenameAlone', { columnDefs: defs('G1') });
            await asyncSetTimeout(0);
            const before = api.getColumn('a')!.getOriginalParent()!;
            const heard: (string | undefined)[] = [];
            before.addEventListener('headerNameChanged', () => heard.push(before.getColGroupDef()?.headerName));

            api.setGridOption('columnDefs', defs('G1 Renamed'));
            await asyncSetTimeout(0);

            expect(api.getColumn('a')!.getOriginalParent()).toBe(before);
            expect(heard).toEqual(['G1 Renamed']);
            await new GridColumns(api, 'the renamed group').checkColumns(`
                CENTER
                └─┬ "G1 Renamed" GROUP
                  ├── a width:200
                  └── b width:200
            `);
        });

        test('group with different groupId is treated as new instance (not reused)', async () => {
            const columnDefs1: ColGroupDef[] = [{ headerName: 'G1', groupId: 'old', children: [{ colId: 'a' }] }];
            const api = gridsManager.createGrid('groupIdMismatch', { columnDefs: columnDefs1 });
            await asyncSetTimeout(0);

            // Same structure but different groupId — should NOT be reused.
            api.setGridOption('columnDefs', [{ headerName: 'G1', groupId: 'new', children: [{ colId: 'a' }] }]);
            await asyncSetTimeout(0);

            await new GridColumns(api, 'new groupId').checkColumns(`
                CENTER
                └─┬ "G1" GROUP
                  └── a width:200
            `);
        });

        test('a group without groupId keeps its column across a columnDefs update', async () => {
            const api = gridsManager.createGrid('noGroupId', {
                columnDefs: [{ headerName: 'G', children: [{ colId: 'a' }] }],
            });
            await new GridColumns(api, `a group without groupId keeps its column across a columnDefs update setup`)
                .checkColumns(`
                    CENTER
                    └─┬ "G" GROUP
                      └── a width:200
                `);
            await new GridRows(api, `a group without groupId keeps its column across a columnDefs update setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );
            await asyncSetTimeout(0);

            // Columns are matched independently of their groups.
            const colABefore = api.getColumn('a');
            api.setGridOption('columnDefs', [{ headerName: 'G', children: [{ colId: 'a' }] }]);
            await new GridColumns(
                api,
                `a group without groupId keeps its column across a columnDefs update after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  └── a width:200
            `);
            await new GridRows(
                api,
                `a group without groupId keeps its column across a columnDefs update after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);
            expect(api.getColumn('a')).toBe(colABefore);
        });

        test('a group without groupId keeps its open state by headerName, not that of the group that had its id', () => {
            const group = (headerName: string, field: string, marryChildren = false) => ({
                headerName,
                marryChildren,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandNoGroupId', { columnDefs: [group('G1', 'a')] });
            api.setColumnGroupOpened('0', true);

            // G1 redefined: a new group, so N takes the first id by position
            api.setGridOption('columnDefs', [group('N', 'n'), group('G1', 'a', true)]);

            const opened = (id: string) => [
                api.getProvidedColumnGroup(id)!.getColGroupDef()!.headerName,
                api.getProvidedColumnGroup(id)!.isExpanded(),
            ];
            expect([opened('0'), opened('1')]).toEqual([
                ['N', false],
                ['G1', true],
            ]);
        });

        test('a group without groupId keeps its open state by position when it is renamed and other groups repeat one groupId', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            // warning 273: expected groupId collision
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const defs = (headerName: string) => [
                { groupId: 'x', children: [{ field: 'a' }] },
                { groupId: 'x', children: [{ field: 'b' }] },
                { headerName, children: [{ field: 'c' }, { field: 'd', columnGroupShow: 'open' as const }] },
            ];
            const api = gridsManager.createGrid('expandRenamedBesideDuplicates', { columnDefs: defs('G') });
            api.setColumnGroupOpened(api.getColumn('c')!.getOriginalParent()!.getGroupId(), true);

            api.setGridOption('columnDefs', defs('H'));

            const parent = api.getColumn('c')!.getOriginalParent()!;
            expect([parent.getColGroupDef()!.headerName, parent.isExpanded()]).toEqual(['H', true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a group without groupId keeps its open state by position when it is renamed and a column colId equals another group groupId', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            // warning 273: expected id collision between the colId and the groupId
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('expandRenamedBesideColIdEqualGroupId', {
                columnDefs: [
                    { groupId: 'x', children: [{ field: 'a' }] },
                    { headerName: 'G', children: [{ field: 'c' }, { field: 'd', columnGroupShow: 'open' as const }] },
                ],
            });
            api.setColumnGroupOpened(api.getColumn('c')!.getOriginalParent()!.getGroupId(), true);
            expect(api.getColumn('c')!.getOriginalParent()!.isExpanded()).toBe(true);

            api.setGridOption('columnDefs', [
                { colId: 'x', field: 'z' },
                { groupId: 'x', children: [{ field: 'a' }] },
                { headerName: 'H', children: [{ field: 'c' }, { field: 'd', columnGroupShow: 'open' as const }] },
            ]);

            const parent = api.getColumn('c')!.getOriginalParent()!;
            expect([parent.getColGroupDef()!.headerName, parent.isExpanded()]).toEqual(['H', true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('renamed groups without groupId keep their open state when a group kept by its groupId moves after them', () => {
            const group = (headerName: string, field: string, groupId?: string) => ({
                headerName,
                groupId,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandAfterKept', {
                columnDefs: [group('K', 'k', 'k'), group('G1', 'a'), group('G2', 'b')],
            });
            api.setColumnGroupOpened(api.getColumn('a')!.getOriginalParent()!.getGroupId(), true);

            api.setGridOption('columnDefs', [group('N1', 'm'), group('N2', 'n'), group('K', 'k', 'k')]);

            const opened = (field: string) => api.getColumn(field)!.getOriginalParent()!.isExpanded();
            expect([opened('m'), opened('n')]).toEqual([true, false]);
        });

        test('groups without groupId keep their open states when every header is renamed and a group with a groupId is added', () => {
            const group = (headerName: string, field: string, groupId?: string) => ({
                headerName,
                groupId,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandRenamedBesideAdded', {
                columnDefs: [group('Total', 'a'), group('Country', 'b')],
            });
            api.setColumnGroupOpened('1', true);

            api.setGridOption('columnDefs', [group('K', 'k', 'k'), group('Gesamt', 'a'), group('Land', 'b')]);

            const opened = (field: string) => api.getColumn(field)!.getOriginalParent()!.isExpanded();
            expect([opened('k'), opened('a'), opened('b')]).toEqual([false, false, true]);
        });

        test('groups without groupId keep their open states when every header is renamed around a group kept by its groupId', () => {
            const group = (headerName: string, field: string, groupId?: string) => ({
                headerName,
                groupId,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandRenamedAroundKept', {
                columnDefs: [group('Total', 'a'), group('K', 'k', 'k'), group('Country', 'b')],
            });
            api.setColumnGroupOpened(api.getColumn('b')!.getOriginalParent()!.getGroupId(), true);

            api.setGridOption('columnDefs', [group('Gesamt', 'a'), group('K', 'k', 'k'), group('Land', 'b')]);

            const opened = (field: string) => api.getColumn(field)!.getOriginalParent()!.isExpanded();
            expect([opened('a'), opened('k'), opened('b')]).toEqual([false, false, true]);
        });

        test('groups without groupId sharing a headerName keep their open states by the headers of the groups around them', () => {
            const sub = (field: string) => ({
                headerName: 'Sub',
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const defs = (tops: string[]) =>
                tops.map((top) => ({ headerName: top, children: [{ headerName: 'A', children: [sub(top)] }] }));
            const api = gridsManager.createGrid('expandByHeaders', { columnDefs: defs(['T1', 'T2']) });
            const subOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(subOf('T1').getGroupId(), true);

            api.setGridOption('columnDefs', defs(['T2', 'T1']));

            expect([subOf('T1').isExpanded(), subOf('T2').isExpanded()]).toEqual([true, false]);
        });

        test('a group without groupId keeps its open state when defaultColGroupDef sets a groupId', () => {
            const defs = () => [
                { headerName: 'G', children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' as const }] },
            ];
            const api = gridsManager.createGrid('expandDefaultGroupId', {
                columnDefs: defs(),
                defaultColGroupDef: { groupId: 'x' },
            });
            const group = () => api.getColumn('a')!.getOriginalParent()!;
            api.setColumnGroupOpened(group().getGroupId(), true);

            api.setGridOption('columnDefs', defs());

            expect(group().isExpanded()).toBe(true);
        });

        test('renamed groups without groupId take the open states at their positions when a group with a groupId between them is removed', () => {
            const sub = (headerName: string, field: string) => ({
                headerName,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandAroundRemovedGroupId', {
                columnDefs: [sub('G1', 'a'), { groupId: 'k', children: [{ field: 'b' }] }, sub('G2', 'c')],
            });
            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(parentOf('c').getGroupId(), true);

            api.setGridOption('columnDefs', [sub('H1', 'a'), sub('H2', 'c')]);

            expect([parentOf('a').isExpanded(), parentOf('c').isExpanded()]).toEqual([false, true]);
        });

        test('a padding group has no group definition without defaultColGroupDef', () => {
            const api = gridsManager.createGrid('paddingNoDefault', {
                columnDefs: [{ headerName: 'G', children: [{ field: 'a' }] }, { field: 'b' }],
            });

            expect(api.getColumn('b')!.getOriginalParent()!.getColGroupDef()).toBeNull();
        });

        test('a group and a padding group take defaultColGroupDef except its groupId', () => {
            const api = gridsManager.createGrid('paddingDefaultGroupId', {
                columnDefs: [{ headerName: 'G', children: [{ field: 'a' }] }, { field: 'b' }],
                defaultColGroupDef: { groupId: 'x', headerClass: 'h' },
            });
            const defOf = (field: string) => api.getColumn(field)!.getOriginalParent()!.getColGroupDef();

            expect([defOf('a'), defOf('b')].map((def) => `${def?.groupId}:${def?.headerClass}`)).toEqual([
                'undefined:h',
                'undefined:h',
            ]);
            expect(api.getColumnGroupState().some((state) => state.groupId === 'x')).toBe(false);
        });

        test('groups without groupId keep their open states when the groups around them, sharing a headerName, swap their groupIds', () => {
            const sub = (field: string) => ({
                headerName: 'Sub',
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const defs = (tops: string[]) =>
                tops.map((top) => ({ groupId: top, headerName: 'Q1', children: [sub(top)] }));
            const api = gridsManager.createGrid('expandByGroupIds', { columnDefs: defs(['T1', 'T2']) });
            const subOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(subOf('T1').getGroupId(), true);

            api.setGridOption('columnDefs', defs(['T2', 'T1']));

            expect([subOf('T1').isExpanded(), subOf('T2').isExpanded()]).toEqual([true, false]);
        });

        test.each([
            ['their headerNames change, as in a language switch', undefined, ['Group', 'Other'], ['Gruppe', 'Andere']],
            ['the headerName of the group around them changes', 'outer', ['Group', 'Other'], ['Group', 'Other']],
        ])(
            'groups without groupId keep their open states by position when %s',
            (_name, outerGroupId: string | undefined, before: string[], after: string[]) => {
                const group = (headerName: string, field: string) => ({
                    headerName,
                    children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
                });
                const defs = (headers: string[], outer: string) => [
                    {
                        groupId: outerGroupId,
                        headerName: outer,
                        children: [
                            group(headers[0], 'a'),
                            group(headers[1], 'b'),
                            { field: 'c', columnGroupShow: 'open' as const },
                        ],
                    },
                ];
                const api = gridsManager.createGrid('expandByPosition', { columnDefs: defs(before, 'Outer') });
                const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
                api.setColumnGroupOpened(parentOf('a').getGroupId(), true);

                api.setGridOption('columnDefs', defs(after, 'Äußere'));

                const outer = parentOf('a').getOriginalParent()!; // `c`'s own parent is a padding group
                expect([parentOf('a').isExpanded(), parentOf('b').isExpanded(), outer.isExpanded()]).toEqual([
                    true,
                    false,
                    false,
                ]);
            }
        );

        test('a group without groupId takes no open state by position from a group another one matched by headerName', () => {
            const group = (headerName: string, field: string) => ({
                headerName,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandTakenByHeader', {
                columnDefs: [group('A', 'a'), group('B', 'b')],
            });
            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(parentOf('a').getGroupId(), true);

            api.setGridOption('columnDefs', [group('C', 'c'), group('A', 'a')]);

            expect([parentOf('c').isExpanded(), parentOf('a').isExpanded()]).toEqual([false, true]);
        });

        test('a group without groupId added beside a renamed one leaves the open state to the one holding its columns', () => {
            const group = (headerName: string, field: string) => ({
                headerName,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandAdded', { columnDefs: [group('G1', 'a')] });
            api.setColumnGroupOpened('0', true);

            api.setGridOption('columnDefs', [group('N', 'n'), group('M', 'a')]);

            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            expect([parentOf('n').isExpanded(), parentOf('a').isExpanded()]).toEqual([false, true]);
        });

        test('a group without groupId keeps its open state by headerName when the group around it is renamed and a group is added beside it', () => {
            const group = (headerName: string, field: string) => ({
                headerName,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandOuterRenamed', {
                columnDefs: [{ headerName: 'Year', children: [group('Q1', 'a')] }],
            });
            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(parentOf('a').getGroupId(), true);

            api.setGridOption('columnDefs', [{ headerName: 'Année', children: [group('Q1', 'a'), group('Q2', 'b')] }]);

            expect([parentOf('a').isExpanded(), parentOf('b').isExpanded()]).toEqual([true, false]);
        });

        test('a group without groupId after a column keeps its open state by headerName', () => {
            const defs = () => [
                { field: 'x' },
                { headerName: 'G', children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' as const }] },
            ];
            const api = gridsManager.createGrid('expandAfterColumn', { columnDefs: defs() });
            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(parentOf('a').getGroupId(), true);

            api.setGridOption('columnDefs', defs());

            expect(parentOf('a').isExpanded()).toBe(true);
        });

        test('a group without groupId does not take the open state of a removed group with a groupId and the same headerName', () => {
            const group = (field: string, groupId?: string) => ({
                groupId,
                headerName: 'G',
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandFromGroupId', { columnDefs: [group('a', 'g')] });
            api.setColumnGroupOpened('g', true);

            api.setGridOption('columnDefs', [group('b')]);

            expect(api.getColumn('b')!.getOriginalParent()!.isExpanded()).toBe(false);
        });

        test('a group keeps its open state when a def before it takes its groupId and when that def is removed', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected id collision
            const group = {
                groupId: 'g',
                headerName: 'G',
                children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' as const }],
            };
            const api = gridsManager.createGrid('expandGroupIdFreed', { columnDefs: [{ colId: 'g' }, group] });
            const parent = () => api.getColumn('a')!.getOriginalParent()!;
            api.setColumnGroupOpened('g_1', true);
            expect(api.getProvidedColumnGroup('g_1')!.isExpanded()).toBe(true);

            api.setGridOption('columnDefs', [group]);

            expect([parent().getGroupId(), parent().isExpanded()]).toEqual(['g', true]);
            api.setColumnGroupOpened('g', false);

            api.setGridOption('columnDefs', [{ colId: 'g' }, group]);

            expect([parent().getGroupId(), parent().isExpanded()]).toEqual(['g_1', false]);
            api.setColumnGroupOpened('g_1', true);

            api.setGridOption('columnDefs', [group]);

            expect([parent().getGroupId(), parent().isExpanded()]).toEqual(['g', true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a group nested in a group with the same groupId keeps its open state when the outer one changes', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected groupId collision
            const defs = (outerHeader: string) => [
                {
                    groupId: 'g',
                    headerName: outerHeader,
                    children: [
                        { field: 'x' },
                        { field: 'y', columnGroupShow: 'open' as const },
                        {
                            groupId: 'g',
                            headerName: 'I',
                            children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' as const }],
                        },
                    ],
                },
            ];
            const api = gridsManager.createGrid('expandNestedSameGroupId', { columnDefs: defs('O') });
            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            api.setColumnGroupOpened(parentOf('a').getGroupId(), true);

            api.setGridOption('columnDefs', defs('O2'));

            expect([api.getProvidedColumnGroup('g')!.isExpanded(), parentOf('a').isExpanded()]).toEqual([false, true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('duplicate groupIds whose definitions change keep their open states in order', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected groupId collision
            const group = (headerName: string, field: string) => ({
                groupId: 'g',
                headerName,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandDuplicatesChanged', {
                columnDefs: [group('A', 'a'), group('B', 'b')],
            });
            api.setColumnGroupOpened('g_1', true);

            api.setGridOption('columnDefs', [group('A2', 'a'), group('B2', 'b')]);

            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            expect([parentOf('a').isExpanded(), parentOf('b').isExpanded()]).toEqual([false, true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a duplicate groupId added in an update takes no open state, and keeps its own at its suffixed id', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected groupId collision
            const group = (field: string) => ({
                groupId: 'g',
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandDuplicateAdded', { columnDefs: [group('a')] });
            api.setColumnGroupOpened('g', true);
            const openStates = () => [
                api.getProvidedColumnGroup('g')!.isExpanded(),
                api.getProvidedColumnGroup('g_1')!.isExpanded(),
            ];

            api.setGridOption('columnDefs', [group('a'), group('b')]);
            expect(openStates()).toEqual([true, false]);

            api.setColumnGroupOpened('g', false);
            api.setColumnGroupOpened('g_1', true);
            api.setGridOption('columnDefs', [group('a'), group('b')]);
            expect(openStates()).toEqual([false, true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a group keeps its id and open state when a field with its groupId comes before it', () => {
            const warn = vi.spyOn(console, 'warn');
            const group = {
                groupId: 'g',
                headerName: 'G',
                children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' as const }],
            };
            const api = gridsManager.createGrid('fieldBeforeGroup', { columnDefs: [group] });
            api.setColumnGroupOpened('g', true);

            api.setGridOption('columnDefs', [{ field: 'g' }, group]);

            const parent = api.getColumn('a')!.getOriginalParent()!;
            expect([parent.getGroupId(), parent.isExpanded(), api.getColumns()![0].getColId()]).toEqual([
                'g',
                true,
                'g_1',
            ]);
            expect(warn).not.toHaveBeenCalled();
        });

        test('a group without groupId edited in place to another headerName keeps its open state at its position', () => {
            const group: ColGroupDef = {
                headerName: 'G',
                children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' }],
            };
            const api = gridsManager.createGrid('anonymousEdited', { columnDefs: [group] });
            api.setColumnGroupOpened(api.getColumn('a')!.getOriginalParent()!.getGroupId(), true);

            group.headerName = 'H';
            api.setGridOption('columnDefs', [group]);

            const parent = api.getColumn('a')!.getOriginalParent()!;
            expect([parent.getColGroupDef()!.headerName, parent.isExpanded()]).toEqual(['H', true]);
        });

        test('a group without groupId keeps its open state by headerName when a colId takes its generated id', () => {
            const group = (): ColGroupDef => ({
                headerName: 'G',
                children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' }],
            });
            const api = gridsManager.createGrid('anonymousIdTaken', { columnDefs: [group()] });
            const groupId = api.getColumn('a')!.getOriginalParent()!.getGroupId();
            api.setColumnGroupOpened(groupId, true);

            api.setGridOption('columnDefs', [{ colId: groupId, headerName: 'K' }, group()]);

            const parent = api.getColumn('a')!.getOriginalParent()!;
            expect([parent.getGroupId() === groupId, parent.isExpanded()]).toEqual([false, true]);
        });

        test('groups set again after columnDefs [] start closed', () => {
            const group = (): ColGroupDef => ({
                groupId: 'g',
                children: [{ field: 'a' }, { field: 'a2', columnGroupShow: 'open' }],
            });
            const api = gridsManager.createGrid('groupsAfterEmpty', { columnDefs: [group()] });
            api.setColumnGroupOpened('g', true);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [group()]);

            expect(api.getColumn('a')!.getOriginalParent()!.isExpanded()).toBe(false);
        });

        test('a groupId equal to the generated id of a group without groupId does not take its open state', () => {
            const group = (headerName: string, field: string, groupId?: string) => ({
                headerName,
                groupId,
                children: [{ field }, { field: `${field}2`, columnGroupShow: 'open' as const }],
            });
            const api = gridsManager.createGrid('expandGeneratedId', { columnDefs: [group('G', 'a')] });
            api.setColumnGroupOpened('0', true);

            api.setGridOption('columnDefs', [group('X', 'x', '0'), group('G', 'a')]);

            const parentOf = (field: string) => api.getColumn(field)!.getOriginalParent()!;
            expect([parentOf('x').getGroupId(), parentOf('x').isExpanded(), parentOf('a').isExpanded()]).toEqual([
                '0',
                false,
                true,
            ]);
        });

        test('expanded state restored on group reuse via groupId', async () => {
            // `setExpanded(existingGroup.isExpanded())` propagates the prior open/close state to
            // the new group instance when groupId matches.
            const api = gridsManager.createGrid('expandRestore', {
                columnDefs: [
                    {
                        headerName: 'G',
                        groupId: 'g',
                        openByDefault: true,
                        children: [{ colId: 'a' }, { colId: 'b', columnGroupShow: 'open' }],
                    },
                ],
            });
            await new GridColumns(api, `expanded state restored on group reuse via groupId setup`).checkColumns(`
                CENTER
                └─┬ "G" GROUP open
                  ├── a width:200
                  └── b width:200 columnGroupShow:open
            `);
            await new GridRows(api, `expanded state restored on group reuse via groupId setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            // Collapse the group.
            api.setColumnGroupOpened('g', false);
            await new GridColumns(api, `expanded state restored on group reuse via groupId after setColumnGroupOpened`)
                .checkColumns(`
                    CENTER
                    └─┬ "G" GROUP closed
                      ├── a width:200
                      └── b width:200 columnGroupShow:open hidden
                `);
            await asyncSetTimeout(0);
            // Sanity: 'b' is hidden when group is collapsed.
            const beforeIds = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(beforeIds).not.toContain('b');

            // Re-apply same defs — group should be reused AND keep its collapsed state.
            api.setGridOption('columnDefs', [
                {
                    headerName: 'G',
                    groupId: 'g',
                    openByDefault: true,
                    children: [{ colId: 'a' }, { colId: 'b', columnGroupShow: 'open' }],
                },
            ]);
            await new GridColumns(
                api,
                `expanded state restored on group reuse via groupId after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP closed
                  ├── a width:200
                  └── b width:200 columnGroupShow:open hidden
            `);
            await new GridRows(api, `expanded state restored on group reuse via groupId after setGridOption columnDefs`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);
            await asyncSetTimeout(0);

            const afterIds = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(afterIds).not.toContain('b');
        });

        test('group instance is reused when colGroupDef is structurally unchanged', async () => {
            const api = gridsManager.createGrid('groupReuse', {
                columnDefs: [{ headerName: 'G', groupId: 'g', children: [{ colId: 'a' }, { colId: 'b' }] }],
            });
            await new GridColumns(api, `group instance is reused when colGroupDef is structurally unchanged setup`)
                .checkColumns(`
                    CENTER
                    └─┬ "G" GROUP
                      ├── a width:200
                      └── b width:200
                `);
            await new GridRows(api, `group instance is reused when colGroupDef is structurally unchanged setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );
            await asyncSetTimeout(0);

            const groupBefore = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
            expect(groupBefore.getGroupId()).toBe('g');

            api.setGridOption('columnDefs', [
                { headerName: 'G', groupId: 'g', children: [{ colId: 'a' }, { colId: 'b' }] },
            ]);
            await new GridColumns(
                api,
                `group instance is reused when colGroupDef is structurally unchanged after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  ├── a width:200
                  └── b width:200
            `);
            await new GridRows(
                api,
                `group instance is reused when colGroupDef is structurally unchanged after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const groupAfter = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
            expect(groupAfter === groupBefore).toBe(true);
        });

        test('group instance is replaced when colGroupDef structurally changes', async () => {
            const api = gridsManager.createGrid('groupReplace', {
                columnDefs: [{ headerName: 'Original', groupId: 'g', children: [{ colId: 'a' }] }],
            });
            await new GridColumns(api, `group instance is replaced when colGroupDef structurally changes setup`)
                .checkColumns(`
                    CENTER
                    └─┬ "Original" GROUP
                      └── a width:200
                `);
            await new GridRows(api, `group instance is replaced when colGroupDef structurally changes setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const groupBefore = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();

            // a rename alone keeps the group (refreshed in place): `headerClass` changes its definition
            api.setGridOption('columnDefs', [
                { headerName: 'Changed', headerClass: 'changed', groupId: 'g', children: [{ colId: 'a' }] },
            ]);
            await new GridColumns(
                api,
                `group instance is replaced when colGroupDef structurally changes after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "Changed" GROUP
                  └── a width:200
            `);
            await new GridRows(
                api,
                `group instance is replaced when colGroupDef structurally changes after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const groupAfter = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
            expect(groupAfter !== groupBefore).toBe(true);
            expect(groupAfter.getColGroupDef()!.headerName).toBe('Changed');
        });

        test('a group kept by its groupId stays the same group when it gains a headerName and when it loses it', () => {
            const api = gridsManager.createGrid('groupGainsName', {
                columnDefs: [{ groupId: 'g', children: [{ colId: 'a' }] }],
            });
            const groupOf = () => api.getColumn('a')!.getOriginalParent()!;
            const before = groupOf();

            api.setGridOption('columnDefs', [{ groupId: 'g', headerName: 'G', children: [{ colId: 'a' }] }]);
            const named = [groupOf() === before, groupOf().getColGroupDef()!.headerName];
            api.setGridOption('columnDefs', [{ groupId: 'g', children: [{ colId: 'a' }] }]);

            expect([...named, groupOf() === before, groupOf().getColGroupDef()!.headerName]).toEqual([
                true,
                'G',
                true,
                undefined,
            ]);
        });

        test('reused group has its colGroupDef updated to reflect the latest children array', async () => {
            // Even though `children` is excluded from the structural compare (refs change per
            // call), the reused instance's `colGroupDef.children` MUST point to the latest
            // user-supplied array so consumers reading `getColGroupDef().children` don't see
            // stale data after a child was added/removed.
            const api = gridsManager.createGrid('groupColDefRef', {
                columnDefs: [{ headerName: 'G', groupId: 'g', children: [{ colId: 'a' }] }],
            });
            await new GridColumns(
                api,
                `reused group has its colGroupDef updated to reflect the latest children array setup`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  └── a width:200
            `);
            await new GridRows(
                api,
                `reused group has its colGroupDef updated to reflect the latest children array setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const groupBefore = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
            expect(groupBefore.getColGroupDef()!.children.length).toBe(1);

            api.setGridOption('columnDefs', [
                { headerName: 'G', groupId: 'g', children: [{ colId: 'a' }, { colId: 'b' }] },
            ]);
            await new GridColumns(
                api,
                `reused group has its colGroupDef updated to reflect the latest children array after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  ├── a width:200
                  └── b width:200
            `);
            await new GridRows(
                api,
                `reused group has its colGroupDef updated to reflect the latest children array after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const groupAfter = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
            // Same instance was reused.
            expect(groupAfter === groupBefore).toBe(true);
            // But its colGroupDef.children reflects the NEW children array (length 2 not 1).
            expect(groupAfter.getColGroupDef()!.children.length).toBe(2);
            const second = groupAfter.getColGroupDef()!.children[1];
            expect('colId' in second && second.colId).toBe('b');
        });

        test('reused group picks up new children when cols are added to it', async () => {
            const api = gridsManager.createGrid('groupChildrenAdd', {
                columnDefs: [{ headerName: 'G', groupId: 'g', children: [{ colId: 'a' }, { colId: 'b' }] }],
            });
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols before adding child').checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  ├── a width:200
                  └── b width:200
            `);

            const groupBefore = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();

            api.setGridOption('columnDefs', [
                {
                    headerName: 'G',
                    groupId: 'g',
                    children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                },
            ]);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after adding child c').checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  ├── a width:200
                  ├── b width:200
                  └── c width:200
            `);

            const groupAfter = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
            expect(groupAfter === groupBefore).toBe(true);
            expect(api.getColumn('c')).not.toBeNull();
            expect(api.getColumn('c')!.getParent()!.getProvidedColumnGroup() === groupBefore).toBe(true);
        });

        test('mutating colGroupDef in place is picked up on refresh', async () => {
            const group: any = { headerName: 'G', groupId: 'g', children: [{ colId: 'a' }] };
            const api = gridsManager.createGrid('groupMutate', { columnDefs: [group] });
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with original group headerName').checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  └── a width:200
            `);

            expect(api.getColumn('a')!.getParent()!.getProvidedColumnGroup().getColGroupDef()!.headerName).toBe('G');

            group.headerName = 'G renamed';
            api.setGridOption('columnDefs', [group]);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with renamed group headerName').checkColumns(`
                CENTER
                └─┬ "G renamed" GROUP
                  └── a width:200
            `);

            expect(api.getColumn('a')!.getParent()!.getProvidedColumnGroup().getColGroupDef()!.headerName).toBe(
                'G renamed'
            );
        });

        // Cascade: when AgProvidedColumnGroup is reused, the displayed AgColumnGroup wrapper
        // also reuses (its lookup gated on `columnGroup.providedColumnGroup === providedGroup`).
        // Before AgProvidedColumnGroup reuse, this cascade was always broken.
        test('displayed AgColumnGroup is reused when AgProvidedColumnGroup is reused', async () => {
            const api = gridsManager.createGrid('groupCascade', {
                columnDefs: [{ headerName: 'G', groupId: 'g', children: [{ colId: 'a' }] }],
            });
            await new GridColumns(api, `displayed AgColumnGroup is reused when AgProvidedColumnGroup is reused setup`)
                .checkColumns(`
                    CENTER
                    └─┬ "G" GROUP
                      └── a width:200
                `);
            await new GridRows(api, `displayed AgColumnGroup is reused when AgProvidedColumnGroup is reused setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);
            await asyncSetTimeout(0);

            const displayedBefore = api.getColumn('a')!.getParent();
            const providedBefore = displayedBefore!.getProvidedColumnGroup();

            api.setGridOption('columnDefs', [{ headerName: 'G', groupId: 'g', children: [{ colId: 'a' }] }]);
            await new GridColumns(
                api,
                `displayed AgColumnGroup is reused when AgProvidedColumnGroup is reused after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  └── a width:200
            `);
            await new GridRows(
                api,
                `displayed AgColumnGroup is reused when AgProvidedColumnGroup is reused after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const displayedAfter = api.getColumn('a')!.getParent();
            const providedAfter = displayedAfter!.getProvidedColumnGroup();
            expect(providedAfter === providedBefore).toBe(true);
            expect(displayedAfter === displayedBefore).toBe(true);
        });

        // Edge case: a NEW sibling claims the same id-string that the existing group used.
        // Reuse must NOT fire — would collide and silently shadow the sibling col.
        test('group reuse falls back to a fresh id when a sibling claimed the existing groupId first', async () => {
            // Asserts warning #273 (provided id already in use) fires when a sibling claims the groupId first.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            try {
                const api = gridsManager.createGrid('groupIdClash', {
                    columnDefs: [{ headerName: 'G', groupId: 'g', children: [{ colId: 'a' }] }],
                });
                await asyncSetTimeout(0);

                const groupBefore = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
                expect(groupBefore.getGroupId()).toBe('g');

                // New defs: a col with colId='g' is processed FIRST, claiming the 'g' id. The
                // group def below with groupId='g' must NOT reuse (would collide) — gets 'g_1'.
                api.setGridOption('columnDefs', [
                    { colId: 'g' },
                    { headerName: 'G', groupId: 'g', children: [{ colId: 'a' }] },
                ]);
                await asyncSetTimeout(0);

                const groupAfter = api.getColumn('a')!.getParent()!.getProvidedColumnGroup();
                expect(groupAfter !== groupBefore).toBe(true);
                expect(groupAfter.getGroupId()).toBe('g_1');
                expect(api.getColumn('g')).not.toBeNull();

                expect(consoleWarnSpy).toHaveBeenCalledWith(
                    expect.stringContaining('warning #273'),
                    expect.stringContaining('Provided column id `g` was already in use'),
                    expect.any(String)
                );
            } finally {
                consoleWarnSpy.mockRestore();
            }
        });
    });

    describe('column-tree build edge cases', () => {
        test('col reuse by ColDef reference when no colId/field', async () => {
            // Tail-of-priority `findExistingCol` path: neither colId nor field set, so the new
            // def has to literally `===` the prior `userProvidedColDef` to be reused. Verified by
            // passing the SAME def object twice.
            const sharedDef: ColDef = { width: 123 };
            const api = gridsManager.createGrid('refReuse', { columnDefs: [sharedDef] });
            await new GridColumns(api, `col reuse by ColDef reference when no colId/field setup`).checkColumns(`
                CENTER
                └── 0 width:123
            `);
            await new GridRows(api, `col reuse by ColDef reference when no colId/field setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const colBefore = api.getAllGridColumns()[0];
            expect(colBefore.getActualWidth()).toBe(123);

            // Re-apply the same def object — col should be reused (same instance).
            api.setGridOption('columnDefs', [sharedDef]);
            await new GridColumns(
                api,
                `col reuse by ColDef reference when no colId/field after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └── 0 width:123
            `);
            await new GridRows(api, `col reuse by ColDef reference when no colId/field after setGridOption columnDefs`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);
            await asyncSetTimeout(0);

            expect(api.getAllGridColumns()[0]).toBe(colBefore);
        });

        test('a number colId or groupId given from JavaScript keeps positional ids off its string form', async () => {
            // JSON stands in for a JavaScript caller: `colId` and `groupId` are typed strings
            const defs = (): (ColDef | ColGroupDef)[] =>
                JSON.parse(
                    '[{"headerName":"c"},{"headerName":"d"},{"colId":1,"headerName":"n1"},' +
                        '{"headerName":"g","children":[{"field":"x"}]},{"groupId":0,"headerName":"n0","children":[{"field":"y"}]}]'
                );
            const api = gridsManager.createGrid('numberIds', { columnDefs: defs() });
            await asyncSetTimeout(0);
            // ids are numbered in walk order, each padding group after its column, skipping the declared 0 and 1
            const expected = {
                columns: [
                    ['c', '2'],
                    ['d', '4'],
                    ['n1', '1'],
                    ['x', 'x'],
                    ['y', 'y'],
                ],
                groups: [
                    [null, '3'],
                    [null, '5'],
                    [null, '6'],
                    ['g', '7'],
                    ['n0', '0'],
                ],
                one: 'n1',
            };
            const read = () => ({
                columns: api.getColumns()!.map((c) => [c.getColDef().headerName ?? c.getColDef().field, c.getColId()]),
                groups: api
                    .getAllDisplayedColumnGroups()!
                    .filter((g) => !g.isColumn)
                    .map((g) => [g.getColGroupDef()?.headerName ?? null, g.getGroupId()]),
                one: api.getColumn('1')?.getColDef().headerName,
            });
            expect(read()).toEqual(expected);

            api.setGridOption('columnDefs', defs());
            await asyncSetTimeout(0);
            expect(read()).toEqual(expected);
        });

        test('a number colId given from JavaScript takes its column back from the definition object that built it', async () => {
            // JSON stands in for a JavaScript caller: `colId` is typed a string
            const first: ColDef = JSON.parse('{"colId":1,"headerName":"A"}');
            const api = gridsManager.createGrid('numberIdMoved', { columnDefs: [first] });
            await asyncSetTimeout(0);
            const column = api.getColumn('1');
            delete first.colId; // the same object, changed in place, no longer declares the id
            api.setGridOption('columnDefs', [first, JSON.parse('{"colId":1,"headerName":"N"}')]);
            await asyncSetTimeout(0);
            expect(api.getColumns()!.map((col) => [col.getColDef().headerName, col === column])).toEqual([
                ['A', false],
                ['N', true],
            ]);
        });

        test('padding: leaf at depth 0 paired with leaves nested deep gets synthetic groups', async () => {
            // `balanceColumnTree` pads leaf 'flat' (at depth 0) with synthetic groups so it
            // shares the depth of the nested leaves. Test verifies the grid still renders
            // correctly — the padded synthetic groups are transparent to displayed col lists.
            const api = gridsManager.createGrid('padding', {
                columnDefs: [
                    { colId: 'flat' },
                    {
                        headerName: 'L1',
                        children: [
                            {
                                headerName: 'L2',
                                children: [{ colId: 'deep' }],
                            },
                        ],
                    },
                ],
            });
            await asyncSetTimeout(0);

            // Both leaves displayed; tree depth driven by the deeper branch.
            const ids = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(ids).toContain('flat');
            expect(ids).toContain('deep');
            await new GridColumns(api, 'padded leaf').checkColumns(`
                CENTER
                ├── flat width:200
                └─┬ "L1" GROUP
                  └─┬ "L2" GROUP
                    └── deep width:200
            `);
        });

        test('padding works on community grid mock without colGroupSvc', async () => {
            // When `colGroupSvc` is undefined (community grids w/o group module), `buildGroup`
            // returns null and balance is skipped. Cover with empty groups via lack of children
            // module — we can't easily disable colGroupSvc from tests, but we verify the
            // colGroup-less path doesn't error by using flat defs only (group module no-ops).
            const api = gridsManager.createGrid('flatNoGroups', {
                columnDefs: [{ colId: 'x' }, { colId: 'y' }, { colId: 'z' }],
            });
            await new GridColumns(api, `padding works on community grid mock without colGroupSvc setup`).checkColumns(
                `
                    CENTER
                    ├── x width:200
                    ├── y width:200
                    └── z width:200
                `
            );
            await new GridRows(api, `padding works on community grid mock without colGroupSvc setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const ids = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(ids).toEqual(['x', 'y', 'z']);
            await new GridRows(api, `padding works on community grid mock without colGroupSvc final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });
    });

    describe('getColDefColOrCol vs getCol semantics', () => {
        test('getColumn resolves both user cols and service cols by id', async () => {
            const api = gridsManager.createGrid('getColSurface', {
                columnDefs: [{ field: 'country', rowGroup: true }, { field: 'value' }],
                rowData: [{ country: 'USA', value: 1 }],
                rowSelection: { mode: 'multiRow', checkboxes: true },
                rowNumbers: true,
            });
            await new GridColumns(api, `getColumn resolves both user cols and service cols by id setup`).checkColumns(
                `
                    LEFT
                    └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                    CENTER
                    ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                    ├── ag-Grid-AutoColumn "Group" width:200
                    ├── country "Country" width:200 rowGroup
                    └── value "Value" width:200
                `
            );
            await new GridRows(api, `getColumn resolves both user cols and service cols by id setup`).check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country-USA row-number:"1" ag-Grid-AutoColumn:"USA"
                · └── LEAF hidden id:0 row-number:"1" country:"USA" value:1
            `);
            await asyncSetTimeout(0);

            expect(api.getColumn('value')).not.toBeNull();
            expect(api.getColumn('country')).not.toBeNull();
            expect(api.getColumn('ag-Grid-AutoColumn')).not.toBeNull();
            expect(api.getColumn('ag-Grid-SelectionColumn')).not.toBeNull();
            expect(api.getColumn('ag-Grid-RowNumbersColumn')).not.toBeNull();
            expect(api.getColumn('does-not-exist')).toBeNull();
            await new GridRows(api, `getColumn resolves both user cols and service cols by id final state`).check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country-USA row-number:"1" ag-Grid-AutoColumn:"USA"
                · └── LEAF hidden id:0 row-number:"1" country:"USA" value:1
            `);
        });
    });

    describe('colDef ref adoption on structurally-equal refresh', () => {
        test('AgColumn adopts the new userProvidedColDef and keeps its merged colDef when structurally equal', async () => {
            const initialColA: ColDef = { colId: 'a', headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [initialColA, { colId: 'b' }] });
            await new GridColumns(api, `AgColumn keeps its merged colDef when structurally equal setup`).checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b width:200
            `);
            await new GridRows(api, `AgColumn keeps its merged colDef when structurally equal setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const column = api.getColumn('a')!;
            expect(column.getUserProvidedColDef()).toBe(initialColA);
            const initialMergedRef = column.getColDef();

            const replacementColA: ColDef = { colId: 'a', headerName: 'A' };
            api.setGridOption('columnDefs', [replacementColA, { colId: 'b' }]);
            await new GridColumns(
                api,
                `AgColumn keeps its merged colDef when structurally equal after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b width:200
            `);
            await new GridRows(
                api,
                `AgColumn keeps its merged colDef when structurally equal after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')!).toBe(column);
            expect(column.getUserProvidedColDef()).toBe(replacementColA);
            expect(column.getColDef()).toBe(initialMergedRef);
        });

        test('AgProvidedColumnGroup adopts new colGroupDef ref when structurally equal', async () => {
            const initialGroup: ColGroupDef = {
                groupId: 'g',
                headerName: 'G',
                children: [{ colId: 'a' }],
            };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [initialGroup] });
            await new GridColumns(api, `AgProvidedColumnGroup adopts new colGroupDef ref when structurally equal setup`)
                .checkColumns(`
                    CENTER
                    └─┬ "G" GROUP
                      └── a width:200
                `);
            await new GridRows(api, `AgProvidedColumnGroup adopts new colGroupDef ref when structurally equal setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);

            const providedGroup = api.getProvidedColumnGroup('g')! as any;
            const initialMergedRef = providedGroup.getColGroupDef();

            const replacementGroup: ColGroupDef = {
                groupId: 'g',
                headerName: 'G',
                children: [{ colId: 'a' }],
            };
            api.setGridOption('columnDefs', [replacementGroup]);
            await new GridColumns(
                api,
                `AgProvidedColumnGroup adopts new colGroupDef ref when structurally equal after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ "G" GROUP
                  └── a width:200
            `);
            await new GridRows(
                api,
                `AgProvidedColumnGroup adopts new colGroupDef ref when structurally equal after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getProvidedColumnGroup('g')! as any).toBe(providedGroup);
            expect(providedGroup.getColGroupDef()).not.toBe(initialMergedRef);
        });
    });

    describe('orphan destruction on group child removal', () => {
        test('removed leaf is destroyed when parent group is reused with fewer children', async () => {
            const defs1: ColGroupDef[] = [
                {
                    groupId: 'g',
                    children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs1 });
            await new GridColumns(
                api,
                `removed leaf is destroyed when parent group is reused with fewer children setup`
            ).checkColumns(`
                CENTER
                └─┬ GROUP
                  ├── a width:200
                  ├── b width:200
                  └── c width:200
            `);
            await new GridRows(api, `removed leaf is destroyed when parent group is reused with fewer children setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);

            const colC = api.getColumn('c')! as any;
            expect(colC.isAlive()).toBe(true);

            const defs2: ColGroupDef[] = [
                {
                    groupId: 'g',
                    children: [{ colId: 'a' }, { colId: 'b' }],
                },
            ];
            api.setGridOption('columnDefs', defs2);
            await new GridColumns(
                api,
                `removed leaf is destroyed when parent group is reused with fewer children after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ GROUP
                  ├── a width:200
                  └── b width:200
            `);
            await new GridRows(
                api,
                `removed leaf is destroyed when parent group is reused with fewer children after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(colC.isAlive()).toBe(false);
            expect(api.getColumn('a')).not.toBeNull();
            expect(api.getColumn('b')).not.toBeNull();
            expect(api.getColumn('c')).toBeNull();
        });

        test('removed nested group is destroyed when ancestor group is reused', async () => {
            const defs1: ColGroupDef[] = [
                {
                    groupId: 'outer',
                    children: [
                        { groupId: 'inner1', children: [{ colId: 'a' }] },
                        { groupId: 'inner2', children: [{ colId: 'b' }] },
                    ],
                },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs1 });
            await new GridColumns(api, `removed nested group is destroyed when ancestor group is reused setup`)
                .checkColumns(`
                    CENTER
                    └─┬ GROUP
                      ├─┬ GROUP
                      │ └── a width:200
                      └─┬ GROUP
                        └── b width:200
                `);
            await new GridRows(api, `removed nested group is destroyed when ancestor group is reused setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const innerGroup2 = api.getProvidedColumnGroup('inner2')! as any;
            const colB = api.getColumn('b')! as any;
            expect(innerGroup2.isAlive()).toBe(true);
            expect(colB.isAlive()).toBe(true);

            const defs2: ColGroupDef[] = [
                {
                    groupId: 'outer',
                    children: [{ groupId: 'inner1', children: [{ colId: 'a' }] }],
                },
            ];
            api.setGridOption('columnDefs', defs2);
            await new GridColumns(
                api,
                `removed nested group is destroyed when ancestor group is reused after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └─┬ GROUP
                  └─┬ GROUP
                    └── a width:200
            `);
            await new GridRows(
                api,
                `removed nested group is destroyed when ancestor group is reused after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(innerGroup2.isAlive()).toBe(false);
            expect(colB.isAlive()).toBe(false);
        });
    });

    describe('setColumnDefs: stateful colDef attrs still apply on update (BC)', () => {
        test('a columnDefs update moving a column width bound past its width brings the width within it', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
            });
            api.setColumnWidths([{ key: 'b', newWidth: 300 }]);
            expect(api.getColumn('b')!.getActualWidth()).toBe(300);

            api.setGridOption('columnDefs', [
                { field: 'a', minWidth: 250 },
                { field: 'b', maxWidth: 220 },
            ]);

            expect([api.getColumn('a')!.getActualWidth(), api.getColumn('b')!.getActualWidth()]).toEqual([250, 220]);
        });

        test('a present pinned colDef re-applies, overwriting a runtime unpin', async () => {
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 1, b: 2 }],
                columnDefs: [{ colId: 'a', pinned: 'left' }, { colId: 'b' }],
            });
            await new GridColumns(api, 'pinned via colDef').checkColumns(`
                LEFT
                └── a width:200
                CENTER
                └── b width:200
            `);

            api.setColumnsPinned(['a'], null);
            await asyncSetTimeout(0);
            expect(api.getColumn('a')!.getPinned()).toBeNull();

            api.setGridOption('columnDefs', [{ colId: 'a', pinned: 'left' }, { colId: 'b' }]);
            await asyncSetTimeout(0);
            expect(api.getColumn('a')!.getPinned()).toBe('left');
            await new GridColumns(api, 'pinned re-applied on update').checkColumns(`
                LEFT
                └── a width:200
                CENTER
                └── b width:200
            `);
            await new GridRows(api, 'pinned re-applied on update - rows').check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);
        });

        test('an absent pinned colDef preserves a runtime pin', async () => {
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 1, b: 2 }],
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            });

            api.setColumnsPinned(['a'], 'left');
            await asyncSetTimeout(0);
            expect(api.getColumn('a')!.getPinned()).toBe('left');

            api.setGridOption('columnDefs', [{ colId: 'a', headerName: 'Alpha' }, { colId: 'b' }]);
            await asyncSetTimeout(0);
            expect(api.getColumn('a')!.getPinned()).toBe('left');
            await new GridColumns(api, 'runtime pin preserved on absent-pinned update').checkColumns(`
                LEFT
                └── a "Alpha" width:200
                CENTER
                └── b width:200
            `);
            await new GridRows(api, 'runtime pin preserved on absent-pinned update - rows').check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);
        });
        test('a columnDefs width reaches a pinned flex column, which keeps its flex', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a', flex: 1, pinned: 'left' }, { field: 'b' }],
            });
            api.setColumnWidths([{ key: 'a', newWidth: 120 }]);
            const widthAndFlex = () => [api.getColumn('a')!.getActualWidth(), api.getColumn('a')!.getFlex()];
            expect(widthAndFlex()).toEqual([120, null]);

            api.setGridOption('columnDefs', [{ field: 'a', flex: 1, pinned: 'left', width: 600 }, { field: 'b' }]);
            expect(widthAndFlex()).toEqual([600, 1]);

            api.setColumnWidths([{ key: 'a', newWidth: 150 }]);
            api.setGridOption('columnDefs', [{ field: 'a', flex: 1, pinned: 'left', headerName: 'A' }, { field: 'b' }]);
            expect(widthAndFlex()).toEqual([150, 1]);
        });
    });

    describe('column definitions changed while the grid builds its columns', () => {
        /** A text data type whose matcher, once armed, runs `onMatch` the first time the grid infers a column's type. */
        const matcherOnce = (onMatch: () => void) => {
            const state = { armed: false, calls: 0 };
            const dataTypeDefinitions = {
                mine: {
                    baseDataType: 'text' as const,
                    extendsDataType: 'text' as const,
                    dataTypeMatcher: (value: any) => {
                        if (state.armed && state.calls++ === 0) {
                            onMatch();
                        }
                        return value === 'never';
                    },
                },
            };
            return { state, dataTypeDefinitions };
        };
        const ids = (cols: Column[] | null) => (cols ?? []).map((col) => col.getColId()).join(',');

        test('column definitions set by a callback during a columnDefs update are the ones the grid ends with, loaded once after it', async () => {
            const fields = (defs: (ColDef | ColGroupDef)[] | undefined) =>
                (defs ?? []).map((def) => ('field' in def ? def.field : undefined)).join(',');
            let setDefs = () => {};
            const { state, dataTypeDefinitions } = matcherOnce(() => setDefs());
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', c: 'z', d: 'w' }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                dataTypeDefinitions,
            });
            await asyncSetTimeout(0);
            let loads = 0;
            api.addEventListener('newColumnsLoaded', () => ++loads);
            setDefs = () => api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'c' }]);
            state.armed = true;

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'd' }]);
            const after = { calls: state.calls > 0, columns: ids(api.getColumns()), defs: fields(api.getColumnDefs()) };
            await asyncSetTimeout(0);

            // two updates, one after the other: each loads its columns once
            expect({ ...after, loads }).toEqual({ calls: true, columns: 'a,c', defs: 'a,c', loads: 2 });
        });

        test('column definitions set by callbacks in a chain of builds, each during the last, are the ones the grid ends with', () => {
            const fields = (defs: (ColDef | ColGroupDef)[] | null | undefined) =>
                (defs ?? []).map((def) => ('field' in def ? def.field : undefined)).join(',');
            const asks: Record<string, string> = { w: 'c', z: 'e' };
            let api: GridApi | undefined = undefined;
            let armed = false;
            const fired: string[] = [];
            api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', c: 'z', d: 'w', e: 'v' }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                dataTypeDefinitions: {
                    mine: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        dataTypeMatcher: (value) => {
                            // column d's value asks for [a, c]; column c's, in that build, asks for [a, e]
                            const next = armed ? asks[value] : undefined;
                            if (next && !fired.includes(next)) {
                                fired.push(next);
                                api?.setGridOption('columnDefs', [{ field: 'a' }, { field: next }]);
                            }
                            return value === 'never';
                        },
                    },
                },
            });
            armed = true;

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'd' }]);

            expect({
                fired,
                columns: ids(api.getColumns()),
                defs: fields(api.getColumnDefs()),
                option: fields(api.getGridOption('columnDefs')),
            }).toEqual({ fired: ['c', 'e'], columns: 'a,e', defs: 'a,e', option: 'a,e' });
        });

        test('a columnDefs update and a defaultColDef set by one callback during an update both apply, to the group column too', () => {
            let setBoth = () => {};
            const { state, dataTypeDefinitions } = matcherOnce(() => setBoth());
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ g: 1, a: 'x', b: 'y', c: 'z', d: 'w' }],
                columnDefs: [{ field: 'g', rowGroup: true }, { field: 'a' }, { field: 'b' }],
                dataTypeDefinitions,
            });
            setBoth = () => {
                api.setGridOption('columnDefs', [{ field: 'g', rowGroup: true }, { field: 'a' }, { field: 'c' }]);
                api.setGridOption('defaultColDef', { width: 150 });
            };
            state.armed = true;

            api.setGridOption('columnDefs', [
                { field: 'g', rowGroup: true },
                { field: 'a' },
                { field: 'b' },
                { field: 'd' },
            ]);

            expect(api.getAllGridColumns().map((col) => `${col.getColId()}:${col.getActualWidth()}`)).toEqual([
                'ag-Grid-AutoColumn:150',
                'g:150',
                'a:150',
                'c:150',
            ]);
        });

        test('column definitions set by a callback during a build a column listener started are the ones the grid ends with', () => {
            let setDefs = () => {};
            const { state, dataTypeDefinitions } = matcherOnce(() => setDefs());
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', c: 'z', d: 'w' }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                dataTypeDefinitions,
            });
            setDefs = () => api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'c' }]);
            let started = false;
            api.getColumn('a')!.addEventListener('sortChanged', () => {
                if (!started) {
                    started = true;
                    state.armed = true;
                    api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'd' }]);
                }
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });

            expect(ids(api.getColumns())).toBe('a,c');
        });

        test('after a callback throws during a columnDefs update, the next update applies', () => {
            const { state, dataTypeDefinitions } = matcherOnce(() => {
                throw new Error('callback failed');
            });
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', c: 'z' }],
                columnDefs: [{ field: 'a' }],
                dataTypeDefinitions,
            });
            state.armed = true;
            expect(() => api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }])).toThrow('callback failed');

            api.setGridOption('columnDefs', [{ field: 'c' }]);

            expect(ids(api.getColumns())).toBe('c');
        });

        test('a defaultColDef set by a callback during a columnDefs update applies to every column', () => {
            let setDefault = () => {};
            const { state, dataTypeDefinitions } = matcherOnce(() => setDefault());
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', d: 'w' }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                dataTypeDefinitions,
            });
            setDefault = () => api.setGridOption('defaultColDef', { width: 150 });
            state.armed = true;

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'd' }]);

            expect((api.getColumns() ?? []).map((col) => `${col.getColId()}:${col.getActualWidth()}`)).toEqual([
                'a:150',
                'b:150',
                'd:150',
            ]);
        });

        test('column definitions set by a column listener after an update take effect at once', () => {
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 1, b: 2, c: 3 }],
                columnDefs: [{ field: 'a' }, { field: 'b' }],
            });
            let seenInListener = '';
            api.getColumn('a')!.addEventListener('sortChanged', () => {
                if (seenInListener === '') {
                    api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'c' }]);
                    seenInListener = ids(api.getColumns());
                }
            });

            api.setGridOption('columnDefs', [{ field: 'a', sort: 'asc' }, { field: 'b' }]);

            expect(seenInListener).toBe('a,c');
        });

        test('a callback setting column definitions in every build ends the update on columns it asked for, and the next update applies', () => {
            let armed = false;
            let changes = 0;
            let api: GridApi | undefined = undefined;
            api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y' }],
                columnDefs: [{ field: 'a' }],
                dataTypeDefinitions: {
                    mine: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        dataTypeMatcher: (value) => {
                            // only column a's value, so each build asks once
                            if (armed && value === 'x') {
                                api!.setGridOption('columnDefs', [{ field: 'a' }, { field: `c${++changes}` }]);
                            }
                            return value === 'never';
                        },
                    },
                },
            });
            armed = true;

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
            const ended = ids(api.getColumns());
            const kept = (api.getGridOption('columnDefs') ?? [])
                .map((colDef) => ('field' in colDef ? colDef.field : ''))
                .join();
            armed = false;
            api.setGridOption('columnDefs', [{ field: 'z' }]);

            // the asked build, then 10 the callbacks asked for (c1 to c10); c11, asked past the cap, stays set unbuilt
            expect({ ended, kept, next: ids(api.getColumns()) }).toEqual({ ended: 'a,c10', kept: 'a,c11', next: 'z' });
        });

        test('a callback setting column definitions and throwing in every build ends the update with its error', () => {
            let calls = 0;
            let api: GridApi | undefined = undefined;
            api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y' }],
                columnDefs: [{ field: 'a' }],
                dataTypeDefinitions: {
                    mine: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        dataTypeMatcher: (value) => {
                            // gives up after 10 calls, so a grid that keeps rebuilding ends the test
                            if (calls !== 0 && ++calls <= 10) {
                                api!.setGridOption('columnDefs', [{ field: 'a' }, { field: `c${calls}` }]);
                                throw new Error('callback failed');
                            }
                            return value === 'never';
                        },
                    },
                },
            });
            calls = 1;

            expect(() => api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }])).toThrow('callback failed');
            // the build asked for, then the one its callback asked for
            expect(calls - 1).toBe(2);
        });
    });
});
