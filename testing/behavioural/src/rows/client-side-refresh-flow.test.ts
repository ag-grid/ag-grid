import { waitFor } from '@testing-library/dom';
import { GridRows, TestGridsManager, asyncSetTimeout, getRowHtmlElement } from 'ag-test-utils';

import type {
    ClientSideRowModelStep,
    ColDef,
    GridApi,
    GridOptions,
    ICellRendererComp,
    ICellRendererParams,
    IRowNode,
    ModelUpdatedEvent,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ExternalFilterModule,
    HighlightChangesModule,
    PaginationModule,
    RowApiModule,
    RowSelectionModule,
    RowStyleModule,
} from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

interface Row {
    id: string;
    country: string;
    value: number;
}

/** Each refresh as a user sees it: `rowDataUpdated`, and `modelUpdated` with its animate, keep and newData flags. */
function eventLog(): { log: string[]; options: GridOptions<Row> } {
    const log: string[] = [];
    const flag = (value: boolean | undefined) => (value ? 1 : 0);
    const options: GridOptions<Row> = {
        onRowDataUpdated: () => log.push('RDU'),
        onModelUpdated: ({ animate, keepRenderedRows, newData }: ModelUpdatedEvent<Row>) =>
            log.push(`MU a${flag(animate)} k${flag(keepRenderedRows)} n${flag(newData)}`),
    };
    return { log, options };
}

/** The top-level displayed rows: a group's key, else the row's id. */
function topLevelOrder(api: GridApi<Row>): string[] {
    const order: string[] = [];
    for (let i = 0, count = api.getDisplayedRowCount(); i < count; ++i) {
        const node = api.getDisplayedRowAtIndex(i)!;
        if (node.level === 0) {
            order.push(node.group ? node.key! : node.data!.id);
        }
    }
    return order;
}

const rows = (...countries: string[]): Row[] =>
    countries.map((country, i) => ({ id: String(i + 1), country, value: i + 1 }));

const columns = [{ field: 'id' as const }, { field: 'country' as const }, { field: 'value' as const }];
const groupedColumns = [
    { field: 'id' as const },
    { field: 'country' as const, rowGroup: true, hide: true },
    { field: 'value' as const },
];
const getRowId = (params: { data: Row }) => params.data.id;

