import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    FilterDom,
    GridRows,
    LEGACY_FILTER_WARNING_IDS,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type {
    FilterChangedEvent,
    FilterHandler,
    FilterHandlerParams,
    FilterModifiedEvent,
    GridApi,
    GridOptions,
    GridState,
    IDoesFilterPassParams,
    IFilterComp,
    IFilterParams,
    IFloatingFilterComp,
} from 'ag-grid-community';
import {
    AgPromise,
    ClientSideRowModelModule,
    CustomFilterModule,
    ExternalFilterModule,
    GridStateModule,
    NumberFilterModule,
    PinnedRowModule,
    QuickFilterModule,
    TextFilterModule,
    enableDevValidations,
    setupAgTestIds,
} from 'ag-grid-community';
import { AdvancedFilterModule, FiltersToolPanelModule, SetFilterModule } from 'ag-grid-enterprise';

import { FILTERS_SIDEBAR, openFiltersPanel } from './toolPanelHarness';

const LEGACY_FILTER_COMPONENT = 'A custom filter component is used without `enableFilterHandlers` set';
const LEGACY_FLOATING_FILTER_COMPONENT =
    'A custom floating filter component is used without `enableFilterHandlers` set';

/** Keeps the test's console warnings off the output; the returned function lists the texts of those numbered `id`. */
function captureWarnings(): (id: number) => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return (id) => warnSpy.mock.calls.map((args) => args.join(' ')).filter((text) => text.includes(`warning #${id} `));
}

interface Athlete {
    athlete: string;
    age: number;
    country: string;
}

const ATHLETES: Athlete[] = [
    { athlete: 'Michael Phelps', age: 23, country: 'United States' },
    { athlete: 'Natalie Coughlin', age: 25, country: 'United States' },
    { athlete: 'Aleksey Nemov', age: 24, country: 'Russia' },
    { athlete: 'Alicia Coutts', age: 24, country: 'Australia' },
    { athlete: 'Missy Franklin', age: 17, country: 'United States' },
    { athlete: 'Ian Thorpe', age: 17, country: 'Australia' },
];

const filterCols = [
    { field: 'athlete', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
    { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } },
    { field: 'country', filter: 'agSetColumnFilter' },
];

/**
 * Black-box coverage for filter STATE persistence (getState/initialState round-trip) and filter EVENTS
 * (filterModified while typing, filterChanged source/columns payloads, api.onFilterChanged re-evaluation).
 * Complements filter-manager-api (whole-grid model) and grid-state (setState) — here the emphasis is the
 * initialState recreate-a-grid path and the event contracts, both proven with GridRows.
 */
