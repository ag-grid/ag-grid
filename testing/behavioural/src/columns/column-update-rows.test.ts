import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type {
    ColDef,
    Column,
    GetRowIdParams,
    GridApi,
    GridOptions,
    ICellRendererParams,
    KeyCreatorParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    GridStateModule,
    TextFilterModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import { AllEnterpriseModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

import type { AnyEventApi } from './column-update-events-helpers';
import { EVERYTHING_CHANGED_DEPRECATED, captureWarnings } from './column-update-events-helpers';

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

describe('the rows a column update refreshes', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, RowGroupingModule, PivotModule, TextFilterModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const rowData = [
        { id: '1', country: 'Ireland', sport: 'Rowing', gold: 1 },
        { id: '2', country: 'Ireland', sport: 'Boxing', gold: 3 },
        { id: '3', country: 'France', sport: 'Rowing', gold: 2 },
    ];

    function countRefreshes(api: GridApi): () => number {
        let refreshes = 0;
        api.addEventListener('modelUpdated', () => ++refreshes);
        return () => refreshes;
    }

    test('an options change of rowData and a header option loads the rows once', async () => {
        const events: string[] = [];
        const api = gridsManager.createGrid('headerOptionAndRows', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ id: '1', value: 1 }],
            onRowDataUpdated: () => events.push('rowDataUpdated'),
            onModelUpdated: () => events.push('modelUpdated'),
        });
        await waitFor(() => expect(events).toContain('modelUpdated'));
        await asyncSetTimeout(0);
        events.length = 0;

        api.updateGridOptions({
            suppressMenuHide: true,
            rowData: [
                { id: '1', value: 2 },
                { id: '2', value: 3 },
            ],
        });
        await waitFor(() => expect(events).toContain('modelUpdated'));
        await asyncSetTimeout(0);

        expect(events.sort()).toEqual(['modelUpdated', 'rowDataUpdated']);
    });

    test('new column definitions that group and sort the rows refresh them once', async () => {
        const api = gridsManager.createGrid('groupAndSort', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'gold' }],
            rowData,
            getRowId: ({ data }) => data.id,
        });
        await asyncSetTimeout(0);
        const refreshes = countRefreshes(api);

        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'sport' },
            { field: 'gold', sort: 'desc' },
        ]);
        await asyncSetTimeout(0);

        expect(refreshes()).toBe(1);
        await new GridRows(api, 'grouped and sorted').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF hidden id:2 country:"Ireland" sport:"Boxing" gold:3
            │ └── LEAF hidden id:1 country:"Ireland" sport:"Rowing" gold:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF hidden id:3 country:"France" sport:"Rowing" gold:2
        `);
    });

    test('a filtered pivot result column that is replaced lets its rows back and draws no cell once gone', async () => {
        const drawn: string[] = [];
        const cellRenderer = (params: ICellRendererParams) => {
            drawn.push(params.column!.getColId());
            return String(params.value ?? '');
        };
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData,
            pivotMode: true,
        });
        api.setPivotResultColumns([{ colId: 'r1', field: 'gold', filter: 'agTextColumnFilter', cellRenderer }]);
        await asyncSetTimeout(0);
        const unfiltered = api.getDisplayedRowCount();
        expect(unfiltered).toBe(2);
        api.setFilterModel({ r1: { filterType: 'text', type: 'equals', filter: 'none' } });
        await asyncSetTimeout(0);
        expect(api.getDisplayedRowCount()).toBe(0);
        drawn.length = 0;

        api.setPivotResultColumns([{ colId: 'r2', field: 'gold', cellRenderer }]);
        await waitFor(() => expect(drawn).toContain('r2'));

        expect({ model: api.getFilterModel(), rows: api.getDisplayedRowCount(), drawn: [...new Set(drawn)] }).toEqual({
            model: {},
            rows: unfiltered,
            drawn: ['r2'],
        });
    });

    test('a filter on a column the update removes, as it groups the rows, lets its rows back in the same refresh', async () => {
        const api = gridsManager.createGrid('filterRemoved', {
            columnDefs: [{ field: 'country' }, { field: 'sport', filter: 'agTextColumnFilter' }, { field: 'gold' }],
            rowData,
            getRowId: ({ data }) => data.id,
        });
        api.setFilterModel({ sport: { filterType: 'text', type: 'equals', filter: 'Rowing' } });
        await asyncSetTimeout(0);
        expect(api.getDisplayedRowCount()).toBe(2);
        const refreshes = countRefreshes(api);
        let filterChanges = 0;
        api.addEventListener('filterChanged', () => ++filterChanges);

        api.setGridOption('columnDefs', [{ field: 'country', rowGroup: true, hide: true }, { field: 'gold' }]);
        // releasing the removed column's filter does not refresh the rows a second time
        await waitFor(() => expect(filterChanges).toBe(1));

        expect(refreshes()).toBe(1);
        await new GridRows(api, 'filter released and grouped').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF hidden id:1 country:"Ireland" gold:1
            │ └── LEAF hidden id:2 country:"Ireland" gold:3
            └─┬ LEAF_GROUP collapsed id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF hidden id:3 country:"France" gold:2
        `);
    });

    test('a transaction a data type matcher applies during a columnDefs update shows its row, grouped by the new columns', async () => {
        let onMatch: (() => void) | null = null;
        const api = gridsManager.createGrid('matcherTransaction', {
            columnDefs: [{ field: 'sport' }],
            rowData,
            getRowId: (params) => params.data.id,
            dataTypeDefinitions: {
                mine: {
                    baseDataType: 'text',
                    extendsDataType: 'text',
                    dataTypeMatcher: (value) => {
                        const run = onMatch;
                        onMatch = null;
                        run?.();
                        return value === 'never';
                    },
                },
            },
        });
        await asyncSetTimeout(0);

        onMatch = () => api.applyTransaction({ add: [{ id: '4', country: 'Spain', sport: 'Sailing', gold: 0 }] });
        api.setGridOption('columnDefs', [{ field: 'country', rowGroup: true, hide: true }, { field: 'sport' }]);

        expect(onMatch).toBeNull();
        expect(api.getRowNode('4')!.data.sport).toBe('Sailing');
        const displayedGroups: (string | null | undefined)[] = [];
        for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
            displayedGroups.push(api.getDisplayedRowAtIndex(i)!.key);
        }
        expect({ groups: displayedGroups, columns: api.getAllGridColumns().map((col) => col.getColId()) }).toEqual({
            groups: ['Ireland', 'France', 'Spain'],
            columns: ['ag-Grid-AutoColumn', 'country', 'sport'],
        });

        await asyncSetTimeout(0);
    });

    test('one applyColumnState grouping a column and aggregating another refreshes the rows once, grouped and aggregated', async () => {
        const api = gridsManager.createGrid('groupAndAggregate', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'gold' }],
            rowData,
            getRowId: (params) => params.data.id,
        });
        await asyncSetTimeout(0);
        const refreshes = countRefreshes(api);

        api.applyColumnState({
            state: [
                { colId: 'country', rowGroup: true, hide: true },
                { colId: 'gold', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(refreshes()).toBe(1), { timeout: 300 });
        await asyncSetTimeout(0);

        expect(refreshes()).toBe(1);
        await new GridRows(api, 'grouped and aggregated').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland" gold:4
            │ ├── LEAF hidden id:1 country:"Ireland" sport:"Rowing" gold:1
            │ └── LEAF hidden id:2 country:"Ireland" sport:"Boxing" gold:3
            └─┬ LEAF_GROUP collapsed id:row-group-country-France ag-Grid-AutoColumn:"France" gold:2
            · └── LEAF hidden id:3 country:"France" sport:"Rowing" gold:2
        `);
    });

    test('a columnDefs update reversing the pivot sort reverses the pivot result columns, refreshing the rows once', async () => {
        const { order, displayed } = await reversePivotSort((api) =>
            api.setGridOption('columnDefs', pivotColumnDefs({ field: 'year', pivot: true, pivotSort: 'desc' }))
        );

        expect({ refreshes: order.filter((type) => type === 'modelUpdated').length, displayed }).toEqual({
            refreshes: 1,
            displayed: ['2012', '2008', '2004', '2000'],
        });
    });

    test('one applyColumnState aggregating a column and sorting by it on a grouped grid refreshes the rows once, animated when rows animate, groups ordered by their sum', async () => {
        const groupedRowData = [
            { id: '1', country: 'Ireland', sport: 'Rowing', gold: 1 },
            { id: '2', country: 'Ireland', sport: 'Boxing', gold: 2 },
            { id: '3', country: 'France', sport: 'Rowing', gold: 5 },
        ];
        const api = gridsManager.createGrid('animatedAggregateAndSort', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'sport' }, { field: 'gold' }],
            rowData: groupedRowData,
            getRowId: (params) => params.data.id,
            animateRows: true,
            ensureDomOrder: false, // the harness enforces the DOM order, which turns row animation off
        });
        await asyncSetTimeout(0);
        const animated: (boolean | undefined)[] = [];
        api.addEventListener('modelUpdated', (event) => animated.push(event.animate));

        api.applyColumnState({
            state: [{ colId: 'gold', aggFunc: 'sum', sort: 'desc' }],
        });
        await waitFor(() => expect(animated).toHaveLength(1), { timeout: 300 });
        await asyncSetTimeout(0);

        expect(animated).toEqual([true]);
        await new GridRows(api, 'aggregated and sorted').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-country-France ag-Grid-AutoColumn:"France" gold:5
            │ └── LEAF hidden id:3 country:"France" sport:"Rowing" gold:5
            └─┬ LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland" gold:3
            · ├── LEAF hidden id:2 country:"Ireland" sport:"Boxing" gold:2
            · └── LEAF hidden id:1 country:"Ireland" sport:"Rowing" gold:1
        `);
    });

    test('a columnDefs update that replaces the rows (a new aggregation or pivot column) refreshes them once without animation, one that keeps them animates', async () => {
        const medalRows = [
            { country: 'Ireland', year: '2000', gold: 1 },
            { country: 'Ireland', year: '2004', gold: 3 },
            { country: 'France', year: '2000', gold: 4 },
        ];
        const groupedDefs = (aggFunc: 'sum' | 'max', goldSort?: 'desc'): ColDef[] => [
            { field: 'country', rowGroup: true },
            { field: 'year' },
            { field: 'gold', aggFunc, ...(goldSort && { sort: goldSort }) },
        ];

        /** Runs one columnDefs update on a settled grid and returns every modelUpdated flag pair it raised. */
        async function recordUpdate(options: GridOptions, next: ColDef[], prepare?: (api: GridApi) => Promise<void>) {
            const api = gridsManager.createGrid('replacedRows', {
                rowData: medalRows,
                animateRows: true,
                ensureDomOrder: false, // the harness enforces the DOM order, which turns row animation off
                ...options,
            });
            await asyncSetTimeout(0);
            await prepare?.(api);
            const refreshes: { keepRenderedRows: boolean | undefined; animate: boolean | undefined }[] = [];
            api.addEventListener('modelUpdated', (event) =>
                refreshes.push({ keepRenderedRows: event.keepRenderedRows, animate: event.animate })
            );

            api.setGridOption('columnDefs', next);
            await waitFor(() => expect(refreshes).toHaveLength(1), { timeout: 300 });
            await asyncSetTimeout(0);
            return { api, refreshes };
        }

        const keepsRows = await recordUpdate({ columnDefs: groupedDefs('sum') }, [
            ...groupedDefs('sum'),
            { field: 'total', valueGetter: (params) => params.data?.gold },
        ]);
        gridsManager.reset();

        const newAggregation = await recordUpdate({ columnDefs: groupedDefs('sum') }, groupedDefs('max'));
        const maxByCountry: string[] = [];
        newAggregation.api.forEachNode((node) => {
            if (node.group) {
                maxByCountry.push(`${node.key}:${node.aggData.gold}`);
            }
        });
        gridsManager.reset();

        const newPivotColumn = await recordUpdate(
            {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'year' },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                pivotMode: true,
            },
            [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ]
        );

        const pivotColumns = newPivotColumn.api.getPivotColumns().map((column) => column.getColId());
        gridsManager.reset();

        const newAggregationAndSort = await recordUpdate(
            { columnDefs: groupedDefs('sum') },
            groupedDefs('max', 'desc')
        );
        gridsManager.reset();

        const newSort = await recordUpdate({ columnDefs: groupedDefs('sum') }, groupedDefs('sum', 'desc'));
        gridsManager.reset();

        const swappedRoles = await recordUpdate(
            {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'year', pivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                pivotMode: true,
            },
            [
                { field: 'country', pivot: true, rowGroup: false },
                { field: 'year', rowGroup: true, pivot: false },
                { field: 'gold', aggFunc: 'sum' },
            ]
        );
        const swappedPivotColumns = swappedRoles.api.getPivotColumns().map((column) => column.getColId());
        gridsManager.reset();

        const yearFilterModel = { year: { filterType: 'text', type: 'contains', filter: '2000' } };
        const filteredColumnDroppedWithNewAggregation = await recordUpdate(
            {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'year', filter: 'agTextColumnFilter' },
                    { field: 'gold', aggFunc: 'sum' },
                ],
            },
            [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'max' },
            ],
            async (api) => {
                api.setFilterModel(yearFilterModel);
                await asyncSetTimeout(0);
            }
        );
        const filterModelAfterNewAggregation = filteredColumnDroppedWithNewAggregation.api.getFilterModel();
        gridsManager.reset();

        let filterModelBefore: unknown;
        const filteredColumnDropped = await recordUpdate(
            {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'year', filter: 'agTextColumnFilter' },
                    { field: 'gold', aggFunc: 'sum' },
                ],
            },
            [
                { field: 'country', rowGroup: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            async (api) => {
                api.setFilterModel(yearFilterModel);
                await asyncSetTimeout(0);
                filterModelBefore = api.getFilterModel();
            }
        );

        expect({
            keepsRows: keepsRows.refreshes,
            newAggregation: newAggregation.refreshes,
            newPivotColumn: newPivotColumn.refreshes,
            newAggregationAndSort: newAggregationAndSort.refreshes,
            newSort: newSort.refreshes,
            filteredColumnDropped: filteredColumnDropped.refreshes,
            swappedRoles: swappedRoles.refreshes,
            filteredColumnDroppedWithNewAggregation: filteredColumnDroppedWithNewAggregation.refreshes,
            maxByCountry,
            pivotColumns,
            swappedPivotColumns,
            filterModelAfterNewAggregation,
            filterModelBefore,
            filterModelAfter: filteredColumnDropped.api.getFilterModel(),
        }).toEqual({
            keepsRows: [{ keepRenderedRows: true, animate: true }],
            newAggregation: [{ keepRenderedRows: false, animate: false }],
            newPivotColumn: [{ keepRenderedRows: false, animate: false }],
            newAggregationAndSort: [{ keepRenderedRows: false, animate: false }],
            newSort: [{ keepRenderedRows: true, animate: true }],
            // a dropped filter refilters the rows it keeps
            filteredColumnDropped: [{ keepRenderedRows: true, animate: true }],
            swappedRoles: [{ keepRenderedRows: false, animate: false }],
            filteredColumnDroppedWithNewAggregation: [{ keepRenderedRows: false, animate: false }],
            maxByCountry: ['Ireland:3', 'France:4'],
            pivotColumns: ['year'],
            swappedPivotColumns: ['country'],
            filterModelAfterNewAggregation: {},
            filterModelBefore: yearFilterModel,
            filterModelAfter: {},
        });
    });

    const pivotRowData = [
        { country: 'Ireland', year: '2000', gold: 1 },
        { country: 'Ireland', year: '2004', gold: 3 },
        { country: 'Ireland', year: '2008', gold: 2 },
        { country: 'France', year: '2012', gold: 5 },
        { country: 'France', year: '2000', gold: 4 },
    ];
    const pivotColumnDefs = (year: ColDef): ColDef[] => [
        { field: 'country', rowGroup: true },
        year,
        { field: 'gold', aggFunc: 'sum' },
    ];
    const pivotYears = (columns: readonly Column[] | null | undefined) =>
        columns!.map((column) => column.getColDef().pivotKeys![0]);
    const displayedPivotYears = (api: GridApi) => {
        const pivotIds = new Set(api.getPivotResultColumns()!.map((column) => column.getColId()));
        return pivotYears(api.getAllDisplayedColumns().filter((column) => pivotIds.has(column.getColId())));
    };

    /** Runs `update` on a pivot grid and returns the order of the pivot result columns and what its events said. */
    async function reversePivotSort(update: (api: GridApi) => void) {
        const api = gridsManager.createGrid('pivotSort', {
            columnDefs: pivotColumnDefs({ field: 'year', pivot: true }),
            rowData: pivotRowData,
            pivotMode: true,
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(4), { timeout: 300 });
        expect(displayedPivotYears(api)).toEqual(['2000', '2004', '2008', '2012']);
        const order: string[] = [];
        let moved: string[] = [];
        api.addEventListener('modelUpdated', () => order.push('modelUpdated'));
        api.addEventListener('columnMoved', (event) => {
            order.push('columnMoved');
            moved = pivotYears(event.columns).sort();
        });

        update(api);
        await waitFor(() => expect(order).toContain('modelUpdated'), { timeout: 300 });
        await asyncSetTimeout(0);

        return { order, moved, displayed: displayedPivotYears(api) };
    }

    test('new column definitions reversing the pivot sort reverse the pivot result columns, telling which moved before modelUpdated', async () => {
        const { order, moved, displayed } = await reversePivotSort((api) =>
            api.setGridOption('columnDefs', pivotColumnDefs({ field: 'year', pivot: true, pivotSort: 'desc' }))
        );

        expect({ order, moved, displayed }).toEqual({
            order: ['columnMoved', 'modelUpdated'],
            moved: ['2000', '2004', '2008', '2012'],
            displayed: ['2012', '2008', '2004', '2000'],
        });
    });

    test('applyColumnState reversing the pivot sort reverses the pivot result columns, telling which moved before modelUpdated', async () => {
        const { order, moved, displayed } = await reversePivotSort((api) =>
            api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] })
        );

        expect({ order, moved, displayed }).toEqual({
            order: ['columnMoved', 'modelUpdated'],
            moved: ['2000', '2004', '2008', '2012'],
            displayed: ['2012', '2008', '2004', '2000'],
        });
    });

    const columnEvents = [
        'columnMoved',
        'columnsReset',
        'columnPivotChanged',
        'pivotMaxColumnsExceeded',
        'columnGroupOpened',
        'columnHeaderNameChanged',
        'sortChanged',
        'columnVisible',
        'columnPinned',
        'columnResized',
        'columnRowGroupChanged',
        'columnValueChanged',
        'columnPivotModeChanged',
        'columnEverythingChanged',
        'newColumnsLoaded',
        'gridColumnsChanged',
        'displayedColumnsChanged',
        'virtualColumnsChanged',
    ] as const;

    test('resetting the column state reorders the pivot result columns back to ascending, raising columnMoved then columnsReset, the last column event of the reset', async () => {
        const api = gridsManager.createGrid('pivotSortReset', {
            columnDefs: pivotColumnDefs({ field: 'year', pivot: true }),
            rowData: pivotRowData,
            pivotMode: true,
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(4), { timeout: 300 });
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() => expect(displayedPivotYears(api)).toEqual(['2012', '2008', '2004', '2000']), {
            timeout: 300,
        });
        await asyncSetTimeout(0);
        const refreshes = countRefreshes(api);
        const heard: string[] = [];
        const warned = captureWarnings();
        for (const type of columnEvents) {
            api.addEventListener(type, () => heard.push(type));
        }
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);

        api.resetColumnState();
        await waitFor(() => expect(heard).toContain('columnsReset'), { timeout: 300, interval: 5 });
        await asyncSetTimeout(0);

        expect(displayedPivotYears(api)).toEqual(['2000', '2004', '2008', '2012']);
        expect(heard.filter((type) => type === 'columnMoved' || type === 'columnsReset')).toEqual([
            'columnMoved',
            'columnsReset',
        ]);
        expect(heard[heard.length - 1]).toBe('columnsReset');
        expect(refreshes()).toBe(1);
    });

    test('resetting the column state of a grid with no columns raises no columnsReset, and raises one once it has a column', async () => {
        const api = gridsManager.createGrid('resetNoColumns', { columnDefs: [] });
        const heard: string[] = [];
        api.addEventListener('columnsReset', (event) =>
            heard.push(String(api.getColumns()?.length ?? 0) + ':' + event.source)
        );

        api.resetColumnState();
        api.setGridOption('columnDefs', [{ field: 'a' }]);
        api.resetColumnState();
        await waitFor(() => expect(heard).toContain('1:api'), { timeout: 300, interval: 5 });
        await asyncSetTimeout(0);

        expect(heard).toEqual(['1:api']);
    });

    test('an aggregation throwing while the column state is reset throws to the caller, and the next reset raises columnsReset and reorders the pivot result columns', async () => {
        let aggregationArmed = false;
        const api = gridsManager.createGrid('pivotSortResetThrow', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'throwWhenArmed' },
            ],
            aggFuncs: {
                throwWhenArmed: (params) => {
                    if (aggregationArmed) {
                        throw new Error('aggregation failed');
                    }
                    return params.values.reduce((sum, value) => sum + value, 0);
                },
            },
            rowData: pivotRowData,
            pivotMode: true,
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(4), { timeout: 300 });
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() => expect(displayedPivotYears(api)).toEqual(['2012', '2008', '2004', '2000']), {
            timeout: 300,
        });
        await asyncSetTimeout(0);
        const heard: string[] = [];
        api.addEventListener('columnsReset', () => heard.push('columnsReset'));

        aggregationArmed = true;
        expect(() => api.resetColumnState()).toThrow('aggregation failed');
        aggregationArmed = false;
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        heard.length = 0;

        api.resetColumnState();

        await waitFor(() => expect(heard).toEqual(['columnsReset']), { timeout: 300, interval: 5 });
        await asyncSetTimeout(0);
        expect(heard).toEqual(['columnsReset']);
        expect(displayedPivotYears(api)).toEqual(['2000', '2004', '2008', '2012']);
    });

    test('a pivot column applied a new pivot sort raises columnPivotChanged, columnMoved for the reordered pivot result columns, then displayedColumnsChanged', async () => {
        const api = gridsManager.createGrid('pivotSortOrder', {
            columnDefs: pivotColumnDefs({ field: 'year', pivot: true }),
            rowData: pivotRowData,
            pivotMode: true,
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(4), { timeout: 300 });
        await asyncSetTimeout(0);
        const heard: string[] = [];
        for (const type of ['columnPivotChanged', 'columnMoved', 'displayedColumnsChanged'] as const) {
            api.addEventListener(type, () => heard.push(type));
        }

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() => expect(heard).toContain('columnMoved'), { timeout: 300 });
        await asyncSetTimeout(0);

        expect(displayedPivotYears(api)).toEqual(['2012', '2008', '2004', '2000']);
        expect(heard).toEqual(['columnPivotChanged', 'columnMoved', 'displayedColumnsChanged']);
    });

    test('a pivot column added while a filter is present refreshes the rows once, keeping the rendered rows', async () => {
        const api = gridsManager.createGrid('pivotWithFilter', {
            columnDefs: [
                { field: 'country', rowGroup: true, filter: 'agTextColumnFilter' },
                { field: 'year', pivot: true },
                { field: 'sport' },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: pivotRowData.map((row) => ({ ...row, sport: 'Rowing' })),
            pivotMode: true,
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(4), { timeout: 300 });
        let removedRows = 0;
        api.addEventListener('virtualRowRemoved', () => ++removedRows);
        api.setFilterModel({ country: { filterType: 'text', type: 'contains', filter: 'Ire' } });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1), { timeout: 300 });
        expect(Object.keys(api.getFilterModel())).toEqual(['country']);
        await asyncSetTimeout(0);
        // The filter removing France's row shows the listener hears a removed row.
        expect(removedRows).toBe(1);
        removedRows = 0;
        const rowElements = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-row[row-id="row-group-country-Ireland"]'));
        const irelandRows = rowElements();
        expect(irelandRows.length).toBeGreaterThan(0);
        const pivotKeys = () => api.getPivotResultColumns()!.map((column) => column.getColDef().pivotKeys!);
        // The Ireland rows' years: the France-only 2012 leaves with the filter.
        expect(pivotKeys()).toEqual([['2000'], ['2004'], ['2008']]);
        const refreshes: (boolean | undefined)[] = [];
        api.addEventListener('modelUpdated', (event) => refreshes.push(event.keepRenderedRows));

        api.addPivotColumns(['sport']);
        await waitFor(() => expect(refreshes.length).toBeGreaterThan(0), { timeout: 300 });
        await asyncSetTimeout(0);

        expect({
            refreshes,
            removedRows,
            keptRowElements: rowElements().map((element, i) => element === irelandRows[i]),
            displayed: [api.getDisplayedRowAtIndex(0)?.key, api.getDisplayedRowCount()],
            pivots: api.getPivotColumns().map((column) => column.getColId()),
            pivotKeys: pivotKeys(),
        }).toEqual({
            refreshes: [true],
            removedRows: 0,
            keptRowElements: irelandRows.map(() => true),
            displayed: ['Ireland', 1],
            pivots: ['year', 'sport'],
            // Pivot groups are expandable by default with several pivot columns: each has its collapsed column.
            pivotKeys: [['2000', 'Rowing'], ['2000'], ['2004', 'Rowing'], ['2004'], ['2008', 'Rowing'], ['2008']],
        });
    });

    test('one applyColumnState hiding a column and grouping another raises its column events before the rows refresh, once', async () => {
        const api = gridsManager.createGrid('hideAndGroup', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'gold' }],
            rowData,
            getRowId: (params) => params.data.id,
        });
        await asyncSetTimeout(0);
        const order: string[] = [];
        for (const type of ['columnRowGroupChanged', 'columnVisible', 'modelUpdated'] as const) {
            api.addEventListener(type, () => order.push(type));
        }

        api.applyColumnState({
            state: [
                { colId: 'sport', hide: true },
                { colId: 'country', rowGroup: true },
            ],
        });
        await waitFor(() => expect(order).toContain('modelUpdated'), { timeout: 300 });
        await asyncSetTimeout(0);

        expect(order).toEqual(['columnRowGroupChanged', 'columnVisible', 'modelUpdated']);
    });

    test('onSortChanged after the row data was changed out of band sorts the displayed rows by the current sort, refreshing them once', async () => {
        const data = [
            { id: '1', gold: 1 },
            { id: '2', gold: 2 },
            { id: '3', gold: 3 },
            { id: '4', gold: 4 },
        ];
        const api = gridsManager.createGrid('outOfBandSort', {
            columnDefs: [{ field: 'gold', sort: 'asc' }],
            rowData: data,
            getRowId: ({ data }) => data.id,
        });
        await asyncSetTimeout(0);
        const displayedIds = () =>
            Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i)!.id);
        expect(displayedIds()).toEqual(['1', '2', '3', '4']);
        const refreshes = countRefreshes(api);
        let sortChanges = 0;
        api.addEventListener('sortChanged', () => ++sortChanges);

        data[0].gold = 9;
        api.onSortChanged();
        await waitFor(() => expect({ sortChanges, refreshes: refreshes() }).toEqual({ sortChanges: 1, refreshes: 1 }), {
            timeout: 300,
            interval: 5,
        });
        await asyncSetTimeout(0);

        expect({ sortChanges, refreshes: refreshes(), displayed: displayedIds() }).toEqual({
            sortChanges: 1,
            refreshes: 1,
            displayed: ['2', '3', '4', '1'],
        });
    });
});

