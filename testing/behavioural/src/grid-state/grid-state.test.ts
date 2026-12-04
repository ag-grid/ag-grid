import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    DragEventDispatcher,
    GridColumns,
    GridRows,
    asyncSetTimeout,
    waitForNoLoadingRows,
} from 'ag-test-utils';

import type {
    GridApi,
    GridState,
    GridStateKey,
    IServerSideDatasource,
    IServerSideGetRowsParams,
} from 'ag-grid-community';
import { convertColumnState, enableDevValidations, getGridElement } from 'ag-grid-community';

import { defaultColumnDefs, defaultRowData, setupGridStateSuite } from './gridStateSuite';

describe('StateService - Grid State Management', () => {
    const gridsManager = setupGridStateSuite();

    // ===== COLUMN STATE TESTS =====
    describe('Column State', () => {
        test('getState shares no section object with the state given to initialState or setState', () => {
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
            const sources: string[][] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: defaultColumnDefs,
                rowData: defaultRowData,
                onStateUpdated: (event) => sources.push(event.sources),
            });
            await waitFor(() => expect(sources.flat()).toContain('gridInitializing'), { interval: 5 });
            const animating = () => !!getGridElement(api)!.querySelector('.ag-column-moving');

            api.setState({ columnOrder: { orderedColIds: ['sport', 'age', 'name', 'id'] } });

            expect(animating()).toBe(false);
            expect(api.getColumnState().map(({ colId }) => colId)).toEqual(['sport', 'age', 'name', 'id']);

            // A setState holds column animation off until its own stateUpdated is raised.
            await waitFor(() => expect(sources.flat()).toContain('api'), { interval: 5 });
            api.moveColumns(['id'], 1);
            expect(animating()).toBe(true);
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

        test('the column sizing state follows each width and flex change, and a resize that changes none leaves it', async () => {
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
                await waitFor(() => expect(api.getProvidedColumnGroup('2')?.isExpanded()).toBe(true), { interval: 5 });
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

            await waitFor(
                () =>
                    expect(api.getState().columnGroup?.headerNames).toEqual([{ groupId: '2', headerName: 'Renamed' }]),
                { interval: 5 }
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

        test('one setState call changing visibility, pinning, order, sizing and an open group is one displayedColumnsChanged', async () => {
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

            test('created in pivot mode', async () => {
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
