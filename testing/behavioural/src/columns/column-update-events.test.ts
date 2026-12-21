import { fireEvent, getByTestId, waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, DragEventDispatcher, TestGridsManager, asyncSetTimeout, mockGridLayout } from 'ag-test-utils';

import type {
    AgColumn,
    AgEventType,
    ColDef,
    Column,
    ColumnState,
    GetRowIdParams,
    GridApi,
    GridOptions,
    IColumnStateUpdateStrategy,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnAutoSizeModule,
    TextFilterModule,
    agTestIdFor,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import {
    AllEnterpriseModule,
    PivotModule,
    RowGroupingModule,
    RowNumbersModule,
    ServerSideRowModelModule,
    SetFilterModule,
} from 'ag-grid-enterprise';

import type { AnyEventApi } from './column-update-events-helpers';
import { EVERYTHING_CHANGED_DEPRECATED, captureWarnings, settle } from './column-update-events-helpers';

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

describe('the column events of a column tool panel apply', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    const ids = (columns: Column[] | null) => (columns ?? []).map((column) => column.getColId()).join();

    /** A grid whose column tool panel applies on its Apply button, and the strategy holding the pending changes. */
    const createApplyGrid = async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }, { field: 'd' }],
            rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columns',
                        toolPanel: 'agColumnsToolPanel',
                        toolPanelParams: { buttons: ['apply'] },
                    },
                ],
                defaultToolPanel: 'columns',
            },
        });
        const toolPanel = await waitFor(() => {
            const panel = api.getToolPanelInstance('columns') as any;
            expect(panel).toBeTruthy();
            return panel;
        });
        const strategy: IColumnStateUpdateStrategy = toolPanel.beans.columnStateUpdateStrategy;
        return { api, strategy };
    };

    test('a pivot mode the tool panel turns on reports the sort it changes with the tool panel source', async () => {
        setupAgTestIds();
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, sort: 'desc' },
                { field: 'gold', aggFunc: 'sum' },
            ],
            groupDisplayType: 'custom',
            autoGroupColumnDef: { sort: 'asc' },
            rowData: [
                { country: 'a', gold: 1 },
                { country: 'b', gold: 2 },
            ],
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
        });
        const toggle = await waitFor(() => getByTestId(document.body, agTestIdFor.pivotModeSelect()));
        const sorts: string[] = [];
        api.addEventListener('sortChanged', (event) => sorts.push(`${event.source} ${ids(event.columns ?? null)}`));

        fireEvent.click(toggle);
        await settle();

        expect(api.isPivotMode()).toBe(true);
        expect(sorts).toEqual(['toolPanelUi country']);
    });

    test('a column grouped with others by an apply is told once the apply has laid them out', async () => {
        const { api, strategy } = await createApplyGrid();
        const a = api.getColumn('a') as AgColumn;
        const seen: string[] = [];
        a.addEventListener('columnRowGroupChanged', () => seen.push(ids(api.getAllDisplayedColumns())));

        strategy.setRowGroupColumns(true, [a, api.getColumn('c') as AgColumn], 'toolPanelUi');
        strategy.commit(true);

        expect(seen).toEqual([ids(api.getAllDisplayedColumns())]);
        expect(api.getAllDisplayedColumns()[0].getColId()).toBe('ag-Grid-AutoColumn');
    });

    test('a column listener resizing a column during an apply leaves the apply reporting its own source', async () => {
        const { api, strategy } = await createApplyGrid();
        const sources: string[] = [];
        // `b` is moved by the apply alone: the listener resizes `d`, to its right
        api.getColumn('b')!.addEventListener('leftChanged', (event) => sources.push(event.source));
        api.getColumn('a')!.addEventListener('visibleChanged', () =>
            api.setColumnWidths([{ key: 'd', newWidth: 150 }])
        );

        strategy.setColumnsVisible(true, [api.getColumn('a') as AgColumn], false, 'toolPanelUi');
        strategy.commit(true);

        expect(sources).toEqual(['toolPanelUi']);
    });

    test('a listener throwing during an apply leaves the next operation telling its columns once they are final', async () => {
        const { api, strategy } = await createApplyGrid();
        const a = api.getColumn('a') as AgColumn;
        let fail = true;
        a.addEventListener('columnRowGroupChanged', () => {
            if (fail) {
                fail = false;
                throw new Error('listener failed');
            }
        });
        // a visibility op after a role op closes and reopens the apply's update, and the close raises the role events
        strategy.setRowGroupColumns(true, [a], 'toolPanelUi');
        strategy.setColumnsVisible(true, [api.getColumn('b') as AgColumn], false, 'toolPanelUi');
        expect(() => strategy.commit(true)).toThrow('listener failed');
        // the operations after the throw are applied all the same
        expect(api.getColumn('b')!.isVisible()).toBe(false);
        expect(strategy.hasPendingChanges(true)).toBe(false);

        const seen: string[] = [];
        api.getColumn('c')!.addEventListener('visibleChanged', () => seen.push(ids(api.getAllDisplayedColumns())));
        api.applyColumnState({
            state: [
                { colId: 'c', hide: true },
                { colId: 'd', hide: true },
            ],
        });

        expect(seen).toEqual([ids(api.getAllDisplayedColumns())]);
        expect(api.getColumn('c')!.isVisible() || api.getColumn('d')!.isVisible()).toBe(false);
    });
});

