import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    DragEventDispatcher,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    waitForNoLoadingRows,
} from 'ag-test-utils';
import { test } from 'vitest';

import type {
    GetRowIdParams,
    GridApi,
    GridOptions,
    GridState,
    GridStateKey,
    IServerSideDatasource,
    IServerSideGetRowsParams,
} from 'ag-grid-community';
import { convertColumnState, enableDevValidations, getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { createFakeServer, createServerSideDatasource } from '../columnToolPanel/deferredPivotModeFakeServer';

describe('StateService - Grid State Management', () => {
    const gridsManager = new TestGridsManager({
        modules: [AllEnterpriseModule],
    });

    const defaultRowData = [
        { id: '1', name: 'Alice', age: 30, sport: 'Football' },
        { id: '2', name: 'Bob', age: 25, sport: 'Tennis' },
        { id: '3', name: 'Charlie', age: 35, sport: 'Golf' },
        { id: '4', name: 'David', age: 28, sport: 'Basketball' },
        { id: '5', name: 'Eve', age: 32, sport: 'Swimming' },
    ];

    const defaultColumnDefs = [{ field: 'id' }, { field: 'name' }, { field: 'age' }, { field: 'sport' }];

    const EVENTS_OF_ONE_STATE_CALL = new Set([
        'columnRowGroupChanged',
        'sortChanged',
        'filterChanged',
        'modelUpdated',
        'columnEverythingChanged',
        'virtualColumnsChanged',
        'displayedColumnsChanged',
        'gridColumnsChanged',
    ]);

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    // ===== COLUMN STATE TESTS =====
    describe('Column State', () => {
        test.skip('getState shares no section object with the state given to initialState or setState', () => {
            const given = (): GridState => ({
                focusedCell: { colId: 'sport', rowIndex: 0, rowPinned: null },
                scroll: { top: 0, left: 0 },
            });
            const initialState = given();
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                initialState,
            });
            const created = api.getState();
            initialState.focusedCell!.colId = 'age';
            initialState.scroll!.top = 50;
            expect({ focusedCell: created.focusedCell, scroll: created.scroll }).toEqual(given());

            const setStateArg = given();
            api.setState(setStateArg);
            const set = api.getState();
            setStateArg.focusedCell!.colId = 'age';
            setStateArg.scroll!.top = 50;
            expect({ focusedCell: set.focusedCell, scroll: set.scroll }).toEqual(given());
        });

        test('column order applied through state does not animate the columns, unlike a column move', async () => {
            let initialised!: () => void;
            const initialState = new Promise<void>((resolve) => (initialised = resolve));
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                onStateUpdated: ({ sources }) => {
                    if (sources.includes('gridInitializing')) {
                        initialised();
                    }
                },
            });
            await initialState;
            const animating = () => !!getGridElement(api)!.querySelector('.ag-column-moving');
            api.moveColumns(['id'], 1);
            expect(animating()).toBe(true);
            await waitFor(() => expect(animating()).toBe(false), { interval: 5 });

            api.setState({ columnOrder: { orderedColIds: ['sport', 'age', 'name', 'id'] } });

            expect(animating()).toBe(false);
            expect(api.getColumnState().map(({ colId }) => colId)).toEqual(['sport', 'age', 'name', 'id']);
        });

        test('a column moved once the stateUpdated of a setState made while the grid initialises is raised animates', async () => {
            const sources: string[][] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                onStateUpdated: (event) => sources.push([...event.sources].sort()),
            });
            const animating = () => !!getGridElement(api)!.querySelector('.ag-column-moving');
            await asyncSetTimeout(0);
            api.setState({ sort: { sortModel: [{ colId: 'age', sort: 'asc' }] } });
            await waitFor(() => expect(sources.flat()).toContain('api'), { interval: 5 });
            api.moveColumns(['id'], 2);
            expect(animating()).toBe(true);
        });

        test('should capture column order state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture column order state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture column order state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().columnOrder).toEqual({ orderedColIds: ['id', 'name', 'age', 'sport'] });

            // Apply column order
            api.applyColumnState({
                state: [{ colId: 'sport' }, { colId: 'id' }, { colId: 'name' }, { colId: 'age' }],
                applyOrder: true,
            });
            await new GridColumns(api, `should capture column order state after applyColumnState`).checkColumns(`
                CENTER
                ├── sport "Sport" width:200
                ├── id "Id" width:200
                ├── name "Name" width:200
                └── age "Age" width:200
            `);
            await new GridRows(api, `should capture column order state after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"Football" id:"1" name:"Alice" age:30
                ├── LEAF id:1 sport:"Tennis" id:"2" name:"Bob" age:25
                ├── LEAF id:2 sport:"Golf" id:"3" name:"Charlie" age:35
                ├── LEAF id:3 sport:"Basketball" id:"4" name:"David" age:28
                └── LEAF id:4 sport:"Swimming" id:"5" name:"Eve" age:32
            `);

            expect(api.getState().columnOrder).toEqual({ orderedColIds: ['sport', 'id', 'name', 'age'] });
        });

        test('should capture column visibility state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture column visibility state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture column visibility state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().columnVisibility).toBeUndefined();

            // Hide a column
            api.setColumnsVisible(['age'], false);
            await new GridColumns(api, `should capture column visibility state after setColumnsVisible`).checkColumns(
                `
                    CENTER
                    ├── id "Id" width:200
                    ├── name "Name" width:200
                    └── sport "Sport" width:200
                `
            );

            expect(api.getState().columnVisibility).toEqual({ hiddenColIds: ['age'] });
        });

        test('should capture column sizing state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture column sizing state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture column sizing state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Set column width
            api.setColumnWidths([{ key: 'name', newWidth: 222 }]);
            await new GridColumns(api, `should capture column sizing state after setColumnWidths`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:222
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);

            expect(api.getState().columnSizing).toEqual({
                columnSizingModel: [
                    {
                        colId: 'id',
                        flex: undefined,
                        width: 200,
                    },
                    {
                        colId: 'name',
                        flex: undefined,
                        width: 222,
                    },
                    {
                        colId: 'age',
                        flex: undefined,
                        width: 200,
                    },
                    {
                        colId: 'sport',
                        flex: undefined,
                        width: 200,
                    },
                ],
            });
        });

        test.skip('the column sizing state follows each width and flex change, and a resize that changes none leaves it', async () => {
            let rendered = false;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', field: 'name', flex: 1 },
                    { colId: 'b', field: 'age', width: 100 },
                    { colId: 'c', field: 'sport', width: 100, minWidth: 0 },
                ],
                rowData: defaultRowData,
                colResizeDefault: 'shift',
                onFirstDataRendered: () => {
                    rendered = true;
                },
            });
            const sources: string[][] = [];
            api.addEventListener('stateUpdated', (e) => {
                const keys = e.sources.filter((source) => source !== 'gridInitializing');
                if (keys.length !== 0) {
                    sources.push(keys);
                }
            });
            // every init stage raises a gridInitializing update, and the first data rendered one debounces its own
            await waitFor(() => expect(rendered).toBe(true), { interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            sources.length = 0;
            const expectSizingOf = (updates: number): Promise<void> =>
                waitFor(
                    () => {
                        expect(sources).toEqual(Array.from({ length: updates }, () => ['columnSizing']));
                        expect(api.getState().columnSizing).toEqual(
                            convertColumnState(api.getColumnState()).columnSizing
                        );
                    },
                    { interval: 5 }
                );

            // a flex ended at the width it gave, which no resize reports
            api.applyColumnState({ state: [{ colId: 'a', flex: null }] });
            await expectSizingOf(1);
            expect(api.getState().columnSizing!.columnSizingModel[0]).toEqual({
                colId: 'a',
                flex: undefined,
                width: api.getColumn('a')!.getActualWidth(),
            });

            // shift takes the drag's 20px from `b`
            const bar = getGridElement(api)!.querySelector<HTMLElement>(
                '.ag-header-cell[col-id="a"] .ag-header-cell-resize'
            )!;
            const dispatcher = new DragEventDispatcher('mouse');
            await dispatcher.startDrag(bar, 500, 10);
            await dispatcher.movePointer(bar, 520, 10);
            await dispatcher.finishDrag();
            await expectSizingOf(2);

            api.setColumnWidths([{ key: 'b', newWidth: 50 }]);
            await expectSizingOf(3);

            // the call that changes nothing raises nothing, once the debounced update has had its turn
            api.setColumnWidths([{ key: 'c', newWidth: api.getColumn('c')!.getActualWidth() }]);
            await asyncSetTimeout(0);
            expect(sources.length).toBe(3);
            api.setColumnWidths([{ key: 'c', newWidth: 0 }]);
            await expectSizingOf(4);

            // a zero width is kept, so the state restores it
            const restored = gridsManager.createGrid('restored', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c', width: 100, minWidth: 0 }],
                initialState: api.getState(),
            });
            expect(restored.getColumn('c')!.getActualWidth()).toBe(0);

            api.setGridOption('columnDefs', []);
            expect(api.getState().columnSizing).toBeUndefined();
        });

        test('should capture column pinning state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture column pinning state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture column pinning state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Pin column
            api.applyColumnState({
                state: [
                    { colId: 'id', pinned: 'left' },
                    { colId: 'age', pinned: 'right' },
                ],
            });
            await new GridColumns(api, `should capture column pinning state after applyColumnState`).checkColumns(`
                LEFT
                └── id "Id" width:200
                CENTER
                ├── name "Name" width:200
                └── sport "Sport" width:200
                RIGHT
                └── age "Age" width:200
            `);
            await new GridRows(api, `should capture column pinning state after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().columnPinning).toEqual({ leftColIds: ['id'], rightColIds: ['age'] });
        });

        test('should capture sort state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture sort state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture sort state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Apply sort
            api.applyColumnState({
                state: [
                    { colId: 'name', sort: 'asc' },
                    { colId: 'age', sort: 'desc', sortType: 'absolute' },
                ],
            });
            await new GridColumns(api, `should capture sort state after applyColumnState`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200 sort:asc sortIndex:0
                ├── age "Age" width:200 sort:desc sortIndex:1
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture sort state after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().sort?.sortModel).toEqual([
                {
                    colId: 'name',
                    sort: 'asc',
                    type: 'default',
                },
                {
                    colId: 'age',
                    sort: 'desc',
                    type: 'absolute',
                },
            ]);
        });

        test('should capture row group state', async () => {
            const columnDefs = [
                { field: 'id', hide: false },
                { field: 'sport', hide: false, rowGroup: true },
                { field: 'name', hide: false },
                { field: 'age', hide: false },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture row group state setup`).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── id "Id" width:200
                ├── sport "Sport" width:200 rowGroup
                ├── name "Name" width:200
                └── age "Age" width:200
            `);
            await new GridRows(api, `should capture row group state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF hidden id:0 id:"1" sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                │ └── LEAF hidden id:1 id:"2" sport:"Tennis" name:"Bob" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF hidden id:2 id:"3" sport:"Golf" name:"Charlie" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball"
                │ └── LEAF hidden id:3 id:"4" sport:"Basketball" name:"David" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF hidden id:4 id:"5" sport:"Swimming" name:"Eve" age:32
            `);

            expect(api.getState().rowGroup).toEqual({
                groupColIds: ['sport'],
            });
            await new GridRows(api, `should capture row group state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF hidden id:0 id:"1" sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                │ └── LEAF hidden id:1 id:"2" sport:"Tennis" name:"Bob" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF hidden id:2 id:"3" sport:"Golf" name:"Charlie" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball"
                │ └── LEAF hidden id:3 id:"4" sport:"Basketball" name:"David" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF hidden id:4 id:"5" sport:"Swimming" name:"Eve" age:32
            `);
        });

        test('should capture aggregation state', async () => {
            const columnDefs = [
                { field: 'id', hide: false },
                { field: 'sport', hide: false, rowGroup: true },
                { field: 'age', hide: false, aggFunc: 'sum' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture aggregation state setup`).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── id "Id" width:200
                ├── sport "Sport" width:200 rowGroup
                └── age "Age" width:200 aggFunc:sum
            `);
            await new GridRows(api, `should capture aggregation state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football" age:30
                │ └── LEAF hidden id:0 id:"1" sport:"Football" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis" age:25
                │ └── LEAF hidden id:1 id:"2" sport:"Tennis" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf" age:35
                │ └── LEAF hidden id:2 id:"3" sport:"Golf" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball" age:28
                │ └── LEAF hidden id:3 id:"4" sport:"Basketball" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming" age:32
                · └── LEAF hidden id:4 id:"5" sport:"Swimming" age:32
            `);

            expect(api.getState().aggregation).toEqual({
                aggregationModel: [
                    {
                        aggFunc: 'sum',
                        colId: 'age',
                    },
                ],
            });
            await new GridRows(api, `should capture aggregation state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football" age:30
                │ └── LEAF hidden id:0 id:"1" sport:"Football" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis" age:25
                │ └── LEAF hidden id:1 id:"2" sport:"Tennis" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf" age:35
                │ └── LEAF hidden id:2 id:"3" sport:"Golf" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball" age:28
                │ └── LEAF hidden id:3 id:"4" sport:"Basketball" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming" age:32
                · └── LEAF hidden id:4 id:"5" sport:"Swimming" age:32
            `);
        });

        test('should capture pivot state', async () => {
            const columnDefs = [
                { field: 'id', hide: false },
                { field: 'sport', hide: false },
                { field: 'name', hide: false },
                { field: 'age', hide: false, aggFunc: 'sum' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture pivot state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── sport "Sport" width:200
                ├── name "Name" width:200
                └── age "Age" width:200 aggFunc:sum
            `);
            await new GridRows(api, `should capture pivot state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" sport:"Football" name:"Alice" age:30
                ├── LEAF id:1 id:"2" sport:"Tennis" name:"Bob" age:25
                ├── LEAF id:2 id:"3" sport:"Golf" name:"Charlie" age:35
                ├── LEAF id:3 id:"4" sport:"Basketball" name:"David" age:28
                └── LEAF id:4 id:"5" sport:"Swimming" name:"Eve" age:32
            `);

            // Apply pivot state via setState
            api.setState({
                pivot: {
                    pivotMode: true,
                    pivotColIds: ['sport'],
                },
            });

            expect(api.getState().pivot).toEqual({
                pivotColIds: ['sport'],
                pivotMode: true,
                pivotSortModel: [{ colId: 'sport', sort: 'asc' }],
            });
            await new GridRows(api, `should capture pivot state final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('should capture column group state', async () => {
            const columnDefs = [
                {
                    headerName: 'Name & Country',
                    children: [{ field: 'athlete' }, { field: 'country' }],
                },
                {
                    headerName: 'Sports Results',
                    groupId: 'sportsGroup',
                    children: [
                        { columnGroupShow: 'closed', field: 'total' },
                        { columnGroupShow: 'open', field: 'gold' },
                        { columnGroupShow: 'open', field: 'silver' },
                        { columnGroupShow: 'open', field: 'bronze' },
                    ],
                },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture column group state setup`).checkColumns(`
                CENTER
                ├─┬ "Name & Country" GROUP
                │ ├── athlete "Athlete" width:200
                │ └── country "Country" width:200
                └─┬ "Sports Results" GROUP closed
                  ├── total "Total" width:200 columnGroupShow:closed
                  ├── gold "Gold" width:200 columnGroupShow:open hidden
                  ├── silver "Silver" width:200 columnGroupShow:open hidden
                  └── bronze "Bronze" width:200 columnGroupShow:open hidden
            `);
            await new GridRows(api, `should capture column group state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0
                ├── LEAF id:1
                ├── LEAF id:2
                ├── LEAF id:3
                └── LEAF id:4
            `);

            expect(api.getState().columnGroup).toEqual(undefined);

            // Open a group
            api.setColumnGroupOpened('sportsGroup', true);
            await new GridColumns(api, `should capture column group state after setColumnGroupOpened`).checkColumns(`
                CENTER
                ├─┬ "Name & Country" GROUP
                │ ├── athlete "Athlete" width:200
                │ └── country "Country" width:200
                └─┬ "Sports Results" GROUP open
                  ├── total "Total" width:200 columnGroupShow:closed hidden
                  ├── gold "Gold" width:200 columnGroupShow:open
                  ├── silver "Silver" width:200 columnGroupShow:open
                  └── bronze "Bronze" width:200 columnGroupShow:open
            `);

            expect(api.getState().columnGroup).toEqual({
                openColumnGroupIds: ['sportsGroup'],
            });

            // Collapse a group
            api.setColumnGroupOpened('sportsGroup', false);
            await new GridColumns(api, `should capture column group state after setColumnGroupOpened #2`).checkColumns(
                `
                    CENTER
                    ├─┬ "Name & Country" GROUP
                    │ ├── athlete "Athlete" width:200
                    │ └── country "Country" width:200
                    └─┬ "Sports Results" GROUP closed
                      ├── total "Total" width:200 columnGroupShow:closed
                      ├── gold "Gold" width:200 columnGroupShow:open hidden
                      ├── silver "Silver" width:200 columnGroupShow:open hidden
                      └── bronze "Bronze" width:200 columnGroupShow:open hidden
                `
            );
            expect(api.getState().columnGroup).toEqual(undefined);
        });

        test('numeric openColumnGroupIds open their groups, as JSON state and definitions give them', async () => {
            for (const entry of ['initialState', 'setState'] as const) {
                const state: GridState = JSON.parse(
                    '{"columnGroup":{"openColumnGroupIds":[2],"headerNames":[{"groupId":2,"headerName":"Renamed"}]}}'
                );
                const api = gridsManager.createGrid('numericGroupIds-' + entry, {
                    columnDefs: JSON.parse(
                        '[{"groupId":2,"headerName":"G","children":[{"field":"name","columnGroupShow":"open"},{"field":"age"}]}]'
                    ),
                    rowData: defaultRowData,
                    ...(entry === 'initialState' ? { initialState: state } : {}),
                });
                if (entry === 'setState') {
                    api.setState(state);
                }
                await waitFor(() => expect(api.getProvidedColumnGroup('2')?.isExpanded()).toBe(true));
                expect(api.getState().columnGroup).toEqual({
                    openColumnGroupIds: ['2'],
                    headerNames: [{ groupId: '2', headerName: 'Renamed' }],
                });
            }
        });

        test('a closed group named by a number groupId keeps the headerName that JSON state gives it', async () => {
            const state: GridState = JSON.parse(
                '{"columnGroup":{"headerNames":[{"groupId":2,"headerName":"Renamed"}]}}'
            );
            const api = gridsManager.createGrid('numericGroupIdClosed', {
                columnDefs: JSON.parse(
                    '[{"groupId":2,"headerName":"G","children":[{"field":"name","columnGroupShow":"open"},{"field":"age"}]}]'
                ),
                rowData: defaultRowData,
            });

            api.setState(state);

            await waitFor(() =>
                expect(api.getState().columnGroup?.headerNames).toEqual([{ groupId: '2', headerName: 'Renamed' }])
            );
            expect(api.getProvidedColumnGroup('2')?.isExpanded()).toBe(false);
        });

        test('setColumnGroupState and setColumnGroupOpened open a group named by a number groupId, as saved state gives it', () => {
            const api = gridsManager.createGrid('numericGroupIdsApi', {
                columnDefs: JSON.parse(
                    '[{"groupId":2,"headerName":"G","children":[{"field":"name","columnGroupShow":"open"},{"field":"age"}]}]'
                ),
                rowData: defaultRowData,
            });
            const groupsOpen = () => api.getColumnGroupState().map(({ groupId, open }) => ({ groupId, open }));

            api.setColumnGroupState(JSON.parse('[{"groupId":2,"open":true}]'));
            const afterState = groupsOpen();
            api.setColumnGroupOpened(JSON.parse('2'), false);

            expect([afterState, groupsOpen()]).toEqual([
                [{ groupId: '2', open: true }],
                [{ groupId: '2', open: false }],
            ]);
        });

        test('getColumnGroup and getProvidedColumnGroup find a group declared with a number groupId by the number and by its string', () => {
            const api = gridsManager.createGrid('numericGroupIdGetters', {
                columnDefs: JSON.parse(
                    '[{"groupId":2,"headerName":"G","children":[{"field":"name"},{"field":"age"}]}]'
                ),
                rowData: defaultRowData,
            });
            const byNumber: any = JSON.parse('2');

            expect([
                api.getColumnGroup(byNumber)?.getGroupId(),
                api.getColumnGroup('2')?.getGroupId(),
                api.getProvidedColumnGroup(byNumber)?.getGroupId(),
                api.getProvidedColumnGroup('2')?.getGroupId(),
            ]).toEqual(['2', '2', '2', '2']);
        });

        test('a group declared with groupId 0 is found, opened and closed by the number 0', () => {
            const api = gridsManager.createGrid('zeroGroupId', {
                columnDefs: JSON.parse(
                    '[{"groupId":0,"headerName":"G","children":[{"field":"name","columnGroupShow":"open"},{"field":"age"}]}]'
                ),
                rowData: defaultRowData,
            });
            const zero: any = JSON.parse('0');
            const isOpen = () => api.getProvidedColumnGroup('0')?.isExpanded();

            api.setColumnGroupOpened(zero, true);
            const opened = isOpen();
            api.setColumnGroupOpened(zero, false);

            expect([
                api.getColumnGroup(zero)?.getGroupId(),
                api.getProvidedColumnGroup(zero)?.getGroupId(),
                opened,
                isOpen(),
            ]).toEqual(['0', '0', true, false]);
        });

        test('grid state naming a null groupId, as hand-written JSON can, neither opens nor renames a group', async () => {
            const state: GridState = JSON.parse(
                '{"columnGroup":{"openColumnGroupIds":[null],"headerNames":[{"groupId":null,"headerName":"Renamed"}]}}'
            );
            const api = gridsManager.createGrid('nullGroupIdState', {
                columnDefs: [
                    {
                        groupId: 'null',
                        headerName: 'G',
                        children: [{ field: 'name', columnGroupShow: 'open' }, { field: 'age' }],
                    },
                ],
                rowData: defaultRowData,
                initialState: state,
            });

            await asyncSetTimeout(0);
            expect(api.getColumnGroupState()).toEqual([{ groupId: 'null', open: false, headerName: null }]);
        });

        test('the columns tool panel collapses and expands a group named by a number groupId, by the number and by its string', () => {
            const api = gridsManager.createGrid('numericGroupIdToolPanel', {
                columnDefs: JSON.parse(
                    '[{"groupId":2,"headerName":"G","children":[{"field":"name"},{"field":"age"}]}]'
                ),
                rowData: defaultRowData,
                sideBar: 'columns',
            });
            const toolPanel = api.getToolPanelInstance('columns')!;
            const expandedGroupIds = () => api.getState().sideBar?.toolPanels.columns?.expandedGroupIds;
            const before = expandedGroupIds();

            toolPanel.collapseColumnGroups(JSON.parse('[2]'));
            const collapsed = expandedGroupIds();
            toolPanel.expandColumnGroups(['2']);

            expect([before, collapsed, expandedGroupIds()]).toEqual([['2'], [], ['2']]);
        });

        test('the filters tool panel expands and collapses a group named by a number groupId, by the number and by its string', async () => {
            const api = gridsManager.createGrid('numericGroupIdFiltersPanel', {
                columnDefs: JSON.parse(
                    '[{"groupId":2,"headerName":"G","children":[{"field":"name"},{"field":"age"}]}]'
                ),
                defaultColDef: { filter: true },
                rowData: defaultRowData,
                sideBar: { toolPanels: ['filters'], defaultToolPanel: 'filters' },
            });
            await waitFor(() =>
                expect(getGridElement(api)!.querySelector('.ag-filter-toolpanel-group-wrapper')).not.toBeNull()
            );
            const toolPanel = api.getToolPanelInstance('filters')!;
            const expandedGroupIds = () => api.getState().sideBar?.toolPanels.filters?.expandedGroupIds;

            toolPanel.expandFilterGroups(JSON.parse('[2]'));
            const expanded = expandedGroupIds();
            toolPanel.collapseFilterGroups(['2']);

            expect([expanded, expandedGroupIds()]).toEqual([['2'], []]);
        });

        test('filters tool panel state naming a number groupId and colId, as JSON state gives them, restores that group and filter expanded', async () => {
            const api = gridsManager.createGrid('numericGroupIdFiltersPanelState', {
                columnDefs: JSON.parse(
                    '[{"groupId":2,"headerName":"G","children":[{"colId":5,"field":"name"},{"field":"age"}]}]'
                ),
                defaultColDef: { filter: true },
                rowData: defaultRowData,
                sideBar: { toolPanels: ['filters'], defaultToolPanel: 'filters' },
                initialState: JSON.parse(
                    '{"sideBar":{"visible":true,"position":"right","openToolPanel":"filters","toolPanels":{"filters":{"expandedGroupIds":[2],"expandedColIds":[5]}}}}'
                ),
            });
            await waitFor(() =>
                expect(getGridElement(api)!.querySelector('.ag-filter-toolpanel-group-wrapper')).not.toBeNull()
            );

            expect(api.getState().sideBar?.toolPanels.filters).toEqual({
                expandedGroupIds: ['2'],
                expandedColIds: ['5'],
            });
        });

        test('a columns tool panel layout group with a number groupId is collapsed and expanded by the number and by its string', () => {
            const api = gridsManager.createGrid('numericLayoutGroupIdToolPanel', {
                columnDefs: [{ field: 'name' }, { field: 'age' }],
                rowData: defaultRowData,
                sideBar: {
                    toolPanels: [
                        {
                            id: 'columns',
                            labelDefault: 'Columns',
                            labelKey: 'columns',
                            iconKey: 'columns',
                            toolPanel: 'agColumnsToolPanel',
                            toolPanelParams: { suppressSyncLayoutWithGrid: true },
                        },
                    ],
                    defaultToolPanel: 'columns',
                },
            });
            const toolPanel = api.getToolPanelInstance('columns')!;
            toolPanel.setColumnLayout(
                JSON.parse('[{"groupId":2,"headerName":"G","children":[{"field":"name"},{"field":"age"}]}]')
            );
            const expandedGroupIds = () => api.getState().sideBar?.toolPanels.columns?.expandedGroupIds;
            const before = expandedGroupIds();

            toolPanel.collapseColumnGroups(JSON.parse('[2]'));
            const collapsed = expandedGroupIds();
            toolPanel.expandColumnGroups(['2']);

            expect([before, collapsed, expandedGroupIds()]).toEqual([['2'], [], ['2']]);
        });

        test('a filters tool panel layout group with a number groupId is collapsed and expanded by the number and by its string', async () => {
            const api = gridsManager.createGrid('numericLayoutGroupIdFiltersPanel', {
                columnDefs: [{ field: 'name' }, { field: 'age' }],
                defaultColDef: { filter: true },
                rowData: defaultRowData,
                sideBar: { toolPanels: ['filters'], defaultToolPanel: 'filters' },
            });
            await waitFor(() =>
                expect(getGridElement(api)!.querySelector('.ag-filter-toolpanel-instance')).not.toBeNull()
            );
            const toolPanel = api.getToolPanelInstance('filters')!;
            toolPanel.setFilterLayout(
                JSON.parse('[{"groupId":2,"headerName":"G","children":[{"field":"name"},{"field":"age"}]}]')
            );
            const expandedGroupIds = () => api.getState().sideBar?.toolPanels.filters?.expandedGroupIds;
            const before = expandedGroupIds();

            toolPanel.collapseFilterGroups(JSON.parse('[2]'));
            const collapsed = expandedGroupIds();
            toolPanel.expandFilterGroups(['2']);

            expect([before, collapsed, expandedGroupIds()]).toEqual([['2'], [], ['2']]);
        });

        test('setState naming a column group the grid does not have leaves it out of the state read back', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'g', children: [{ field: 'athlete' }, { field: 'country' }] }],
                rowData: defaultRowData,
            });
            const openGroupIds = () => api.getState().columnGroup?.openColumnGroupIds ?? [];
            const groupsOpen = () => api.getColumnGroupState().map(({ groupId, open }) => ({ groupId, open }));
            expect(openGroupIds()).toEqual([]);
            expect(groupsOpen()).toEqual([{ groupId: 'g', open: false }]);

            api.setState({ columnGroup: { openColumnGroupIds: ['nope'] } });

            expect(openGroupIds()).toEqual([]);
            expect(groupsOpen()).toEqual([{ groupId: 'g', open: false }]);
        });

        test('new columnDefs bringing an open column group list it in the state read back', async () => {
            let initialised!: () => void;
            const initialState = new Promise<void>((resolve) => (initialised = resolve));
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'athlete' }, { field: 'country' }],
                rowData: defaultRowData,
                onStateUpdated: (event) => {
                    if (event.sources.includes('gridInitializing')) {
                        initialised();
                    }
                },
            });
            await initialState;
            await asyncSetTimeout(0);

            const sources: string[] = [];
            api.addEventListener('stateUpdated', (event) => sources.push(...event.sources));
            const openGroupIds = () => api.getState().columnGroup?.openColumnGroupIds ?? [];
            expect(openGroupIds()).toEqual([]);
            expect(api.getColumnGroupState()).toEqual([]);

            api.setGridOption('columnDefs', [
                {
                    groupId: 'g',
                    openByDefault: true,
                    children: [{ field: 'athlete' }, { field: 'country', columnGroupShow: 'open' }],
                },
            ]);

            expect(api.getColumnGroupState().map(({ groupId, open }) => ({ groupId, open }))).toEqual([
                { groupId: 'g', open: true },
            ]);
            expect(openGroupIds()).toEqual(['g']);
            await waitFor(() => expect(sources).toContain('columnGroup'), { interval: 5, timeout: 1000 });

            api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'country' }]);

            expect(api.getColumnGroupState()).toEqual([]);
            expect(openGroupIds()).toEqual([]);
        });

        test('should restore an open generated-id group from saved state', async () => {
            // A generated-id (positional) group gets the same id when rebuilt from identical colDefs,
            // so an open one round-trips through saved state like an explicit-id group would.
            const columnDefs = [
                { headerName: 'G', children: [{ field: 'athlete' }, { field: 'country', columnGroupShow: 'open' }] },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: defaultRowData,
            });

            // The sole group carries a generated (numeric) id — no groupId was provided.
            const groupId = api.getColumnGroupState()[0].groupId;
            expect(/^\d+$/.test(groupId)).toBe(true);

            api.setColumnGroupOpened(groupId, true);
            const savedState = api.getState();
            expect(savedState.columnGroup).toEqual({ openColumnGroupIds: [groupId] });

            // Restore into a fresh grid from identical colDefs: the same positional id is regenerated.
            const api2 = gridsManager.createGrid('target', {
                columnDefs,
                rowData: defaultRowData,
                initialState: savedState,
            });

            expect(api2.getState().columnGroup).toEqual({ openColumnGroupIds: [groupId] });
            expect(api2.getColumnGroupState()[0].open).toBe(true);
        });

        test('one setState call applies visibility, pinning, order, sizing and an open group together', async () => {
            let initialised!: () => void;
            const initialState = new Promise<void>((resolve) => (initialised = resolve));
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id' },
                    { field: 'name' },
                    { field: 'age' },
                    {
                        headerName: 'Results',
                        groupId: 'results',
                        children: [
                            { field: 'total', columnGroupShow: 'closed' },
                            { field: 'gold', columnGroupShow: 'open' },
                            { field: 'silver', columnGroupShow: 'open' },
                        ],
                    },
                    { field: 'sport' },
                ],
                rowData: defaultRowData,
                onStateUpdated: (event) => {
                    if (event.sources.includes('gridInitializing')) {
                        initialised();
                    }
                },
            });
            await initialState;
            await asyncSetTimeout(0);

            let displayedColumnsChanged = 0;
            api.addEventListener('displayedColumnsChanged', () => ++displayedColumnsChanged);

            // Positive control: the listener sees a displayed-columns change made by the grid itself.
            api.setColumnsVisible(['age'], false);
            await asyncSetTimeout(0);
            expect(displayedColumnsChanged).toBe(1);
            displayedColumnsChanged = 0;
            api.setColumnsVisible(['age'], true);
            await asyncSetTimeout(0);
            displayedColumnsChanged = 0;

            api.setState({
                columnVisibility: { hiddenColIds: ['name'] },
                columnPinning: { leftColIds: ['id'], rightColIds: [] },
                columnOrder: { orderedColIds: ['sport', 'age', 'name', 'id', 'total', 'gold', 'silver'] },
                columnSizing: { columnSizingModel: [{ colId: 'age', width: 321 }] },
                columnGroup: { openColumnGroupIds: ['results'] },
            });
            await asyncSetTimeout(0);

            expect(
                api
                    .getColumnState()
                    .map((col) => [
                        col.colId,
                        col.hide ?? false,
                        col.pinned ?? null,
                        col.colId === 'age' ? col.width : null,
                    ])
            ).toEqual([
                ['sport', false, null, null],
                ['age', false, null, 321],
                ['name', true, null, null],
                ['id', false, 'left', null],
                ['total', false, null, null],
                ['gold', false, null, null],
                ['silver', false, null, null],
            ]);
            expect(api.getState().columnGroup).toEqual({ openColumnGroupIds: ['results'] });
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual([
                'id',
                'sport',
                'age',
                'gold',
                'silver',
            ]);
        });

        test.skip('one setState call changing visibility, pinning, order, sizing and an open group is one displayedColumnsChanged', async () => {
            let initialised!: () => void;
            const initialState = new Promise<void>((resolve) => (initialised = resolve));
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id' },
                    { field: 'name' },
                    { field: 'age' },
                    {
                        headerName: 'Results',
                        groupId: 'results',
                        children: [
                            { field: 'total', columnGroupShow: 'closed' },
                            { field: 'gold', columnGroupShow: 'open' },
                            { field: 'silver', columnGroupShow: 'open' },
                        ],
                    },
                    { field: 'sport' },
                ],
                rowData: defaultRowData,
                onStateUpdated: (event) => {
                    if (event.sources.includes('gridInitializing')) {
                        initialised();
                    }
                },
            });
            await initialState;
            await asyncSetTimeout(0);

            let displayedColumnsChanged = 0;
            api.addEventListener('displayedColumnsChanged', () => ++displayedColumnsChanged);

            // Positive control: the listener sees a displayed-columns change made by the grid itself.
            api.setColumnsVisible(['age'], false);
            await waitFor(() => expect(displayedColumnsChanged).toBe(1), { interval: 5 });
            await asyncSetTimeout(0);
            expect(displayedColumnsChanged).toBe(1);
            displayedColumnsChanged = 0;
            api.setColumnsVisible(['age'], true);
            await waitFor(() => expect(displayedColumnsChanged).toBe(1), { interval: 5 });
            await asyncSetTimeout(0);
            displayedColumnsChanged = 0;

            api.setState({
                columnVisibility: { hiddenColIds: ['name'] },
                columnPinning: { leftColIds: ['id'], rightColIds: [] },
                columnOrder: { orderedColIds: ['sport', 'age', 'name', 'id', 'total', 'gold', 'silver'] },
                columnSizing: { columnSizingModel: [{ colId: 'age', width: 321 }] },
                columnGroup: { openColumnGroupIds: ['results'] },
            });

            await waitFor(() => expect(displayedColumnsChanged).toBeGreaterThan(0), { interval: 5 });
            await asyncSetTimeout(0);
            expect(displayedColumnsChanged).toBe(1);

            expect(
                api
                    .getColumnState()
                    .map((col) => [
                        col.colId,
                        col.hide ?? false,
                        col.pinned ?? null,
                        col.colId === 'age' ? col.width : null,
                    ])
            ).toEqual([
                ['sport', false, null, null],
                ['age', false, null, 321],
                ['name', true, null, null],
                ['id', false, 'left', null],
                ['total', false, null, null],
                ['gold', false, null, null],
                ['silver', false, null, null],
            ]);
            expect(api.getState().columnGroup).toEqual({ openColumnGroupIds: ['results'] });
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual([
                'id',
                'sport',
                'age',
                'gold',
                'silver',
            ]);
        });
    });

    // ===== ROW STATE TESTS =====
    describe('Row State', () => {
        test('should capture row selection state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                rowSelection: { mode: 'multiRow' },
            });
            await new GridColumns(api, `should capture row selection state setup`).checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture row selection state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Apply row selection via setState
            api.setState({
                rowSelection: ['0', '2'],
            });

            expect(api.getState().rowSelection).toEqual(['0', '2']);
            await new GridRows(api, `should capture row selection state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF selected id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF selected id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });

        test('CSRM: getState captures rowGroupExpansion, setState restores it', async () => {
            const columnDefs = [
                { field: 'id', hide: false },
                { field: 'sport', hide: false, rowGroup: true },
                { field: 'name', hide: false },
                { field: 'age', hide: false },
            ];
            const api = gridsManager.createGrid('source', {
                columnDefs,
                rowData: defaultRowData,
                getRowId: ({ data }) => data.id,
            });
            await new GridColumns(api, `CSRM: getState captures rowGroupExpansion, setState restores it setup`)
                .checkColumns(`
                    CENTER
                    ├── ag-Grid-AutoColumn "Group" width:200
                    ├── id "Id" width:200
                    ├── sport "Sport" width:200 rowGroup
                    ├── name "Name" width:200
                    └── age "Age" width:200
                `);
            await new GridRows(api, `CSRM: getState captures rowGroupExpansion, setState restores it setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF hidden id:1 id:"1" sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                │ └── LEAF hidden id:2 id:"2" sport:"Tennis" name:"Bob" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF hidden id:3 id:"3" sport:"Golf" name:"Charlie" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball"
                │ └── LEAF hidden id:4 id:"4" sport:"Basketball" name:"David" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF hidden id:5 id:"5" sport:"Swimming" name:"Eve" age:32
            `);

            // Initially all groups collapsed
            expect(api.getState().rowGroupExpansion).toEqual({
                collapsedRowGroupIds: [],
                expandedRowGroupIds: [],
            });
            expect(api.getState().ssrmRowGroupExpansion).toBeUndefined();

            api.expandAll();
            await new GridRows(api, `CSRM: getState captures rowGroupExpansion, setState restores it after expandAll`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ LEAF_GROUP id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                    │ └── LEAF id:1 id:"1" sport:"Football" name:"Alice" age:30
                    ├─┬ LEAF_GROUP id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                    │ └── LEAF id:2 id:"2" sport:"Tennis" name:"Bob" age:25
                    ├─┬ LEAF_GROUP id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                    │ └── LEAF id:3 id:"3" sport:"Golf" name:"Charlie" age:35
                    ├─┬ LEAF_GROUP id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball"
                    │ └── LEAF id:4 id:"4" sport:"Basketball" name:"David" age:28
                    └─┬ LEAF_GROUP id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                    · └── LEAF id:5 id:"5" sport:"Swimming" name:"Eve" age:32
                `);

            const savedState = api.getState();
            expect(savedState.rowGroupExpansion).toEqual({
                collapsedRowGroupIds: [],
                expandedRowGroupIds: [
                    'row-group-sport-Football',
                    'row-group-sport-Tennis',
                    'row-group-sport-Golf',
                    'row-group-sport-Basketball',
                    'row-group-sport-Swimming',
                ],
            });
            expect(savedState.ssrmRowGroupExpansion).toBeUndefined();

            // Restore into a fresh grid
            const api2 = gridsManager.createGrid('target', {
                columnDefs,
                rowData: defaultRowData,
                getRowId: ({ data }) => data.id,
                initialState: savedState,
            });

            expect(api2.getState().rowGroupExpansion).toEqual(savedState.rowGroupExpansion);
        });

        test.skip('CSRM: getState right after rowNode.setExpanded and setRowNodeExpanded holds the expansion, and one stateUpdated reporting it follows their rowGroupOpened', async () => {
            let rendered = false;
            let initialised = false;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }],
                rowData: defaultRowData,
                getRowId: (params) => params.data.id,
                onFirstDataRendered: () => (rendered = true),
                onStateUpdated: () => (initialised = rendered),
            });
            await waitFor(() => expect(initialised).toBe(true));
            const heard: string[] = [];
            api.addEventListener('rowGroupOpened', (event) => heard.push('rowGroupOpened ' + event.node.id));
            api.addEventListener('stateUpdated', (event) =>
                heard.push(
                    `stateUpdated ${event.sources.join()} ${event.state.rowGroupExpansion?.expandedRowGroupIds.join()}`
                )
            );

            api.getRowNode('row-group-sport-Golf')!.setExpanded(true);
            expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual(['row-group-sport-Golf']);
            api.setRowNodeExpanded(api.getRowNode('row-group-sport-Tennis')!, true);
            expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual([
                'row-group-sport-Tennis',
                'row-group-sport-Golf',
            ]);

            await waitFor(() =>
                expect(heard).toContain('stateUpdated rowGroupExpansion row-group-sport-Tennis,row-group-sport-Golf')
            );
            await asyncSetTimeout(0);
            expect(heard).toEqual([
                'rowGroupOpened row-group-sport-Golf',
                'rowGroupOpened row-group-sport-Tennis',
                'stateUpdated rowGroupExpansion row-group-sport-Tennis,row-group-sport-Golf',
            ]);
        });

        test.skip('CSRM: an expansion getState read before its rowGroupOpened is raised is reported after it, apart from the stateUpdated of a change made before it', async () => {
            // the expansion events wait for a frame, which here comes after the column change's stateUpdated
            const requestAnimationFrame = window.requestAnimationFrame;
            window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(0), 20);
            try {
                let rendered = false;
                let initialised = false;
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }],
                    rowData: defaultRowData,
                    getRowId: (params) => params.data.id,
                    suppressAnimationFrame: false,
                    onFirstDataRendered: () => (rendered = true),
                    onStateUpdated: () => (initialised = rendered),
                });
                await waitFor(() => expect(initialised).toBe(true));
                const heard: string[] = [];
                api.addEventListener('rowGroupOpened', (event) => heard.push('rowGroupOpened ' + event.node.id));
                api.addEventListener('stateUpdated', (event) => heard.push('stateUpdated ' + event.sources.join()));

                api.setColumnWidths([{ key: 'name', newWidth: 321 }]);
                api.getRowNode('row-group-sport-Golf')!.setExpanded(true);
                expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual(['row-group-sport-Golf']);

                await waitFor(() => expect(heard).toContain('stateUpdated rowGroupExpansion'));
                await asyncSetTimeout(0);
                expect(heard).toEqual([
                    'stateUpdated columnSizing',
                    'rowGroupOpened row-group-sport-Golf',
                    'stateUpdated rowGroupExpansion',
                ]);
            } finally {
                window.requestAnimationFrame = requestAnimationFrame;
            }
        });

        test.skip('SSRM: getState right after setRowNodeExpanded holds the expansion', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }],
                rowModelType: 'serverSide',
                getRowId: (params) => params.data.id ?? params.data.sport,
                serverSideDatasource: {
                    getRows: (params) => {
                        const key = params.request.groupKeys[0];
                        params.success({
                            rowData: key
                                ? defaultRowData.filter((row) => row.sport === key)
                                : [{ sport: 'Golf' }, { sport: 'Tennis' }],
                        });
                    },
                },
            });
            await waitForNoLoadingRows(api);

            api.setRowNodeExpanded(api.getRowNode('Golf')!, true);
            expect(api.getState().rowGroupExpansion).toEqual({
                expandedRowGroupIds: ['Golf'],
                collapsedRowGroupIds: [],
            });
        });

        test.skip('CSRM: one setState with a filter and a rowGroupExpansion refreshes the rows once, showing the filtered rows with that group expanded', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id' },
                    { field: 'sport', rowGroup: true },
                    { field: 'name' },
                    { field: 'age', filter: 'agNumberColumnFilter' },
                ],
                rowData: defaultRowData,
                getRowId: (params) => params.data.id,
            });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            const modelUpdated = vi.fn();
            api.addEventListener('modelUpdated', modelUpdated);
            api.setState({
                rowGroup: { groupColIds: ['sport'] },
                filter: { filterModel: { age: { filterType: 'number', type: 'greaterThan', filter: 29 } } },
                rowGroupExpansion: { expandedRowGroupIds: ['row-group-sport-Football'] },
            });

            await waitFor(() => expect(modelUpdated).toHaveBeenCalled(), { timeout: 500, interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            await new GridRows(api, 'one setState with a filter and a rowGroupExpansion').check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF id:1 id:"1" sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF hidden id:3 id:"3" sport:"Golf" name:"Charlie" age:35
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF hidden id:5 id:"5" sport:"Swimming" name:"Eve" age:32
            `);
            expect(modelUpdated).toHaveBeenCalledTimes(1);
        });

        test.skip('CSRM: one setState turning on row grouping with a filter refreshes the rows once, showing the grouped filtered rows, cause and layout events before modelUpdated', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id' },
                    { field: 'sport' },
                    { field: 'name' },
                    { field: 'age', filter: 'agNumberColumnFilter' },
                ],
                rowData: defaultRowData,
                getRowId: (params) => params.data.id,
            });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            const types: string[] = [];
            api.addGlobalListener((type) => {
                if (EVENTS_OF_ONE_STATE_CALL.has(type)) {
                    types.push(type);
                }
            });
            api.setState({
                rowGroup: { groupColIds: ['sport'] },
                filter: { filterModel: { age: { filterType: 'number', type: 'greaterThan', filter: 29 } } },
            });

            await waitFor(() => expect(types).toContain('displayedColumnsChanged'), { timeout: 500, interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            await new GridRows(api, 'one setState turning on row grouping with a filter').check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF hidden id:1 id:"1" sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF hidden id:3 id:"3" sport:"Golf" name:"Charlie" age:35
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF hidden id:5 id:"5" sport:"Swimming" name:"Eve" age:32
            `);

            expect(types).toEqual([
                'columnRowGroupChanged',
                'filterChanged',
                'gridColumnsChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'modelUpdated',
            ]);
        });

        test.skip('CSRM: one setState turning on a sort with a filter refreshes the rows once, showing the sorted filtered rows, cause events before modelUpdated', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id' },
                    { field: 'sport' },
                    { field: 'name' },
                    { field: 'age', filter: 'agNumberColumnFilter' },
                ],
                rowData: defaultRowData,
                getRowId: (params) => params.data.id,
            });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            const types: string[] = [];
            api.addGlobalListener((type) => {
                if (EVENTS_OF_ONE_STATE_CALL.has(type)) {
                    types.push(type);
                }
            });
            api.setState({
                sort: { sortModel: [{ colId: 'age', sort: 'desc' }] },
                filter: { filterModel: { age: { filterType: 'number', type: 'greaterThan', filter: 29 } } },
            });

            await waitFor(() => expect(types).toContain('displayedColumnsChanged'), { timeout: 500, interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            await new GridRows(api, 'one setState turning on a sort with a filter').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:3 id:"3" sport:"Golf" name:"Charlie" age:35
                ├── LEAF id:5 id:"5" sport:"Swimming" name:"Eve" age:32
                └── LEAF id:1 id:"1" sport:"Football" name:"Alice" age:30
            `);

            expect(types).toEqual([
                'filterChanged',
                'sortChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'modelUpdated',
            ]);
        });

        test.skip('CSRM: a setState changing the grouping expands the new groups its rowGroupExpansion names, refreshing the rows once', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'a', rowGroup: true, hide: true },
                    { field: 'b', enableRowGroup: true },
                    { field: 'n' },
                ],
                rowData: [
                    { id: '1', a: 'a0', b: 'b0', n: 1 },
                    { id: '2', a: 'a1', b: 'b1', n: 2 },
                    { id: '3', a: 'a0', b: 'b1', n: 3 },
                ],
                getRowId: (params) => params.data.id,
            });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            api.setRowNodeExpanded(api.getRowNode('row-group-a-a0')!, true, false, true);
            const expandedIds = () => {
                const ids: string[] = [];
                api.forEachNode((node) => {
                    if (node.group && node.expanded) {
                        ids.push(node.id!);
                    }
                });
                return ids;
            };
            const modelUpdated = vi.fn();
            api.addEventListener('modelUpdated', modelUpdated);
            const setStateAndRead = async (state: GridState) => {
                modelUpdated.mockClear();
                api.setState(state);
                await waitFor(() => expect(modelUpdated).toHaveBeenCalled(), { timeout: 500, interval: 5 });
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                return {
                    expanded: expandedIds(),
                    stateExpanded: api.getState().rowGroupExpansion?.expandedRowGroupIds,
                    refreshes: modelUpdated.mock.calls.length,
                };
            };

            expect(
                await setStateAndRead({
                    rowGroup: { groupColIds: ['b'] },
                    rowGroupExpansion: { expandedRowGroupIds: ['row-group-b-b1'] },
                })
            ).toEqual({ expanded: ['row-group-b-b1'], stateExpanded: ['row-group-b-b1'], refreshes: 1 });

            const nested = ['row-group-b-b1', 'row-group-b-b1-a-a1'];
            expect(
                await setStateAndRead({
                    rowGroup: { groupColIds: ['b', 'a'] },
                    rowGroupExpansion: { expandedRowGroupIds: nested },
                })
            ).toEqual({ expanded: nested, stateExpanded: nested, refreshes: 1 });

            // a later refresh keeps what the user expanded since
            api.setRowNodeExpanded(api.getRowNode('row-group-b-b0')!, true, false, true);
            api.refreshClientSideRowModel('group');
            await asyncSetTimeout(0);
            expect(expandedIds().sort()).toEqual(['row-group-b-b0', ...nested]);
        });

        test('CSRM: a rowGroupExpansion set by a setState whose regroup throws does not undo a later collapse at the next refresh', () => {
            let throwOnKey = false;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'a', rowGroup: true, hide: true },
                    {
                        field: 'b',
                        enableRowGroup: true,
                        keyCreator: (params) => {
                            if (throwOnKey) {
                                throw new Error('key failed');
                            }
                            return params.value;
                        },
                    },
                    { field: 'n' },
                ],
                rowData: [
                    { id: '1', a: 'a0', b: 'b0', n: 1 },
                    { id: '2', a: 'a1', b: 'b1', n: 2 },
                ],
                getRowId: (params) => params.data.id,
            });
            const groups = () => {
                const shown: { id: string; expanded: boolean }[] = [];
                api.forEachNode((node) => {
                    if (node.group) {
                        shown.push({ id: node.id!, expanded: node.expanded });
                    }
                });
                return shown;
            };

            throwOnKey = true;
            expect(() =>
                api.setState({
                    rowGroup: { groupColIds: ['a', 'b'] },
                    rowGroupExpansion: { expandedRowGroupIds: ['row-group-a-a1'] },
                })
            ).toThrow('key failed');
            throwOnKey = false;

            api.setRowNodeExpanded(api.getRowNode('row-group-a-a1')!, false, false, true);
            api.refreshClientSideRowModel('group');
            expect(groups()).toEqual([
                { id: 'row-group-a-a0', expanded: false },
                { id: 'row-group-a-a0-b-b0', expanded: false },
                { id: 'row-group-a-a1', expanded: false },
                { id: 'row-group-a-a1-b-b1', expanded: false },
            ]);
        });

        test('SSRM: getState captures rowGroupExpansion, setState restores it', async () => {
            const datasource: IServerSideDatasource = {
                getRows({ request, success }: IServerSideGetRowsParams) {
                    if (request.groupKeys.length === 0) {
                        success({
                            rowData: [
                                { id: 'ie', country: 'Ireland' },
                                { id: 'fr', country: 'France' },
                            ],
                        });
                    } else {
                        success({
                            rowData: [{ id: `${request.groupKeys[0]}-leaf`, country: request.groupKeys[0], medals: 5 }],
                        });
                    }
                },
            };

            const api = gridsManager.createGrid('ssrmSource', {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide',
                serverSideDatasource: datasource,
                getRowId: ({ data }) => data.id,
            });
            await new GridColumns(api, `SSRM: getState captures rowGroupExpansion, setState restores it setup`)
                .checkColumns(`
                    CENTER
                    ├── ag-Grid-AutoColumn "Group" width:200
                    └── medals "Medals" width:200
                `);
            await new GridRows(api, `SSRM: getState captures rowGroupExpansion, setState restores it setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF_GROUP collapsed id:rowIndex:0
            `);

            await waitForNoLoadingRows(api);

            // Without ssrmExpandAllAffectsAllRows, SSRM uses rowGroupExpansion (same as CSRM)
            expect(api.getState().rowGroupExpansion).toEqual({ expandedRowGroupIds: [], collapsedRowGroupIds: [] });
            expect(api.getState().ssrmRowGroupExpansion).toBeUndefined();

            // Expand Ireland
            api.setRowNodeExpanded(api.getRowNode('ie')!, true);
            await new GridRows(
                api,
                `SSRM: getState captures rowGroupExpansion, setState restores it after setRowNodeExpanded`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── filler id:rowIndex:1
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
            await waitForNoLoadingRows(api);

            const savedState = api.getState();
            expect(savedState.rowGroupExpansion).toEqual({
                expandedRowGroupIds: ['ie'],
                collapsedRowGroupIds: [],
            });
            expect(savedState.ssrmRowGroupExpansion).toBeUndefined();

            // Collapse Ireland
            api.setRowNodeExpanded(api.getRowNode('ie')!, false);
            await new GridRows(
                api,
                `SSRM: getState captures rowGroupExpansion, setState restores it after setRowNodeExpanded #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── GROUP-leafGroup collapsed id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
            expect(api.getRowNode('ie')!.expanded).toBe(false);

            // Restore the saved state
            api.setState(savedState);
            await waitForNoLoadingRows(api);

            expect(api.getRowNode('ie')!.expanded).toBe(true);
            expect(api.getState().rowGroupExpansion).toEqual(savedState.rowGroupExpansion);
        });

        // Two country groups, each with one leaf child, so a restored expansion has children.
        const twoGroupsOneLeafEach: IServerSideDatasource = {
            getRows({ request, success }: IServerSideGetRowsParams) {
                if (request.groupKeys.length === 0) {
                    success({
                        rowData: [
                            { id: 'ie', country: 'Ireland' },
                            { id: 'fr', country: 'France' },
                        ],
                    });
                } else {
                    success({
                        rowData: [{ id: `${request.groupKeys[0]}-leaf`, country: request.groupKeys[0], medals: 5 }],
                    });
                }
            },
        };

        // AG-18529: the restored group's child rows must be displayed, not merely flagged expanded,
        // so these assert the displayed rows rather than `rowNode.expanded`.
        test('SSRM: setState re-displays the child rows of a restored expanded group', async () => {
            const api = gridsManager.createGrid('ssrmRestoreDisplaysChildren', {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide',
                serverSideDatasource: twoGroupsOneLeafEach,
                getRowId: ({ data }) => data.id,
            });
            await waitForNoLoadingRows(api);

            api.setRowNodeExpanded(api.getRowNode('ie')!, true);
            await waitForNoLoadingRows(api);
            const savedState = api.getState();

            api.setRowNodeExpanded(api.getRowNode('ie')!, false);
            await waitForNoLoadingRows(api);

            api.setState(savedState);
            await waitForNoLoadingRows(api);

            await new GridRows(api, `SSRM: setState re-displays the child rows of a restored expanded group`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── LEAF id:Ireland-leaf country:"Ireland" medals:5
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
        });

        test('SSRM expandAll strategy: setState re-displays the child rows of a restored expanded group', async () => {
            const api = gridsManager.createGrid('ssrmBulkRestoreDisplaysChildren', {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide',
                serverSideDatasource: twoGroupsOneLeafEach,
                getRowId: ({ data }) => data.id,
                ssrmExpandAllAffectsAllRows: true,
            });
            await waitForNoLoadingRows(api);

            // expandAll is what activates ExpandAllStrategy; setRowNodeExpanded alone leaves the
            // default strategy in place, so the saved state has to be the bulk one to test this path.
            api.expandAll();
            await waitForNoLoadingRows(api);

            // Collapse France individually — recorded as an exception in the bulk state.
            api.setRowNodeExpanded(api.getRowNode('fr')!, false);
            await waitForNoLoadingRows(api);
            await asyncSetTimeout(0); // allow debounced state update to flush

            const savedState = api.getState();
            expect(savedState.ssrmRowGroupExpansion).toEqual({ expandAll: true, invertedRowGroupIds: ['fr'] });
            expect(savedState.rowGroupExpansion).toBeUndefined();

            api.collapseAll();
            await waitForNoLoadingRows(api);

            api.setState(savedState);
            await waitForNoLoadingRows(api);

            await new GridRows(
                api,
                `SSRM expandAll strategy: setState re-displays the child rows of a restored expanded group`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── LEAF id:Ireland-leaf country:"Ireland" medals:5
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
        });

        test('SSRM: setState expands a group that has never been expanded', async () => {
            const api = gridsManager.createGrid('ssrmNeverExpanded', {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide',
                serverSideDatasource: twoGroupsOneLeafEach,
                getRowId: ({ data }) => data.id,
            });
            await waitForNoLoadingRows(api);

            api.setState({
                ...api.getState(),
                rowGroupExpansion: { expandedRowGroupIds: ['ie'], collapsedRowGroupIds: [] },
            });
            await waitForNoLoadingRows(api);

            await new GridRows(api, `SSRM: setState expands a group that has never been expanded`).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── LEAF id:Ireland-leaf country:"Ireland" medals:5
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
        });

        test('SSRM: setState re-displays children when purgeClosedRowNodes destroyed the store', async () => {
            const api = gridsManager.createGrid('ssrmPurgeClosed', {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide',
                serverSideDatasource: twoGroupsOneLeafEach,
                getRowId: ({ data }) => data.id,
                purgeClosedRowNodes: true,
            });
            await waitForNoLoadingRows(api);

            api.setRowNodeExpanded(api.getRowNode('ie')!, true);
            await waitForNoLoadingRows(api);
            const savedState = api.getState();

            api.setRowNodeExpanded(api.getRowNode('ie')!, false);
            await waitForNoLoadingRows(api);

            api.setState(savedState);
            await waitForNoLoadingRows(api);

            await new GridRows(api, `SSRM: setState re-displays children when purgeClosedRowNodes destroyed the store`)
                .check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── LEAF id:Ireland-leaf country:"Ireland" medals:5
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
        });

        test('SSRM expandAll strategy: getState captures RowGroupBulkExpansionState, setState restores it', async () => {
            const datasource: IServerSideDatasource = {
                getRows({ request, success }: IServerSideGetRowsParams) {
                    if (request.groupKeys.length === 0) {
                        success({
                            rowData: [
                                { id: 'ie', key: 'Ireland', country: 'Ireland', group: true },
                                { id: 'fr', key: 'France', country: 'France', group: true },
                            ],
                        });
                    } else {
                        success({
                            rowData: [{ id: `${request.groupKeys[0]}-leaf`, country: request.groupKeys[0], medals: 1 }],
                        });
                    }
                },
            };

            const gridOpts = {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide' as const,
                serverSideDatasource: datasource,
                getRowId: ({ data }: any) => data.id,
                ssrmExpandAllAffectsAllRows: true,
            };

            const api = gridsManager.createGrid('ssrmBulkSource', gridOpts);
            await new GridColumns(
                api,
                `SSRM expandAll strategy: getState captures RowGroupBulkExpansionState, setState  setup`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── medals "Medals" width:200
            `);
            await new GridRows(
                api,
                `SSRM expandAll strategy: getState captures RowGroupBulkExpansionState, setState  setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF_GROUP collapsed id:rowIndex:0
            `);
            await waitForNoLoadingRows(api);

            // Expand all — switches to ExpandAllStrategy
            api.expandAll();
            await new GridRows(
                api,
                `SSRM expandAll strategy: getState captures RowGroupBulkExpansionState, setState  after expandAll`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── filler id:rowIndex:1
                └─┬ GROUP-leafGroup id:fr ag-Grid-AutoColumn:"France" country:"France"
                · └── filler id:rowIndex:3
            `);
            await waitForNoLoadingRows(api);

            // Collapse France individually — recorded as an exception in ExpandAllStrategy
            api.setRowNodeExpanded(api.getRowNode('fr')!, false);
            await new GridRows(
                api,
                `SSRM expandAll strategy: getState captures RowGroupBulkExpansionState, setState  after setRowNodeExpanded`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── LEAF id:Ireland-leaf country:"Ireland" medals:1
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
            await asyncSetTimeout(0); // allow debounced state update to flush

            const savedState = api.getState();
            expect(savedState.ssrmRowGroupExpansion).toEqual({
                expandAll: true,
                invertedRowGroupIds: ['fr'],
            });
            expect(savedState.rowGroupExpansion).toBeUndefined();

            // Collapse all to reset state
            api.collapseAll();
            await new GridRows(
                api,
                `SSRM expandAll strategy: getState captures RowGroupBulkExpansionState, setState  after collapseAll`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── GROUP-leafGroup collapsed id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
            expect(api.getRowNode('ie')!.expanded).toBe(false);
            expect(api.getRowNode('fr')!.expanded).toBe(false);

            // Restore saved state — previously broken (ssrmRowGroupExpansion was ignored)
            api.setState(savedState);
            await waitForNoLoadingRows(api);

            // Ireland should be expanded (expandAll: true), France collapsed (in invertedRowGroupIds)
            expect(api.getRowNode('ie')!.expanded).toBe(true);
            expect(api.getRowNode('fr')!.expanded).toBe(false);
        });

        // Ireland expanded, France collapsed, under the expandAll strategy.
        const createIrelandOnlyExpandedGrid = async (id: string) => {
            const api = gridsManager.createGrid(id, {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide',
                serverSideDatasource: twoGroupsOneLeafEach,
                getRowId: (params) => params.data.id,
                ssrmExpandAllAffectsAllRows: true,
            });
            await waitForNoLoadingRows(api);
            api.expandAll();
            await waitForNoLoadingRows(api);
            api.setRowNodeExpanded(api.getRowNode('fr')!, false);
            await waitForNoLoadingRows(api);
            await asyncSetTimeout(0); // allow debounced state update to flush
            return api;
        };

        const irelandOnlyExpanded = { expandAll: true, invertedRowGroupIds: ['fr'] };

        test('SSRM expandAll strategy: setState without ssrmRowGroupExpansion collapses the groups', async () => {
            const api = await createIrelandOnlyExpandedGrid('ssrmOmittedCollapses');
            expect(api.getState().ssrmRowGroupExpansion).toEqual(irelandOnlyExpanded);

            const withoutSection = structuredClone(api.getState());
            delete withoutSection.ssrmRowGroupExpansion;

            api.setState(withoutSection);
            await waitForNoLoadingRows(api);

            expect(api.getRowNode('ie')!.expanded).toBe(false);
            expect(api.getDisplayedRowCount()).toBe(2);
        });

        test.each([
            { name: 'omits it', otherExpansion: undefined },
            {
                name: 'carries a different one',
                otherExpansion: { expandAll: true, invertedRowGroupIds: ['ie'] },
            },
        ])(
            'SSRM expandAll strategy: setState ignoring ssrmRowGroupExpansion keeps the groups as they are when the state $name',
            async (row) => {
                const api = await createIrelandOnlyExpandedGrid('ssrmIgnoredExpansion');

                const state = structuredClone(api.getState());
                if (row.otherExpansion) {
                    state.ssrmRowGroupExpansion = row.otherExpansion;
                } else {
                    delete state.ssrmRowGroupExpansion;
                }

                api.setState(state, ['ssrmRowGroupExpansion']);
                await waitForNoLoadingRows(api);
                await asyncSetTimeout(0);

                expect(api.getRowNode('ie')!.expanded).toBe(true);
                expect(api.getRowNode('fr')!.expanded).toBe(false);
                // Ireland, its leaf, France
                expect(api.getDisplayedRowCount()).toBe(3);
                expect(api.getState().ssrmRowGroupExpansion).toEqual(irelandOnlyExpanded);
            }
        );

        test('SSRM expandAll strategy: an ignored rowGroupExpansion in setState expands no group', async () => {
            const api = await createIrelandOnlyExpandedGrid('ssrmIgnoredClientExpansion');

            const state = structuredClone(api.getState());
            delete state.ssrmRowGroupExpansion;
            state.rowGroupExpansion = { expandedRowGroupIds: ['fr'], collapsedRowGroupIds: [] };

            api.setState(state, ['rowGroupExpansion']);
            await waitForNoLoadingRows(api);
            await asyncSetTimeout(0);

            expect(api.getRowNode('ie')!.expanded).toBe(false);
            expect(api.getRowNode('fr')!.expanded).toBe(false);
            expect(api.getDisplayedRowCount()).toBe(2);
        });

        test('SSRM expandAll strategy: initialState with ssrmRowGroupExpansion restores on grid creation', async () => {
            // Tests the gridInitializing path: ssrmRowGroupExpansion must be checked (not just
            // rowGroupExpansion) when deciding whether to call setRowGroupExpansionState.
            const datasource: IServerSideDatasource = {
                getRows({ request, success }: IServerSideGetRowsParams) {
                    if (request.groupKeys.length === 0) {
                        success({
                            rowData: [
                                { id: 'ie', country: 'Ireland' },
                                { id: 'fr', country: 'France' },
                            ],
                        });
                    } else {
                        success({
                            rowData: [{ id: `${request.groupKeys[0]}-leaf`, country: request.groupKeys[0], medals: 1 }],
                        });
                    }
                },
            };

            const gridOpts = {
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'medals' }],
                rowModelType: 'serverSide' as const,
                serverSideDatasource: datasource,
                getRowId: ({ data }: any) => data.id,
                ssrmExpandAllAffectsAllRows: true,
                initialState: {
                    ssrmRowGroupExpansion: { expandAll: true, invertedRowGroupIds: ['fr'] },
                },
            };

            const api = gridsManager.createGrid('ssrmBulkInit', gridOpts);
            await new GridColumns(
                api,
                `SSRM expandAll strategy: initialState with ssrmRowGroupExpansion restores on gri setup`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── medals "Medals" width:200
            `);
            await new GridRows(
                api,
                `SSRM expandAll strategy: initialState with ssrmRowGroupExpansion restores on gri setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF_GROUP collapsed id:rowIndex:0
            `);
            await waitForNoLoadingRows(api);

            // Ireland should be expanded (expandAll: true), France collapsed (in invertedRowGroupIds)
            expect(api.getRowNode('ie')!.expanded).toBe(true);
            expect(api.getRowNode('fr')!.expanded).toBe(false);
            await new GridRows(
                api,
                `SSRM expandAll strategy: initialState with ssrmRowGroupExpansion restores on gri final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ GROUP-leafGroup id:ie ag-Grid-AutoColumn:"Ireland" country:"Ireland"
                │ └── LEAF id:Ireland-leaf country:"Ireland" medals:1
                └── GROUP-leafGroup collapsed id:fr ag-Grid-AutoColumn:"France" country:"France"
            `);
        });

        describe('SSRM expandAll strategy: a row-shape change that collapses every group resets ssrmRowGroupExpansion to the default', () => {
            const olympian = (country: string, year: number, sport: string, gold: number) => ({
                athlete: `${country} ${year}`,
                age: 25,
                country,
                year,
                date: `01/01/${year}`,
                sport,
                gold,
                silver: 0,
                bronze: 0,
                total: gold,
            });
            const olympians = [
                olympian('USA', 2000, 'Swimming', 1),
                olympian('USA', 2004, 'Cycling', 2),
                olympian('Russia', 2000, 'Swimming', 3),
                olympian('Russia', 2004, 'Cycling', 4),
            ];

            const countryYearGetRowId = ({ data, level, parentKeys }: GetRowIdParams): string =>
                [...(parentKeys ?? []), level === 0 ? data.country : data.year].join('-');

            const createExpandAllGrid = async (id: string, pivotMode: boolean) => {
                const api = gridsManager.createGrid(id, {
                    columnDefs: [
                        { field: 'country', rowGroup: true, hide: true },
                        { field: 'year', rowGroup: true, hide: true },
                        { field: 'sport', pivot: true },
                        { field: 'gold', aggFunc: 'sum' },
                    ],
                    rowModelType: 'serverSide',
                    serverSideDatasource: createServerSideDatasource(createFakeServer(olympians)),
                    getRowId: countryYearGetRowId,
                    ssrmExpandAllAffectsAllRows: true,
                    pivotMode,
                });
                await waitForNoLoadingRows(api);

                api.expandAll();
                await waitForNoLoadingRows(api);
                await asyncSetTimeout(0); // allow debounced state update to flush

                // Premise: the bulk expand-all took effect on the country groups, and the state says so.
                expect(displayedGroups(api, 0)).toEqual([
                    { id: 'Russia', expanded: true },
                    { id: 'USA', expanded: true },
                ]);
                expect(api.getState().ssrmRowGroupExpansion).toEqual({ expandAll: true, invertedRowGroupIds: [] });
                return api;
            };

            const displayedGroups = (api: GridApi, level?: number) => {
                const rows: { id: string | undefined; expanded: boolean }[] = [];
                for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                    const node = api.getDisplayedRowAtIndex(i)!;
                    if (node.group && (level === undefined || node.level === level)) {
                        rows.push({ id: node.id, expanded: !!node.expanded });
                    }
                }
                return rows;
            };

            const defaultExpansion = { expandedRowGroupIds: [], collapsedRowGroupIds: [] };

            const collapsedCountries = [
                { id: 'Russia', expanded: false },
                { id: 'USA', expanded: false },
            ];

            test.skip('turning pivot mode on after expandAll', async () => {
                const api = await createExpandAllGrid('ssrmExpandAllThenPivotMode', false);
                expect(displayedGroups(api)).toEqual([
                    { id: 'Russia', expanded: true },
                    { id: 'Russia-2000', expanded: true },
                    { id: 'Russia-2004', expanded: true },
                    { id: 'USA', expanded: true },
                    { id: 'USA-2000', expanded: true },
                    { id: 'USA-2004', expanded: true },
                ]);

                api.setGridOption('pivotMode', true);
                await waitForNoLoadingRows(api);
                await asyncSetTimeout(0); // allow debounced state update to flush

                expect(displayedGroups(api)).toEqual(collapsedCountries);
                expect(api.getDisplayedRowCount()).toBe(collapsedCountries.length);
                expect(api.getState().ssrmRowGroupExpansion).toEqual(defaultExpansion);
            });

            test.skip('removing the pivot columns after expandAll in pivot mode', async () => {
                const api = await createExpandAllGrid('ssrmExpandAllThenNoPivotColumns', true);

                api.setPivotColumns([]);
                await waitForNoLoadingRows(api);
                await asyncSetTimeout(0); // allow debounced state update to flush

                expect(displayedGroups(api)).toEqual(collapsedCountries);
                expect(api.getDisplayedRowCount()).toBe(collapsedCountries.length);
                expect(api.getState().ssrmRowGroupExpansion).toEqual(defaultExpansion);
            });
        });

        test('CSRM: getState reflects new node IDs after group column change via setGridOption', async () => {
            // expansion state is cached by node id, which a re-group from new column definitions changes
            const api = gridsManager.createGrid('csrmRegroup', {
                columnDefs: [
                    { field: 'sport', rowGroup: true, hide: true },
                    { field: 'name', rowGroup: false, hide: true },
                    { field: 'age' },
                ],
                rowData: defaultRowData,
                getRowId: ({ data }) => data.id,
            });
            await new GridColumns(
                api,
                `CSRM: getState reflects new node IDs after group column change via setGridOption setup`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── age "Age" width:200
            `);
            await new GridRows(
                api,
                `CSRM: getState reflects new node IDs after group column change via setGridOption setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF hidden id:1 sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                │ └── LEAF hidden id:2 sport:"Tennis" name:"Bob" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF hidden id:3 sport:"Golf" name:"Charlie" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball"
                │ └── LEAF hidden id:4 sport:"Basketball" name:"David" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF hidden id:5 sport:"Swimming" name:"Eve" age:32
            `);

            // expandAll uses the synchronous onGroupExpandedOrCollapsed path
            api.expandAll();
            await new GridRows(
                api,
                `CSRM: getState reflects new node IDs after group column change via setGridOption after expandAll`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF id:1 sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                │ └── LEAF id:2 sport:"Tennis" name:"Bob" age:25
                ├─┬ LEAF_GROUP id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                │ └── LEAF id:3 sport:"Golf" name:"Charlie" age:35
                ├─┬ LEAF_GROUP id:row-group-sport-Basketball ag-Grid-AutoColumn:"Basketball"
                │ └── LEAF id:4 sport:"Basketball" name:"David" age:28
                └─┬ LEAF_GROUP id:row-group-sport-Swimming ag-Grid-AutoColumn:"Swimming"
                · └── LEAF id:5 sport:"Swimming" name:"Eve" age:32
            `);
            await asyncSetTimeout(0);
            expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toContain('row-group-sport-Football');

            // Switch grouping to name — all sport-based IDs are gone
            api.setGridOption('columnDefs', [
                { field: 'sport', rowGroup: false, hide: true },
                { field: 'name', rowGroup: true, hide: true },
                { field: 'age' },
            ]);
            await new GridColumns(
                api,
                `CSRM: getState reflects new node IDs after group column change via setGridOption after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── age "Age" width:200
            `);
            await new GridRows(
                api,
                `CSRM: getState reflects new node IDs after group column change via setGridOption after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP collapsed id:row-group-name-Alice ag-Grid-AutoColumn:"Alice"
                │ └── LEAF hidden id:1 sport:"Football" name:"Alice" age:30
                ├─┬ LEAF_GROUP collapsed id:row-group-name-Bob ag-Grid-AutoColumn:"Bob"
                │ └── LEAF hidden id:2 sport:"Tennis" name:"Bob" age:25
                ├─┬ LEAF_GROUP collapsed id:row-group-name-Charlie ag-Grid-AutoColumn:"Charlie"
                │ └── LEAF hidden id:3 sport:"Golf" name:"Charlie" age:35
                ├─┬ LEAF_GROUP collapsed id:row-group-name-David ag-Grid-AutoColumn:"David"
                │ └── LEAF hidden id:4 sport:"Basketball" name:"David" age:28
                └─┬ LEAF_GROUP collapsed id:row-group-name-Eve ag-Grid-AutoColumn:"Eve"
                · └── LEAF hidden id:5 sport:"Swimming" name:"Eve" age:32
            `);
            await asyncSetTimeout(0);

            // Cached state must reflect the new name-based IDs, not stale sport-based IDs
            const expansion = api.getState().rowGroupExpansion;
            expect(expansion?.expandedRowGroupIds ?? []).toEqual([]);
        });

        test('CSRM: getState reports the groups groupDefaultExpanded opens once the row groups change', async () => {
            const api = gridsManager.createGrid('csrmDefaultExpanded', {
                columnDefs: [{ field: 'sport', hide: true }, { field: 'name' }],
                rowData: defaultRowData.slice(0, 3),
                getRowId: ({ data }) => data.id,
                groupDefaultExpanded: -1,
            });
            expect(api.getState().rowGroupExpansion?.expandedRowGroupIds ?? []).toEqual([]);

            api.setRowGroupColumns(['sport']);
            await new GridRows(api, 'grouped by sport').check(`
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP id:row-group-sport-Football ag-Grid-AutoColumn:"Football"
                │ └── LEAF id:1 sport:"Football" name:"Alice"
                ├─┬ LEAF_GROUP id:row-group-sport-Tennis ag-Grid-AutoColumn:"Tennis"
                │ └── LEAF id:2 sport:"Tennis" name:"Bob"
                └─┬ LEAF_GROUP id:row-group-sport-Golf ag-Grid-AutoColumn:"Golf"
                · └── LEAF id:3 sport:"Golf" name:"Charlie"
            `);
            expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual([
                'row-group-sport-Football',
                'row-group-sport-Tennis',
                'row-group-sport-Golf',
            ]);
        });

        // TODO: disabled due to AG-18919 - re-enable once fixed
        test.skip('CSRM: getState lists the expanded groups right after new column definitions regroup the rows', async () => {
            const api = gridsManager.createGrid('csrmRegroupByColumnDefs', {
                columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }],
                rowData: defaultRowData.slice(0, 2),
                getRowId: (params) => params.data.id,
                groupDefaultExpanded: -1,
            });
            await waitFor(
                () =>
                    expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual([
                        'row-group-sport-Football',
                        'row-group-sport-Tennis',
                    ]),
                { interval: 5 }
            );

            api.setGridOption('columnDefs', [
                { field: 'sport', rowGroup: false },
                { field: 'name', rowGroup: true, hide: true },
            ]);
            const now = api.getState().rowGroupExpansion?.expandedRowGroupIds;
            await asyncSetTimeout(0);
            const later = api.getState().rowGroupExpansion?.expandedRowGroupIds;

            const regrouped = ['row-group-name-Alice', 'row-group-name-Bob'];
            expect({ now, later }).toEqual({ now: regrouped, later: regrouped });
        });

        test.skip('CSRM: an initialState rowGroupExpansion is listed by getState, and expands its group, once rowData arrives after a column update', async () => {
            const expandedIds = (api: GridApi) => api.getState().rowGroupExpansion?.expandedRowGroupIds;
            const columnDefs = [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }];
            const api = gridsManager.createGrid('csrmInitialExpansionBeforeRows', {
                columnDefs,
                initialState: { rowGroupExpansion: { expandedRowGroupIds: ['row-group-sport-Tennis'] } },
            });
            expect(expandedIds(api)).toEqual(['row-group-sport-Tennis']);

            api.setGridOption('columnDefs', [...columnDefs, { field: 'age' }]);
            await asyncSetTimeout(0);
            expect(expandedIds(api)).toEqual(['row-group-sport-Tennis']);

            api.setGridOption('rowData', defaultRowData.slice(0, 2));
            await waitFor(() => expect(api.getRowNode('row-group-sport-Tennis')?.expanded).toBe(true), {
                interval: 5,
            });
            expect(expandedIds(api)).toEqual(['row-group-sport-Tennis']);
        });

        test('CSRM: getState and stateUpdated list the groups groupDefaultExpanded opens when new column definitions add row grouping', async () => {
            let lastState: GridState | undefined;
            const api = gridsManager.createGrid('csrmGroupByColumnDefs', {
                columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'v', aggFunc: 'sum' }],
                rowData: [
                    { country: 'A', sport: 'x', v: 1 },
                    { country: 'B', sport: 'y', v: 2 },
                ],
                groupDefaultExpanded: -1,
                onStateUpdated: (event) => {
                    lastState = event.state;
                },
            });
            const groupIds = () => {
                const ids: string[] = [];
                api.forEachNode((node) => {
                    if (node.group) {
                        ids.push(node.id!);
                    }
                });
                return ids.sort();
            };
            expect({
                groups: groupIds(),
                expanded: api.getState().rowGroupExpansion?.expandedRowGroupIds ?? [],
            }).toEqual({ groups: [], expanded: [] });

            api.setGridOption('columnDefs', [
                { field: 'country', rowGroup: true },
                { field: 'sport' },
                { field: 'v', aggFunc: 'sum' },
            ]);

            await waitFor(
                () => {
                    const groups = groupIds();
                    const expandedNow = [...(api.getState().rowGroupExpansion?.expandedRowGroupIds ?? [])].sort();
                    const expandedEvent = [...(lastState?.rowGroupExpansion?.expandedRowGroupIds ?? [])].sort();
                    expect({ groups: groups.length, expandedNow, expandedEvent }).toEqual({
                        groups: 2,
                        expandedNow: groups,
                        expandedEvent: groups,
                    });
                },
                { interval: 5 }
            );
        });

        test('CSRM: getState and stateUpdated list the groups groupDefaultExpanded opens when new column definitions change the keyCreator of the row group column', async () => {
            let lastState: GridState | undefined;
            const api = gridsManager.createGrid('csrmGroupKeyCreatorChange', {
                columnDefs: [
                    { field: 'country', rowGroup: true, keyCreator: (p) => 'k1-' + p.value },
                    { field: 'v', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'A', v: 1 },
                    { country: 'B', v: 2 },
                ],
                groupDefaultExpanded: -1,
                onStateUpdated: (event) => {
                    lastState = event.state;
                },
            });
            const groups = () => {
                const ids: string[] = [];
                const keys: string[] = [];
                api.forEachNode((node) => {
                    if (node.group) {
                        ids.push(node.id!);
                        keys.push(node.key!);
                    }
                });
                return { ids: ids.sort(), keys: keys.sort() };
            };
            const expandedIds = () => [...(api.getState().rowGroupExpansion?.expandedRowGroupIds ?? [])].sort();

            await waitFor(
                () => {
                    const { ids, keys } = groups();
                    expect({ keyPrefixes: keys.map((key) => key.slice(0, 3)), expanded: expandedIds() }).toEqual({
                        keyPrefixes: ['k1-', 'k1-'],
                        expanded: ids,
                    });
                },
                { interval: 5 }
            );

            api.setGridOption('columnDefs', [
                { field: 'country', rowGroup: true, keyCreator: (p) => 'k2-' + p.value },
                { field: 'v', aggFunc: 'sum' },
            ]);

            await waitFor(
                () => {
                    const { ids, keys } = groups();
                    const expandedEvent = [...(lastState?.rowGroupExpansion?.expandedRowGroupIds ?? [])].sort();
                    expect({
                        keyPrefixes: keys.map((key) => key.slice(0, 3)),
                        expandedNow: expandedIds(),
                        expandedEvent,
                    }).toEqual({
                        keyPrefixes: ['k2-', 'k2-'],
                        expandedNow: ids,
                        expandedEvent: ids,
                    });
                },
                { interval: 5 }
            );
        });

        test('should capture pagination state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                pagination: true,
                paginationPageSize: 2,
                paginationPageSizeSelector: [2],
            });
            await new GridColumns(api, `should capture pagination state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture pagination state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Go to page 2
            api.paginationGoToPage(1);
            expect(api.getState().pagination).toEqual({
                page: 1,
                pageSize: 2,
            });
            api.paginationGoToLastPage();
            expect(api.getState().pagination).toEqual({
                page: 2,
                pageSize: 2,
            });
            api.paginationGoToFirstPage();
            expect(api.getState().pagination).toEqual({
                page: 0,
                pageSize: 2,
            });
            api.paginationGoToNextPage();
            expect(api.getState().pagination).toEqual({
                page: 1,
                pageSize: 2,
            });
            api.paginationGoToPreviousPage();
            expect(api.getState().pagination).toEqual({
                page: 0,
                pageSize: 2,
            });
            await new GridRows(api, `should capture pagination state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });

        test('setState applies its pagination section to the rows its own call leaves after clearing the filter', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'id' }, { field: 'name' }, { field: 'age', filter: 'agNumberColumnFilter' }],
                rowData: defaultRowData,
                pagination: true,
                paginationPageSize: 2,
                paginationPageSizeSelector: [2],
            });
            // Premises: the filter keeps 3 rows, so 2 pages.
            api.setFilterModel({ age: { filterType: 'number', type: 'greaterThan', filter: 29 } });
            await waitFor(() => expect(api.paginationGetRowCount()).toBe(3), { timeout: 500, interval: 5 });
            expect(api.paginationGetTotalPages()).toBe(2);

            // No filter section: the call clears the filter (5 rows, 3 pages), so page 2 exists in it.
            api.setState({ pagination: { page: 2, pageSize: 2 } });

            await waitFor(() => expect(api.paginationGetRowCount()).toBe(5), { timeout: 500, interval: 5 });
            expect({
                totalPages: api.paginationGetTotalPages(),
                currentPage: api.paginationGetCurrentPage(),
                statePagination: api.getState().pagination,
            }).toEqual({ totalPages: 3, currentPage: 2, statePagination: { page: 2, pageSize: 2 } });
        });

        test('should capture row pinning state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                enableRowPinning: true,
            });
            await new GridColumns(api, `should capture row pinning state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture row pinning state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Apply row pinning state
            api.setState({
                rowPinning: {
                    top: ['0'],
                    bottom: ['1'],
                },
            });

            expect(api.getState().rowPinning).toEqual({ bottom: ['1'], top: ['0'] });
            await new GridRows(api, `should capture row pinning state final state`).check(`
                PINNED_TOP id:t-top-0 id:"1" name:"Alice" age:30 sport:"Football"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                PINNED_BOTTOM id:b-bottom-1 id:"2" name:"Bob" age:25 sport:"Tennis"
            `);
        });

        test('should capture filter state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                defaultColDef: { filter: 'agTextColumnFilter' },
            });
            await new GridColumns(api, `should capture filter state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture filter state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().filter).toBeUndefined();

            // Apply filter - using the filter manager API
            api.setFilterModel({
                name: { filterType: 'text', type: 'startsWith', filter: 'A' },
            });
            await new GridRows(api, `should capture filter state after setFilterModel`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
            `);

            await waitFor(
                () =>
                    expect(api.getState().filter).toEqual({
                        advancedFilterModel: undefined,
                        columnFilterState: undefined,
                        filterModel: {
                            name: {
                                filter: 'A',
                                filterType: 'text',
                                type: 'startsWith',
                            },
                        },
                        selectableFilters: undefined,
                    }),
                { interval: 5 }
            );
        });

        test('setState with an empty filter state clears active filters', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                defaultColDef: { filter: 'agTextColumnFilter' },
            });

            // Apply a filter and capture the state with filters active
            api.setFilterModel({ name: { filterType: 'text', type: 'startsWith', filter: 'A' } });
            const stateWithFilter = await waitFor(
                () => {
                    const state = api.getState();
                    expect(state.filter?.filterModel).toEqual({
                        name: { filterType: 'text', type: 'startsWith', filter: 'A' },
                    });
                    return state;
                },
                { interval: 5 }
            );

            // Clear filters and capture the state with no filters
            api.setFilterModel(null);
            const stateWithoutFilter = await waitFor(
                () => {
                    const state = api.getState();
                    expect(state.filter).toBeUndefined();
                    return state;
                },
                { interval: 5 }
            );
            expect(stateWithoutFilter.filter).toBeUndefined();

            // Restore the filtered state
            api.setState(stateWithFilter);
            await new GridRows(api, `setState restores filter`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
            `);

            // Restoring the empty state must clear the active filters
            api.setState(stateWithoutFilter);
            await new GridRows(api, `setState clears filter`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });

        test('setState with an empty state clears active selectable filters', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                defaultColDef: { filter: 'agSelectableColumnFilter' },
                sideBar: 'filters-new',
                enableFilterHandlers: true,
            });

            // Activate a selectable filter via state restore
            api.setState({ filter: { selectableFilters: { name: 0 } } });
            await waitFor(() => expect(api.getState().filter?.selectableFilters).toEqual({ name: 0 }), { interval: 5 });

            // Restoring a state without a filter section must clear the active selectable filter
            api.setState({});
            await waitFor(() => expect(api.getState().filter).toBeUndefined(), { interval: 5 });
        });

        test('should serialise bigint filter state and rehydrate on setState', async () => {
            const columnDefs = [{ field: 'id', cellDataType: 'bigint', filter: 'agBigIntColumnFilter' }];
            const rowData = [{ id: 1n }, { id: 2n }, { id: 3n }];

            const api = gridsManager.createGrid('bigIntStateSource', {
                columnDefs,
                rowData,
            });
            await new GridColumns(api, `should serialise bigint filter state and rehydrate on setState setup`)
                .checkColumns(`
                    CENTER
                    └── id "Id" width:200
                `);
            await new GridRows(api, `should serialise bigint filter state and rehydrate on setState setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1n"
                ├── LEAF id:1 id:"2n"
                └── LEAF id:2 id:"3n"
            `);

            api.setFilterModel({
                id: { filterType: 'bigint', type: 'equals', filter: '2n' },
            });
            await new GridRows(
                api,
                `should serialise bigint filter state and rehydrate on setState after setFilterModel`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 id:"2n"
            `);

            const savedState = await waitFor(
                () => {
                    const state = api.getState();
                    expect(state.filter?.filterModel?.id?.filter).toBe('2n');
                    return state;
                },
                { interval: 5 }
            );

            const api2 = gridsManager.createGrid('bigIntStateTarget', {
                columnDefs,
                rowData,
            });

            api2.setState(savedState as GridState);

            await waitFor(() => expect(api2.getFilterModel()?.id?.filter).toBe('2n'), { interval: 5 });
        });

        test('setState filter restore fires onFilterChanged with source "api", not "columnFilter"', async () => {
            const sources: (string | undefined)[] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                defaultColDef: { filter: 'agTextColumnFilter' },
                onFilterChanged: (e) => sources.push(e.source),
            });

            api.setState({
                filter: { filterModel: { name: { filterType: 'text', type: 'startsWith', filter: 'A' } } },
            } as GridState);
            // Gate on the first filter event arriving — the row count cannot be used here, as it can
            // already be 1 before the restore lands, which would make the gate resolve on tick 0.
            await waitFor(() => expect(sources.length).toBeGreaterThan(0), { interval: 5 });
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1), { interval: 5 });
            // Negative assertion over the event *tail*: no positive signal can prove a later filter
            // event carrying the wrong source will not arrive, so hold an observation window open.
            // eslint-disable-next-line no-restricted-syntax -- window in which a late, wrongly-sourced onFilterChanged would arrive
            await asyncSetTimeout(10);

            expect(sources.every((s) => s === 'api')).toBe(true);
        });

        test('initialState filter restore fires onFilterChanged with source "gridInitializing"', async () => {
            const sources: (string | undefined)[] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                defaultColDef: { filter: 'agTextColumnFilter' },
                initialState: {
                    filter: { filterModel: { name: { filterType: 'text', type: 'startsWith', filter: 'A' } } },
                },
                onFilterChanged: (e) => sources.push(e.source),
            });
            // Gate on the first filter event arriving — the row count cannot be used here, as it can
            // already be 1 before the restore lands, which would make the gate resolve on tick 0.
            await waitFor(() => expect(sources.length).toBeGreaterThan(0), { interval: 5 });
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1), { interval: 5 });
            // Negative assertion over the event *tail* — see the setState twin above.
            // eslint-disable-next-line no-restricted-syntax -- window in which a late, wrongly-sourced onFilterChanged would arrive
            await asyncSetTimeout(10);

            expect(sources.every((s) => s === 'gridInitializing')).toBe(true);
        });

        describe('a filter set before row data is first provided lands after the initial state filter', () => {
            const columnDefs = [
                { field: 'name', filter: 'agTextColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ];
            const namesA = { name: { filterType: 'text', type: 'startsWith', filter: 'A' } };

            test('setFilterModel(null) clears it', async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    initialState: { filter: { filterModel: namesA } },
                });
                api.setFilterModel(null);
                api.setGridOption('rowData', defaultRowData);
                await new GridRows(api, 'initial state filter cleared').check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 name:"Alice" age:30
                    ├── LEAF id:1 name:"Bob" age:25
                    ├── LEAF id:2 name:"Charlie" age:35
                    ├── LEAF id:3 name:"David" age:28
                    └── LEAF id:4 name:"Eve" age:32
                `);
                expect(api.getFilterModel()).toEqual({});
            });

            test('setColumnFilterModel adds to it', async () => {
                const age = { filterType: 'number', type: 'greaterThan', filter: 29 };
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    initialState: { filter: { filterModel: namesA } },
                });
                void api.setColumnFilterModel('age', age);
                api.setGridOption('rowData', [...defaultRowData, { id: '6', name: 'Amy', age: 20, sport: 'Golf' }]);
                await new GridRows(api, 'initial state and column filters both applied').check(`
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0 name:"Alice" age:30
                `);
                expect(api.getFilterModel()).toEqual({ ...namesA, age });
            });

            test('setState replaces it', async () => {
                const filterModel = { age: { filterType: 'number', type: 'greaterThan', filter: 31 } };
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    initialState: { filter: { filterModel: namesA } },
                });
                api.setState({ filter: { filterModel } });
                api.setGridOption('rowData', defaultRowData);
                await new GridRows(api, 'restored state applied').check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:2 name:"Charlie" age:35
                    └── LEAF id:4 name:"Eve" age:32
                `);
                expect(api.getFilterModel()).toEqual(filterModel);
            });

            test('setAdvancedFilterModel(null) clears it', async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    enableAdvancedFilter: true,
                    initialState: {
                        filter: {
                            advancedFilterModel: { filterType: 'text', colId: 'name', type: 'startsWith', filter: 'A' },
                        },
                    },
                });
                api.setAdvancedFilterModel(null);
                api.setGridOption('rowData', defaultRowData);
                await new GridRows(api, 'initial state advanced filter cleared').check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 name:"Alice" age:30
                    ├── LEAF id:1 name:"Bob" age:25
                    ├── LEAF id:2 name:"Charlie" age:35
                    ├── LEAF id:3 name:"David" age:28
                    └── LEAF id:4 name:"Eve" age:32
                `);
                expect(api.getAdvancedFilterModel()).toBeNull();
            });
        });
    });

    describe('the state a rows refresh changes', () => {
        const rows = [
            { id: '1', country: 'A', name: 'Alice', age: 30 },
            { id: '2', country: 'A', name: 'Bob', age: 25 },
            { id: '3', country: 'B', name: 'Carl', age: 35 },
            { id: '4', country: 'B', name: 'Dana', age: 28 },
            { id: '5', country: 'C', name: 'Eve', age: 32 },
            { id: '6', country: 'C', name: 'Finn', age: 41 },
            { id: '7', country: 'D', name: 'Gil', age: 22 },
            { id: '8', country: 'D', name: 'Hal', age: 52 },
        ];

        // creates the grid and returns the sources of each later stateUpdated, once the initial state has settled
        const createAndListen = async (options: GridOptions) => {
            const sources: string[][] = [];
            let rendered = false;
            const api = gridsManager.createGrid('myGrid', {
                rowData: rows,
                getRowId: (params) => params.data.id,
                ...options,
                onFirstDataRendered: () => {
                    rendered = true;
                },
            });
            api.addEventListener('stateUpdated', (e) => sources.push(e.sources));
            // the first data rendered stage raises the last gridInitializing update, once the rows are drawn
            await waitFor(() => expect(rendered && sources.flat().includes('gridInitializing')).toBe(true), {
                interval: 5,
            });
            await asyncSetTimeout(0);
            sources.length = 0;
            return { api, sources };
        };

        // a filter reports itself, then the page its refresh moved to
        test.skip.each<[string, (api: GridApi) => void, string[][]]>([
            [
                'a filter',
                (api) => api.setFilterModel({ age: { filterType: 'number', type: 'greaterThan', filter: 40 } }),
                [['filter', 'pagination']],
            ],
            ['new rowData', (api) => api.setGridOption('rowData', rows.slice(0, 2)), [['pagination']]],
            [
                'a transaction',
                (api) => {
                    api.applyTransaction({ remove: rows.slice(2) });
                },
                [['pagination']],
            ],
        ])(
            '%s leaving fewer pages moves the pagination state to the page the grid shows',
            async (_, refresh, reported) => {
                const { api, sources } = await createAndListen({
                    columnDefs: [{ field: 'name' }, { field: 'age', filter: 'agNumberColumnFilter' }],
                    pagination: true,
                    paginationPageSize: 3,
                    paginationPageSizeSelector: false,
                });
                api.paginationGoToPage(2);
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                expect(api.getState().pagination).toEqual({ page: 2, pageSize: 3 });
                sources.length = 0;

                refresh(api);
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);

                expect({ page: api.paginationGetCurrentPage(), state: api.getState().pagination, sources }).toEqual({
                    page: 0,
                    state: { page: 0, pageSize: 3 },
                    sources: reported,
                });
            }
        );

        test.each<[string, (api: GridApi) => void]>([
            [
                'applyColumnState',
                (api) =>
                    api.applyColumnState({
                        state: [
                            { colId: 'country', rowGroup: false },
                            { colId: 'name', rowGroup: true },
                        ],
                    }),
            ],
        ])('a regroup through %s reports the row grouping before the expansion it resets', async (_, regroup) => {
            const grid = await createAndListen({
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'name' }, { field: 'age' }],
                groupDefaultExpanded: -1,
            });

            regroup(grid.api);
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(grid.sources).toEqual([['rowGroup', 'rowGroupExpansion']]);
        });

        test.skip.each<[string, (api: GridApi) => void]>([
            [
                'new rowData',
                (api) => api.setGridOption('rowData', [...rows, { id: '9', country: 'E', name: 'Ivy', age: 19 }]),
            ],
            [
                'a transaction',
                (api) => {
                    api.applyTransaction({ add: [{ id: '9', country: 'E', name: 'Ivy', age: 19 }] });
                },
            ],
        ])('getState lists at once the group %s adds, which groupDefaultExpanded opens', async (_, add) => {
            const grid = await createAndListen({
                columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'name' }],
                groupDefaultExpanded: -1,
            });

            add(grid.api);

            // every group, in row order
            expect(grid.api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual([
                'row-group-country-A',
                'row-group-country-B',
                'row-group-country-C',
                'row-group-country-D',
                'row-group-country-E',
            ]);
        });
    });

    // ===== CELL STATE TESTS =====
    describe('Cell State', () => {
        test('should capture focused cell state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should capture focused cell state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture focused cell state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Focus a cell
            api.setFocusedCell(0, 'name');

            await waitFor(
                () =>
                    expect(api.getState().focusedCell).toEqual({
                        colId: 'name',
                        rowIndex: 0,
                        rowPinned: null,
                    }),
                { interval: 5 }
            );
            await new GridRows(api, `should capture focused cell state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });

        test('should capture cell selection state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                cellSelection: true,
            });
            await new GridColumns(api, `should capture cell selection state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture cell selection state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['name'] });

            await waitFor(
                () =>
                    expect(api.getState().cellSelection).toEqual({
                        cellRanges: [
                            {
                                colIds: ['name'],
                                endRow: {
                                    rowIndex: 1,
                                    rowPinned: undefined,
                                },
                                id: undefined,
                                startColId: 'name',
                                startRow: {
                                    rowIndex: 0,
                                    rowPinned: undefined,
                                },
                                type: undefined,
                            },
                        ],
                    }),
                { interval: 5 }
            );

            api.clearCellSelection();

            expect(api.getState().cellSelection).toEqual(undefined);
            await new GridRows(api, `should capture cell selection state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });

        test('should capture scroll state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: [
                    ...defaultRowData,
                    ...defaultRowData,
                    ...defaultRowData,
                    ...defaultRowData,
                    ...defaultRowData,
                    ...defaultRowData,
                ],
            });
            await new GridColumns(api, `should capture scroll state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture scroll state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:5 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:6 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:7 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:8 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:9 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:10 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:11 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:12 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:13 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:14 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:15 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:16 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:17 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:18 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:19 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:20 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:21 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:22 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:23 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:24 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:25 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:26 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:27 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:28 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:29 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().scroll).toEqual(undefined);

            api.ensureIndexVisible(20);

            await waitFor(
                () =>
                    expect(api.getState().scroll).toEqual({
                        left: 0,
                        top: 840,
                    }),
                { interval: 5 }
            );
            await new GridRows(api, `should capture scroll state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:5 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:6 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:7 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:8 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:9 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:10 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:11 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:12 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:13 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:14 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:15 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:16 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:17 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:18 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:19 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:20 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:21 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:22 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:23 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:24 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:25 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:26 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:27 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:28 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:29 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });
    });

    // ===== UI STATE TESTS =====
    describe('UI State', () => {
        test('should capture sidebar state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                sideBar: {
                    toolPanels: [
                        {
                            id: 'columns',
                            labelDefault: 'Columns',
                            labelKey: 'columns',
                            iconKey: 'columns',
                            toolPanel: 'agColumnsToolPanel',
                        },
                    ],
                    defaultToolPanel: 'columns',
                },
            });
            await new GridColumns(api, `should capture sidebar state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should capture sidebar state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            expect(api.getState().sideBar).toEqual({
                openToolPanel: 'columns',
                position: 'right',
                toolPanels: {
                    columns: {
                        expandedGroupIds: [],
                    },
                },
                visible: true,
            });

            api.closeToolPanel();

            expect(api.getState().sideBar).toEqual({
                openToolPanel: null,
                position: 'right',
                toolPanels: {
                    columns: {
                        expandedGroupIds: [],
                    },
                },
                visible: true,
            });
            await new GridRows(api, `should capture sidebar state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });
    });

    // ===== COMBINED STATE TESTS =====
    describe('Combined State Operations', () => {
        test('should set state and apply all features', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                rowSelection: { mode: 'multiRow' },
                pagination: true,
                paginationPageSize: 2,
                paginationPageSizeSelector: [2],
            });
            await new GridColumns(api, `should set state and apply all features setup`).checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should set state and apply all features setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            const stateToApply: GridState = {
                sort: {
                    sortModel: [{ colId: 'name', sort: 'asc' }],
                },
                columnVisibility: {
                    hiddenColIds: ['age'],
                },
                columnOrder: {
                    orderedColIds: ['name', 'id', 'sport', 'age'],
                },
                pagination: {
                    page: 1,
                    pageSize: 2,
                },
                rowSelection: ['1', '3'],
            };

            api.setState(stateToApply);

            const state = await waitFor(
                () => {
                    const currentState = api.getState();
                    expect(currentState.sort?.sortModel).toHaveLength(1);
                    return currentState;
                },
                { interval: 5 }
            );
            expect(state.columnVisibility?.hiddenColIds).toContain('age');
            expect(state.pagination?.page).toBe(1);
            await new GridRows(api, `should set state and apply all features final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 name:"Alice" id:"1" sport:"Football" age:30
                ├── LEAF selected id:1 name:"Bob" id:"2" sport:"Tennis" age:25
                ├── LEAF id:2 name:"Charlie" id:"3" sport:"Golf" age:35
                ├── LEAF selected id:3 name:"David" id:"4" sport:"Basketball" age:28
                └── LEAF id:4 name:"Eve" id:"5" sport:"Swimming" age:32
            `);
        });

        test('SSRM: getState still reports the column order and sizing the grid has after a setState applying only a filter, with every column section ignored', async () => {
            const allRows = [
                { country: 'Spain', gold: 1 },
                { country: 'Peru', gold: 2 },
                { country: 'Ireland', gold: 3 },
                { country: 'Chile', gold: 4 },
            ];
            const datasource: IServerSideDatasource = {
                getRows(params) {
                    const model = params.request.filterModel;
                    // a column filter model: the advanced filter's carries a filterType
                    const filter = model && !('filterType' in model) ? model.country?.filter : undefined;
                    params.success({
                        rowData: filter ? allRows.filter((row) => row.country.includes(filter)) : allRows,
                    });
                },
            };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', filter: 'agTextColumnFilter' },
                    { field: 'gold', width: 150 },
                ],
                rowModelType: 'serverSide',
                serverSideDatasource: datasource,
            });
            await waitForNoLoadingRows(api);
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['country', 'gold']);
            expect(api.getDisplayedRowCount()).toBe(4);

            const filterModel = { country: { filterType: 'text', type: 'contains', filter: 'a' } };
            const columnSections: GridStateKey[] = [
                'columnOrder',
                'columnSizing',
                'columnVisibility',
                'columnPinning',
                'sort',
                'rowGroup',
                'aggregation',
                'pivot',
                'columnGroup',
                'columnHeaderName',
                'userColumns',
            ];
            api.setState({ filter: { filterModel } }, columnSections);

            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2), { interval: 5 });
            await waitForNoLoadingRows(api);

            const state = api.getState();
            expect(state.filter?.filterModel).toEqual(filterModel);
            expect(state.columnOrder).toEqual({ orderedColIds: ['country', 'gold'] });
            expect(state.columnSizing).toEqual({
                columnSizingModel: [
                    { colId: 'country', flex: undefined, width: 200 },
                    { colId: 'gold', flex: undefined, width: 150 },
                ],
            });
        });

        test('should setState with propertiesToIgnore parameter', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                rowSelection: { mode: 'multiRow' },
            });
            await new GridColumns(api, `should setState with propertiesToIgnore parameter setup`).checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should setState with propertiesToIgnore parameter setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // First select some rows
            api.selectAll('filtered');

            const stateToApply: GridState = {
                sort: {
                    sortModel: [{ colId: 'name', sort: 'asc' }],
                },
                rowSelection: ['3', '4'],
            };

            // Apply state but ignore rowSelection
            api.setState(stateToApply, ['rowSelection']);

            // setState applies every section in one pass, so once the sort has landed the
            // (ignored) row selection can be asserted synchronously.
            const state = await waitFor(
                () => {
                    const currentState = api.getState();
                    expect(currentState.sort?.sortModel).toHaveLength(1);
                    return currentState;
                },
                { interval: 5 }
            );
            // Row selection should not have changed
            if (Array.isArray(state.rowSelection)) {
                expect(state.rowSelection).toContain('1');
                expect(state.rowSelection).toContain('2');
            }
            await new GridRows(api, `should setState with propertiesToIgnore parameter final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF selected id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF selected id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF selected id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF selected id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF selected id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
        });
    });

    // ===== STATE PERSISTENCE TESTS =====
    describe('State Persistence', () => {
        test('should restore full state from saved state ', async () => {
            // First grid - set some state
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                rowSelection: { mode: 'multiRow' },
                pagination: true,
                paginationPageSize: 2,
                paginationPageSizeSelector: [2],
            });

            api1.selectAll('filtered');
            api1.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });
            api1.setColumnsVisible(['age'], false);
            api1.applyColumnState({
                state: [{ colId: 'id', pinned: 'left' }],
            });

            const savedState = api1.getState();

            // Second grid - restore state
            gridsManager.reset();
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                rowSelection: { mode: 'multiRow' },
                pagination: true,
                paginationPageSize: 2,
                paginationPageSizeSelector: [2],
            });

            api2.setState(savedState);

            await waitFor(() => expect(api2.getState()).toEqual(savedState), { interval: 5 });
        });

        test('should preserve absolute sort type when restoring state via setState', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should preserve absolute sort type when restoring state via setState setup`)
                .checkColumns(`
                    CENTER
                    ├── id "Id" width:200
                    ├── name "Name" width:200
                    ├── age "Age" width:200
                    └── sport "Sport" width:200
                `);
            await new GridRows(api, `should preserve absolute sort type when restoring state via setState setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                    ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                    ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                    ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                    └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                `
            );

            api.applyColumnState({
                state: [{ colId: 'age', sort: 'asc', sortType: 'absolute' }],
            });
            await new GridColumns(
                api,
                `should preserve absolute sort type when restoring state via setState after applyColumnState`
            ).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200 sort:asc
                └── sport "Sport" width:200
            `);
            await new GridRows(
                api,
                `should preserve absolute sort type when restoring state via setState after applyColumnState`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                └── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
            `);

            const savedState = api.getState();
            expect(savedState.sort?.sortModel).toEqual([{ colId: 'age', sort: 'asc', type: 'absolute' }]);

            // Clear sort and restore from saved state
            api.applyColumnState({ state: [{ colId: 'age', sort: null }] });
            await new GridColumns(
                api,
                `should preserve absolute sort type when restoring state via setState after applyColumnState #2`
            ).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(
                api,
                `should preserve absolute sort type when restoring state via setState after applyColumnState #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);
            expect(api.getState().sort?.sortModel ?? []).toHaveLength(0);

            api.setState(savedState);

            await waitFor(
                () => expect(api.getState().sort?.sortModel).toEqual([{ colId: 'age', sort: 'asc', type: 'absolute' }]),
                { interval: 5 }
            );
        });

        test('should clear absolute sort from a column not present in the restored sort state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(
                api,
                `should clear absolute sort from a column not present in the restored sort state setup`
            ).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(
                api,
                `should clear absolute sort from a column not present in the restored sort state setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            // Set absolute sort on 'age', default sort on 'name'
            api.applyColumnState({
                state: [
                    { colId: 'age', sort: 'asc', sortType: 'absolute', sortIndex: 0 },
                    { colId: 'name', sort: 'desc', sortIndex: 1 },
                ],
            });
            await new GridColumns(
                api,
                `should clear absolute sort from a column not present in the restored sort state after applyColumnState`
            ).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200 sort:desc sortIndex:1
                ├── age "Age" width:200 sort:asc sortIndex:0
                └── sport "Sport" width:200
            `);
            await new GridRows(
                api,
                `should clear absolute sort from a column not present in the restored sort state after applyColumnState`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                └── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
            `);

            expect(api.getState().sort?.sortModel).toEqual([
                { colId: 'age', sort: 'asc', type: 'absolute' },
                { colId: 'name', sort: 'desc', type: 'default' },
            ]);

            // Restore a state that only sorts 'name' — 'age' absolute sort should be cleared
            api.setState({ sort: { sortModel: [{ colId: 'name', sort: 'asc', type: 'default' }] } });

            await waitFor(
                () => expect(api.getState().sort?.sortModel).toEqual([{ colId: 'name', sort: 'asc', type: 'default' }]),
                { interval: 5 }
            );
        });

        test('should initialize grid with initial state', async () => {
            const initialState: GridState = {
                sort: {
                    sortModel: [{ colId: 'name', sort: 'desc' }],
                },
                columnVisibility: {
                    hiddenColIds: ['sport'],
                },
                pagination: {
                    page: 0,
                    pageSize: 3,
                },
            };

            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                initialState,
                pagination: true,
                paginationPageSize: 3,
                paginationPageSizeSelector: [3],
            });
            await new GridColumns(api, `should initialize grid with initial state setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200 sort:desc sortIndex:0
                └── age "Age" width:200
            `);
            await new GridRows(api, `should initialize grid with initial state setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                └── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
            `);

            const state = api.getState();
            expect(state.sort).toEqual({
                sortModel: [
                    {
                        colId: 'name',
                        sort: 'desc',
                        type: 'default',
                    },
                ],
            });
            expect(state.columnVisibility).toEqual({
                hiddenColIds: ['sport'],
            });

            expect(state.pagination).toEqual({
                page: 0,
                pageSize: 3,
            });
            await new GridRows(api, `should initialize grid with initial state final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                └── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
            `);
        });
    });

    // ===== STATE UPDATES TESTS =====
    describe('State Updates and Events', () => {
        test.skip('a column state change keeps the getState() objects of the column sections it leaves unchanged', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id', pinned: 'left' },
                    { field: 'name', sort: 'asc' },
                    { field: 'age', width: 100 },
                    { field: 'sport', hide: true },
                ],
                rowData: defaultRowData,
                onStateUpdated: (event) => sources.push(event.sources),
            });
            const sources: string[][] = [];
            await waitFor(() => expect(sources).toEqual([['gridInitializing']]));
            const sections = ['sort', 'columnSizing', 'columnOrder', 'columnVisibility', 'columnPinning'] as const;
            const kept = (before: GridState) => {
                const after = api.getState();
                return Object.fromEntries(sections.map((key) => [key, after[key] === before[key]]));
            };
            let before = api.getState();
            expect(sections.map((key) => before[key] !== undefined)).toEqual([true, true, true, true, true]);

            api.applyColumnState({ state: [{ colId: 'age', width: 150 }] });
            expect({ step: 'width', ...kept(before) }).toEqual({
                step: 'width',
                sort: true,
                columnSizing: false,
                columnOrder: true,
                columnVisibility: true,
                columnPinning: true,
            });

            before = api.getState();
            api.applyColumnState({ state: [{ colId: 'name', sort: 'desc' }] });
            expect({ step: 'sort', ...kept(before) }).toEqual({
                step: 'sort',
                sort: false,
                columnSizing: true,
                columnOrder: true,
                columnVisibility: true,
                columnPinning: true,
            });

            before = api.getState();
            api.moveColumns(['age'], 1);
            expect({ step: 'move', ...kept(before) }).toEqual({
                step: 'move',
                sort: true,
                columnSizing: false,
                columnOrder: false,
                columnVisibility: true,
                columnPinning: true,
            });
            const order = api.getState().columnOrder!.orderedColIds;
            expect(api.getState().columnSizing!.columnSizingModel.map((item) => item.colId)).toEqual(order);

            await waitFor(() => expect(sources.flat()).toContain('columnOrder'));
            sources.length = 0;
            api.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });
            await waitFor(() => expect(sources).toEqual([['sort']]));
        });

        test('should emit stateUpdated event when state changes', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
            });
            await new GridColumns(api, `should emit stateUpdated event when state changes setup`).checkColumns(`
                CENTER
                ├── id "Id" width:200
                ├── name "Name" width:200
                ├── age "Age" width:200
                └── sport "Sport" width:200
            `);
            await new GridRows(api, `should emit stateUpdated event when state changes setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
            `);

            let eventFired = false;
            let eventState: any;

            api.addEventListener('stateUpdated', (event) => {
                eventFired = true;
                eventState = event.state;
            });

            api.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });
            await new GridColumns(api, `should emit stateUpdated event when state changes after applyColumnState`)
                .checkColumns(`
                    CENTER
                    ├── id "Id" width:200
                    ├── name "Name" width:200 sort:asc
                    ├── age "Age" width:200
                    └── sport "Sport" width:200
                `);
            await new GridRows(api, `should emit stateUpdated event when state changes after applyColumnState`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 id:"1" name:"Alice" age:30 sport:"Football"
                    ├── LEAF id:1 id:"2" name:"Bob" age:25 sport:"Tennis"
                    ├── LEAF id:2 id:"3" name:"Charlie" age:35 sport:"Golf"
                    ├── LEAF id:3 id:"4" name:"David" age:28 sport:"Basketball"
                    └── LEAF id:4 id:"5" name:"Eve" age:32 sport:"Swimming"
                `
            );
            await waitFor(() => expect(eventFired).toBe(true), { interval: 5 });

            expect(eventState?.sort).toBeDefined();
        });

        test('a setState made while the grid initialises raises one stateUpdated, naming gridInitializing and api, after the state it applies', async () => {
            const cellSelection = {
                cellRanges: [
                    {
                        startRow: { rowIndex: 0, rowPinned: null },
                        endRow: { rowIndex: 1, rowPinned: null },
                        colIds: ['name'],
                        startColId: 'name',
                    },
                ],
            };
            for (const when of ['at creation', 'a tick after creation']) {
                const sources: string[][] = [];
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: defaultColumnDefs,
                    rowData: defaultRowData,
                    cellSelection: true,
                    onStateUpdated: (event) => sources.push([...event.sources].sort()),
                });
                if (when !== 'at creation') {
                    await asyncSetTimeout(0);
                }
                api.setState({ cellSelection });

                await waitFor(() => expect(sources.flat()).toContain('api'), { interval: 5 });
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                expect({ when, ranges: api.getCellRanges()?.length, sources }).toEqual({
                    when,
                    ranges: 1,
                    sources: [['api', 'gridInitializing']],
                });
                gridsManager.reset();
            }
        });

        test('a state change made just before a setState raises its own stateUpdated before the setState runs, and the setState raises one after it', async () => {
            let rendered = false;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                onFirstDataRendered: () => {
                    rendered = true;
                },
            });
            await waitFor(() => expect(rendered).toBe(true), { interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            const events: { sources: string[]; sort: unknown }[] = [];
            api.addEventListener('stateUpdated', (e) =>
                events.push({ sources: [...e.sources].sort(), sort: e.state.sort?.sortModel ?? null })
            );

            api.applyColumnState({ state: [{ colId: 'name', width: 300 }] });
            api.setState({ sort: { sortModel: [{ colId: 'age', sort: 'asc' }] } });

            await waitFor(() => expect(events.flatMap((e) => e.sources)).toContain('api'), { interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            expect(events).toEqual([
                { sources: ['columnSizing'], sort: null },
                { sources: ['api'], sort: [{ colId: 'age', sort: 'asc', type: 'default' }] },
            ]);
        });

        test('after a setState whose step throws, the rest of that state is not applied, and later state changes raise stateUpdated and a column move animates', async () => {
            let rendered = false;
            let throwOnCompare = false;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'id' },
                    { field: 'name', filter: 'agTextColumnFilter' },
                    {
                        field: 'age',
                        comparator: (a: number, b: number) => {
                            if (throwOnCompare) {
                                throw new Error('comparator failed');
                            }
                            return a - b;
                        },
                    },
                ],
                rowData: defaultRowData,
                onFirstDataRendered: () => {
                    rendered = true;
                },
            });
            await waitFor(() => expect(rendered).toBe(true), { interval: 5 });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            const sources: string[][] = [];
            api.addEventListener('stateUpdated', (e) => sources.push([...e.sources].sort()));
            const animating = () => !!getGridElement(api)!.querySelector('.ag-column-moving');

            throwOnCompare = true;
            expect(() =>
                api.setState({
                    sort: { sortModel: [{ colId: 'age', sort: 'asc' }] },
                    focusedCell: { colId: 'name', rowIndex: 1, rowPinned: null },
                })
            ).toThrow('comparator failed');
            throwOnCompare = false;
            await waitFor(() => expect(sources).toEqual([['api']]), { interval: 5 });
            await asyncSetTimeout(0);
            expect(api.getFocusedCell()).toBeNull();

            api.applyColumnState({ state: [{ colId: 'name', width: 300 }] });
            await waitFor(() => expect(sources).toEqual([['api'], ['columnSizing']]), { interval: 5 });
            api.setFilterModel({ name: { filterType: 'text', type: 'contains', filter: 'a' } });
            await waitFor(() => expect(sources).toEqual([['api'], ['columnSizing'], ['filter']]), { interval: 5 });
            api.moveColumns(['id'], 1);
            expect(animating()).toBe(true);
        });

        describe('a state change made just before a setState raises its own stateUpdated first, with the state before the setState', () => {
            type Raised = { sources: string[]; rowSelection: unknown; expanded: unknown; nameWidth: unknown };
            const groupedRowData = [
                { id: '1', name: 'Alice', sport: 'Football' },
                { id: '2', name: 'Bob', sport: 'Tennis' },
                { id: '3', name: 'Charlie', sport: 'Football' },
            ];

            // a grid past its initial state, recording each later stateUpdated
            const createSettled = async (options: GridOptions) => {
                let rendered = false;
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [{ field: 'id' }, { field: 'name' }, { field: 'sport', rowGroup: true, hide: true }],
                    rowData: groupedRowData,
                    getRowId: (params) => params.data.id,
                    ...options,
                    onFirstDataRendered: () => {
                        rendered = true;
                    },
                });
                await waitFor(() => expect(rendered).toBe(true), { interval: 5 });
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                const events: Raised[] = [];
                api.addEventListener('stateUpdated', (e) =>
                    events.push({
                        sources: [...e.sources].sort(),
                        rowSelection: e.state.rowSelection ?? null,
                        expanded: e.state.rowGroupExpansion?.expandedRowGroupIds ?? null,
                        nameWidth: e.state.columnSizing?.columnSizingModel.find((model) => model.colId === 'name')
                            ?.width,
                    })
                );
                return { api, events };
            };

            // the setState's stateUpdated has arrived, and none follows it; the next round starts empty
            const settled = async (events: Raised[]) => {
                await waitFor(() => expect(events.flatMap((e) => e.sources)).toContain('api'), { interval: 5 });
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                return events.splice(0);
            };

            const newState: GridState = {
                sort: { sortModel: [{ colId: 'name', sort: 'asc' }] },
                columnSizing: { columnSizingModel: [{ colId: 'name', width: 200 }] },
                rowGroup: { groupColIds: ['sport'] },
            };
            const restored: Raised = { sources: ['api'], rowSelection: null, expanded: [], nameWidth: 200 };

            test('a row selection, a row group expansion, and both after a column resize in one stateUpdated', async () => {
                const { api, events } = await createSettled({ rowSelection: { mode: 'multiRow' } });
                api.getRowNode('1')!.setSelected(true);
                api.setState(newState);
                expect(await settled(events)).toEqual([
                    { sources: ['rowSelection'], rowSelection: ['1'], expanded: [], nameWidth: 200 },
                    restored,
                ]);

                api.setRowNodeExpanded(api.getRowNode('row-group-sport-Football')!, true);
                api.setState(newState);
                expect(await settled(events)).toEqual([
                    {
                        sources: ['rowGroupExpansion'],
                        rowSelection: null,
                        expanded: ['row-group-sport-Football'],
                        nameWidth: 200,
                    },
                    restored,
                ]);

                api.applyColumnState({ state: [{ colId: 'name', width: 300 }] });
                api.getRowNode('2')!.setSelected(true);
                api.setRowNodeExpanded(api.getRowNode('row-group-sport-Tennis')!, true);
                api.setState(newState);
                expect(await settled(events)).toEqual([
                    {
                        sources: ['columnSizing', 'rowGroupExpansion', 'rowSelection'],
                        rowSelection: ['2'],
                        expanded: ['row-group-sport-Tennis'],
                        nameWidth: 300,
                    },
                    restored,
                ]);
            });

            test('reading the state right after a selection change still raises its stateUpdated', async () => {
                const { api, events } = await createSettled({ rowSelection: { mode: 'multiRow' } });
                const selectedOne = { sources: ['rowSelection'], rowSelection: ['1'], expanded: [], nameWidth: 200 };

                // read, then wait
                api.getRowNode('1')!.setSelected(true);
                expect(api.getState().rowSelection).toEqual(['1']);
                await waitFor(() => expect(events).toEqual([selectedOne]), { interval: 5 });
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                expect(events.splice(0)).toEqual([selectedOne]);

                // read, then setState
                api.getRowNode('2')!.setSelected(true);
                expect(api.getState().rowSelection).toEqual(['1', '2']);
                api.setState(newState);
                expect(await settled(events)).toEqual([
                    { sources: ['rowSelection'], rowSelection: ['1', '2'], expanded: [], nameWidth: 200 },
                    restored,
                ]);
            });

            test('new rows opening a group by groupDefaultExpanded', async () => {
                const { api, events } = await createSettled({ groupDefaultExpanded: -1 });
                api.setGridOption('rowData', [...groupedRowData, { id: '4', name: 'David', sport: 'Golf' }]);
                api.setState(newState);
                expect(await settled(events)).toEqual([
                    {
                        sources: ['rowGroupExpansion'],
                        rowSelection: null,
                        expanded: ['row-group-sport-Football', 'row-group-sport-Tennis', 'row-group-sport-Golf'],
                        nameWidth: 200,
                    },
                    restored,
                ]);
            });
        });

        describe('stateUpdated sources list each state key the call changed, once', () => {
            const rowData = [
                { a: 'x', b: 1, c: 'p' },
                { a: 'y', b: 2, c: 'q' },
            ];

            // creates the grid and returns the state keys of each later stateUpdated: every init stage raises a
            // gridInitializing update, which can merge into a later one
            const createAndListen = async (options: Parameters<typeof gridsManager.createGrid>[1]) => {
                const events: string[][] = [];
                let rendered = false;
                const api = gridsManager.createGrid('myGrid', {
                    ...options,
                    onFirstDataRendered: () => {
                        rendered = true;
                    },
                });
                api.addEventListener('stateUpdated', (e) => {
                    const keys = e.sources.filter((source) => source !== 'gridInitializing').sort();
                    if (keys.length !== 0) {
                        events.push(keys);
                    }
                });
                await waitFor(() => expect(rendered).toBe(true), { interval: 5 });
                // the first data rendered stage holds back state events until its timer, then debounces its own
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                events.length = 0;
                return { api, events };
            };

            // the debounced event for one call has arrived, and no second one follows it
            const settled = async (events: string[][]) => {
                await waitFor(() => expect(events.length).toBeGreaterThan(0), { interval: 5 });
                await asyncSetTimeout(0);
                return events;
            };

            test.skip('applyColumnState pinning and sorting a column lists columnPinning and sort', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.applyColumnState({ state: [{ colId: 'a', pinned: 'left', sort: 'asc' }] });

                const state = api.getState();
                expect(state.columnPinning?.leftColIds).toEqual(['a']);
                expect(state.sort?.sortModel).toMatchObject([{ colId: 'a', sort: 'asc' }]);
                expect(await settled(events)).toEqual([['columnPinning', 'sort']]);
            });

            test.skip('applyColumnState setting a width and hiding a column lists columnSizing and columnVisibility', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.applyColumnState({
                    state: [
                        { colId: 'a', width: 300 },
                        { colId: 'b', hide: true },
                    ],
                });

                const state = api.getState();
                expect(state.columnVisibility?.hiddenColIds).toEqual(['b']);
                expect(state.columnSizing?.columnSizingModel.find((m) => m.colId === 'a')?.width).toBe(300);
                expect(await settled(events)).toEqual([['columnSizing', 'columnVisibility']]);
            });

            test('moveColumns lists columnOrder alone', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.moveColumns(['a'], 1);

                expect(api.getState().columnOrder?.orderedColIds).toEqual(['b', 'a']);
                expect(await settled(events)).toEqual([['columnOrder']]);
            });

            test.skip('turning pivot mode on lists the pivot, the order and sizes of its result columns and the sort they take', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'country', field: 'country', rowGroup: true },
                        { colId: 'year', field: 'year', pivot: true },
                        { colId: 'sales', field: 'sales', aggFunc: 'sum', sort: 'desc' },
                    ],
                    rowData: [
                        { country: 'X', year: 2020, sales: 1 },
                        { country: 'Y', year: 2021, sales: 2 },
                    ],
                });

                api.setGridOption('pivotMode', true);

                const state = api.getState();
                expect(state.pivot?.pivotMode).toBe(true);
                expect(state.sort?.sortModel.map((m) => m.colId)).toEqual([
                    'pivot_year_2020_sales',
                    'pivot_year_2021_sales',
                    'sales',
                ]);
                expect(await settled(events)).toEqual([['columnOrder', 'columnSizing', 'pivot', 'sort']]);
            });

            test('setColumnAggFunc lists aggregation alone', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b', aggFunc: 'sum' },
                    ],
                    rowData,
                });

                api.setColumnAggFunc('b', 'max');

                expect(api.getState().aggregation?.aggregationModel).toEqual([{ colId: 'b', aggFunc: 'max' }]);
                expect(await settled(events)).toEqual([['aggregation']]);
            });

            test('a column update changing no column state raises no stateUpdated, one changing it does', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });
                const widthOfA = () => api.getColumn('a')!.getActualWidth();
                const width = widthOfA();

                api.setColumnWidths([{ key: 'a', newWidth: width }], true);
                api.applyColumnState({ state: api.getColumnState() });
                api.applyColumnState({ state: [{ colId: 'a', width }] });
                // the same-state calls above are over before the positive control starts
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                expect(events).toEqual([]);

                api.setColumnWidths([{ key: 'a', newWidth: width + 100 }], true);

                expect(widthOfA()).toBe(width + 100);
                expect(await settled(events)).toEqual([['columnSizing']]);
            });

            test.skip('removing a column through columnDefs lists columnSizing and columnOrder', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                        { colId: 'c', field: 'c' },
                    ],
                    rowData,
                });
                expect(api.getState().columnSizing?.columnSizingModel.map((m) => m.colId)).toEqual(['a', 'b', 'c']);

                api.setGridOption('columnDefs', [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ]);

                expect(api.getState().columnSizing?.columnSizingModel.map((m) => m.colId)).toEqual(['a', 'b']);
                expect(api.getState().columnOrder?.orderedColIds).toEqual(['a', 'b']);
                expect(await settled(events)).toEqual([['columnOrder', 'columnSizing']]);
            });

            test.skip('columnDefs replacing a column by another, removing every column, then adding one, each list columnSizing and columnOrder', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                        { colId: 'c', field: 'c' },
                    ],
                    rowData,
                });
                const sizedColIds = () => api.getState().columnSizing?.columnSizingModel.map((m) => m.colId);

                api.setGridOption('columnDefs', [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                    { colId: 'd', field: 'c' },
                ]);
                expect(sizedColIds()).toEqual(['a', 'b', 'd']);
                expect(await settled(events)).toEqual([['columnOrder', 'columnSizing']]);

                events.length = 0;
                api.setGridOption('columnDefs', []);
                expect(sizedColIds()).toBeUndefined();
                expect(await settled(events)).toEqual([['columnOrder', 'columnSizing']]);

                events.length = 0;
                api.setGridOption('columnDefs', [{ colId: 'a', field: 'a' }]);
                expect(sizedColIds()).toEqual(['a']);
                expect(await settled(events)).toEqual([['columnOrder', 'columnSizing']]);
            });

            test.skip('setRowGroupColumns lists rowGroup, the columnVisibility of the column it hides, and the columnOrder and columnSizing the group column adds', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.setRowGroupColumns(['a']);

                // the grouped column is hidden in the displayed columns, so its visibility changed
                expect(api.getColumn('a')!.isVisible()).toBe(false);
                expect(api.getState().rowGroup?.groupColIds).toEqual(['a']);
                expect(api.getState().columnVisibility?.hiddenColIds).toEqual(['a']);
                expect(await settled(events)).toEqual([
                    ['columnOrder', 'columnSizing', 'columnVisibility', 'rowGroup'],
                ]);
            });

            test('resetColumnGroupState clearing the name of a group whose columns are all hidden lists columnGroup, keeping the open groups', async () => {
                const { api, events } = await createAndListen({
                    columnDefs: [
                        {
                            groupId: 'g',
                            headerName: 'G',
                            children: [
                                { colId: 'a', field: 'a' },
                                { colId: 'b', field: 'b' },
                            ],
                        },
                        {
                            groupId: 'h',
                            headerName: 'H',
                            openByDefault: true,
                            children: [
                                { colId: 'c', field: 'c' },
                                { colId: 'd', field: 'd', columnGroupShow: 'open' },
                            ],
                        },
                    ],
                    rowData,
                });
                const idle = async () => {
                    await asyncSetTimeout(0);
                    await asyncSetTimeout(0);
                };

                api.setState({
                    columnGroup: { openColumnGroupIds: ['h'], headerNames: [{ groupId: 'g', headerName: 'Renamed' }] },
                });
                api.applyColumnState({
                    state: [
                        { colId: 'a', hide: true },
                        { colId: 'b', hide: true },
                    ],
                });
                await idle();

                // premises: the group is renamed with none of its columns shown, and h is open
                expect(api.getState().columnGroup?.headerNames).toEqual([{ groupId: 'g', headerName: 'Renamed' }]);
                expect(api.getState().columnVisibility?.hiddenColIds).toEqual(['a', 'b']);
                expect(api.getColumnGroupState().find((s) => s.groupId === 'h')?.open).toBe(true);
                const openBefore = api.getState().columnGroup?.openColumnGroupIds;
                events.length = 0;

                api.resetColumnGroupState();

                const state = api.getState();
                expect(state.columnGroup?.headerNames).toBeUndefined();
                expect(state.columnGroup?.openColumnGroupIds).toEqual(openBefore);
                expect(api.getColumnGroupState().find((s) => s.groupId === 'h')?.open).toBe(true);
                const sources = await settled(events);
                expect(sources.length).toBe(1);
                expect(sources[0]).toContain('columnGroup');
            });

            test('setRowGroupColumns hides the grouped column and shows it in the rowGroup and columnVisibility state', async () => {
                const { api } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.setRowGroupColumns(['a']);

                // the grouped column is hidden in the displayed columns, so its visibility changed
                expect(api.getColumn('a')!.isVisible()).toBe(false);
                expect(api.getState().rowGroup?.groupColIds).toEqual(['a']);
                expect(api.getState().columnVisibility?.hiddenColIds).toEqual(['a']);
            });
            test('removing a column through columnDefs removes it from the columnSizing and columnOrder state', async () => {
                const { api } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                        { colId: 'c', field: 'c' },
                    ],
                    rowData,
                });
                expect(api.getState().columnSizing?.columnSizingModel.map((m) => m.colId)).toEqual(['a', 'b', 'c']);

                api.setGridOption('columnDefs', [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ]);

                expect(api.getState().columnSizing?.columnSizingModel.map((m) => m.colId)).toEqual(['a', 'b']);
                expect(api.getState().columnOrder?.orderedColIds).toEqual(['a', 'b']);
            });
            test('applyColumnState setting a width and hiding a column shows in the columnSizing and columnVisibility state', async () => {
                const { api } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.applyColumnState({
                    state: [
                        { colId: 'a', width: 300 },
                        { colId: 'b', hide: true },
                    ],
                });

                const state = api.getState();
                expect(state.columnVisibility?.hiddenColIds).toEqual(['b']);
                expect(state.columnSizing?.columnSizingModel.find((m) => m.colId === 'a')?.width).toBe(300);
            });
            test('applyColumnState pinning and sorting a column shows in the columnPinning and sort state', async () => {
                const { api } = await createAndListen({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData,
                });

                api.applyColumnState({ state: [{ colId: 'a', pinned: 'left', sort: 'asc' }] });

                const state = api.getState();
                expect(state.columnPinning?.leftColIds).toEqual(['a']);
                expect(state.sort?.sortModel).toMatchObject([{ colId: 'a', sort: 'asc' }]);
            });
        });
    });

    describe('Pivot result column state', () => {
        const columnDefs = [{ field: 'country' }, { field: 'year' }, { field: 'gold', filter: 'agNumberColumnFilter' }];
        const rowData = [
            { country: 'Russia', year: 2000, gold: 66 },
            { country: 'Russia', year: 2004, gold: 10 },
            { country: 'USA', year: 2000, gold: 40 },
            { country: 'USA', year: 2004, gold: 20 },
        ];
        // Pivot by year, group by country, sum(gold) → pivot result columns pivot_year_2000_gold / pivot_year_2004_gold.
        const pivotState = {
            pivot: { pivotMode: true, pivotColIds: ['year'] },
            rowGroup: { groupColIds: ['country'] },
            aggregation: { aggregationModel: [{ colId: 'gold', aggFunc: 'sum' }] },
        };

        describe('the state column order lists every column getColumnState reports, pivot result columns included', () => {
            const pivotDefs = [
                { colId: 'a', field: 'a', rowGroup: true },
                { colId: 'b', field: 'b', aggFunc: 'sum' },
                { colId: 'c', field: 'c', pivot: true },
            ];
            const pivotRows = [
                { a: 'x', b: 1, c: 'p' },
                { a: 'y', b: 2, c: 'q' },
            ];

            const expectOrderAsColumnState = (api: GridApi) => {
                const colIds = api.getColumnState().map((s) => s.colId);
                expect(colIds.filter((id) => id.startsWith('pivot_'))).not.toEqual([]);
                expect(api.getState().columnOrder?.orderedColIds).toEqual(colIds);
            };

            test.skip('created in pivot mode', async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: pivotDefs,
                    rowData: pivotRows,
                    pivotMode: true,
                });
                await waitFor(
                    () =>
                        expect(api.getPivotResultColumns()?.map((col) => col.getColId())).toEqual([
                            'pivot_c_p_b',
                            'pivot_c_q_b',
                        ]),
                    { interval: 5 }
                );

                expectOrderAsColumnState(api);
            });

            test('switched to pivot mode by setGridOption', async () => {
                const api = gridsManager.createGrid('myGrid', { columnDefs: pivotDefs, rowData: pivotRows });
                await waitForNoLoadingRows(api);

                api.setGridOption('pivotMode', true);

                await waitFor(() => expect(api.getPivotResultColumns()?.length).toBeGreaterThan(0), { interval: 5 });
                expectOrderAsColumnState(api);
            });
        });

        test('setState restores a filter on a pivot result column', async () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, rowData });
            await waitForNoLoadingRows(api);

            api.setState({
                ...pivotState,
                filter: { filterModel: { pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 } } },
            } as GridState);

            await waitFor(
                () =>
                    expect(api.getFilterModel()).toEqual({
                        pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 },
                    }),
                { interval: 5 }
            );
            // Print Grid State must report the restored filter, not undefined.
            await waitFor(
                () =>
                    expect(api.getState().filter?.filterModel).toEqual({
                        pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 },
                    }),
                { interval: 5 }
            );
            await new GridRows(api, `setState restores a filter on a pivot result column`).check(`
                ROOT id:ROOT_NODE_ID pivot_year_2000_gold:106 pivot_year_2004_gold:30
                └─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_year_2000_gold:66 pivot_year_2004_gold:10
                · ├── LEAF hidden id:0 pivot_year_2000_gold:66 pivot_year_2004_gold:66
                · └── LEAF hidden id:1 pivot_year_2000_gold:10 pivot_year_2004_gold:10
            `);
        });

        test('initialState restores a filter on a pivot result column', async () => {
            const sources: (string | undefined)[] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                initialState: {
                    ...pivotState,
                    filter: {
                        filterModel: { pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 } },
                    },
                } as GridState,
                onFilterChanged: ({ source }) => sources.push(source),
            });
            await waitForNoLoadingRows(api);

            await waitFor(
                () =>
                    expect(api.getFilterModel()).toEqual({
                        pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 },
                    }),
                { interval: 5 }
            );
            await waitFor(
                () =>
                    expect(api.getState().filter?.filterModel).toEqual({
                        pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 },
                    }),
                { interval: 5 }
            );
            await new GridRows(api, `initialState restores a filter on a pivot result column`).check(`
                ROOT id:ROOT_NODE_ID pivot_year_2000_gold:106 pivot_year_2004_gold:30
                └─┬ LEAF_GROUP collapsed id:row-group-country-Russia ag-Grid-AutoColumn:"Russia" pivot_year_2000_gold:66 pivot_year_2004_gold:10
                · ├── LEAF hidden id:0 pivot_year_2000_gold:66 pivot_year_2004_gold:66
                · └── LEAF hidden id:1 pivot_year_2000_gold:10 pivot_year_2004_gold:10
            `);
            expect(sources).toContain('gridInitializing');
            expect(sources.every((s) => s === 'gridInitializing')).toBe(true);
        });

        test.each([[[]], [undefined]])(
            'with row data %j at creation, getState reports an initialState filter on a pivot result column once it is created',
            async (initialRowData) => {
                const filterModel = { pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 } };
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    rowData: initialRowData,
                    initialState: { ...pivotState, filter: { filterModel } } as GridState,
                });
                await asyncSetTimeout(0);
                api.setGridOption('rowData', rowData);
                await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1), { interval: 5 });
                expect(api.getFilterModel()).toEqual(filterModel);
                expect(api.getState().filter?.filterModel).toEqual(filterModel);
            }
        );

        test('an initialState filter on a pivot result column applies once the rows load, with an initial advanced filter model beside it', async () => {
            const filterModel = { pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 } };
            const advancedFilterModel = { filterType: 'number', colId: 'gold', type: 'greaterThan', filter: 0 };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                initialState: { ...pivotState, filter: { filterModel, advancedFilterModel } } as GridState,
            });
            await asyncSetTimeout(0);
            api.setGridOption('rowData', rowData);
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1), { interval: 5 });
            expect(api.getFilterModel()).toEqual(filterModel);
        });

        test('with rows at creation, setState ignoring the filter leaves an initialState filter on a pivot result column to apply', async () => {
            const filterModel = { pivot_year_2000_gold: { filterType: 'number', type: 'equals', filter: 66 } };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                initialState: { ...pivotState, filter: { filterModel } } as GridState,
            });
            api.setState({ ...pivotState } as GridState, ['filter']);
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1), { interval: 5 });
            expect(api.getFilterModel()).toEqual(filterModel);
        });

        test.each([
            ['a pivot result column the rows never create', 'pivot_year_1999_gold', ['year'], false],
            ['a pivot result column in pivot mode without pivot columns', 'pivot_year_2000_gold', [], false],
            [
                'a pivot result column, pivot mode turned off as the grid is created',
                'pivot_year_2000_gold',
                ['year'],
                true,
            ],
        ] as const)(
            'an initialState filter on %s is dropped with a warning, the rows unfiltered',
            async (_, colId, pivotColIds, pivotTurnedOff) => {
                enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [62] });
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs,
                    rowData,
                    initialState: {
                        ...pivotState,
                        pivot: { pivotMode: true, pivotColIds: [...pivotColIds] },
                        filter: { filterModel: { [colId]: { filterType: 'number', type: 'equals', filter: 66 } } },
                    } as GridState,
                });
                if (pivotTurnedOff) {
                    api.setGridOption('pivotMode', false);
                }
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
                const warnings = warn.mock.calls.flat().join(' ');
                warn.mockRestore();
                expect({
                    model: api.getFilterModel(),
                    rows: api.getDisplayedRowCount(),
                    warned: warnings.includes('warning #62'),
                }).toEqual({ model: {}, rows: 2, warned: true });
            }
        );

        test.each(['at creation', 'after creation'])(
            'with the Server-Side Row Model and a datasource given %s, an initialState filter on a pivot result column applies and reaches the request',
            async (given) => {
                const requests: unknown[] = [];
                const filterModel = {
                    country: { filterType: 'text', type: 'contains', filter: 'Rus' },
                    '2000_gold': { filterType: 'number', type: 'equals', filter: 66 },
                };
                const serverSideDatasource: IServerSideDatasource = {
                    getRows: (params: IServerSideGetRowsParams) => {
                        requests.push(params.request.filterModel);
                        const rows = params.request.groupKeys.length
                            ? []
                            : [
                                  { country: 'Russia', '2000_gold': 66, '2004_gold': 10 },
                                  { country: 'USA', '2000_gold': 40, '2004_gold': 20 },
                              ];
                        params.success({
                            rowData: rows,
                            rowCount: rows.length,
                            pivotResultFields: ['2000_gold', '2004_gold'],
                        });
                    },
                };
                const api = gridsManager.createGrid('myGrid', {
                    rowModelType: 'serverSide',
                    columnDefs: [
                        { field: 'country', filter: 'agTextColumnFilter' },
                        { field: 'year' },
                        { field: 'gold', filter: 'agNumberColumnFilter' },
                    ],
                    initialState: { ...pivotState, filter: { filterModel } } as GridState,
                    ...(given === 'at creation' ? { serverSideDatasource } : {}),
                });
                await asyncSetTimeout(0);
                if (given === 'after creation') {
                    api.setGridOption('serverSideDatasource', serverSideDatasource);
                }
                await waitFor(() => expect(api.getFilterModel()).toEqual(filterModel), { interval: 5 });
                await waitFor(() => expect(requests.at(-1)).toEqual(filterModel), { interval: 5 });
            }
        );

        test('initialState restores sort on a pivot result column', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                initialState: {
                    ...pivotState,
                    sort: { sortModel: [{ colId: 'pivot_year_2000_gold', sort: 'desc' }] },
                } as GridState,
            });
            await waitForNoLoadingRows(api);

            await waitFor(() => expect(api.getColumn('pivot_year_2000_gold')?.getSort()).toBe('desc'), { interval: 5 });
            await waitFor(
                () =>
                    expect(api.getState().sort).toEqual({
                        sortModel: [{ colId: 'pivot_year_2000_gold', sort: 'desc', type: 'default' }],
                    }),
                { interval: 5 }
            );
        });

        test('initialState restores column sizing on a pivot result column', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                initialState: {
                    ...pivotState,
                    columnSizing: { columnSizingModel: [{ colId: 'pivot_year_2000_gold', width: 333 }] },
                } as GridState,
            });
            await waitForNoLoadingRows(api);

            await waitFor(() => expect(api.getColumn('pivot_year_2000_gold')?.getActualWidth()).toBe(333), {
                interval: 5,
            });
        });

        test('initialState restores column visibility on a pivot result column', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                initialState: {
                    ...pivotState,
                    columnVisibility: { hiddenColIds: ['pivot_year_2000_gold'] },
                } as GridState,
            });
            await waitForNoLoadingRows(api);

            // Poll the live column (absent until the pivot result columns exist), then the cached state.
            await waitFor(() => expect(api.getColumn('pivot_year_2000_gold')?.isVisible()).toBe(false), {
                interval: 5,
            });
            expect(api.getState().columnVisibility).toEqual({ hiddenColIds: ['pivot_year_2000_gold'] });
        });

        test('initialState restores column pinning on a pivot result column', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
                initialState: { ...pivotState, columnPinning: { leftColIds: ['pivot_year_2000_gold'] } } as GridState,
            });
            await waitForNoLoadingRows(api);

            await waitFor(() => expect(api.getColumn('pivot_year_2000_gold')?.getPinned()).toBe('left'), {
                interval: 5,
            });
            await waitFor(() => expect(api.getState().columnPinning?.leftColIds).toEqual(['pivot_year_2000_gold']), {
                interval: 5,
            });
        });

        test('initialState restores an open pivot column group', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [...columnDefs, { field: 'silver' }],
                rowData: [
                    { country: 'Russia', year: 2000, gold: 66, silver: 5 },
                    { country: 'USA', year: 2000, gold: 40, silver: 3 },
                ],
                initialState: {
                    ...pivotState,
                    aggregation: {
                        aggregationModel: [
                            { colId: 'gold', aggFunc: 'sum' },
                            { colId: 'silver', aggFunc: 'sum' },
                        ],
                    },
                    columnGroup: { openColumnGroupIds: ['pivotGroup_year_2000'] },
                } as GridState,
            });
            await waitForNoLoadingRows(api);

            // The cached column-group state is refreshed once the pivot result columns exist, which is
            // strictly after the column itself appears — so poll the state, not the column. It starts
            // out undefined, so this cannot pass on tick 0.
            await waitFor(
                () => expect(api.getState().columnGroup).toEqual({ openColumnGroupIds: ['pivotGroup_year_2000'] }),
                { interval: 5 }
            );
        });
    });

    describe('Show Values As State', () => {
        const showValuesAsRowData = [
            { country: 'A', amount: 25 },
            { country: 'A', amount: 25 },
            { country: 'B', amount: 50 },
        ];
        const showValuesAsColumnDefs = [{ field: 'country' }, { field: 'amount', aggFunc: 'sum' }];
        const modeOf = (api: GridApi, colId: string) =>
            api.getColumnState().find((column) => column.colId === colId)?.showValuesAs ?? null;

        test('captures a runtime-applied mode in getState on an already-aggregated column', async () => {
            const api = gridsManager.createGrid('sva-runtime-capture', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });

            // No mode applied yet, so nothing to persist.
            expect(api.getState().showValuesAs).toBeUndefined();

            // Apply the mode at runtime (the column-menu / API path), not via the colDef.
            api.applyColumnState({ state: [{ colId: 'amount', showValuesAs: 'percentOfGrandTotal' }] });

            await new GridColumns(api, 'sva runtime capture').checkColumns(`
                CENTER
                ├── country "Country" width:200
                └── amount "Amount" width:200 aggFunc:sum %:percentOfGrandTotal
            `);
            await new GridRows(api, 'sva runtime capture').check(`
                ROOT id:ROOT_NODE_ID amount:"100.00%"
                ├── LEAF id:0 country:"A" amount:"25.00%"
                ├── LEAF id:1 country:"A" amount:"25.00%"
                └── LEAF id:2 country:"B" amount:"50.00%"
            `);

            expect(api.getState().showValuesAs).toEqual({
                showValuesAsModel: [{ colId: 'amount', showValuesAs: 'percentOfGrandTotal' }],
            });
        });

        test('restores a captured mode via setState and initialState', async () => {
            const source = gridsManager.createGrid('sva-source', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });
            source.applyColumnState({ state: [{ colId: 'amount', showValuesAs: 'percentOfGrandTotal' }] });
            await new GridRows(source, 'sva source').check(`
                ROOT id:ROOT_NODE_ID amount:"100.00%"
                ├── LEAF id:0 country:"A" amount:"25.00%"
                ├── LEAF id:1 country:"A" amount:"25.00%"
                └── LEAF id:2 country:"B" amount:"50.00%"
            `);
            const saved = source.getState();
            expect(saved.showValuesAs).toEqual({
                showValuesAsModel: [{ colId: 'amount', showValuesAs: 'percentOfGrandTotal' }],
            });

            const viaSetState = gridsManager.createGrid('sva-set-state', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });
            viaSetState.setState(structuredClone(saved));
            await new GridRows(viaSetState, 'sva setState').check(`
                ROOT id:ROOT_NODE_ID amount:"100.00%"
                ├── LEAF id:0 country:"A" amount:"25.00%"
                ├── LEAF id:1 country:"A" amount:"25.00%"
                └── LEAF id:2 country:"B" amount:"50.00%"
            `);
            expect(modeOf(viaSetState, 'amount')).toBe('percentOfGrandTotal');

            const viaInitialState = gridsManager.createGrid('sva-initial-state', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
                initialState: structuredClone(saved),
            });
            await new GridRows(viaInitialState, 'sva initialState').check(`
                ROOT id:ROOT_NODE_ID amount:"100.00%"
                ├── LEAF id:0 country:"A" amount:"25.00%"
                ├── LEAF id:1 country:"A" amount:"25.00%"
                └── LEAF id:2 country:"B" amount:"50.00%"
            `);
            expect(modeOf(viaInitialState, 'amount')).toBe('percentOfGrandTotal');
        });

        test('round-trips the object form (custom precision) via getState and initialState', async () => {
            const api = gridsManager.createGrid('sva-object-form', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });
            api.applyColumnState({
                state: [{ colId: 'amount', showValuesAs: { type: 'percentOfGrandTotal', precision: 0 } }],
            });
            await new GridRows(api, 'sva object form').check(`
                ROOT id:ROOT_NODE_ID amount:"100%"
                ├── LEAF id:0 country:"A" amount:"25%"
                ├── LEAF id:1 country:"A" amount:"25%"
                └── LEAF id:2 country:"B" amount:"50%"
            `);
            const saved = api.getState();
            expect(saved.showValuesAs).toEqual({
                showValuesAsModel: [{ colId: 'amount', showValuesAs: { type: 'percentOfGrandTotal', precision: 0 } }],
            });

            const restored = gridsManager.createGrid('sva-object-form-restored', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
                initialState: structuredClone(saved),
            });
            await new GridRows(restored, 'sva object form restored').check(`
                ROOT id:ROOT_NODE_ID amount:"100%"
                ├── LEAF id:0 country:"A" amount:"25%"
                ├── LEAF id:1 country:"A" amount:"25%"
                └── LEAF id:2 country:"B" amount:"50%"
            `);
            expect(modeOf(restored, 'amount')).toEqual({ type: 'percentOfGrandTotal', precision: 0 });
        });

        test('honours propertiesToIgnore / partial state when the section is omitted', async () => {
            const api = gridsManager.createGrid('sva-partial', {
                columnDefs: [
                    { field: 'country' },
                    { field: 'amount', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' },
                ],
                rowData: showValuesAsRowData,
            });
            await new GridRows(api, 'sva partial setup').check(`
                ROOT id:ROOT_NODE_ID amount:"100.00%"
                ├── LEAF id:0 country:"A" amount:"25.00%"
                ├── LEAF id:1 country:"A" amount:"25.00%"
                └── LEAF id:2 country:"B" amount:"50.00%"
            `);
            expect(modeOf(api, 'amount')).toBe('percentOfGrandTotal');

            const withoutSection: GridState = { ...api.getState(), showValuesAs: undefined };

            // Ignored section: the existing mode is preserved.
            api.setState(structuredClone(withoutSection), ['showValuesAs']);
            expect(modeOf(api, 'amount')).toBe('percentOfGrandTotal');

            // Full state with the section omitted: the mode is cleared.
            api.setState(structuredClone(withoutSection));
            expect(modeOf(api, 'amount')).toBeNull();
        });

        test('ignores a mode entry for a colId not in the grid', async () => {
            const api = gridsManager.createGrid('sva-stale-colid', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });

            // A stale entry is skipped while a valid sibling entry in the same model still applies.
            expect(() =>
                api.setState({
                    aggregation: { aggregationModel: [{ colId: 'amount', aggFunc: 'sum' }] },
                    showValuesAs: {
                        showValuesAsModel: [
                            { colId: 'does-not-exist', showValuesAs: 'percentOfColumnTotal' },
                            { colId: 'amount', showValuesAs: 'percentOfGrandTotal' },
                        ],
                    },
                })
            ).not.toThrow();

            expect(modeOf(api, 'amount')).toBe('percentOfGrandTotal');
        });

        test('round-trips object-form params and isolates the snapshot from the live column', async () => {
            const api = gridsManager.createGrid('sva-params-isolation', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });
            api.applyColumnState({
                state: [
                    {
                        colId: 'amount',
                        showValuesAs: { type: 'percentOfGrandTotal', params: { nested: { value: 1 }, list: [1, 2] } },
                    },
                ],
            });

            const saved = api.getState();
            expect(saved.showValuesAs).toEqual({
                showValuesAsModel: [
                    {
                        colId: 'amount',
                        showValuesAs: { type: 'percentOfGrandTotal', params: { nested: { value: 1 }, list: [1, 2] } },
                    },
                ],
            });

            // Mutating the returned snapshot (nested object and array) must not reach the live column's mode params.
            const snapshotMode = saved.showValuesAs!.showValuesAsModel[0].showValuesAs as {
                params: { nested: { value: number }; list: number[] };
            };
            snapshotMode.params.nested.value = 999;
            snapshotMode.params.list.push(3);

            const liveMode = modeOf(api, 'amount') as { params: { nested: { value: number }; list: number[] } };
            expect(liveMode.params.nested.value).toBe(1);
            expect(liveMode.params.list).toEqual([1, 2]);
        });

        test('drops the section from getState when a runtime mode is cleared', async () => {
            const api = gridsManager.createGrid('sva-runtime-clear', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });
            api.applyColumnState({ state: [{ colId: 'amount', showValuesAs: 'percentOfGrandTotal' }] });
            expect(api.getState().showValuesAs).toEqual({
                showValuesAsModel: [{ colId: 'amount', showValuesAs: 'percentOfGrandTotal' }],
            });

            api.applyColumnState({ state: [{ colId: 'amount', showValuesAs: null }] });
            expect(api.getState().showValuesAs).toBeUndefined();
        });

        test('isolates live column config from the object passed to setState', async () => {
            const api = gridsManager.createGrid('sva-input-isolation', {
                columnDefs: showValuesAsColumnDefs,
                rowData: showValuesAsRowData,
            });
            const input: GridState = {
                aggregation: { aggregationModel: [{ colId: 'amount', aggFunc: 'sum' }] },
                showValuesAs: {
                    showValuesAsModel: [
                        {
                            colId: 'amount',
                            showValuesAs: {
                                type: 'percentOfGrandTotal',
                                params: { nested: { value: 1 }, list: [1, 2] },
                            },
                        },
                    ],
                },
            };
            api.setState(input);
            const expectedMode = { type: 'percentOfGrandTotal', params: { nested: { value: 1 }, list: [1, 2] } };
            expect(modeOf(api, 'amount')).toEqual(expectedMode);

            // Mutating the caller's object after setState must not reach the live column config.
            const inputParams = input.showValuesAs!.showValuesAsModel[0].showValuesAs as {
                params: { nested: { value: number }; list: number[] };
            };
            inputParams.params.nested.value = 999;
            inputParams.params.list.push(3);

            expect(modeOf(api, 'amount')).toEqual(expectedMode);
        });
    });
});
