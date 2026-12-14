import { waitFor } from '@testing-library/dom';
import { TestGridsManager, applyTransactionChecked, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, GridStateModule } from 'ag-grid-community';
import { PivotModule, RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';

import { getColumnOrder } from '../columns/column-test-utils';

// AG-9664: pivotSort reorders the generated pivot columns interactively, isolated from colDef.sort.
describe('pivot: interactive pivot column sorting (pivotSort)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, GridStateModule, RowGroupingModule, RowGroupingPanelModule, PivotModule],
    });
    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    function createPivotGrid(
        yearColDef?: Partial<ColDef>,
        extraGridOptions?: Partial<GridOptions>,
        gridId: string = 'pivotColumnSort'
    ): GridApi {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true, ...yearColDef },
                { field: 'sales', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            getRowId: ({ data }) => data.id,
            ...extraGridOptions,
        };
        const api = gridsManager.createGrid(gridId, gridOptions);
        applyTransactionChecked(api, {
            add: [
                { id: 'a', country: 'USA', year: 2020, sales: 1 },
                { id: 'b', country: 'USA', year: 2021, sales: 1 },
                { id: 'c', country: 'USA', year: 2022, sales: 1 },
            ],
        });
        return api;
    }

    test('defaults to ascending order with no pivotSort set', async () => {
        const api = createPivotGrid();

        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ])
        );
    });

    test.each(['pivotSort', 'initialPivotSort'] as const)('colDef.%s is applied on initialisation', async (prop) => {
        const api = createPivotGrid({ [prop]: 'desc' });

        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ])
        );
        expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('desc');
    });

    test('pivotSort desc reverses the pivot column order; asc/none restore it', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ])
        );

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'asc' }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ])
        );

        // desc -> asc already left the order ascending, so gate on the pivotSort field itself (which can only
        // become null after this call) rather than the column order, which was already ascending beforehand.
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: null }] });
        await waitFor(() => {
            expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBeNull();
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ]);
        });
    });

    test('pivotSort is stored in column state and isolated from colDef.sort', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });

        const yearState = await waitFor(() => {
            const state = api.getColumnState().find((s) => s.colId === 'year')!;
            expect(state.pivotSort).toBe('desc');
            return state;
        });
        // pivot sorting must not flow into the column's own sort.
        expect(yearState.sort ?? null).toBeNull();
    });

    test('column state round-trips pivotSort: unset serializes as asc, null (no sort) is preserved', async () => {
        const api = createPivotGrid();

        // Unset resolves to the ascending default.
        await waitFor(() => expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('asc'));

        // null is the distinct "no sort" value and must survive serialization, not collapse to asc.
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: null }] });
        await waitFor(() => expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBeNull());
    });

    test('resetColumnState restores pivotSort to the colDef default', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() => {
            expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('desc');
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ]);
        });

        api.resetColumnState();
        await waitFor(() => {
            expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('asc');
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ]);
        });
    });

    test('desc reverses correctly when data insertion order differs from sorted order', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'sales', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            getRowId: ({ data }) => data.id,
        };
        const api = gridsManager.createGrid('pivotColumnSort', gridOptions);
        // Insertion order (2022, 2020, 2021) deliberately differs from ascending order.
        applyTransactionChecked(api, {
            add: [
                { id: 'a', country: 'USA', year: 2022, sales: 1 },
                { id: 'b', country: 'USA', year: 2020, sales: 1 },
                { id: 'c', country: 'USA', year: 2021, sales: 1 },
            ],
        });

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ])
        );

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'asc' }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ])
        );
    });

    test('clearing pivotSort directly from desc restores ascending order', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ])
        );

        // desc -> null directly (no asc in between) must not leave the sticky descending order in place.
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: null }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ])
        );
    });

    test('pivotSort asc forces ascending order, overriding a prior user column move', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        // User drags the 2022 column to the front.
        api.moveColumns(['pivot_year_2022_sales'], 1);
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
            ])
        );

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'asc' }] });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2020_sales',
                'pivot_year_2021_sales',
                'pivot_year_2022_sales',
            ])
        );
    });

    test.each([
        { dir: 'asc', expected: [2019, 2020, 2021, 2022] },
        { dir: 'desc', expected: [2022, 2021, 2020, 2019] },
    ] as const)(
        'explicit pivotSort $dir keeps a new pivot column in sorted position after a user move, and keeps a resized width',
        async ({ dir, expected }) => {
            const api = createPivotGrid();
            const pivots = () => getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
            await waitFor(() => expect(pivots()).toHaveLength(3));

            // User moves the 2022 column first and resizes the 2021 column.
            api.moveColumns(['pivot_year_2022_sales'], 1);
            api.setColumnWidths([{ key: 'pivot_year_2021_sales', newWidth: 321 }]);
            await waitFor(() =>
                expect(pivots()).toEqual(['pivot_year_2022_sales', 'pivot_year_2020_sales', 'pivot_year_2021_sales'])
            );

            api.applyColumnState({ state: [{ colId: 'year', pivotSort: dir }] });
            const sorted = expected.filter((year) => year !== 2019);
            await waitFor(() => expect(pivots()).toEqual(sorted.map((year) => `pivot_year_${year}_sales`)));

            applyTransactionChecked(api, { add: [{ id: 'd', country: 'USA', year: 2019, sales: 1 }] });

            await waitFor(() => expect(pivots()).toEqual(expected.map((year) => `pivot_year_${year}_sales`)));
            expect(api.getColumn('pivot_year_2021_sales')?.getActualWidth()).toBe(321);
        }
    );

    test('a pivotSort the user applied keeps the within-group order the user made when a value column is removed and added again', async () => {
        const api = gridsManager.createGrid('pivotColumnSortValueReAdded', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
                { field: 'silver', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            rowData: [
                { country: 'USA', sport: 'Alpine', gold: 1, silver: 2 },
                { country: 'USA', sport: 'Ski', gold: 3, silver: 4 },
            ],
        });
        const pivots = () => getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
        await waitFor(() => expect(pivots()).toHaveLength(4));
        api.moveColumns(['pivot_sport_Alpine_silver'], getColumnOrder(api, 'all').indexOf('pivot_sport_Alpine_gold'));
        api.applyColumnState({ state: [{ colId: 'sport', pivotSort: 'desc' }] });
        const userOrder = [
            'pivot_sport_Ski_gold',
            'pivot_sport_Ski_silver',
            'pivot_sport_Alpine_silver',
            'pivot_sport_Alpine_gold',
        ];
        await waitFor(() => expect(pivots()).toEqual(userOrder));

        api.removeValueColumns(['gold']);
        api.addValueColumns(['gold']);
        await asyncSetTimeout(0);
        expect(pivots()).toEqual(userOrder);
    });

    test('a pivotSort the user applied puts a pivot total column recreated at its id by new columnDefs in its sorted place', async () => {
        const api = gridsManager.createGrid('pivotColumnSortRecreated', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
                { colId: 'silver', valueGetter: (params) => params.data?.silver, aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            pivotRowTotals: 'before',
            rowData: [
                { country: 'USA', sport: 'Alpine', gold: 1, silver: 2 },
                { country: 'USA', sport: 'Ski', gold: 3, silver: 4 },
            ],
        });
        const sorted = [
            'ag-Grid-AutoColumn',
            'PivotRowTotal_pivot_sport__gold',
            'PivotRowTotal_pivot_sport__silver',
            'pivot_sport_Ski_gold',
            'pivot_sport_Ski_silver',
            'pivot_sport_Alpine_gold',
            'pivot_sport_Alpine_silver',
        ];
        await waitFor(() => expect(getColumnOrder(api, 'all')).toHaveLength(sorted.length));
        api.applyColumnState({ state: [{ colId: 'sport', pivotSort: 'desc' }] });
        await waitFor(() => expect(getColumnOrder(api, 'all')).toEqual(sorted));

        // silver's new definition does not match the old one, so its pivot columns are created anew at the same ids
        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'sport', pivot: true, hide: true, pivotSort: 'desc' },
            { field: 'gold', aggFunc: 'sum', hide: true },
            { field: 'silver', aggFunc: 'sum', hide: true },
        ]);
        await waitFor(() => expect(api.getColumn('silver')?.getColDef().field).toBe('silver'));
        expect(getColumnOrder(api, 'all')).toEqual(sorted);
    });

    test('with no row grouping, a column state apply re-sorts a user move under pivotSort, as with an auto group column', async () => {
        const api = gridsManager.createGrid('pivotColumnSortNoGroup', {
            columnDefs: [
                { field: 'year', pivot: true, pivotSort: 'desc' },
                { field: 'sales', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [
                { year: 2020, sales: 1 },
                { year: 2021, sales: 1 },
                { year: 2022, sales: 1 },
            ],
        });
        await waitFor(() =>
            expect(getColumnOrder(api, 'all')).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ])
        );

        api.moveColumns(['pivot_year_2020_sales'], 0);
        expect(getColumnOrder(api, 'all')).toEqual([
            'pivot_year_2020_sales',
            'pivot_year_2022_sales',
            'pivot_year_2021_sales',
        ]);

        api.applyColumnState({ state: [{ colId: 'pivot_year_2021_sales', width: 250 }] });
        expect(getColumnOrder(api, 'all')).toEqual([
            'pivot_year_2022_sales',
            'pivot_year_2021_sales',
            'pivot_year_2020_sales',
        ]);
        expect(api.getColumn('pivot_year_2021_sales')?.getActualWidth()).toBe(250);
    });

    test('sorting reorders groups but preserves user within-group order and widths', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
                { field: 'silver', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            pivotDefaultExpanded: -1,
            getRowId: ({ data }) => data.id,
        };
        const api = gridsManager.createGrid('g', gridOptions);
        applyTransactionChecked(api, {
            add: [
                { id: '1', country: 'USA', sport: 'Alpine', gold: 1, silver: 2 },
                { id: '2', country: 'USA', sport: 'Ski', gold: 3, silver: 4 },
            ],
        });
        const pivots = () => getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
        await waitFor(() => expect(pivots()).toHaveLength(4));

        // User reorders silver before gold within Alpine and widens a column.
        api.moveColumns(['pivot_sport_Alpine_silver'], pivots().indexOf('pivot_sport_Alpine_gold'));
        api.setColumnWidths([{ key: 'pivot_sport_Alpine_gold', newWidth: 321 }]);
        await waitFor(() =>
            expect(pivots()).toEqual([
                'pivot_sport_Alpine_silver',
                'pivot_sport_Alpine_gold',
                'pivot_sport_Ski_gold',
                'pivot_sport_Ski_silver',
            ])
        );

        api.applyColumnState({ state: [{ colId: 'sport', pivotSort: 'desc' }] });

        // Groups resorted (Ski before Alpine), but Alpine keeps the user's silver/gold order and width.
        await waitFor(() =>
            expect(pivots()).toEqual([
                'pivot_sport_Ski_gold',
                'pivot_sport_Ski_silver',
                'pivot_sport_Alpine_silver',
                'pivot_sport_Alpine_gold',
            ])
        );
        expect(api.getColumn('pivot_sport_Alpine_gold')?.getActualWidth()).toBe(321);
    });

    test('click cycle: unset(asc) -> desc -> null(natural order) -> asc, with null distinct from asc', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'sales', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            getRowId: ({ data }) => data.id,
        };
        const api = gridsManager.createGrid('pivotColumnSort', gridOptions);
        // Insertion order is deliberately not ascending, so the natural (null) order differs from asc.
        applyTransactionChecked(api, {
            add: [
                { id: 'a', country: 'USA', year: 2022, sales: 1 },
                { id: 'b', country: 'USA', year: 2020, sales: 1 },
                { id: 'c', country: 'USA', year: 2021, sales: 1 },
            ],
        });
        const pivots = () => getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
        const ascending = ['pivot_year_2020_sales', 'pivot_year_2021_sales', 'pivot_year_2022_sales'];
        const descending = ['pivot_year_2022_sales', 'pivot_year_2021_sales', 'pivot_year_2020_sales'];
        const natural = ['pivot_year_2022_sales', 'pivot_year_2020_sales', 'pivot_year_2021_sales'];

        const yearCol = api.getColumn('year') as any;
        const strategy = yearCol.beans.columnStateUpdateStrategy;

        // Unset default resolves to ascending.
        await waitFor(() => {
            expect(strategy.getPivotSort(false, yearCol)).toBeUndefined();
            expect(pivots()).toEqual(ascending);
        });

        strategy.progressPivotSortFromEvent(false, yearCol);
        await waitFor(() => {
            expect(strategy.getPivotSort(false, yearCol)).toBe('desc');
            expect(pivots()).toEqual(descending);
        });

        // null is an explicit "no sort": the columns return to their natural generated order, not ascending.
        strategy.progressPivotSortFromEvent(false, yearCol);
        await waitFor(() => {
            expect(strategy.getPivotSort(false, yearCol)).toBeNull();
            expect(pivots()).toEqual(natural);
        });

        strategy.progressPivotSortFromEvent(false, yearCol);
        await waitFor(() => {
            expect(strategy.getPivotSort(false, yearCol)).toBe('asc');
            expect(pivots()).toEqual(ascending);
        });
    });

    test('updating colDefs applies a changed pivotSort, but initialPivotSort is create-only', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));
        const pivots = () => getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
        const ascending = ['pivot_year_2020_sales', 'pivot_year_2021_sales', 'pivot_year_2022_sales'];
        const descending = ['pivot_year_2022_sales', 'pivot_year_2021_sales', 'pivot_year_2020_sales'];

        const columnDefs = (yearColDef: Partial<ColDef>) => [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'year', pivot: true, hide: true, ...yearColDef },
            { field: 'sales', aggFunc: 'sum', hide: true },
        ];

        api.setGridOption('columnDefs', columnDefs({ pivotSort: 'desc' }));
        await waitFor(() => {
            expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('desc');
            expect(pivots()).toEqual(descending);
        });

        // An omitted pivotSort leaves the live value alone, as with `sort`. The order is unchanged by this
        // mutation (the Column instance is reused too), so gate on the colDef being replaced - the one thing
        // `setGridOption('columnDefs', ...)` provably changes - rather than the order itself.
        let yearColDefBeforeUpdate = api.getColumn('year')!.getColDef();
        api.setGridOption('columnDefs', columnDefs({}));
        await waitFor(() => expect(api.getColumn('year')!.getColDef()).not.toBe(yearColDefBeforeUpdate));
        expect(pivots()).toEqual(descending);

        api.setGridOption('columnDefs', columnDefs({ pivotSort: 'asc' }));
        await waitFor(() => expect(pivots()).toEqual(ascending));

        // initialPivotSort is documented as create-only, so it must not reorder an existing column. The order is
        // unchanged by this mutation too, so again gate on the colDef replacement rather than the order.
        yearColDefBeforeUpdate = api.getColumn('year')!.getColDef();
        api.setGridOption('columnDefs', columnDefs({ initialPivotSort: 'desc' }));
        await waitFor(() => expect(api.getColumn('year')!.getColDef()).not.toBe(yearColDefBeforeUpdate));
        expect(pivots()).toEqual(ascending);
    });

    // Ordering of application-supplied pivot result columns is covered in pivot-column-sort-ssrm.test.ts: under
    // CSRM the pivot stage regenerates them from the row data on the next refresh, so they are transient here.
    test.each([null, [] as ColDef[]])('setPivotResultColumns (%s) leaves pivotSort alone', async (colDefs) => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() => expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('desc'));

        // Supplying the columns hands the grid an order to apply pivotSort to - it does not clear the sort. The
        // pivotSort value is untouched by this call (the assertion below is unchanged from the line above), so
        // there is nothing to poll: the call is synchronous with respect to the 'year' column's own state.
        api.setPivotResultColumns(colDefs);
        expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('desc');
    });

    test('grid state captures pivotSort and restores it through initialState', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        const state = await waitFor(() => {
            const currentState = api.getState();
            expect(currentState.pivot?.pivotSortModel).toEqual([{ colId: 'year', sort: 'desc' }]);
            return currentState;
        });

        api.destroy();
        const restoredApi = createPivotGrid(undefined, { initialState: state }, 'pivotColumnSortRestored');
        await waitFor(() => {
            expect(restoredApi.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBe('desc');
            expect(getColumnOrder(restoredApi, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ]);
        });
    });

    test('setState applies pivotSortModel, including the natural (null) order', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        const state = api.getState();
        // the stored columnOrder decides the result columns' order, as a hand move under a pivot sort round-trips
        const storedOrder = getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
        api.setState({
            ...state,
            pivot: { ...state.pivot!, pivotSortModel: [{ colId: 'year', sort: 'desc' }] },
        });
        const pivotOrders = () => [
            api.getColumnState().find((s) => s.colId === 'year')!.pivotSort,
            getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_')),
        ];
        // final when setState returns: no pivot-sort layout shown first
        expect(pivotOrders()).toEqual(['desc', storedOrder]);
        await asyncSetTimeout(0);
        expect(pivotOrders()).toEqual(['desc', storedOrder]);

        api.setState({
            ...state,
            pivot: { ...state.pivot!, pivotSortModel: [{ colId: 'year', sort: null }] },
        });
        await waitFor(() => {
            expect(api.getColumnState().find((s) => s.colId === 'year')!.pivotSort).toBeNull();
            expect(api.getState().pivot?.pivotSortModel).toEqual([{ colId: 'year', sort: null }]);
        });
    });

    test('setState sizes the pivot result columns before it returns', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));
        const state = api.getState();
        const resized = 'pivot_year_2021_sales';
        const columnSizingModel = state.columnSizing!.columnSizingModel.map((size) =>
            size.colId === resized ? { ...size, width: 333 } : size
        );
        api.setState({ ...state, pivot: { ...state.pivot!, pivotMode: false } });
        // pivot mode turned on by the call, so the result columns it sizes are built inside it
        api.setState({ ...state, columnSizing: { columnSizingModel } });
        const width = () => [
            api.getColumn(resized)!.getActualWidth(),
            api.getState().columnSizing!.columnSizingModel.find((size) => size.colId === resized)!.width,
        ];
        expect(width()).toEqual([333, 333]);
        await asyncSetTimeout(0);
        expect(width()).toEqual([333, 333]);
    });

    test('setting colDef.sort does not affect pivotSort and vice versa', async () => {
        const api = createPivotGrid();
        await waitFor(() => expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toHaveLength(3));

        api.applyColumnState({ state: [{ colId: 'year', sort: 'asc' }] });
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc' }] });
        await waitFor(() => {
            const yearState = api.getColumnState().find((s) => s.colId === 'year')!;
            expect(yearState.sort).toBe('asc');
            expect(yearState.pivotSort).toBe('desc');
            expect(getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'))).toEqual([
                'pivot_year_2022_sales',
                'pivot_year_2021_sales',
                'pivot_year_2020_sales',
            ]);
        });
    });

    test('applying the column state getColumnState returned makes its default pivot sort explicit, turning strict pivot order on', async () => {
        const pivotIds = (api: GridApi) => getColumnOrder(api, 'all').filter((id) => id.startsWith('pivot_'));
        const run = async (id: string, apply: (api: GridApi) => void) => {
            const api = createPivotGrid(undefined, undefined, id);
            await waitFor(() => expect(pivotIds(api)).toHaveLength(3));
            // the user's own column order is kept unless strict pivot column order re-sorts the result columns
            api.moveColumns(['pivot_year_2022_sales'], 1);
            await waitFor(() => expect(pivotIds(api)[0]).toBe('pivot_year_2022_sales'));
            const pivotChanged: string[][] = [];
            api.addEventListener('columnPivotChanged', (event) =>
                pivotChanged.push((event.columns ?? []).map((col) => col.getColId()))
            );

            apply(api);
            await asyncSetTimeout(0);
            return { pivotChanged, order: pivotIds(api) };
        };

        const untouched = await run('untouched', () => {});
        gridsManager.reset();
        const roundTripped = await run('roundTripped', (api) => api.applyColumnState({ state: api.getColumnState() }));
        gridsManager.reset();
        const explicitAsc = await run('explicitAsc', (api) =>
            api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'asc' }] })
        );

        expect(untouched).toEqual({
            pivotChanged: [],
            order: ['pivot_year_2022_sales', 'pivot_year_2020_sales', 'pivot_year_2021_sales'],
        });
        // the state names a pivot sort for every column: only the pivot column's is a change to tell
        expect(explicitAsc).toEqual({
            pivotChanged: [['year']],
            order: ['pivot_year_2020_sales', 'pivot_year_2021_sales', 'pivot_year_2022_sales'],
        });
        expect(roundTripped).toEqual(explicitAsc);
    });

    test('a pivot sort given to columns that are not pivot columns raises no columnPivotChanged and refreshes no rows', async () => {
        const api = gridsManager.createGrid('noPivotColumns', {
            columnDefs: [{ field: 'country' }, { field: 'year' }, { field: 'sales' }],
            rowData: [{ country: 'USA', year: 2020, sales: 1 }],
        });
        await asyncSetTimeout(0);
        const events: string[] = [];
        api.addEventListener('columnPivotChanged', () => events.push('columnPivotChanged'));
        api.addEventListener('modelUpdated', () => events.push('modelUpdated'));
        api.addEventListener('columnResized', () => events.push('columnResized'));

        // getColumnState reports every column's default pivot sort, so applying it back names one for each
        api.applyColumnState({ state: api.getColumnState() });
        api.applyColumnState({ state: [{ colId: 'year', pivotSort: 'desc', width: 123 }] });
        await asyncSetTimeout(0);
        const pivotSortOnly = events.splice(0);
        // control: the same listeners, after the same wait, hear a pivot column added and its sort's row refresh
        api.applyColumnState({
            state: [
                { colId: 'year', pivot: true },
                { colId: 'sales', sort: 'asc' },
            ],
        });
        await asyncSetTimeout(0);

        expect({
            events: pivotSortOnly,
            pivotSort: api.getColumnState().map((state) => state.pivotSort),
            control: events,
        }).toEqual({
            events: ['columnResized'],
            pivotSort: ['asc', 'desc', 'asc'],
            control: ['columnPivotChanged', 'modelUpdated'],
        });
    });
});