describe('the column events of a tool panel drop on the body while pivoting', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a column given a role by the drop is told once every dropped column holds its role', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    headerName: 'Medals',
                    children: [
                        { field: 'country', enableRowGroup: true },
                        { field: 'gold', enableValue: true },
                    ],
                },
            ],
            rowData: [{ country: 'UK', gold: 1 }],
            pivotMode: true,
            allowDragFromColumnsToolPanel: true,
            suppressDragLeaveHidesColumns: true,
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
        });
        const gridElement = getGridElement(api)! as HTMLElement;
        const handle = await waitFor(() => {
            const found = gridElement.querySelector<HTMLElement>('.ag-column-select-column-group-drag-handle');
            expect(found).not.toBeNull();
            return found!;
        });
        const viewport = gridElement.querySelector<HTMLElement>('.ag-grid-viewport')!;
        const seen: string[] = [];
        api.getColumn('gold')!.addEventListener('columnValueChanged', () =>
            seen.push(
                api
                    .getRowGroupColumns()
                    .map((column) => column.getColId())
                    .join()
            )
        );
        const sources: string[] = [];
        api.addEventListener('columnRowGroupChanged', (event) => sources.push(event.source));

        const dispatcher = new DragEventDispatcher('mouse', null, false);
        try {
            await dispatcher.startDrag(handle, 10, 10);
            await dispatcher.movePointer(viewport, 50, 100);
            await dispatcher.movePointer(viewport, 60, 100);
            await dispatcher.finishDrag(viewport);
        } finally {
            dispatcher.reset();
        }

        expect(seen).toEqual(['country']);
        await waitFor(() => expect(sources).toEqual(['toolPanelDragAndDrop']));
    });
});

describe('the column group events of one call', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnApiModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    const createGrid = (openByDefault: boolean) =>
        gridsManager.createGrid('myGrid', {
            columnDefs: [
                { groupId: 'g1', openByDefault, children: [{ field: 'a' }, { field: 'b', columnGroupShow: 'open' }] },
                { groupId: 'g2', openByDefault, children: [{ field: 'c' }, { field: 'd', columnGroupShow: 'open' }] },
            ],
            rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
        });

    const ids = (api: GridApi) =>
        api
            .getAllDisplayedColumns()
            .map((column) => column.getColId())
            .join();

    test('a group opened with others is told once every group is opened and the columns laid out', () => {
        const api = createGrid(false);
        const seen: string[] = [];
        api.getProvidedColumnGroup('g1')!.addEventListener('expandedChanged', () =>
            seen.push(`${api.getProvidedColumnGroup('g2')!.isExpanded()}:${ids(api)}`)
        );

        api.setColumnGroupState([
            { groupId: 'g1', open: true },
            { groupId: 'g2', open: true },
        ]);

        expect(seen).toEqual(['true:a,b,c,d']);
    });

    test('a group closed and then removed inside one update, by a column listener, is told nothing', () => {
        const api = createGrid(false);
        const seen: string[] = [];
        api.getProvidedColumnGroup('g2')!.addEventListener('expandedChanged', () => seen.push('g2'));
        api.setColumnGroupOpened('g2', true);
        expect(seen).toEqual(['g2']);
        api.getColumn('a')!.addEventListener('visibleChanged', () => {
            api.setColumnGroupOpened('g2', false);
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        });

        api.setColumnsVisible(['a'], false);

        expect(seen).toEqual(['g2']);
        expect(ids(api)).toBe('b');
    });

    test('a group a hide makes unexpandable is told once every column is hidden and laid out', () => {
        const api = createGrid(true);
        const seen: string[] = [];
        api.getProvidedColumnGroup('g1')!.addEventListener('expandableChanged', () => seen.push(ids(api)));

        api.setColumnsVisible(['b', 'd'], false);

        expect(seen).toEqual(['a,c']);
    });
});

describe('the layout events of a resize', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, ColumnAutoSizeModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a column an autosize moves in two passes is told its left once', async () => {
        const api = gridsManager.createGrid('myGrid', {
            // happy-dom measures no content, so an autosize lands on `minWidth`; each wide column hides the next
            columnDefs: [
                { field: 'a', width: 3000, minWidth: 100 },
                { field: 'b', width: 3000, minWidth: 100 },
                { field: 'c' },
            ],
            defaultColDef: { width: 100 },
            rowData: [{ a: 1, b: 2, c: 3 }],
            suppressColumnVirtualisation: false,
            suppressAnimationFrame: true,
        });
        const lefts: (number | null)[] = [];
        const c = api.getColumn('c')!;
        c.addEventListener('leftChanged', () => lefts.push(c.getLeft()));

        api.autoSizeColumns(['a', 'b']);
        await asyncSetTimeout(0);

        expect(lefts).toEqual([200]);
    });
});

