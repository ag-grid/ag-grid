import { userEvent } from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    FilterDom,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    getVisibleTooltips,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
    waitForTooltips,
} from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type {
    GridApi,
    ISetFilterCellRendererParams,
    ISetFilterParams,
    ITooltipComp,
    ITooltipParams,
    KeyCreatorParams,
    SetFilterHandler,
    SetFilterValuesFuncParams,
    ValueFormatterParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    TooltipModule,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

/** Asserts AG Grid logged warning `#id`, its message containing `phrase`, to the silenced `console.warn`. */
const expectWarned = (warnSpy: MockInstance, id: number, phrase: string): void =>
    expect(warnSpy).toHaveBeenCalledWith(
        `AG Grid: warning #${id}`,
        expect.stringContaining(phrase),
        expect.any(String)
    );

/** Set-filter handler (public path). Warns nothing. */
function handler(api: GridApi, colId: string): SetFilterHandler {
    const h = api.getColumnFilterHandler<SetFilterHandler>(colId);
    if (!h) {
        throw new Error(`No SetFilterHandler for "${colId}"`);
    }
    return h;
}

describe('Set Filter — handler value manipulation API', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule, GridStateModule, TooltipModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test.each(
        ['setColumnFilterModel', 'setFilterModel', 'setState', 'the initial state'].flatMap((entry) =>
            [false, true].flatMap((enableFilterHandlers) =>
                [false, true].map((preservePreviousValues) => ({ entry, enableFilterHandlers, preservePreviousValues }))
            )
        )
    )(
        'a model without values given through $entry is refused, with enableFilterHandlers $enableFilterHandlers and preservePreviousValues $preservePreviousValues',
        async ({ entry, enableFilterHandlers, preservePreviousValues }) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
            const warnSpy = enableFilterHandlers ? undefined : vi.spyOn(console, 'warn').mockImplementation(() => {});
            const numberModel = { filterType: 'number', type: 'lessThan', filter: 20 };
            const fromState = entry === 'the initial state';
            const api: GridApi = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    { field: 'country', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues } },
                ],
                rowData: [{ country: 'Italy' }, { country: 'France' }],
                enableFilterHandlers,
                initialState: fromState ? { filter: { filterModel: { country: numberModel } } } : undefined,
            });
            if (entry === 'setColumnFilterModel') {
                await api.setColumnFilterModel('country', numberModel);
                api.onFilterChanged();
            } else if (entry === 'setFilterModel') {
                api.setFilterModel({ country: numberModel });
            } else if (entry === 'setState') {
                api.setState({ filter: { filterModel: { country: numberModel } } });
            }
            await asyncSetTimeout(0);
            expect({ model: api.getFilterModel(), displayed: api.getDisplayedRowCount() }).toEqual({
                model: {},
                displayed: 2,
            });
            if (warnSpy) {
                expectWarned(warnSpy, 348, '`enableFilterHandlers: false` is deprecated');
            }
        }
    );

    test('getFilterKeys / getFilterValues expose the derived list', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'Italy' }, { country: 'France' }],
        });

        const h = handler(api, 'country');
        // getFilterKeys/getFilterValues return de-duplicated values in SOURCE order (not sorted).
        expect(h.getFilterKeys()).toEqual(['Italy', 'Australia', 'France']);
        expect(h.getFilterValues()).toEqual(['Italy', 'Australia', 'France']);

        // The rendered list, by contrast, is sorted by the default comparator.
        const filter = await ColumnFilterHarness.open(api, 'country');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Australia', 'France', 'Italy']);
    });

    test('setFilterValues overrides the derived list; a stale model value yields no rows', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        // Replace the grid-derived list with a fixed provided list (includes 'Germany', absent from data).
        handler(api, 'country').setFilterValues(['Germany', 'Italy']);
        await asyncSetTimeout(0);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Germany', 'Italy']);

        const filter = await ColumnFilterHarness.open(api, 'country');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Germany', 'Italy']);
        await new FilterDom(api, 'setFilterValues list', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Germany
            ☑ Italy
            model: null
        `);

        // Keep only 'Germany' — present in the list but not the data → zero rows.
        await filter.toggleSetItem('Italy');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Germany'] });
        await new GridRows(api, 'setFilterValues germany-only rows').check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('resetFilterValues restores the grid-derived list after an override', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        handler(api, 'country').setFilterValues(['Germany', 'Spain']);
        await asyncSetTimeout(0);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Germany', 'Spain']);

        handler(api, 'country').resetFilterValues();
        await asyncSetTimeout(0);
        // Back to the grid-derived values, in source (row) order.
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Italy', 'Australia', 'France']);

        await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'resetFilterValues list', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Australia
            ☑ France
            ☑ Italy
            model: null
        `);
    });

    // A column definition reloads the list only where its own `values` change, so a change elsewhere keeps
    // the list the API set, whichever API set it last; a new sort order re-sorts that list.
    test('values set or reset through the API outlast a column definition change that keeps its values', async () => {
        const values = ['Germany', 'Spain'];
        const colDef = { field: 'country', filter: 'agSetColumnFilter', filterParams: { values } };
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [colDef],
            rowData: [{ country: 'Italy' }, { country: 'France' }],
        });
        const updateColumn = async (headerName: string, suppressSorting: boolean) => {
            api.setGridOption('columnDefs', [{ ...colDef, headerName, filterParams: { values, suppressSorting } }]);
            await asyncSetTimeout(0);
        };

        handler(api, 'country').setFilterValues(['Poland', 'Austria']);
        await asyncSetTimeout(0);
        await updateColumn('Nation', false);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Poland', 'Austria']);
        const filter = await ColumnFilterHarness.open(api, 'country');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Austria', 'Poland']);
        api.hidePopupMenu();
        await updateColumn('Nation', true);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Poland', 'Austria']);
        expect((await ColumnFilterHarness.open(api, 'country')).setFilterItemLabels()).toEqual([
            '(Select All)',
            'Poland',
            'Austria',
        ]);
        api.hidePopupMenu();

        handler(api, 'country').resetFilterValues();
        await asyncSetTimeout(0);
        await updateColumn('Land', false);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Italy', 'France']);
    });

    test('values set through the API are supplied values, so a new value source keeps them and the selection', async () => {
        const rowData = [
            { a: 'Italy', b: 'Rome' },
            { a: 'France', b: 'Paris' },
        ];
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ colId: 'c', field: 'a', filter: 'agSetColumnFilter' }],
            rowData,
        });
        const select = async (values: string[]) => {
            await api.setColumnFilterModel('c', { filterType: 'set', values });
            api.onFilterChanged();
            await asyncSetTimeout(0);
        };
        const readFrom = async (field: string) => {
            api.setGridOption('columnDefs', [{ colId: 'c', field, filter: 'agSetColumnFilter' }]);
            await asyncSetTimeout(0);
            return { keys: handler(api, 'c').getFilterKeys(), model: api.getColumnFilterModel('c') };
        };

        handler(api, 'c').setFilterValues(['Poland', 'Austria']);
        await asyncSetTimeout(0);
        await select(['Poland']);
        expect(await readFrom('b')).toEqual({
            keys: ['Poland', 'Austria'],
            model: { filterType: 'set', values: ['Poland'] },
        });

        // control: the rows' own values are keyed from the source, so a new one resets the filter
        handler(api, 'c').resetFilterValues();
        await asyncSetTimeout(0);
        await select(['Rome']);
        expect(await readFrom('a')).toEqual({ keys: ['Italy', 'France'], model: null });
    });

    test('values set or reset through the API while a values callback loads apply at once, and give way to a later reset or column definition `values`', async () => {
        const setPoland = (api: GridApi) => handler(api, 'country').setFilterValues(['Poland']);
        const reset = (api: GridApi) => handler(api, 'country').resetFilterValues();
        const austriaColDef = (api: GridApi) =>
            api.setGridOption('columnDefs', [
                { field: 'country', filter: 'agSetColumnFilter', filterParams: { values: ['Austria'] } },
            ]);
        const cases: [string, ((api: GridApi) => void)[], string[]][] = [
            ['reset', [reset], ['Italy']],
            ['set', [setPoland], ['Poland']],
            ['set, then reset', [setPoland, reset], ['Italy']],
            ['set, then column definition values', [setPoland, austriaColDef], ['Austria']],
        ];
        const outcomes: Record<string, unknown> = {};
        const expected: Record<string, unknown> = {};
        for (const [name, steps, keys] of cases) {
            const answers: ((values: string[]) => void)[] = [];
            const api: GridApi = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [
                    {
                        field: 'country',
                        filter: 'agSetColumnFilter',
                        filterParams: { values: (params: SetFilterValuesFuncParams) => answers.push(params.success) },
                    },
                ],
                rowData: [{ country: 'Italy' }],
            });
            handler(api, 'country');
            await asyncSetTimeout(0);

            for (let i = 0; i < steps.length; ++i) {
                steps[i](api);
            }
            await asyncSetTimeout(0);
            const before = handler(api, 'country').getFilterKeys();
            // the overtaken answer is not read
            answers[0](['Late']);
            await asyncSetTimeout(0);
            outcomes[name] = { before, after: handler(api, 'country').getFilterKeys(), calls: answers.length };
            expected[name] = { before: keys, after: keys, calls: 1 };
            gridsManager.reset();
        }
        expect(outcomes).toEqual(expected);
    });

    test('refreshFilterValues keeps only the selected values the other filters still leave available', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'country', filter: 'agSetColumnFilter' },
                { field: 'sport', filter: 'agSetColumnFilter' },
            ],
            rowData: [
                { country: 'Italy', sport: 'Ski' },
                { country: 'France', sport: 'Golf' },
                { country: 'Spain', sport: 'Ski' },
            ],
        });
        await api.setColumnFilterModel('country', { filterType: 'set', values: ['Italy', 'France'] });
        await api.setColumnFilterModel('sport', { filterType: 'set', values: ['Ski'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        handler(api, 'country').refreshFilterValues();
        await asyncSetTimeout(0);
        expect(api.getColumnFilterModel('country')).toEqual({ filterType: 'set', values: ['Italy'] });
    });

    test('refreshFilterValues re-runs the values callback and re-derives the list', async () => {
        let batch = ['France', 'Germany'];
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        values: (params: SetFilterValuesFuncParams) => params.success(batch),
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'France' }, { country: 'Germany' }],
        });

        // Opening the filter runs the values callback for the first time.
        const filter = await ColumnFilterHarness.open(api, 'country');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'France', 'Germany']);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['France', 'Germany']);

        // Next callback invocation returns a different set.
        batch = ['Italy', 'Spain'];
        handler(api, 'country').refreshFilterValues();
        await asyncSetTimeout(0);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Italy', 'Spain']);

        // Reuse the already-open popup — re-clicking the header button while it is open would toggle
        // it closed. The open list reflects the re-derived values in place.
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Italy', 'Spain']);
        await new FilterDom(api, 'refreshFilterValues list', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Italy
            ☑ Spain
            model: null
        `);
    });
});

describe('Set Filter — value ordering', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('comparator controls the list order (descending)', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        comparator: (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? ''),
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Australia' }, { country: 'Italy' }, { country: 'France' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // Reverse-alphabetical because of the custom comparator.
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Italy', 'France', 'Australia']);
        await new FilterDom(api, 'comparator descending list', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Italy
            ☑ France
            ☑ Australia
            model: null
        `);

        await filter.toggleSetItem('Italy');
        await asyncSetTimeout(0);
        // Model values follow the (descending) display order.
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['France', 'Australia'] });
        await new GridRows(api, 'comparator descending rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Australia"
            └── LEAF id:2 country:"France"
        `);
    });

    test('suppressSorting keeps provided values in insertion order', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        suppressSorting: true,
                        values: ['Italy', 'Australia', 'France'],
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Australia' }, { country: 'Italy' }, { country: 'France' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // Order matches the provided array, not alphabetical.
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Italy', 'Australia', 'France']);
        expect(handler(api, 'country').getFilterKeys()).toEqual(['Italy', 'Australia', 'France']);
        await new FilterDom(api, 'suppressSorting list', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Italy
            ☑ Australia
            ☑ France
            model: null
        `);
    });
});

