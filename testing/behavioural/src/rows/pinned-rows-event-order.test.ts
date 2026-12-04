import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import {
    ClientSideRowModelModule,
    EventApiModule,
    GRAND_TOTAL_ROW_ID,
    GridStateModule,
    PinnedRowModule,
} from 'ag-grid-community';
import type { GridApi, GridOptions, IRowNode } from 'ag-grid-community';
import { AggregationModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

// Grid events reach API listeners after the call; the synchronous `rowPinned` records what its listener reads.
const GRID_EVENTS = [
    'rowDataUpdated',
    'columnRowGroupChanged',
    'columnValueChanged',
    'modelUpdated',
    'paginationChanged',
    'pinnedRowsChanged',
    'pinnedRowDataChanged',
] as const;

// pins made before the refresh are told before it, pins it makes after modelUpdated, a call's isRowPinned last
const BEFORE_ROWS = ['pinnedRowsChanged', 'modelUpdated', 'paginationChanged'];
const WITH_ROWS = ['modelUpdated', 'pinnedRowsChanged', 'paginationChanged'];
const AFTER_ROWS = ['modelUpdated', 'paginationChanged', 'pinnedRowsChanged'];
const ROWS_CALL = ['pinnedRowsChanged', 'rowDataUpdated', 'modelUpdated', 'paginationChanged'];

describe('Pinned rows event order', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            PinnedRowModule,
            EventApiModule,
            GridStateModule,
            RowGroupingModule,
            AggregationModule,
            PivotModule,
        ],
    });

    afterEach(() => gridsManager.reset());

    const rowData = [
        { id: 'a', sport: 'football', country: 'X', gold: 1 },
        { id: 'b', sport: 'rugby', country: 'X', gold: 2 },
        { id: 'c', sport: 'tennis', country: 'Y', gold: 3 },
    ];
    const flat: GridOptions = {
        columnDefs: [{ field: 'sport' }, { field: 'country' }, { field: 'gold' }],
        rowData,
        getRowId: (p) => p.data.id,
    };
    const grouped: GridOptions = {
        columnDefs: [
            { field: 'sport' },
            { field: 'country', rowGroup: true, hide: true },
            { field: 'gold', aggFunc: 'sum' },
        ],
        rowData,
        getRowId: (p) => p.data.id,
        groupDefaultExpanded: -1,
    };
    const userPinsGrandTotal: GridOptions = { initialState: { rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } } };
    const pinB: GridOptions = { initialState: { rowPinning: { top: ['b'], bottom: [] } } };

    const label = (node: IRowNode) =>
        String(node.id)
            .replace(/^[tb]-(top|bottom)-/, '')
            .replace('rowGroupFooter_ROOT_NODE_ID', 'total')
            .replace(/^row-group-country-/, 'group ');
    const ids = (api: GridApi, floating: 'top' | 'bottom') => {
        const out: string[] = [];
        api.forEachPinnedRow(floating, (node) => out.push(label(node)));
        return out.join(',');
    };
    const body = (api: GridApi) => {
        const out: string[] = [];
        for (let i = 0, count = api.getDisplayedRowCount(); i < count; ++i) {
            out.push(label(api.getDisplayedRowAtIndex(i)!));
        }
        return out.join(',');
    };
    const view = (api: GridApi) => `top [${ids(api, 'top')}] bottom [${ids(api, 'bottom')}] body [${body(api)}]`;

    interface Row {
        name: string;
        options: GridOptions;
        setup?: (api: GridApi) => void;
        act: (api: GridApi) => void;
        events: string[];
        /** What a `rowPinned` listener reads as it runs, per row reported. */
        rowPinned: string[];
    }

    test.each<Row>([
        {
            name: 'grandTotalRow pinnedTop to pinnedBottom',
            options: { ...grouped, grandTotalRow: 'pinnedTop' },
            act: (api) => api.setGridOption('grandTotalRow', 'pinnedBottom'),
            events: BEFORE_ROWS,
            rowPinned: ['total: top [] bottom [total] body [group X,a,b,group Y,c]'],
        },
        {
            name: 'grandTotalRow pinnedBottom to bottom',
            options: { ...grouped, grandTotalRow: 'pinnedBottom' },
            act: (api) => api.setGridOption('grandTotalRow', 'bottom'),
            events: BEFORE_ROWS,
            rowPinned: ['total: top [] bottom [] body [group X,a,b,group Y,c,total]'],
        },
        {
            name: 'grandTotalRow bottom to pinnedTop',
            options: { ...grouped, grandTotalRow: 'bottom' },
            act: (api) => api.setGridOption('grandTotalRow', 'pinnedTop'),
            events: BEFORE_ROWS,
            rowPinned: ['total: top [total] bottom [] body [group X,a,b,group Y,c]'],
        },
        {
            name: 'grandTotalRow pinnedTop to none',
            options: { ...grouped, grandTotalRow: 'pinnedTop' },
            act: (api) => api.setGridOption('grandTotalRow', undefined),
            events: BEFORE_ROWS,
            rowPinned: ['total: top [] bottom [] body [group X,a,b,group Y,c]'],
        },
        {
            name: 'grandTotalRow bottom to pinnedBottom, row pinning on',
            options: { ...grouped, grandTotalRow: 'bottom', enableRowPinning: true },
            act: (api) => api.setGridOption('grandTotalRow', 'pinnedBottom'),
            events: BEFORE_ROWS,
            rowPinned: ['total: top [] bottom [total] body [group X,a,b,group Y,c]'],
        },
        {
            name: 'grandTotalRow bottom to top with the grand total pinned by the user',
            options: { ...grouped, ...userPinsGrandTotal, grandTotalRow: 'bottom', enableRowPinning: true },
            act: (api) => api.setGridOption('grandTotalRow', 'top'),
            events: BEFORE_ROWS,
            rowPinned: ['total: top [] bottom [] body [total,group X,a,b,group Y,c]'],
        },
        {
            name: 'rowData and grandTotalRow in one call, the grand total pinned by the user',
            options: { ...grouped, ...userPinsGrandTotal, grandTotalRow: 'bottom', enableRowPinning: true },
            act: (api) =>
                api.updateGridOptions({
                    rowData: rowData.map((r) => ({ ...r, gold: r.gold + 1 })),
                    grandTotalRow: 'top',
                }),
            events: ROWS_CALL,
            rowPinned: ['total: top [] bottom [] body [total,group X,a,b,group Y,c]'],
        },
        {
            name: 'rowData and grandTotalRow pinnedTop to pinnedBottom in one call',
            options: { ...grouped, grandTotalRow: 'pinnedTop' },
            act: (api) =>
                api.updateGridOptions({
                    rowData: rowData.map((r) => ({ ...r, gold: r.gold + 1 })),
                    grandTotalRow: 'pinnedBottom',
                }),
            events: ROWS_CALL,
            rowPinned: ['total: top [] bottom [total] body [group X,a,b,group Y,c]'],
        },
        {
            name: 'rowData dropping a pinned row',
            options: { ...flat, ...pinB, enableRowPinning: true },
            act: (api) => api.setGridOption('rowData', [rowData[0], rowData[2]]),
            events: ROWS_CALL,
            rowPinned: ['b: top [] bottom [] body [a,c]'],
        },
        {
            name: 'rowData without row ids keeping the pinned grand total',
            options: { ...grouped, getRowId: undefined, grandTotalRow: 'pinnedBottom' },
            act: (api) =>
                api.setGridOption(
                    'rowData',
                    rowData.map((r) => ({ ...r }))
                ),
            events: ['rowDataUpdated', 'modelUpdated', 'paginationChanged'],
            rowPinned: [],
        },
        {
            name: 'row pinning off with a pinned row',
            options: { ...flat, ...pinB, enableRowPinning: true },
            act: (api) => api.setGridOption('enableRowPinning', false),
            events: ['pinnedRowsChanged'],
            rowPinned: ['b: top [] bottom [] body [a,b,c]'],
        },
        {
            name: 'row pinning off with the grand total pinned by the user',
            options: { ...grouped, ...userPinsGrandTotal, grandTotalRow: 'bottom', enableRowPinning: true },
            act: (api) => api.setGridOption('enableRowPinning', false),
            events: ['pinnedRowsChanged'],
            rowPinned: ['total: top [] bottom [] body [group X,a,b,group Y,c,total]'],
        },
        {
            name: 'row grouping removing a pinned group row',
            options: {
                ...grouped,
                enableRowPinning: true,
                initialState: { rowPinning: { top: ['row-group-country-X'], bottom: [] } },
            },
            act: (api) => api.setRowGroupColumns([]),
            events: ['columnRowGroupChanged', ...BEFORE_ROWS],
            rowPinned: ['group X: top [] bottom [] body [a,b,c]'],
        },
        {
            name: 'isRowPinned set',
            options: { ...flat, enableRowPinning: true },
            act: (api) => api.setGridOption('isRowPinned', (node) => (node.id === 'c' ? 'bottom' : null)),
            events: ['pinnedRowsChanged'],
            rowPinned: ['c: top [] bottom [c] body [a,b,c]'],
        },
        {
            name: 'isRowPinned and rowData in one call',
            options: { ...flat, enableRowPinning: true },
            act: (api) =>
                api.updateGridOptions({
                    rowData: [rowData[0], rowData[1]],
                    isRowPinned: (node) => (node.id === 'b' ? 'top' : null),
                }),
            events: ['rowDataUpdated', ...AFTER_ROWS],
            rowPinned: ['b: top [b] bottom [] body [a,b]'],
        },
        {
            name: 'row pinning state set',
            options: { ...flat, enableRowPinning: true },
            setup: (api) => api.setState({ rowPinning: { top: ['a'], bottom: [] } }),
            act: (api) => api.setState({ rowPinning: { top: ['b'], bottom: ['c'] } }),
            events: AFTER_ROWS,
            rowPinned: [
                'a: top [b] bottom [c] body [a,b,c]',
                'b: top [b] bottom [c] body [a,b,c]',
                'c: top [b] bottom [c] body [a,b,c]',
            ],
        },
        {
            name: 'a queued pinned row arriving by transaction',
            options: { ...flat, enableRowPinning: true, initialState: { rowPinning: { top: ['d'], bottom: [] } } },
            act: (api) => api.applyTransaction({ add: [{ id: 'd', sport: 'golf', country: 'Y', gold: 4 }] }),
            events: ['rowDataUpdated', ...WITH_ROWS],
            rowPinned: [], // a row the transaction adds has no listener yet
        },
        {
            name: 'a queued pinned row arriving by transaction, row pinning turned on after the grid started',
            options: flat,
            setup: (api) => {
                api.setGridOption('enableRowPinning', true);
                api.setState({ rowPinning: { top: ['d'], bottom: [] } });
            },
            act: (api) => api.applyTransaction({ add: [{ id: 'd', sport: 'golf', country: 'Y', gold: 4 }] }),
            events: ['rowDataUpdated', ...WITH_ROWS],
            rowPinned: [], // a row the transaction adds has no listener yet
        },
        {
            name: 'value columns changed with the grand total pinned',
            options: { ...grouped, grandTotalRow: 'pinnedBottom' },
            act: (api) => api.setValueColumns([]),
            events: ['columnValueChanged', 'modelUpdated', 'paginationChanged'],
            rowPinned: [],
        },
    ])('$name', async ({ options, setup, act, events, rowPinned }) => {
        const api = await gridsManager.createGridAndWait('myGrid', options);
        setup?.(api);
        await asyncSetTimeout(0);

        const raised: string[] = [];
        for (const type of GRID_EVENTS) {
            api.addEventListener(type, () => raised.push(type));
        }
        const reads: string[] = [];
        const onRowPinned = (event: { node: IRowNode }) => reads.push(`${label(event.node)}: ${view(api)}`);
        api.forEachNode((node) => node.addEventListener('rowPinned', onRowPinned));
        const grandTotal = (api.getGridOption('grandTotalRow') && api.getRowNode(GRAND_TOTAL_ROW_ID)) || undefined;
        grandTotal?.addEventListener('rowPinned', onRowPinned);

        act(api);
        await asyncSetTimeout(0);

        expect({ events: raised, rowPinned: reads }).toEqual({ events, rowPinned });
    });

    test('pinnedTopRowData raises pinnedRowDataChanged for new data objects, as rowData raises rowDataUpdated', async () => {
        const pinned = [{ id: 'p', sport: 'pinned', gold: 9 }];
        const api = await gridsManager.createGridAndWait('myGrid', { ...flat, pinnedTopRowData: pinned });
        let raised = 0;
        api.addEventListener('pinnedRowDataChanged', () => ++raised);
        const results = new Map<string, { raised: number; gold: number }>();
        const set = async (name: string, rows: any[]) => {
            raised = 0;
            api.setGridOption('pinnedTopRowData', rows);
            await asyncSetTimeout(0);
            results.set(name, { raised, gold: api.getPinnedTopRow(0)?.data.gold });
        };
        await set('the same array', pinned);
        await set('a new array of the same objects', [...pinned]);
        await set(
            'equal copies',
            pinned.map((r) => ({ ...r }))
        );
        await set('a changed value', [{ id: 'p', sport: 'pinned', gold: 10 }]);
        await set('a new row', [
            { id: 'p', sport: 'pinned', gold: 10 },
            { id: 'q', sport: 'other', gold: 1 },
        ]);
        expect(Object.fromEntries(results)).toEqual({
            'the same array': { raised: 0, gold: 9 },
            'a new array of the same objects': { raised: 0, gold: 9 },
            'equal copies': { raised: 1, gold: 9 },
            'a changed value': { raised: 1, gold: 10 },
            'a new row': { raised: 1, gold: 10 },
        });
    });
});
