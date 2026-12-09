import { getByTestId, waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type {
    AutoGroupColumnDef,
    GridApi,
    GridOptions,
    IGetRowsParams,
    IHeaderComp,
    IHeaderParams,
    SortModelItem,
} from 'ag-grid-community';
import {
    CellStyleModule,
    ClientSideRowModelModule,
    InfiniteRowModelModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { PivotModule, RowGroupingModule, RowGroupingPanelModule, TreeDataModule } from 'ag-grid-enterprise';

describe('Sorting', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellStyleModule],
    });

    test('a sort moves the rows without refreshing their cells', async () => {
        const formatted: string[] = [];
        const api = gridMgr.createGrid('sort-moves-rows', {
            columnDefs: [
                { field: 'a' },
                {
                    field: 'b',
                    valueFormatter: (params) => {
                        formatted.push(params.data.id);
                        return String(params.value);
                    },
                },
            ],
            rowData: [
                { id: 'x', a: 1, b: 'p' },
                { id: 'y', a: 2, b: 'q' },
            ],
            getRowId: (params) => params.data.id,
        });
        await asyncSetTimeout(0);
        formatted.length = 0;

        api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
        await asyncSetTimeout(0);

        expect(formatted).toEqual([]);
        await new GridRows(api, 'sorted').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:y a:2 b:"q"
            └── LEAF id:x a:1 b:"p"
        `);
    });

    test('user comparator returning undefined falls back to next column', async () => {
        const api = gridMgr.createGrid('comparator-undefined', {
            columnDefs: [
                {
                    colId: 'primary',
                    field: 'primary',
                    comparator: (a: string, b: string) => {
                        const firstCharA = a?.[0];
                        const firstCharB = b?.[0];
                        if (firstCharA === firstCharB) {
                            return undefined as any;
                        }
                        return firstCharA > firstCharB ? 1 : -1;
                    },
                },
                { field: 'secondary' },
            ],
            rowData: [
                { id: 'cmp-u-1', primary: 'ax', secondary: 'b' },
                { id: 'cmp-u-2', primary: 'ay', secondary: 'a' },
            ],
            getRowId: (params) => params.data?.id,
        });

        api.applyColumnState({
            state: [
                { colId: 'primary', sort: 'asc' },
                { colId: 'secondary', sort: 'asc' },
            ],
        });

        await new GridRows(api, 'comparator undefined fallback').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:cmp-u-2 primary:"ay" secondary:"a"
            └── LEAF id:cmp-u-1 primary:"ax" secondary:"b"
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── primary "Primary" width:200 sort:asc sortIndex:0
            └── secondary "Secondary" width:200 sort:asc sortIndex:1
        `);
    });

    test('rows whose object values format the same are ordered by the next sorted column', async () => {
        const api = gridMgr.createGrid('object-ties-next-sort', {
            columnDefs: [
                { field: 'team', cellDataType: 'object', valueFormatter: (params) => params.value?.name ?? '' },
                { field: 'rank' },
            ],
            rowData: [
                { id: 'a1', team: { name: 'A' }, rank: 1 },
                { id: 'b1', team: { name: 'B' }, rank: 1 },
                { id: 'a2', team: { name: 'A' }, rank: 2 },
                { id: 'b2', team: { name: 'B' }, rank: 2 },
                { id: 'a3', team: { name: 'A' }, rank: 3 },
            ],
            getRowId: (params) => params.data.id,
        });

        api.applyColumnState({
            state: [
                { colId: 'team', sort: 'asc', sortIndex: 0 },
                { colId: 'rank', sort: 'asc', sortIndex: 1 },
            ],
        });
        await asyncSetTimeout(0);

        const ids: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
        expect(ids).toEqual(['a1', 'a2', 'a3', 'b1', 'b2']);
    });

    test('the object comparator of a removed column orders every pair as equal', () => {
        const api = gridMgr.createGrid('object-comparator-removed', {
            columnDefs: [
                { field: 'team', cellDataType: 'object', valueFormatter: (params) => params.value?.name ?? '' },
            ],
            rowData: [{ team: { name: 'A' } }],
        });
        const comparator = api.getColumn('team')!.getColDef().comparator;
        if (typeof comparator !== 'function') {
            throw new Error('the object data type gives the column a comparator');
        }
        const before = comparator({ name: 'B' }, { name: 'A' }, null!, null!, false);

        api.setGridOption('columnDefs', [{ field: 'rank' }]);

        expect([before, comparator({ name: 'B' }, { name: 'A' }, null!, null!, false)]).toEqual([1, 0]);
    });

    beforeAll(() => setupAgTestIds());

    afterEach(() => {
        gridMgr.reset();
    });

    test('the sort-order index badge shows only in a multi-column sort, and never on a column that is not sortable', async () => {
        const api = await gridMgr.createGridAndWait('sort-order-badge', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c', sortable: false }],
            rowData: [{ a: 1, b: 2, c: 3 }],
        });
        await asyncSetTimeout(0);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const sortOrderEl = (colId: string) =>
            getByTestId(gridDiv, agTestIdFor.headerCell(colId)).querySelector('.ag-sort-order');

        // Single-column sort: no ordinal badge (the lone sorted column needs no priority number).
        api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }], defaultState: { sort: null } });
        // The badge stays hidden either way, so gate on the sort actually landing before checking it.
        await waitFor(() => {
            expect(api.getColumnState().find((s) => s.colId === 'a')?.sort).toBe('asc');
            expect(sortOrderEl('a')?.classList.contains('ag-hidden')).toBe(true);
        });

        // Multi-column sort: every sorted column shows its 1-based priority.
        api.applyColumnState({
            state: [
                { colId: 'a', sort: 'asc', sortIndex: 0 },
                { colId: 'b', sort: 'asc', sortIndex: 1 },
                { colId: 'c', sort: 'asc', sortIndex: 2 },
            ],
        });
        await waitFor(() => {
            // column state sorts `c` too, so its badge is hidden by its not being sortable
            expect(api.getColumnState().find((s) => s.colId === 'c')?.sort).toBe('asc');
            expect(sortOrderEl('a')?.classList.contains('ag-hidden')).toBe(false);
            expect(sortOrderEl('a')?.textContent).toBe('1');
            expect(sortOrderEl('b')?.textContent).toBe('2');
        });
        expect(sortOrderEl('c')?.classList.contains('ag-hidden')).toBe(true);
    });

    test.each([
        { name: 'left-aligned LTR', colId: 'a', enableRtl: false, index: '1', icon: 'ag-sort-ascending-icon' },
        { name: 'left-aligned RTL', colId: 'a', enableRtl: true, index: '1', icon: 'ag-sort-ascending-icon' },
        { name: 'right-aligned', colId: 'b', enableRtl: false, index: '2', icon: 'ag-sort-descending-icon' },
    ])('$name header renders the sort index after the sort icon', async ({ colId, enableRtl, index, icon }) => {
        const api = await gridMgr.createGridAndWait('sort-order-position', {
            columnDefs: [
                { field: 'a', sort: 'asc', sortIndex: 0 },
                { field: 'b', type: 'rightAligned', sort: 'desc', sortIndex: 1 },
            ],
            rowData: [{ a: 1, b: 2 }],
            enableRtl,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;

        await waitFor(() => {
            const container = getByTestId(gridDiv, agTestIdFor.headerCell(colId)).querySelector(
                '.ag-sort-indicator-container'
            )!;
            const visible = Array.from(container.children).filter((el) => !el.classList.contains('ag-hidden'));
            expect(visible.map((el) => el.classList.contains(icon) || el.textContent)).toEqual([true, index]);
        });
    });

    const columnDefs = [{ field: 'sport', sortable: false }, { field: 'year' }, { field: 'amount' }, { field: 'day' }];
    const rowData = [
        { sport: 'football', year: 2021, amount: 43, day: 'monday' },
        { sport: 'rugby', year: 2020, amount: 102, day: 'sunday' },
        { sport: 'tennis', year: 2018, amount: 235, day: 'thursday' },
        { sport: 'cricket', year: 2003, amount: 11, day: 'friday' },
        { sport: 'golf', year: 2021, amount: 7, day: 'monday' },
        { sport: 'swimming', year: 2020, amount: 93, day: 'tuesday' },
        { sport: 'rowing', year: 2019, amount: 32, day: 'saturday' },
    ];

    test('Cannot sort when sortable: false', async () => {
        const userSession = userEvent.setup();
        const listener = vitest.fn();

        const api = await gridMgr.createGridAndWait('grid1', {
            columnDefs,
            rowData,
            onSortChanged: listener,
        });

        // wait for test ids to attach
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;

        const header = getByTestId(gridDiv, agTestIdFor.headerCell('sport'));

        await userSession.click(header.querySelector('.ag-header-cell-label')!);
        // No positive signal exists for "sort was never applied" — a non-sortable column's click handler
        // never fires sortChanged, so there is nothing to poll for. Keep the window a sortChanged would land in.
        // eslint-disable-next-line no-restricted-syntax -- window in which a click-triggered sortChanged would have fired, had the column been sortable
        await asyncSetTimeout(1);

        expect(listener).not.toHaveBeenCalled();

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── sport "Sport" width:200 !sortable
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
        `);
    });

    test('GridRows snapshot changes after column sort', async () => {
        const api = gridMgr.createGrid('gridRowsSnapshot', {
            columnDefs,
            rowData,
            getRowId: (params) => params.data?.sport,
        });

        await new GridRows(api, 'initial order').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:football sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:rugby sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:tennis sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:cricket sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:golf sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:swimming sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:rowing sport:"rowing" year:2019 amount:32 day:"saturday"
        `);

        api.applyColumnState({
            state: [{ colId: 'amount', sort: 'desc' }],
        });

        await new GridRows(api, 'amount desc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:tennis sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:rugby sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:swimming sport:"swimming" year:2020 amount:93 day:"tuesday"
            ├── LEAF id:football sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:rowing sport:"rowing" year:2019 amount:32 day:"saturday"
            ├── LEAF id:cricket sport:"cricket" year:2003 amount:11 day:"friday"
            └── LEAF id:golf sport:"golf" year:2021 amount:7 day:"monday"
        `);
    });

    test('sorts numeric values ascending and descending', async () => {
        const api = gridMgr.createGrid('numericSort', {
            columnDefs: [{ field: 'value' }],
            rowData: [
                { id: 'x', value: 17 },
                { id: 'y', value: -4 },
                { id: 'z', value: 9 },
            ],
            getRowId: (params) => params.data?.id,
        });

        await new GridRows(api, 'numeric initial').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:x value:17
            ├── LEAF id:y value:-4
            └── LEAF id:z value:9
        `);

        api.applyColumnState({ state: [{ colId: 'value', sort: 'asc' }] });

        await new GridRows(api, 'numeric asc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:y value:-4
            ├── LEAF id:z value:9
            └── LEAF id:x value:17
        `);

        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });

        await new GridRows(api, 'numeric desc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:x value:17
            ├── LEAF id:z value:9
            └── LEAF id:y value:-4
        `);
    });

    test('sorts bigint values ascending, descending, and absolute', async () => {
        const api = gridMgr.createGrid('bigintSort', {
            columnDefs: [
                {
                    field: 'value',
                    cellDataType: 'bigint',
                    valueFormatter: (params) => (params.value == null ? '' : `${params.value}n`),
                },
            ],
            rowData: [
                { id: 'a', value: 9007199254740993n },
                { id: 'b', value: -5n },
                { id: 'c', value: 10n },
            ],
            getRowId: (params) => params.data?.id,
        });

        await new GridRows(api, 'bigint initial').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:a value:"9007199254740993n"
            ├── LEAF id:b value:"-5n"
            └── LEAF id:c value:"10n"
        `);

        api.applyColumnState({ state: [{ colId: 'value', sort: 'asc' }] });

        await new GridRows(api, 'bigint asc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:b value:"-5n"
            ├── LEAF id:c value:"10n"
            └── LEAF id:a value:"9007199254740993n"
        `);

        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });

        await new GridRows(api, 'bigint desc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:a value:"9007199254740993n"
            ├── LEAF id:c value:"10n"
            └── LEAF id:b value:"-5n"
        `);

        api.applyColumnState({
            state: [{ colId: 'value', sort: 'asc', sortIndex: 0, sortType: 'absolute' }],
        });

        await new GridRows(api, 'bigint absolute asc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:b value:"-5n"
            ├── LEAF id:c value:"10n"
            └── LEAF id:a value:"9007199254740993n"
        `);
    });

    test('accentedSort toggles locale aware ordering', async () => {
        const namesRowData = [
            { id: 'accent-1', name: 'Zorro' },
            { id: 'accent-2', name: 'Álvaro' },
            { id: 'accent-3', name: 'Ana' },
        ];

        const plainApi = gridMgr.createGrid('accented-off', {
            columnDefs: [{ field: 'name' }],
            rowData: namesRowData,
            getRowId: (params) => params.data?.id,
        });

        plainApi.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });

        await new GridRows(plainApi, 'accentedSort false').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:accent-3 name:"Ana"
            ├── LEAF id:accent-1 name:"Zorro"
            └── LEAF id:accent-2 name:"Álvaro"
        `);

        const accentedApi = gridMgr.createGrid('accented-on', {
            columnDefs: [{ field: 'name' }],
            accentedSort: true,
            rowData: namesRowData,
            getRowId: (params) => params.data?.id,
        });

        accentedApi.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });

        await new GridRows(accentedApi, 'accentedSort true').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:accent-2 name:"Álvaro"
            ├── LEAF id:accent-3 name:"Ana"
            └── LEAF id:accent-1 name:"Zorro"
        `);
    });

    test('sort honours custom valueGetter output', async () => {
        const api = gridMgr.createGrid('valueGetterSort', {
            columnDefs: [
                {
                    colId: 'alias',
                    headerName: 'Alias',
                    valueGetter: (params) => {
                        const data = params.data;
                        return data ? `${data.priority}-${data.city}` : '';
                    },
                },
                { field: 'city' },
            ],
            rowData: [
                { id: 'vg-1', city: 'Oslo', priority: 2 },
                { id: 'vg-2', city: 'Berlin', priority: 1 },
                { id: 'vg-3', city: 'Zurich', priority: 3 },
            ],
            getRowId: (params) => params.data?.id,
        });

        api.applyColumnState({ state: [{ colId: 'alias', sort: 'asc' }] });

        await new GridRows(api, 'valueGetter asc').check(`
            ROOT id:ROOT_NODE_ID alias:""
            ├── LEAF id:vg-2 alias:"1-Berlin" city:"Berlin"
            ├── LEAF id:vg-1 alias:"2-Oslo" city:"Oslo"
            └── LEAF id:vg-3 alias:"3-Zurich" city:"Zurich"
        `);

        api.applyColumnState({ state: [{ colId: 'alias', sort: 'desc' }] });

        await new GridRows(api, 'valueGetter desc').check(`
            ROOT id:ROOT_NODE_ID alias:""
            ├── LEAF id:vg-3 alias:"3-Zurich" city:"Zurich"
            ├── LEAF id:vg-1 alias:"2-Oslo" city:"Oslo"
            └── LEAF id:vg-2 alias:"1-Berlin" city:"Berlin"
        `);
    });

    test('custom comparator sorts by string length', async () => {
        const api = gridMgr.createGrid('comparatorSort', {
            columnDefs: [
                {
                    field: 'product',
                    comparator: (a, b) => a.length - b.length || a.localeCompare(b),
                },
            ],
            rowData: [
                { id: 'cmp-1', product: 'Pineapple' },
                { id: 'cmp-2', product: 'Kiwi' },
                { id: 'cmp-3', product: 'Apple' },
            ],
            getRowId: (params) => params.data?.id,
        });

        api.applyColumnState({ state: [{ colId: 'product', sort: 'asc' }] });

        await new GridRows(api, 'comparator asc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:cmp-2 product:"Kiwi"
            ├── LEAF id:cmp-3 product:"Apple"
            └── LEAF id:cmp-1 product:"Pineapple"
        `);

        api.applyColumnState({ state: [{ colId: 'product', sort: 'desc' }] });

        await new GridRows(api, 'comparator desc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:cmp-1 product:"Pineapple"
            ├── LEAF id:cmp-3 product:"Apple"
            └── LEAF id:cmp-2 product:"Kiwi"
        `);
    });

    test('missing values are grouped at sort edges', async () => {
        const api = gridMgr.createGrid('missingSort', {
            columnDefs: [{ field: 'value' }],
            rowData: [
                { id: 'missing-null', value: null },
                { id: 'positive', value: 5 },
                { id: 'negative', value: -7 },
                { id: 'zero', value: 0 },
                { id: 'missing-undefined', value: undefined },
            ],
            getRowId: (params) => params.data?.id,
        });

        api.applyColumnState({ state: [{ colId: 'value', sort: 'asc' }] });

        await new GridRows(api, 'missing asc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:missing-null value:null
            ├── LEAF id:missing-undefined
            ├── LEAF id:negative value:-7
            ├── LEAF id:zero value:0
            └── LEAF id:positive value:5
        `);

        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });

        await new GridRows(api, 'missing desc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:positive value:5
            ├── LEAF id:zero value:0
            ├── LEAF id:negative value:-7
            ├── LEAF id:missing-null value:null
            └── LEAF id:missing-undefined
        `);
    });

    test('absolute sort orders by magnitude', async () => {
        const api = gridMgr.createGrid('absoluteSort', {
            columnDefs: [{ field: 'amount', sortIndex: 0 }],
            rowData: [
                { id: 'abs-a', amount: -20 },
                { id: 'abs-b', amount: 5 },
                { id: 'abs-c', amount: -3 },
                { id: 'abs-d', amount: 1 },
            ],
            getRowId: (params) => params.data?.id,
        });

        api.applyColumnState({ state: [{ colId: 'amount', sort: 'asc', sortType: 'absolute' }] });

        await new GridRows(api, 'absolute asc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:abs-d amount:1
            ├── LEAF id:abs-c amount:-3
            ├── LEAF id:abs-b amount:5
            └── LEAF id:abs-a amount:-20
        `);

        api.applyColumnState({ state: [{ colId: 'amount', sort: 'desc', sortType: 'absolute' }] });

        await new GridRows(api, 'absolute desc').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:abs-a amount:-20
            ├── LEAF id:abs-b amount:5
            ├── LEAF id:abs-c amount:-3
            └── LEAF id:abs-d amount:1
        `);
    });

    test('comparator dictionary selects the entry matching the sort type', async () => {
        const api = gridMgr.createGrid('comparatorDict', {
            columnDefs: [
                {
                    field: 'amount',
                    comparator: {
                        default: (a: number, b: number) => b - a, // reverse signed
                        absolute: (a: number, b: number) => Math.abs(b) - Math.abs(a), // reverse magnitude
                    },
                },
            ],
            rowData: [
                { id: 'c-a', amount: -20 },
                { id: 'c-b', amount: 5 },
                { id: 'c-c', amount: -3 },
            ],
            getRowId: (params) => params.data?.id,
        });

        api.applyColumnState({ state: [{ colId: 'amount', sort: 'asc' }] });
        await new GridRows(api, 'comparator dict: default entry').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:c-b amount:5
            ├── LEAF id:c-c amount:-3
            └── LEAF id:c-a amount:-20
        `);

        api.applyColumnState({ state: [{ colId: 'amount', sort: 'asc', sortType: 'absolute' }] });
        await new GridRows(api, 'comparator dict: absolute entry').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:c-a amount:-20
            ├── LEAF id:c-b amount:5
            └── LEAF id:c-c amount:-3
        `);
    });

    test('a custom header progresses its column through the sorting order, and adds it to the sort with multiSort', async () => {
        const headerParams = new Map<string, IHeaderParams>();
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                headerParams.set(params.column.getColId(), params);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return true;
            }
        }
        const api = gridMgr.createGrid('progressSort', {
            columnDefs: [
                { field: 'a', headerComponent: Header },
                { field: 'b', headerComponent: Header },
            ],
            rowData: [{ a: 1, b: 2 }],
        });
        await waitFor(() => expect(headerParams.size).toBe(2));
        const sorts = () =>
            api
                .getColumnState()
                .filter((state) => state.sort)
                .map(({ colId, sort, sortIndex }) => ({ colId, sort, sortIndex }));
        const [a, b] = [headerParams.get('a')!, headerParams.get('b')!];

        a.progressSort();
        const first = sorts();
        a.progressSort();
        const second = sorts();
        b.progressSort(true);
        const multi = sorts();
        a.progressSort();
        a.progressSort();

        expect({ first, second, multi, single: sorts() }).toEqual({
            first: [{ colId: 'a', sort: 'asc', sortIndex: 0 }],
            second: [{ colId: 'a', sort: 'desc', sortIndex: 0 }],
            multi: [
                { colId: 'a', sort: 'desc', sortIndex: 0 },
                { colId: 'b', sort: 'asc', sortIndex: 1 },
            ],
            single: [{ colId: 'a', sort: 'asc', sortIndex: 0 }],
        });
    });

    test('a sorted column showing a row group in a grid without row grouping marks its header with its own sort, never mixed', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'a', showRowGroup: true }, { field: 'b' }],
            rowData: [{ a: 1, b: 2 }],
        });

        api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });

        const sortClasses = (colId: string) =>
            Array.from(
                getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-cell-label-container`)!
                    .classList
            )
                .filter((cls) => cls.startsWith('ag-header-cell-sorted'))
                .sort();
        await waitFor(() => expect(sortClasses('a')).toContain('ag-header-cell-sorted-asc'));
        expect({ a: sortClasses('a'), b: sortClasses('b') }).toEqual({
            a: ['ag-header-cell-sorted-asc'],
            b: ['ag-header-cell-sorted-none'],
        });
    });

    describe('coupled group sort via row group panel chip', () => {
        const groupGridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, RowGroupingModule, RowGroupingPanelModule, PivotModule],
        });

        afterEach(() => groupGridMgr.reset());

        describe('numbers count the displayed sorts only', () => {
            const rowData = [
                { country: 'Ireland', year: 2000, athlete: 'a', sport: 'x', total: 1 },
                { country: 'Spain', year: 2008, athlete: 'b', sport: 'y', total: 2 },
            ];
            const make = (options: GridOptions, hidden: boolean) =>
                groupGridMgr.createGridAndWait('coupled-group-numbers', {
                    columnDefs: [
                        { field: 'country', rowGroup: true, hide: hidden, sortable: true },
                        { field: 'year', rowGroup: true, hide: hidden, sortable: true },
                        { field: 'athlete', sortable: true },
                        { field: 'sport', sortable: true },
                        { field: 'total', aggFunc: 'sum' },
                    ],
                    autoGroupColumnDef: { headerName: 'Group' },
                    rowData,
                    ...options,
                });
            const headerLabel = (api: GridApi, colId: string) =>
                getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`);
            const clickHeader = (api: GridApi, colId: string, shiftKey = false) =>
                headerLabel(api, colId)!.dispatchEvent(
                    new MouseEvent('click', { shiftKey, bubbles: true, cancelable: true })
                );
            const numbers = (api: GridApi, colIds: string[]) =>
                colIds.map((colId) => {
                    const el = getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-sort-order`);
                    return el && !el.classList.contains('ag-hidden') ? el.textContent : null;
                });
            const groupAscending = (api: GridApi) =>
                waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('asc'));

            test('hidden row groups: one click on Group shows arrows only', async () => {
                const api = await make({}, true);
                clickHeader(api, 'ag-Grid-AutoColumn');
                await groupAscending(api);
                expect(numbers(api, ['ag-Grid-AutoColumn', 'athlete', 'sport'])).toEqual([null, null, null]);
            });

            test('hidden row groups: Group then shift-click Sport shows 1 and 2', async () => {
                const api = await make({}, true);
                clickHeader(api, 'ag-Grid-AutoColumn');
                await groupAscending(api);
                clickHeader(api, 'sport', true);
                await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn', 'sport'])).toEqual(['1', '2']));
            });

            test('visible row groups: one click on Group shows arrows only', async () => {
                const api = await make({}, false);
                clickHeader(api, 'ag-Grid-AutoColumn');
                await groupAscending(api);
                expect(numbers(api, ['ag-Grid-AutoColumn', 'country', 'year'])).toEqual([null, null, null]);
            });

            test('pivot mode: one click on Group shows arrows only', async () => {
                const api = await make({ pivotMode: true }, true);
                clickHeader(api, 'ag-Grid-AutoColumn');
                await groupAscending(api);
                expect(numbers(api, ['ag-Grid-AutoColumn'])).toEqual([null]);
            });

            test('multipleColumns: one click on the Country group column shows arrows only', async () => {
                const api = await make({ groupDisplayType: 'multipleColumns' }, false);
                clickHeader(api, 'ag-Grid-AutoColumn-country');
                await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn-country')!.getSort()).toBe('asc'));
                expect(numbers(api, ['ag-Grid-AutoColumn-country', 'country', 'year'])).toEqual([null, null, null]);
            });

            test('sorted row groups without a sort on the Group column: Group has no number', async () => {
                const api = await groupGridMgr.createGridAndWait('coupled-group-mixed-load', {
                    columnDefs: [
                        { field: 'country', rowGroup: true, sort: 'desc' },
                        { field: 'year', rowGroup: true, sort: 'asc' },
                        { field: 'athlete' },
                    ],
                    autoGroupColumnDef: { headerName: 'Group' },
                    rowData,
                });
                expect(numbers(api, ['ag-Grid-AutoColumn', 'country', 'year'])).toEqual([null, '1', '2']);
            });

            test('hidden sorted source: Group shows its mixed sort numbered beside another sort', async () => {
                const api = await groupGridMgr.createGridAndWait('coupled-group-unsorted-sibling', {
                    columnDefs: [
                        { field: 'country', rowGroup: true, hide: true, sort: 'asc', sortIndex: 0 },
                        { field: 'year', rowGroup: true },
                        { field: 'athlete', sort: 'asc', sortIndex: 1 },
                    ],
                    autoGroupColumnDef: { headerName: 'Group' },
                    rowData,
                });
                expect(numbers(api, ['ag-Grid-AutoColumn', 'athlete'])).toEqual(['1', '2']);
            });

            describe('hidden sorted source shown by several custom group columns', () => {
                const makeCustom = (firstGroupHidden: boolean) =>
                    groupGridMgr.createGridAndWait('custom-group-cols-numbers', {
                        groupDisplayType: 'custom',
                        columnDefs: [
                            { field: 'country', rowGroup: true, hide: true, sort: 'asc', sortIndex: 0 },
                            { colId: 'group1', showRowGroup: 'country', hide: firstGroupHidden },
                            { colId: 'group2', showRowGroup: 'country' },
                            { field: 'athlete', sort: 'asc', sortIndex: 1 },
                        ],
                        rowData,
                    });

                test('each visible group column is numbered', async () => {
                    const api = await makeCustom(false);
                    expect(numbers(api, ['group1', 'group2', 'athlete'])).toEqual(['1', '2', '3']);
                });

                test('the group column left visible is numbered when the first is hidden', async () => {
                    const api = await makeCustom(true);
                    expect(numbers(api, ['group2', 'athlete'])).toEqual(['1', '2']);
                });
            });

            describe('hiding and showing a sorted column renumbers the others', () => {
                const makeSorted = (athleteHidden: boolean) =>
                    groupGridMgr.createGridAndWait('sorted-visibility-numbers', {
                        columnDefs: [
                            { field: 'athlete', hide: athleteHidden, sort: 'asc', sortIndex: 0 },
                            { field: 'sport', sort: 'asc', sortIndex: 1 },
                        ],
                        rowData,
                    });

                test('hide via setColumnsVisible', async () => {
                    const api = await makeSorted(false);
                    expect(numbers(api, ['athlete', 'sport'])).toEqual(['1', '2']);
                    api.setColumnsVisible(['athlete'], false);
                    await waitFor(() => expect(numbers(api, ['sport'])).toEqual([null]));
                });

                test('show via setColumnsVisible', async () => {
                    const api = await makeSorted(true);
                    expect(numbers(api, ['sport'])).toEqual([null]);
                    api.setColumnsVisible(['athlete'], true);
                    await waitFor(() => expect(numbers(api, ['athlete', 'sport'])).toEqual(['1', '2']));
                });

                test('hide via applyColumnState', async () => {
                    const api = await makeSorted(false);
                    api.applyColumnState({ state: [{ colId: 'athlete', hide: true }] });
                    await waitFor(() => expect(numbers(api, ['sport'])).toEqual([null]));
                });
            });
        });

        describe('each sorted column shows its own sort-order number', () => {
            const createGrid = () =>
                groupGridMgr.createGridAndWait('coupled-group-unique-numbers', {
                    columnDefs: [
                        { field: 'country', rowGroup: true, sortable: true },
                        { field: 'year', rowGroup: true, sortable: true },
                        { field: 'athlete', sortable: true },
                        { field: 'total', sortable: true },
                    ],
                    autoGroupColumnDef: { headerName: 'Group' },
                    rowGroupPanelShow: 'always',
                    rowData: [
                        { country: 'Ireland', year: 2000, athlete: 'a', total: 1 },
                        { country: 'Spain', year: 2008, athlete: 'b', total: 2 },
                    ],
                });
            const orderOf = (api: GridApi, colId: string) => {
                const el = getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-sort-order`);
                return el && !el.classList.contains('ag-hidden') ? el.textContent : null;
            };
            const orders = (api: GridApi) =>
                ['country', 'year', 'ag-Grid-AutoColumn', 'total', 'athlete'].map((id) => orderOf(api, id) ?? null);
            const shiftClick = (el: Element | null) =>
                el!.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true, cancelable: true }));
            const headerLabel = (api: GridApi, colId: string) =>
                getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`);
            const chip = (api: GridApi, index: number) =>
                getGridElement(api)!.querySelectorAll('.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell')[
                    index
                ];

            test('applyColumnState', async () => {
                const api = await createGrid();
                api.applyColumnState({
                    state: [
                        { colId: 'country', sort: 'asc', sortIndex: 0 },
                        { colId: 'year', sort: 'asc', sortIndex: 1 },
                        { colId: 'ag-Grid-AutoColumn', sort: 'asc', sortIndex: 2 },
                        { colId: 'total', sort: 'desc', sortIndex: 3 },
                        { colId: 'athlete', sort: 'asc', sortIndex: 4 },
                    ],
                });
                await waitFor(() => expect(orders(api)).toEqual(['1', '2', '3', '4', '5']));
            });

            test('shift-clicking the headers', async () => {
                const api = await createGrid();
                await userEvent.click(headerLabel(api, 'total') as HTMLElement);
                shiftClick(headerLabel(api, 'athlete'));
                shiftClick(headerLabel(api, 'ag-Grid-AutoColumn'));
                await waitFor(() => expect(orders(api)).toEqual(['3', '4', '5', '1', '2']));
            });

            test('shift-clicking the row group chips', async () => {
                const api = await createGrid();
                await userEvent.click(headerLabel(api, 'total') as HTMLElement);
                shiftClick(chip(api, 0));
                shiftClick(chip(api, 1));
                await waitFor(() => expect(orders(api)).toEqual(['2', '3', '4', '1', null]));
            });
        });

        test('clearing the group column sort via the country chip clears its sort-order badge', async () => {
            const api = await groupGridMgr.createGridAndWait('coupled-group-chip-sort', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true, sortable: true },
                    { field: 'year', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowGroupPanelShow: 'always',
                rowData: [
                    { country: 'Ireland', year: 2000 },
                    { country: 'Ireland', year: 2004 },
                    { country: 'Spain', year: 2008 },
                ],
            });
            await asyncSetTimeout(0);

            const gridDiv = getGridElement(api)! as HTMLElement;
            const groupSortOrderEl = () =>
                gridDiv.querySelector('.ag-header-cell[col-id="ag-Grid-AutoColumn"] .ag-sort-order');
            const groupHeaderLabel = () =>
                gridDiv.querySelector(
                    '.ag-header-cell[col-id="ag-Grid-AutoColumn"] .ag-header-cell-label'
                ) as HTMLElement;
            const countryChip = () => {
                const chip = gridDiv.querySelector(
                    '.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell'
                ) as HTMLElement | null;
                if (!chip) {
                    throw new Error('country chip not found in the row group panel');
                }
                return chip;
            };
            const shiftClick = (el: HTMLElement) =>
                el.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true, cancelable: true }));
            const shown = (el: Element | null | undefined) => !!el && !el.classList.contains('ag-hidden');
            const groupArrowShown = () => {
                const header = gridDiv.querySelector('.ag-header-cell[col-id="ag-Grid-AutoColumn"]');
                return (
                    shown(header?.querySelector('.ag-sort-ascending-icon')) ||
                    shown(header?.querySelector('.ag-sort-descending-icon')) ||
                    shown(header?.querySelector('.ag-sort-mixed-icon'))
                );
            };
            const yearSort = () => api.getColumnState().find((s) => s.colId === 'year')?.sort ?? null;

            // Sort year (single), then shift-add the group column via its header → multi-sort; the group
            // column joins the sort and shows an ordinal badge + a sort arrow.
            api.applyColumnState({ state: [{ colId: 'year', sort: 'asc' }], defaultState: { sort: null } });
            shiftClick(groupHeaderLabel());
            await waitFor(() => {
                expect(shown(groupSortOrderEl())).toBe(true);
                expect(groupSortOrderEl()?.textContent).toMatch(/^\d+$/);
                expect(groupArrowShown()).toBe(true);
            });

            // Shift-click the country chip once: cycles the group column's sort asc → desc; still sorted, still badged.
            shiftClick(countryChip());
            // Gate on the group column's own sort direction flipping (asc → desc) — the badge/arrow assertions
            // below stay unchanged either side of this click, so they can't prove the click landed on their own.
            await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('desc'));
            expect(shown(groupSortOrderEl())).toBe(true);
            expect(groupSortOrderEl()?.textContent).toMatch(/^\d+$/);

            // Shift-click again: cycles desc → none. With the group column's sort cleared, its header must show
            // neither the sort-order index badge (AC1) nor a sort arrow (AC2), while year stays sorted.
            shiftClick(countryChip());
            await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBeFalsy());
            expect(shown(groupSortOrderEl())).toBe(false);
            expect(groupArrowShown()).toBe(false);
            expect(yearSort()).toBe('asc');
        });

        test('single-sort clearing one source chip leaves no stale group sort when a sibling source was still sorted', async () => {
            const api = await groupGridMgr.createGridAndWait('coupled-multi-source-chip-clear', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true, sortable: true },
                    { field: 'sport', rowGroup: true, hide: true, sortable: true },
                    { field: 'year', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowGroupPanelShow: 'always',
                rowData: [
                    { country: 'Ireland', sport: 'Rowing', year: 2000 },
                    { country: 'Spain', sport: 'Swimming', year: 2004 },
                ],
            });
            await asyncSetTimeout(0);

            const gridDiv = getGridElement(api)! as HTMLElement;
            const groupHeaderLabel = () =>
                gridDiv.querySelector(
                    '.ag-header-cell[col-id="ag-Grid-AutoColumn"] .ag-header-cell-label'
                ) as HTMLElement;
            const chipByText = (re: RegExp) => {
                const chips = Array.from(
                    gridDiv.querySelectorAll('.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell')
                ) as HTMLElement[];
                const chip = chips.find((c) => re.test(c.textContent ?? ''));
                if (!chip) {
                    throw new Error(`row group panel chip matching ${re} not found`);
                }
                return chip;
            };
            const click = (el: HTMLElement) =>
                el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            const groupCol = () => api.getColumn('ag-Grid-AutoColumn')!;

            // Single-sort the coupled group column to 'desc' via its header (two clicks). Both source
            // columns (country, sport) and the display column end up sorted 'desc'.
            click(groupHeaderLabel());
            await waitFor(() => expect(groupCol().getSort()).toBe('asc'));
            click(groupHeaderLabel());
            await waitFor(() => expect(groupCol().getSort()).toBe('desc'));
            expect(api.getColumn('country')!.getSort()).toBe('desc');
            expect(api.getColumn('sport')!.getSort()).toBe('desc');

            // Single-click the country chip: cycles country 'desc' → none. In single-sort mode this also
            // clears the still-sorted sibling 'sport'. With every source now unsorted, the group column
            // must not read the about-to-be-cleared 'sport' sort — its own sort/index must clear too.
            click(chipByText(/country/i));
            await waitFor(() => expect(api.getColumn('country')!.getSort()).toBeFalsy());
            expect(api.getColumn('sport')!.getSort()).toBeFalsy();
            expect(groupCol().getSort()).toBeFalsy();
            expect(groupCol().getSortIndex()).toBeFalsy();
        });

        test('multi-sort clearing one source chip leaves the group column sorted while a sibling source stays sorted', async () => {
            const api = await groupGridMgr.createGridAndWait('coupled-multi-source-chip-multi-sort', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true, sortable: true },
                    { field: 'sport', rowGroup: true, hide: true, sortable: true },
                    { field: 'year', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowGroupPanelShow: 'always',
                rowData: [
                    { country: 'Ireland', sport: 'Rowing', year: 2000 },
                    { country: 'Spain', sport: 'Swimming', year: 2004 },
                ],
            });
            await asyncSetTimeout(0);

            const gridDiv = getGridElement(api)! as HTMLElement;
            const chipByText = (re: RegExp) => {
                const chips = Array.from(
                    gridDiv.querySelectorAll('.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell')
                ) as HTMLElement[];
                const chip = chips.find((c) => re.test(c.textContent ?? ''));
                if (!chip) {
                    throw new Error(`row group panel chip matching ${re} not found`);
                }
                return chip;
            };
            const shiftClick = (el: HTMLElement) =>
                el.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true, cancelable: true }));
            const groupCol = () => api.getColumn('ag-Grid-AutoColumn')!;

            // Multi-sort both group sources via their chips: country asc, then sport asc (shift-add). Both
            // sources and the coupled display column are sorted.
            shiftClick(chipByText(/country/i));
            await waitFor(() => expect(api.getColumn('country')!.getSort()).toBe('asc'));
            shiftClick(chipByText(/sport/i));
            await waitFor(() => expect(api.getColumn('sport')!.getSort()).toBe('asc'));
            expect(groupCol().getSort()).toBe('asc');

            // Shift-click the country chip twice: cycles country asc → desc → none, clearing only that source
            // (multi-sort leaves siblings alone). country is the FIRST source, so the display column must skip
            // it and read the still-sorted sport sibling — staying sorted rather than clearing.
            shiftClick(chipByText(/country/i));
            await waitFor(() => expect(api.getColumn('country')!.getSort()).toBe('desc'));
            shiftClick(chipByText(/country/i));
            await waitFor(() => expect(api.getColumn('country')!.getSort()).toBeFalsy());
            expect(api.getColumn('sport')!.getSort()).toBe('asc');
            expect(groupCol().getSort()).toBe('asc');
        });
    });

    describe('mixed sort icon of the auto group column', () => {
        const groupGridMgr = new TestGridsManager({
            modules: [ClientSideRowModelModule, RowGroupingModule, TreeDataModule],
        });
        afterEach(() => groupGridMgr.reset());

        const reversed = (valueA: string, valueB: string) => {
            if (valueA === valueB) {
                return 0;
            }
            return valueA < valueB ? 1 : -1;
        };
        const createGrid = (treeData: boolean, autoGroupColumnDef?: AutoGroupColumnDef) =>
            groupGridMgr.createGridAndWait('mixed-icon', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'sport', rowGroup: true, hide: true },
                ],
                treeData,
                autoGroupColumnDef,
                getDataPath: (data) => data.path,
                rowData: [
                    { country: 'B', sport: 'x', path: ['B'] },
                    { country: 'A', sport: 'y', path: ['A'] },
                ],
            });
        const sortCountryAscSportDesc = (api: GridApi) =>
            api.applyColumnState({
                state: [
                    { colId: 'country', sort: 'asc' },
                    { colId: 'sport', sort: 'desc' },
                ],
            });
        const mixedIcon = (api: GridApi) =>
            TestGridsManager.getHTMLElement(api)!.querySelector(
                '.ag-header-cell[col-id="ag-Grid-AutoColumn"] .ag-sort-mixed-icon'
            );
        const mixedIconShown = (api: GridApi) => {
            const icon = mixedIcon(api);
            return !!icon && !icon.classList.contains('ag-hidden');
        };
        const sortOf = (api: GridApi, colId: string) =>
            api.getColumnState().find((state) => state.colId === colId)?.sort;

        test('shows while coupled row group columns are sorted in different directions, and not once sorting is decoupled or the grid has treeData', async () => {
            const api = await createGrid(false);
            expect(mixedIcon(api)).not.toBeNull();
            expect(mixedIconShown(api)).toBe(false);

            sortCountryAscSportDesc(api);
            await waitFor(() =>
                expect({
                    country: sortOf(api, 'country'),
                    sport: sortOf(api, 'sport'),
                    mixed: mixedIconShown(api),
                }).toEqual({ country: 'asc', sport: 'desc', mixed: true })
            );

            api.setGridOption('autoGroupColumnDef', { comparator: reversed });
            await waitFor(() => expect(mixedIconShown(api)).toBe(false));
            expect({ country: sortOf(api, 'country'), sport: sortOf(api, 'sport') }).toEqual({
                country: 'asc',
                sport: 'desc',
            });
            groupGridMgr.reset();

            const tree = await createGrid(true);
            sortCountryAscSportDesc(tree);
            await waitFor(() =>
                expect({ country: sortOf(tree, 'country'), sport: sortOf(tree, 'sport') }).toEqual({
                    country: 'asc',
                    sport: 'desc',
                })
            );
            await asyncSetTimeout(0);
            expect(mixedIconShown(tree)).toBe(false);
        });

        test('shows once the auto group column has no custom comparator any more, coupling its sort to the row group columns again', async () => {
            const api = await createGrid(false, { comparator: reversed });
            expect(mixedIcon(api)).not.toBeNull();
            expect(mixedIconShown(api)).toBe(false);

            api.setGridOption('autoGroupColumnDef', {});
            await asyncSetTimeout(0);
            expect(mixedIcon(api)).not.toBeNull();
            expect(mixedIconShown(api)).toBe(false);

            sortCountryAscSportDesc(api);
            await waitFor(() =>
                expect({
                    country: sortOf(api, 'country'),
                    sport: sortOf(api, 'sport'),
                    mixed: mixedIconShown(api),
                }).toEqual({ country: 'asc', sport: 'desc', mixed: true })
            );
        });
    });

    describe('group order follows the autoGroupColumnDef comparator set at runtime', () => {
        const groupGridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });
        afterEach(() => groupGridMgr.reset());

        const reversed = (valueA: string, valueB: string) => {
            if (valueA === valueB) {
                return 0;
            }
            return valueA < valueB ? 1 : -1;
        };
        const groupKeys = (api: GridApi) => {
            const keys: (string | null | undefined)[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (node.group) {
                    keys.push(node.key);
                }
            });
            return keys;
        };

        test.each(['groupRows', 'custom'] as const)(
            'groupDisplayType %s: adding or removing the comparator gives the order of a grid created with that option',
            async (groupDisplayType) => {
                const create = (autoGroupColumnDef: AutoGroupColumnDef | undefined) =>
                    groupGridMgr.createGridAndWait('group-order', {
                        columnDefs: [
                            { field: 'country', rowGroup: true, hide: true },
                            ...(groupDisplayType === 'custom'
                                ? [{ colId: 'grp', showRowGroup: 'country', cellRenderer: 'agGroupCellRenderer' }]
                                : []),
                            { field: 'athlete' },
                        ],
                        groupDisplayType,
                        autoGroupColumnDef,
                        rowData: [
                            { country: 'B', athlete: 'x' },
                            { country: 'A', athlete: 'y' },
                            { country: 'C', athlete: 'z' },
                        ],
                    });
                const sortCountryDesc = async (api: GridApi) => {
                    api.applyColumnState({ state: [{ colId: 'country', sort: 'desc' }] });
                    await asyncSetTimeout(0);
                    return groupKeys(api);
                };
                const settled = async (api: GridApi) => {
                    await asyncSetTimeout(0);
                    return groupKeys(api);
                };

                const freshWithout = await sortCountryDesc(await create({}));
                groupGridMgr.reset();
                const freshWith = await sortCountryDesc(await create({ comparator: reversed }));
                groupGridMgr.reset();

                // country desc without a comparator is C, B, A; the reversing comparator must change it
                expect(freshWithout).toEqual(['C', 'B', 'A']);
                expect(freshWith).not.toEqual(freshWithout);

                const api = await create({ comparator: reversed });
                expect(await sortCountryDesc(api)).toEqual(freshWith);

                api.setGridOption('autoGroupColumnDef', {});
                expect(await settled(api)).toEqual(freshWithout);

                api.setGridOption('autoGroupColumnDef', { comparator: reversed });
                expect(await settled(api)).toEqual(freshWith);
            }
        );
    });

    test('a hidden column owning sortIndex 0 leaves the displayed sort indices valid', async () => {
        const api = gridMgr.createGrid('hidden-sort-index', {
            columnDefs: [
                { field: 'a', hide: true, sort: 'asc', sortIndex: 0 },
                { field: 'b', sort: 'asc', sortIndex: 1 },
                { field: 'c', sort: 'asc', sortIndex: 2 },
            ],
            rowData: [{ a: 1, b: 1, c: 1 }],
        });
        await new GridColumns(api, 'hidden sort index').checkColumns(`
            CENTER
            ├── b "B" width:200 sort:asc sortIndex:1
            └── c "C" width:200 sort:asc sortIndex:2
        `);
        expect(api.getColumn('a')!.getSortIndex()).toBe(0);
    });

    describe('with the Infinite Row Model', () => {
        const infiniteMgr = new TestGridsManager({ modules: [InfiniteRowModelModule] });
        afterEach(() => infiniteMgr.reset());

        test('a sort change, by the API or a header click, reloads the rows from the datasource with the new sort model', async () => {
            const rows = [
                { id: 'a', v: 2 },
                { id: 'b', v: 1 },
                { id: 'c', v: 3 },
            ];
            const sortModels: SortModelItem[][] = [];
            const api = infiniteMgr.createGrid('infinite-sort', {
                columnDefs: [{ field: 'v' }],
                rowModelType: 'infinite',
                getRowId: (params) => params.data.id,
                datasource: {
                    getRows: (params: IGetRowsParams) => {
                        sortModels.push(params.sortModel);
                        const sort = params.sortModel[0]?.sort;
                        const sign = sort === 'desc' ? -1 : 1;
                        const sorted = sort ? [...rows].sort((x, y) => sign * (x.v - y.v)) : rows;
                        params.successCallback(sorted.slice(params.startRow, params.endRow), sorted.length);
                    },
                },
            });
            const displayedIds = () => {
                const ids: (string | undefined)[] = [];
                api.forEachNode((node) => ids.push(node.data?.id));
                return ids;
            };

            await waitFor(() => expect(displayedIds()).toEqual(['a', 'b', 'c']));

            api.applyColumnState({ state: [{ colId: 'v', sort: 'asc' }] });
            await waitFor(() => expect(displayedIds()).toEqual(['b', 'a', 'c']));

            const gridDiv = getGridElement(api);
            if (!(gridDiv instanceof HTMLElement)) {
                throw new Error('the grid has no element');
            }
            const header = await waitFor(() => getByTestId(gridDiv, agTestIdFor.headerCell('v')));
            await userEvent.setup().click(header.querySelector('.ag-header-cell-label')!);
            await waitFor(() => expect(displayedIds()).toEqual(['c', 'a', 'b']));

            expect(sortModels).toEqual([
                [],
                [{ colId: 'v', sort: 'asc', type: 'default' }],
                [{ colId: 'v', sort: 'desc', type: 'default' }],
            ]);
        });

        test('a string comparator change on a sorted grid requests no rows, the next sort change does', async () => {
            const rows = [
                { id: 'a', v: 'é' },
                { id: 'b', v: 'e' },
            ];
            const sortModels: SortModelItem[][] = [];
            const api = infiniteMgr.createGrid('infinite-sort-comparators', {
                columnDefs: [{ field: 'v', sort: 'asc' }],
                rowModelType: 'infinite',
                getRowId: (params) => params.data.id,
                datasource: {
                    getRows: (params: IGetRowsParams) => {
                        sortModels.push(params.sortModel);
                        params.successCallback(rows.slice(params.startRow, params.endRow), rows.length);
                    },
                },
            });
            await waitFor(() => expect(sortModels.length).toBe(1));

            // the datasource sorts: a comparator the grid would sort loaded rows with changes nothing it is asked
            api.setGridOption('accentedSort', true);
            api.applyColumnState({ state: [{ colId: 'v', sort: 'desc' }] });
            await waitFor(() => expect(sortModels.length).toBe(2));

            expect(sortModels).toEqual([
                [{ colId: 'v', sort: 'asc', type: 'default' }],
                [{ colId: 'v', sort: 'desc', type: 'default' }],
            ]);
        });

        test('new column definitions that change the sort model, by a colDef sort or by dropping the sorted column, reload the rows from the datasource with the new sort model', async () => {
            const rows = [
                { id: 'a', v: 2 },
                { id: 'b', v: 1 },
                { id: 'c', v: 3 },
            ];
            const sortModels: SortModelItem[][] = [];
            const api = infiniteMgr.createGrid('infinite-sort-col-defs', {
                columnDefs: [{ field: 'v' }],
                rowModelType: 'infinite',
                getRowId: (params) => params.data.id,
                datasource: {
                    getRows: (params: IGetRowsParams) => {
                        sortModels.push(params.sortModel);
                        const sort = params.sortModel[0]?.sort;
                        const sign = sort === 'desc' ? -1 : 1;
                        const sorted = sort ? [...rows].sort((x, y) => sign * (x.v - y.v)) : rows;
                        params.successCallback(sorted.slice(params.startRow, params.endRow), sorted.length);
                    },
                },
            });
            const displayedIds = () => {
                const ids: (string | undefined)[] = [];
                api.forEachNode((node) => ids.push(node.data?.id));
                return ids;
            };

            await waitFor(() => expect(displayedIds()).toEqual(['a', 'b', 'c']));

            api.setGridOption('columnDefs', [{ field: 'v', sort: 'asc' }]);
            await waitFor(() => expect(displayedIds()).toEqual(['b', 'a', 'c']));

            api.setGridOption('columnDefs', [{ field: 'id' }]);
            await waitFor(() => expect(displayedIds()).toEqual(['a', 'b', 'c']));

            expect(sortModels).toEqual([[], [{ colId: 'v', sort: 'asc', type: 'default' }], []]);
        });
    });
});
