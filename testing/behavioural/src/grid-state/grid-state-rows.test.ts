import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, asyncSetTimeout, waitForNoLoadingRows } from 'ag-test-utils';

import type {
    GetRowIdParams,
    GridApi,
    GridOptions,
    GridState,
    IRowNode,
    IServerSideDatasource,
    IServerSideGetRowsParams,
} from 'ag-grid-community';

import { createFakeServer, createServerSideDatasource } from '../columnToolPanel/deferredPivotModeFakeServer';
import { defaultColumnDefs, defaultRowData, setupGridStateSuite } from './gridStateSuite';

describe('StateService - Grid State Management', () => {
    const gridsManager = setupGridStateSuite();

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

    // ===== ROW STATE TESTS =====
    describe('Row State', () => {
        /**
         * The grid once its last initial state report is heard. That report follows the first data rendered by
         * at least one task, while an earlier report still pending at that frame is heard right after it.
         */
        async function createGridAfterInitialState(options: GridOptions): Promise<GridApi> {
            let rendered = false;
            let initialised = false;
            const api = gridsManager.createGrid('myGrid', {
                ...options,
                onFirstDataRendered: () => setTimeout(() => (rendered = true)),
                onStateUpdated: () => (initialised = rendered),
            });
            await waitFor(() => expect(initialised).toBe(true), { interval: 5 });
            return api;
        }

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

        test('CSRM: getState right after rowNode.setExpanded and setRowNodeExpanded holds the expansion, and one stateUpdated reporting it follows their rowGroupOpened', async () => {
            const api = await createGridAfterInitialState({
                columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }],
                rowData: defaultRowData,
                getRowId: (params) => params.data.id,
            });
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

            await waitFor(
                () =>
                    expect(heard).toContain(
                        'stateUpdated rowGroupExpansion row-group-sport-Tennis,row-group-sport-Golf'
                    ),
                { interval: 5 }
            );
            await asyncSetTimeout(0);
            expect(heard).toEqual([
                'rowGroupOpened row-group-sport-Golf',
                'rowGroupOpened row-group-sport-Tennis',
                'stateUpdated rowGroupExpansion row-group-sport-Tennis,row-group-sport-Golf',
            ]);
        });

        test('CSRM: getState read in a callback of the first grouping, after a group is expanded there, holds the initial state expansion', () => {
            const initialExpansion = { expandedRowGroupIds: ['row-group-sport-Tennis'], collapsedRowGroupIds: [] };
            const read: unknown[] = [];
            let first: IRowNode | undefined;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        colId: 'sport',
                        rowGroup: true,
                        hide: true,
                        // the group of the first row exists while the next rows are grouped
                        valueGetter: (params) => {
                            const group = first?.parent;
                            if (!first) {
                                first = params.node!;
                            } else if (group?.level === 0 && read.length === 0) {
                                group.setExpanded(true);
                                read.push(group.id, params.api.getState().rowGroupExpansion);
                            }
                            return params.data.sport;
                        },
                    },
                    { field: 'name' },
                ],
                rowData: defaultRowData,
                getRowId: (params) => params.data.id,
                initialState: { rowGroupExpansion: initialExpansion },
            });

            expect(read).toEqual(['row-group-sport-Football', initialExpansion]);
            expect(api.getState().rowGroupExpansion).toEqual(initialExpansion);
        });

        test.each([
            {
                around: 'a change made before it keeping its own stateUpdated first',
                before: (api: GridApi) => api.setColumnWidths([{ key: 'name', newWidth: 321 }]),
                after: () => {},
                expected: [
                    'stateUpdated columnSizing',
                    'rowGroupOpened row-group-sport-Golf',
                    'stateUpdated rowGroupExpansion',
                ],
            },
            {
                around: 'a transaction updating rows after it',
                before: () => {},
                after: (api: GridApi) => api.applyTransaction({ update: [{ ...defaultRowData[0], name: 'Alicia' }] }),
                expected: ['rowGroupOpened row-group-sport-Golf', 'stateUpdated rowGroupExpansion'],
            },
        ])(
            'CSRM: an expansion getState read before its rowGroupOpened is raised is reported after it, with $around',
            async ({ before, after, expected }) => {
                // the expansion events wait for a frame, which here comes after the other change's events
                const requestAnimationFrame = window.requestAnimationFrame;
                window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(0), 20);
                try {
                    const api = await createGridAfterInitialState({
                        columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'name' }],
                        rowData: defaultRowData,
                        getRowId: (params) => params.data.id,
                        // a rows update reads the expansion again only when rows may open by default
                        isGroupOpenByDefault: () => false,
                        suppressAnimationFrame: false,
                    });
                    const heard: string[] = [];
                    api.addEventListener('rowGroupOpened', (event) => heard.push('rowGroupOpened ' + event.node.id));
                    api.addEventListener('stateUpdated', (event) => heard.push('stateUpdated ' + event.sources.join()));

                    before(api);
                    api.getRowNode('row-group-sport-Golf')!.setExpanded(true);
                    expect(api.getState().rowGroupExpansion?.expandedRowGroupIds).toEqual(['row-group-sport-Golf']);
                    after(api);

                    await waitFor(() => expect(heard).toContain('stateUpdated rowGroupExpansion'), { interval: 5 });
                    await asyncSetTimeout(0);
                    expect(heard).toEqual(expected);
                } finally {
                    window.requestAnimationFrame = requestAnimationFrame;
                }
            }
        );

        test('SSRM: getState right after setRowNodeExpanded holds the expansion', async () => {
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

        test('CSRM: one setState with a filter and a rowGroupExpansion refreshes the rows once, showing the filtered rows with that group expanded', async () => {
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

        test('CSRM: one setState turning on row grouping with a filter refreshes the rows once, showing the grouped filtered rows, cause and layout events before modelUpdated', async () => {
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

        test('CSRM: one setState turning on a sort with a filter refreshes the rows once, showing the sorted filtered rows, cause events before modelUpdated', async () => {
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

        test('CSRM: a setState changing the grouping expands the new groups its rowGroupExpansion names, refreshing the rows once', async () => {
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

            test('turning pivot mode on after expandAll', async () => {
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

            test('removing the pivot columns after expandAll in pivot mode', async () => {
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

        test('CSRM: getState lists the expanded groups right after new column definitions regroup the rows', async () => {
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

        test('CSRM: an initialState rowGroupExpansion is listed by getState, and expands its group, once rowData arrives after a column update', async () => {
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
            await waitFor(() => expect(api.getRowNode('row-group-sport-Tennis')?.expanded).toBe(true), { interval: 5 });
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
        test.each<[string, (api: GridApi) => void, string[][]]>([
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
            [
                'new column definitions',
                (api) =>
                    api.setGridOption('columnDefs', [
                        { field: 'country', hide: true },
                        { field: 'name', rowGroup: true },
                        { field: 'age' },
                    ]),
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

        test.each<[string, (api: GridApi) => void]>([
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
});