describe('the order of the grid events of one API call', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ColumnApiModule,
            ColumnAutoSizeModule,
            TextFilterModule,
            RowGroupingModule,
            PivotModule,
            RowNumbersModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    // the events the contract orders
    const ordered = [
        'columnRowGroupChanged',
        'columnPivotChanged',
        'columnValueChanged',
        'columnPivotModeChanged',
        'columnVisible',
        'columnMoved',
        'columnPinned',
        'columnResized',
        'gridColumnsChanged',
        'filterDestroyed',
        'filterChanged',
        'newColumnsLoaded',
        'rowDataUpdated',
        'modelUpdated',
        'virtualColumnsChanged',
        'displayedColumnsChanged',
        'columnEverythingChanged',
    ] as const;

    const rowData = [
        { a: 'x', b: 'b1', c: 'p', d: 1, e: 'e1', f: 'f1', g: 'k1' },
        { a: 'x', b: 'b2', c: 'q', d: 2, e: 'e2', f: 'f2', g: 'k2' },
        { a: 'y', b: 'b3', c: 'p', d: 3, e: 'e3', f: 'f3', g: 'k1' },
    ];

    // Each column is 100 wide, so the width of a section changes exactly when a visible column comes or goes.
    const cols = (...colIds: string[]): ColDef[] => colIds.map((colId) => ({ colId, field: colId }));
    const pivotAndValue: ColDef[] = [
        { colId: 'c', field: 'c', pivot: true },
        { colId: 'd', field: 'd', aggFunc: 'sum' },
    ];

    test('one API call raises its cause events, then the columns change, the new columns loaded, its filter effects, the layout events with columnEverythingChanged when the call raises it, then the rows', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', field: 'a', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                { colId: 'b', field: 'b' },
                ...pivotAndValue,
            ],
            defaultColDef: { width: 100 },
            rowData,
            suppressColumnVirtualisation: false,
        });
        await settle();
        api.setFilterModel({ a: { filterType: 'text', type: 'equals', filter: 'x' } });
        await settle();
        const filteredBefore = api.isColumnFilterPresent();
        const heard: string[] = [];
        const anyEvents: AnyEventApi = api;
        const warned = captureWarnings();
        for (const type of ordered) {
            anyEvents.addEventListener(type, () => heard.push(type));
        }
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);
        const centreIds = () => api.getAllDisplayedColumns().map((column) => column.getColId());
        const call = async (action: () => void) => {
            action();
            await settle();
            return heard.splice(0);
        };

        const replacedColumn = await call(() =>
            api.setGridOption('columnDefs', [...cols('b'), ...pivotAndValue, ...cols('e')])
        );
        const filteredAfter = api.isColumnFilterPresent();
        const addedColumn = await call(() =>
            api.setGridOption('columnDefs', [
                ...cols('b'),
                ...pivotAndValue,
                ...cols('e', 'f'),
                { colId: 'g', field: 'g', hide: true },
            ])
        );
        const grouped = await call(() => api.applyColumnState({ state: [{ colId: 'g', rowGroup: true }] }));
        const groupedBy = api.getRowGroupColumns().map((column) => column.getColId());
        const pivotOn = await call(() => api.setGridOption('pivotMode', true));
        const pivoting = { mode: api.isPivotMode(), resultColumns: (api.getPivotResultColumns() ?? []).length > 0 };
        const pivotOff = await call(() => api.setGridOption('pivotMode', false));
        const notPivoting = api.isPivotMode();
        const hidden = await call(() => api.setColumnsVisible(['b'], false));
        const bVisible = api.getColumn('b')!.isVisible();
        const fBeforeC = () => centreIds().indexOf('f') < centreIds().indexOf('c');
        const fBeforeCBefore = fBeforeC();
        const moved = await call(() => api.moveColumns(['f'], 0));

        expect({
            premises: {
                filteredBefore,
                filteredAfter,
                groupedBy,
                pivoting,
                notPivoting,
                bVisible,
                fBeforeCBefore,
                fBeforeCAfter: fBeforeC(),
            },
            replacedColumn,
            addedColumn,
            grouped,
            pivotOn,
            pivotOff,
            hidden,
            moved,
        }).toEqual({
            premises: {
                filteredBefore: true,
                filteredAfter: false,
                groupedBy: ['g'],
                pivoting: { mode: true, resultColumns: true },
                notPivoting: false,
                bVisible: false,
                fBeforeCBefore: false,
                fBeforeCAfter: true,
            },
            // a column with an active filter leaves and another of the same width arrives: no width event
            replacedColumn: [
                'gridColumnsChanged',
                'filterDestroyed',
                'newColumnsLoaded',
                'filterChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'modelUpdated',
            ],
            addedColumn: [
                'gridColumnsChanged',
                'newColumnsLoaded',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'modelUpdated',
            ],
            grouped: [
                'columnRowGroupChanged',
                'gridColumnsChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'modelUpdated',
            ],
            pivotOn: [
                'columnPivotModeChanged',
                'gridColumnsChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'modelUpdated',
            ],
            pivotOff: [
                'columnPivotModeChanged',
                'gridColumnsChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'modelUpdated',
            ],
            hidden: ['columnVisible', 'virtualColumnsChanged', 'displayedColumnsChanged', 'columnEverythingChanged'],
            moved: ['columnMoved', 'virtualColumnsChanged', 'displayedColumnsChanged'],
        });
    });

    test('a column listener grouping by another column raises the events of its change after the events of the call that hid its column, columnEverythingChanged closing each', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: cols('a', 'b', 'c'),
            defaultColDef: { width: 100 },
            rowData,
            suppressColumnVirtualisation: false,
        });
        await settle();
        const heard: string[] = [];
        const anyEvents: AnyEventApi = api;
        const warned = captureWarnings();
        for (const type of ordered) {
            anyEvents.addEventListener(type, () => heard.push(type));
        }
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);
        let listenerCalls = 0;
        api.getColumn('a')!.addEventListener('visibleChanged', () => {
            ++listenerCalls;
            api.applyColumnState({ state: [{ colId: 'b', rowGroup: true }] });
        });

        api.setColumnsVisible(['a'], false);
        await settle();

        expect({
            premises: {
                listenerCalls,
                aVisible: api.getColumn('a')!.isVisible(),
                groupedBy: api.getRowGroupColumns().map((column) => column.getColId()),
            },
            heard,
        }).toEqual({
            premises: { listenerCalls: 1, aVisible: false, groupedBy: ['b'] },
            heard: [
                // the call's own events
                'columnVisible',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                // the events of the listener's change
                'columnRowGroupChanged',
                'gridColumnsChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                'modelUpdated',
            ],
        });
    });

    test('a column listener turning on rowNumbers raises the events of its change after the events of the call that hid its column, and the next call raises only its own', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: cols('a', 'b', 'c'),
            defaultColDef: { width: 100 },
            rowData,
            suppressColumnVirtualisation: false,
        });
        await settle();
        const heard: string[] = [];
        const anyEvents: AnyEventApi = api;
        const warned = captureWarnings();
        for (const type of ordered) {
            anyEvents.addEventListener(type, () => heard.push(type));
        }
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);
        let listenerCalls = 0;
        api.getColumn('a')!.addEventListener('visibleChanged', () => {
            ++listenerCalls;
            api.setGridOption('rowNumbers', true);
        });
        const call = async (action: () => void) => {
            action();
            await settle();
            return heard.splice(0);
        };

        const first = await call(() => api.setColumnsVisible(['a'], false));
        const premises = {
            listenerCalls,
            rowNumbersColumn: api.getColumn('ag-Grid-RowNumbersColumn') != null,
            aVisible: api.getColumn('a')!.isVisible(),
        };
        const second = await call(() => api.setColumnsVisible(['c'], false));

        expect({ premises, first, second, listenerCallsAfter: listenerCalls }).toEqual({
            premises: { listenerCalls: 1, rowNumbersColumn: true, aVisible: false },
            first: [
                // the call's own events
                'columnVisible',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
                'columnEverythingChanged',
                // the events of the listener's change; turning on row numbers raises no columnEverythingChanged
                'gridColumnsChanged',
                'virtualColumnsChanged',
                'displayedColumnsChanged',
            ],
            second: ['columnVisible', 'virtualColumnsChanged', 'displayedColumnsChanged', 'columnEverythingChanged'],
            listenerCallsAfter: 1,
        });
    });

    test('one update giving columnDefs with pivot mode on raises gridColumnsChanged at the build, then with the pivot result columns its rows build, whatever the key order', async () => {
        const columnDefs: ColDef[] = [
            { colId: 'a', field: 'a', rowGroup: true },
            { colId: 'b', field: 'b' },
            { colId: 'c', field: 'c', pivot: true },
            { colId: 'd', field: 'd', aggFunc: 'sum' },
        ];
        const newColumnDefs = [...columnDefs, ...cols('e')];
        const run = async (initial: GridOptions, change: GridOptions) => {
            const api = gridsManager.createGrid('myGrid', { rowData, ...initial });
            await settle();
            const heard: string[] = [];
            for (const type of ['gridColumnsChanged', 'newColumnsLoaded', 'modelUpdated'] as const) {
                api.addEventListener(type, () => heard.push(type));
            }
            api.updateGridOptions(change);
            await settle();
            const premises = {
                pivotMode: api.isPivotMode(),
                pivotResultColumns: (api.getPivotResultColumns() ?? []).length > 0,
                eExists: api.getColumn('e') != null,
            };
            gridsManager.reset();
            return { premises, heard };
        };

        const pivotModeFirst = await run({ columnDefs }, { pivotMode: true, columnDefs: newColumnDefs });
        const columnDefsFirst = await run({ columnDefs }, { columnDefs: newColumnDefs, pivotMode: true });
        const noColumnsPivotModeFirst = await run({}, { pivotMode: true, columnDefs: newColumnDefs });
        const noColumnsColumnDefsFirst = await run({}, { columnDefs: newColumnDefs, pivotMode: true });

        const expected = {
            premises: { pivotMode: true, pivotResultColumns: true, eExists: true },
            heard: ['gridColumnsChanged', 'newColumnsLoaded', 'gridColumnsChanged', 'modelUpdated'],
        };
        expect({ pivotModeFirst, columnDefsFirst, noColumnsPivotModeFirst, noColumnsColumnDefsFirst }).toEqual({
            pivotModeFirst: expected,
            columnDefsFirst: expected,
            noColumnsPivotModeFirst: expected,
            noColumnsColumnDefsFirst: expected,
        });
    });

    describe('a client-side pivot grid', () => {
        const pivotGrids = new TestGridsManager({
            modules: [
                ClientSideRowModelModule,
                ColumnApiModule,
                RowGroupingModule,
                PivotModule,
                RowNumbersModule,
                SetFilterModule,
                TextFilterModule,
            ],
        });

        afterEach(() => {
            pivotGrids.reset();
        });

        const pivotColumnDefs: ColDef[] = [
            { colId: 'a', field: 'a', rowGroup: true },
            { colId: 'b', field: 'b', filter: 'agSetColumnFilter' },
            { colId: 'c', field: 'c', pivot: true },
            { colId: 'd', field: 'd', aggFunc: 'sum' },
        ];
        const pivotRows = [
            { id: '1', a: 'x', b: 'b1', c: 'p', d: 1 },
            { id: '2', a: 'x', b: 'b2', c: 'q', d: 2 },
            { id: '3', a: 'y', b: 'b3', c: 'p', d: 3 },
        ];
        // b1 leaves, so the set filter refreshes after the data; a new pivot key arrives under b2
        const moreRows = [...pivotRows.slice(1), { id: '4', a: 'y', b: 'b2', c: 'r', d: 4 }];
        const pivotKeys = (api: GridApi) => api.getPivotResultColumns()!.map((column) => column.getColDef().pivotKeys!);

        test.each<[string, GridOptions, boolean, boolean]>([
            ['defaultColDef', { rowData: moreRows, defaultColDef: { width: 123 } }, false, true],
            ['rowNumbers', { rowData: moreRows, rowNumbers: true }, false, false],
            ['keyed rowNumbers', { rowData: moreRows, rowNumbers: true }, true, false],
        ])(
            'a client-side pivot grid with an active set filter given rowData and a column option in one call raises gridColumnsChanged once, before modelUpdated (%s)',
            async (_name, options, keyed, raisesNewColumnsLoaded) => {
                const api = pivotGrids.createGrid('myGrid', {
                    columnDefs: pivotColumnDefs,
                    rowData: pivotRows,
                    pivotMode: true,
                    ...(keyed ? { getRowId: (params: GetRowIdParams) => params.data.id } : {}),
                });
                await settle();
                api.setFilterModel({ b: { filterType: 'set', values: ['b1', 'b2'] } });
                await settle();
                expect(pivotKeys(api)).toEqual([['p'], ['q']]);

                const types = [
                    'newColumnsLoaded',
                    'rowDataUpdated',
                    'filterChanged',
                    'gridColumnsChanged',
                    'modelUpdated',
                ] as const;
                const heard: string[] = [];
                for (const type of types) {
                    api.addEventListener(type, () => heard.push(type));
                }
                api.updateGridOptions(options);
                await waitFor(() => expect(heard).toContain('modelUpdated'), { timeout: 1000 });
                await settle();

                expect(heard).toEqual([
                    ...(raisesNewColumnsLoaded ? ['newColumnsLoaded'] : []),
                    'rowDataUpdated',
                    'filterChanged',
                    'gridColumnsChanged',
                    'modelUpdated',
                ]);
                expect(pivotKeys(api)).toEqual([['q'], ['r']]);
            }
        );

        test.each<[string, ColDef[], object[] | undefined, string[]]>([
            [
                'rowData',
                pivotColumnDefs,
                pivotRows,
                ['gridColumnsChanged', 'newColumnsLoaded', 'rowDataUpdated', 'gridColumnsChanged', 'modelUpdated'],
            ],
            ['no rowData', pivotColumnDefs, undefined, ['gridColumnsChanged', 'newColumnsLoaded']],
            [
                'no pivot columns',
                pivotColumnDefs.map((colDef) => ({ ...colDef, pivot: false })),
                pivotRows,
                ['gridColumnsChanged', 'newColumnsLoaded', 'rowDataUpdated', 'modelUpdated'],
            ],
        ])(
            "a client-side pivot grid's creation raises gridColumnsChanged before newColumnsLoaded, and again only when its rows build pivot result columns (%s)",
            async (_name, columnDefs, rowData, expected) => {
                const heard: string[] = [];
                pivotGrids.createGrid('myGrid', {
                    columnDefs,
                    ...(rowData ? { rowData } : {}),
                    pivotMode: true,
                    onGridColumnsChanged: () => heard.push('gridColumnsChanged'),
                    onNewColumnsLoaded: () => heard.push('newColumnsLoaded'),
                    onRowDataUpdated: () => heard.push('rowDataUpdated'),
                    onModelUpdated: () => heard.push('modelUpdated'),
                });
                const last = expected[expected.length - 1];
                await waitFor(() => expect(heard).toContain(last), { timeout: 1000 });
                await settle();

                expect(heard).toEqual(expected);
            }
        );

        test('a grid created in pivot mode without columns, then given columnDefs and no rowData, raises gridColumnsChanged once, before newColumnsLoaded', async () => {
            const heard: string[] = [];
            const api = pivotGrids.createGrid('myGrid', {
                pivotMode: true,
                onGridColumnsChanged: () => heard.push('gridColumnsChanged'),
                onNewColumnsLoaded: () => heard.push('newColumnsLoaded'),
            });
            await settle();
            heard.length = 0;

            api.setGridOption('columnDefs', pivotColumnDefs);
            await waitFor(() => expect(heard).toContain('newColumnsLoaded'), { timeout: 1000 });
            await settle();

            expect(heard).toEqual(['gridColumnsChanged', 'newColumnsLoaded']);
        });

        test.each<{ name: string; ungroup: (api: GridApi) => void }>([
            {
                name: 'applyColumnState',
                ungroup: (api) => api.applyColumnState({ state: [{ colId: 'a', rowGroup: false }] }),
            },
            { name: 'removeRowGroupColumns', ungroup: (api) => api.removeRowGroupColumns(['a']) },
        ])(
            'a client-side pivot grid ungrouped while its auto group column is filtered drops that filter before its one rows refresh ($name)',
            async (row) => {
                const api = pivotGrids.createGrid('myGrid', {
                    columnDefs: [
                        { colId: 'a', field: 'a', rowGroup: true },
                        { colId: 'b', field: 'b' },
                        { colId: 'c', field: 'c', pivot: true },
                        { colId: 'd', field: 'd', aggFunc: 'sum' },
                    ],
                    rowData: pivotRows,
                    pivotMode: true,
                    autoGroupColumnDef: {
                        filter: 'agTextColumnFilter',
                        filterValueGetter: (params) => params.data?.a,
                    },
                });
                await settle();
                api.setFilterModel({ 'ag-Grid-AutoColumn': { filterType: 'text', type: 'equals', filter: 'x' } });
                await settle();
                const leavesPassingFilter = () => {
                    let count = 0;
                    api.forEachNodeAfterFilter((node) => {
                        if (!node.group) {
                            ++count;
                        }
                    });
                    return count;
                };
                expect(leavesPassingFilter()).toBe(2);

                const heard: string[] = [];
                for (const type of [
                    'columnRowGroupChanged',
                    'filterChanged',
                    'gridColumnsChanged',
                    'modelUpdated',
                ] as const) {
                    api.addEventListener(type, () => heard.push(type));
                }
                row.ungroup(api);
                await waitFor(() => expect(heard).toContain('modelUpdated'), { timeout: 1000 });
                await settle();

                expect(heard).toEqual(['columnRowGroupChanged', 'filterChanged', 'gridColumnsChanged', 'modelUpdated']);
                expect(api.getFilterModel()).toEqual({});
                expect(leavesPassingFilter()).toBe(3);
            }
        );
    });

    describe('a settle pass', () => {
        const settleGrids = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnApiModule, RowNumbersModule, SetFilterModule],
        });

        afterEach(() => {
            settleGrids.reset();
        });

        test('a grid outside pivot mode with an active set filter given rowData and rowNumbers in one call raises gridColumnsChanged before the filterChanged of its rows', async () => {
            const rows = [
                { id: '1', a: 'x', b: 'b1', c: 'p', d: 1 },
                { id: '2', a: 'x', b: 'b2', c: 'q', d: 2 },
                { id: '3', a: 'y', b: 'b3', c: 'p', d: 3 },
            ];
            const api = settleGrids.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b', filter: 'agSetColumnFilter' },
                    { colId: 'c', field: 'c' },
                    { colId: 'd', field: 'd' },
                ],
                rowData: rows,
            });
            await settle();
            api.setFilterModel({ b: { filterType: 'set', values: ['b1', 'b2'] } });
            await settle();
            expect(api.getDisplayedRowCount()).toBe(2);

            const heard: string[] = [];
            for (const type of ['rowDataUpdated', 'gridColumnsChanged', 'filterChanged', 'modelUpdated'] as const) {
                api.addEventListener(type, () => heard.push(type));
            }
            api.updateGridOptions({
                rowData: [...rows.slice(1), { id: '4', a: 'y', b: 'b2', c: 'r', d: 4 }],
                rowNumbers: true,
            });
            await waitFor(() => expect(heard).toContain('modelUpdated'), { timeout: 1000 });
            await settle();

            expect(heard).toEqual(['rowDataUpdated', 'gridColumnsChanged', 'filterChanged', 'modelUpdated']);
        });

        test('rowData dropping a value a set filter keeps and columnDefs adding a sort, in one call, raise filterChanged before sortChanged', async () => {
            const columnDefs: ColDef[] = [
                { colId: 'a', field: 'a' },
                { colId: 'b', field: 'b', filter: 'agSetColumnFilter' },
            ];
            const api = settleGrids.createGrid('myGrid', {
                columnDefs,
                rowData: [
                    { id: '1', a: 2, b: 'x' },
                    { id: '2', a: 1, b: 'y' },
                    { id: '3', a: 3, b: 'z' },
                ],
                getRowId: (params) => params.data.id,
            });
            await settle();
            api.setFilterModel({ b: { filterType: 'set', values: ['x', 'y'] } });
            await settle();

            const heard: string[] = [];
            for (const type of ['filterChanged', 'sortChanged'] as const) {
                api.addEventListener(type, () => heard.push(type));
            }
            api.updateGridOptions({
                rowData: [
                    { id: '1', a: 1, b: 'x' },
                    { id: '4', a: 2, b: 'z' },
                    { id: '5', a: 3, b: 'x' },
                ],
                columnDefs: [{ ...columnDefs[0], sort: 'desc' }, columnDefs[1]],
            });
            await waitFor(() => expect(heard).toContain('sortChanged'), { timeout: 1000 });
            await settle();

            expect(heard).toEqual(['filterChanged', 'sortChanged']);
            expect(api.getFilterModel()).toEqual({ b: { filterType: 'set', values: ['x'] } });
            const shown: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => shown.push(node.id!));
            expect(shown).toEqual(['5', '1']);
        });
    });

    describe('a server-side pivot grid', () => {
        const serverGrids = new TestGridsManager({
            modules: [ServerSideRowModelModule, ColumnApiModule, RowGroupingModule, PivotModule],
        });

        afterEach(() => {
            serverGrids.reset();
        });

        test.each<[string, ColumnState, string[]]>([
            [
                'group b',
                { colId: 'b', rowGroup: true },
                [
                    'columnRowGroupChanged',
                    'gridColumnsChanged',
                    'columnMoved',
                    'modelUpdated',
                    'gridColumnsChanged',
                    'modelUpdated',
                ],
            ],
            [
                'ungroup a',
                { colId: 'a', rowGroup: false },
                [
                    'columnRowGroupChanged',
                    'gridColumnsChanged',
                    'gridColumnsChanged',
                    'modelUpdated',
                    'gridColumnsChanged',
                    'modelUpdated',
                ],
            ],
        ])(
            'a server-side pivot grid regrouped by applyColumnState raises gridColumnsChanged before the modelUpdated of its reset (%s)',
            async (_name, state, expected) => {
                const api = serverGrids.createGrid('myGrid', {
                    columnDefs: [
                        { colId: 'a', field: 'a', rowGroup: true },
                        { colId: 'b', field: 'b' },
                        { colId: 'c', field: 'c', pivot: true },
                        { colId: 'd', field: 'd', aggFunc: 'sum' },
                    ],
                    pivotMode: true,
                    rowModelType: 'serverSide',
                    serverSideDatasource: {
                        getRows: (params) =>
                            setTimeout(
                                () =>
                                    params.success({
                                        rowData: [{ a: 'x' }, { a: 'y' }],
                                        pivotResultFields: ['p_d', 'q_d'],
                                    }),
                                0
                            ),
                    },
                });
                await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(2), { timeout: 1000 });
                await settle();

                const heard: string[] = [];
                for (const type of [
                    'columnRowGroupChanged',
                    'gridColumnsChanged',
                    'modelUpdated',
                    'columnMoved',
                ] as const) {
                    api.addEventListener(type, () => heard.push(type));
                }
                api.applyColumnState({ state: [state] });
                await waitFor(
                    () => expect(heard.lastIndexOf('modelUpdated')).toBeGreaterThan(heard.indexOf('modelUpdated')),
                    {
                        timeout: 1000,
                    }
                );
                await settle();

                expect(heard).toEqual(expected);
            }
        );
    });

    test('one update dropping a filtered column refreshes the rows once, unfiltered, whatever pivot mode does: the filter leaving is told after the columns load, right before the rows refresh', async () => {
        const columnDefs: ColDef[] = [
            { colId: 'a', field: 'a', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
            { colId: 'b', field: 'b', rowGroup: true },
            { colId: 'c', field: 'c', pivot: true },
            { colId: 'd', field: 'd', aggFunc: 'sum' },
        ];
        const run = async (pivotModeBefore: boolean, pivotModeAfter: boolean) => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, rowData, pivotMode: pivotModeBefore });
            await settle();
            api.setFilterModel({ a: { filterType: 'text', type: 'equals', filter: 'y' } });
            await settle();
            const filteredBefore = api.isColumnFilterPresent();
            const heard: string[] = [];
            for (const type of ['gridColumnsChanged', 'filterChanged', 'newColumnsLoaded', 'modelUpdated'] as const) {
                api.addEventListener(type, () => heard.push(type));
            }
            api.updateGridOptions(
                pivotModeAfter === pivotModeBefore
                    ? { columnDefs: columnDefs.slice(1) }
                    : { pivotMode: pivotModeAfter, columnDefs: columnDefs.slice(1) }
            );
            await settle();
            let leavesPassingFilter = 0;
            api.forEachNodeAfterFilter((node) => {
                if (!node.group) {
                    ++leavesPassingFilter;
                }
            });
            const premises = {
                filteredBefore,
                filterModel: api.getFilterModel(),
                pivotMode: api.isPivotMode(),
                leavesPassingFilter,
            };
            gridsManager.reset();
            return { premises, heard };
        };

        const turnedOn = await run(false, true);
        const turnedOff = await run(true, false);
        const keptOn = await run(true, true);

        expect({ turnedOn, turnedOff, keptOn }).toEqual({
            turnedOn: {
                premises: { filteredBefore: true, filterModel: {}, pivotMode: true, leavesPassingFilter: 3 },
                heard: [
                    'gridColumnsChanged',
                    'newColumnsLoaded',
                    'filterChanged',
                    'gridColumnsChanged',
                    'modelUpdated',
                ],
            },
            turnedOff: {
                premises: { filteredBefore: true, filterModel: {}, pivotMode: false, leavesPassingFilter: 3 },
                heard: ['gridColumnsChanged', 'newColumnsLoaded', 'filterChanged', 'modelUpdated'],
            },
            // the pivot result columns follow every row once the filter is destroyed
            keptOn: {
                premises: { filteredBefore: true, filterModel: {}, pivotMode: true, leavesPassingFilter: 3 },
                heard: ['newColumnsLoaded', 'filterChanged', 'gridColumnsChanged', 'modelUpdated'],
            },
        });
    });

    describe('with a horizontal scrollbar that comes and goes', () => {
        const scrollbarWidth = 15;
        const layoutEvents = ['virtualColumnsChanged', 'scrollVisibilityChanged', 'columnResized'];
        let originalGridWidth: number;
        let originalNativeScrollbarWidth: number;

        beforeAll(() => {
            originalGridWidth = mockGridLayout.gridWidth;
            originalNativeScrollbarWidth = mockGridLayout.nativeScrollbarWidth;
            mockGridLayout.gridWidth = 600;
            mockGridLayout.useRealOffsetDimensions = true;
            mockGridLayout.nativeScrollbarWidth = scrollbarWidth;
        });

        afterAll(() => {
            mockGridLayout.gridWidth = originalGridWidth;
            mockGridLayout.useRealOffsetDimensions = false;
            mockGridLayout.nativeScrollbarWidth = originalNativeScrollbarWidth;
        });

        test('a width change outside any other column change raises the rendered columns and scrollbar events, then columnResized, once each', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: cols('a', 'b', 'c', 'd', 'e', 'f'),
                defaultColDef: { width: 90 },
                rowData,
                scrollbarWidth,
                suppressColumnVirtualisation: false,
            });
            await settle();
            const heard: string[] = [];
            api.addGlobalListener((type) => {
                if (layoutEvents.includes(type)) {
                    heard.push(type);
                }
            });
            const gridElement = getGridElement(api)!;
            const horizontalScrollbar = () =>
                gridElement.querySelector<HTMLElement>('.ag-body-horizontal-scroll')!.style.height;
            const renderedColumns = () =>
                Array.from(gridElement.querySelectorAll('.ag-header-cell'), (cell) => cell.getAttribute('col-id'));
            const call = async (action: () => void) => {
                const before = { horizontalScrollbar: horizontalScrollbar(), renderedColumns: renderedColumns() };
                action();
                await settle();
                // a scrollbar shows 100 ms after the call
                await vi.advanceTimersByTimeAsync(100);
                return {
                    before,
                    after: { horizontalScrollbar: horizontalScrollbar(), renderedColumns: renderedColumns() },
                    events: heard.splice(0),
                };
            };
            await waitFor(() => expect(horizontalScrollbar()).toBe('0px'));
            const initial = { horizontalScrollbar: horizontalScrollbar(), renderedColumns: renderedColumns() };
            const shown = `${scrollbarWidth}px`;

            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
            onTestFinished(() => {
                vi.useRealTimers();
            });
            // 6 x 90 = 540px fits the 600px viewport; a first column of 2000px overflows it, the rest far out of view
            const widened = await call(() => api.setColumnWidths([{ key: 'a', newWidth: 2000 }]));
            const fitted = await call(() => api.sizeColumnsToFit({ defaultMinWidth: 20 }));
            const widenedAgain = await call(() => api.setColumnWidths([{ key: 'a', newWidth: 2000 }]));
            const narrowed = await call(() => api.setColumnWidths([{ key: 'a', newWidth: 90 }]));

            const events = ['virtualColumnsChanged', 'scrollVisibilityChanged', 'columnResized'];
            const all = ['a', 'b', 'c', 'd', 'e', 'f'];
            const out = { horizontalScrollbar: '0px', renderedColumns: all };
            const overflowing = { horizontalScrollbar: shown, renderedColumns: ['a'] };
            expect({ initial, widened, fitted, widenedAgain, narrowed }).toEqual({
                initial: out,
                widened: { before: out, after: overflowing, events },
                fitted: { before: overflowing, after: out, events },
                widenedAgain: { before: out, after: overflowing, events },
                narrowed: { before: overflowing, after: out, events },
            });
        });
    });
});