describe('a column update that throws', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnApiModule] });
    const stateGridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, GridStateModule],
    });
    const groupingGridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, RowGroupingModule],
    });

    afterEach(() => {
        gridsManager.reset();
        stateGridsManager.reset();
        groupingGridsManager.reset();
    });

    test('a row data update after a listener threw in a regroup finishes the regroup', () => {
        const api = groupingGridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'a' }],
            rowData: [
                { country: 'UK', sport: 's1' },
                { country: 'UK', sport: 's2' },
                { country: 'FR', sport: 's1' },
            ],
        });
        api.getColumn('a')!.addEventListener('visibleChanged', () => {
            api.setRowGroupColumns(['country']);
            throw new Error('listener failed');
        });
        expect(() => api.setColumnsVisible(['a'], false)).toThrow('listener failed');

        api.setGridOption('rowData', [
            { country: 'UK', sport: 's1' },
            { country: 'UK', sport: 's2' },
            { country: 'FR', sport: 's1' },
        ]);

        expect({
            displayed: api.getAllDisplayedColumns().map((column) => column.getColId()),
            rows: api.getDisplayedRowCount(),
        }).toEqual({ displayed: ['ag-Grid-AutoColumn', 'sport'], rows: 2 });
    });

    test('a sort comparator throwing in a call that also hides a column leaves the header and the rows showing the displayed columns', async () => {
        let failing = true;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    field: 'a',
                    comparator: (x: number, y: number) => {
                        if (failing) {
                            throw new Error('comparator failed');
                        }
                        return x - y;
                    },
                },
                { field: 'b' },
                { field: 'c' },
            ],
            rowData: [
                { a: 1, b: 2, c: 3 },
                { a: 4, b: 5, c: 6 },
            ],
        });
        const gridElement = getGridElement(api)!;
        const shown = () => ({
            headers: [...gridElement.querySelectorAll('.ag-header-cell[col-id]')].map((el) =>
                el.getAttribute('col-id')
            ),
            firstRow: [...gridElement.querySelectorAll('.ag-row[row-index="0"] .ag-cell[col-id]')].map((el) =>
                el.getAttribute('col-id')
            ),
        });
        await waitFor(() => expect(shown()).toEqual({ headers: ['a', 'b', 'c'], firstRow: ['a', 'b', 'c'] }));

        expect(() =>
            api.applyColumnState({
                state: [
                    { colId: 'a', sort: 'asc' },
                    { colId: 'b', hide: true },
                ],
            })
        ).toThrow('comparator failed');
        failing = false;

        expect(api.getAllDisplayedColumns().map((column) => column.getColId())).toEqual(['a', 'c']);
        await waitFor(() => expect(shown()).toEqual({ headers: ['a', 'c'], firstRow: ['a', 'c'] }));

        // a call that changes no column still finds the columns laid out
        api.setGridOption('rowData', [{ a: 7, b: 8, c: 9 }]);
        await waitFor(() => expect(shown()).toEqual({ headers: ['a', 'c'], firstRow: ['a', 'c'] }));
    });

    test('a column listener throwing leaves no column animation running after the call', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }, { field: 'd' }],
            defaultColDef: { width: 100 },
            rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
        });
        const gridElement = getGridElement(api)!;
        const animating = () => gridElement.querySelector('.ag-column-moving') !== null;
        let failing = true;
        api.getColumn('a')!.addEventListener('visibleChanged', () => {
            if (failing) {
                throw new Error('listener failed');
            }
        });

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        expect(() => api.applyColumnState({ state: [{ colId: 'a', hide: true }] })).toThrow('listener failed');
        failing = false;
        const slidingAfterCall = animating();
        // a move slides for 200 ms
        await vi.advanceTimersByTimeAsync(200);

        expect({ slidingAfterCall, slidingAfterSlide: animating() }).toEqual({
            slidingAfterCall: true,
            slidingAfterSlide: false,
        });
        expect(api.getAllDisplayedColumns().map((column) => column.getColId())).toEqual(['b', 'c', 'd']);
    });

    test('a layout listener throwing leaves no column animation running after the call', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }, { field: 'd' }],
            defaultColDef: { width: 100 },
            rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
        });
        const gridElement = getGridElement(api)!;
        const animating = () => gridElement.querySelector('.ag-column-moving') !== null;
        let failing = true;
        api.getColumn('b')!.addEventListener('leftChanged', () => {
            if (failing) {
                throw new Error('listener failed');
            }
        });

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        expect(() => api.applyColumnState({ state: [{ colId: 'a', hide: true }] })).toThrow('listener failed');
        failing = false;
        const slidingAfterCall = animating();
        // a move slides for 200 ms
        await vi.advanceTimersByTimeAsync(200);

        expect({ slidingAfterCall, slidingAfterSlide: animating() }).toEqual({
            slidingAfterCall: true,
            slidingAfterSlide: false,
        });
        expect(api.getColumn('b')!.getLeft()).toBe(0);
    });

    test('a layout listener throwing leaves the grid state holding the change the call made', async () => {
        const api = stateGridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
            rowData: [{ a: 1, b: 2, c: 3 }],
        });
        await asyncSetTimeout(0);
        let failing = true;
        api.getColumn('b')!.addEventListener('leftChanged', () => {
            if (failing) {
                throw new Error('listener failed');
            }
        });
        expect(api.getState().columnVisibility).toBeUndefined();

        expect(() => api.applyColumnState({ state: [{ colId: 'a', hide: true }] })).toThrow('listener failed');
        failing = false;

        expect(api.getState().columnVisibility).toEqual({ hiddenColIds: ['a'] });
    });
});