describe('the refreshes the client-side row model makes, as a user sees them', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, RowApiModule, RowGroupingModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a grid created with columns and rows refreshes once, with new data', async () => {
        const { log, options } = eventLog();
        gridsManager.createGrid('A', { ...options, columnDefs: columns, rowData: rows('UK', 'US') });
        await asyncSetTimeout(0);

        expect(log).toEqual(['RDU', 'MU a0 k0 n1']);
    });

    test('a grid created with rows and no columns refreshes once, when its first columns come', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('B', { ...options, rowData: rows('UK', 'US') });
        await asyncSetTimeout(0);
        const beforeColumns = [...log];
        api.setGridOption('columnDefs', columns);
        await asyncSetTimeout(0);

        expect({ beforeColumns, log }).toEqual({ beforeColumns: [], log: ['RDU', 'MU a0 k0 n1'] });
    });

    test('a grid with neither, then one call with both, refreshes once', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('C', { ...options });
        await asyncSetTimeout(0);
        api.updateGridOptions({ columnDefs: columns, rowData: rows('UK', 'US') });
        await asyncSetTimeout(0);

        expect(log).toEqual(['RDU', 'MU a0 k0 n1']);
    });

    test.each([
        ['rowData', (api: GridApi<Row>) => api.setGridOption('rowData', rows('UK', 'US'))],
        ['a transaction', (api: GridApi<Row>) => api.applyTransaction({ add: rows('UK', 'US') })],
    ])(
        'rows first given by %s before the first columns refresh once, as new data, when the columns come',
        async (_, giveRows) => {
            const { log, options } = eventLog();
            const api = gridsManager.createGrid('C2', { ...options });
            await asyncSetTimeout(0);
            giveRows(api);
            await asyncSetTimeout(0);
            const beforeColumns = [...log];
            api.setGridOption('columnDefs', columns);
            await asyncSetTimeout(0);

            expect({ beforeColumns, log, order: topLevelOrder(api) }).toEqual({
                beforeColumns: [],
                log: ['RDU', 'MU a0 k0 n1'],
                order: ['1', '2'],
            });
        }
    );

    test.each([
        ['new rowData', false, {}, ['RDU', 'MU a0 k0 n1']],
        ['new rowData', false, { getRowId }, ['RDU', 'MU a1 k1 n0']],
        ['new rowData and columnDefs in one call', true, {}, ['RDU', 'MU a0 k0 n1']],
        ['new rowData and columnDefs in one call', true, { getRowId }, ['RDU', 'MU a1 k1 n0']],
    ])('%s refreshes once (columns too: %s, by id: %o)', async (_, withColumns, extra, expected) => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('DE', { ...options, ...extra, columnDefs: columns, rowData: rows('UK') });
        await asyncSetTimeout(0);
        log.length = 0;
        const rowData = rows('FR', 'US');
        api.updateGridOptions(withColumns ? { columnDefs: [...columns], rowData } : { rowData });
        await asyncSetTimeout(0);

        expect(log).toEqual(expected);
    });

    test('a regroup and new rowData in one call refresh once, grouped by the new columns', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('E2', { ...options, columnDefs: columns, rowData: rows('UK', 'US') });
        await asyncSetTimeout(0);
        log.length = 0;
        api.updateGridOptions({ columnDefs: groupedColumns, rowData: rows('FR', 'UK', 'FR') });
        await asyncSetTimeout(0);

        expect({ log, order: topLevelOrder(api) }).toEqual({ log: ['RDU', 'MU a0 k0 n1'], order: ['FR', 'UK'] });
    });

    test.each([
        [
            'F2: in one call give the groups of two calls, columns first, in one refresh',
            true,
            ['RDU', 'MU a0 k1 n0'],
            ['UK', 'US', 'FR', 'DE'],
        ],
        [
            'F2b: as two calls keep the groups made first, the new one last',
            false,
            ['MU a0 k1 n0', 'RDU', 'MU a1 k1 n0'],
            ['UK', 'US', 'FR', 'DE'],
        ],
    ])('a regroup and reordered rows by id %s', async (_, oneCall, expectedLog, expectedOrder) => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('F2', {
            ...options,
            getRowId,
            columnDefs: columns,
            rowData: rows('UK', 'US', 'FR'),
        });
        await asyncSetTimeout(0);
        log.length = 0;
        const [uk, us, fr] = rows('UK', 'US', 'FR');
        const rowData = [uk, fr, us, { id: '4', country: 'DE', value: 4 }];
        if (oneCall) {
            api.updateGridOptions({ columnDefs: groupedColumns, rowData });
        } else {
            api.setGridOption('columnDefs', groupedColumns);
            api.setGridOption('rowData', rowData);
        }
        await asyncSetTimeout(0);

        expect({ log, order: topLevelOrder(api) }).toEqual({ log: expectedLog, order: expectedOrder });
    });

    test('a transaction refreshes once, kept and animated', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('G', { ...options, getRowId, columnDefs: columns, rowData: rows('UK') });
        await asyncSetTimeout(0);
        log.length = 0;
        api.applyTransaction({ add: [{ id: '2', country: 'US', value: 2 }] });
        await asyncSetTimeout(0);

        expect(log).toEqual(['RDU', 'MU a1 k1 n0']);
    });

    test('a sort, then two regroups, refresh once each', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('H', {
            ...options,
            animateRows: true,
            ensureDomOrder: false,
            columnDefs: columns,
            rowData: rows('UK', 'US', 'FR'),
        });
        await asyncSetTimeout(0);
        log.length = 0;
        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });
        const sorted = topLevelOrder(api);
        api.setRowGroupColumns(['country']);
        api.setRowGroupColumns(['id']);
        await asyncSetTimeout(0);

        expect({ log, sorted }).toEqual({
            log: ['MU a1 k1 n0', 'MU a0 k1 n0', 'MU a0 k1 n0'],
            sorted: ['3', '2', '1'],
        });
    });

    test('loading rows shown, then hidden, refresh once each, neither kept nor animated', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('I', { ...options, columnDefs: columns, rowData: rows('UK') });
        await asyncSetTimeout(0);
        log.length = 0;
        api.updateGridOptions({ loading: true, loadingRows: true });
        await asyncSetTimeout(0);
        const shown = api.getDisplayedRowCount();
        api.setGridOption('loading', false);
        await asyncSetTimeout(0);

        expect({ log, shown, hidden: api.getDisplayedRowCount() }).toEqual({
            log: ['MU a0 k0 n0', 'MU a0 k0 n0'],
            shown: 10,
            hidden: 1,
        });
    });

    test('new rowData and a sort in columnDefs in one call refresh once, sorted', async () => {
        const { log, options } = eventLog();
        const api = gridsManager.createGrid('J', { ...options, columnDefs: columns, rowData: rows('UK') });
        await asyncSetTimeout(0);
        log.length = 0;
        api.updateGridOptions({
            columnDefs: [{ field: 'id' }, { field: 'country' }, { field: 'value', sort: 'desc' }],
            rowData: rows('UK', 'US', 'FR'),
        });
        await asyncSetTimeout(0);

        expect({ log, order: topLevelOrder(api) }).toEqual({ log: ['RDU', 'MU a0 k0 n1'], order: ['3', '2', '1'] });
    });

    /** A grid whose sort comparator, on its first call after `armed` is set, runs `whileSorting`. */
    function sortingGrid(id: string, whileSorting: (api: GridApi<Row>) => void) {
        const { log, options } = eventLog();
        let armed = false;
        let ran = false;
        const api: GridApi<Row> = gridsManager.createGrid(id, {
            ...options,
            animateRows: true,
            ensureDomOrder: false,
            getRowId,
            columnDefs: [
                { field: 'id' },
                { field: 'country' },
                {
                    field: 'value',
                    comparator: (a: number, b: number) => {
                        if (armed && !ran) {
                            ran = true;
                            whileSorting(api);
                        }
                        return a - b;
                    },
                },
            ],
            rowData: rows('UK', 'US', 'FR'),
        });
        const sortWhileArmed = async () => {
            await asyncSetTimeout(0);
            log.length = 0;
            armed = true;
            api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });
            await asyncSetTimeout(0);
            return ran;
        };
        return { api, log, sortWhileArmed };
    }

    test('a refresh asked while one runs is folded into it: one modelUpdated, without the animation it did not ask', async () => {
        const { api, log, sortWhileArmed } = sortingGrid('nestedRun', (gridApi) => gridApi.onRowHeightChanged());
        const ran = await sortWhileArmed();
        const afterSort = [...log];
        log.length = 0;
        // the folded request is spent: a later refresh reports its own flags alone
        api.refreshClientSideRowModel('map');
        await asyncSetTimeout(0);

        expect({ ran, afterSort, log, order: topLevelOrder(api) }).toEqual({
            ran: true,
            afterSort: ['MU a0 k1 n0'],
            log: ['MU a1 k1 n0'],
            order: ['3', '2', '1'],
        });
    });

    test('rows a refresh outside a call re-sorts take their new index and the focused cell at once', async () => {
        const api = gridsManager.createGrid('resortIndex', {
            columnDefs: columns,
            rowData: rows('UK', 'US', 'FR'),
            getRowId,
        });
        api.applyColumnState({ state: [{ colId: 'value', sort: 'asc' }] });
        await asyncSetTimeout(0);
        api.setFocusedCell(0, 'id');
        api.getRowNode('1')!.data!.value = 10;

        api.refreshClientSideRowModel('sort');

        const shown = (id: string) => {
            const row = getRowHtmlElement(api, id)!;
            const focused = row.querySelector('.ag-cell-focus') !== null;
            return `${row.getAttribute('row-index')} ${row.getAttribute('aria-rowindex')}${focused ? ' focused' : ''}`;
        };
        expect({ order: topLevelOrder(api), 1: shown('1'), 2: shown('2'), 3: shown('3') }).toEqual({
            order: ['2', '3', '1'],
            1: '2 4',
            2: '0 2 focused',
            3: '1 3',
        });
    });

    test('a transaction applied while a refresh runs is grouped by a refresh run right after it, which reports no second rowDataUpdated', async () => {
        const { api, log, sortWhileArmed } = sortingGrid('nestedTransaction', (gridApi) =>
            gridApi.applyTransaction({ add: [{ id: '4', country: 'DE', value: 4 }] })
        );
        const ran = await sortWhileArmed();
        const afterSort = { log: [...log], count: api.getDisplayedRowCount() };
        log.length = 0;
        api.refreshClientSideRowModel('map');
        await asyncSetTimeout(0);

        expect({ ran, afterSort, log, order: topLevelOrder(api) }).toEqual({
            ran: true,
            afterSort: { log: ['RDU', 'MU a1 k1 n0', 'MU a1 k1 n0'], count: 4 },
            log: ['MU a1 k1 n0'],
            order: ['4', '3', '2', '1'],
        });
    });

    test('rowData a sort comparator sets while the rows refresh loads after that refresh, as its own', async () => {
        const { api, log, sortWhileArmed } = sortingGrid('nestedRowData', (gridApi) =>
            gridApi.setGridOption('rowData', rows('DE', 'IT'))
        );
        const ran = await sortWhileArmed();
        const shown: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => shown.push(`${node.data!.id}:${node.data!.country}`));

        expect({ ran, log, shown }).toEqual({
            ran: true,
            log: ['MU a1 k1 n0', 'RDU', 'MU a1 k1 n0'],
            shown: ['2:IT', '1:DE'],
        });
    });

    test('rowData an external filter sets while a columnDefs update refreshes the rows loads after that refresh, grouped by the new columns', async () => {
        const { log, options } = eventLog();
        let armed = false;
        const api: GridApi<Row> = gridsManager.createGrid(
            'nestedFilterRowData',
            {
                ...options,
                columnDefs: columns,
                groupDefaultExpanded: -1,
                rowData: rows('UK', 'US', 'UK', 'FR'),
                isExternalFilterPresent: () => true,
                doesExternalFilterPass: () => {
                    if (armed) {
                        armed = false;
                        api.setGridOption('rowData', rows('DE', 'IT'));
                    }
                    return true;
                },
            },
            { modules: [ExternalFilterModule] }
        );
        await asyncSetTimeout(0);
        log.length = 0;
        armed = true;
        api.setGridOption('columnDefs', groupedColumns);
        await asyncSetTimeout(0);
        const shown: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => shown.push(node.group ? `G:${node.key}` : node.data!.id));

        expect({ log: log.map((entry) => entry.slice(0, 3)), shown }).toEqual({
            log: ['MU ', 'RDU', 'MU '],
            shown: ['G:DE', '1', 'G:IT', '2'],
        });
    });

    test('rowData set after a refresh that threw is shown, not the rowData an external filter set during that refresh', async () => {
        let step = 0;
        const api: GridApi<Row> = gridsManager.createGrid(
            'owedRowDataAfterThrow',
            {
                columnDefs: columns,
                rowData: rows('UK', 'US'),
                getRowId,
                isExternalFilterPresent: () => true,
                doesExternalFilterPass: () => {
                    if (step === 1) {
                        step = 2;
                        api.setGridOption('rowData', [{ id: 'a1', country: 'DE', value: 5 }]);
                    } else if (step === 2) {
                        step = 3;
                        throw new Error('filter failed');
                    }
                    return true;
                },
            },
            { modules: [ExternalFilterModule] }
        );
        await asyncSetTimeout(0);
        step = 1;
        expect(() => api.onFilterChanged()).toThrow('filter failed');

        api.setGridOption('rowData', [
            { id: 'b1', country: 'FR', value: 7 },
            { id: 'b2', country: 'ES', value: 8 },
        ]);
        const shown: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => shown.push(`${node.data!.id}:${node.data!.country}`));

        expect({ step, shown }).toEqual({ step: 3, shown: ['b1:FR', 'b2:ES'] });
    });

    test('a row an external filter removes by a transaction while the rows refresh is not shown once the refresh ends, the row it adds is', async () => {
        let armed = false;
        const rowData = rows('UK', 'US', 'FR');
        const api: GridApi<Row> = gridsManager.createGrid(
            'nestedFilterTransaction',
            {
                columnDefs: columns,
                rowData,
                getRowId,
                isExternalFilterPresent: () => true,
                doesExternalFilterPass: () => {
                    if (armed) {
                        armed = false;
                        api.applyTransaction({ remove: [rowData[0]], add: [{ id: '4', country: 'DE', value: 4 }] });
                    }
                    return true;
                },
            },
            { modules: [ExternalFilterModule] }
        );
        await asyncSetTimeout(0);
        armed = true;
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await new GridRows(api, 'after the filter').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:2 id:"2" country:"US" value:2
            ├── LEAF id:3 id:"3" country:"FR" value:3
            └── LEAF id:4 id:"4" country:"DE" value:4
        `);
    });

    test('an external filter applying a transaction on every pass refreshes the rows once more, not again for its own change', async () => {
        let applying = false;
        let passes = 0;
        const rowData = rows('UK', 'US');
        const api: GridApi<Row> = gridsManager.createGrid(
            'nestedFilterEveryPass',
            {
                columnDefs: columns,
                rowData,
                getRowId,
                isExternalFilterPresent: () => true,
                doesExternalFilterPass: (node) => {
                    if (applying && node.data!.id === '1') {
                        ++passes;
                        api.applyTransaction({ update: [{ ...node.data!, value: node.data!.value + 1 }] });
                    }
                    return true;
                },
            },
            { modules: [ExternalFilterModule] }
        );
        await asyncSetTimeout(0);
        applying = true;
        api.onFilterChanged();
        applying = false;

        expect(passes).toBe(2);
    });

    test('a refresh a modelUpdated listener asks runs after the refresh that raised it, as its own', async () => {
        const { log, options } = eventLog();
        let asked = false;
        const api = gridsManager.createGrid('nestedListener', {
            ...options,
            columnDefs: columns,
            rowData: rows('UK', 'US', 'FR'),
        });
        await asyncSetTimeout(0);
        log.length = 0;
        api.addEventListener('modelUpdated', () => {
            if (!asked) {
                asked = true;
                api.refreshClientSideRowModel('sort');
            }
        });
        api.setGridOption('rowData', rows('DE'));
        await waitFor(() => expect(log).toHaveLength(3));

        expect(log).toEqual(['RDU', 'MU a0 k0 n1', 'MU a1 k1 n0']);
    });
    test('refreshClientSideRowModel regroups the rows with no step, everything or group, and not from a later step', async () => {
        let comparisons = 0;
        const api = gridsManager.createGrid('steps', {
            columnDefs: groupedColumns,
            rowData: rows('UK', 'US', 'FR'),
            getRowId,
            initialGroupOrderComparator: ({ nodeA, nodeB }) => {
                ++comparisons; // the group stage orders the groups
                return nodeA.key!.localeCompare(nodeB.key!);
            },
        });
        await asyncSetTimeout(0);
        const regroups = (step?: ClientSideRowModelStep): boolean => {
            comparisons = 0;
            api.refreshClientSideRowModel(step);
            return comparisons > 0;
        };

        expect({
            none: regroups(),
            everything: regroups('everything'),
            group: regroups('group'),
            filter: regroups('filter'),
            aggregate: regroups('aggregate'),
            sort: regroups('sort'),
            map: regroups('map'),
            nothing: regroups('nothing'),
        }).toEqual({
            none: true,
            everything: true,
            group: true,
            filter: false,
            aggregate: false,
            sort: false,
            map: false,
            nothing: false,
        });
    });

    test('another page, or new row data, scrolls the rows back to the top', async () => {
        const api = await gridsManager.createGridAndWait<Row>(
            'scrollsToTop',
            {
                columnDefs: columns,
                rowData: Array.from({ length: 200 }, (_, i) => ({ id: String(i), country: 'c', value: i })),
                rowHeight: 25,
                pagination: true,
                paginationPageSize: 100,
                paginationPageSizeSelector: false,
            },
            { modules: [PaginationModule] }
        );
        const viewport = TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>('.ag-grid-viewport')!;
        const scrollDown = async () => {
            viewport.scrollTop = 1000;
            viewport.dispatchEvent(new Event('scroll'));
            await asyncSetTimeout(0);
            expect(viewport.scrollTop).toBe(1000);
        };

        await scrollDown();
        api.paginationGoToNextPage();
        expect(viewport.scrollTop).toBe(0);

        await scrollDown();
        api.setGridOption('rowData', rows('x', 'y'));
        expect(viewport.scrollTop).toBe(0);
    });

    test('a row whose data a column listener sets inside a call shows it as the call returns', async () => {
        const api = gridsManager.createGrid<Row>('listener', {
            columnDefs: columns,
            rowData: rows('UK', 'US'),
            getRowId,
        });
        await asyncSetTimeout(0);
        const valueCell = () => getRowHtmlElement(api, '1')?.querySelector('.ag-cell[col-id="value"]')?.textContent;
        const before = valueCell();
        api.getColumn('country')!.addEventListener('visibleChanged', () => {
            api.getRowNode('1')!.setData({ id: '1', country: 'UK', value: 7 });
        });

        api.setColumnsVisible(['country'], false);

        expect({ before, after: valueCell() }).toEqual({ before: '1', after: '7' });
    });
});

describe('a grouping change in the same call as rowData by id, as two calls apply it', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowApiModule, RowGroupingModule, RowSelectionModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const lower = (country: string) => country.toLowerCase();
    const groupBy = (extra: ColDef<Row>): ColDef<Row>[] => [
        { field: 'id' },
        { colId: 'g', rowGroup: true, hide: true, ...extra },
        { field: 'value', aggFunc: 'sum' },
    ];
    const byCountry = groupBy({ field: 'country' });

    /** Each form: the grid's columns and options before the call, and the option the call changes beside rowData. */
    const forms: { form: string; before: GridOptions<Row>; change: GridOptions<Row> }[] = [
        { form: 'row group columns', before: { columnDefs: columns }, change: { columnDefs: byCountry } },
        { form: 'group field', before: { columnDefs: byCountry }, change: { columnDefs: groupBy({ field: 'value' }) } },
        {
            form: 'group valueGetter',
            before: { columnDefs: byCountry },
            change: { columnDefs: groupBy({ valueGetter: (params) => lower(params.data!.country) }) },
        },
        {
            form: 'group keyCreator',
            before: { columnDefs: byCountry },
            change: { columnDefs: groupBy({ field: 'country', keyCreator: (params) => lower(params.value) }) },
        },
        {
            form: 'group type',
            before: { columnDefs: byCountry, columnTypes: { lower: { keyCreator: (params) => lower(params.value) } } },
            change: { columnDefs: groupBy({ field: 'country', type: 'lower' }) },
        },
    ];

    const before = (): Row[] => [
        { id: '1', country: 'UK', value: 1 },
        { id: '2', country: 'US', value: 2 },
        { id: '3', country: '', value: 3 },
        { id: '4', country: 'FR', value: 4 },
    ];
    /** The same rows reordered, one changed, one added: an order the groups made first must not take. */
    const after = (): Row[] => [
        { id: '4', country: 'FR', value: 4 },
        { id: '3', country: '', value: 3 },
        { id: '1', country: 'UK', value: 10 },
        { id: '2', country: 'US', value: 2 },
        { id: '5', country: 'DE', value: 5 },
    ];

    /** Each displayed row, top to bottom: a group's level, key, expansion and sum; a leaf's id and selection. */
    const displayed = (api: GridApi<Row>) => {
        const shownRows: string[] = [];
        for (let i = 0, count = api.getDisplayedRowCount(); i < count; ++i) {
            const node = api.getDisplayedRowAtIndex(i)!;
            shownRows.push(
                node.group
                    ? `${node.level} ${node.key} ${node.expanded ? 'open' : 'closed'} ${node.aggData?.value}`
                    : `${node.level} #${node.data!.id}${node.isSelected() ? ' selected' : ''}`
            );
        }
        return shownRows;
    };

    /** A grid in its state before the call: the first group open, leaf 2 selected. */
    const gridBefore = async (id: string, options: GridOptions<Row>) => {
        const api = gridsManager.createGrid(id, {
            ...options,
            getRowId,
            rowSelection: { mode: 'multiRow', groupSelects: 'self' },
            rowData: before(),
        });
        await asyncSetTimeout(0);
        api.getDisplayedRowAtIndex(0)!.setExpanded(true);
        api.getRowNode('2')!.setSelected(true);
        await asyncSetTimeout(0);
        return api;
    };

    test.each(forms)(
        '$form, rowData first: as the option then the rowData in two calls',
        async ({ before: options, change }) => {
            const twoCalls = await gridBefore('twoCalls', options);
            twoCalls.updateGridOptions(change);
            twoCalls.setGridOption('rowData', after());
            await asyncSetTimeout(0);
            const expected = displayed(twoCalls);

            const api = await gridBefore('oneCall', options);
            api.updateGridOptions({ rowData: after(), ...change });
            await asyncSetTimeout(0);

            expect(displayed(api)).toEqual(expected);
        }
    );
});

