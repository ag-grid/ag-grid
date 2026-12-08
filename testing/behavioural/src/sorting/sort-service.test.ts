/**
 * Tests for SortService: verifies sort state, row ordering, cache invalidation,
 * multi-sort, column changes, pivot mode, coupled group sorting, postSortRows,
 * suppressMultiSort, sortingOrder, defaultColDef.sort, and data mutations.
 */
import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, Column, ColumnStateUpdatedEvent, GridApi, GridOptions, SortModelItem } from 'ag-grid-community';
import {
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    GridStateModule,
    TextFilterModule,
    convertColumnState,
} from 'ag-grid-community';
import {
    ColumnMenuModule,
    ColumnsToolPanelModule,
    PivotModule,
    RowGroupingModule,
    RowGroupingPanelModule,
    SideBarModule,
    TreeDataModule,
} from 'ag-grid-enterprise';

describe('SortService', () => {
    const gridMgr = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ClientSideRowModelApiModule,
            RowGroupingModule,
            PivotModule,
            GridStateModule,
            TreeDataModule,
        ],
    });

    afterEach(() => {
        gridMgr.reset();
    });

    const rowData = [
        { id: '1', a: 'z', b: 'm', c: 5 },
        { id: '2', a: 'a', b: 'x', c: 1 },
        { id: '3', a: 'm', b: 'a', c: 9 },
    ];

    function getSortModel(api: GridApi): SortModelItem[] {
        return api
            .getColumnState()
            .filter((s) => s.sort != null)
            .sort((x, y) => (x.sortIndex ?? 0) - (y.sortIndex ?? 0))
            .map((s) => ({ colId: s.colId, sort: s.sort! }));
    }

    describe('isSortActive and getSortModel basics', () => {
        test('no sort initially', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            expect(getSortModel(api)).toEqual([]);

            // Rows in insertion order
            await new GridRows(api, 'unsorted').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z" b:"m"
                ├── LEAF id:2 a:"a" b:"x"
                └── LEAF id:3 a:"m" b:"a"
            `);
        });

        test('single column sort asc', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            await new GridRows(api, 'sorted asc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);

            await new GridColumns(api, 'col state').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc
                └── b "B" width:200
            `);
        });

        test('single column sort desc', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a' }],
                rowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'desc' }]);

            await new GridRows(api, 'sorted desc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z"
                ├── LEAF id:3 a:"m"
                └── LEAF id:2 a:"a"
            `);

            await new GridColumns(api, 'desc col state').checkColumns(`
                CENTER
                └── a "A" width:200 sort:desc
            `);
        });

        test('clearing sort returns to insertion order', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a' }],
                rowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });

            await new GridRows(api, 'sorted').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a"
                ├── LEAF id:3 a:"m"
                └── LEAF id:1 a:"z"
            `);

            api.applyColumnState({ state: [{ colId: 'a', sort: null }] });
            expect(getSortModel(api)).toEqual([]);

            await new GridRows(api, 'back to insertion order').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z"
                ├── LEAF id:2 a:"a"
                └── LEAF id:3 a:"m"
            `);

            await new GridColumns(api, 'sort cleared').checkColumns(`
                CENTER
                └── a "A" width:200
            `);
        });
    });

    describe('multi-sort', () => {
        test('two columns with sortIndex — rows ordered by primary then secondary', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData: [
                    { id: '1', a: 'x', b: 'b' },
                    { id: '2', a: 'x', b: 'a' },
                    { id: '3', a: 'a', b: 'z' },
                ],
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 0 },
                    { colId: 'b', sort: 'asc', sortIndex: 1 },
                ],
            });

            expect(getSortModel(api)).toEqual([
                { colId: 'a', sort: 'asc' },
                { colId: 'b', sort: 'asc' },
            ]);

            await new GridRows(api, 'multi-sort asc/asc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"a" b:"z"
                ├── LEAF id:2 a:"x" b:"a"
                └── LEAF id:1 a:"x" b:"b"
            `);

            await new GridColumns(api, 'multi-sort').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc sortIndex:0
                └── b "B" width:200 sort:asc sortIndex:1
            `);
        });

        test('multi-sort with sort but no sortIndex falls back to colDef order', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b', sort: 'asc' },
                ],
                rowData: [
                    { id: '1', a: 'x', b: 'b' },
                    { id: '2', a: 'x', b: 'a' },
                    { id: '3', a: 'a', b: 'z' },
                ],
                getRowId: (p) => p.data.id,
            });
            await asyncSetTimeout(0);

            expect(getSortModel(api)).toEqual([
                { colId: 'a', sort: 'asc' },
                { colId: 'b', sort: 'asc' },
            ]);

            await new GridRows(api, 'multi-sort asc/asc no sortIndex').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"a" b:"z"
                ├── LEAF id:2 a:"x" b:"a"
                └── LEAF id:1 a:"x" b:"b"
            `);
        });

        test('changing sort direction on secondary column reorders rows', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData: [
                    { id: '1', a: 'x', b: 'b' },
                    { id: '2', a: 'x', b: 'a' },
                    { id: '3', a: 'a', b: 'z' },
                ],
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 0 },
                    { colId: 'b', sort: 'asc', sortIndex: 1 },
                ],
            });

            await new GridRows(api, 'b asc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"a" b:"z"
                ├── LEAF id:2 a:"x" b:"a"
                └── LEAF id:1 a:"x" b:"b"
            `);

            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 0 },
                    { colId: 'b', sort: 'desc', sortIndex: 1 },
                ],
            });

            await new GridRows(api, 'b desc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"a" b:"z"
                ├── LEAF id:1 a:"x" b:"b"
                └── LEAF id:2 a:"x" b:"a"
            `);

            await new GridColumns(api, 'b flipped to desc').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc sortIndex:0
                └── b "B" width:200 sort:desc sortIndex:1
            `);
        });

        test('swapping only sortIndex reorders rows', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                    { colId: 'c', field: 'c' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            // a primary: a-asc orders 2 -> 3 -> 1.
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 0 },
                    { colId: 'b', sort: 'asc', sortIndex: 1 },
                ],
            });
            await new GridRows(api, 'a primary (asc)').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x" c:1
                ├── LEAF id:3 a:"m" b:"a" c:9
                └── LEAF id:1 a:"z" b:"m" c:5
            `);

            // Swap indices only — b primary now: b-asc orders 3 -> 1 -> 2.
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 1 },
                    { colId: 'b', sort: 'asc', sortIndex: 0 },
                ],
            });
            await new GridRows(api, 'b primary (asc) after sortIndex swap').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"m" b:"a" c:9
                ├── LEAF id:1 a:"z" b:"m" c:5
                └── LEAF id:2 a:"a" b:"x" c:1
            `);
        });
    });

    describe('cache invalidation on column changes', () => {
        test('sort survives column def update that preserves sorted column', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Add a new column — sorted column a should keep its sort
            api.setGridOption('columnDefs', [
                { colId: 'a', field: 'a' },
                { colId: 'b', field: 'b' },
                { colId: 'c', field: 'c' },
            ]);

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            await new GridRows(api, 'still sorted').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x" c:1
                ├── LEAF id:3 a:"m" b:"a" c:9
                └── LEAF id:1 a:"z" b:"m" c:5
            `);

            await new GridColumns(api, 'sort preserved after col add').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc
                ├── b "B" width:200
                └── c "C" width:200
            `);
        });

        test('sort is cleared when sorted column is removed', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
            });
            await new GridColumns(api, `sort is cleared when sorted column is removed setup`).checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b "B" width:200
            `);
            await new GridRows(api, `sort is cleared when sorted column is removed setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"z" b:"m"
                ├── LEAF id:1 a:"a" b:"x"
                └── LEAF id:2 a:"m" b:"a"
            `);

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await new GridColumns(api, `sort is cleared when sorted column is removed after applyColumnState`)
                .checkColumns(`
                    CENTER
                    ├── a "A" width:200 sort:asc
                    └── b "B" width:200
                `);
            await new GridRows(api, `sort is cleared when sorted column is removed after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a" b:"x"
                ├── LEAF id:2 a:"m" b:"a"
                └── LEAF id:0 a:"z" b:"m"
            `);
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Remove the sorted column
            api.setGridOption('columnDefs', [{ colId: 'b', field: 'b' }]);
            await new GridColumns(api, `sort is cleared when sorted column is removed after setGridOption columnDefs`)
                .checkColumns(`
                    CENTER
                    └── b "B" width:200
                `);
            await new GridRows(api, `sort is cleared when sorted column is removed after setGridOption columnDefs`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 b:"m"
                    ├── LEAF id:1 b:"x"
                    └── LEAF id:2 b:"a"
                `);

            expect(getSortModel(api)).toEqual([]);
        });

        test('sort on initial colDef', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'desc' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'desc' }]);

            await new GridRows(api, 'initial sort').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z" b:"m"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:2 a:"a" b:"x"
            `);

            await new GridColumns(api, 'initial sort col state').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:desc
                └── b "B" width:200
            `);
        });

        test('initialSort in colDef', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', initialSort: 'asc' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            await new GridRows(api, 'initialSort asc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);
        });

        test('an autoGroupColumnDef update keeps a cleared sort: initialSort applies only when the column is created', () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { field: 'b', rowGroup: true, hide: true },
                    { colId: 'a', field: 'a' },
                ],
                autoGroupColumnDef: { field: 'a', initialSort: 'asc' },
                rowData,
            });
            const autoCol = api.getColumn('ag-Grid-AutoColumn')!;
            expect(autoCol.getSort()).toBe('asc');

            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: null }] });
            api.setGridOption('autoGroupColumnDef', { field: 'a', initialSort: 'asc', headerName: 'Group' });
            expect(autoCol.getSort()).toBeNull();
        });

        test('sort cache is invalidated after reapplying identical columnDefs', async () => {
            // Regression guard: SortService caches sortedCols (an AgColumn[]). If setGridOption
            // produces a display tree that compares equal to the previous one, gridColumnsChanged
            // may not fire even though service-managed columns can be rebuilt. The service must
            // listen to newColumnsLoaded as a defensive net so the cache is rebuilt against
            // live column instances every time columnDefs flow through the grid.
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            // Warm the cache by reading getSortModel (builds sortCache.sortedCols).
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Re-apply the same columnDefs structure. The tree is identical by content, so
            // gridColumnsChanged may short-circuit; newColumnsLoaded should still fire.
            api.setGridOption('columnDefs', [
                { colId: 'a', field: 'a' },
                { colId: 'b', field: 'b' },
            ]);

            // Sort state and row order must still be correct after the reapply.
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);
            await new GridRows(api, 'sort survives identical columnDefs reapply').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);
        });
    });

    describe('sort with visibility changes', () => {
        test('hiding a sorted column does not clear its sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            api.setColumnsVisible(['a'], false);

            // Sort should still be active even though column is hidden
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Rows should still be sorted
            await new GridRows(api, 'hidden col still sorted').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);

            await new GridColumns(api, 'hidden col retains sort').checkColumns(`
                CENTER
                └── b "B" width:200
            `);
        });

        test('showing a hidden sorted column preserves sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc', hide: true },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            api.setColumnsVisible(['a'], true);
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            await new GridColumns(api, 'shown col keeps sort').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc
                └── b "B" width:200
            `);
        });
    });

    describe('sort with pivot mode', () => {
        test('sort on value column in pivot mode', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'cat', field: 'a', rowGroup: true },
                    { colId: 'val', field: 'c', aggFunc: 'sum' },
                ],
                rowData,
                pivotMode: true,
            });

            api.applyColumnState({ state: [{ colId: 'val', sort: 'asc' }] });
            expect(getSortModel(api)).toEqual([{ colId: 'val', sort: 'asc' }]);

            await new GridColumns(api, 'pivot sorted').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── val "C" width:200 sort:asc aggFunc:sum
            `);
        });

        test('sort cache invalidated when pivot mode toggled', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b', rowGroup: true },
                    { colId: 'c', field: 'c', aggFunc: 'sum' },
                ],
                rowData,
            });
            await new GridColumns(api, `sort cache invalidated when pivot mode toggled setup`).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── a "A" width:200 sort:asc
                ├── b "B" width:200 rowGroup
                └── c "C" width:200 aggFunc:sum
            `);
            await new GridRows(api, `sort cache invalidated when pivot mode toggled setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-b-m ag-Grid-AutoColumn:"m" c:5
                │ └── LEAF hidden id:0 a:"z" b:"m" c:5
                ├─┬ LEAF_GROUP collapsed id:row-group-b-x ag-Grid-AutoColumn:"x" c:1
                │ └── LEAF hidden id:1 a:"a" b:"x" c:1
                └─┬ LEAF_GROUP collapsed id:row-group-b-a ag-Grid-AutoColumn:"a" c:9
                · └── LEAF hidden id:2 a:"m" b:"a" c:9
            `);

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Toggle pivot mode — sort cache must be rebuilt
            api.setGridOption('pivotMode', true);
            await new GridColumns(api, `sort cache invalidated when pivot mode toggled after setGridOption pivotMode`)
                .checkColumns(`
                    CENTER
                    ├── ag-Grid-AutoColumn "Group" width:200
                    └── c "C" width:200 aggFunc:sum
                `);
            await new GridRows(api, `sort cache invalidated when pivot mode toggled after setGridOption pivotMode`)
                .check(`
                    ROOT id:ROOT_NODE_ID c:15
                    ├─┬ LEAF_GROUP collapsed id:row-group-b-m ag-Grid-AutoColumn:"m" c:5
                    │ └── LEAF hidden id:0 a:"z" b:"m" c:5
                    ├─┬ LEAF_GROUP collapsed id:row-group-b-x ag-Grid-AutoColumn:"x" c:1
                    │ └── LEAF hidden id:1 a:"a" b:"x" c:1
                    └─┬ LEAF_GROUP collapsed id:row-group-b-a ag-Grid-AutoColumn:"a" c:9
                    · └── LEAF hidden id:2 a:"m" b:"a" c:9
                `);

            // Sort state on column a is still there but a is not a value/secondary col,
            // so getSortModel from column state still has it
            const state = api.getColumnState();
            const aState = state.find((s) => s.colId === 'a');
            expect(aState?.sort).toBe('asc');
        });
    });

    describe('sort with row grouping (coupled sorting)', () => {
        test('sort on grouped column via applyColumnState', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', rowGroup: true, sort: 'asc' },
                    { colId: 'b', field: 'b' },
                ],
                rowData: [
                    { id: '1', a: 'z', b: 1 },
                    { id: '2', a: 'a', b: 2 },
                    { id: '3', a: 'm', b: 3 },
                ],
                getRowId: (p) => p.data.id,
            });

            // Groups should be sorted by 'a' ascending
            await new GridRows(api, 'grouped sorted asc').check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-a-a ag-Grid-AutoColumn:"a"
                │ └── LEAF hidden id:2 a:"a" b:2
                ├─┬ LEAF_GROUP collapsed id:row-group-a-m ag-Grid-AutoColumn:"m"
                │ └── LEAF hidden id:3 a:"m" b:3
                └─┬ LEAF_GROUP collapsed id:row-group-a-z ag-Grid-AutoColumn:"z"
                · └── LEAF hidden id:1 a:"z" b:1
            `);
        });

        test('an auto group column initialSort sorts the group column and its row grouped column, as its sort does', async () => {
            const createGrid = (autoGroupColumnDef: GridOptions['autoGroupColumnDef']) =>
                gridMgr.createGridAndWait('g', {
                    columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }],
                    autoGroupColumnDef,
                    rowData: [
                        { country: 'B', athlete: 'x' },
                        { country: 'A', athlete: 'y' },
                        { country: 'C', athlete: 'z' },
                    ],
                });
            const sortOf = (api: GridApi, colId: string) =>
                api.getColumnState().find((state) => state.colId === colId)?.sort ?? null;
            const groupKeys = (api: GridApi) => {
                const keys: (string | null | undefined)[] = [];
                for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                    keys.push(api.getDisplayedRowAtIndex(i)?.key);
                }
                return keys;
            };

            const api = await createGrid({ initialSort: 'desc' });
            await waitFor(() =>
                expect({
                    country: sortOf(api, 'country'),
                    auto: sortOf(api, 'ag-Grid-AutoColumn'),
                    groups: groupKeys(api),
                }).toEqual({ country: 'desc', auto: 'desc', groups: ['C', 'B', 'A'] })
            );
            gridMgr.reset();

            const withData = await createGrid({ field: 'athlete', initialSort: 'desc' });
            expect(sortOf(withData, 'ag-Grid-AutoColumn')).toBe('desc');
        });

        test('row groups sorted by their row group column sort as a grid created with the autoGroupColumnDef when its comparator is added and removed', async () => {
            const createGrid = (id: string, autoGroupColumnDef: GridOptions['autoGroupColumnDef']) =>
                gridMgr.createGridAndWait(id, {
                    columnDefs: [{ field: 'country', rowGroup: true, hide: true, sort: 'desc' }, { field: 'n' }],
                    autoGroupColumnDef,
                    rowData: [
                        { country: 'B', n: 1 },
                        { country: 'A', n: 2 },
                        { country: 'C', n: 3 },
                    ],
                });
            const groupKeys = (api: GridApi) => {
                const keys: (string | null | undefined)[] = [];
                for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                    keys.push(api.getDisplayedRowAtIndex(i)?.key);
                }
                return keys;
            };
            const withComparator = { comparator: (a: unknown, b: unknown) => String(a).localeCompare(String(b)) };

            const api = await createGrid('runtime', {});
            const created = await createGrid('created', withComparator);
            const coupledOrder = groupKeys(api);

            api.setGridOption('autoGroupColumnDef', withComparator);
            await asyncSetTimeout(0);
            expect(groupKeys(api)).toEqual(groupKeys(created));
            expect(groupKeys(api)).not.toEqual(coupledOrder);

            api.setGridOption('autoGroupColumnDef', {});
            await asyncSetTimeout(0);
            expect(groupKeys(api)).toEqual(['C', 'B', 'A']);
        });

        test('an autoGroupColumnDef update changing its comparator and its sort direction sorts the rows once', async () => {
            const comparator = (a: unknown, b: unknown) => String(a).localeCompare(String(b));
            const api = await gridMgr.createGridAndWait('g', {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'n' }],
                autoGroupColumnDef: { comparator, sort: 'asc' },
                rowData: [
                    { country: 'B', n: 1 },
                    { country: 'A', n: 2 },
                    { country: 'C', n: 3 },
                ],
            });
            const groupKeys = () => {
                const keys: (string | null | undefined)[] = [];
                for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                    keys.push(api.getDisplayedRowAtIndex(i)?.key);
                }
                return keys;
            };
            let modelUpdated = 0;
            api.addEventListener('modelUpdated', () => ++modelUpdated);

            api.setGridOption('autoGroupColumnDef', { comparator: (a, b) => comparator(a, b), sort: 'desc' });
            await waitFor(() => expect(modelUpdated).toBeGreaterThan(0));
            await asyncSetTimeout(0);
            expect({ modelUpdated, groups: groupKeys() }).toEqual({ modelUpdated: 1, groups: ['C', 'B', 'A'] });

            modelUpdated = 0;
            api.setGridOption('autoGroupColumnDef', { comparator, sort: 'desc', sortIndex: 1 });
            await waitFor(() => expect(modelUpdated).toBeGreaterThan(0));
            await asyncSetTimeout(0);
            expect(modelUpdated).toBe(1);
        });

        test('with group rows and no auto column, the groups sort as in a grid created with the autoGroupColumnDef when its comparator is added or removed', async () => {
            const createGrid = (id: string, autoGroupColumnDef: GridOptions['autoGroupColumnDef']) =>
                gridMgr.createGridAndWait(id, {
                    columnDefs: [{ field: 'country', rowGroup: true, sort: 'desc' }, { field: 'n' }],
                    groupDisplayType: 'groupRows',
                    autoGroupColumnDef,
                    rowData: [
                        { country: 'B', n: 1 },
                        { country: 'A', n: 2 },
                        { country: 'C', n: 3 },
                    ],
                });
            const groupKeys = (api: GridApi) => {
                const keys: (string | null | undefined)[] = [];
                for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                    keys.push(api.getDisplayedRowAtIndex(i)?.key);
                }
                return keys;
            };
            const withComparator = { comparator: (a: unknown, b: unknown) => String(a).localeCompare(String(b)) };
            const addD = (api: GridApi) => api.applyTransaction({ add: [{ country: 'D', n: 4 }] });

            const added = await createGrid('added', {});
            const removed = await createGrid('removed', withComparator);
            const createdWith = await createGrid('createdWith', withComparator);
            const createdWithout = await createGrid('createdWithout', {});
            added.setGridOption('autoGroupColumnDef', withComparator);
            removed.setGridOption('autoGroupColumnDef', {});
            await asyncSetTimeout(0);
            expect({ added: groupKeys(added), removed: groupKeys(removed) }).toEqual({
                added: groupKeys(createdWith),
                removed: groupKeys(createdWithout),
            });
            for (const api of [added, removed, createdWith, createdWithout]) {
                addD(api);
            }

            expect({ added: groupKeys(added), removed: groupKeys(removed) }).toEqual({
                added: groupKeys(createdWith),
                removed: groupKeys(createdWithout),
            });
            expect(groupKeys(createdWith)).not.toEqual(groupKeys(createdWithout));
        });

        test('an autoGroupColumnDef comparator added or removed sorts no rows on a grid without row groups, or on tree data with no auto column', async () => {
            const createGrid = (id: string, options: GridOptions) => {
                const counts = { sorts: 0, modelUpdates: 0 };
                const api = gridMgr.createGrid(id, {
                    ...options,
                    rowData,
                    postSortRows: () => {
                        counts.sorts++;
                    },
                    onModelUpdated: () => {
                        counts.modelUpdates++;
                    },
                });
                const countsAfter = async (action: () => void) => {
                    await asyncSetTimeout(0);
                    counts.sorts = 0;
                    counts.modelUpdates = 0;
                    action();
                    await asyncSetTimeout(0);
                    return { ...counts };
                };
                return { api, countsAfter };
            };
            const comparator = (a: unknown, b: unknown) => String(a).localeCompare(String(b));
            const flat = createGrid('flat', { columnDefs: [{ field: 'a', sort: 'asc' }, { field: 'b' }] });
            // tree data groups by its data path, so the row group column groups no rows
            const tree = createGrid('tree', {
                columnDefs: [
                    { field: 'a', sort: 'asc' },
                    { field: 'b', rowGroup: true },
                ],
                treeData: true,
                treeDataDisplayType: 'custom',
                getDataPath: (data) => [data.id],
            });

            for (const { api, countsAfter } of [flat, tree]) {
                expect({
                    cols: api.getColumns()!.map((col) => col.getColId()),
                    added: await countsAfter(() => api.setGridOption('autoGroupColumnDef', { comparator })),
                    removed: await countsAfter(() => api.setGridOption('autoGroupColumnDef', {})),
                    sorted: await countsAfter(() => api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] })),
                }).toEqual({
                    cols: ['a', 'b'],
                    added: { sorts: 0, modelUpdates: 0 },
                    removed: { sorts: 0, modelUpdates: 0 },
                    sorted: { sorts: 1, modelUpdates: 1 },
                });
            }
        });

        test('tree data turned on at runtime sorts its parent rows by the auto column as a grid created with tree data does', async () => {
            const createGrid = (id: string, treeData: boolean) =>
                gridMgr.createGridAndWait(id, {
                    columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'n' }],
                    autoGroupColumnDef: { sort: 'asc' },
                    treeData,
                    getDataPath: (data) => data.path,
                    groupDefaultExpanded: -1,
                    rowData: [
                        { path: ['B'], country: 'B', n: 1 },
                        { path: ['B', 'x'], country: 'B', n: 2 },
                        { path: ['A'], country: 'A', n: 3 },
                        { path: ['A', 'y'], country: 'A', n: 4 },
                        { path: ['C'], country: 'C', n: 5 },
                    ],
                });
            const keys = (api: GridApi) => {
                const result: (string | null | undefined)[] = [];
                for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                    result.push(api.getDisplayedRowAtIndex(i)?.key);
                }
                return result;
            };

            const api = await createGrid('runtime', false);
            api.setGridOption('treeData', true);
            await asyncSetTimeout(0);
            const created = await createGrid('created', true);

            expect(keys(created)).toEqual(['A', 'y', 'B', 'x', 'C']);
            expect(keys(api)).toEqual(keys(created));
        });

        test('changing row group columns invalidates sort cache', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });
            await new GridColumns(api, `changing row group columns invalidates sort cache setup`).checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc
                └── b "B" width:200
            `);
            await new GridRows(api, `changing row group columns invalidates sort cache setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Add row grouping — this changes column structure, sort cache must invalidate
            api.applyColumnState({
                state: [{ colId: 'a', rowGroup: true, sort: 'asc' }],
            });
            await new GridColumns(api, `changing row group columns invalidates sort cache after applyColumnState`)
                .checkColumns(`
                    CENTER
                    ├── ag-Grid-AutoColumn "Group" width:200
                    ├── a "A" width:200 sort:asc rowGroup
                    └── b "B" width:200
                `);
            await new GridRows(api, `changing row group columns invalidates sort cache after applyColumnState`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    ├─┬ LEAF_GROUP collapsed id:row-group-a-a ag-Grid-AutoColumn:"a"
                    │ └── LEAF hidden id:2 a:"a" b:"x"
                    ├─┬ LEAF_GROUP collapsed id:row-group-a-m ag-Grid-AutoColumn:"m"
                    │ └── LEAF hidden id:3 a:"m" b:"a"
                    └─┬ LEAF_GROUP collapsed id:row-group-a-z ag-Grid-AutoColumn:"z"
                    · └── LEAF hidden id:1 a:"z" b:"m"
                `
            );

            // Sort should still be reflected
            const state = api.getColumnState();
            const aState = state.find((s) => s.colId === 'a');
            expect(aState?.sort).toBe('asc');
        });

        test('multi-sort display ordinals are sequential in coupled mode (regression)', async () => {
            // Two row-group cols with sort, each reflected through its own auto-group display col.
            // The sort indicator UI must show ordinals "1" and "2" (sequential display indices),
            // not "1" and "3" — which would happen if the index map used raw array positions
            // from the interleaved sortedCols list instead of counting display cols only.
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', rowGroup: true, sort: 'asc', sortIndex: 0 },
                    { colId: 'b', field: 'b', rowGroup: true, sort: 'asc', sortIndex: 1 },
                    { colId: 'c', field: 'c' },
                ],
                rowData: [
                    { id: '1', a: 'x', b: 'p', c: 1 },
                    { id: '2', a: 'y', b: 'q', c: 2 },
                ],
                groupDisplayType: 'multipleColumns',
                getRowId: (p) => p.data.id,
            });

            // Read the sort-order indicator text from the rendered headers. `_setDisplayed` toggles
            // the ag-hidden class when showing/hiding; visible order elements hold the 1-based text.
            const headerRoot = TestGridsManager.getHTMLElement(api);
            const orderEls = Array.from(
                headerRoot?.querySelectorAll('.ag-header-cell .ag-sort-order') ?? []
            ) as HTMLElement[];
            const visibleOrders = orderEls
                .filter((el) => !el.classList.contains('ag-hidden'))
                .map((el) => el.textContent ?? '');

            // Two display cols (a, b) each linked to their source row-group col. Each pair shares
            // an ordinal: display-a + source-a = "1", display-b + source-b = "2". Pre-fix bug
            // would have produced "1" and "3" (array positions in the interleaved sortedCols list)
            // instead of "1" and "2".
            expect(visibleOrders.sort()).toEqual(['1', '1', '2', '2']);

            // Also exercise the DOM validator so its aria-sort check runs against coupled-mode display cols.
            await new GridColumns(api, 'multi-sort coupled').checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn-a "A" width:200
                ├── ag-Grid-AutoColumn-b "B" width:200
                ├── a "A" width:200 sort:asc sortIndex:0 rowGroup
                ├── b "B" width:200 sort:asc sortIndex:1 rowGroup
                └── c "C" width:200
            `);
        });
    });

    describe('a group column that loses the row grouped column it showed the sort of', () => {
        const createPanelGrid = async () => {
            const api = await gridMgr.createGridAndWait(
                'g',
                {
                    columnDefs: [
                        { field: 'country', rowGroup: true, enableRowGroup: true, hide: true },
                        { field: 'year', rowGroup: true, enableRowGroup: true, hide: true },
                        { field: 'sport', enableRowGroup: true },
                    ],
                    rowGroupPanelShow: 'always',
                    rowData: [
                        { country: 'Ireland', year: 2000, sport: 'Rowing' },
                        { country: 'Spain', year: 2004, sport: 'Swimming' },
                    ],
                },
                { modules: [RowGroupingPanelModule] }
            );
            const gridDiv = TestGridsManager.getHTMLElement(api)!;
            const chip = (text: string) =>
                Array.from(gridDiv.querySelectorAll<HTMLElement>('.ag-column-drop-cell')).find((el) =>
                    el.textContent?.includes(text)
                )!;
            const clickChip = (text: string) => chip(text).click();
            const clickHeader = (colId: string, shiftKey = false) =>
                gridDiv
                    .querySelector(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`)!
                    .dispatchEvent(new MouseEvent('click', { shiftKey, bubbles: true, cancelable: true }));
            const sorts = () =>
                Object.fromEntries(
                    api.getColumnState().map(({ colId, sort, sortIndex }) => [colId, [sort ?? null, sortIndex ?? null]])
                );
            const shownSortOrders = () =>
                Array.from(gridDiv.querySelectorAll('.ag-header-cell .ag-sort-order')).filter(
                    (el) => !el.classList.contains('ag-hidden')
                );
            return { api, clickChip, clickHeader, sorts, shownSortOrders };
        };

        test('keeps no sort it derived, so the removed column is the only one sorted', async () => {
            const { api, clickChip, sorts, shownSortOrders } = await createPanelGrid();

            clickChip('Country');
            await waitFor(() => expect(api.getColumn('country')!.getSort()).toBe('asc'));

            api.setRowGroupColumns(['year']);

            await waitFor(() =>
                expect(sorts()).toEqual({
                    country: ['asc', 0],
                    year: [null, null],
                    sport: [null, null],
                    'ag-Grid-AutoColumn': [null, null],
                })
            );
            expect(shownSortOrders()).toEqual([]);
        });

        test('keeps no sort it derived when a second column was sorted with it', async () => {
            const { api, clickChip, clickHeader, sorts, shownSortOrders } = await createPanelGrid();

            clickChip('Country');
            await waitFor(() => expect(api.getColumn('country')!.getSort()).toBe('asc'));
            clickHeader('sport', true);
            await waitFor(() => expect(api.getColumn('sport')!.getSort()).toBe('asc'));

            api.setRowGroupColumns(['year']);

            await waitFor(() =>
                expect(sorts()).toEqual({
                    country: ['asc', 0],
                    year: [null, null],
                    sport: ['asc', 1],
                    'ag-Grid-AutoColumn': [null, null],
                })
            );
            expect(shownSortOrders().map((el) => el.textContent)).toEqual(['1', '2']);
        });

        test('keeps a sort given to the group column itself', async () => {
            const { api, clickHeader } = await createPanelGrid();

            clickHeader('ag-Grid-AutoColumn');
            await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('asc'));

            api.setRowGroupColumns(['year']);

            await waitFor(() => expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['year']));
            expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('asc');
            expect(api.getColumn('year')!.getSort()).toBe('asc');
        });
    });

    describe('a group column that regains a row grouped column whose sort it showed', () => {
        const createPanelGrid = async () => {
            const api = await gridMgr.createGridAndWait(
                'g',
                {
                    columnDefs: [
                        { field: 'country', rowGroup: true, enableRowGroup: true, hide: true },
                        { field: 'year', rowGroup: true, enableRowGroup: true, hide: true },
                        { field: 'sport', enableRowGroup: true },
                    ],
                    rowGroupPanelShow: 'always',
                    rowData: [
                        { country: 'Ireland', year: 2000, sport: 'Rowing' },
                        { country: 'Spain', year: 2004, sport: 'Swimming' },
                    ],
                },
                { modules: [RowGroupingPanelModule] }
            );
            const gridDiv = TestGridsManager.getHTMLElement(api)!;
            const chip = (text: string) =>
                Array.from(gridDiv.querySelectorAll<HTMLElement>('.ag-column-drop-cell')).find((el) =>
                    el.textContent?.includes(text)
                )!;
            const clickHeader = (colId: string, shiftKey = false) =>
                gridDiv
                    .querySelector(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`)!
                    .dispatchEvent(new MouseEvent('click', { shiftKey, bubbles: true, cancelable: true }));
            const sortOf = (colId: string) => api.getColumn(colId)!.getSort() ?? null;
            const groupSortOf = () => api.getColumnState().find((s) => s.colId === 'ag-Grid-AutoColumn')?.sort ?? null;
            return { api, chip, clickHeader, sortOf, groupSortOf };
        };

        const clicksGroupHeaderDescending = async (
            { api, clickHeader, sortOf, groupSortOf }: Awaited<ReturnType<typeof createPanelGrid>>,
            regroup: () => void
        ) => {
            regroup();
            await waitFor(() =>
                expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['country', 'year'])
            );
            clickHeader('ag-Grid-AutoColumn');
            await waitFor(() => expect(groupSortOf()).toBe('desc'));
            expect({ country: sortOf('country'), year: sortOf('year') }).toEqual({ country: 'desc', year: 'desc' });
        };

        test('a pill removal then adding the column back leaves the group column sorted', async () => {
            const grid = await createPanelGrid();
            grid.chip('Country').click();
            await waitFor(() => expect(grid.groupSortOf()).toBe('asc'));

            grid.chip('Country').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
            await waitFor(() => expect(grid.groupSortOf()).toBeNull());

            await clicksGroupHeaderDescending(grid, () => grid.api.setRowGroupColumns(['country', 'year']));
        });

        test('setRowGroupColumns without then with the column leaves the group column sorted', async () => {
            const grid = await createPanelGrid();
            grid.chip('Country').click();
            await waitFor(() => expect(grid.groupSortOf()).toBe('asc'));

            grid.api.setRowGroupColumns(['year']);
            await waitFor(() => expect(grid.groupSortOf()).toBeNull());

            await clicksGroupHeaderDescending(grid, () => grid.api.setRowGroupColumns(['country', 'year']));
        });

        test('the same with a second sort on another column', async () => {
            const grid = await createPanelGrid();
            grid.chip('Country').click();
            await waitFor(() => expect(grid.groupSortOf()).toBe('asc'));
            grid.clickHeader('sport', true);
            await waitFor(() => expect(grid.sortOf('sport')).toBe('asc'));

            grid.api.setRowGroupColumns(['year']);
            await waitFor(() => expect(grid.groupSortOf()).toBeNull());

            await clicksGroupHeaderDescending(grid, () => grid.api.setRowGroupColumns(['country', 'year']));
        });
    });

    describe('a header click on a group column showing a mixed sort', () => {
        test.each([
            { country: 'desc', year: 'asc' },
            { country: 'asc', year: 'desc' },
        ] as const)('starts at ascending for Country $country and Year $year', async (sorts) => {
            const api = await gridMgr.createGridAndWait('g', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true, sort: sorts.country },
                    { field: 'year', rowGroup: true, hide: true, sort: sorts.year },
                ],
                rowData: [
                    { country: 'Ireland', year: 2000 },
                    { country: 'Spain', year: 2004 },
                ],
            });
            const sortOf = (colId: string) => api.getColumn(colId)!.getSort() ?? null;

            TestGridsManager.getHTMLElement(api)!
                .querySelector('.ag-header-cell[col-id="ag-Grid-AutoColumn"] .ag-header-cell-label')!
                .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

            await waitFor(() =>
                expect({
                    group: sortOf('ag-Grid-AutoColumn'),
                    country: sortOf('country'),
                    year: sortOf('year'),
                }).toEqual({
                    group: 'asc',
                    country: 'asc',
                    year: 'asc',
                })
            );
        });
    });

    describe('sort with data changes', () => {
        test('sort order updates after setRowData', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'asc' }],
                rowData: [
                    { id: '1', a: 'c' },
                    { id: '2', a: 'a' },
                ],
                getRowId: (p) => p.data.id,
            });

            await new GridRows(api, 'initial').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a"
                └── LEAF id:1 a:"c"
            `);

            // New data — sort must apply to new rows
            api.setGridOption('rowData', [
                { id: '3', a: 'z' },
                { id: '4', a: 'b' },
            ]);

            await new GridRows(api, 'new data sorted').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:4 a:"b"
                └── LEAF id:3 a:"z"
            `);

            // Sort state unchanged
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);
        });

        test('sort order updates after transaction', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'asc' }],
                rowData: [
                    { id: '1', a: 'c' },
                    { id: '2', a: 'a' },
                ],
                getRowId: (p) => p.data.id,
            });

            api.applyTransaction({ add: [{ id: '3', a: 'b' }] });

            await new GridRows(api, 'after add').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a"
                ├── LEAF id:3 a:"b"
                └── LEAF id:1 a:"c"
            `);
        });
    });

    describe('sort model via API', () => {
        test('getColumnState reflects sort correctly', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
            });
            await new GridColumns(api, `getColumnState reflects sort correctly setup`).checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b "B" width:200
            `);
            await new GridRows(api, `getColumnState reflects sort correctly setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"z" b:"m"
                ├── LEAF id:1 a:"a" b:"x"
                └── LEAF id:2 a:"m" b:"a"
            `);

            api.applyColumnState({
                state: [
                    { colId: 'b', sort: 'desc', sortIndex: 0 },
                    { colId: 'a', sort: 'asc', sortIndex: 1 },
                ],
            });
            await new GridColumns(api, `getColumnState reflects sort correctly after applyColumnState`).checkColumns(
                `
                    CENTER
                    ├── a "A" width:200 sort:asc sortIndex:1
                    └── b "B" width:200 sort:desc sortIndex:0
                `
            );
            await new GridRows(api, `getColumnState reflects sort correctly after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a" b:"x"
                ├── LEAF id:0 a:"z" b:"m"
                └── LEAF id:2 a:"m" b:"a"
            `);

            const state = api.getColumnState();
            const aState = state.find((s) => s.colId === 'a')!;
            const bState = state.find((s) => s.colId === 'b')!;

            expect(aState.sort).toBe('asc');
            expect(aState.sortIndex).toBe(1);
            expect(bState.sort).toBe('desc');
            expect(bState.sortIndex).toBe(0);
        });

        test('resetColumnState clears sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a' }],
                rowData,
            });
            await new GridColumns(api, `resetColumnState clears sort setup`).checkColumns(`
                CENTER
                └── a "A" width:200
            `);
            await new GridRows(api, `resetColumnState clears sort setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"z"
                ├── LEAF id:1 a:"a"
                └── LEAF id:2 a:"m"
            `);

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await new GridColumns(api, `resetColumnState clears sort after applyColumnState`).checkColumns(`
                CENTER
                └── a "A" width:200 sort:asc
            `);
            await new GridRows(api, `resetColumnState clears sort after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a"
                ├── LEAF id:2 a:"m"
                └── LEAF id:0 a:"z"
            `);
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            api.resetColumnState();
            await new GridColumns(api, `resetColumnState clears sort after resetColumnState`).checkColumns(`
                CENTER
                └── a "A" width:200
            `);
            expect(getSortModel(api)).toEqual([]);
        });

        test('applyColumnState replaces previous sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
            });
            await new GridColumns(api, `applyColumnState replaces previous sort setup`).checkColumns(`
                CENTER
                ├── a "A" width:200
                └── b "B" width:200
            `);
            await new GridRows(api, `applyColumnState replaces previous sort setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"z" b:"m"
                ├── LEAF id:1 a:"a" b:"x"
                └── LEAF id:2 a:"m" b:"a"
            `);

            api.applyColumnState({
                state: [{ colId: 'a', sort: 'asc' }],
                defaultState: { sort: null },
            });
            await new GridColumns(api, `applyColumnState replaces previous sort after applyColumnState`).checkColumns(
                `
                    CENTER
                    ├── a "A" width:200 sort:asc
                    └── b "B" width:200
                `
            );
            await new GridRows(api, `applyColumnState replaces previous sort after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a" b:"x"
                ├── LEAF id:2 a:"m" b:"a"
                └── LEAF id:0 a:"z" b:"m"
            `);
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            api.applyColumnState({
                state: [{ colId: 'b', sort: 'desc' }],
                defaultState: { sort: null },
            });
            await new GridColumns(api, `applyColumnState replaces previous sort after applyColumnState #2`)
                .checkColumns(`
                    CENTER
                    ├── a "A" width:200
                    └── b "B" width:200 sort:desc
                `);
            await new GridRows(api, `applyColumnState replaces previous sort after applyColumnState #2`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a" b:"x"
                ├── LEAF id:0 a:"z" b:"m"
                └── LEAF id:2 a:"m" b:"a"
            `);
            expect(getSortModel(api)).toEqual([{ colId: 'b', sort: 'desc' }]);
        });

        test('after a comparator threw sorting the rows for an applyColumnState, the next call shows the sort in the header', async () => {
            let failing = true;
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    {
                        colId: 'a',
                        field: 'a',
                        comparator: (x: string, y: string) => {
                            if (failing) {
                                throw new Error('comparator failed on purpose');
                            }
                            return x.localeCompare(y);
                        },
                    },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
            });
            const header = TestGridsManager.getHTMLElement(api)!.querySelector('.ag-header-cell[col-id="a"]')!;
            expect(header.getAttribute('aria-sort')).toBe('none');

            expect(() => api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] })).toThrow(
                'comparator failed on purpose'
            );
            failing = false;
            api.setGridOption('rowData', [...rowData]);
            await asyncSetTimeout(0);

            expect({
                ariaSort: header.getAttribute('aria-sort'),
                visibleSortIcons: Array.from(header.querySelectorAll<HTMLElement>('.ag-sort-indicator-icon'))
                    .filter((el) => !el.classList.contains('ag-hidden'))
                    .map((el) => el.className),
                sortModel: getSortModel(api),
            }).toEqual({
                ariaSort: 'ascending',
                visibleSortIcons: ['ag-sort-indicator-icon ag-sort-ascending-icon'],
                sortModel: [{ colId: 'a', sort: 'asc' }],
            });
        });

        test('a comparator throwing in a sort applied with a column hidden throws to the caller, and the next call tells the column it was hidden once the layout is done', async () => {
            let failing = true;
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    {
                        colId: 'a',
                        field: 'a',
                        comparator: (x: string, y: string) => {
                            if (failing) {
                                throw new Error('comparator failed on purpose');
                            }
                            return x.localeCompare(y);
                        },
                    },
                    { colId: 'b', field: 'b' },
                    { colId: 'c', field: 'c' },
                ],
                rowData,
            });
            const gridEl = TestGridsManager.getHTMLElement(api)!;
            const headerOf = (colId: string) => gridEl.querySelector(`.ag-header-cell[col-id="${colId}"]`);
            expect(headerOf('b')).not.toBeNull();
            const seenByB: { headerOfBInDom: boolean }[] = [];
            api.getColumn('b')!.addEventListener('visibleChanged', () => {
                seenByB.push({ headerOfBInDom: headerOf('b') !== null });
            });

            expect(() =>
                api.applyColumnState({
                    state: [
                        { colId: 'a', sort: 'asc' },
                        { colId: 'b', hide: true },
                    ],
                })
            ).toThrow('comparator failed on purpose');
            failing = false;
            api.applyColumnState({ state: [{ colId: 'b', hide: false }] });
            await waitFor(() => expect(headerOf('b')).not.toBeNull());
            seenByB.length = 0;

            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'desc' },
                    { colId: 'b', hide: true },
                ],
            });

            expect({ seenByB, sortModel: getSortModel(api), headerOfB: headerOf('b') }).toEqual({
                seenByB: [{ headerOfBInDom: false }],
                sortModel: [{ colId: 'a', sort: 'desc' }],
                headerOfB: null,
            });
        });

        test('a comparator throwing in a sort applied with a column hidden still unticks it in the columns tool panel, and the next call shows the sort', async () => {
            let failing = true;
            const api = gridMgr.createGrid(
                'g',
                {
                    columnDefs: [
                        {
                            colId: 'a',
                            field: 'a',
                            comparator: (x: string, y: string) => {
                                if (failing) {
                                    throw new Error('comparator failed on purpose');
                                }
                                return x.localeCompare(y);
                            },
                        },
                        { colId: 'b', field: 'b' },
                        { colId: 'c', field: 'c' },
                    ],
                    rowData,
                    sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
                },
                { modules: [ColumnsToolPanelModule, SideBarModule] }
            );
            const gridEl = TestGridsManager.getHTMLElement(api)!;
            /** Each columns tool panel entry as `label=on|off`; happy-dom gives its virtual list no height. */
            const panel = () => {
                const viewport = gridEl.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport')!;
                Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
                viewport.dispatchEvent(new Event('scroll'));
                return Array.from(gridEl.querySelectorAll('.ag-column-select-column'), (entry) => {
                    const label = entry.querySelector('.ag-column-select-column-label')!.textContent;
                    return `${label}=${entry.querySelector<HTMLInputElement>('input')!.checked ? 'on' : 'off'}`;
                });
            };
            await waitFor(() => expect(panel()).toEqual(['A=on', 'B=on', 'C=on']));

            expect(() =>
                api.applyColumnState({
                    state: [
                        { colId: 'a', sort: 'asc' },
                        { colId: 'b', hide: true },
                    ],
                })
            ).toThrow('comparator failed on purpose');
            await waitFor(() => expect(panel()).toEqual(['A=on', 'B=off', 'C=on']));
            failing = false;
            api.setGridOption('rowData', [...rowData]);
            await asyncSetTimeout(0);

            const header = gridEl.querySelector('.ag-header-cell[col-id="a"]')!;
            expect({
                ariaSort: header.getAttribute('aria-sort'),
                visibleSortIcons: Array.from(header.querySelectorAll<HTMLElement>('.ag-sort-indicator-icon'))
                    .filter((el) => !el.classList.contains('ag-hidden'))
                    .map((el) => el.className),
                panel: panel(),
            }).toEqual({
                ariaSort: 'ascending',
                visibleSortIcons: ['ag-sort-indicator-icon ag-sort-ascending-icon'],
                panel: ['A=on', 'B=off', 'C=on'],
            });
        });

        test('a sort a column listener applies during a column update has sorted the rows when the API call starting the update returns', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                    { colId: 'c', field: 'c' },
                ],
                rowData: [
                    { id: '1', a: 'd', b: 'w', c: 1 },
                    { id: '2', a: 'b', b: 'x', c: 2 },
                    { id: '3', a: 'c', b: 'y', c: 3 },
                    { id: '4', a: 'a', b: 'z', c: 4 },
                ],
                getRowId: (p) => p.data.id,
            });
            await asyncSetTimeout(0);
            const gridEl = TestGridsManager.getHTMLElement(api)!;
            const displayedIds = () => {
                const ids: string[] = [];
                api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
                return ids;
            };
            const renderedIds = () =>
                Array.from(gridEl.querySelectorAll('.ag-row[row-id][row-index]'))
                    .sort((x, y) => Number(x.getAttribute('row-index')) - Number(y.getAttribute('row-index')))
                    .map((row) => row.getAttribute('row-id'));
            await waitFor(() => expect(renderedIds()).toEqual(['1', '2', '3', '4']));
            expect({ displayed: displayedIds(), rendered: renderedIds() }).toEqual({
                displayed: ['1', '2', '3', '4'],
                rendered: ['1', '2', '3', '4'],
            });

            let sortApplied = 0;
            api.getColumn('c')!.addEventListener('visibleChanged', () => {
                if (sortApplied++ === 0) {
                    api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
                }
            });

            api.setColumnsVisible(['c'], false);

            expect({
                listenerRuns: sortApplied,
                sortModel: getSortModel(api),
                displayed: displayedIds(),
                rendered: renderedIds(),
            }).toEqual({
                listenerRuns: 1,
                sortModel: [{ colId: 'a', sort: 'asc' }],
                displayed: ['4', '2', '3', '1'],
                rendered: ['4', '2', '3', '1'],
            });
        });

        test('applyColumnState setting a sort throws the error of a column comparator that throws sorting the rows', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    {
                        colId: 'a',
                        field: 'a',
                        comparator: () => {
                            throw new Error('comparator failed on purpose');
                        },
                    },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
            });
            const header = TestGridsManager.getHTMLElement(api)!.querySelector('.ag-header-cell[col-id="a"]')!;
            expect(header.getAttribute('aria-sort')).toBe('none');

            expect(() => api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] })).toThrow(
                'comparator failed on purpose'
            );
            await asyncSetTimeout(0);
        });
    });

    describe('sort with alwaysMultiSort', () => {
        test('alwaysMultiSort preserves existing sort when adding new sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                alwaysMultiSort: true,
            });

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);

            // Add sort on b — a should remain sorted
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 0 },
                    { colId: 'b', sort: 'desc', sortIndex: 1 },
                ],
            });

            expect(getSortModel(api)).toEqual([
                { colId: 'a', sort: 'asc' },
                { colId: 'b', sort: 'desc' },
            ]);

            await new GridColumns(api, 'alwaysMultiSort cols').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc sortIndex:0
                └── b "B" width:200 sort:desc sortIndex:1
            `);
        });
    });

    describe('getAllDisplayedColumns order after sort', () => {
        test('column display order is independent of sort order', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                    { colId: 'c', field: 'c' },
                ],
                rowData,
            });

            api.applyColumnState({
                state: [
                    { colId: 'c', sort: 'asc', sortIndex: 0 },
                    { colId: 'a', sort: 'desc', sortIndex: 1 },
                ],
            });

            // Column display order should not change
            const displayOrder = api.getAllDisplayedColumns().map((c: Column) => c.getColId());
            expect(displayOrder).toEqual(['a', 'b', 'c']);

            await new GridColumns(api, 'display order preserved').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:desc sortIndex:1
                ├── b "B" width:200
                └── c "C" width:200 sort:asc sortIndex:0
            `);
        });
    });

    describe('sorted columns without a sort index', () => {
        test('columns sorted without a sort index keep the priority their displayed order first gave when column state, new column definitions or a move reorder them; column state and grid state give it back, a later sort comes after it, and a reset giving it back raises no sortChanged', async () => {
            const columnDefs = (sort: 'sort' | 'initialSort', bFirst = false): ColDef[] => {
                const a: ColDef = { field: 'a', [sort]: 'asc' };
                const b: ColDef = { field: 'b', [sort]: 'asc' };
                return bFirst ? [b, a, { field: 'c' }] : [a, b, { field: 'c' }];
            };
            // sorting by c first or by b first gives other rows than a then b
            const rowData = [
                { id: 'a1b2', a: 1, b: 2, c: 3 },
                { id: 'a2b1', a: 2, b: 1, c: 2 },
                { id: 'a1b1', a: 1, b: 1, c: 4 },
                { id: 'a2b2', a: 2, b: 2, c: 1 },
            ];
            const options = (sort: 'sort' | 'initialSort' = 'sort'): GridOptions => ({
                columnDefs: columnDefs(sort),
                rowData,
                getRowId: (p) => p.data.id,
            });
            const read = (grid: GridApi) => {
                grid.refreshClientSideRowModel('sort');
                const rowIds: string[] = [];
                grid.forEachNodeAfterFilterAndSort((node) => rowIds.push(node.id!));
                return { rowIds, sortedColumns: getSortModel(grid).map((item) => item.colId) };
            };
            const aThenB = { rowIds: ['a1b1', 'a1b2', 'a2b1', 'a2b2'], sortedColumns: ['a', 'b'] };
            const api = gridMgr.createGrid('g', options());

            // premise: a then b before the column state
            expect(read(api)).toEqual(aThenB);

            api.applyColumnState({ state: [{ colId: 'b' }, { colId: 'a' }], applyOrder: true });
            expect(read(api)).toEqual(aThenB);

            const fromColumnState = gridMgr.createGrid('g2', options());
            fromColumnState.applyColumnState({ state: api.getColumnState(), applyOrder: true });
            const fromGridState = gridMgr.createGrid('g3', { ...options(), initialState: api.getState() });
            expect([read(fromColumnState), read(fromGridState)]).toEqual([aThenB, aThenB]);

            // a sort added later comes after a and b, in the grid state too
            api.applyColumnState({ state: [{ colId: 'c', sort: 'asc' }] });
            const withC = { rowIds: aThenB.rowIds, sortedColumns: ['a', 'b', 'c'] };
            expect(read(api)).toEqual(withC);
            expect(api.getState().sort?.sortModel.map((item) => item.colId)).toEqual(['a', 'b', 'c']);
            expect(read(gridMgr.createGrid('g4', { ...options(), initialState: api.getState() }))).toEqual(withC);

            // a reset gives back the priority of the column definitions, whatever the state gave since
            api.applyColumnState({
                state: [
                    { colId: 'b', sortIndex: 0 },
                    { colId: 'a', sortIndex: 1 },
                ],
            });
            expect(read(api).sortedColumns).toEqual(['b', 'a', 'c']);
            api.resetColumnState();
            expect(read(api)).toEqual(aThenB);

            // a reset after a move gives the same priority back, so raises no sortChanged
            api.moveColumns(['b'], 0);
            let sortChanged = 0;
            api.addEventListener('sortChanged', () => ++sortChanged);
            api.resetColumnState();
            await asyncSetTimeout(0);
            expect([read(api), sortChanged]).toEqual([aThenB, 0]);

            // a sort added after an index cleared on purpose comes after the cleared column: b, a, then c
            api.applyColumnState({ state: [{ colId: 'a', sortIndex: null }] });
            api.applyColumnState({ state: [{ colId: 'c', sort: 'asc' }] });
            api.onSortChanged();
            expect(read(api).rowIds).toEqual(['a1b1', 'a2b1', 'a1b2', 'a2b2']);

            for (const sort of ['sort', 'initialSort'] as const) {
                const redefined = gridMgr.createGrid(`redefined-${sort}`, options(sort));
                expect(read(redefined)).toEqual(aThenB);
                redefined.setGridOption('columnDefs', columnDefs(sort, true));
                expect([sort, read(redefined)]).toEqual([sort, aThenB]);
                redefined.moveColumns(['a'], 0);
                expect([sort, read(redefined)]).toEqual([sort, aThenB]);
            }
        });

        // row i holds bit 0, 1 and 2 of i in a, b and c, so sorting by a, then b, then c gives these ids
        const bitRows = Array.from({ length: 8 }, (_, i) => ({
            id: String(i),
            a: i & 1,
            b: (i >> 1) & 1,
            c: (i >> 2) & 1,
        }));
        const aThenBThenC = ['0', '4', '2', '6', '1', '5', '3', '7'];
        const sortedRowIds = (api: GridApi): string[] => {
            api.refreshClientSideRowModel('sort');
            const rowIds: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => rowIds.push(node.id!));
            return rowIds;
        };
        const stateSortColIds = (api: GridApi) => api.getState().sort?.sortModel.map((item) => item.colId);

        test('a sort added beside a cleared index keeps its priority when the columns move', () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ field: 'a', sort: 'asc', sortIndex: 0 }, { field: 'b' }, { field: 'c' }],
                rowData: bitRows,
                getRowId: (p) => p.data.id,
            });
            api.applyColumnState({
                state: [
                    { colId: 'a', sortIndex: null },
                    { colId: 'b', sort: 'asc' },
                    { colId: 'c', sort: 'asc' },
                ],
            });
            // no column keeps an index, so the displayed order a, b, c gives the priority
            expect([sortedRowIds(api), stateSortColIds(api)]).toEqual([aThenBThenC, ['a', 'b', 'c']]);

            api.moveColumns(['c'], 0);
            expect([sortedRowIds(api), stateSortColIds(api)]).toEqual([aThenBThenC, ['a', 'b', 'c']]);

            api.setGridOption('columnDefs', [
                { field: 'c', sort: 'asc' },
                { field: 'b', sort: 'asc' },
                { field: 'a', sort: 'asc' },
            ]);
            expect([sortedRowIds(api), stateSortColIds(api)]).toEqual([aThenBThenC, ['a', 'b', 'c']]);
        });

        test('the same column definitions given again keep the sort priority they gave at creation', () => {
            const columnDefs = (): ColDef[] => [
                { field: 'a', sort: 'asc', sortIndex: null },
                { field: 'b', sort: 'asc', sortIndex: null },
                { field: 'c' },
            ];
            const api = gridMgr.createGrid('g', {
                columnDefs: columnDefs(),
                rowData: bitRows,
                getRowId: (p) => p.data.id,
            });
            const sortIndexes = () => api.getColumnState().map((s) => `${s.colId}:${s.sortIndex}`);
            const created = ['a:0', 'b:1', 'c:null'];
            expect([sortedRowIds(api), sortIndexes()]).toEqual([aThenBThenC, created]);

            api.setGridOption('columnDefs', columnDefs());
            expect([sortedRowIds(api), sortIndexes()]).toEqual([aThenBThenC, created]);

            api.moveColumns(['b'], 0);
            expect([sortedRowIds(api), stateSortColIds(api)]).toEqual([aThenBThenC, ['a', 'b']]);
        });

        test('grid state lists every sorted column in the priority the rows sort by, an index cleared on purpose and one never set included', async () => {
            const rows = [
                { id: '1', a: 'x', b: 'p', c: 'k' },
                { id: '2', a: 'x', b: 'q', c: 'j' },
                { id: '3', a: 'y', b: 'p', c: 'j' },
            ];
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b', sort: 'desc', sortIndex: 1 },
                    { colId: 'c', field: 'c', sort: 'asc' },
                ],
                rowData: rows,
                getRowId: (p) => p.data.id,
            });
            // a cleared on purpose sorts after b and c, the indexed columns
            api.applyColumnState({ state: [{ colId: 'a', sortIndex: null }] });
            const bThenCThenA = ['b desc', 'c asc', 'a asc'];
            const read = (model: SortModelItem[] | undefined) => model?.map((item) => `${item.colId} ${item.sort}`);
            expect(read(api.getState().sort?.sortModel)).toEqual(bThenCThenA);

            // by hand: columns without an index follow the indexed ones in column order, overwriting none
            const byHand = convertColumnState([
                { colId: 'a', sort: 'asc', sortIndex: null, rowGroup: true },
                { colId: 'b', sort: 'desc', sortIndex: 1 },
                { colId: 'c', sort: 'asc', rowGroup: true },
            ]);
            expect([read(byHand.sort?.sortModel), byHand.rowGroup?.groupColIds]).toEqual([
                ['b desc', 'a asc', 'c asc'],
                ['a', 'c'],
            ]);
        });

        test('columns sorted without a sort index keep their priority after a move, when another column sort change re-sorts the rows', async () => {
            const rows = [
                { id: '1', a: 'x', b: 'b' },
                { id: '2', a: 'x', b: 'a' },
                { id: '3', a: 'a', b: 'z' },
            ];
            const moved = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b', sort: 'asc' },
                    { colId: 'c', field: 'id', sort: 'asc' },
                ],
                rowData: rows,
                getRowId: (p) => p.data.id,
            });
            // Rows sorted by a, then b, with b moved before a.
            const aThenB = `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 b:"z" a:"a" c:"3"
                ├── LEAF id:2 b:"a" a:"x" c:"2"
                └── LEAF id:1 b:"b" a:"x" c:"1"
            `;

            moved.moveColumns(['b'], 0);
            moved.applyColumnState({ state: [{ colId: 'c', sort: null }] });
            await asyncSetTimeout(0);
            await new GridRows(moved, 'moveColumns, then a sort cleared on another column').check(aThenB);
        });

        const rowIdsAfterSort = (api: GridApi): string[] => {
            api.refreshClientSideRowModel('sort');
            const rowIds: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => rowIds.push(node.id!));
            return rowIds;
        };

        test('columns sorted after their unsorted column state is applied back, or after a header click removed their sort, keep the priority they were first given when moved', () => {
            const rows = [
                { id: 'a1c2', a: 1, b: 0, c: 2 },
                { id: 'a2c1', a: 2, b: 0, c: 1 },
            ];
            const aThenC = ['a1c2', 'a2c1'];
            const sortThenMove = (api: GridApi) => {
                api.applyColumnState({
                    state: [
                        { colId: 'a', sort: 'asc' },
                        { colId: 'c', sort: 'asc' },
                    ],
                });
                const sorted = rowIdsAfterSort(api);
                api.moveColumns(['c'], 0);
                api.onSortChanged();
                return [sorted, rowIdsAfterSort(api)];
            };

            const roundTrip = gridMgr.createGrid('round-trip', {
                columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
                rowData: rows,
                getRowId: (p) => p.data.id,
            });
            roundTrip.applyColumnState({ state: roundTrip.getColumnState() });
            expect(sortThenMove(roundTrip)).toEqual([aThenC, aThenC]);

            const unsorted = gridMgr.createGrid('header-unsort', {
                columnDefs: [{ field: 'a', sort: 'asc' }, { field: 'b' }, { field: 'c' }],
                rowData: rows,
                getRowId: (p) => p.data.id,
            });
            const label = TestGridsManager.getHTMLElement(unsorted)!.querySelector<HTMLElement>(
                '.ag-header-cell[col-id="a"] .ag-header-cell-label'
            )!;
            label.dispatchEvent(new MouseEvent('click', { bubbles: true })); // asc to desc
            label.dispatchEvent(new MouseEvent('click', { bubbles: true })); // desc to none
            expect(unsorted.getColumnState().map((s) => s.sort)).toEqual([null, null, null]);
            expect(sortThenMove(unsorted)).toEqual([aThenC, aThenC]);
        });

        test('a column whose sort column state removes and gives back ranks after the columns still sorted, also when moved, whether the grid or the application gave its priority', () => {
            const rows = [
                { id: 'a1b2', a: 1, b: 2 },
                { id: 'a2b1', a: 2, b: 1 },
            ];
            const bThenA = ['a2b1', 'a1b2'];
            const defs: [string, ColDef[]][] = [
                [
                    'grid',
                    [
                        { field: 'a', sort: 'asc' },
                        { field: 'b', sort: 'asc' },
                    ],
                ],
                [
                    'application',
                    [
                        { field: 'a', sort: 'asc', sortIndex: 0 },
                        { field: 'b', sort: 'asc', sortIndex: 1 },
                    ],
                ],
            ];
            for (const [givenBy, columnDefs] of defs) {
                const api = gridMgr.createGrid(givenBy, { columnDefs, rowData: rows, getRowId: (p) => p.data.id });
                const before = rowIdsAfterSort(api);
                api.applyColumnState({ state: [{ colId: 'a', sort: null }] });
                api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
                const sortedAgain = rowIdsAfterSort(api);
                api.moveColumns(['b'], 0);
                api.onSortChanged();
                expect([givenBy, before, sortedAgain, rowIdsAfterSort(api)]).toEqual([
                    givenBy,
                    ['a1b2', 'a2b1'],
                    bThenA,
                    bThenA,
                ]);
            }
        });

        test('the priority of columns sorted without a sort index is read back the same from the first read, before any row is sorted, and giving it back raises no sortChanged', async () => {
            // no rows, every column hidden and no other module: nothing reads the sort before the first read
            const lazyGridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule] });
            onTestFinished(() => lazyGridMgr.reset());
            const columnDefs = (): ColDef[] => [
                { field: 'a', sort: 'asc', hide: true },
                { field: 'b', sort: 'desc', hide: true },
                { field: 'c', hide: true },
            ];
            const readers: [string, (api: GridApi) => string[]][] = [
                [
                    'getColumnState',
                    (api) =>
                        api
                            .getColumnState()
                            .filter((s) => s.sort)
                            .map((s) => `${s.colId}:${s.sortIndex}`),
                ],
                [
                    'getColumnDefs',
                    (api) =>
                        api
                            .getColumnDefs()!
                            .filter((def): def is ColDef => 'field' in def && !!def.sort)
                            .map((def) => `${def.field}:${def.sortIndex}`),
                ],
                [
                    'getSortIndex',
                    (api) => ['a', 'b'].map((colId) => `${colId}:${api.getColumn(colId)!.getSortIndex()}`),
                ],
            ];
            for (const [reader, read] of readers) {
                const api = lazyGridMgr.createGrid(reader, { columnDefs: columnDefs() });
                const first = read(api);
                api.setGridOption('rowData', rowData);
                expect([reader, first, read(api)]).toEqual([reader, ['a:0', 'b:1'], ['a:0', 'b:1']]);
            }

            const sortChanged: string[] = [];
            const api = lazyGridMgr.createGrid('apply', {
                columnDefs: columnDefs(),
                onSortChanged: (e) => sortChanged.push((e.columns ?? []).map((c) => c.getColId()).join()),
            });
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc' },
                    { colId: 'b', sort: 'desc' },
                ],
            });
            // positive control on the same listener: a direction change raises one
            api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
            await asyncSetTimeout(0);
            expect(sortChanged).toEqual(['a']);
        });

        test('columns sorted without a sort index keep their priority when moved after the data types inferred from rows given later set their column types', () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { field: 'a', sort: 'asc' },
                    { field: 'b', sort: 'asc' },
                ],
                columnTypes: { numberColumn: {} },
                dataTypeDefinitions: {
                    number: { baseDataType: 'number', extendsDataType: 'number', columnTypes: 'numberColumn' },
                },
                getRowId: (p) => p.data.id,
            });
            api.setGridOption('rowData', [
                { id: 'a1b2', a: 1, b: 2 },
                { id: 'a2b1', a: 2, b: 1 },
            ]);
            const inferred = rowIdsAfterSort(api);
            api.moveColumns(['b'], 0);
            api.onSortChanged();
            expect([inferred, rowIdsAfterSort(api)]).toEqual([
                ['a1b2', 'a2b1'],
                ['a1b2', 'a2b1'],
            ]);
        });

        test('a reset gives a column defined with a null sortIndex and an initialSortIndex the priority it had when created', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { field: 'b', sort: 'asc' },
                    { field: 'a', sort: 'asc', sortIndex: null, initialSortIndex: 0 },
                ],
                rowData: [
                    { id: 'a1b2', a: 1, b: 2 },
                    { id: 'a2b1', a: 2, b: 1 },
                ],
                getRowId: (p) => p.data.id,
            });
            const created = rowIdsAfterSort(api);
            api.applyColumnState({ state: [{ colId: 'a', sortIndex: 5 }] });
            await asyncSetTimeout(0);
            const updatedKeys: string[] = [];
            api.getColumn('a')!.addEventListener('columnStateUpdated', (e) => {
                if ('key' in e) {
                    updatedKeys.push(String(e.key));
                }
            });
            api.resetColumnState();
            expect([created, rowIdsAfterSort(api)]).toEqual([
                ['a2b1', 'a1b2'],
                ['a2b1', 'a1b2'],
            ]);
            // the reset replaced a's index 5 by the one its definition gives, so a column state update names it
            await asyncSetTimeout(0);
            expect(updatedKeys).toContain('sortIndex');
        });

        test('a header click reports in columnStateUpdated the sortIndex of every column it gives a priority, and none for a column whose sort is removed before an event reported its index', () => {
            const sortIndexUpdates: string[] = [];
            let gridCount = 0;
            const createGrid = (columnDefs: ColDef[]) => {
                const api = gridMgr.createGrid(`g${++gridCount}`, {
                    columnDefs: [...columnDefs, { field: 'd' }],
                    rowData: bitRows,
                    getRowId: (p) => p.data.id,
                });
                for (const column of api.getColumns()!) {
                    column.addEventListener('columnStateUpdated', (event: ColumnStateUpdatedEvent) => {
                        if (event.key === 'sortIndex') {
                            sortIndexUpdates.push(column.getColId());
                        }
                    });
                }
                return api;
            };
            const updatedBy = (action: () => void) => {
                sortIndexUpdates.length = 0;
                action();
                return sortIndexUpdates.slice();
            };
            const click = (api: GridApi, colId: string, shiftKey: boolean) => () => {
                const root = TestGridsManager.getHTMLElement(api);
                const label = root?.querySelector<HTMLElement>(
                    `.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`
                );
                label!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey }));
            };
            const aSorted = (): ColDef[] => [{ field: 'a', sort: 'asc' }, { field: 'b' }, { field: 'c' }];
            const aAndBSorted = (): ColDef[] => [
                { field: 'a', sort: 'asc' },
                { field: 'b', sort: 'asc' },
                { field: 'c' },
            ];

            const oneSorted = createGrid(aSorted());
            const twoSorted = createGrid(aAndBSorted());
            const twoCleared = createGrid(aAndBSorted());
            const twoClearedByState = createGrid(aAndBSorted());
            const twoIndexed = createGrid([
                { field: 'a', sort: 'asc', sortIndex: 0 },
                { field: 'b', sort: 'asc', sortIndex: 1 },
                { field: 'c' },
            ]);
            expect({
                shiftClickBesideOne: updatedBy(click(oneSorted, 'b', true)),
                shiftClickAfterThat: updatedBy(click(oneSorted, 'c', true)),
                shiftClickBesideTwo: updatedBy(click(twoSorted, 'c', true)),
                clickReplacingTwo: updatedBy(click(twoCleared, 'c', false)),
                stateRemovingTwo: updatedBy(() => twoClearedByState.applyColumnState({ defaultState: { sort: null } })),
                shiftClickBesideTwoIndexed: updatedBy(click(twoIndexed, 'c', true)),
            }).toEqual({
                shiftClickBesideOne: ['a', 'b'],
                shiftClickAfterThat: ['c'],
                shiftClickBesideTwo: ['a', 'b', 'c'],
                clickReplacingTwo: ['c'],
                stateRemovingTwo: [],
                shiftClickBesideTwoIndexed: ['c'],
            });
            expect([oneSorted, twoSorted, twoIndexed].map(stateSortColIds)).toEqual([
                ['a', 'b', 'c'],
                ['a', 'b', 'c'],
                ['a', 'b', 'c'],
            ]);
        });
    });

    describe('post-sort row metadata', () => {
        test('flat SortStage: postSortRows reorder is reflected in the displayed order', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'asc' }],
                rowData: [
                    { id: '1', a: 'a' },
                    { id: '2', a: 'b' },
                    { id: '3', a: 'c' },
                ],
                getRowId: (p) => p.data.id,
                postSortRows: (params) => {
                    params.nodes.reverse();
                },
            });

            await new GridRows(api, 'displayed order is post-mutation').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"c"
                ├── LEAF id:2 a:"b"
                └── LEAF id:1 a:"a"
            `);
        });

        test('childrenAfterSort reflects the sorted order on a flat CSRM', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'desc' }],
                rowData: [
                    { id: '1', a: 'a' },
                    { id: '2', a: 'b' },
                    { id: '3', a: 'c' },
                ],
                getRowId: (p) => p.data.id,
            });

            // Sorted desc, expected order is [c, b, a] → ids [3, 2, 1].
            await new GridRows(api, 'sort desc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"c"
                ├── LEAF id:2 a:"b"
                └── LEAF id:1 a:"a"
            `);

            const root = api.getRowNode('1')!.parent!;
            expect(root.childrenAfterSort!.map((n) => n.id)).toEqual(['3', '2', '1']);

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await new GridRows(api, 'sort asc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a"
                ├── LEAF id:2 a:"b"
                └── LEAF id:3 a:"c"
            `);

            expect(root.childrenAfterSort!.map((n) => n.id)).toEqual(['1', '2', '3']);
        });

        test('flat SortStage: reused-array postSortRows mutation does not corrupt the structural baseline', async () => {
            // Flat-path mirror of the GroupSortStage baseline-integrity test. The reverse=false
            // refresh is the load-bearing assertion — structural order is only restorable if
            // _reuseArrayIfEqual is by-position AND prevSort/childrenAfterAggFilter are distinct refs.
            let reverse = false;
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a' }],
                rowData: [
                    { id: '1', a: 'a' },
                    { id: '2', a: 'b' },
                    { id: '3', a: 'c' },
                ],
                getRowId: (p) => p.data.id,
                postSortRows: (params) => {
                    if (reverse) {
                        params.nodes.reverse();
                    }
                },
            });

            // Initial: postSortRows is a no-op, structural order.
            await new GridRows(api, 'flat baseline: structural order').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a"
                ├── LEAF id:2 a:"b"
                └── LEAF id:3 a:"c"
            `);

            // Refresh with reverse=true. _reuseArrayIfEqual returns prevSort by reference and
            // postSortRows mutates that array in place — childrenAfterSort flips.
            reverse = true;
            api.refreshClientSideRowModel('sort');
            await new GridRows(api, 'flat baseline: postSortRows reverses').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"c"
                ├── LEAF id:2 a:"b"
                └── LEAF id:1 a:"a"
            `);

            // Refresh with reverse=false. Structural order returns. If the baseline had been
            // corrupted by the previous mutation, the structural order could not be restored here.
            reverse = false;
            api.refreshClientSideRowModel('sort');
            await new GridRows(api, 'flat baseline: structural order restored').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"a"
                ├── LEAF id:2 a:"b"
                └── LEAF id:3 a:"c"
            `);
        });
    });

    describe('postSortRows callback', () => {
        test('postSortRows reorders rows after sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'asc' }],
                rowData: [
                    { id: '1', a: 'c' },
                    { id: '2', a: 'a' },
                    { id: '3', a: 'b' },
                ],
                getRowId: (p) => p.data.id,
                postSortRows: (params) => {
                    // Move 'b' to the top regardless of sort
                    const bIdx = params.nodes.findIndex((n) => n.data?.a === 'b');
                    if (bIdx > 0) {
                        const [bNode] = params.nodes.splice(bIdx, 1);
                        params.nodes.unshift(bNode);
                    }
                },
            });

            await new GridRows(api, 'postSortRows applied').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 a:"b"
                ├── LEAF id:2 a:"a"
                └── LEAF id:1 a:"c"
            `);
        });
    });

    describe('sortChanged event dispatch on sort clear', () => {
        test('clearing already-cleared columns does not dispatch spurious column-level sortChanged events', async () => {
            // `clearSortBarTheseColumns` walks every column on single-sort. Columns whose sort
            // doesn't actually change (already cleared) must not trigger column-level events —
            // suppressed by the `_areSortDefsEqual` check in `setColSort`. Verify by attaching
            // listeners to the columns themselves, not just the grid-level event.
            const gridListener = vitest.fn();
            const colAListener = vitest.fn();
            const colBListener = vitest.fn();
            const colCListener = vitest.fn();
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                    { colId: 'c', field: 'c' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });
            const colA = api.getColumn('a')!;
            const colB = api.getColumn('b')!;
            const colC = api.getColumn('c')!;
            api.addEventListener('sortChanged', gridListener);
            colA.addEventListener('sortChanged', colAListener);
            colB.addEventListener('sortChanged', colBListener);
            colC.addEventListener('sortChanged', colCListener);

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await asyncSetTimeout(0);
            // Setting 'a' fires column-level on 'a' only, plus one grid-level.
            expect(gridListener).toHaveBeenCalledTimes(1);
            expect(colAListener).toHaveBeenCalledTimes(1);
            expect(colBListener).not.toHaveBeenCalled();
            expect(colCListener).not.toHaveBeenCalled();
            await new GridRows(api, "after sort 'a' asc: rows ordered by a").check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x" c:1
                ├── LEAF id:3 a:"m" b:"a" c:9
                └── LEAF id:1 a:"z" b:"m" c:5
            `);
            await new GridColumns(api, "col state: only 'a' sorted asc").checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc
                ├── b "B" width:200
                └── c "C" width:200
            `);
            gridListener.mockClear();
            colAListener.mockClear();

            // 'a' clears, 'b' sets, 'c' stays unsorted — one grid-level event, column-level
            // on 'a' (cleared) and 'b' (set), nothing on 'c' (already cleared, no-op).
            api.applyColumnState({
                state: [{ colId: 'b', sort: 'desc' }],
                defaultState: { sort: null },
            });
            await asyncSetTimeout(0);
            expect(gridListener).toHaveBeenCalledTimes(1);
            expect(colAListener).toHaveBeenCalledTimes(1);
            expect(colBListener).toHaveBeenCalledTimes(1);
            expect(colCListener).not.toHaveBeenCalled();
            await new GridRows(api, "after sort 'b' desc: rows ordered by b descending").check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x" c:1
                ├── LEAF id:1 a:"z" b:"m" c:5
                └── LEAF id:3 a:"m" b:"a" c:9
            `);
            await new GridColumns(api, "col state: 'a' cleared, 'b' desc, 'c' unchanged").checkColumns(`
                CENTER
                ├── a "A" width:200
                ├── b "B" width:200 sort:desc
                └── c "C" width:200
            `);
            gridListener.mockClear();
            colAListener.mockClear();
            colBListener.mockClear();

            // Clear all — only 'b' was sorted, only 'b' fires column-level.
            api.applyColumnState({ defaultState: { sort: null } });
            await asyncSetTimeout(0);
            expect(gridListener).toHaveBeenCalledTimes(1);
            expect(colAListener).not.toHaveBeenCalled();
            expect(colBListener).toHaveBeenCalledTimes(1);
            expect(colCListener).not.toHaveBeenCalled();
            await new GridRows(api, 'after clear all: rows back in insertion order').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z" b:"m" c:5
                ├── LEAF id:2 a:"a" b:"x" c:1
                └── LEAF id:3 a:"m" b:"a" c:9
            `);
            await new GridColumns(api, 'col state: all sorts cleared').checkColumns(`
                CENTER
                ├── a "A" width:200
                ├── b "B" width:200
                └── c "C" width:200
            `);
            gridListener.mockClear();
            colBListener.mockClear();

            // No-op clear: nothing was sorted, nothing transitions. The load-bearing assertion
            // is that NO events fire at all — neither column-level nor grid-level — because
            // every column was already cleared. Events are async, so `await asyncSetTimeout(0)`
            // flushes the dispatch queue before counting.
            api.applyColumnState({ defaultState: { sort: null } });
            await asyncSetTimeout(0);
            expect(gridListener).not.toHaveBeenCalled();
            expect(colAListener).not.toHaveBeenCalled();
            expect(colBListener).not.toHaveBeenCalled();
            expect(colCListener).not.toHaveBeenCalled();
            await new GridRows(api, 'after no-op clear: rows still in insertion order').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z" b:"m" c:5
                ├── LEAF id:2 a:"a" b:"x" c:1
                └── LEAF id:3 a:"m" b:"a" c:9
            `);
            await new GridColumns(api, 'col state: still all unsorted after no-op').checkColumns(`
                CENTER
                ├── a "A" width:200
                ├── b "B" width:200
                └── c "C" width:200
            `);
        });
    });

    describe('suppressMultiSort', () => {
        test('suppressMultiSort only allows single column sort via applyColumnState', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
                suppressMultiSort: true,
            });

            // Apply multi-sort via state — both columns get sort set
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc', sortIndex: 0 },
                    { colId: 'b', sort: 'desc', sortIndex: 1 },
                ],
            });

            // Both columns have sort in state (applyColumnState always applies)
            const stateA = api.getColumnState().find((s) => s.colId === 'a')!;
            const stateB = api.getColumnState().find((s) => s.colId === 'b')!;
            expect(stateA.sort).toBe('asc');
            expect(stateB.sort).toBe('desc');

            // Rows should be sorted by both (applyColumnState is not constrained by suppressMultiSort)
            await new GridRows(api, 'multi via state').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);

            await new GridColumns(api, 'suppressMultiSort cols').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc sortIndex:0
                └── b "B" width:200 sort:desc sortIndex:1
            `);
        });
    });

    describe('defaultColDef sort', () => {
        test('defaultColDef.sort applies to all columns', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a' }],
                rowData,
                getRowId: (p) => p.data.id,
                defaultColDef: { sort: 'desc' },
            });

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'desc' }]);

            await new GridRows(api, 'default desc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"z"
                ├── LEAF id:3 a:"m"
                └── LEAF id:2 a:"a"
            `);

            await new GridColumns(api, 'defaultColDef sort').checkColumns(`
                CENTER
                └── a "A" width:200 sort:desc
            `);
        });

        test('colDef.sort overrides defaultColDef.sort', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
                defaultColDef: { sort: 'desc' },
            });

            // a overrides to asc, b uses default desc
            await new GridRows(api, 'override + default').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a" b:"x"
                ├── LEAF id:3 a:"m" b:"a"
                └── LEAF id:1 a:"z" b:"m"
            `);

            await new GridColumns(api, 'override + default cols').checkColumns(`
                CENTER
                ├── a "A" width:200 sort:asc sortIndex:0
                └── b "B" width:200 sort:desc sortIndex:1
            `);
        });
    });

    describe('sort of a custom object data type', () => {
        test('a column sorts by the valueFormatter of its object data type, and by the new one once redefined to another', () => {
            const dataTypeDefinitions = {
                byName: {
                    baseDataType: 'object' as const,
                    extendsDataType: 'object' as const,
                    valueFormatter: (params: { value: { name: string; age: number } | null }) =>
                        params.value?.name ?? '',
                },
                byAge: {
                    baseDataType: 'object' as const,
                    extendsDataType: 'object' as const,
                    valueFormatter: (params: { value: { name: string; age: number } | null }) =>
                        String(params.value?.age ?? ''),
                },
            };
            const columnDefs = (cellDataType: string) => [
                { colId: 'o', field: 'o', cellDataType, sort: 'asc' as const },
            ];
            const api = gridMgr.createGrid('g', {
                columnDefs: columnDefs('byName'),
                dataTypeDefinitions,
                rowData: [
                    { id: '1', o: { name: 'b', age: 1 } },
                    { id: '2', o: { name: 'a', age: 3 } },
                    { id: '3', o: { name: 'c', age: 2 } },
                ],
                getRowId: (p) => p.data.id,
            });
            const rowIds = () => {
                const ids: string[] = [];
                api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
                return ids;
            };
            expect(rowIds()).toEqual(['2', '1', '3']);

            api.setGridOption('columnDefs', columnDefs('byAge'));

            expect(rowIds()).toEqual(['1', '3', '2']);
        });
    });

    describe('sort after row update', () => {
        test('updating a sorted field reorders the row', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'asc' }],
                rowData: [
                    { id: '1', a: 'b' },
                    { id: '2', a: 'a' },
                    { id: '3', a: 'c' },
                ],
                getRowId: (p) => p.data.id,
            });

            await new GridRows(api, 'initial asc').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a"
                ├── LEAF id:1 a:"b"
                └── LEAF id:3 a:"c"
            `);

            // Update row 2's value so it moves to the end
            api.applyTransaction({ update: [{ id: '2', a: 'z' }] });

            await new GridRows(api, 'after update').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 a:"b"
                ├── LEAF id:3 a:"c"
                └── LEAF id:2 a:"z"
            `);

            await new GridColumns(api, 'sort unchanged after update').checkColumns(`
                CENTER
                └── a "A" width:200 sort:asc
            `);
        });

        test('removing a row preserves sort on remaining rows', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'a', field: 'a', sort: 'asc' }],
                rowData: [
                    { id: '1', a: 'c' },
                    { id: '2', a: 'a' },
                    { id: '3', a: 'b' },
                ],
                getRowId: (p) => p.data.id,
            });

            api.applyTransaction({ remove: [{ id: '3' }] });

            await new GridRows(api, 'after remove').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 a:"a"
                └── LEAF id:1 a:"c"
            `);

            expect(getSortModel(api)).toEqual([{ colId: 'a', sort: 'asc' }]);
        });
    });

    describe('sort type availability and ordering (getAvailableSortTypes / getSortingOrder)', () => {
        const signedRowData = [
            { id: '1', n: -3 },
            { id: '2', n: 2 },
            { id: '3', n: -1 },
        ];

        function rowOrder(api: GridApi): string[] {
            const ids: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
            return ids;
        }

        function visibleSortIcons(api: GridApi, colId: string): string[] {
            const root = TestGridsManager.getHTMLElement(api);
            const header = root?.querySelector(`.ag-header-cell[col-id="${colId}"]`);
            const icons = Array.from(header?.querySelectorAll<HTMLElement>('.ag-sort-indicator-icon') ?? []);
            return icons
                .filter((el) => !el.classList.contains('ag-hidden'))
                .map(
                    (el) =>
                        Array.from(el.classList).find(
                            (c) => c.startsWith('ag-sort-') && c.endsWith('-icon') && c !== 'ag-sort-indicator-icon'
                        ) ?? ''
                )
                .filter(Boolean);
        }

        function clickHeader(api: GridApi, colId: string): void {
            const root = TestGridsManager.getHTMLElement(api);
            const label = root?.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`);
            label?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }

        const menuGridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnMenuModule],
        });

        async function clickMenuOption(name: string): Promise<void> {
            const option = await waitFor(() => {
                const text = Array.from(document.querySelectorAll<HTMLElement>('.ag-menu-option-text')).find(
                    (el) => el.textContent?.trim() === name
                );
                const menuOption = text?.closest<HTMLElement>('.ag-menu-option');
                expect(menuOption).toBeTruthy();
                return menuOption!;
            });
            option.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }

        afterEach(() => {
            menuGridMgr.reset();
        });

        test('default sort orders by signed value and shows the default direction icon', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n' }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc' }] });
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '3', '2']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);

            api.applyColumnState({ state: [{ colId: 'n', sort: 'desc' }] });
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['2', '3', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:desc
            `);
        });

        test('absolute sort applied to a column that does not declare it orders by magnitude and shows the absolute icon', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n' }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200
            `);

            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc', sortType: 'absolute' }] });
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);
        });

        test('absolute sort applied via applyColumnState that is not in the provided sortingOrder orders by magnitude and shows the absolute icon', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            // The provided sortingOrder declares only the default asc/desc entries; the applied
            // absolute sort matches no item in it, yet the icon still reflects the applied sort.
            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc', sortType: 'absolute' }] });
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);
        });

        test('absolute sort declared via initialSort: applied on init, orders by magnitude and shows the absolute icon', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', initialSort: { type: 'absolute', direction: 'asc' } as any }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });
            await asyncSetTimeout(0);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);
            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);

            const state = api.getColumnState().find((s) => s.colId === 'n')!;
            expect(state.sort).toBe('asc');
            expect(state.sortType).toBe('absolute');
        });

        test('the absolute icon shows for an applied absolute sort before and after an explicit absolute sortingOrder is configured', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n' }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            // Plain column: absolute not declared -> absolute sort runs and shows the absolute icon.
            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc', sortType: 'absolute' }] });
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);

            api.setGridOption('columnDefs', [
                {
                    colId: 'n',
                    field: 'n',
                    sortingOrder: [
                        { type: 'absolute', direction: 'asc' },
                        { type: 'absolute', direction: 'desc' },
                        null,
                    ] as any,
                },
            ]);
            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc', sortType: 'absolute' }] });
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);
        });

        test('absolute sort declared via colDef.sort (not initialSort): applied on init with the absolute icon', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sort: { type: 'absolute', direction: 'asc' } as any }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });
            await asyncSetTimeout(0);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc
            `);
            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
        });

        test('header click cycles through a custom sortingOrder (the real getSortingOrder / getNextSortDirection path)', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['desc', 'asc'] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200
            `);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['2', '3', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:desc sortIndex:0
            `);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '3', '2']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc sortIndex:0
            `);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['2', '3', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:desc sortIndex:0
            `);
        });

        test('header click cycles through a custom absolute sortingOrder: abs-asc -> abs-desc -> none', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    {
                        colId: 'n',
                        field: 'n',
                        sortingOrder: [
                            { type: 'absolute', direction: 'asc' },
                            { type: 'absolute', direction: 'desc' },
                            null,
                        ] as any,
                    },
                ],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['3', '2', '1']); // magnitude ascending
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
            expect(api.getColumnState().find((s) => s.colId === 'n')?.sortType).toBe('absolute');
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc sortIndex:0
            `);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '2', '3']); // magnitude descending
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-descending-icon']);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:desc sortIndex:0
            `);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '2', '3']);
            expect(getSortModel(api)).toEqual([]);
            expect(visibleSortIcons(api, 'n')).toEqual([]);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200
            `);
        });

        test('header click visits every entry of a sortingOrder containing a repeated entry: asc -> desc -> asc -> none', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '3', '2']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['2', '3', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);

            // third entry is a repeat of the first: it must be visited at its own position
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '3', '2']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);

            // fourth entry (null) must be reachable - the user can clear the sort by clicking again
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '2', '3']);
            expect(getSortModel(api)).toEqual([]);
            expect(visibleSortIcons(api, 'n')).toEqual([]);
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200
            `);
        });

        test('header click wraps back to the first entry after a sortingOrder with a repeated entry', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            for (let i = 0; i < 4; ++i) {
                clickHeader(api, 'n');
                await asyncSetTimeout(0);
            }
            expect(getSortModel(api)).toEqual([]);

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '3', '2']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);
        });

        test('applyColumnState resets the cycle so the next header click continues from the first matching entry', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            for (let i = 0; i < 3; ++i) {
                clickHeader(api, 'n');
                await asyncSetTimeout(0);
            }
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);

            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc' }] });
            await asyncSetTimeout(0);

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['2', '3', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);
        });

        test('a colDef change resets the cycle so the next header click continues from the first matching entry', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            // Three clicks land on the repeated 'asc' at index 2, so the cycle position is 2.
            for (let i = 0; i < 3; ++i) {
                clickHeader(api, 'n');
                await asyncSetTimeout(0);
            }
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);

            // A new sortingOrder in which index 2 is still 'asc' - only a reset makes the next click
            // resolve to index 0 and advance to 'desc'; a retained position would wrap back to 'asc'.
            api.setGridOption('columnDefs', [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc'] }]);
            await asyncSetTimeout(0);

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);
        });

        test('a header click after a sort that matches no sortingOrder entry restarts at the first entry', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'n', sort: 'asc', sortType: 'absolute' }] });
            await asyncSetTimeout(0);

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(rowOrder(api)).toEqual(['1', '3', '2']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);
        });

        test('getNextSortDirection reports what the next header click will apply at a repeated entry', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            // Three clicks land on the repeated 'asc' at index 2, so the next entry is the trailing null.
            for (let i = 0; i < 3; ++i) {
                clickHeader(api, 'n');
                await asyncSetTimeout(0);
            }

            const column = api.getColumn('n') as any;
            expect(column.beans.sortSvc.getNextSortDirection(column)).toEqual({ direction: null, type: 'default' });

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(getSortModel(api)).toEqual([]);
        });

        test('a sort written re-entrantly from a sortChanged listener resets the cycle position', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', 'desc', 'asc', null] }],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            // Two clicks leave the cycle at 'desc' (index 1); the third would land on 'asc' at index 2.
            for (let i = 0; i < 2; ++i) {
                clickHeader(api, 'n');
                await asyncSetTimeout(0);
            }

            // A column-level listener is dispatched synchronously, so its write lands mid-progression.
            let reapplied = false;
            api.getColumn('n')!.addEventListener!('sortChanged', () => {
                if (reapplied) {
                    return;
                }
                reapplied = true;
                api.applyColumnState({ state: [{ colId: 'n', sort: 'asc' }] });
            });
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);

            // The listener's write is the last one, so the cycle restarts at the first matching entry
            // ('asc' at index 0) and advances to 'desc' - a retained index 2 would clear the sort instead.
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-descending-icon']);
        });

        test("header click cycles the ticket's mixed absolute sortingOrder: abs-desc -> asc -> abs-asc", async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    {
                        colId: 'n',
                        field: 'n',
                        sortingOrder: [
                            { type: 'absolute', direction: 'desc' },
                            'asc',
                            { type: 'absolute', direction: 'asc' },
                        ],
                    },
                ],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });

            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-descending-icon']);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-ascending-icon']);
            clickHeader(api, 'n');
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
        });

        test('absolute sort applied via the column menu on a column with the default sorting order orders by magnitude and shows the absolute icon', async () => {
            const api = menuGridMgr.createGrid('menu-abs', {
                columnDefs: [
                    {
                        colId: 'n',
                        field: 'n',
                        mainMenuItems: ['sortAbsoluteAscending', 'sortAbsoluteDescending'],
                    },
                ],
                rowData: signedRowData,
                getRowId: (p) => p.data.id,
            });
            await asyncSetTimeout(0);
            expect(visibleSortIcons(api, 'n')).toEqual([]);

            api.showColumnMenu('n');
            await clickMenuOption('Sort Absolute Ascending');
            await asyncSetTimeout(0);

            expect(rowOrder(api)).toEqual(['3', '2', '1']);
            expect(visibleSortIcons(api, 'n')).toEqual(['ag-sort-absolute-ascending-icon']);
            expect(api.getColumnState().find((s) => s.colId === 'n')?.sortType).toBe('absolute');
            await new GridColumns(api).checkColumns(`
                CENTER
                └── n "N" width:200 sort:asc sortIndex:0
            `);
        });
    });

    describe('sorted classes of the default header', () => {
        const SORTED = /^ag-header-cell-sorted-/;
        const classes = (...names: string[]) => names.map((n) => `ag-header-cell-sorted-${n}`).sort();

        /** every rendered header's sorted classes, keyed by col-id, as one object for one full diff */
        function sortedClasses(api: GridApi): Record<string, string[]> {
            const root = TestGridsManager.getHTMLElement(api)!;
            const result: Record<string, string[]> = Object.create(null);
            for (const header of root.querySelectorAll<HTMLElement>('.ag-header-cell[col-id]')) {
                const container = header.querySelector('.ag-cell-label-container')!;
                result[header.getAttribute('col-id')!] = Array.from(container.classList)
                    .filter((c) => SORTED.test(c))
                    .sort();
            }
            return result;
        }

        const expectClasses = (api: GridApi, expected: Record<string, string[]>) =>
            waitFor(() => expect(sortedClasses(api)).toEqual(expected), { timeout: 1000 });

        function clickHeader(api: GridApi, colId: string): void {
            const root = TestGridsManager.getHTMLElement(api);
            const label = root?.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`);
            label!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }

        const stateGridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, GridStateModule] });
        afterEach(() => stateGridMgr.reset());
        const filterGridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, RowGroupingModule, TextFilterModule],
        });
        afterEach(() => filterGridMgr.reset());

        const rows = [
            { id: '1', a: 'z', b: 3, c: 5 },
            { id: '2', a: 'a', b: -4, c: 1 },
            { id: '3', a: 'm', b: 1, c: 9 },
        ];

        test('the sorted classes are right at first render, from colDef sort, initialState and an absolute colDef sort', async () => {
            const byColDef = gridMgr.createGrid('colDef', {
                columnDefs: [
                    { colId: 'a', field: 'a', sort: 'asc' },
                    { colId: 'b', field: 'b', sort: { direction: 'desc', type: 'absolute' } },
                    { colId: 'c', field: 'c' },
                    { colId: 'd', field: 'c', sortable: false, sort: 'asc' },
                ],
                rowData: rows,
            });
            await expectClasses(byColDef, {
                a: classes('asc'),
                b: classes('desc', 'abs-desc'),
                c: classes('none'),
                d: [],
            });

            const byState = stateGridMgr.createGrid('state', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                initialState: { sort: { sortModel: [{ colId: 'b', sort: 'desc' }] } },
                rowData: rows,
            });
            await expectClasses(byState, { a: classes('none'), b: classes('desc') });
        });

        test('a headerValueGetter throwing once as the filters follow a call leaves the sorted classes to the next call', async () => {
            let failing = false;
            const api = filterGridMgr.createGrid('filters', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    {
                        colId: 'b',
                        field: 'b',
                        filter: 'agTextColumnFilter',
                        headerValueGetter: () => {
                            if (failing) {
                                failing = false;
                                throw new Error('headerValueGetter failed');
                            }
                            return 'B';
                        },
                    },
                    { colId: 'c', field: 'c', enableRowGroup: true },
                ],
                rowData: rows,
            });
            // the filter reads its column's name, as the filters follow the call
            expect(await api.getColumnFilterInstance('b')).toEqual(expect.any(Object));
            failing = true;

            expect(() =>
                api.applyColumnState({
                    state: [
                        { colId: 'a', sort: 'asc' },
                        { colId: 'c', rowGroup: true },
                    ],
                })
            ).toThrow('headerValueGetter failed');
            api.setGridOption('rowData', [...rows]);

            await waitFor(() =>
                expect(sortedClasses(api)).toMatchObject({ a: classes('asc'), b: classes('none'), c: classes('none') })
            );
        });

        test('the sorted classes follow applyColumnState, header clicks, a clear, a pin of the sorted column and a combined state', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                    { colId: 'c', field: 'c', sortable: false },
                ],
                rowData: rows,
            });
            await expectClasses(api, { a: classes('none'), b: classes('none'), c: [] });

            // applyColumnState: one sorted, then two, then an absolute one
            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }], defaultState: { sort: null } });
            await expectClasses(api, { a: classes('asc'), b: classes('none'), c: [] });

            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'desc' },
                    { colId: 'b', sort: 'asc' },
                ],
                defaultState: { sort: null },
            });
            await expectClasses(api, { a: classes('desc'), b: classes('asc'), c: [] });

            api.applyColumnState({
                state: [{ colId: 'b', sort: 'desc', sortType: 'absolute' }],
                defaultState: { sort: null },
            });
            await expectClasses(api, { a: classes('none'), b: classes('desc', 'abs-desc'), c: [] });

            api.applyColumnState({
                state: [{ colId: 'b', sort: 'asc', sortType: 'absolute' }],
                defaultState: { sort: null },
            });
            await expectClasses(api, { a: classes('none'), b: classes('asc', 'abs-asc'), c: [] });

            // cleared by applyColumnState
            api.applyColumnState({ defaultState: { sort: null } });
            await expectClasses(api, { a: classes('none'), b: classes('none'), c: [] });

            // header clicks cycle asc -> desc -> none; a click on the non-sortable column changes nothing
            clickHeader(api, 'a');
            await expectClasses(api, { a: classes('asc'), b: classes('none'), c: [] });
            clickHeader(api, 'a');
            await expectClasses(api, { a: classes('desc'), b: classes('none'), c: [] });
            clickHeader(api, 'a');
            await expectClasses(api, { a: classes('none'), b: classes('none'), c: [] });
            clickHeader(api, 'c');
            clickHeader(api, 'b');
            await expectClasses(api, { a: classes('none'), b: classes('asc'), c: [] });

            // a sorted column that is pinned keeps its class in the pinned header, and follows a later change there
            api.applyColumnState({ state: [{ colId: 'b', pinned: 'left' }] });
            await expectClasses(api, { a: classes('none'), b: classes('asc'), c: [] });
            expect(
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-grid-pinned-left-cells .ag-header-cell[col-id="b"]'
                )
            ).not.toBeNull();
            api.applyColumnState({ state: [{ colId: 'b', sort: 'desc' }], defaultState: { sort: null } });
            await expectClasses(api, { a: classes('none'), b: classes('desc'), c: [] });
            clickHeader(api, 'b');
            await expectClasses(api, { a: classes('none'), b: classes('none'), c: [] });

            // several changes in one applyColumnState: two sorted, one of them pinned (to the other side)
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc' },
                    { colId: 'b', sort: 'desc', pinned: 'right' },
                ],
                defaultState: { sort: null, pinned: null },
            });
            await expectClasses(api, { a: classes('asc'), b: classes('desc'), c: [] });
            expect(
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-grid-pinned-right-cells .ag-header-cell[col-id="b"]'
                )
            ).not.toBeNull();
        });

        test("the auto group column's sorted classes follow its row group columns' displayed sort, across group, sort and combined changes", async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'country', field: 'country', rowGroup: true, hide: true },
                    { colId: 'sport', field: 'sport', hide: true },
                    { colId: 'year', field: 'year' },
                    { colId: 'gold', field: 'gold' },
                ],
                rowData: [
                    { id: '1', country: 'IE', sport: 'x', year: 2000, gold: 1 },
                    { id: '2', country: 'IT', sport: 'y', year: 2004, gold: 2 },
                    { id: '3', country: 'IT', sport: 'x', year: 2008, gold: 3 },
                ],
                suppressGroupChangesColumnVisibility: true,
                getRowId: (p) => p.data.id,
            });
            const none = classes('none');
            const headers = (autoClasses: string[], yearClasses: string[]) => ({
                'ag-Grid-AutoColumn': autoClasses,
                year: yearClasses,
                gold: none,
            });
            await expectClasses(api, headers(none, none));

            // a sorted source column, the auto column itself unsorted: it shows its one row group's sort
            api.applyColumnState({ state: [{ colId: 'country', sort: 'asc' }], defaultState: { sort: null } });
            await expectClasses(api, headers(classes('asc'), none));

            // grouped by the sorted and the unsorted one: mixed, by either alone: that one's sort
            api.setRowGroupColumns(['country', 'sport']);
            await expectClasses(api, headers(classes('mixed'), none));
            api.setRowGroupColumns(['country']);
            await expectClasses(api, headers(classes('asc'), none));
            api.setRowGroupColumns(['country', 'sport']);
            await expectClasses(api, headers(classes('mixed'), none));
            api.setRowGroupColumns(['sport']);
            await expectClasses(api, headers(none, none));
            api.setRowGroupColumns(['country', 'sport']);
            await expectClasses(api, headers(classes('mixed'), none));

            // sort cleared: unsorted
            api.applyColumnState({ defaultState: { sort: null } });
            await expectClasses(api, headers(none, none));

            // one applyColumnState: sort two columns, pin one, group by one more
            api.setRowGroupColumns(['sport']);
            api.applyColumnState({
                state: [
                    { colId: 'year', sort: 'desc', pinned: 'left' },
                    { colId: 'country', sort: 'asc', rowGroup: true },
                ],
                defaultState: { sort: null },
            });
            await expectClasses(api, headers(classes('mixed'), classes('desc')));
            expect(
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-grid-pinned-left-cells .ag-header-cell[col-id="year"]'
                )
            ).not.toBeNull();
        });
    });
    describe('sorts recorded or reported by one column update', () => {
        const ids = (api: GridApi) => {
            const rowIds: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => rowIds.push(node.id!));
            return rowIds;
        };

        test('a sort one column update keeps and the next changes raises the column sortChanged and sorts the rows', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });
            const columnEvents: string[] = [];
            api.getColumn('a')!.addEventListener('sortChanged', () => columnEvents.push('a'));

            api.applyColumnState({ state: [{ colId: 'a', sort: null }] });
            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await asyncSetTimeout(0);

            expect({ columnEvents, rows: ids(api) }).toEqual({ columnEvents: ['a'], rows: ['2', '3', '1'] });
        });

        test('a column update after one reporting every sort raises sortChanged for the sort its new definitions set, and sorts the rows', async () => {
            const api = gridMgr.createGrid('g', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
            });
            const events: (string[] | 'all')[] = [];
            api.addEventListener('sortChanged', (e) =>
                events.push(e.columns ? e.columns.map((c) => c.getColId()) : 'all')
            );

            api.onSortChanged();
            api.setGridOption('columnDefs', [
                { colId: 'a', field: 'a', sort: 'asc' },
                { colId: 'b', field: 'b' },
            ]);

            await waitFor(() => expect(events.length).toBe(2));
            expect({ events, rows: ids(api) }).toEqual({ events: ['all', ['a']], rows: ['2', '3', '1'] });
        });
    });
});
