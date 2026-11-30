/**
 * Split from column-mutations.test.ts — see sibling files for related coverage.
 * Tests instantiate the full grid via TestGridsManager and exercise public APIs.
 */
import { ALL_SEVERITIES, GridColumns, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { vi } from 'vitest';

import type { CalculatedUserColumnState, ColDef, Column, GridApi, GridOptions, GridStateKey } from 'ag-grid-community';
import {
    AgColumn,
    ClientSideRowModelModule,
    GridStateModule,
    RowAutoHeightModule,
    RowSelectionModule,
    SELECTION_COLUMN_ID,
    TextFilterModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import {
    CalculatedColumnsModule,
    PivotModule,
    RowGroupingModule,
    RowNumbersModule,
    TreeDataModule,
} from 'ag-grid-enterprise';

const asAgColumn = (column: Column | null): AgColumn => {
    if (!(column instanceof AgColumn)) {
        throw new Error('expected a grid column');
    }
    return column;
};

/** The `providedId -> usedId` of each warning 273 among the console calls, in the order raised. */
const warnings273 = (calls: unknown[][]): string[] =>
    calls.flatMap((call) => {
        const match = /Provided column id `([^`]+)` was already in use.*Using `([^`]+)` instead/.exec(call.join(' '));
        return match ? [`${match[1]} -> ${match[2]}`] : [];
    });

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

describe('Column Mutations', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            GridStateModule,
            PivotModule,
            RowAutoHeightModule,
            RowGroupingModule,
            RowNumbersModule,
            RowSelectionModule,
            TextFilterModule,
            TreeDataModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    describe('column order preservation across service-col recreation', () => {
        test('service columns added one by one after a user reorder go at the head in fixed order, user order kept', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });

            api.moveColumns(['c'], 0);

            await new GridColumns(api, 'after user reorder').checkColumns(`
                CENTER
                ├── c width:200
                ├── a width:200
                └── b width:200
            `);

            api.setGridOption('columnDefs', [{ colId: 'a', rowGroup: true }, { colId: 'b' }, { colId: 'c' }]);

            await new GridColumns(api, 'after row grouping enabled').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── c width:200
                ├── a width:200 rowGroup
                └── b width:200
            `);

            api.setGridOption('rowNumbers', true);

            await new GridColumns(api, 'after rowNumbers enabled').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── c width:200
                ├── a width:200 rowGroup
                └── b width:200
            `);

            api.setGridOption('rowSelection', { mode: 'multiRow', checkboxes: true });

            await new GridColumns(api, 'after selection enabled').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── c width:200
                ├── a width:200 rowGroup
                └── b width:200
            `);
        });

        test('toggle rowSelection off then on preserves user reorder', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                rowSelection: { mode: 'multiRow', checkboxes: true },
                maintainColumnOrder: true,
            });

            api.moveColumns(['c'], 1);

            await new GridColumns(api, 'after user reorder with selection').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── c width:200
                ├── a width:200
                └── b width:200
            `);

            api.setGridOption('rowSelection', undefined);

            await new GridColumns(api, 'after selection disabled').checkColumns(`
                CENTER
                ├── c width:200
                ├── a width:200
                └── b width:200
            `);

            api.setGridOption('rowSelection', { mode: 'multiRow', checkboxes: true });

            await new GridColumns(api, 'after selection re-enabled').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── c width:200
                ├── a width:200
                └── b width:200
            `);
        });

        test('user-reordered selection col stays at moved position when its config changes', async () => {
            // With maintainColumnOrder=true and the user having overridden the default
            // lockPosition so the selection col is movable, a regenerated selection col should
            // stay at the user's position rather than snapping to the head — per the docs:
            // "prioritise the order of the columns as they appear in the grid".
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                rowSelection: { mode: 'multiRow', checkboxes: true },
                selectionColumnDef: { lockPosition: false, suppressMovable: false },
                maintainColumnOrder: true,
            });

            // Move selection col to position 2 (after 'a', 'b').
            api.moveColumns(['ag-Grid-SelectionColumn'], 2);

            await new GridColumns(api, 'user moved selection col').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable
                └── c width:200
            `);

            // Change selection config — triggers selection col regeneration.
            api.setGridOption('rowSelection', { mode: 'multiRow', checkboxes: true, headerCheckbox: true });

            // Selection col should remain at the user-chosen position.
            await new GridColumns(api, 'after selection regenerated').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable
                └── c width:200
            `);
        });
    });

    describe('service col instance preservation across configuration changes', () => {
        test('autoGroupColumnDef change keeps auto-col instance, updates the colDef', async () => {
            const api = gridsManager.createGrid('autoGroup', {
                columnDefs: [{ field: 'country', rowGroup: true }, { field: 'value' }],
                rowData: [
                    { country: 'USA', value: 1 },
                    { country: 'UK', value: 2 },
                ],
                autoGroupColumnDef: { headerName: 'Group A', width: 180 },
            });
            await asyncSetTimeout(0);

            const autoColBefore = api.getColumn('ag-Grid-AutoColumn');
            expect(autoColBefore).not.toBeNull();
            expect(autoColBefore!.getColDef().headerName).toBe('Group A');
            expect(autoColBefore!.getActualWidth()).toBe(180);

            api.setGridOption('autoGroupColumnDef', { headerName: 'Group B', width: 220 });
            await asyncSetTimeout(0);

            const autoColAfter = api.getColumn('ag-Grid-AutoColumn');
            expect(autoColAfter).toBe(autoColBefore);
            expect(autoColAfter!.getColDef().headerName).toBe('Group B');
            expect(autoColAfter!.getActualWidth()).toBe(220);

            await new GridColumns(api, 'autoGroupColumnDef changed; auto col instance preserved').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group B" width:220
                ├── country "Country" width:200 rowGroup
                └── value "Value" width:200
            `);
            await new GridRows(api, 'rows after autoGroupColumnDef change').check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA"
                │ └── LEAF hidden id:0 country:"USA" value:1
                └─┬ LEAF_GROUP collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK"
                · └── LEAF hidden id:1 country:"UK" value:2
            `);
        });

        test('a columnDefs update keeps the width the user gave the group column over its autoGroupColumnDef width', () => {
            const defs = () => [{ field: 'country', rowGroup: true }, { field: 'value' }];
            const api = gridsManager.createGrid('autoGroup', {
                columnDefs: defs(),
                rowData: [{ country: 'USA', value: 1 }],
                autoGroupColumnDef: { width: 180 },
            });
            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', width: 333 }] });

            api.setGridOption('columnDefs', defs());

            expect(api.getColumn('ag-Grid-AutoColumn')!.getActualWidth()).toBe(333);
        });

        test.each<[GridOptions['groupDisplayType'], string[]]>([
            ['singleColumn', ['ag-Grid-AutoColumn']],
            ['multipleColumns', ['ag-Grid-AutoColumn-country', 'ag-Grid-AutoColumn-year']],
        ])(
            'a new autoGroupColumnDef applies the width, sort and pinned it sets to the %s auto columns and keeps the rest of their state',
            (groupDisplayType, autoColIds) => {
                const api = gridsManager.createGrid('autoGroup', {
                    columnDefs: [
                        { field: 'country', rowGroup: true },
                        { field: 'year', rowGroup: true },
                        { field: 'value' },
                    ],
                    rowData: [{ country: 'USA', year: 2000, value: 1 }],
                    groupDisplayType,
                    autoGroupColumnDef: { width: 180 },
                });
                const read = () =>
                    Object.fromEntries(
                        autoColIds.map((colId) => {
                            const column = api.getColumn(colId)!;
                            return [
                                colId,
                                {
                                    width: column.getActualWidth(),
                                    sort: column.getSort() ?? null,
                                    pinned: column.getPinned() ?? null,
                                },
                            ];
                        })
                    );
                const all = (state: { width: number; sort: string | null; pinned: string | null }) =>
                    Object.fromEntries(autoColIds.map((colId) => [colId, state]));

                expect(read()).toEqual(all({ width: 180, sort: null, pinned: null }));

                // the user sorts the auto columns, then the definition sets a width and pinned: the sort stays
                api.applyColumnState({ state: autoColIds.map((colId) => ({ colId, sort: 'desc' as const })) });
                api.setGridOption('autoGroupColumnDef', { width: 220, pinned: 'left' });
                expect(read()).toEqual(all({ width: 220, sort: 'desc', pinned: 'left' }));

                // the next definition sets the sort only: the width and pinned stay
                api.setGridOption('autoGroupColumnDef', { sort: 'asc' });
                expect(read()).toEqual(all({ width: 220, sort: 'asc', pinned: 'left' }));
            }
        );

        describe('the auto group column of a tree data grid with no columnDefs', () => {
            const treeGrid = (autoGroupColumnDef: ColDef) =>
                gridsManager.createGrid('treeAuto', {
                    columnDefs: [],
                    treeData: true,
                    getDataPath: (data) => data.path,
                    rowData: [{ path: ['a'] }],
                    autoGroupColumnDef,
                });

            test('a new autoGroupColumnDef headerName reaches the column and its header cell', async () => {
                const api = treeGrid({ headerName: 'A' });

                api.setGridOption('autoGroupColumnDef', { headerName: 'B' });

                expect(api.getColumn('ag-Grid-AutoColumn')!.getColDef().headerName).toBe('B');
                await vi.waitFor(() =>
                    expect(
                        getGridElement(api)!.querySelector('.ag-header-cell[col-id="ag-Grid-AutoColumn"]')?.textContent
                    ).toContain('B')
                );
            });
        });

        test('column state for a column that does not exist returns false and raises no column events, nor does a reset', async () => {
            const api = gridsManager.createGrid('noCols', { columnDefs: [] });
            await asyncSetTimeout(0);
            const raised: string[] = [];
            for (const type of [
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'columnResized',
                'gridColumnsChanged',
            ] as const) {
                api.addEventListener(type, () => raised.push(type));
            }

            const applied = api.applyColumnState({ state: [{ colId: 'x', width: 1 }] });
            api.resetColumnState();
            await asyncSetTimeout(0);

            expect({ applied, raised }).toEqual({ applied: false, raised: [] });
        });

        test('pivot mode toggles keep the selection and row numbers column instances', async () => {
            const api = gridsManager.createGrid('pivotToggle', {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'sport', enablePivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'USA', sport: 'Swimming', gold: 5 },
                    { country: 'UK', sport: 'Running', gold: 3 },
                ],
                rowSelection: { mode: 'multiRow', checkboxes: true },
                rowNumbers: true,
            });
            await asyncSetTimeout(0);

            const selBefore = api.getColumn('ag-Grid-SelectionColumn');
            const rnBefore = api.getColumn('ag-Grid-RowNumbersColumn');
            expect(selBefore).not.toBeNull();
            expect(rnBefore).not.toBeNull();

            await new GridColumns(api, 'cols with selection and rowNumbers before pivot').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country "Country" width:200 rowGroup
                ├── sport "Sport" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);

            api.setGridOption('pivotMode', true);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with selection and rowNumbers in pivot mode').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selBefore);
            expect(api.getColumn('ag-Grid-RowNumbersColumn')).toBe(rnBefore);

            api.setGridOption('pivotMode', false);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with selection and rowNumbers after pivot off').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country "Country" width:200 rowGroup
                ├── sport "Sport" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selBefore);
            expect(api.getColumn('ag-Grid-RowNumbersColumn')).toBe(rnBefore);
            expect(asAgColumn(selBefore).isAlive()).toBe(true);
            expect(asAgColumn(rnBefore).isAlive()).toBe(true);
        });

        test('pivot mode toggle preserves selection col instance', async () => {
            const api = gridsManager.createGrid('pivotToggle', {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'sport', enablePivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'USA', sport: 'Swimming', gold: 5 },
                    { country: 'UK', sport: 'Running', gold: 3 },
                ],
                rowSelection: { mode: 'multiRow', checkboxes: true },
            });
            await asyncSetTimeout(0);

            const selBefore = api.getColumn('ag-Grid-SelectionColumn');
            expect(selBefore).not.toBeNull();

            await new GridColumns(api, 'cols with selection before pivot').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country "Country" width:200 rowGroup
                ├── sport "Sport" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);

            api.setGridOption('pivotMode', true);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with selection in pivot mode').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selBefore);

            api.setGridOption('pivotMode', false);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with selection after pivot off').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country "Country" width:200 rowGroup
                ├── sport "Sport" width:200
                └── gold "Gold" width:200 aggFunc:sum
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selBefore);
            expect(asAgColumn(selBefore).isAlive()).toBe(true);
        });
    });

    describe('service col wrapper cache identity', () => {
        test('selection col instance preserved across multiple rowGroup toggles, destroyed when rowSelection is turned off', async () => {
            const api = gridsManager.createGrid('selWrapperIdentity', {
                columnDefs: [{ colId: 'country' }, { colId: 'sport' }, { colId: 'value' }],
                rowData: [{ country: 'USA', sport: 'Swim', value: 1 }],
                rowSelection: { mode: 'multiRow', checkboxes: true },
            });
            await asyncSetTimeout(0);

            const selCol = api.getColumn('ag-Grid-SelectionColumn');
            expect(selCol).not.toBeNull();
            await new GridColumns(api, 'cols before rowGroup add').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── country width:200
                ├── sport width:200
                └── value width:200
            `);

            api.setRowGroupColumns(['country']);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after country added to rowGroup').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── sport width:200
                └── value width:200
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selCol);

            api.setRowGroupColumns(['country', 'sport']);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after sport added to rowGroup').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                └── value width:200
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selCol);

            api.setRowGroupColumns([]);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after rowGroups cleared').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── country width:200
                ├── sport width:200
                └── value width:200
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selCol);
            expect(asAgColumn(selCol).isAlive()).toBe(true);

            api.setGridOption('rowSelection', undefined);
            await asyncSetTimeout(0);

            expect(api.getColumn('ag-Grid-SelectionColumn')).toBeNull();
            expect(asAgColumn(selCol).isAlive()).toBe(false);
            await new GridColumns(api, 'after disabling rowSelection').checkColumns(`
                CENTER
                ├── country width:200
                ├── sport width:200
                └── value width:200
            `);
        });

        test('selection col instance preserved across multiple rowGroup toggles', async () => {
            const api = gridsManager.createGrid('selWrapperIdentity', {
                columnDefs: [{ colId: 'country' }, { colId: 'sport' }, { colId: 'value' }],
                rowData: [{ country: 'USA', sport: 'Swim', value: 1 }],
                rowSelection: { mode: 'multiRow', checkboxes: true },
            });
            await asyncSetTimeout(0);

            const selCol = api.getColumn('ag-Grid-SelectionColumn');
            expect(selCol).not.toBeNull();
            await new GridColumns(api, 'cols before rowGroup add').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── country width:200
                ├── sport width:200
                └── value width:200
            `);

            api.setRowGroupColumns(['country']);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after country added to rowGroup').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── sport width:200
                └── value width:200
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selCol);

            api.setRowGroupColumns(['country', 'sport']);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after sport added to rowGroup').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── ag-Grid-AutoColumn "Group" width:200
                └── value width:200
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selCol);

            api.setRowGroupColumns([]);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols after rowGroups cleared').checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── country width:200
                ├── sport width:200
                └── value width:200
            `);
            expect(api.getColumn('ag-Grid-SelectionColumn')).toBe(selCol);
            expect(asAgColumn(selCol).isAlive()).toBe(true);
        });

        test('rowNumbers col instance preserved across pivot toggles', async () => {
            const api = gridsManager.createGrid('rnWrapperIdentity', {
                columnDefs: [
                    { colId: 'country', rowGroup: true },
                    { colId: 'sport', enablePivot: true },
                    { colId: 'value', aggFunc: 'sum' },
                ],
                rowData: [{ country: 'USA', sport: 'Swim', value: 1 }],
                rowNumbers: true,
            });
            await asyncSetTimeout(0);

            const rnCol = api.getColumn('ag-Grid-RowNumbersColumn');
            expect(rnCol).not.toBeNull();
            await new GridColumns(api, 'cols with rowNumbers before pivot').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country width:200 rowGroup
                ├── sport width:200
                └── value width:200 aggFunc:sum
            `);

            api.setGridOption('pivotMode', true);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with rowNumbers in pivot').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── value width:200 aggFunc:sum
            `);
            expect(api.getColumn('ag-Grid-RowNumbersColumn')).toBe(rnCol);

            api.setGridOption('pivotMode', false);
            await asyncSetTimeout(0);
            await new GridColumns(api, 'cols with rowNumbers after pivot off').checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country width:200 rowGroup
                ├── sport width:200
                └── value width:200 aggFunc:sum
            `);
            expect(api.getColumn('ag-Grid-RowNumbersColumn')).toBe(rnCol);
            expect(asAgColumn(rnCol).isAlive()).toBe(true);
        });
    });

    describe('insertVirtualColumnsForCol splice position', () => {
        const year = 'ag-Grid-HierarchyColumn-date-year';

        test('hierarchy virtuals precede source col, in declared order', async () => {
            const api = gridsManager.createGrid('splicePos', {
                columnDefs: [
                    { colId: 'a' },
                    { colId: 'b', rowGroup: true },
                    { colId: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] },
                    { colId: 'c' },
                ],
                rowData: [{ a: 1, b: 'x', date: new Date(2020, 5, 15), c: 2 }],
                groupDisplayType: 'multipleColumns',
            });
            await asyncSetTimeout(0);

            await new GridColumns(api, 'cols with hierarchy virtuals spliced before source').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn-b width:200
                ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year width:200
                ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month width:200
                ├── ag-Grid-AutoColumn-date width:200
                ├── a width:200
                ├── b width:200 rowGroup
                ├── date width:200 rowGroup
                └── c width:200
            `);

            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
                'b',
                'ag-Grid-HierarchyColumn-date-year',
                'ag-Grid-HierarchyColumn-date-month',
                'date',
            ]);
        });

        test('columns grouped by rowGroupIndex keep each source’s hierarchy columns before it, in declared order', () => {
            const api = gridsManager.createGrid('splicePos', {
                columnDefs: [
                    { field: 'country', rowGroup: true, rowGroupIndex: 3 },
                    {
                        colId: 'date2',
                        field: 'date',
                        rowGroup: true,
                        rowGroupIndex: 2,
                        groupHierarchy: ['day', 'year'],
                    },
                    { field: 'date', rowGroup: true, rowGroupIndex: 1, groupHierarchy: ['month', 'year'] },
                    { field: 'sport', rowGroup: true, rowGroupIndex: 0 },
                ],
                rowData: [{ country: 'Italy', sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                'sport',
                'ag-Grid-HierarchyColumn-date-month',
                'ag-Grid-HierarchyColumn-date-year',
                'date',
                'ag-Grid-HierarchyColumn-date2-day',
                'ag-Grid-HierarchyColumn-date2-year',
                'date2',
                'country',
            ]);
        });

        test('hierarchy columns keep their instances and grouping order when one’s colDef colId was edited in place', () => {
            const defs = () => [
                { field: 'date', rowGroup: true, enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                { field: 'sport' },
            ];
            const api = gridsManager.createGrid('editedPart', {
                columnDefs: defs(),
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });
            const before = api.getRowGroupColumns().slice();
            before[0].getColDef().colId = 'ag-Grid-HierarchyColumn-date-month';

            api.setGridOption('columnDefs', defs());
            const after = api.getRowGroupColumns();
            expect({
                ids: after.map((col) => col.getColId()),
                kept: after.map((col, i) => col === before[i]),
            }).toEqual({
                ids: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
                kept: [true, true, true],
            });
        });

        test('a columnDefs update dropping a hierarchy part groups by the parts left', () => {
            const defs = (groupHierarchy: string[]) => [
                { field: 'date', rowGroup: true, enableRowGroup: true, groupHierarchy },
                { field: 'sport' },
            ];
            const api = gridsManager.createGrid('dropPart', {
                columnDefs: defs(['year', 'month']),
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });

            api.setGridOption('columnDefs', defs(['year']));

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                'ag-Grid-HierarchyColumn-date-year',
                'date',
            ]);
        });

        test('a column state re-asserting a grouping already in place moves nothing, also when it groups another column', () => {
            const year = 'ag-Grid-HierarchyColumn-date-year';
            const api = gridsManager.createGrid('spliceAlone', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year'] },
                    { field: 'sport', enableRowGroup: true },
                    { field: 'country', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', country: 'Italy', date: new Date(2020, 5, 15) }],
            });
            const ids = () => api.getRowGroupColumns().map((col) => col.getColId());
            const apart = ['date', 'sport', year];
            const apply = (state: { colId: string; rowGroup: true }[]) => {
                api.setRowGroupColumns(apart);
                expect(ids()).toEqual(apart);
                api.applyColumnState({ state });
                return ids();
            };

            expect({
                hierarchyColumnAlone: apply([{ colId: year, rowGroup: true }]),
                hierarchyColumnAndAnother: apply([
                    { colId: year, rowGroup: true },
                    { colId: 'country', rowGroup: true },
                ]),
                sourceAndAnother: apply([
                    { colId: 'date', rowGroup: true },
                    { colId: 'country', rowGroup: true },
                ]),
            }).toEqual({
                hierarchyColumnAlone: ['date', 'sport', year],
                hierarchyColumnAndAnother: ['date', 'sport', year, 'country'],
                sourceAndAnother: ['date', 'sport', year, 'country'],
            });
        });

        test('a column state re-asserting a pivot already in place moves nothing, also when it pivots another column', () => {
            const year = 'ag-Grid-HierarchyColumn-date-year';
            const api = gridsManager.createGrid('splicePivot', {
                columnDefs: [
                    { field: 'date', enablePivot: true, groupHierarchy: ['year'] },
                    { field: 'sport', enablePivot: true },
                    { field: 'country', enablePivot: true },
                ],
                pivotMode: true,
                rowData: [{ sport: 'Rowing', country: 'Italy', date: new Date(2020, 5, 15) }],
            });
            api.setPivotColumns(['date', 'sport', year]);
            expect(api.getPivotColumns().map((col) => col.getColId())).toEqual(['date', 'sport', year]);

            api.applyColumnState({
                state: [
                    { colId: year, pivot: true },
                    { colId: 'country', pivot: true },
                ],
            });

            expect(api.getPivotColumns().map((col) => col.getColId())).toEqual(['date', 'sport', year, 'country']);
        });

        test('a column state naming neither a hierarchy column grouped apart from its source nor the source leaves it there', () => {
            const api = gridsManager.createGrid('splicePos', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year'] },
                    { field: 'sport', enableRowGroup: true },
                    { field: 'country', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', country: 'Italy', date: new Date(2020, 5, 15) }],
            });
            api.setRowGroupColumns(['date', 'sport', 'ag-Grid-HierarchyColumn-date-year']);
            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                'date',
                'sport',
                'ag-Grid-HierarchyColumn-date-year',
            ]);

            api.applyColumnState({ state: [{ colId: 'country', rowGroupIndex: 0 }] });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                'country',
                'date',
                'sport',
                'ag-Grid-HierarchyColumn-date-year',
            ]);
        });

        test.each([{ rowGroup: true }, { rowGroupIndex: 0 }, { initialRowGroup: true }, { initialRowGroupIndex: 0 }])(
            'resetColumnState groups by every hierarchy level of a source its colDef groups by with %o',
            (grouping) => {
                const api = gridsManager.createGrid('reset', {
                    columnDefs: [
                        { field: 'date', ...grouping, enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                        { field: 'sport', enableRowGroup: true },
                    ],
                    rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
                });
                api.setRowGroupColumns(['sport']);

                api.resetColumnState();

                expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                    'ag-Grid-HierarchyColumn-date-year',
                    'ag-Grid-HierarchyColumn-date-month',
                    'date',
                ]);
            }
        );

        test.each(['rowGroup', 'pivot'] as const)(
            'resetColumnState leaves out every hierarchy level of a %s source its colDef does not set it on, as a new grid does',
            (prop) => {
                const api = gridsManager.createGrid('resetOff', {
                    columnDefs: [
                        { field: 'date', enableRowGroup: true, enablePivot: true, groupHierarchy: ['year', 'month'] },
                        { field: 'sport', enableRowGroup: true, enableValue: true, aggFunc: 'count' },
                    ],
                    rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
                    pivotMode: prop === 'pivot',
                });
                if (prop === 'pivot') {
                    api.setPivotColumns(['date']);
                } else {
                    api.setRowGroupColumns(['date']);
                }

                api.resetColumnState();

                const active = prop === 'pivot' ? api.getPivotColumns() : api.getRowGroupColumns();
                expect(active.map((col) => col.getColId())).toEqual([]);
            }
        );

        test('resetColumnState after the user reorders and removes row groups groups as a new grid does', () => {
            const columnDefs = (): ColDef[] => [
                { field: 'a', rowGroup: true },
                { field: 'b', rowGroup: true },
                { field: 'date', enableRowGroup: true, initialRowGroup: true, groupHierarchy: ['year'] },
            ];
            const rowData = [{ a: 1, b: 2, date: new Date(2020, 5, 15) }];
            const ids = (grid: GridApi) => grid.getRowGroupColumns().map((col) => col.getColId());
            const fresh = gridsManager.createGrid('fresh', { columnDefs: columnDefs(), rowData });
            const api = gridsManager.createGrid('reset', { columnDefs: columnDefs(), rowData });
            api.setGridOption('defaultColDef', { minWidth: 20 }); // a rebuild keeping every column
            api.setRowGroupColumns(['b', 'a']);

            api.resetColumnState();

            const asNew = ['a', 'b', 'ag-Grid-HierarchyColumn-date-year', 'date'];
            expect({ fresh: ids(fresh), reset: ids(api) }).toEqual({ fresh: asNew, reset: asNew });
        });

        test.each(['rowGroup', 'pivot'] as const)(
            'resetColumnState keeps every hierarchy level of a source its colDef sets %s on when the source is already active',
            (prop) => {
                const api = gridsManager.createGrid('reset', {
                    columnDefs: [
                        {
                            field: 'date',
                            [prop]: true,
                            enableRowGroup: true,
                            enablePivot: true,
                            groupHierarchy: ['year', 'month'],
                        },
                        { field: 'sport', enableRowGroup: true, enableValue: true, aggFunc: 'count' },
                    ],
                    rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
                    pivotMode: prop === 'pivot',
                });

                api.resetColumnState();

                const active = prop === 'pivot' ? api.getPivotColumns() : api.getRowGroupColumns();
                expect(active.map((col) => col.getColId())).toEqual([
                    'ag-Grid-HierarchyColumn-date-year',
                    'ag-Grid-HierarchyColumn-date-month',
                    'date',
                ]);
            }
        );

        test('column state turning a hierarchy source off leaves out the levels it leaves unset', () => {
            const api = gridsManager.createGrid('sourceOff', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport', rowGroup: true, enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });

            api.applyColumnState({ state: [{ colId: 'date', rowGroup: false }] });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['sport']);
        });

        test('column state grouping again by a hierarchy source keeps its levels where they are when all are grouped', () => {
            const api = gridsManager.createGrid('reassertApart', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });
            const grouping = [
                'date',
                'sport',
                'ag-Grid-HierarchyColumn-date-year',
                'ag-Grid-HierarchyColumn-date-month',
            ];
            api.setRowGroupColumns(grouping);

            api.applyColumnState({ state: [{ colId: 'date', rowGroup: true }] });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(grouping);
        });

        test('column state that does not name a hierarchy source leaves its removed levels out after an earlier state grouped by it', () => {
            const api = gridsManager.createGrid('laterPass', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });
            api.applyColumnState({ state: [{ colId: 'date', rowGroup: true }] });
            api.removeRowGroupColumns(['ag-Grid-HierarchyColumn-date-year']);

            api.applyColumnState({ state: [{ colId: 'sport', rowGroup: true }] });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                'ag-Grid-HierarchyColumn-date-month',
                'date',
                'sport',
            ]);
        });

        test('a hierarchy source grouped without its levels groups by every level when setRowGroupColumns or a columnDefs update sets it', () => {
            const levels = ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month'];
            const defs = (rowGroup: boolean | undefined): ColDef[] => [
                { field: 'date', rowGroup, enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                { field: 'sport', enableRowGroup: true },
            ];
            const api = gridsManager.createGrid('listAgain', {
                columnDefs: defs(undefined),
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });
            api.setGridOption('columnDefs', defs(undefined));
            api.setRowGroupColumns(['date']);
            api.removeRowGroupColumns(levels);

            api.setRowGroupColumns(['date']);
            const listed = api.getRowGroupColumns().map((col) => col.getColId());
            api.removeRowGroupColumns(levels);
            api.setGridOption('columnDefs', defs(true));

            expect({ listed, declared: api.getRowGroupColumns().map((col) => col.getColId()) }).toEqual({
                listed: [...levels, 'date'],
                declared: [...levels, 'date'],
            });
        });

        test('a columnDefs update ungrouping a grouped hierarchy source ungroups its levels too: rowGroup false, nothing enabled', () => {
            const hierarchy: ColDef = { field: 'date', groupHierarchy: ['year', 'month'] };
            const api = gridsManager.createGrid('ungroup', {
                columnDefs: [{ ...hierarchy, rowGroup: true }],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });
            const before = api.getRowGroupColumns().map((col) => col.getColId());

            api.setGridOption('columnDefs', [{ ...hierarchy, rowGroup: false }]);

            expect({ before, after: api.getRowGroupColumns().map((col) => col.getColId()) }).toEqual({
                before: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
                after: [],
            });
        });

        test('column state grouping by a hierarchy source with a null defaultState for the rest groups by the source alone', () => {
            const api = gridsManager.createGrid('defaultNull', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });

            api.applyColumnState({ state: [{ colId: 'date', rowGroup: true }], defaultState: { rowGroup: null } });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['date']);
        });

        test('a grid state grouping without a column order that names a hierarchy source without its levels groups by the source alone', () => {
            const api = gridsManager.createGrid('stateNoOrder', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });

            api.setState({ rowGroup: { groupColIds: ['sport', 'date'] } });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['sport', 'date']);
        });

        test('a hierarchy column grouped without its source column takes its own rowGroupIndex', () => {
            const api = gridsManager.createGrid('splicePos', {
                columnDefs: [
                    { field: 'date', enableRowGroup: true, groupHierarchy: ['year'] },
                    { field: 'sport', enableRowGroup: true },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });

            api.applyColumnState({
                state: [
                    { colId: 'sport', rowGroupIndex: 1 },
                    { colId: 'ag-Grid-HierarchyColumn-date-year', rowGroupIndex: 0 },
                ],
            });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual([
                'ag-Grid-HierarchyColumn-date-year',
                'sport',
            ]);
        });

        test.each([
            ['rowGroup before another level', ['q', 'year'], { rowGroup: true }, ['q', year, 'date']],
            ['rowGroup, a source index', ['year', 'q'], { rowGroupIndex: 0 }, [year, 'q', 'date']],
            ['rowGroup, an index after the source', ['year', 'q'], { rowGroupIndex: 0 }, [year, 'q', 'date'], 5],
        ] as [string, string[], ColDef, string[], number?][])(
            'resetColumnState sets the role of a hierarchy part declaring %s as a new grid does',
            (name, parts, sourceRole, active, qIndex) => {
                const pivot = name.startsWith('pivot');
                const q: ColDef = {
                    colId: 'q',
                    valueGetter: () => 'Q',
                    [pivot ? 'pivot' : 'rowGroup']: true,
                    rowGroupIndex: qIndex,
                };
                const columnDefs = (): ColDef[] => [
                    {
                        field: 'date',
                        ...sourceRole,
                        groupHierarchy: parts.map((part) => (part === 'q' ? q : part)),
                    },
                    { field: 'x', enableRowGroup: true, enablePivot: true },
                ];
                const rowData = [{ date: new Date(2020, 5, 15), x: 1 }];
                const ids = (grid: GridApi) =>
                    (pivot ? grid.getPivotColumns() : grid.getRowGroupColumns()).map((col) => col.getColId());
                const fresh = gridsManager.createGrid('fresh', { columnDefs: columnDefs(), rowData, pivotMode: pivot });
                const api = gridsManager.createGrid('reset', { columnDefs: columnDefs(), rowData, pivotMode: pivot });
                if (pivot) {
                    api.setPivotColumns(['x']);
                } else {
                    api.setRowGroupColumns(['x']);
                }

                api.resetColumnState();

                expect({ fresh: ids(fresh), reset: ids(api) }).toEqual({ fresh: active, reset: active });
            }
        );

        test.each(['source first'])(
            'column state setting a hierarchy source’s levels inactive groups by the source alone, %s',
            (order) => {
                const api = gridsManager.createGrid('levelsOff', {
                    columnDefs: [
                        { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                        { field: 'sport', enableRowGroup: true },
                    ],
                    rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
                });
                const levels = [
                    { colId: 'ag-Grid-HierarchyColumn-date-year', rowGroup: false },
                    { colId: 'ag-Grid-HierarchyColumn-date-month', rowGroup: false },
                ];
                const source = { colId: 'date', rowGroup: true };

                api.applyColumnState({ state: order === 'levels first' ? [...levels, source] : [source, ...levels] });

                expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['date']);
            }
        );

        // TODO: disabled due to AG-19382 - re-enable once fixed
        test.skip('a columnTypes update ungrouping a grouped hierarchy source ungroups its levels too', () => {
            const api = gridsManager.createGrid('typeUngroup', {
                columnTypes: { grouped: { rowGroup: true } },
                columnDefs: [
                    { field: 'date', type: 'grouped', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                ],
                rowData: [{ sport: 'Rowing', date: new Date(2020, 5, 15) }],
            });
            const before = api.getRowGroupColumns().map((col) => col.getColId());

            api.setGridOption('columnTypes', { grouped: { rowGroup: false } });

            expect({ before, after: api.getRowGroupColumns().map((col) => col.getColId()) }).toEqual({
                before: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
                after: [],
            });
        });
    });

    describe('row group, pivot and value columns when columns are rebuilt without setting column definitions', () => {
        const year = 'ag-Grid-HierarchyColumn-date-year';
        const rowData = [{ sport: 'Rowing', country: 'UK', m: 2, n: 1, date: new Date(2020, 5, 15) }];

        const rebuild = (api: GridApi) => {
            const others = Object.keys(api.getState()).filter((key): key is GridStateKey => key !== 'userColumns');
            api.setState(
                { userColumns: [{ colId: 'n', properties: [{ property: 'headerName', value: 'N' }] }] },
                others
            );
        };
        const ids = (cols: Column[]) => cols.map((col) => col.getColId());
        const headerTexts = (api: GridApi) =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell-text'), (el) => el.textContent);

        test('a rebuild keeps a level the user grouped alone under a source that is not grouped', async () => {
            const api = gridsManager.createGrid('levelGrouped', {
                columnDefs: [
                    { field: 'date', rowGroup: false, enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport' },
                    { field: 'n' },
                ],
                rowData,
            });
            api.setRowGroupColumns([year]);
            const before = ids(api.getRowGroupColumns());
            const colDefBefore = api.getColumn('n')!.getColDef();

            rebuild(api);
            // setState applies part of the state in a timeout; the renamed header shows the rebuild rendered
            await asyncSetTimeout(0);

            expect({
                before,
                after: ids(api.getRowGroupColumns()),
                rebuilt: api.getColumn('n')!.getColDef() !== colDefBefore,
                headers: headerTexts(api),
            }).toEqual({
                before: [year],
                after: [year],
                rebuilt: true,
                headers: ['Group', 'Date', 'Sport', 'N'],
            });
        });

        test('a rebuild keeps a level the user pivoted alone under a source that is not pivoted', async () => {
            const api = gridsManager.createGrid('levelPivoted', {
                columnDefs: [
                    { field: 'date', pivot: false, enablePivot: true, groupHierarchy: ['year', 'month'] },
                    { field: 'sport', rowGroup: true },
                    { field: 'n', aggFunc: 'sum' },
                ],
                pivotMode: true,
                rowData,
            });
            api.setPivotColumns([year]);
            const before = ids(api.getPivotColumns());
            const colDefBefore = api.getColumn('n')!.getColDef();

            rebuild(api);
            // setState applies part of the state in a timeout; the renamed header shows the rebuild rendered
            await asyncSetTimeout(0);

            expect({
                before,
                after: ids(api.getPivotColumns()),
                rebuilt: api.getColumn('n')!.getColDef() !== colDefBefore,
                headers: headerTexts(api),
            }).toEqual({
                before: [year],
                after: [year],
                rebuilt: true,
                headers: ['Group', 'sum(N)'],
            });
        });
    });

    describe('hierarchy columns and maintainColumnOrder', () => {
        test('a moved hierarchy column keeps its place when its source column gains a hierarchy part', () => {
            const defs = (groupHierarchy: string[]) => [
                { colId: 'a' },
                { colId: 'date', rowGroup: true, groupHierarchy },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(['year', 'month']),
                rowData: [{ a: 1, date: new Date(2020, 5, 15) }],
                maintainColumnOrder: true,
            });
            const order = () =>
                api
                    .getColumnState()
                    .map((s) => s.colId.replace('ag-Grid-HierarchyColumn-date-', ''))
                    .filter((id) => !id.startsWith('ag-Grid-AutoColumn'));
            api.moveColumns(['ag-Grid-HierarchyColumn-date-year'], api.getColumnState().length - 1);
            const moved = order();
            expect(moved.at(-1)).toBe('year');

            api.setGridOption('columnDefs', defs(['year', 'month', 'day']));

            expect(order()).toEqual([...moved, 'day']);
        });
    });

    describe('group columns when the grouping changes', () => {
        test('a group column keeps its width and sort when another grouping is added', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'country', rowGroup: true }, { field: 'sport' }],
                rowData: [{ country: 'Italy', sport: 'Rowing' }],
                groupDisplayType: 'multipleColumns',
            });
            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn-country', width: 333, sort: 'desc' }] });

            api.addRowGroupColumns(['sport']);

            const col = api.getAllGridColumns().find((c) => c.getColId() === 'ag-Grid-AutoColumn-country')!;
            expect(`${col.getActualWidth()}:${col.getSort()}`).toBe('333:desc');
        });
    });

    describe('column definitions set while the grid builds its columns', () => {
        test('a rebuild for a user columns state keeps the width the user gave the group column', () => {
            const api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y' }],
                columnDefs: [{ field: 'a', rowGroup: true }, { field: 'b' }],
                autoGroupColumnDef: { width: 150 },
            });
            const autoCol = 'ag-Grid-AutoColumn';
            api.setColumnWidths([{ key: autoCol, newWidth: 300 }]);

            const others = (Object.keys(api.getState()) as GridStateKey[]).filter((key) => key !== 'userColumns');
            api.setState(
                { userColumns: [{ colId: 'b', properties: [{ property: 'headerName', value: 'B' }] }] },
                others
            );

            expect(api.getColumn(autoCol)!.getActualWidth()).toBe(300);
        });

        test('column definitions a callback sets beside a user columns state during a build apply their width, in either order', () => {
            let onMatch: (() => void) | null = null;
            let api: GridApi | undefined = undefined;
            api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', c: 'z' }],
                columnDefs: [{ field: 'a' }],
                dataTypeDefinitions: {
                    mine: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        dataTypeMatcher: (value) => {
                            const run = onMatch;
                            onMatch = null;
                            run?.();
                            return value === 'never';
                        },
                    },
                },
            });
            const width = () => api!.getColumn('a')!.getActualWidth();
            const named = (headerName: string): CalculatedUserColumnState[] => [
                { colId: 'a', properties: [{ property: 'headerName', value: headerName }] },
            ];

            onMatch = () => {
                api!.setState({ userColumns: named('X') });
                api!.setGridOption('columnDefs', [{ field: 'a', width: 300 }, { field: 'b' }]);
            };
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
            const stateFirst = width();

            onMatch = () => {
                api!.setGridOption('columnDefs', [{ field: 'a', width: 400 }, { field: 'b' }]);
                api!.setState({ userColumns: named('Y') });
            };
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'c' }]);

            expect({ stateFirst, stateLast: width() }).toEqual({ stateFirst: 300, stateLast: 400 });
        });

        test('column definitions a callback sets beside a column state reset during a build apply their width, in either order', () => {
            let onMatch: (() => void) | null = null;
            let api: GridApi | undefined = undefined;
            api = gridsManager.createGrid('myGrid', {
                rowData: [{ a: 'x', b: 'y', c: 'z' }],
                columnDefs: [{ field: 'a' }],
                initialState: { userColumns: [{ colId: 'a', properties: [{ property: 'headerName', value: 'X' }] }] },
                dataTypeDefinitions: {
                    mine: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        dataTypeMatcher: (value) => {
                            const run = onMatch;
                            onMatch = null;
                            run?.();
                            return value === 'never';
                        },
                    },
                },
            });
            const width = () => api!.getColumn('a')!.getActualWidth();

            onMatch = () => {
                api!.resetColumnState();
                api!.setGridOption('columnDefs', [{ field: 'a', width: 300 }, { field: 'b' }]);
            };
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
            const resetFirst = width();

            api.setState({ userColumns: [{ colId: 'a', properties: [{ property: 'headerName', value: 'X' }] }] });
            onMatch = () => {
                api!.setGridOption('columnDefs', [{ field: 'a', width: 400 }, { field: 'b' }]);
                api!.resetColumnState();
            };
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'c' }]);

            expect({ resetFirst, resetLast: width() }).toEqual({ resetFirst: 300, resetLast: 400 });
        });
    });

    describe('padding groups', () => {
        test('a defaultColGroupDef feature only padding groups take is reported when its module is missing', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES });

            expect(() =>
                gridsManager.createGrid('myGrid', {
                    columnDefs: [
                        { headerName: 'G', headerTooltip: undefined, children: [{ field: 'a' }] },
                        { field: 'b' },
                    ],
                    defaultColGroupDef: { headerTooltip: 'tip' },
                })
            ).toThrow(/Tooltip/);
        });
    });

    describe('hierarchy columns when the hierarchy changes', () => {
        const partMoves: [name: string, keptParts: string[], movedParts: string[]][] = [
            ['moved to another source', [], ['q']],
            ['its source repeated once less, given to another source', ['q'], ['q_1']],
        ];
        test.each(partMoves)(
            'a hierarchy part %s takes its colId, as in a new grid',
            (_name, keptParts, movedParts) => {
                enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                const part = (colId: string): ColDef => ({ colId, valueGetter: () => 'Q' });
                const source = (field: string, colIds: string[]): ColDef => ({
                    field,
                    enableRowGroup: true,
                    groupHierarchy: colIds.map(part),
                });
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [source('a', [...keptParts, 'q']), source('b', [])],
                    rowData: [{ a: 1, b: 2 }],
                });
                warn.mockClear();

                api.setGridOption('columnDefs', [source('a', keptParts), source('b', movedParts)]);

                const ids = api
                    .getAllGridColumns()
                    .map((c) => c.getColId())
                    .filter((id) => id.startsWith('q'));
                expect([ids, warn.mock.calls.length]).toEqual([[...keptParts, ...movedParts], 0]);
            }
        );

        // A kept part keeps its id over a field, yields to a declared colId or groupId, wherever the other column sits.
        test.each(['before', 'after'])(
            'a kept hierarchy part keeps its id and width over a new column with its colId as field, placed %s its source',
            (placement) => {
                const source: ColDef = {
                    field: 'date',
                    enableRowGroup: true,
                    groupHierarchy: [{ colId: 'y', valueGetter: () => 'Q' }],
                };
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [source],
                    rowData: [{ date: 1, y: 2 }],
                });
                api.applyColumnState({ state: [{ colId: 'y', width: 333 }] });

                api.setGridOption(
                    'columnDefs',
                    placement === 'before' ? [{ field: 'y' }, source] : [source, { field: 'y' }]
                );

                const ids = api
                    .getAllGridColumns()
                    .filter((c) => c.getColId().startsWith('y'))
                    .map((c) => `${c.getColId()}:${c.getColDef().field ?? '-'}:${c.getActualWidth()}`)
                    .sort();
                expect(ids).toEqual(['y:-:333', 'y_1:y:200']);
            }
        );

        test('a kept hierarchy column whose definition changes is validated as a new one is', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [322] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const warned = () =>
                warn.mock.calls.flatMap(
                    (call) => /warning #(\d+) (colDef\.\w+)/.exec(call.join(' '))?.slice(1, 3).join(' ') ?? []
                );
            const year = 'ag-Grid-HierarchyColumn-date-year';
            // the level inherits the type's calculatedExpression beside its own valueGetter; its source opts out
            const calculated = { calc: { calculatedExpression: '1' } };
            const grid = (columnTypes: GridOptions['columnTypes']) =>
                gridsManager.createGrid(
                    'myGrid',
                    {
                        calculatedColumns: true,
                        columnTypes,
                        defaultColDef: { type: 'calc' },
                        columnDefs: [{ field: 'date', type: [], enableRowGroup: true, groupHierarchy: ['year'] }],
                        rowData: [{ date: new Date(2020, 1, 1) }],
                    },
                    { modules: [CalculatedColumnsModule] }
                );

            grid(calculated);
            const created = warned();
            gridsManager.reset();
            warn.mockClear();
            const api = grid({ calc: {} });
            const before = api.getColumn(year);
            const unchanged = warned();
            api.setGridOption('columnTypes', calculated);

            expect({ created, unchanged, updated: warned(), kept: api.getColumn(year) === before }).toEqual({
                created: ['322 colDef.calculatedExpression'],
                unchanged: [],
                updated: ['322 colDef.calculatedExpression'],
                kept: true,
            });
        });

        test('a hierarchy removed from a kept column and added back gives it new hierarchy columns with their default width', () => {
            const defs = (parts: string[] | undefined): ColDef[] => [
                { field: 'date', enableRowGroup: true, groupHierarchy: parts },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(['year']),
                rowData: [{ date: new Date(2020, 5, 15) }],
            });
            const level = () =>
                api.getAllGridColumns().find((c) => c.getColId() === 'ag-Grid-HierarchyColumn-date-year');
            api.applyColumnState({ state: [{ colId: 'ag-Grid-HierarchyColumn-date-year', width: 333 }] });
            api.setGridOption('columnDefs', defs(['year']));
            const before = level();

            api.setGridOption('columnDefs', defs(undefined));
            api.setGridOption('columnDefs', defs(['year']));

            expect([level() === before, level()?.getActualWidth()]).toEqual([false, 200]);
        });

        test('each hierarchy column’s definition names its part, a configured part without a colId too', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'fy'] }],
                groupHierarchyConfig: { fy: { headerName: 'FY', valueGetter: () => 'FY' } },
                rowData: [{ date: new Date(2020, 5, 15) }],
            });

            expect(
                api
                    .getAllGridColumns()
                    .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-'))
                    .map((c) => `${c.getColId()}:${c.getColDef().colId}`)
            ).toEqual([
                'ag-Grid-HierarchyColumn-date-year:ag-Grid-HierarchyColumn-date-year',
                'ag-Grid-HierarchyColumn-date-fy:ag-Grid-HierarchyColumn-date-fy',
            ]);
        });

        test('a part replaced by another shows the new part, with its default width and sort', () => {
            const defs = (parts: string[]): ColDef[] => [
                { field: 'date', enableRowGroup: true, groupHierarchy: parts },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(['year']),
                rowData: [{ date: new Date(2020, 5, 15) }],
            });
            api.applyColumnState({ state: [{ colId: 'ag-Grid-HierarchyColumn-date-year', width: 333, sort: 'desc' }] });

            api.setGridOption('columnDefs', defs(['month']));

            expect(
                api
                    .getAllGridColumns()
                    .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-'))
                    .map((c) => `${c.getColId()}:${c.getActualWidth()}:${c.getSort() ?? '-'}`)
            ).toEqual(['ag-Grid-HierarchyColumn-date-month:200:-']);
        });

        test('repeated parts each keep a column of their own when a part is added', () => {
            const defs = (parts: string[]): ColDef[] => [
                { field: 'date', enableRowGroup: true, groupHierarchy: parts },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(['year', 'year']),
                rowData: [{ date: new Date(2020, 5, 15) }],
            });

            api.setGridOption('columnDefs', defs(['year', 'year', 'month']));

            const hierarchyCols = api
                .getAllGridColumns()
                .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-'));
            expect(new Set(hierarchyCols).size).toBe(3);
        });

        test('an unchanged part’s group column keeps its width and sort, and its hierarchy column takes the new definition, when a part is added', () => {
            const defs = (yearHeader: string, parts: string[]): ColDef[] => [
                {
                    colId: 'date',
                    rowGroup: true,
                    groupHierarchy: [
                        { colId: 'yr', headerName: yearHeader, valueGetter: (p) => p.data?.date.getFullYear() },
                        ...parts,
                    ],
                },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs('Year', ['month']),
                rowData: [{ date: new Date(2020, 5, 15) }],
                groupDisplayType: 'multipleColumns',
            });
            api.applyColumnState({
                state: [{ colId: 'ag-Grid-AutoColumn-yr', width: 333, sort: 'desc' }],
            });

            api.setGridOption('columnDefs', defs('Year!', ['month', 'day']));

            const read = (colId: string) => {
                const col = api.getAllGridColumns().find((c) => c.getColId() === colId)!;
                return `${col.getActualWidth()}:${col.getSort() ?? '-'}`;
            };
            expect(read('ag-Grid-AutoColumn-yr')).toBe('333:desc');
            expect(
                api
                    .getAllGridColumns()
                    .find((c) => c.getColId() === 'yr')!
                    .getColDef().headerName
            ).toBe('Year!');
        });

        test('a part defined only in groupHierarchyConfig groups by its own column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'date', rowGroup: true, groupHierarchy: ['half'] }],
                groupHierarchyConfig: { half: { valueGetter: (p) => (p.data?.date.getMonth() < 6 ? 'H1' : 'H2') } },
                rowData: [{ date: new Date(2020, 0, 1) }, { date: new Date(2020, 8, 1) }],
            });
            const keys: string[] = [];
            api.forEachNode((node) => {
                if (node.group && node.level === 0) {
                    keys.push(String(node.key));
                }
            });

            expect(keys).toEqual(['H1', 'H2']);
        });

        test('a date part’s hierarchy column keeps its definition when groupHierarchyConfig is set to a new but equal object', () => {
            const defs = (): ColDef[] => [{ field: 'date', enableRowGroup: true, groupHierarchy: ['year'] }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defs(),
                groupHierarchyConfig: {},
                rowData: [{ date: new Date(2020, 0, 1) }],
            });
            const valueGetter = () => api.getColumn('ag-Grid-HierarchyColumn-date-year')!.getColDef().valueGetter;
            const before = valueGetter();

            api.setGridOption('groupHierarchyConfig', {});
            api.setGridOption('columnDefs', defs());

            expect(valueGetter()).toBe(before);
        });

        test('a column’s hierarchy columns keep their width when its hierarchy gains an unrecognised part before them, which warns 322', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306, 322] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const rowData = [{ date: new Date(2020, 0, 1) }];
            const date = (groupHierarchy: ColDef['groupHierarchy']): ColDef => ({
                field: 'date',
                groupHierarchy,
                enableRowGroup: true,
            });
            const api = gridsManager.createGrid('myGrid', { columnDefs: [date(['year', 'month'])], rowData });
            api.applyColumnState({
                state: [
                    { colId: 'ag-Grid-HierarchyColumn-date-year', width: 333 },
                    { colId: 'ag-Grid-HierarchyColumn-date-month', width: 222 },
                ],
            });

            api.setGridOption('columnDefs', [date(['week', 'year', 'month'])]);

            expect({
                columns: api.getAllGridColumns().map((c) => `${c.getColId()}:${c.getActualWidth()}`),
                warned: warn.mock.calls.flat().join(' ').includes('warning #322'),
            }).toEqual({
                columns: [
                    'ag-Grid-HierarchyColumn-date-year:333',
                    'ag-Grid-HierarchyColumn-date-month:222',
                    'date:200',
                ],
                warned: true,
            });
        });

        test('a hierarchy column keeps its width when groupHierarchyConfig gives its part a colId, then removes it', () => {
            const columnDefs: ColDef[] = [{ field: 'date', enableRowGroup: true, groupHierarchy: ['year'] }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                groupHierarchyConfig: { year: { colId: 'Y', valueGetter: () => 2020 } },
                rowData: [{ date: new Date(2020, 5, 15) }],
            });
            const level = () =>
                api.getAllGridColumns().find((c) => c.getColId() === 'ag-Grid-HierarchyColumn-date-year');
            const before = level();
            api.applyColumnState({ state: [{ colId: 'ag-Grid-HierarchyColumn-date-year', width: 333 }] });

            api.setGridOption('groupHierarchyConfig', undefined);
            api.setGridOption('columnDefs', [...columnDefs]);

            expect([level() === before, level()?.getActualWidth()]).toEqual([true, 333]);
        });
    });

    test('pivot result columns without colId set again after a column took their id while they were cleared get another id', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'b' }],
            rowData: [{ b: 2 }],
            pivotMode: true,
        });
        api.setPivotResultColumns([{ headerName: 'P' }]);
        const [pivotId] = api.getPivotResultColumns()!.map((col) => col.getColId());
        api.setPivotResultColumns(null);
        api.setGridOption('columnDefs', [{ headerName: 'X' }, { field: 'b' }]);
        expect(api.getColumn(pivotId)!.getColDef().headerName).toBe('X');

        api.setPivotResultColumns([{ headerName: 'P' }]);

        const [pivotCol] = api.getPivotResultColumns()!;
        expect(pivotCol.getColId()).not.toBe(pivotId);
        expect(api.getColumn(pivotId)!.getColDef().headerName).toBe('X');
    });

    test('a renamed repeat of a pivot result colId takes no later repeat’s state when a column took an earlier repeat’s id while they were cleared', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId repeats
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'b' }],
            rowData: [{ b: 2, p_1: 3 }],
            pivotMode: true,
        });
        api.setPivotResultColumns([
            { colId: 'p', headerName: 'A' },
            { colId: 'p', headerName: 'B' },
            { colId: 'p', headerName: 'C' },
        ]);
        api.applyColumnState({ state: [{ colId: 'p_2', width: 333 }] });
        api.setPivotResultColumns(null);
        api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'p_1' }]);

        api.setPivotResultColumns([
            { colId: 'p', headerName: 'A2' },
            { colId: 'p', headerName: 'B2' },
        ]);

        const widths = api
            .getPivotResultColumns()!
            .map((col) => `${col.getColDef().headerName} ${col.getActualWidth()}`);
        expect(widths).toEqual(['A2 200', 'B2 200']);
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('a pivot result column whose id a column took while they were cleared does not count as removed by the next update', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'b' }],
            rowData: [{ b: 2 }],
            pivotMode: true,
        });
        api.setPivotResultColumns([{ headerName: 'A' }, { headerName: 'B' }]);
        const colB = api.getColumn('1')!;
        api.applyColumnState({ state: [{ colId: '1', width: 333 }] });
        api.setPivotResultColumns(null);
        api.setGridOption('columnDefs', [{ headerName: 'X' }, { field: 'b' }]);

        api.setPivotResultColumns([{ headerName: 'C' }]);

        const [colC] = api.getPivotResultColumns()!;
        expect(colC).not.toBe(colB);
        expect(colC.getActualWidth()).toBe(200);
    });

    describe('a user column given the selection column’s colId', () => {
        test('a columnDefs update a throwing callback interrupts leaves the next update keeping the column ids and the row group order the user set', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
            let throwOnce = false;
            const api = gridsManager.createGrid('myGrid', {
                groupDisplayType: 'multipleColumns',
                columnDefs: [
                    { field: 'a', rowGroup: true },
                    { field: 'b', rowGroup: true },
                    { field: 'c' },
                    { field: 'x' },
                ],
                rowData: [{ a: 1, b: 2, c: 3, x: 'text' }],
                dataTypeDefinitions: {
                    mine: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        dataTypeMatcher: (value) => {
                            if (throwOnce) {
                                throwOnce = false;
                                throw new Error('listener failed');
                            }
                            return value === 'never';
                        },
                    },
                },
            });
            api.setRowGroupColumns(['b', 'a']);
            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['b', 'a']);

            throwOnce = true;
            try {
                api.setGridOption('columnDefs', [
                    { field: 'a', rowGroup: true },
                    { field: 'b', rowGroup: true },
                    { field: 'c', rowGroup: true },
                    { colId: 'ag-Grid-AutoColumn-c', field: 'x' },
                ]);
            } catch {
                // the grid may report the error instead of throwing it
            }
            expect(throwOnce).toBe(false); // the callback ran, so the update was interrupted

            api.setGridOption('columnDefs', [
                { field: 'a', rowGroup: true },
                { field: 'b', rowGroup: true },
                { field: 'c', rowGroup: true },
                { colId: 'mine', field: 'x' },
            ]);

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['b', 'a', 'c']);
            expect(warn).not.toHaveBeenCalled();
        });

        test('orders the row groups and pivots by their initial indexes when one of them takes the group column’s id, in a new grid and when set later', () => {
            const colId = 'ag-Grid-AutoColumn';
            const rowData = [
                { country: 'UK', sport: 'Rowing', year: 2000, gold: 1 },
                { country: 'Italy', sport: 'Fencing', year: 2004, gold: 2 },
            ];
            const fieldsOf = (cols: Column[]) => cols.map((col) => col.getColDef().field);
            const both = (
                columnDefs: ColDef[],
                read: (api: GridApi) => Column[],
                options: GridOptions = {}
            ): { created: (string | undefined)[]; setLater: (string | undefined)[] } => {
                const created = fieldsOf(read(gridsManager.createGrid('myGrid', { columnDefs, rowData, ...options })));
                gridsManager.reset();
                const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'x' }], rowData, ...options });
                api.setGridOption('columnDefs', columnDefs);
                const setLater = fieldsOf(read(api));
                gridsManager.reset();
                return { created, setLater };
            };
            const rowGroups = (api: GridApi) => api.getRowGroupColumns();

            const result = {
                initialRowGroupIndexOnTaker: both(
                    [
                        { colId, field: 'country', initialRowGroup: true, initialRowGroupIndex: 1 },
                        { field: 'sport', initialRowGroup: true, initialRowGroupIndex: 0 },
                        { field: 'gold' },
                    ],
                    rowGroups
                ),
                rowGroupIndexOnTaker: both(
                    [
                        { colId, field: 'country', rowGroupIndex: 1 },
                        { field: 'sport', initialRowGroup: true, initialRowGroupIndex: 0 },
                        { field: 'gold' },
                    ],
                    rowGroups
                ),
                takerWithoutRole: both(
                    [
                        { field: 'sport', initialRowGroupIndex: 1 },
                        { field: 'year', initialRowGroupIndex: 0 },
                        { colId, field: 'country' },
                    ],
                    rowGroups
                ),
                initialPivotIndexOnTaker: both(
                    [
                        { colId, field: 'country', initialPivot: true, initialPivotIndex: 1 },
                        { field: 'sport', initialPivotIndex: 0 },
                        { field: 'year', rowGroup: true },
                        { field: 'gold', aggFunc: 'sum' },
                    ],
                    (api) => api.getPivotColumns(),
                    { pivotMode: true }
                ),
            };

            expect(result).toEqual({
                initialRowGroupIndexOnTaker: { created: ['sport', 'country'], setLater: ['sport', 'country'] },
                rowGroupIndexOnTaker: { created: ['sport', 'country'], setLater: ['sport', 'country'] },
                takerWithoutRole: { created: ['year', 'sport'], setLater: ['year', 'sport'] },
                initialPivotIndexOnTaker: { created: ['sport', 'country'], setLater: ['sport', 'country'] },
            });
        });
        test('set while the selection column is on gets the first free suffixed id with warning 273, the selection column keeping its own, and keeps that column when its definition is set again', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
            const userId = `${SELECTION_COLUMN_ID}_1`;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }],
                rowSelection: { mode: 'multiRow' },
            });
            const selectionColumn = api.getColumn(SELECTION_COLUMN_ID);
            const gridColIds = (): string[] => api.getAllGridColumns().map((c) => c.getColId());
            expect(gridColIds()).toEqual([SELECTION_COLUMN_ID, 'a']);

            api.setGridOption('columnDefs', [{ field: 'a' }, { colId: SELECTION_COLUMN_ID, headerName: 'Mine' }]);

            expect(gridColIds()).toEqual([SELECTION_COLUMN_ID, 'a', userId]);
            expect(api.getColumn(SELECTION_COLUMN_ID)).toBe(selectionColumn);
            expect(api.getColumns()!.map((c) => c.getColDef().headerName === 'Mine')).toEqual([false, true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');

            const userColumn = api.getColumn(userId)!;
            api.applyColumnState({ state: [{ colId: userId, width: 222 }] });
            api.setGridOption('columnDefs', [{ field: 'a' }, { colId: SELECTION_COLUMN_ID, headerName: 'Mine' }]);

            expect(api.getColumn(userId)).toBe(userColumn);
            expect(api.getColumn(SELECTION_COLUMN_ID)).toBe(selectionColumn);
            expect(gridColIds()).toEqual([SELECTION_COLUMN_ID, 'a', userId]);
        });

        test('two of them set again with the first renamed take the two columns by position, whatever their headerName', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
            const colId = SELECTION_COLUMN_ID;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'x' }],
                rowSelection: { mode: 'multiRow' },
            });
            api.setGridOption('columnDefs', [
                { colId, headerName: 'A' },
                { colId, headerName: 'B' },
            ]);
            const [a, b] = api.getColumns()!;

            api.setGridOption('columnDefs', [
                { colId, headerName: 'N' },
                { colId, headerName: 'A' },
            ]);

            expect(api.getColumns()!.map((col) => [col === a, col === b])).toEqual([
                [true, false],
                [false, true],
            ]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('every header cell has a col-id of its own and the first row’s cells follow the displayed columns when the selection column comes after a column holding its colId', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: SELECTION_COLUMN_ID, field: 'a', filter: true }, { field: 'x' }],
                rowData: [
                    { a: 'p', x: 1 },
                    { a: 'q', x: 2 },
                ],
            });
            api.applyColumnState({ state: [{ colId: SELECTION_COLUMN_ID, width: 150, sort: 'desc' }] });
            api.setFilterModel({ [SELECTION_COLUMN_ID]: { type: 'equals', filter: 'p' } });
            expect(warn.mock.calls).toEqual([]);

            api.setGridOption('rowSelection', { mode: 'multiRow' });

            const gridElement = getGridElement(api)!;
            const colIds = (parent: ParentNode, selector: string): string[] =>
                Array.from(parent.querySelectorAll(selector), (el) => el.getAttribute('col-id')!);
            const rows = Array.from(gridElement.querySelectorAll('.ag-row'));
            expect(rows.length).toBeGreaterThan(0);
            const headerIds = colIds(gridElement, '.ag-header-cell[col-id]');
            expect(headerIds.length).toBeGreaterThan(0);
            expect(headerIds).toEqual([...new Set(headerIds)]);
            expect(colIds(rows[0], '.ag-cell[col-id]')).toEqual(
                api.getAllDisplayedColumns().map((col) => col.getColId())
            );
        });

        test('a column declaring the group column’s id and a hierarchy keeps its column and its level column when its definition is set again', () => {
            const columnDefs: ColDef[] = [
                {
                    colId: 'ag-Grid-AutoColumn',
                    field: 'date',
                    rowGroup: true,
                    enableRowGroup: true,
                    groupHierarchy: ['year'],
                },
            ];
            const levelId = 'ag-Grid-HierarchyColumn-ag-Grid-AutoColumn-year';
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: [{ date: new Date(2020, 5, 15) }],
            });
            const level = api.getColumn(levelId)!;
            const source = api.getColumn('ag-Grid-AutoColumn')!;
            expect(source.getUserProvidedColDef()).toBe(columnDefs[0]);

            api.setGridOption(
                'columnDefs',
                columnDefs.map((def) => ({ ...def }))
            );

            expect(api.getColumn(levelId)).toBe(level);
            expect(api.getColumn('ag-Grid-AutoColumn')).toBe(source);
        });

        test('after columnDefs [] keeps its colId and column when the grid creates the selection column', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const error = vi.spyOn(console, 'error');
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
            const order = (api: GridApi): string[] =>
                api
                    .getAllDisplayedColumns()
                    .map((c) => `${c.getColId()} ${c.getUserProvidedColDef()?.field ?? 'selection'}`);
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: SELECTION_COLUMN_ID, field: 'a' }, { field: 'b' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['b'], 0);
            expect(order(api)).toEqual(['b b', `${SELECTION_COLUMN_ID} a`]);
            api.setGridOption('columnDefs', []);

            api.updateGridOptions({ columnDefs: [{ field: 'b' }], rowSelection: { mode: 'multiRow' } });
            expect(order(api)).toEqual([`${SELECTION_COLUMN_ID} selection`, 'b b']);

            api.setGridOption('columnDefs', []);
            api.setGridOption('rowSelection', { mode: 'multiRow', checkboxes: false, headerCheckbox: false });
            const userDef: ColDef = { colId: SELECTION_COLUMN_ID, field: 'a' };
            api.setGridOption('columnDefs', [{ field: 'b' }, userDef]);
            const keptId = api.getColumn(SELECTION_COLUMN_ID)!;
            expect(keptId.getUserProvidedColDef()).toBe(userDef);
            expect(warn.mock.calls).toEqual([]);

            api.setGridOption('rowSelection', { mode: 'multiRow' });
            expect(api.getColumn(SELECTION_COLUMN_ID)).toBe(keptId);
            expect(keptId.getUserProvidedColDef()).toBe(userDef);
            expect(api.getColumn(`${SELECTION_COLUMN_ID}_1`)).not.toBe(keptId);
            expect(error.mock.calls).toEqual([]);
            expect(warnings273(warn.mock.calls)).toHaveLength(warn.mock.calls.length);
        });

        test.each([['myN', []]])(
            'a column with colId %s keeps it and has its data type inferred from rowData set later',
            (colId, warnings) => {
                enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // 273: colId taken
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [
                        { colId, field: 'n' },
                        { field: 'g', rowGroup: true },
                    ],
                });

                api.setGridOption('rowData', [{ n: 1, g: 'a' }]);

                expect(api.getColumn(colId)?.getColDef().field).toBe('n');
                expect(api.getColumn(colId)?.getColDef().cellDataType).toBe('number');
                expect(warnings273(warn.mock.calls)).toEqual(warnings);
            }
        );

        test('a user column taking a row group column’s generated id keeps the row group order the user set, as with an id nothing takes', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
            const rowGroupIdsAfter = (colId: string): string[] => {
                const api = gridsManager.createGrid('myGrid', {
                    groupDisplayType: 'multipleColumns',
                    columnDefs: [
                        { field: 'a', rowGroup: true },
                        { field: 'b', rowGroup: true },
                        { field: 'c' },
                        { field: 'x' },
                    ],
                    rowData: [{ a: 1, b: 2, c: 3, x: 4 }],
                });
                api.setRowGroupColumns(['b', 'a']);
                expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['b', 'a']);

                api.setGridOption('columnDefs', [
                    { field: 'a', rowGroup: true },
                    { field: 'b', rowGroup: true },
                    { field: 'c', rowGroup: true },
                    { colId, field: 'x' },
                ]);

                const ids = api.getRowGroupColumns().map((col) => col.getColId());
                gridsManager.reset();
                return ids;
            };

            const control = rowGroupIdsAfter('mine');
            expect(warn).not.toHaveBeenCalled();
            const clash = rowGroupIdsAfter('ag-Grid-AutoColumn-c');

            expect({ control, clash }).toEqual({ control: ['b', 'a', 'c'], clash: ['b', 'a', 'c'] });
        });
    });

    describe('autoColService groupDisplayType=custom suppresses auto col', () => {
        test('with groupDisplayType=custom, no auto-group col is created', async () => {
            const api = gridsManager.createGrid('customGroupDisplay', {
                columnDefs: [{ colId: 'country', rowGroup: true }, { colId: 'value' }],
                rowData: [
                    { country: 'USA', value: 1 },
                    { country: 'UK', value: 2 },
                ],
                groupDisplayType: 'custom',
            });
            await asyncSetTimeout(0);

            expect(api.getColumn('ag-Grid-AutoColumn')).toBeNull();
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['country']);

            await new GridColumns(api, 'groupDisplayType=custom — no auto col').checkColumns(`
                CENTER
                ├── country width:200 rowGroup
                └── value width:200
            `);
        });
    });

    describe('pinned-edge and stale-left invariants across refresh', () => {
        test('lastLeftPinned and firstRightPinned flags move to the next pinned col when the edge col is unpinned via API', async () => {
            const api = gridsManager.createGrid('pinnedEdgeClear', {
                columnDefs: [
                    { colId: 'a', pinned: 'left' },
                    { colId: 'b', pinned: 'left' },
                    { colId: 'c' },
                    { colId: 'd', pinned: 'right' },
                    { colId: 'e', pinned: 'right' },
                ],
            });
            await asyncSetTimeout(0);

            const b = api.getColumn('b')!;
            const d = api.getColumn('d')!;
            expect({ bLastLeft: b.isLastLeftPinned(), dFirstRight: d.isFirstRightPinned() }).toEqual({
                bLastLeft: true,
                dFirstRight: true,
            });

            api.setColumnsPinned(['b', 'd'], null);
            await asyncSetTimeout(0);

            expect({
                bLastLeft: b.isLastLeftPinned(),
                aLastLeft: api.getColumn('a')!.isLastLeftPinned(),
                dFirstRight: d.isFirstRightPinned(),
                eFirstRight: api.getColumn('e')!.isFirstRightPinned(),
            }).toEqual({ bLastLeft: false, aLastLeft: true, dFirstRight: false, eFirstRight: true });

            await new GridColumns(api, 'pinned-edge flags after API unpin').checkColumns(`
                LEFT
                └── a width:200
                CENTER
                ├── b width:200
                ├── c width:200
                └── d width:200
                RIGHT
                └── e width:200
            `);
        });

        test('col hidden across refresh has its left reset to null', async () => {
            const api = gridsManager.createGrid('leftResetOnHide', {
                columnDefs: [
                    { colId: 'a', width: 100 },
                    { colId: 'b', width: 100 },
                    { colId: 'c', width: 100 },
                ],
            });
            await asyncSetTimeout(0);

            const b = api.getColumn('b') as any;
            expect(b.getLeft()).toBe(100);

            api.setColumnsVisible(['b'], false);
            await asyncSetTimeout(0);

            expect(b.getLeft()).toBeNull();
            await new GridColumns(api, 'col hidden; left reset').checkColumns(`
                CENTER
                ├── a width:100
                └── c width:100
            `);
        });

        test('col removed via columnDefs change has lastLeftPinned cleared (no stale flag on destroyed bean)', async () => {
            const api = gridsManager.createGrid('removedAfterPin', {
                columnDefs: [{ colId: 'a', pinned: 'left' }, { colId: 'b', pinned: 'left' }, { colId: 'c' }],
            });
            await asyncSetTimeout(0);
            const b = api.getColumn('b') as any;
            expect(b.isLastLeftPinned()).toBe(true);

            api.setGridOption('columnDefs', [{ colId: 'a', pinned: 'left' }, { colId: 'c' }]);
            await asyncSetTimeout(0);

            expect(api.getColumn('b')).toBeNull();
            expect((api.getColumn('a') as any).isLastLeftPinned()).toBe(true);
            expect(b.isLastLeftPinned()).toBe(false);
            await new GridColumns(api, 'col removed; pinned-edge flag cleared on destroyed bean').checkColumns(`
                LEFT
                └── a width:200
                CENTER
                └── c width:200
            `);
        });

        test('lastLeftPinned flag cleared when col is unpinned via API', async () => {
            const api = gridsManager.createGrid('lastLeftClear', {
                columnDefs: [{ colId: 'a', pinned: 'left' }, { colId: 'b', pinned: 'left' }, { colId: 'c' }],
            });
            await asyncSetTimeout(0);

            const b = api.getColumn('b') as any;
            expect(b.isLastLeftPinned()).toBe(true);

            api.setColumnsPinned(['b'], null);
            await asyncSetTimeout(0);

            expect(b.isLastLeftPinned()).toBe(false);
            expect((api.getColumn('a') as any).isLastLeftPinned()).toBe(true);

            await new GridColumns(api, 'last-left flag transitions after API unpin').checkColumns(`
                LEFT
                └── a width:200
                CENTER
                ├── b width:200
                └── c width:200
            `);
        });

        test('firstRightPinned flag cleared when col is unpinned via API', async () => {
            const api = gridsManager.createGrid('firstRightClear', {
                columnDefs: [{ colId: 'a' }, { colId: 'b', pinned: 'right' }, { colId: 'c', pinned: 'right' }],
            });
            await asyncSetTimeout(0);

            const b = api.getColumn('b') as any;
            expect(b.isFirstRightPinned()).toBe(true);

            api.setColumnsPinned(['b'], null);
            await asyncSetTimeout(0);

            expect(b.isFirstRightPinned()).toBe(false);
            expect((api.getColumn('c') as any).isFirstRightPinned()).toBe(true);

            await new GridColumns(api, 'first-right flag transitions after API unpin').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
                RIGHT
                └── c width:200
            `);
        });
    });

    describe('treeData auto-col lifecycle', () => {
        test('treeData=true creates auto-group col without rowGroup colDef', async () => {
            const api = gridsManager.createGrid('treeDataAuto', {
                columnDefs: [{ field: 'jobTitle' }, { field: 'employmentType' }],
                rowData: [
                    { orgHierarchy: ['Erica'], jobTitle: 'CEO', employmentType: 'Permanent' },
                    { orgHierarchy: ['Erica', 'Malcolm'], jobTitle: 'VP', employmentType: 'Permanent' },
                ],
                treeData: true,
                getDataPath: (data: any) => data.orgHierarchy,
                groupDefaultExpanded: -1,
            });
            await asyncSetTimeout(0);

            expect(api.getColumn('ag-Grid-AutoColumn')).not.toBeNull();

            await new GridColumns(api, 'treeData auto col').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── jobTitle "Job Title" width:200
                └── employmentType "Employment Type" width:200
            `);
        });
    });

    describe('joinCols accumulators', () => {
        test('a centre flex col beside an autoHeight col takes the remaining width, a pinned flex col keeping its own', async () => {
            const api = gridsManager.createGrid('autoHeightFlex', {
                columnDefs: [
                    { colId: 'pinnedFlex', pinned: 'left', flex: 1 },
                    { colId: 'tall', autoHeight: true },
                    { colId: 'short' },
                    { colId: 'flexCol', flex: 1 },
                ],
            });
            await asyncSetTimeout(0);
            await new GridColumns(api, 'autoHeight, centre flex and pinned flex cols built').checkColumns(`
                LEFT
                └── pinnedFlex width:200 flex:1
                CENTER
                ├── tall width:200
                ├── short width:200
                └── flexCol width:400 flex:1
            `);
        });

        test('grid with autoHeight col + flex col renders without errors', async () => {
            // Exercises the `col.colDef.autoHeight` push branch AND the centre-flex detection
            // branch in joinCols. The mere fact that refresh completes (no errors) confirms the
            // branches ran; the structural snapshot doubles as a sanity check.
            const api = gridsManager.createGrid('autoHeightFlex', {
                columnDefs: [{ colId: 'tall', autoHeight: true }, { colId: 'short' }, { colId: 'flexCol', flex: 1 }],
            });
            await asyncSetTimeout(0);
            await new GridColumns(api, 'autoHeight + flex cols built').checkColumns(`
                CENTER
                ├── tall width:200
                ├── short width:200
                └── flexCol width:600 flex:1
            `);
        });

        test('flex col pinned does NOT set lastFlexIndex (joinCols `col.pinned == null` guard)', async () => {
            // Pinned flex col → the joinCols guard `col.pinned == null` skips the flex check.
            // Without crashing under flex-then-reveal logic the guard is exercised.
            const api = gridsManager.createGrid('flexPinned', {
                columnDefs: [{ colId: 'a', pinned: 'left', flex: 1 }, { colId: 'b' }],
            });
            await asyncSetTimeout(0);
            await new GridColumns(api, 'pinned flex col').checkColumns(`
                LEFT
                └── a width:200 flex:1
                CENTER
                └── b width:200
            `);
        });
    });

    describe('service wrapper cache lifecycle', () => {
        test('disabling rowSelection destroys the cached selection-col wrapper', async () => {
            const api = gridsManager.createGrid('selWrapperDestroy', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                rowData: [{ a: 1, b: 2 }],
                rowSelection: { mode: 'multiRow', checkboxes: true },
            });
            await asyncSetTimeout(0);

            const sel = api.getColumn('ag-Grid-SelectionColumn');
            expect(sel).not.toBeNull();

            api.setGridOption('rowSelection', undefined);
            await asyncSetTimeout(0);

            expect(api.getColumn('ag-Grid-SelectionColumn')).toBeNull();
            expect(asAgColumn(sel).isAlive()).toBe(false);

            await new GridColumns(api, 'after disabling rowSelection').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
        });
    });

    test('a column taking the suffixed id of duplicate pivot result colIds while they were cleared keeps it when they are set again, with warning 273', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId is taken
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'b' }],
            rowData: [{ b: 2, r_1: 3 }],
            pivotMode: true,
        });
        const results = (): ColDef[] => [
            { colId: 'r', headerName: 'R' },
            { colId: 'r', headerName: 'R' },
        ];
        api.setPivotResultColumns(results());
        api.setPivotResultColumns(null);
        api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'r_1' }]);

        api.setPivotResultColumns(results());

        expect(api.getColumn('r_1')!.getColDef().field).toBe('r_1');
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });
});