describe('Set Filter — keyCreator + valueFormatter + textFormatter', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('textFormatter makes the mini-filter accent-insensitive over formatted labels', async () => {
        const keyCreator = (params: KeyCreatorParams): string => params.value.code;
        const valueFormatter = (params: ValueFormatterParams): string => params.value?.name ?? '';
        const textFormatter = (from: string): string => from.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'city',
                    filter: 'agSetColumnFilter',
                    keyCreator,
                    valueFormatter,
                    filterParams: { keyCreator, valueFormatter, textFormatter } as ISetFilterParams,
                },
            ],
            rowData: [
                { city: { code: 'MAL', name: 'Málaga' } },
                { city: { code: 'MAD', name: 'Madrid' } },
                { city: { code: 'PAR', name: 'Paris' } },
            ],
        });

        const filter = await ColumnFilterHarness.open(api, 'city');
        // List shows formatted (accented) names, sorted; model will carry the keyCreator codes.
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Madrid', 'Málaga', 'Paris']);

        // Unaccented query matches the accented label because textFormatter strips diacritics on both sides.
        await filter.miniFilterSearch('mala');
        await asyncSetTimeout(0);
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Málaga']);
        await new FilterDom(api, 'textFormatter accent-insensitive', { colId: 'city' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: "mala"
            ☑ (Select All)
            ☑ Málaga
            model: null
        `);

        // Clear the search, keep only Málaga → model carries its key 'MAL'.
        await filter.miniFilterSearch('');
        await asyncSetTimeout(0);
        await filter.toggleSetItem('Madrid');
        await filter.toggleSetItem('Paris');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['MAL'] });
        await new GridRows(api, 'textFormatter málaga-only rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 city:"Málaga"
        `);
    });
});