describe('one call raises the events naming its changes, then its layout events, then modelUpdated', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });
    afterEach(() => gridMgr.reset());

    const LAYOUT_EVENTS = new Set(['virtualColumnsChanged', 'displayedColumnsChanged']);
    const WATCHED: AgEventType[] = [
        'columnVisible',
        'columnPinned',
        'columnResized',
        'columnMoved',
        'columnRowGroupChanged',
        'columnPivotModeChanged',
        'gridColumnsChanged',
        'newColumnsLoaded',
        'virtualColumnsChanged',
        'displayedColumnsChanged',
        'modelUpdated',
    ];
    const CALLS: { name: string; call: (api: GridApi) => void; changes: string[] }[] = [
        { name: 'setColumnsVisible', call: (api) => api.setColumnsVisible(['b'], false), changes: ['columnVisible'] },
        { name: 'setColumnsPinned', call: (api) => api.setColumnsPinned(['b'], 'left'), changes: ['columnPinned'] },
        { name: 'moveColumns', call: (api) => api.moveColumns(['b'], 0), changes: ['columnMoved'] },
        {
            name: 'setRowGroupColumns',
            call: (api) => api.setRowGroupColumns(['a']),
            changes: ['columnVisible', 'columnRowGroupChanged', 'gridColumnsChanged'],
        },
        {
            name: 'applyColumnState',
            call: (api) =>
                api.applyColumnState({
                    state: [
                        { colId: 'a', hide: true },
                        { colId: 'b', pinned: 'left', width: 250 },
                    ],
                }),
            changes: ['columnResized', 'columnPinned', 'columnVisible'],
        },
        {
            name: 'columnDefs',
            call: (api) =>
                api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b', hide: true }, { field: 'c' }]),
            changes: ['columnVisible', 'newColumnsLoaded'],
        },
        { name: 'pivotMode', call: (api) => api.setGridOption('pivotMode', true), changes: ['columnPivotModeChanged'] },
    ];

    test.each(CALLS)('$name', async ({ call, changes }) => {
        const api = gridMgr.createGrid('order', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
            rowData: [
                { a: 'A1', b: 'B1', c: 1 },
                { a: 'A2', b: 'B2', c: 2 },
            ],
        });
        await asyncSetTimeout(0);
        const heard: string[] = [];
        const anyEvents: AnyEventApi = api;
        for (const type of WATCHED) {
            anyEvents.addEventListener(type, () => heard.push(type));
        }
        call(api);
        await asyncSetTimeout(0);
        const changeEvents = heard.filter((type) => !LAYOUT_EVENTS.has(type) && type !== 'modelUpdated');
        const layoutEvents = heard.filter((type) => LAYOUT_EVENTS.has(type));
        const modelUpdated = heard.filter((type) => type === 'modelUpdated');
        expect({ changeEvents, layout: layoutEvents.includes('displayedColumnsChanged'), heard }).toEqual({
            changeEvents: changes,
            layout: true,
            heard: [...changeEvents, ...layoutEvents, ...modelUpdated],
        });
    });
});