describe('the work a column call owes after its settle pass', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });
    afterEach(() => gridsManager.reset());

    const headerIds = (api: GridApi) =>
        [...getGridElement(api)!.querySelectorAll('.ag-header-row-column .ag-header-cell[col-id]')].map((el) =>
            el.getAttribute('col-id')
        );

    test('a keyCreator throwing as setRowGroupColumns regroups throws to the caller, and the call still lays out and reports the auto group column', async () => {
        let failing = false;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    field: 'country',
                    keyCreator: (params: KeyCreatorParams) => {
                        if (failing) {
                            failing = false;
                            throw new Error('keyCreator failed');
                        }
                        return params.value;
                    },
                },
                { field: 'sport' },
                { field: 'gold' },
            ],
            rowData: [{ country: 'x', sport: 's', gold: 1 }],
        });
        await asyncSetTimeout(0);
        const heard: string[] = [];
        const anyEvents: AnyEventApi = api;
        const warned = captureWarnings();
        for (const type of ['gridColumnsChanged', 'displayedColumnsChanged', 'columnEverythingChanged'] as const) {
            anyEvents.addEventListener(type, () => heard.push(type));
        }
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);
        failing = true;

        expect(() => api.setRowGroupColumns(['country'])).toThrow('keyCreator failed');
        const displayed = api.getAllDisplayedColumns().map((column) => column.getColId());
        await asyncSetTimeout(0);

        expect({ heard, displayed, headers: headerIds(api) }).toEqual({
            heard: ['gridColumnsChanged', 'displayedColumnsChanged', 'columnEverythingChanged'],
            displayed: ['ag-Grid-AutoColumn', 'sport', 'gold'],
            headers: ['ag-Grid-AutoColumn', 'sport', 'gold'],
        });
    });

    test('a row group column an external filter sets while a columnDefs update refreshes the rows groups them, with the auto group column, before the call returns', async () => {
        let armed = false;
        const sources: string[] = [];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'gold' }],
            rowData: [
                { id: '1', country: 'IT', sport: 'Swim', gold: 1 },
                { id: '2', country: 'UK', sport: 'Run', gold: 2 },
                { id: '3', country: 'IT', sport: 'Run', gold: 3 },
            ],
            getRowId: (params: GetRowIdParams) => params.data.id,
            groupDefaultExpanded: -1,
            isExternalFilterPresent: () => true,
            doesExternalFilterPass: () => {
                if (armed) {
                    armed = false;
                    api.setRowGroupColumns(['country']);
                }
                return true;
            },
            onColumnRowGroupChanged: (event) => sources.push(event.source),
        });
        await asyncSetTimeout(0);
        armed = true;

        api.setGridOption('columnDefs', [
            { field: 'country', headerName: 'Nation' },
            { field: 'sport' },
            { field: 'gold' },
        ]);
        const shown: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => shown.push(node.group ? `G:${node.key}` : node.data.id));
        const displayed = api.getAllDisplayedColumns().map((column) => column.getColId());
        await asyncSetTimeout(0);

        expect({ armed, shown, displayed, sources }).toEqual({
            armed: false,
            shown: ['G:IT', '1', '3', 'G:UK', '2'],
            displayed: ['ag-Grid-AutoColumn', 'sport', 'gold'],
            sources: ['api'],
        });
    });

    test('a column listener grouping by a column sees the rows grouped as its call returns, before the next listener is told', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'gold' }],
            rowData: [
                { country: 'IT', sport: 'Swim', gold: 1 },
                { country: 'UK', sport: 'Run', gold: 2 },
            ],
        });
        const seen: string[] = [];
        const firstRow = () => {
            const row = api.getDisplayedRowAtIndex(0);
            return row?.group ? 'group ' + row.key : 'row ' + row?.data?.country;
        };
        api.getColumn('sport')!.addEventListener('visibleChanged', () => {
            api.setRowGroupColumns(['country']);
            seen.push(firstRow());
        });
        api.getColumn('gold')!.addEventListener('widthChanged', () => seen.push(firstRow()));

        api.applyColumnState({
            state: [
                { colId: 'sport', hide: true },
                { colId: 'gold', width: 321 },
            ],
        });

        expect(seen).toEqual(['group IT', 'group IT']);
    });

    test('an external filter regrouping on every pass of a columnDefs update ends the call, the regroup it left settled by the next call', async () => {
        let armed = false;
        let passes = 0;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'country' }, { field: 'sport' }, { field: 'gold' }],
            rowData: [{ id: '1', country: 'IT', sport: 'Swim', gold: 1 }],
            getRowId: (params: GetRowIdParams) => params.data.id,
            isExternalFilterPresent: () => true,
            doesExternalFilterPass: () => {
                if (armed) {
                    ++passes;
                    api.setRowGroupColumns(passes % 2 === 1 ? ['country'] : []);
                }
                return true;
            },
        });
        await asyncSetTimeout(0);
        armed = true;

        api.setGridOption('columnDefs', [
            { field: 'country', headerName: 'Nation' },
            { field: 'sport' },
            { field: 'gold' },
        ]);
        armed = false;
        const passesInCall = passes;
        api.setColumnWidths([{ key: 'gold', newWidth: 150 }]);

        expect({
            endedAfterAFewPasses: passesInCall > 1 && passesInCall < 30,
            grouped: api.getRowGroupColumns().length > 0,
            firstRowIsGroup: !!api.getDisplayedRowAtIndex(0)?.group,
        }).toEqual({
            endedAfterAFewPasses: true,
            grouped: passesInCall % 2 === 1,
            firstRowIsGroup: passesInCall % 2 === 1,
        });
    });

    test('a formula referencing a value a column listener edits during setColumnsVisible shows the new value when the call returns', async () => {
        const api = gridsManager.createGrid('myGrid', {
            defaultColDef: { allowFormula: true },
            getRowId: (params: GetRowIdParams) => params.data.id,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData: [
                { id: 'r1', a: 1, b: 0 },
                { id: 'r2', a: '=REF(COLUMN("a"),ROW("r1"))', b: 0 },
            ],
        });
        await asyncSetTimeout(0);
        const formulaCell = () =>
            getGridElement(api)!.querySelector('.ag-row[row-id="r2"] .ag-cell[col-id="a"]')?.textContent;
        const before = formulaCell();
        api.getColumn('b')!.addEventListener('visibleChanged', () => {
            api.getRowNode('r1')!.setDataValue('a', 5);
        });

        api.setColumnsVisible(['b'], false);

        expect({ before, after: formulaCell() }).toEqual({ before: '1', after: '5' });
    });

    const ADDING_A_COLUMN: { name: string; update: GridOptions }[] = [
        { name: 'rowNumbers', update: { rowNumbers: true } },
        { name: 'rowSelection', update: { rowSelection: { mode: 'multiRow', checkboxLocation: 'selectionColumn' } } },
    ];

    test.each(ADDING_A_COLUMN)(
        'in pivot mode, $name adding its column refreshes no rows and raises gridColumnsChanged',
        async (row) => {
            const api = gridsManager.createGrid('myGrid', {
                pivotMode: true,
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'sport', pivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: [{ country: 'x', sport: 's', gold: 1 }],
            });
            await asyncSetTimeout(0);
            const heard: string[] = [];
            const anyEvents: AnyEventApi = api;
            for (const type of ['gridColumnsChanged', 'modelUpdated', 'displayedColumnsChanged'] as const) {
                anyEvents.addEventListener(type, () => heard.push(type));
            }

            api.updateGridOptions(row.update);
            await asyncSetTimeout(0);

            expect(heard).toEqual(['gridColumnsChanged', 'displayedColumnsChanged']);
        }
    );
});
