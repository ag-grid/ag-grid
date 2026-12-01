import { findByTestId, waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { ColDef, GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    DateFilterModule,
    LocaleModule,
    NumberFilterModule,
    TextFilterModule,
    agTestIdFor,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { AggregationModule, FormulaModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

/**
 * The floating filter button, the filter popup and the controls inside it name the column they filter,
 * so a screen reader user tabbing between columns hears which one each control belongs to.
 */
describe('Filter controls name their column', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ColumnApiModule,
            DateFilterModule,
            LocaleModule,
            NumberFilterModule,
            TextFilterModule,
            AggregationModule,
            FormulaModule,
            PivotModule,
            RowGroupingModule,
        ],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    const ROW_DATA = [{ value: 'Ireland', total: 3, awarded: '2024-01-01' }];

    const floatingFilterButtonLabel = async (api: GridApi, colId: string) => {
        const button = await findByTestId(getGridElement(api)! as HTMLElement, agTestIdFor.floatingFilterButton(colId));
        return button.getAttribute('aria-label');
    };
    const popup = () => document.querySelector<HTMLElement>('.ag-filter-menu')!;
    const operatorLabel = () =>
        popup().querySelector('.ag-filter-select .ag-picker-field-wrapper')!.getAttribute('aria-label');

    test('range inputs name the column on both ends', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'total', filter: 'agNumberColumnFilter' }],
            rowData: ROW_DATA,
        });
        const harness = await ColumnFilterHarness.open(api, 'total');
        await harness.selectOperator('Between');

        expect(harness.inputs('number').map((input) => input.getAttribute('aria-label'))).toEqual([
            'Total Filter from value',
            'Total Filter to value',
        ]);
    });

    test.each<[string, (api: GridApi) => void]>([
        ['column state', (api) => api.applyColumnState({ state: [{ colId: 'value', headerName: 'Nation' }] })],
        [
            'column definition',
            (api) =>
                api.setGridOption('columnDefs', [
                    { field: 'value', headerName: 'Nation', filter: 'agTextColumnFilter', floatingFilter: true },
                ]),
        ],
    ])('labels follow a rename through the %s', async (_name, rename) => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'value', headerName: 'Country', filter: 'agTextColumnFilter', floatingFilter: true }],
            rowData: ROW_DATA,
        });
        const harness = await ColumnFilterHarness.open(api, 'value', 'floatingFilter');
        expect(operatorLabel()).toBe('Country Filtering Operator');

        rename(api);

        await waitFor(() => expect(operatorLabel()).toBe('Nation Filtering Operator'));
        expect(harness.input('text').getAttribute('aria-label')).toBe('Nation Filter Value');
        expect(popup().getAttribute('aria-label')).toBe('Nation Column Filter');
        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open Nation Filter Menu');
    });

    test('a rename refreshes the floating filter button label and not its component, which a redefinition refreshes', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [344] });
        const refreshes: unknown[] = [];
        class FloatingFilter {
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public onParentModelChanged(): void {}
            public refresh(params: { step: number }): void {
                refreshes.push(params.step);
            }
        }
        const colDef: ColDef = {
            field: 'value',
            headerName: 'Country',
            filter: 'agTextColumnFilter',
            floatingFilter: true,
            floatingFilterComponent: FloatingFilter,
            floatingFilterComponentParams: { step: 1 },
        };
        const api = await gridsManager.createGridAndWait('grid1', { columnDefs: [colDef], rowData: ROW_DATA });
        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open Country Filter Menu');

        api.applyColumnState({ state: [{ colId: 'value', headerName: 'Nation' }] });
        await asyncSetTimeout(0);

        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open Nation Filter Menu');
        expect(refreshes).toEqual([]);

        api.setGridOption('columnDefs', [{ ...colDef, floatingFilterComponentParams: { step: 2 } }]);
        await waitFor(() => expect(refreshes).toEqual([2]));

        api.applyColumnState({ state: [{ colId: 'value', headerName: 'State' }] });
        await asyncSetTimeout(0);

        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open State Filter Menu');
        expect(refreshes).toEqual([2]);
    });

    test('a column redefined and renamed in one update refreshes its floating filter component once, as a redefinition alone does, and shows the new name', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [344] });
        const events: Record<string, { built: number; destroyed: number; refreshes: number[] }> = {
            value: { built: 0, destroyed: 0, refreshes: [] },
            other: { built: 0, destroyed: 0, refreshes: [] },
        };
        class FloatingFilter {
            private readonly eGui = document.createElement('div');
            private colId = '';
            public init(params: { column: { getColId(): string } }): void {
                this.colId = params.column.getColId();
                ++events[this.colId].built;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public onParentModelChanged(): void {}
            public refresh(params: { step: number }): void {
                events[this.colId].refreshes.push(params.step);
            }
            public destroy(): void {
                ++events[this.colId].destroyed;
            }
        }
        const colDef = (field: string, headerName: string, step: number): ColDef => ({
            field,
            headerName,
            filter: 'agTextColumnFilter',
            floatingFilter: true,
            floatingFilterComponent: FloatingFilter,
            floatingFilterComponentParams: { step },
        });
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [colDef('value', 'Country', 1), colDef('other', 'Other', 1)],
            rowData: [{ value: 'Ireland', other: 'x' }],
        });
        const headerText = (colId: string) =>
            getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-text`)!.textContent;
        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open Country Filter Menu');
        expect({ headers: [headerText('value'), headerText('other')], events }).toEqual({
            headers: ['Country', 'Other'],
            events: {
                value: { built: 1, destroyed: 0, refreshes: [] },
                other: { built: 1, destroyed: 0, refreshes: [] },
            },
        });

        api.setGridOption('columnDefs', [colDef('value', 'Nation', 2), colDef('other', 'Other', 2)]);
        await waitFor(() => expect(events.other.refreshes).toEqual([2]));
        await asyncSetTimeout(0);

        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open Nation Filter Menu');
        expect({ headers: [headerText('value'), headerText('other')], events }).toEqual({
            headers: ['Nation', 'Other'],
            events: {
                value: { built: 1, destroyed: 0, refreshes: [2] },
                other: { built: 1, destroyed: 0, refreshes: [2] },
            },
        });
    });

    test('a formula column redefined in one update that moves its column letter refreshes its floating filter component once and shows the new letter', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [344] });
        const refreshes: number[] = [];
        const lifecycle = { built: 0, destroyed: 0 };
        class FloatingFilter {
            private readonly eGui = document.createElement('div');
            public init(): void {
                ++lifecycle.built;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public onParentModelChanged(): void {}
            public refresh(params: { step: number }): void {
                refreshes.push(params.step);
            }
            public destroy(): void {
                ++lifecycle.destroyed;
            }
        }
        const out = (step: number): ColDef => ({
            field: 'out',
            allowFormula: true,
            filter: 'agTextColumnFilter',
            floatingFilter: true,
            floatingFilterComponent: FloatingFilter,
            floatingFilterComponentParams: { step },
        });
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'a' }, out(1)],
            rowData: [{ a: 1, b: 2, out: '=1' }],
        });
        const letter = () =>
            getGridElement(api)!.querySelector('.ag-header-cell[col-id="out"] .ag-header-col-ref')?.textContent;
        await waitFor(() => expect(letter()).toBe('B'));
        expect({ lifecycle, refreshes }).toEqual({ lifecycle: { built: 1, destroyed: 0 }, refreshes: [] });

        api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'a' }, out(2)]);
        await waitFor(() => expect(letter()).toBe('C'));
        await asyncSetTimeout(0);

        expect({ lifecycle, refreshes }).toEqual({ lifecycle: { built: 1, destroyed: 0 }, refreshes: [2] });
    });

    const floatingFilterLabels = (api: GridApi, colId: string) => {
        const cell = TestGridsManager.getHTMLElement(api)!.querySelector(`.ag-floating-filter[col-id="${colId}"]`);
        return {
            colId,
            button: cell?.querySelector('.ag-floating-filter-button button')?.getAttribute('aria-label') ?? null,
            input: cell?.querySelector('input')?.getAttribute('aria-label') ?? null,
        };
    };
    const labelsOf = (name: string, colId: string) => ({
        colId,
        button: `Open ${name} Filter Menu`,
        input: `${name} Filter Input`,
    });

    test.each<[string, (api: GridApi) => void]>([
        ['applyColumnState', (api) => api.applyColumnState({ state: [{ colId: 'n', aggFunc: 'avg' }] })],
        ['setColumnAggFunc', (api) => api.setColumnAggFunc('n', 'avg')],
    ])('pivot result columns follow a change of aggregation function through %s', async (_name, change) => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'a', rowGroup: true },
                { field: 'b', pivot: true },
                { field: 'n', aggFunc: 'max', filter: true, floatingFilter: true },
            ],
            rowData: [
                { a: 'p', b: 'x', n: 1 },
                { a: 'p', b: 'y', n: 2 },
                { a: 'q', b: 'x', n: 3 },
                { a: 'q', b: 'y', n: 4 },
            ],
            pivotMode: true,
        });
        const colIds = api.getPivotResultColumns()!.map((col) => col.getColId());
        expect(colIds.length).toBe(2);

        await waitFor(() =>
            expect(colIds.map((colId) => floatingFilterLabels(api, colId))).toEqual(
                colIds.map((colId) => labelsOf('max(N)', colId))
            )
        );

        change(api);

        await waitFor(() =>
            expect(colIds.map((colId) => floatingFilterLabels(api, colId))).toEqual(
                colIds.map((colId) => labelsOf('avg(N)', colId))
            )
        );
    });

    test('custom floating filters of pivot result columns, redefined when one call renames their value column and changes its aggregation function, are refreshed once and not built again', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [344] });
        const lifecycle = { built: 0, destroyed: 0, refreshes: 0 };
        class FloatingFilter {
            private readonly eGui = document.createElement('div');
            public init(): void {
                ++lifecycle.built;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public onParentModelChanged(): void {}
            public refresh(): void {
                ++lifecycle.refreshes;
            }
            public destroy(): void {
                ++lifecycle.destroyed;
            }
        }
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'a', rowGroup: true },
                { field: 'b', pivot: true },
                {
                    field: 'n',
                    aggFunc: 'max',
                    filter: true,
                    floatingFilter: true,
                    floatingFilterComponent: FloatingFilter,
                },
            ],
            rowData: [
                { a: 'p', b: 'x', n: 1 },
                { a: 'q', b: 'y', n: 2 },
            ],
            pivotMode: true,
        });
        const colIds = api.getPivotResultColumns()!.map((col) => col.getColId());
        const buttons = () => colIds.map((colId) => floatingFilterLabels(api, colId).button);
        await waitFor(() => expect(buttons()).toEqual(['Open max(N) Filter Menu', 'Open max(N) Filter Menu']));
        await asyncSetTimeout(0);
        const before = { ...lifecycle };

        api.applyColumnState({ state: [{ colId: 'n', headerName: 'Revenue', aggFunc: 'avg' }] });

        await waitFor(() =>
            expect(buttons()).toEqual(['Open avg(Revenue) Filter Menu', 'Open avg(Revenue) Filter Menu'])
        );
        await asyncSetTimeout(0);
        expect(lifecycle).toEqual({ ...before, refreshes: before.refreshes + 2 });
    });

    test('a column with no header name keeps the unnamed labels', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'value', headerName: '', filter: 'agTextColumnFilter', floatingFilter: true }],
            rowData: ROW_DATA,
        });
        expect(await floatingFilterButtonLabel(api, 'value')).toBe('Open Filter Menu');
        expect(document.querySelector('.ag-floating-filter input')!.getAttribute('aria-label')).toBe('Filter Input');

        const harness = await ColumnFilterHarness.open(api, 'value', 'floatingFilter');

        expect(popup().getAttribute('aria-label')).toBe('Column Filter');
        expect(operatorLabel()).toBe('Filtering Operator');
        expect(harness.input('text').getAttribute('aria-label')).toBe('Filter Value');
    });

    test.each<[string, ColDef, 'text' | 'date']>([
        ['text', { field: 'value', filter: 'agTextColumnFilter' }, 'text'],
        ['date', { field: 'awarded', filter: 'agDateColumnFilter', cellDataType: 'dateString' }, 'date'],
    ])('%s filter', async (_name, colDef, inputType) => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ ...colDef, headerName: 'Country', floatingFilter: true }],
            rowData: ROW_DATA,
        });
        const colId = colDef.field!;
        expect(await floatingFilterButtonLabel(api, colId)).toBe('Open Country Filter Menu');

        const harness = await ColumnFilterHarness.open(api, colId, 'floatingFilter');

        expect(popup().getAttribute('aria-label')).toBe('Country Column Filter');
        expect(operatorLabel()).toBe('Country Filtering Operator');
        expect(harness.input(inputType).getAttribute('aria-label')).toBe('Country Filter Value');
    });
});
