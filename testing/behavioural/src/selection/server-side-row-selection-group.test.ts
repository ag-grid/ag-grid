import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, assertSelectedRowsById, assertSelectedRowsByIndex } from 'ag-test-utils';

import type { GetRowIdParams, GridOptions, IRowNode } from 'ag-grid-community';
import { _createInternalFeatureFlagsModule } from 'ag-grid-community';

import { fakeFetch } from './group-data';
import { createGridAndWait, setupServerSideRowSelectionSuite } from './serverSideRowSelectionHarness';

const clickToggleSelection = { modules: [_createInternalFeatureFlagsModule({ clickToggleSelection: true })] };

describe('Row Selection Grid Options', () => {
    describe('User Interactions', () => {
        describe('Group selection', () => {
            setupServerSideRowSelectionSuite();

            function getRowIdRaw(params: Pick<GetRowIdParams, 'api' | 'data' | 'parentKeys'>) {
                return getRowId({ ...params, level: -1, context: {} });
            }
            function getRowId(params: GetRowIdParams): string {
                return (params.parentKeys ?? []).join('-') + ':' + JSON.stringify(params.data);
            }
            const groupGridOptions: Partial<GridOptions> = {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'sport', rowGroup: true, hide: true },
                    { field: 'age' },
                    { field: 'year' },
                    { field: 'date' },
                ],
                autoGroupColumnDef: {
                    headerName: 'Athlete',
                    field: 'athlete',
                    cellRenderer: 'agGroupCellRenderer',
                },
                rowModelType: 'serverSide',
                serverSideDatasource: {
                    getRows(params) {
                        const data = fakeFetch(params.request);
                        return params.success({ rowData: data, rowCount: data.length });
                    },
                },
                getRowId,
            };

            test('checking a group row selects only that row', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow' },
                });
                await new GridColumns(api, `checking a group row selects only that row setup`).checkColumns(`
                    CENTER
                    ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                    ├── ag-Grid-AutoColumn "Athlete" width:200
                    ├── age "Age" width:200
                    ├── year "Year" width:200
                    └── date "Date" width:200
                `);
                await new GridRows(api, `checking a group row selects only that row setup`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── GROUP collapsed id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);

                actions.toggleCheckboxByIndex(0);
                assertSelectedRowsByIndex([0], api);
                await new GridRows(api, `checking a group row selects only that row final state`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── GROUP selected collapsed id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);
            });

            test('clicking group row with `groupSelects = "descendants"` enabled selects that row and all its children', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow', groupSelects: 'descendants' },
                });

                // Group selects children
                actions.toggleCheckboxByIndex(0);
                await actions.expandGroupRowByIndex(0);

                assertSelectedRowsById(
                    [
                        { data: { country: 'United States' } },
                        { parentKeys: ['United States'], data: { sport: 'Swimming' } },
                        { parentKeys: ['United States'], data: { sport: 'Gymnastics' } },
                    ].map((p) => getRowIdRaw({ ...p, api })),
                    api
                );

                // Can un-select child row
                actions.toggleCheckboxByIndex(1);

                assertSelectedRowsById(
                    [{ parentKeys: ['United States'], data: { sport: 'Gymnastics' } }].map((r) =>
                        getRowIdRaw({ ...r, api })
                    ),
                    api
                );

                // Toggling group row from indeterminate state selects all children
                actions.toggleCheckboxByIndex(0);
                assertSelectedRowsById(
                    [
                        { data: { country: 'United States' } },
                        { parentKeys: ['United States'], data: { sport: 'Swimming' } },
                        { parentKeys: ['United States'], data: { sport: 'Gymnastics' } },
                    ].map((r) => getRowIdRaw({ ...r, api })),
                    api
                );

                // Toggle group row again de-selects all children
                actions.toggleCheckboxByIndex(0);
                assertSelectedRowsById([], api);
                await new GridRows(
                    api,
                    `clicking group row with _groupSelects = "descendants"_ enabled selects that row  final state`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ GROUP id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    │ ├── GROUP-leafGroup collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                    │ └── GROUP-leafGroup collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                    ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);
            });

            test('de/select group row with `groupSelects = "descendants"` and `enableClickSelection`', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow', groupSelects: 'descendants', enableClickSelection: true },
                });

                actions.clickRowByIndex(0);
                await actions.expandGroupRowByIndex(0);

                assertSelectedRowsById(
                    [
                        { data: { country: 'United States' } },
                        { parentKeys: ['United States'], data: { sport: 'Swimming' } },
                        { parentKeys: ['United States'], data: { sport: 'Gymnastics' } },
                    ].map((r) => getRowIdRaw({ ...r, api })),
                    api
                );

                actions.clickRowByIndex(1, { ctrlKey: true });
                assertSelectedRowsById(
                    [{ parentKeys: ['United States'], data: { sport: 'Gymnastics' } }].map((r) =>
                        getRowIdRaw({ ...r, api })
                    ),
                    api
                );
                await new GridRows(
                    api,
                    `de/select group row with _groupSelects = "descendants"_ and _enableClickSelectio final state`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ GROUP indeterminate id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    │ ├── GROUP-leafGroup collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                    │ └── GROUP-leafGroup selected collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                    ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);
            });

            test('with click toggle, clicking a group row whose subtree is the whole selection deselects it', async () => {
                const [api, actions] = await createGridAndWait(
                    {
                        ...groupGridOptions,
                        rowSelection: {
                            mode: 'multiRow',
                            groupSelects: 'descendants',
                            enableClickSelection: true,
                        },
                    },
                    clickToggleSelection
                );

                actions.clickRowByIndex(0);
                assertSelectedRowsById([getRowIdRaw({ data: { country: 'United States' }, api })], api);

                actions.clickRowByIndex(0);
                assertSelectedRowsById([], api);
            });

            test('with click toggle, clicking a group row does not deselect it while another group is selected', async () => {
                const [api, actions] = await createGridAndWait(
                    {
                        ...groupGridOptions,
                        rowSelection: {
                            mode: 'multiRow',
                            groupSelects: 'descendants',
                            enableClickSelection: true,
                        },
                    },
                    clickToggleSelection
                );

                actions.clickRowByIndex(0);
                actions.clickRowByIndex(1, { ctrlKey: true });
                assertSelectedRowsById(
                    [
                        getRowIdRaw({ data: { country: 'United States' }, api }),
                        getRowIdRaw({ data: { country: 'Russia' }, api }),
                    ],
                    api
                );

                // a second branch holds its own selection state, so the click reduces rather than clears
                actions.clickRowByIndex(0);
                assertSelectedRowsById([getRowIdRaw({ data: { country: 'United States' }, api })], api);
            });

            test.each([undefined, 'bottom'] as const)(
                "with click toggle, clicking a group that is its parent's only row deselects it, group total row %s",
                async (groupTotalRow) => {
                    const [api, actions] = await createGridAndWait(
                        {
                            ...groupGridOptions,
                            groupTotalRow,
                            rowSelection: {
                                mode: 'multiRow',
                                groupSelects: 'descendants',
                                enableClickSelection: true,
                            },
                        },
                        clickToggleSelection
                    );

                    const russia = getRowIdRaw({ data: { country: 'Russia' }, api });
                    const gymnastics = getRowIdRaw({ data: { sport: 'Gymnastics' }, parentKeys: ['Russia'], api });
                    api.getRowNode(russia)!.setExpanded(true);
                    await waitFor(() => expect(api.getRowNode(gymnastics)).toBeDefined());

                    // Russia holds this sport alone, so selecting it marks Russia selected as well
                    actions.clickRowByIndex(2);
                    assertSelectedRowsById([russia, gymnastics], api);

                    actions.clickRowByIndex(2);
                    assertSelectedRowsById([], api);
                }
            );

            test('with click toggle, clicking a row does not deselect it while filtered-out siblings are selected', async () => {
                const rows = [
                    { country: 'X', name: 'A' },
                    { country: 'X', name: 'B' },
                ];
                const [api, actions] = await createGridAndWait(
                    {
                        columnDefs: [
                            { field: 'country', rowGroup: true, hide: true },
                            { field: 'name', filter: 'agTextColumnFilter' },
                        ],
                        autoGroupColumnDef: { headerName: 'Athlete', cellRenderer: 'agGroupCellRenderer' },
                        rowModelType: 'serverSide',
                        getRowId,
                        serverSideDatasource: {
                            getRows(params) {
                                const { filterModel, groupKeys } = params.request;
                                const name = (filterModel as Record<string, { filter?: string }>)?.name?.filter;
                                const visible = rows.filter((row) => !name || row.name === name);
                                const rowData = groupKeys.length
                                    ? visible.filter((row) => row.country === groupKeys[0])
                                    : [...new Set(visible.map((row) => row.country))].map((country) => ({ country }));
                                return params.success({ rowData, rowCount: rowData.length });
                            },
                        },
                        rowSelection: {
                            mode: 'multiRow',
                            groupSelects: 'descendants',
                            enableClickSelection: true,
                        },
                    },
                    clickToggleSelection
                );

                const groupX = getRowIdRaw({ data: { country: 'X' }, api });
                const rowA = getRowIdRaw({ data: { country: 'X', name: 'A' }, parentKeys: ['X'], api });
                const rowB = getRowIdRaw({ data: { country: 'X', name: 'B' }, parentKeys: ['X'], api });

                actions.clickRowByIndex(0);
                assertSelectedRowsById([groupX], api);

                // B leaves the view but stays selected, so A is not the whole selection
                api.setFilterModel({ name: { filterType: 'text', type: 'equals', filter: 'A' } });
                await waitFor(() => expect(api.getRowNode(rowB)).toBeUndefined());
                await waitFor(() => expect(api.getRowNode(groupX)).toBeDefined());
                api.getRowNode(groupX)!.setExpanded(true);
                await waitFor(() => expect(api.getRowNode(rowA)).toBeDefined());

                actions.clickRowByIndex(1);
                expect(api.getServerSideSelectionState()).toEqual({
                    selectAllChildren: false,
                    toggledNodes: [{ nodeId: groupX, selectAllChildren: false, toggledNodes: [{ nodeId: rowA }] }],
                });
            });

            test('with groupSelects descendants a group turning selectable keeps its rows selected', async () => {
                let groupCount = 0;
                const rows = [
                    { country: 'X', name: 'A' },
                    { country: 'X', name: 'B' },
                ];
                const [api] = await createGridAndWait({
                    columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'name' }],
                    autoGroupColumnDef: { headerName: 'Athlete', cellRenderer: 'agGroupCellRenderer' },
                    rowModelType: 'serverSide',
                    getRowId: (params) => (params.data.name ?? params.data.country) as string,
                    serverSideDatasource: {
                        getRows(params) {
                            const rowData = params.request.groupKeys.length
                                ? [...rows]
                                : [{ country: 'X', count: groupCount }];
                            return params.success({ rowData, rowCount: rowData.length });
                        },
                    },
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        isRowSelectable: (node) => !node.group || node.data.count > 0,
                    },
                });
                api.getRowNode('X')!.setExpanded(true);
                await waitFor(() => expect(api.getRowNode('B')?.data.name).toBe('B'));
                expect(api.getRowNode('X')!.selectable).toBe(false);
                api.setNodesSelected({ nodes: [api.getRowNode('A')!, api.getRowNode('B')!], newValue: true });
                expect(api.getRowNode('A')!.isSelected()).toBe(true);
                const selectionState = api.getServerSideSelectionState();

                groupCount = 2;
                api.refreshServerSide({ purge: false });
                await waitFor(() => expect(api.getRowNode('X')!.data.count).toBe(2));

                expect(api.getRowNode('X')!.selectable).toBe(true);
                expect(api.getServerSideSelectionState()).toEqual(selectionState);
                expect(api.getRowNode('A')!.isSelected()).toBe(true);
            });

            test('a group row follows isRowSelectable when one of its cells is edited', async () => {
                const [api] = await createGridAndWait({
                    columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'count' }],
                    rowModelType: 'serverSide',
                    getRowId: (params) => params.data.country as string,
                    serverSideDatasource: {
                        getRows: (params) => params.success({ rowData: [{ country: 'X', count: 0 }], rowCount: 1 }),
                    },
                    rowSelection: { mode: 'multiRow', isRowSelectable: (node) => node.data.count > 0 },
                });
                const group = api.getRowNode('X')!;
                expect(group.selectable).toBe(false);

                group.setDataValue('count', 2);

                expect(group.selectable).toBe(true);
            });

            test('Cannot select group rows where `isRowSelectable` returns false and `groupSelects` = "self"', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        isRowSelectable: (node) => node.data?.sport === 'Swimming',
                    },
                });
                await new GridRows(
                    api,
                    `Cannot select group rows where _isRowSelectable_ returns false and _groupSelects setup`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── GROUP 🚫 collapsed id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    ├── GROUP 🚫 collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP 🚫 collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP 🚫 collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP 🚫 collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP 🚫 collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);

                await actions.expandGroupRowByIndex(0);

                actions.toggleCheckboxByIndex(0);
                assertSelectedRowsById([], api);

                actions.toggleCheckboxByIndex(1);
                assertSelectedRowsById(
                    [{ parentKeys: ['United States'], data: { sport: 'Swimming' } }].map((r) =>
                        getRowIdRaw({ ...r, api })
                    ),
                    api
                );
                await new GridRows(
                    api,
                    `Cannot select group rows where _isRowSelectable_ returns false and _groupSelects final state`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ GROUP 🚫 id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    │ ├── GROUP-leafGroup selected collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                    │ └── GROUP-leafGroup 🚫 collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                    ├── GROUP 🚫 collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP 🚫 collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP 🚫 collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP 🚫 collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP 🚫 collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);
            });

            test('Cannot select group rows where `isRowSelectable` returns false and `groupSelects` = "descendants"', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        isRowSelectable: (node) => node.data?.sport === 'Swimming',
                    },
                });

                await actions.expandGroupRowByIndex(0);

                actions.toggleCheckboxByIndex(0);
                assertSelectedRowsById([], api);
                await new GridRows(
                    api,
                    `Cannot select group rows where _isRowSelectable_ returns false and _groupSelects final state`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ GROUP 🚫 id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    │ ├── GROUP-leafGroup collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                    │ └── GROUP-leafGroup 🚫 collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                    ├── GROUP 🚫 collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP 🚫 collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP 🚫 collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP 🚫 collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP 🚫 collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);
            });

            test('with groupSelects descendants, a group whose only selected row turns un-selectable shows unselected', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow', groupSelects: 'descendants' },
                });
                await actions.expandGroupRowByIndex(0);
                const swimming = api.getRowNode(
                    getRowIdRaw({ parentKeys: ['United States'], data: { sport: 'Swimming' }, api })
                )!;
                await actions.expandGroupRowByIndex(swimming.rowIndex!);
                const athlete = api.getDisplayedRowAtIndex(swimming.rowIndex! + 1)!;
                athlete.setSelected(true);
                expect(swimming.isSelected()).toBe(undefined);

                api.setGridOption('rowSelection', {
                    mode: 'multiRow',
                    groupSelects: 'descendants',
                    isRowSelectable: (node) => node.group === true,
                });

                expect(athlete.isSelected()).toBe(false);
                expect(swimming.isSelected()).toBe(false);
            });

            test('after select all, a group isRowSelectable rejects shows unselected once reloaded', async () => {
                const [api] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow', isRowSelectable: (node) => !node.group },
                });
                api.selectAll();
                const groupBeforeReload = api.getDisplayedRowAtIndex(0);

                api.refreshServerSide({ purge: true });

                await waitFor(() => {
                    const group = api.getDisplayedRowAtIndex(0);
                    expect(group !== groupBeforeReload && group?.stub === false).toBe(true);
                });
                expect(api.getDisplayedRowAtIndex(0)!.selectable).toBe(false);
                expect(api.getDisplayedRowAtIndex(0)!.isSelected()).toBe(false);
            });

            test('with groupSelects descendants, a group isRowSelectable rejects shows its rows selection, before and after a reload', async () => {
                const [api] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        isRowSelectable: (node) => !node.group,
                    },
                });
                const groupBeforeReload = api.getDisplayedRowAtIndex(0)!;

                api.selectAll();

                expect(groupBeforeReload.isSelected()).toBe(true);
                api.refreshServerSide({ purge: true });
                await waitFor(() => {
                    const group = api.getDisplayedRowAtIndex(0);
                    expect(group !== groupBeforeReload && group?.stub === false).toBe(true);
                });
                expect(api.getDisplayedRowAtIndex(0)!.selectable).toBe(false);
                expect(api.getDisplayedRowAtIndex(0)!.isSelected()).toBe(true);
            });

            test('with groupSelects descendants, a selected group isRowSelectable rejects can be deselected, but not selected again, through the API', async () => {
                let groupsAccepted = true;
                const rowSelection = {
                    mode: 'multiRow',
                    groupSelects: 'descendants',
                    isRowSelectable: (node: IRowNode) => groupsAccepted || !node.group,
                } as const;
                const [api] = await createGridAndWait({ ...groupGridOptions, rowSelection });
                const unitedStates = api.getDisplayedRowAtIndex(0)!;
                const emptyState = api.getServerSideSelectionState();
                api.setNodesSelected({ nodes: [unitedStates], newValue: true });
                groupsAccepted = false;
                api.setGridOption('rowSelection', {
                    ...rowSelection,
                    isRowSelectable: (node) => groupsAccepted || !node.group,
                });
                expect(unitedStates.selectable).toBe(false);
                expect(unitedStates.isSelected()).toBe(true);

                api.setNodesSelected({ nodes: [unitedStates], newValue: false });

                expect(unitedStates.isSelected()).toBe(false);
                expect(api.getServerSideSelectionState()).toEqual(emptyState);

                const sources: string[] = [];
                api.addEventListener('selectionChanged', (event) => sources.push(event.source));
                api.setNodesSelected({ nodes: [unitedStates], newValue: true });

                expect(unitedStates.isSelected()).toBe(false);
                expect(api.getServerSideSelectionState()).toEqual(emptyState);
                api.selectAll(); // its event lands after any the refused selection raised
                await waitFor(() => expect(sources).toEqual(['apiSelectAll']));
            });

            test('with groupSelects descendants, deselecting a group isRowSelectable rejects after select all deselects all its rows', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        isRowSelectable: (node) => !node.group,
                    },
                });
                await actions.expandGroupRowByIndex(0);
                const unitedStates = api.getDisplayedRowAtIndex(0)!;
                const swimming = api.getRowNode(
                    getRowIdRaw({ parentKeys: ['United States'], data: { sport: 'Swimming' }, api })
                )!;
                await actions.expandGroupRowByIndex(swimming.rowIndex!);
                const athlete = api.getDisplayedRowAtIndex(swimming.rowIndex! + 1)!;
                api.selectAll();
                athlete.setSelected(false);

                unitedStates.setSelected(false);

                expect([unitedStates, swimming, athlete].map((node) => node.isSelected())).toEqual([
                    false,
                    false,
                    false,
                ]);
                expect(api.getDisplayedRowAtIndex(swimming.rowIndex! + 2)!.isSelected()).toBe(false);
            });

            test('with groupSelects descendants, a transaction removing the one row deselected in a selected nested group leaves the group alone selected', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow', groupSelects: 'descendants' },
                });
                await actions.expandGroupRowByIndex(0);
                const swimming = api.getRowNode(
                    getRowIdRaw({ parentKeys: ['United States'], data: { sport: 'Swimming' }, api })
                )!;
                await actions.expandGroupRowByIndex(swimming.rowIndex!);
                const athlete = api.getDisplayedRowAtIndex(swimming.rowIndex! + 1)!;
                swimming.setSelected(true);
                const groupAloneSelected = api.getServerSideSelectionState();
                athlete.setSelected(false);
                const sources: string[] = [];
                api.addEventListener('selectionChanged', (event) => sources.push(event.source));

                const result = api.applyServerSideTransaction({
                    route: ['United States', 'Swimming'],
                    remove: [athlete.data],
                });

                expect(result?.remove).toEqual([athlete]);
                await waitFor(() => expect(sources).toEqual(['rowDataChanged']));
                expect(api.getServerSideSelectionState()).toEqual(groupAloneSelected);
                expect(swimming.isSelected()).toBe(true);
            });

            test('with groupSelects descendants, a range selection across a group isRowSelectable rejects selects only the rows in the range', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        isRowSelectable: (node) => !node.group,
                    },
                });
                await actions.expandGroupRowByIndex(0);
                const sportId = (sport: string) => getRowIdRaw({ parentKeys: ['United States'], data: { sport }, api });
                await actions.expandGroupRowByIndex(api.getRowNode(sportId('Swimming'))!.rowIndex!);
                const gymnastics = api.getRowNode(sportId('Gymnastics'))!;
                await actions.expandGroupRowByIndex(gymnastics.rowIndex!);
                const rangeEnd = gymnastics.rowIndex! + 1;
                const afterRange = api.getDisplayedRowAtIndex(rangeEnd + 1)!;
                expect(afterRange.parent).toBe(gymnastics);

                actions.toggleCheckboxByIndex(gymnastics.rowIndex! - 1);
                actions.toggleCheckboxByIndex(rangeEnd, { shiftKey: true });

                expect(api.getDisplayedRowAtIndex(rangeEnd)!.isSelected()).toBe(true);
                expect(afterRange.isSelected()).toBe(false);
            });

            test('Selection state does not change when `isRowSelectable` changes', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        isRowSelectable: (node) => node.data?.sport === 'Swimming',
                    },
                });

                await actions.expandGroupRowByIndex(0);

                actions.toggleCheckboxByIndex(1);
                assertSelectedRowsById(
                    [{ parentKeys: ['United States'], data: { sport: 'Swimming' } }].map((r) =>
                        getRowIdRaw({ ...r, api })
                    ),
                    api
                );

                api.setGridOption('rowSelection', {
                    mode: 'multiRow',
                    groupSelects: 'descendants',
                    isRowSelectable: (node) => node.data?.sport === 'Gymnastics',
                });
                await new GridColumns(
                    api,
                    `Selection state does not change when _isRowSelectable_ changes after setGridOption rowSelection`
                ).checkColumns(`
                    CENTER
                    ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                    ├── ag-Grid-AutoColumn "Athlete" width:200
                    ├── age "Age" width:200
                    ├── year "Year" width:200
                    └── date "Date" width:200
                `);
                await new GridRows(
                    api,
                    `Selection state does not change when _isRowSelectable_ changes after setGridOption rowSelection`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ GROUP indeterminate 🚫 id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    │ ├── GROUP-leafGroup selected 🚫 collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                    │ └── GROUP-leafGroup collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                    ├── GROUP 🚫 collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP 🚫 collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP 🚫 collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP 🚫 collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP 🚫 collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP 🚫 collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);

                assertSelectedRowsById(
                    [{ parentKeys: ['United States'], data: { sport: 'Swimming' } }].map((r) =>
                        getRowIdRaw({ ...r, api })
                    ),
                    api
                );
            });

            test('Selection when `enableSelectionWithoutKeys` for defaultStrategy', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: { mode: 'multiRow', enableSelectionWithoutKeys: true, enableClickSelection: true },
                });

                await actions.expandGroupRowByIndex(0);

                actions.clickRowByIndex(1);
                actions.clickRowByIndex(2);

                assertSelectedRowsById(
                    [
                        { parentKeys: ['United States'], data: { sport: 'Swimming' } },
                        { parentKeys: ['United States'], data: { sport: 'Gymnastics' } },
                    ].map((r) => getRowIdRaw({ ...r, api })),
                    api
                );
                await new GridRows(api, `Selection when _enableSelectionWithoutKeys_ for defaultStrategy final state`)
                    .check(`
                        ROOT id:ROOT_NODE_ID
                        ├─┬ GROUP id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                        │ ├── GROUP-leafGroup selected collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                        │ └── GROUP-leafGroup selected collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                        ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                        ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                        ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                        ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                        ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                        ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                        └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                    `);
            });

            // This behaviour is actually explicitly disabled because it doesn't work in CSRM
            // however, keep the test because it works (at time of writing) in SSRM and we may want
            // to bring this behaviour back
            test.skip('Selection when `enableSelectionWithoutKeys` for `groupSelects = "descendants"`', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                        enableSelectionWithoutKeys: true,
                        enableClickSelection: true,
                    },
                });

                await actions.expandGroupRowByIndex(0);

                actions.clickRowByIndex(1);
                actions.clickRowByIndex(2);

                assertSelectedRowsById(
                    [
                        { data: { country: 'United States' } },
                        { parentKeys: ['United States'], data: { sport: 'Swimming' } },
                        { parentKeys: ['United States'], data: { sport: 'Gymnastics' } },
                    ].map((r) => getRowIdRaw({ ...r, api })),
                    api
                );
            });

            test('selecting footer node selects sibling (i.e. group node)', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    groupTotalRow: 'bottom',
                    rowSelection: {
                        mode: 'multiRow',
                    },
                });

                await actions.expandGroupRowByIndex(0);

                actions.toggleCheckboxByIndex(3);

                assertSelectedRowsById([':{"country":"United States"}'], api);
                await new GridRows(api, `selecting footer node selects sibling (i.e. group node) final state`).check(
                    `
                        ROOT id:ROOT_NODE_ID
                        ├─┬ GROUP selected id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                        │ ├── GROUP-leafGroup collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                        │ ├── GROUP-leafGroup collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                        │ └─ footer selected collapsed id:'rowGroupFooter_:{"country":"United States"}' ag-Grid-AutoColumn:"Total United States" country:"United States"
                        ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                        ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                        ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                        ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                        ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                        ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                        └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                    `
                );
            });

            test('selecting footer node selects sibling (i.e. group node) when `groupSelects = "descendants"`', async () => {
                const [api, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    groupTotalRow: 'bottom',
                    rowSelection: {
                        mode: 'multiRow',
                        groupSelects: 'descendants',
                    },
                });

                await actions.expandGroupRowByIndex(0);

                actions.toggleCheckboxByIndex(3);

                assertSelectedRowsById(
                    [
                        { data: { country: 'United States' } },
                        { parentKeys: ['United States'], data: { sport: 'Swimming' } },
                        { parentKeys: ['United States'], data: { sport: 'Gymnastics' } },
                    ].map((r) => getRowIdRaw({ ...r, api })),
                    api
                );
                await new GridRows(
                    api,
                    `selecting footer node selects sibling (i.e. group node) when _groupSelects = "de final state`
                ).check(`
                    ROOT id:ROOT_NODE_ID
                    ├─┬ GROUP selected id:':{"country":"United States"}' ag-Grid-AutoColumn:"United States" country:"United States"
                    │ ├── GROUP-leafGroup selected collapsed id:'United States:{"sport":"Swimming"}' ag-Grid-AutoColumn:"Swimming" sport:"Swimming"
                    │ ├── GROUP-leafGroup selected collapsed id:'United States:{"sport":"Gymnastics"}' ag-Grid-AutoColumn:"Gymnastics" sport:"Gymnastics"
                    │ └─ footer selected collapsed id:'rowGroupFooter_:{"country":"United States"}' ag-Grid-AutoColumn:"Total United States" country:"United States"
                    ├── GROUP collapsed id:':{"country":"Russia"}' ag-Grid-AutoColumn:"Russia" country:"Russia"
                    ├── GROUP collapsed id:':{"country":"Australia"}' ag-Grid-AutoColumn:"Australia" country:"Australia"
                    ├── GROUP collapsed id:':{"country":"Canada"}' ag-Grid-AutoColumn:"Canada" country:"Canada"
                    ├── GROUP collapsed id:':{"country":"Norway"}' ag-Grid-AutoColumn:"Norway" country:"Norway"
                    ├── GROUP collapsed id:':{"country":"China"}' ag-Grid-AutoColumn:"China" country:"China"
                    ├── GROUP collapsed id:':{"country":"Zimbabwe"}' ag-Grid-AutoColumn:"Zimbabwe" country:"Zimbabwe"
                    └── GROUP collapsed id:':{"country":"Netherlands"}' ag-Grid-AutoColumn:"Netherlands" country:"Netherlands"
                `);
            });
        });
    });
});