describe('Set Filter — excelMode button semantics', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    /** Clicks an apply-panel button by its visible label (harness only exposes Apply/Clear/Reset). */
    async function clickButton(label: string): Promise<void> {
        const menu = document.querySelector<HTMLElement>('.ag-filter-menu')!;
        const button = Array.from(menu.querySelectorAll<HTMLElement>('.ag-filter-apply-panel button')).find(
            (b) => b.textContent?.trim() === label
        );
        if (!button) {
            throw new Error(`Filter button "${label}" not found`);
        }
        button.click();
        await asyncSetTimeout(0);
    }

    test('windows: Apply defers the model then closeOnApply shuts the popup; Cancel discards pending', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'windows' } }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        let filter = await ColumnFilterHarness.open(api, 'country');
        // Windows defers to Apply: toggling France + Italy off does not change the model yet.
        await filter.toggleSetItem('France');
        await filter.toggleSetItem('Italy');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toBeNull();

        await filter.apply();
        await asyncSetTimeout(0);
        // Apply commits the model; closeOnApply (windows default) shuts the popup.
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Australia'] });
        expect(document.querySelector('.ag-filter-menu')).toBeNull();
        await new GridRows(api, 'excel windows applied rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 country:"Australia"
        `);

        // Re-open, change the pending selection, then Cancel → discards, model unchanged.
        filter = await ColumnFilterHarness.open(api, 'country');
        await filter.toggleSetItem('France');
        await asyncSetTimeout(0);
        await clickButton('Cancel');
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Australia'] });
        await new GridRows(api, 'excel windows cancel unchanged rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 country:"Australia"
        `);

        // Re-opening shows the reverted UI (only Australia checked).
        await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'excel windows cancel reverted panel', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ▪ (Select All)
            ☑ Australia
            ☐ France
            ☐ Italy
            buttons: Apply | Cancel
            model:
              values:
                - "Australia"
              filterType: "set"
        `);
    });

    test('mac: toggling defers the model; Reset clears an active filter', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'mac' } }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        // Seed an active filter via the API so Reset has something to clear.
        await api.setColumnFilterModel('country', { filterType: 'set', values: ['Australia'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        await new GridRows(api, 'excel mac seeded rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 country:"Australia"
        `);

        const filter = await ColumnFilterHarness.open(api, 'country');
        // mac has only a Reset button; toggling a list item does not commit the model while open.
        await filter.toggleSetItem('France');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Australia'] });

        // Reset clears both the pending form and the active model.
        await clickButton('Reset');
        expect(filter.getModel()).toBeNull();
        await new GridRows(api, 'excel mac after reset rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Italy"
            ├── LEAF id:1 country:"Australia"
            └── LEAF id:2 country:"France"
        `);

        // mac Reset clears the filter without closing the popup.
        await new FilterDom(api, 'excel mac reset panel', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Australia
            ☑ France
            ☑ Italy
            buttons: Reset
            model: null
        `);
    });
});