interface KeptRow {
    id: string;
    value: number;
    full?: boolean;
    label?: string;
}

const keptRows = (...pairs: [string, number][]): KeptRow[] => pairs.map(([id, value]) => ({ id, value }));
const keptRowId = (params: { data: KeptRow }) => params.data.id;
const valueCol = (extra: ColDef<KeptRow> = {}): ColDef<KeptRow>[] => [{ field: 'id' }, { field: 'value', ...extra }];

/** What the DOM shows of each rendered row, in row index order. */
function renderedRows(api: GridApi<KeptRow>) {
    const grid = TestGridsManager.getHTMLElement(api)!;
    return Array.from(grid.querySelectorAll<HTMLElement>('.ag-row'), (row) => {
        const cell = row.querySelector('.ag-cell[col-id="value"]');
        return {
            id: row.getAttribute('row-id'),
            rowIndex: row.getAttribute('row-index'),
            ariaRowIndex: row.getAttribute('aria-rowindex'),
            value: cell?.textContent,
            rowFocus: row.classList.contains('ag-row-focus'),
            cellFocus: !!cell?.classList.contains('ag-cell-focus'),
        };
    }).sort((a, b) => Number(a.rowIndex) - Number(b.rowIndex));
}

/** The row at `rowIndex` as the DOM shows it; the header is the first aria row. */
const shown = (id: string, rowIndex: number, value: number, focused = false) => ({
    id,
    rowIndex: String(rowIndex),
    ariaRowIndex: String(rowIndex + 2),
    value: String(value),
    rowFocus: focused,
    cellFocus: focused,
});