describe('Filter State & Events', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            TextFilterModule,
            NumberFilterModule,
            SetFilterModule,
            FiltersToolPanelModule,
            GridStateModule,
            CustomFilterModule,
            ExternalFilterModule,
            ClientSideRowModelModule,
        ],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => {
        try {
            gridsManager.reset();
        } finally {
            vi.restoreAllMocks();
        }
    });

    test("a custom filter's initial model, cleared through the API, stays cleared when its column leaves the grid and comes back", async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        class CountryFilter implements IFilterComp {
            private model: string | null = null;
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return this.model != null;
            }
            public doesFilterPass({ data }: IDoesFilterPassParams<Athlete>): boolean {
                return data.country === this.model;
            }
            public getModel(): string | null {
                return this.model;
            }
            public setModel(model: string | null): void {
                this.model = model;
            }
        }
        const columnDefs = [{ field: 'athlete' }, { field: 'country', filter: CountryFilter }];
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs,
            rowData: ATHLETES,
            initialState: { filter: { filterModel: { country: 'Russia' } } },
        });
        expect([api.getFilterModel(), api.getDisplayedRowCount()]).toEqual([{ country: 'Russia' }, 1]);

        api.setFilterModel(null);
        await asyncSetTimeout(0);
        expect([api.getFilterModel(), api.getDisplayedRowCount()]).toEqual([{}, ATHLETES.length]);

        api.setGridOption('columnDefs', columnDefs.slice(0, 1));
        await asyncSetTimeout(0);
        api.setGridOption('columnDefs', columnDefs);
        await asyncSetTimeout(0);
        expect([api.getFilterModel(), api.getDisplayedRowCount()]).toEqual([{}, ATHLETES.length]);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test.each([
        'a filter change',
        'adding a floating filter',
        'destroyFilter',
        'removing its column',
        'destroying the grid',
    ])(
        'a custom filter without isFilterActive is inactive through %s, reported once, and never throws',
        async (action) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [67, ...LEGACY_FILTER_WARNING_IDS] });
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            class NoActiveStateFilter implements Omit<IFilterComp, 'isFilterActive'> {
                private readonly eGui = document.createElement('div');
                public init(): void {}
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public doesFilterPass(): boolean {
                    return false;
                }
                public getModel(): null {
                    return null;
                }
                public setModel(): void {}
            }
            const country = { field: 'country', filter: NoActiveStateFilter };
            const columnDefs = [
                { field: 'athlete' },
                { ...country, floatingFilter: action !== 'adding a floating filter' },
            ];
            const api: GridApi = await gridsManager.createGridAndWait('grid1', { columnDefs, rowData: ATHLETES });
            await api.getColumnFilterInstance('country');

            const errors: string[] = [];
            try {
                if (action === 'a filter change') {
                    api.onFilterChanged();
                } else if (action === 'adding a floating filter') {
                    api.setGridOption('columnDefs', [{ field: 'athlete' }, { ...country, floatingFilter: true }]);
                } else if (action === 'destroyFilter') {
                    api.destroyFilter('country');
                } else if (action === 'removing its column') {
                    api.setGridOption('columnDefs', columnDefs.slice(0, 1));
                } else {
                    api.destroy();
                }
                await asyncSetTimeout(0);
            } catch (e) {
                errors.push(String(e));
            }

            const warnings67 = warnSpy.mock.calls.filter((args) => args.join(' ').includes('warning #67')).length;
            if (action === 'destroying the grid') {
                expect({ errors, warnings67 }).toEqual({ errors: [], warnings67: 1 });
                return;
            }
            const countryColumn = api.getColumn('country');
            expect({
                errors,
                warnings67,
                countryActive: countryColumn?.isFilterActive(),
                shown: api.getDisplayedRowCount(),
            }).toEqual({
                errors: [],
                warnings67: 1,
                countryActive: action === 'removing its column' ? undefined : false,
                shown: ATHLETES.length,
            });
        }
    );

    test('a floating filter added to a column whose custom filter is already active shows its model', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        class CountryFilter implements IFilterComp {
            private model: string | null = null;
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return this.model != null;
            }
            public doesFilterPass(params: IDoesFilterPassParams<Athlete>): boolean {
                return params.data.country === this.model;
            }
            public getModel(): string | null {
                return this.model;
            }
            public setModel(model: string | null): void {
                this.model = model;
            }
        }
        const shownByFloatingFilter: (string | null)[] = [];
        class CountryFloatingFilter implements IFloatingFilterComp {
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public onParentModelChanged(parentModel: string | null): void {
                shownByFloatingFilter.push(parentModel);
            }
        }
        const country = { field: 'country', filter: CountryFilter };
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'athlete' }, country],
            rowData: ATHLETES,
        });
        await api.getColumnFilterInstance('country');
        api.setFilterModel({ country: 'Russia' });
        await asyncSetTimeout(0);

        api.setGridOption('columnDefs', [
            { field: 'athlete' },
            { ...country, floatingFilter: true, floatingFilterComponent: CountryFloatingFilter },
        ]);
        await asyncSetTimeout(0);

        expect(shownByFloatingFilter).toEqual(['Russia']);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
        expect(warned(344)).toEqual([expect.stringContaining(LEGACY_FLOATING_FILTER_COMPONENT)]);
    });

    test('a custom filter given a model while its init is pending filters nothing once destroyFilter is called, its model gone', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        const pendingInits: (() => void)[] = [];
        const destroyedFilterPasses: string[] = [];
        class SlowCountryFilter implements IFilterComp {
            private model: string | null = null;
            private destroyed = false;
            private readonly eGui = document.createElement('div');
            public init(): AgPromise<void> {
                return new AgPromise<void>((resolve) => pendingInits.push(resolve));
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public destroy(): void {
                this.destroyed = true;
            }
            public isFilterActive(): boolean {
                return this.model != null;
            }
            public doesFilterPass(params: IDoesFilterPassParams<Athlete>): boolean {
                const data = params.data;
                if (this.destroyed) {
                    destroyedFilterPasses.push(data.athlete);
                }
                return data.country === this.model;
            }
            public getModel(): string | null {
                return this.model;
            }
            public setModel(model: string | null): void {
                this.model = model;
            }
        }
        const resolveInits = async () => {
            for (const resolve of pendingInits.splice(0)) {
                resolve();
            }
            await asyncSetTimeout(0);
        };
        const columnDefs = [{ field: 'athlete' }, { field: 'country', filter: SlowCountryFilter }];
        const api: GridApi = await gridsManager.createGridAndWait('grid1', { columnDefs, rowData: ATHLETES });
        api.setFilterModel({ country: 'Russia' });
        await asyncSetTimeout(0);
        expect(pendingInits.length).toBe(1);

        api.destroyFilter('country');
        await asyncSetTimeout(0);
        // the filters are re-read while the destroyed one is still being built
        api.setGridOption('rowData', [...ATHLETES]);
        await asyncSetTimeout(0);
        await resolveInits();
        await resolveInits();

        expect({
            model: api.getFilterModel(),
            displayed: api.getDisplayedRowCount(),
            headerActive: api.getColumn('country')!.isFilterActive(),
            destroyedFilterPasses,
        }).toEqual({ model: {}, displayed: ATHLETES.length, headerActive: false, destroyedFilterPasses: [] });
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test('a custom filter refreshed by new column definitions sees the columns laid out', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        const displayedAtRefresh: string[][] = [];
        class CountryFilter implements IFilterComp {
            private api!: GridApi;
            private readonly eGui = document.createElement('div');
            public init({ api }: IFilterParams): void {
                this.api = api;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return false;
            }
            public doesFilterPass(): boolean {
                return true;
            }
            public getModel(): null {
                return null;
            }
            public setModel(): void {}
            public refresh(): boolean {
                displayedAtRefresh.push(this.api.getAllDisplayedColumns().map((col) => col.getColId()));
                return true;
            }
        }
        const col = (option: string) => ({ field: 'country', filter: CountryFilter, filterParams: { option } });
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'athlete' }, col('a')],
            rowData: ATHLETES,
        });
        await api.getColumnFilterInstance('country');

        api.setGridOption('columnDefs', [{ field: 'athlete' }, col('b')]);

        expect(displayedAtRefresh).toEqual([['athlete', 'country']]);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test('a custom filter throwing on new column definitions throws to the caller, and the next column definitions refresh every filter with its new params', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        const refreshedWith: string[] = [];
        class OptionFilter implements IFilterComp {
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return false;
            }
            public doesFilterPass(): boolean {
                return true;
            }
            public getModel(): null {
                return null;
            }
            public setModel(): void {}
            public refresh({ colDef, option }: IFilterParams & { option: string }): boolean {
                if (option === 'throw') {
                    throw new Error('refresh failed');
                }
                refreshedWith.push(`${colDef.field}:${option}`);
                return true;
            }
        }
        const cols = (athlete: string, country: string) => [
            { field: 'athlete', filter: OptionFilter, filterParams: { option: athlete } },
            { field: 'country', filter: OptionFilter, filterParams: { option: country } },
        ];
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: cols('a', 'a'),
            rowData: ATHLETES,
        });
        await api.getColumnFilterInstance('athlete');
        await api.getColumnFilterInstance('country');

        expect(() => api.setGridOption('columnDefs', cols('throw', 'b'))).toThrow('refresh failed');
        refreshedWith.length = 0;

        api.setGridOption('columnDefs', cols('c', 'd'));

        expect([...refreshedWith].sort()).toEqual(['athlete:c', 'country:d']);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test('new column definitions recreating a handler that holds a model filter the rows once', async () => {
        const doesExternalFilterPass = vi.fn(() => true);
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers: true,
            columnDefs: [{ field: 'age', filter: 'agNumberColumnFilter' }],
            rowData: ATHLETES,
            isExternalFilterPresent: () => true,
            doesExternalFilterPass,
        });
        api.setFilterModel({ age: { filterType: 'number', type: 'greaterThan', filter: 20 } });
        await asyncSetTimeout(0);
        doesExternalFilterPass.mockClear();

        api.setGridOption('columnDefs', [{ field: 'age', filter: 'agTextColumnFilter' }]);
        await asyncSetTimeout(0);

        // one pass: every row once, and the first whose result changed once more
        expect(doesExternalFilterPass).toHaveBeenCalledTimes(ATHLETES.length + 1);
        expect([api.getFilterModel(), api.getDisplayedRowCount()]).toEqual([{}, ATHLETES.length]);
    });

    test('setColumnFilterModel applies to a custom filter whose setModel returns false instead of a promise', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        class CountryFilter implements IFilterComp {
            private model: string | null = null;
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return this.model != null;
            }
            public doesFilterPass({ data }: IDoesFilterPassParams<Athlete>): boolean {
                return data.country === this.model;
            }
            public getModel(): string | null {
                return this.model;
            }
            // @ts-expect-error -- vanilla-JS filters are not held to the declared `void | AgPromise<void>` return type
            public setModel(model: string | null): boolean {
                this.model = model;
                return false;
            }
        }
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'athlete' }, { field: 'country', filter: CountryFilter }],
            rowData: ATHLETES,
        });

        await api.setColumnFilterModel('country', 'Russia');
        api.onFilterChanged();

        expect([api.getFilterModel(), api.getDisplayedRowCount()]).toEqual([{ country: 'Russia' }, 1]);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    test('setColumnFilterModel resolves once the promise a custom filter setModel returns has settled', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        let applyModel = () => {};
        class CountryFilter implements IFilterComp {
            private model: string | null = null;
            private readonly eGui = document.createElement('div');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public isFilterActive(): boolean {
                return this.model != null;
            }
            public doesFilterPass({ data }: IDoesFilterPassParams<Athlete>): boolean {
                return data.country === this.model;
            }
            public getModel(): string | null {
                return this.model;
            }
            // @ts-expect-error -- framework filters may return a native promise, not the declared `AgPromise<void>`
            public setModel(model: string | null): Promise<void> {
                return new Promise((resolve) => {
                    applyModel = () => {
                        this.model = model;
                        resolve();
                    };
                });
            }
        }
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'athlete' }, { field: 'country', filter: CountryFilter }],
            rowData: ATHLETES,
        });

        let settled = false;
        const modelSet = api.setColumnFilterModel('country', 'Russia').then(() => {
            settled = true;
        });
        await asyncSetTimeout(0);
        expect(settled).toBe(false);

        applyModel();
        await modelSet;
        api.onFilterChanged();

        expect([api.getFilterModel(), api.getDisplayedRowCount()]).toEqual([{ country: 'Russia' }, 1]);
        expect(warned(343)).toEqual([expect.stringContaining(LEGACY_FILTER_COMPONENT)]);
    });

    // ===== STATE: getState() -> initialState round-trip (recreate grid) =====

    test('text filter set via UI is captured by getState and restored into a fresh grid via initialState', async () => {
        const api1: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: filterCols,
            rowData: ATHLETES,
        });

        // No filter yet ⇒ no filter section in state.
        expect(api1.getState().filter).toBeUndefined();

        const filter = await ColumnFilterHarness.open(api1, 'athlete');
        await filter.selectOperator('Contains');
        await filter.setText('i');
        await asyncSetTimeout(0);

        expect(api1.getFilterModel()).toEqual({ athlete: { filterType: 'text', type: 'contains', filter: 'i' } });
        await new GridRows(api1, 'source grid athlete contains i').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            ├── LEAF id:1 athlete:"Natalie Coughlin" age:25 country:"United States"
            ├── LEAF id:3 athlete:"Alicia Coutts" age:24 country:"Australia"
            ├── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
            └── LEAF id:5 athlete:"Ian Thorpe" age:17 country:"Australia"
        `);

        const capturedFilter = api1.getState().filter;
        expect(capturedFilter?.filterModel).toEqual({
            athlete: { filterType: 'text', type: 'contains', filter: 'i' },
        });

        // Recreate a brand-new grid seeded with the captured state via initialState — rows must match.
        const api2: GridApi = await gridsManager.createGridAndWait('grid2', {
            columnDefs: filterCols,
            rowData: ATHLETES,
            initialState: { filter: capturedFilter } as GridState,
        });

        expect(api2.getFilterModel()).toEqual({ athlete: { filterType: 'text', type: 'contains', filter: 'i' } });
        await new GridRows(api2, 'restored grid athlete contains i').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            ├── LEAF id:1 athlete:"Natalie Coughlin" age:25 country:"United States"
            ├── LEAF id:3 athlete:"Alicia Coutts" age:24 country:"Australia"
            ├── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
            └── LEAF id:5 athlete:"Ian Thorpe" age:17 country:"Australia"
        `);
    });

    test('multi-column model (text+number+set) round-trips through getState/initialState', async () => {
        const api1: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: filterCols,
            rowData: ATHLETES,
        });

        api1.setFilterModel({
            athlete: { filterType: 'text', type: 'contains', filter: 'i' },
            age: { filterType: 'number', type: 'lessThan', filter: 25 },
            country: { filterType: 'set', values: ['United States'] },
        });
        await asyncSetTimeout(0);
        await new GridRows(api1, 'source grid combined').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            └── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
        `);

        const capturedFilter = api1.getState().filter;
        expect(capturedFilter?.filterModel).toEqual({
            athlete: { filterType: 'text', type: 'contains', filter: 'i' },
            age: { filterType: 'number', type: 'lessThan', filter: 25 },
            country: { filterType: 'set', values: ['United States'] },
        });

        const api2: GridApi = await gridsManager.createGridAndWait('grid2', {
            columnDefs: filterCols,
            rowData: ATHLETES,
            initialState: { filter: capturedFilter } as GridState,
        });

        expect(api2.getFilterModel()).toEqual({
            athlete: { filterType: 'text', type: 'contains', filter: 'i' },
            age: { filterType: 'number', type: 'lessThan', filter: 25 },
            country: { filterType: 'set', values: ['United States'] },
        });
        await new GridRows(api2, 'restored grid combined').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            └── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
        `);
    });

    test('a two-condition compound model round-trips through initialState and drives the panel', async () => {
        const api1: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: filterCols,
            rowData: ATHLETES,
        });

        await api1.setColumnFilterModel('athlete', {
            filterType: 'text',
            operator: 'OR',
            conditions: [
                { filterType: 'text', type: 'startsWith', filter: 'M' },
                { filterType: 'text', type: 'startsWith', filter: 'I' },
            ],
        });
        api1.onFilterChanged();
        await asyncSetTimeout(0);
        await new GridRows(api1, 'source grid compound OR').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            ├── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
            └── LEAF id:5 athlete:"Ian Thorpe" age:17 country:"Australia"
        `);

        const capturedFilter = api1.getState().filter;

        const api2: GridApi = await gridsManager.createGridAndWait('grid2', {
            columnDefs: filterCols,
            rowData: ATHLETES,
            initialState: { filter: capturedFilter } as GridState,
        });
        await new GridRows(api2, 'restored grid compound OR').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            ├── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
            └── LEAF id:5 athlete:"Ian Thorpe" age:17 country:"Australia"
        `);

        // The restored model must also drive the popup UI when opened.
        await ColumnFilterHarness.open(api2, 'athlete');
        await new FilterDom(api2, 'restored compound panel', { colId: 'athlete' }).checkFilterDom(`
            COLUMN FILTER
            operator: "Begins with"
            input: "M"
            OR
            operator: "Begins with"
            input: "I"
            model:
              filterType: "text"
              operator: "OR"
              conditions:
                - filterType: "text"
                  type: "startsWith"
                  filter: "M"
                - filterType: "text"
                  type: "startsWith"
                  filter: "I"
        `);
    });

    // ===== EVENTS: filterModified while typing, before apply =====

    test('filterModified fires on each UI edit while filterChanged waits for Apply', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
        const warned = captureWarnings();
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'athlete',
                    filter: 'agTextColumnFilter',
                    filterParams: { maxNumConditions: 1, buttons: ['apply', 'clear'] },
                },
                { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } },
                { field: 'country', filter: 'agSetColumnFilter' },
            ],
            rowData: ATHLETES,
        });

        const modified: FilterModifiedEvent[] = [];
        const changed: FilterChangedEvent[] = [];
        const onModified = (e: FilterModifiedEvent) => modified.push(e);
        const onChanged = (e: FilterChangedEvent) => changed.push(e);
        api.addEventListener('filterModified', onModified);
        api.addEventListener('filterChanged', onChanged);

        const instance = await api.getColumnFilterInstance('athlete');

        const filter = await ColumnFilterHarness.open(api, 'athlete');
        await filter.selectOperator('Contains');
        await filter.setText('Phelps');
        await asyncSetTimeout(0);

        // Typing fires filterModified (carrying the live instance + column), but no apply ⇒ no filterChanged yet.
        expect(modified.length).toBeGreaterThanOrEqual(1);
        expect(modified.every((e) => e.column.getColId() === 'athlete')).toBe(true);
        expect(modified[modified.length - 1].filterInstance).toBe(instance);
        expect(changed).toHaveLength(0);
        expect(api.getColumnFilterModel('athlete')).toBeNull();
        await new GridRows(api, 'pending edit not applied').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            ├── LEAF id:1 athlete:"Natalie Coughlin" age:25 country:"United States"
            ├── LEAF id:2 athlete:"Aleksey Nemov" age:24 country:"Russia"
            ├── LEAF id:3 athlete:"Alicia Coutts" age:24 country:"Australia"
            ├── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
            └── LEAF id:5 athlete:"Ian Thorpe" age:17 country:"Australia"
        `);

        // Apply commits the model ⇒ exactly one filterChanged, source 'columnFilter'.
        await filter.apply();
        await asyncSetTimeout(0);
        expect(changed).toHaveLength(1);
        expect(changed[0].source).toBe('columnFilter');
        expect(api.getColumnFilterModel('athlete')).toEqual({
            filterType: 'text',
            type: 'contains',
            filter: 'Phelps',
        });
        await new GridRows(api, 'applied edit').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
        `);

        api.removeEventListener('filterModified', onModified);
        api.removeEventListener('filterChanged', onChanged);
        expect(warned(345)).toEqual([expect.stringContaining('The `filterModified` event is listened to without')]);
    });

    // ===== EVENTS: filterChanged source + columns payload =====

    test('filterChanged reports source "columnFilter" and the edited column for UI edits', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: filterCols,
            rowData: ATHLETES,
        });

        const changed: FilterChangedEvent[] = [];
        const onChanged = (e: FilterChangedEvent) => changed.push(e);
        api.addEventListener('filterChanged', onChanged);

        const filter = await ColumnFilterHarness.open(api, 'age');
        await filter.selectOperator('Greater than');
        await filter.setNumber(24);
        await asyncSetTimeout(0);

        expect(changed.length).toBeGreaterThanOrEqual(1);
        const last = changed[changed.length - 1];
        expect(last.source).toBe('columnFilter');
        expect(last.columns.map((c) => c.getColId())).toEqual(['age']);
        await new GridRows(api, 'columnFilter source age>24').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 athlete:"Natalie Coughlin" age:25 country:"United States"
        `);

        api.removeEventListener('filterChanged', onChanged);
    });

    test('a handler changing its own model is refreshed as the source of the change', async () => {
        let handlerParams: FilterHandlerParams<Athlete> | undefined;
        const refreshSources: string[] = [];
        const handler = (): FilterHandler<Athlete> => ({
            init: (params) => {
                handlerParams = params;
            },
            doesFilterPass: ({ model, data }) => data.athlete.includes(model.filter),
            refresh: ({ source }) => {
                refreshSources.push(source);
            },
        });
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers: true,
            columnDefs: [{ field: 'athlete', filter: { component: 'agTextColumnFilter', handler } }],
            rowData: ATHLETES,
        });

        api.getColumnFilterHandler('athlete');
        handlerParams!.onModelChange({ filterType: 'text', type: 'contains', filter: 'Natalie' });
        await asyncSetTimeout(0);

        expect(refreshSources).toEqual(['handler']);
        await new GridRows(api, 'handler-set model').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 athlete:"Natalie Coughlin"
        `);
    });

    test('api.onFilterChanged fires source "api" with an empty columns array', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: filterCols,
            rowData: ATHLETES,
        });

        const changed: FilterChangedEvent[] = [];
        const onChanged = (e: FilterChangedEvent) => changed.push(e);
        api.addEventListener('filterChanged', onChanged);

        api.onFilterChanged();
        await asyncSetTimeout(0);

        expect(changed).toHaveLength(1);
        expect(changed[0].source).toBe('api');
        // Per the FilterChangedEvent contract, onFilterChanged() carries zero affected columns.
        expect(changed[0].columns).toEqual([]);
        await new GridRows(api, 'onFilterChanged no-op keeps all rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 athlete:"Michael Phelps" age:23 country:"United States"
            ├── LEAF id:1 athlete:"Natalie Coughlin" age:25 country:"United States"
            ├── LEAF id:2 athlete:"Aleksey Nemov" age:24 country:"Russia"
            ├── LEAF id:3 athlete:"Alicia Coutts" age:24 country:"Australia"
            ├── LEAF id:4 athlete:"Missy Franklin" age:17 country:"United States"
            └── LEAF id:5 athlete:"Ian Thorpe" age:17 country:"Australia"
        `);

        api.removeEventListener('filterChanged', onChanged);
    });

    test('api.onFilterChanged re-evaluates a column filter whose filterValueGetter reads external state', async () => {
        let ageOffset = 0;
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'age',
                    filter: 'agNumberColumnFilter',
                    filterParams: { debounceMs: 0 },
                    // Filtered value depends on mutable external state, so onFilterChanged must re-run it.
                    filterValueGetter: (p: { data: Athlete }) => p.data.age + ageOffset,
                },
                { field: 'athlete' },
            ],
            rowData: ATHLETES,
        });

        await api.setColumnFilterModel('age', { filterType: 'number', type: 'greaterThan', filter: 24 });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        // offset 0: only ages strictly above 24 pass (25).
        await new GridRows(api, 'valueGetter offset 0').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 age:25 athlete:"Natalie Coughlin"
        `);

        // Mutate external state and force re-evaluation without touching the model.
        ageOffset = 10;
        api.onFilterChanged();
        await asyncSetTimeout(0);
        // Lowest age (17) + 10 = 27 > 24, so every row now passes without any model change.
        await new GridRows(api, 'valueGetter offset 10').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 age:23 athlete:"Michael Phelps"
            ├── LEAF id:1 age:25 athlete:"Natalie Coughlin"
            ├── LEAF id:2 age:24 athlete:"Aleksey Nemov"
            ├── LEAF id:3 age:24 athlete:"Alicia Coutts"
            ├── LEAF id:4 age:17 athlete:"Missy Franklin"
            └── LEAF id:5 age:17 athlete:"Ian Thorpe"
        `);
    });

    // ===== SET FILTER: mini-filter list visibility after a reload (state restore / data change) =====
    // "li" matches exactly Natalie Coughlin, Alicia Coutts, Missy Franklin.
    const LI_MATCHES = ['(Select All)', 'Alicia Coutts', 'Missy Franklin', 'Natalie Coughlin'];

    test('set filter open at state-restore re-filters the list, not "No matches"', async () => {
        const setCols = [{ field: 'athlete', filter: 'agSetColumnFilter' }];

        const api1: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: setCols,
            rowData: ATHLETES,
            sideBar: FILTERS_SIDEBAR,
        });
        const panel1 = await openFiltersPanel(api1);
        await panel1.expandGroup('Athlete');
        await panel1.setMiniFilter('Athlete', 'li');

        // Baseline: the open filter shows the 3 matching athletes, no "No matches".
        expect(panel1.setFilterItemLabels('Athlete')).toEqual(LI_MATCHES);
        expect(panel1.isNoMatchesShown('Athlete')).toBe(false);

        // The captured state carries the mini-filter text and the expanded (open) athlete filter.
        const state = api1.getState();
        expect(state.filter?.columnFilterState?.athlete).toEqual({ miniFilterValue: 'li' });
        expect(state.sideBar?.toolPanels?.filters?.expandedColIds).toContain('athlete');

        // Recreate a fresh grid seeded with the state: the athlete filter is open at restore time.
        const api2: GridApi = await gridsManager.createGridAndWait('grid2', {
            columnDefs: setCols,
            rowData: ATHLETES,
            sideBar: FILTERS_SIDEBAR,
            initialState: state,
        });
        const panel2 = await openFiltersPanel(api2);

        // The set filter loads its display values asynchronously after the panel attaches, so wait for
        // the matching options to appear rather than guessing a fixed delay. The restored open filter
        // must show the same 3 options — not the stale "No matches".
        await waitFor(() => expect(panel2.setFilterItemLabels('Athlete')).toEqual(LI_MATCHES));
        expect(panel2.isNoMatchesShown('Athlete')).toBe(false);
        expect(panel2.isSetListShown('Athlete')).toBe(true);
    });

    test('data change re-filters an open set filter mini-filter list, not stale "No matches"', async () => {
        const setCols = [{ field: 'athlete', filter: 'agSetColumnFilter' }];
        const noMatchData = [{ athlete: 'Michael Phelps' }, { athlete: 'Ian Thorpe' }, { athlete: 'Aleksey Nemov' }];

        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: setCols,
            rowData: noMatchData,
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Athlete');
        await panel.setMiniFilter('Athlete', 'li');

        // No current athlete matches "li" ⇒ the open filter correctly shows "No matches".
        expect(panel.isNoMatchesShown('Athlete')).toBe(true);
        expect(panel.isSetListShown('Athlete')).toBe(false);

        // Row data now includes matching athletes; the open filter must re-show the list. The reload
        // is async, so wait for the matching options to appear rather than a fixed delay.
        api.setGridOption('rowData', ATHLETES);

        await waitFor(() => expect(panel.setFilterItemLabels('Athlete')).toEqual(LI_MATCHES));
        expect(panel.isNoMatchesShown('Athlete')).toBe(false);
        expect(panel.isSetListShown('Athlete')).toBe(true);
    });

    test('set filter closed at state-restore still filters correctly when later opened', async () => {
        const setCols = [{ field: 'athlete', filter: 'agSetColumnFilter' }];
        // The columnFilterState shape verified against real getState() above; here the filter is closed at restore.
        const state = { filter: { columnFilterState: { athlete: { miniFilterValue: 'li' } } } } as GridState;

        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: setCols,
            rowData: ATHLETES,
            initialState: state,
        });

        // Filter was closed at restore; open it now via the column menu. Values load asynchronously,
        // so wait for the matching options rather than a fixed delay.
        const filter = await ColumnFilterHarness.open(api, 'athlete');

        await waitFor(() => expect(filter.setFilterItemLabels()).toEqual(LI_MATCHES));
        const noMatches = document.querySelector('.ag-filter-menu .ag-filter-no-matches');
        expect(noMatches?.classList.contains('ag-hidden')).toBe(true);
    });

    test('restored filter state survives a column definition change before the filter is opened', async () => {
        // The model is what creates the filter wrapper, and so the colDefChanged listener, while closed.
        const state = {
            filter: {
                filterModel: { athlete: { filterType: 'set', values: ['Alicia Coutts'] } },
                columnFilterState: { athlete: { miniFilterValue: 'li' } },
            },
        } as GridState;

        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'athlete', filter: 'agSetColumnFilter' }],
            rowData: ATHLETES,
            initialState: state,
        });
        expect(api.getState().filter?.columnFilterState?.athlete).toEqual({ miniFilterValue: 'li' });

        // The filter has never been opened, so its ui does not exist yet and an unrelated col def edit
        // must not be treated as a reason to throw the restored state away.
        api.setGridOption('columnDefs', [{ field: 'athlete', headerName: 'Renamed', filter: 'agSetColumnFilter' }]);
        await asyncSetTimeout(0);

        expect(api.getState().filter?.columnFilterState?.athlete).toEqual({ miniFilterValue: 'li' });
        expect(api.getColumnFilterModel('athlete')).toEqual({ filterType: 'set', values: ['Alicia Coutts'] });

        // and it still drives the mini filter when the filter is finally opened
        const filter = await ColumnFilterHarness.open(api, 'athlete');
        await waitFor(() => expect(filter.setFilterItemLabels()).toEqual(LI_MATCHES));
    });
});

describe('filter options changed with row or column options in one call', () => {
    interface Animal {
        name: string;
        habitat: string;
        lifespan: number;
    }
    const ANIMALS: Animal[] = [
        { name: 'Tiger', habitat: 'Jungle', lifespan: 20 },
        { name: 'Shark', habitat: 'Ocean', lifespan: 70 },
        { name: 'Camel', habitat: 'Desert', lifespan: 40 },
    ];
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            QuickFilterModule,
            ExternalFilterModule,
            PinnedRowModule,
            TextFilterModule,
            NumberFilterModule,
            AdvancedFilterModule,
        ],
    });
    afterEach(() => gridsManager.reset());

    const columnDefs = (hideHabitat: boolean, withLifespan: boolean) => [
        { field: 'name' as const, filter: true },
        { field: 'habitat' as const, filter: true, hide: hideHabitat },
        ...(withLifespan ? [{ field: 'lifespan' as const, filter: true }] : []),
    ];

    const habitatIsOcean = { filterType: 'text', colId: 'habitat', type: 'equals', filter: 'Ocean' } as const;

    // each option group with the initial options it acts on, the rows the grid then shows and its filterChanged source
    const cases: [string, GridOptions<Animal>, Partial<GridOptions<Animal>>, string[], string?][] = [
        ['quickFilterText', {}, { quickFilterText: 'Ocean' }, ['Shark'], 'quickFilter'],
        [
            'includeHiddenColumnsInQuickFilter',
            { quickFilterText: 'Ocean', includeHiddenColumnsInQuickFilter: true },
            { includeHiddenColumnsInQuickFilter: false },
            [],
            'quickFilter',
        ],
        [
            'applyQuickFilterBeforePivotOrAgg',
            { quickFilterText: 'Ocean' },
            { applyQuickFilterBeforePivotOrAgg: true },
            ['Shark'],
            'quickFilter',
        ],
        [
            'quickFilterParser',
            { quickFilterText: 'Ocean' },
            { quickFilterParser: () => ['TIGER'] },
            ['Tiger'],
            'quickFilter',
        ],
        [
            'quickFilterMatcher',
            { quickFilterText: 'Ocean' },
            { quickFilterMatcher: (_parts, text) => text.includes('CAMEL') },
            ['Camel'],
            'quickFilter',
        ],
        [
            'isExternalFilterPresent and doesExternalFilterPass',
            {},
            { isExternalFilterPresent: () => true, doesExternalFilterPass: (node) => node.data!.name === 'Shark' },
            ['Shark'],
            'api',
        ],
        // no filter is set, so every row shows
        ['groupAggFiltering', {}, { groupAggFiltering: true }, ['Tiger', 'Shark', 'Camel']],
        [
            'alwaysPassFilter',
            { quickFilterText: 'Ocean' },
            { alwaysPassFilter: (node) => node.data!.name === 'Tiger' },
            ['Tiger', 'Shark'],
            'api',
        ],
        [
            'includeHiddenColumnsInAdvancedFilter',
            { enableAdvancedFilter: true, includeHiddenColumnsInAdvancedFilter: true },
            { includeHiddenColumnsInAdvancedFilter: false },
            ['Tiger', 'Shark', 'Camel'],
            'advancedFilter',
        ],
    ];

    test.each(cases)(
        'columnDefs with %s refresh the rows once, after the filter changes and the column events, in either key order',
        async (name, initial, option, shown, source) => {
            const hideHabitat = name.startsWith('includeHidden');
            const results = new Map<string, { events: string[]; shown: string[] }>();
            for (const order of ['columnDefs first', 'option first']) {
                const api: GridApi<Animal> = gridsManager.createGrid('grid1', {
                    columnDefs: columnDefs(hideHabitat, false),
                    rowData: ANIMALS,
                    ...initial,
                });
                await asyncSetTimeout(0);
                if (initial.enableAdvancedFilter) {
                    api.setAdvancedFilterModel(habitatIsOcean);
                    await asyncSetTimeout(0);
                }
                const events: string[] = [];
                api.addEventListener('filterChanged', (event) => events.push(`filterChanged ${event.source}`));
                for (const type of ['modelUpdated', 'displayedColumnsChanged'] as const) {
                    api.addEventListener(type, () => events.push(type));
                }
                const newColumnDefs = columnDefs(hideHabitat, true);
                api.updateGridOptions(
                    order === 'columnDefs first'
                        ? { columnDefs: newColumnDefs, ...option }
                        : { ...option, columnDefs: newColumnDefs }
                );
                await asyncSetTimeout(0);
                const names: string[] = [];
                api.forEachNodeAfterFilter((node) => names.push(node.data!.name));
                results.set(order, { events, shown: names });
                gridsManager.reset();
            }
            const expected = { events: [`filterChanged ${source}`, 'displayedColumnsChanged', 'modelUpdated'], shown };
            expect([...results]).toEqual([
                ['columnDefs first', expected],
                ['option first', expected],
            ]);
        }
    );

    test.each<[string, GridOptions<Animal>, 'rowDataUpdated' | 'pinnedRowDataChanged', string[], number]>([
        [
            'rowData',
            { rowData: [...ANIMALS, { name: 'Whale', habitat: 'Ocean', lifespan: 90 }] },
            'rowDataUpdated',
            ['Shark', 'Whale'],
            0,
        ],
        [
            'pinnedTopRowData',
            { pinnedTopRowData: [{ name: 'Pinned', habitat: 'Ocean', lifespan: 1 }] },
            'pinnedRowDataChanged',
            ['Shark'],
            1,
        ],
    ])(
        '%s with quickFilterText and no column option refresh the rows once, the filter told right before it, in either key order',
        async (_name, option, rowEvent, shown, pinned) => {
            const results = new Map<string, { events: string[]; shown: string[]; pinned: number }>();
            for (const order of ['option first', 'quickFilterText first']) {
                const api: GridApi<Animal> = gridsManager.createGrid('grid1', {
                    columnDefs: columnDefs(false, false),
                    rowData: ANIMALS,
                });
                await asyncSetTimeout(0);
                const events: string[] = [];
                for (const type of ['filterChanged', rowEvent, 'modelUpdated'] as const) {
                    api.addEventListener(type, () => events.push(type));
                }
                api.updateGridOptions(
                    order === 'option first'
                        ? { ...option, quickFilterText: 'Ocean' }
                        : { quickFilterText: 'Ocean', ...option }
                );
                await asyncSetTimeout(0);
                const names: string[] = [];
                api.forEachNodeAfterFilter((node) => names.push(node.data!.name));
                results.set(order, { events, shown: names, pinned: api.getPinnedTopRowCount() });
                gridsManager.reset();
            }
            const expected = { events: [rowEvent, 'filterChanged', 'modelUpdated'], shown, pinned };
            expect([...results]).toEqual([
                ['option first', expected],
                ['quickFilterText first', expected],
            ]);
        }
    );

    test.each<[string, Partial<GridOptions<Animal>>, string[]]>([
        ['refresh the rows once', {}, ['filterChanged api', 'modelUpdated']],
        [
            'and groupAggFiltering between them refresh the rows once',
            { groupAggFiltering: true },
            ['filterChanged api', 'modelUpdated'],
        ],
        // the quick filter applies first, naming the call's one refresh
        [
            'and quickFilterText refresh the rows once',
            { quickFilterText: 'a' },
            ['filterChanged quickFilter', 'modelUpdated'],
        ],
    ])('an external filter and alwaysPassFilter set in one call %s', async (_title, extra, expected) => {
        const api: GridApi<Animal> = gridsManager.createGrid('grid1', {
            columnDefs: columnDefs(false, false),
            rowData: ANIMALS,
        });
        await asyncSetTimeout(0);
        const events: string[] = [];
        api.addEventListener('filterChanged', (event) => events.push(`filterChanged ${event.source}`));
        api.addEventListener('modelUpdated', () => events.push('modelUpdated'));
        api.updateGridOptions({
            isExternalFilterPresent: () => true,
            doesExternalFilterPass: (node) => node.data!.name === 'Shark',
            ...extra,
            alwaysPassFilter: (node) => node.data!.name === 'Camel',
        });
        await asyncSetTimeout(0);
        const names: string[] = [];
        api.forEachNodeAfterFilter((node) => names.push(node.data!.name));
        expect({ events, names }).toEqual({ events: expected, names: ['Shark', 'Camel'] });
    });
});

describe('column filter events', () => {
    const gridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, TextFilterModule] });
    afterEach(() => gridMgr.reset());

    const ROWS = Array.from({ length: 8 }, (_, i) => ({ sport: 'S' + (i % 4), gold: i }));

    test.each(['setFilterModel', 'setColumnFilterModel then onFilterChanged'] as const)(
        "a column's filter events reach its listeners before the rows are filtered: %s",
        async (how) => {
            const api = gridMgr.createGrid('colFilterEvents', {
                columnDefs: [{ field: 'sport', filter: 'agTextColumnFilter' }, { field: 'gold' }],
                rowData: ROWS,
            });
            const seen: string[] = [];
            const col = api.getColumn('sport')!;
            col.addEventListener('filterActiveChanged', () =>
                seen.push(`filterActiveChanged ${api.getDisplayedRowCount()}`)
            );
            col.addEventListener('filterChanged', () => seen.push(`filterChanged ${api.getDisplayedRowCount()}`));
            const model = { filterType: 'text', type: 'equals', filter: 'S1' };
            if (how === 'setFilterModel') {
                api.setFilterModel({ sport: model });
            } else {
                await api.setColumnFilterModel('sport', model);
                api.onFilterChanged();
            }
            seen.push(`after the call ${api.getDisplayedRowCount()}`);
            expect(seen).toEqual(['filterActiveChanged 8', 'filterChanged 8', 'after the call 2']);
        }
    );
});