describe('Set Filter — selection defaults interplay', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('defaultToNothingSelected: (Select All) checks everything as an explicit all-values model', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: { defaultToNothingSelected: true } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // Select a subset first.
        await filter.toggleSetItem('Italy');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Italy'] });
        await new GridRows(api, 'defaultToNothing subset rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 country:"Italy"
        `);

        // Under defaultToNothingSelected, checking (Select All) yields an explicit all-values model
        // (not null), so every row is displayed but the filter model is not cleared.
        await filter.toggleSetItem('(Select All)');
        await asyncSetTimeout(0);
        // The all-values model is emitted in source order, not the sorted display order.
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Italy', 'Australia', 'France'] });
        await new FilterDom(api, 'defaultToNothing select-all panel', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Australia
            ☑ France
            ☑ Italy
            model:
              values:
                - "Italy"
                - "Australia"
                - "France"
              filterType: "set"
        `);
        await new GridRows(api, 'defaultToNothing select-all rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Italy"
            ├── LEAF id:1 country:"Australia"
            └── LEAF id:2 country:"France"
        `);
    });

    test('suppressSelectAll: toggling items builds and applies the model directly', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: { suppressSelectAll: true } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // No (Select All) row; all items start checked.
        expect(filter.setFilterItemLabels()).toEqual(['Australia', 'France', 'Italy']);

        await filter.toggleSetItem('Australia');
        await filter.toggleSetItem('France');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Italy'] });
        await new FilterDom(api, 'suppressSelectAll model panel', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☐ Australia
            ☐ France
            ☑ Italy
            model:
              values:
                - "Italy"
              filterType: "set"
        `);
        await new GridRows(api, 'suppressSelectAll rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 country:"Italy"
        `);
    });
});

describe('Set Filter — list rendering', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule, TooltipModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('cellRenderer customises each list item while keys/model are unchanged', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        cellRenderer: (params: ISetFilterCellRendererParams) =>
                            `<span class="cr-item">[${params.value ?? '(blank)'}]</span>`,
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        await asyncSetTimeout(0);
        const rendered = Array.from(document.querySelectorAll<HTMLElement>('.ag-filter-menu .cr-item')).map(
            (el) => el.textContent
        );
        // The custom renderer runs for every row, including the (Select All) row.
        expect(rendered).toEqual(['[(Select All)]', '[Australia]', '[Italy]']);

        // The rendered markup becomes the checkbox label, so items are matched by the rendered text.
        await filter.toggleSetItem('[Australia]');
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Italy'] });
        await new GridRows(api, 'cellRenderer rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 country:"Italy"
        `);
    });

    test('showTooltips shows the value in a tooltip on hover', async () => {
        class SetFilterTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');

            public init(params: ITooltipParams): void {
                this.eGui.classList.add('set-filter-tooltip');
                this.eGui.textContent = `Set Filter: ${params.value}`;
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    tooltip: false,
                    tooltipComponent: SetFilterTooltip,
                    filterParams: { showTooltips: true } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Australia' }, { country: 'Italy' }],
            // The default 2000ms show delay is not what this test is about, and polling for it left the
            // wait sitting exactly on its own timeout.
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });

        await ColumnFilterHarness.open(api, 'country');
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        expect(gridDiv).toBeTruthy();
        const label = Array.from(document.querySelectorAll<HTMLElement>('.ag-filter-menu .ag-set-filter-item')).find(
            (el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim() === 'Italy'
        )!;
        expect(label).toBeTruthy();

        await userEvent.hover(label);
        await waitForTooltips(1);
        const tooltip = getVisibleTooltips()[0];
        expect(tooltip.classList.contains('set-filter-tooltip')).toBe(true);
        expect(tooltip.textContent).toBe('Set Filter: Italy');
    });
});
