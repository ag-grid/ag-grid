import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, asyncSetTimeout } from 'ag-test-utils';

import type { GridOptions, GridState } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';

import { defaultColumnDefs, defaultRowData, setupGridStateSuite } from './gridStateSuite';

describe('StateService - Grid State Management', () => {
    const gridsManager = setupGridStateSuite();

    // ===== STATE UPDATES TESTS =====
    describe('State Updates and Events', () => {
        test('a column state change keeps the getState() objects of the column sections it leaves unchanged', async () => {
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
            await waitFor(() => expect(sources).toEqual([['gridInitializing']]), { interval: 5 });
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

            await waitFor(() => expect(sources.flat()).toContain('columnOrder'), { interval: 5 });
            sources.length = 0;
            api.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });
            await waitFor(() => expect(sources).toEqual([['sort']]), { interval: 5 });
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
            // the throw left the pagination section as the state gave it, unset: the rows refresh reads it back
            await waitFor(() => expect(sources).toEqual([['api'], ['columnSizing'], ['filter', 'pagination']]), {
                interval: 5,
            });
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

            test('applyColumnState pinning and sorting a column lists columnPinning and sort', async () => {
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

            test('applyColumnState setting a width and hiding a column lists columnSizing and columnVisibility', async () => {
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

            test('turning pivot mode on lists the pivot, the order and sizes of its result columns and the sort they take', async () => {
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

            test('removing a column through columnDefs lists columnSizing and columnOrder', async () => {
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

            test('columnDefs replacing a column by another, removing every column, then adding one, each list columnSizing and columnOrder', async () => {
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

            test('setRowGroupColumns lists rowGroup, the columnVisibility of the column it hides, and the columnOrder and columnSizing the group column adds', async () => {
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
});