describe('a row kept across one call, as the DOM shows it', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, HighlightChangesModule, RowApiModule, RowStyleModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const initialRows = () => keptRows(['a', 10], ['b', 20], ['c', 30], ['d', 40]);

    test.each([
        [
            'new rowData reordering the rows',
            undefined,
            (api: GridApi<KeptRow>) =>
                api.setGridOption('rowData', keptRows(['b', 21], ['a', 11], ['c', 30], ['d', 40])),
            [shown('b', 0, 21), shown('a', 1, 11, true), shown('c', 2, 30), shown('d', 3, 40)],
        ],
        [
            'new rowData and a sort in one call',
            undefined,
            (api: GridApi<KeptRow>) =>
                api.updateGridOptions({
                    columnDefs: valueCol({ sort: 'asc' }),
                    rowData: keptRows(['a', 25], ['b', 5], ['c', 30], ['d', 40]),
                }),
            [shown('b', 0, 5), shown('a', 1, 25, true), shown('c', 2, 30), shown('d', 3, 40)],
        ],
        [
            'a transaction update moving a row by the sort',
            'asc' as const,
            (api: GridApi<KeptRow>) => api.applyTransaction({ update: [{ id: 'b', value: 5 }] }),
            [shown('b', 0, 5), shown('a', 1, 10, true), shown('c', 2, 30), shown('d', 3, 40)],
        ],
        [
            'a transaction removing the row above and updating the row',
            undefined,
            (api: GridApi<KeptRow>) =>
                api.applyTransaction({ remove: [{ id: 'a', value: 10 }], update: [{ id: 'b', value: 21 }] }),
            [shown('b', 0, 21), shown('c', 1, 30, true), shown('d', 2, 40)],
        ],
    ])('%s gives the row its new data and index, and focus stays on its row index', async (_, sort, call, expected) => {
        const api = gridsManager.createGrid<KeptRow>('kept', {
            columnDefs: valueCol({ sort }),
            rowData: initialRows(),
            getRowId: keptRowId,
        });
        await asyncSetTimeout(0);
        api.setFocusedCell(1, 'value');
        await asyncSetTimeout(0);
        expect(renderedRows(api)[1]).toEqual(shown('b', 1, 20, true));

        call(api);
        await asyncSetTimeout(0);

        expect(renderedRows(api)).toEqual(expected);
    });

    test('a changed value flashes on a transaction update and a rowData set by id, not on setData of a row', async () => {
        const api = gridsManager.createGrid<KeptRow>('flash', {
            columnDefs: valueCol({ sort: 'asc', enableCellChangeFlash: true }),
            rowData: keptRows(['a', 10], ['b', 20], ['c', 30]),
            getRowId: keptRowId,
            cellFlashDuration: 60000,
            cellFadeDuration: 60000,
        });
        await asyncSetTimeout(0);
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('.ag-row')!.getAttribute('row-id')}.${cell.getAttribute('col-id')}`
            ).sort();

        api.getRowNode('b')!.setData({ id: 'b', value: 3 });
        api.applyTransaction({ update: [{ id: 'c', value: 5 }] });
        await waitFor(() => expect(flashed()).not.toEqual([]));
        expect({ flashed: flashed(), order: renderedRows(api).map((row) => `${row.id}=${row.value}`) }).toEqual({
            flashed: ['c.value'],
            order: ['b=3', 'c=5', 'a=10'],
        });

        api.setGridOption('rowData', keptRows(['a', 25], ['b', 3], ['c', 5]));
        await waitFor(() => expect(flashed()).toEqual(['a.value', 'c.value']));
        expect(renderedRows(api).map((row) => `${row.id}=${row.value}`)).toEqual(['b=3', 'c=5', 'a=25']);
    });

    test('a kept row changing type with its data is drawn as that type once, its row classes read once', async () => {
        const classReads: string[] = [];
        const ruleReads: string[] = [];
        const renderers: string[] = [];
        const api = gridsManager.createGrid<KeptRow>('type', {
            columnDefs: valueCol({ sort: 'asc' }),
            rowData: [
                { id: 'a', value: 10 },
                { id: 'b', value: 20 },
                { id: 'c', value: 30 },
            ],
            getRowId: keptRowId,
            isFullWidthRow: (params) => !!params.rowNode.data?.full,
            fullWidthCellRenderer: (params: { data: KeptRow }) => {
                renderers.push(params.data.id);
                const div = document.createElement('div');
                div.className = 'full-text';
                div.textContent = `full ${params.data.id}`;
                return div;
            },
            rowClassRules: {
                big: (params) => {
                    ruleReads.push(params.node.id!);
                    return params.data!.value > 25;
                },
            },
            getRowClass: (params) => {
                classReads.push(params.node.id!);
                return `value-${params.data?.value}`;
            },
        });
        await asyncSetTimeout(0);
        const rowDom = (id: string) => {
            const row = TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>(`.ag-row[row-id="${id}"]`)!;
            return {
                rowIndex: row.getAttribute('row-index'),
                fullWidth: row.classList.contains('ag-full-width-row'),
                cells: row.querySelectorAll('.ag-cell').length,
                text: row.querySelector('.full-text')?.textContent ?? null,
                valueClass: Array.from(row.classList).filter((name) => name.startsWith('value-')),
                big: row.classList.contains('big'),
            };
        };
        expect(rowDom('b')).toEqual({
            rowIndex: '1',
            fullWidth: false,
            cells: 2,
            text: null,
            valueClass: ['value-20'],
            big: false,
        });
        const resetReads = () => {
            classReads.length = 0;
            ruleReads.length = 0;
            renderers.length = 0;
        };
        resetReads();

        api.applyTransaction({ update: [{ id: 'b', value: 5, full: true }] });
        await asyncSetTimeout(0);
        const toFull = { b: rowDom('b'), renderers: [...renderers], classReads: [...classReads] };
        resetReads();

        api.applyTransaction({ update: [{ id: 'b', value: 40, full: false }] });
        await asyncSetTimeout(0);
        const toNormal = {
            b: rowDom('b'),
            renderers: [...renderers],
            classReads: [...classReads],
        };

        expect(rowDom('c').big).toBe(true);
        resetReads();

        api.applyTransaction({ update: [{ id: 'c', value: 2 }] });
        await asyncSetTimeout(0);
        const kept = {
            c: rowDom('c'),
            classReads: [...classReads],
            ruleReads: [...ruleReads],
        };

        // the updated row reads its classes once; each row the sort moves reads them once for its new index
        expect({ toFull, toNormal, kept }).toEqual({
            toFull: {
                b: { rowIndex: '0', fullWidth: true, cells: 0, text: 'full b', valueClass: ['value-5'], big: false },
                renderers: ['b'],
                classReads: ['b', 'a'],
            },
            toNormal: {
                b: { rowIndex: '2', fullWidth: false, cells: 2, text: null, valueClass: ['value-40'], big: true },
                renderers: [],
                classReads: ['b', 'a', 'c'],
            },
            kept: {
                // a row class from getRowClass accumulates, one from a rule goes when the rule turns false
                c: {
                    rowIndex: '0',
                    fullWidth: false,
                    cells: 2,
                    text: null,
                    valueClass: ['value-30', 'value-2'],
                    big: false,
                },
                classReads: ['c', 'a'],
                ruleReads: ['c', 'a'],
            },
        });
    });
});

describe("a row whose data changes while a call holds the grid's drawing, as the DOM shows it", () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ExternalFilterModule, HighlightChangesModule, RowApiModule, RowStyleModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    /** A grid whose external filter, on its first run after `onFilterChanged` below, runs `whileFiltering`:
     *  the grid is mid-call, so the rows it changes there are drawn once the call ends. */
    function filteringGrid(
        id: string,
        whileFiltering: (nodes: Record<string, IRowNode<KeptRow>>, hide: (rowId: string) => void) => void
    ) {
        const refreshes: string[] = [];
        const classReads: string[] = [];
        const hidden = new Set<string>();
        let armed = false;
        let ran = false;

        class CountingRenderer implements ICellRendererComp<KeptRow> {
            private readonly eGui = document.createElement('span');
            init(params: ICellRendererParams<KeptRow>) {
                this.eGui.textContent = String(params.value);
            }
            getGui() {
                return this.eGui;
            }
            refresh(params: ICellRendererParams<KeptRow>) {
                refreshes.push(`${params.node.id}.${params.colDef!.field}=${params.value}`);
                this.eGui.textContent = String(params.value);
                return true;
            }
        }
        const columnDefs = (): ColDef<KeptRow>[] => [
            { field: 'id' },
            { field: 'value', cellRenderer: CountingRenderer },
            { field: 'label', cellRenderer: CountingRenderer, enableCellChangeFlash: true },
        ];
        const api: GridApi<KeptRow> = gridsManager.createGrid<KeptRow>(id, {
            columnDefs: columnDefs(),
            rowData: [
                { id: 'a', value: 10, label: 'a0' },
                { id: 'b', value: 20, label: 'b0' },
                { id: 'c', value: 30, label: 'c0' },
            ],
            getRowId: keptRowId,
            getRowClass: (params) => {
                classReads.push(params.node.id!);
                return undefined;
            },
            cellFlashDuration: 60000,
            cellFadeDuration: 60000,
            isExternalFilterPresent: () => armed,
            doesExternalFilterPass: (node) => {
                if (armed && !ran) {
                    ran = true;
                    const nodes = Object.fromEntries(['a', 'b', 'c'].map((rowId) => [rowId, api.getRowNode(rowId)!]));
                    whileFiltering(nodes, (rowId) => hidden.add(rowId));
                }
                return !hidden.has(node.id!);
            },
        });
        const dom = () => {
            const grid = TestGridsManager.getHTMLElement(api)!;
            return Array.from(grid.querySelectorAll<HTMLElement>('.ag-row'), (row) => ({
                id: row.getAttribute('row-id'),
                value: row.querySelector('.ag-cell[col-id="value"]')?.textContent,
                label: row.querySelector('.ag-cell[col-id="label"]')?.textContent,
            })).sort((x, y) => x.id!.localeCompare(y.id!));
        };
        const flashed = () =>
            Array.from(
                TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-cell-data-changed'),
                (cell) => `${cell.closest('.ag-row')!.getAttribute('row-id')}.${cell.getAttribute('col-id')}`
            ).sort();
        const filterWhileArmed = async () => {
            await asyncSetTimeout(0);
            refreshes.length = 0;
            classReads.length = 0;
            armed = true;
            api.onFilterChanged();
            await asyncSetTimeout(0);
            return ran;
        };
        return { api, columnDefs, refreshes, classReads, dom, flashed, filterWhileArmed };
    }

    const kept = (id: string, value: number, label: string) => ({ id, value: String(value), label });

    test.each([
        [
            'new rowData and columnDefs in one call',
            async (grid: ReturnType<typeof filteringGrid>) => {
                grid.api.updateGridOptions({
                    columnDefs: grid.columnDefs(),
                    rowData: [
                        { id: 'a', value: 11, label: 'a0' },
                        { id: 'b', value: 20, label: 'b0' },
                        { id: 'c', value: 30, label: 'c1' },
                    ],
                });
                await asyncSetTimeout(0);
                return true;
            },
        ],
        [
            'a data update made while the grid filters',
            async (grid: ReturnType<typeof filteringGrid>) => grid.filterWhileArmed(),
        ],
    ])('%s: each changed cell shows its new data and its renderer refreshes once', async (_, trigger) => {
        const grid = filteringGrid('oneRefresh', (nodes) => {
            nodes.a.updateData({ id: 'a', value: 11, label: 'a0' });
            nodes.c.updateData({ id: 'c', value: 30, label: 'c1' });
        });
        await asyncSetTimeout(0);
        expect(grid.dom()).toEqual([kept('a', 10, 'a0'), kept('b', 20, 'b0'), kept('c', 30, 'c0')]);

        const happened = await trigger(grid);

        expect({ happened, refreshes: grid.refreshes.sort(), dom: grid.dom() }).toEqual({
            happened: true,
            refreshes: ['a.value=11', 'c.label=c1'],
            dom: [kept('a', 11, 'a0'), kept('b', 20, 'b0'), kept('c', 30, 'c1')],
        });
    });

    test('a row set and updated, or updated and set, in one call is drawn as a set, without the flash an update alone gets', async () => {
        const grid = filteringGrid('setThenUpdate', (nodes) => {
            nodes.a.setData({ id: 'a', value: 10, label: 'a1' });
            nodes.a.updateData({ id: 'a', value: 10, label: 'a2' });
            nodes.b.updateData({ id: 'b', value: 20, label: 'b1' });
            nodes.c.updateData({ id: 'c', value: 30, label: 'c1' });
            nodes.c.setData({ id: 'c', value: 30, label: 'c2' });
        });
        await asyncSetTimeout(0);

        const ran = await grid.filterWhileArmed();

        expect({
            ran,
            refreshes: grid.refreshes.sort(),
            flashed: grid.flashed(),
            dom: grid.dom(),
        }).toEqual({
            ran: true,
            refreshes: ['b.label=b1'],
            flashed: ['b.label'],
            dom: [kept('a', 10, 'a2'), kept('b', 20, 'b1'), kept('c', 30, 'c2')],
        });
    });

    test('a row dropped by the call that changed its data is not refreshed, the rows it keeps are', async () => {
        const grid = filteringGrid('dropped', (nodes, hide) => {
            nodes.a.updateData({ id: 'a', value: 10, label: 'a1' });
            nodes.b.setData({ id: 'b', value: 20, label: 'b1' });
            nodes.c.updateData({ id: 'c', value: 30, label: 'c1' });
            hide('b');
        });
        await asyncSetTimeout(0);

        const ran = await grid.filterWhileArmed();

        expect({
            ran,
            refreshes: grid.refreshes.sort(),
            classReads: grid.classReads.sort(),
            dom: grid.dom(),
        }).toEqual({
            ran: true,
            refreshes: ['a.label=a1', 'c.label=c1'],
            classReads: ['a', 'c'],
            dom: [kept('a', 10, 'a1'), kept('c', 30, 'c1')],
        });
    });

    test('a row updated or set by its node outside any call shows it as the call returns, its renderer refreshed once', async () => {
        const grid = filteringGrid('direct', () => {});
        await asyncSetTimeout(0);
        grid.classReads.length = 0;
        const node = (rowId: string) => grid.api.getRowNode(rowId)!;

        node('a').updateData({ id: 'a', value: 11, label: 'a0' });
        const updated = grid.dom();
        node('b').setData({ id: 'b', value: 20, label: 'b1' });
        const set = grid.dom();
        await asyncSetTimeout(0);

        expect({
            updated,
            set,
            refreshes: grid.refreshes.sort(),
            classReads: grid.classReads,
        }).toEqual({
            updated: [kept('a', 11, 'a0'), kept('b', 20, 'b0'), kept('c', 30, 'c0')],
            set: [kept('a', 11, 'a0'), kept('b', 20, 'b1'), kept('c', 30, 'c0')],
            refreshes: ['a.value=11'],
            classReads: ['a', 'b'],
        });
    });
});

describe('a row a call moves, as the DOM and its row class reads show it', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ColumnApiModule,
            PaginationModule,
            RowApiModule,
            RowGroupingModule,
            RowStyleModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test.each([
        [
            'a sort in a column update',
            (api: GridApi<KeptRow>) => api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] }),
            [],
        ],
        [
            'a rowData call changing one row',
            (api: GridApi<KeptRow>, [a, , c, d]: KeptRow[]) =>
                api.setGridOption('rowData', [d, c, { id: 'b', value: 25 }, a]),
            ['b.value=25'],
        ],
    ])(
        '%s: each kept row takes its index once, one leaving the page none, and one only moved keeps its cells',
        async (_, call, expectedRefreshes) => {
            const refreshes: string[] = [];
            const classReads: string[] = [];
            class CountingRenderer implements ICellRendererComp<KeptRow> {
                private readonly eGui = document.createElement('span');
                init(params: ICellRendererParams<KeptRow>) {
                    this.eGui.textContent = String(params.value);
                }
                getGui() {
                    return this.eGui;
                }
                refresh(params: ICellRendererParams<KeptRow>) {
                    refreshes.push(`${params.node.id}.value=${params.value}`);
                    this.eGui.textContent = String(params.value);
                    return true;
                }
            }
            const data = keptRows(['a', 10], ['b', 20], ['c', 30], ['d', 40]);
            const api = gridsManager.createGrid<KeptRow>('moved', {
                columnDefs: [{ field: 'id' }, { field: 'value', cellRenderer: CountingRenderer }],
                rowData: data,
                getRowId: keptRowId,
                pagination: true,
                paginationPageSize: 3,
                paginationPageSizeSelector: false,
                animateRows: false,
                getRowClass: (params) => {
                    classReads.push(params.node.id!);
                    return undefined;
                },
            });
            await asyncSetTimeout(0);
            expect(renderedRows(api).map((row) => row.id)).toEqual(['a', 'b', 'c']);
            classReads.length = 0;

            call(api, data);
            await asyncSetTimeout(0);

            expect({
                rows: renderedRows(api).map((row) => `${row.id}@${row.rowIndex}`),
                classReads: classReads.sort(),
                refreshes,
            }).toEqual({
                rows: ['d@0', 'c@1', 'b@2'],
                classReads: ['b', 'c', 'd'],
                refreshes: expectedRefreshes,
            });
        }
    );
});
