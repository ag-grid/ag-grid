import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    FilterDom,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    firePointerLikeClick,
    installFilterLayoutMock,
    nudgeVirtualList,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { GridApi, ISetFilterParams, SetFilterModel } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations, setupAgTestIds } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

const SET_LIST_SELECTOR = '.ag-filter-menu .ag-set-filter-list';

/** Set-filter items currently rendered in the open popup (labels only, requires layout mock). */
function setItemLabels(): string[] {
    nudgeVirtualList(`${SET_LIST_SELECTOR} .ag-virtual-list-viewport`);
    return Array.from(document.querySelectorAll<HTMLElement>(`${SET_LIST_SELECTOR} .ag-set-filter-item`)).map(
        (el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim() ?? ''
    );
}

/** Clicks the (visible) expand/collapse icon of a tree group row by its label, toggling expansion. */
async function toggleGroupExpand(label: string): Promise<void> {
    nudgeVirtualList(`${SET_LIST_SELECTOR} .ag-virtual-list-viewport`);
    const items = Array.from(document.querySelectorAll<HTMLElement>(`${SET_LIST_SELECTOR} .ag-set-filter-item`));
    const item = items.find((el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim() === label);
    if (!item) {
        throw new Error(`Tree group "${label}" not found. Available: ${setItemLabels().join(', ')}`);
    }
    const closed = item.querySelector<HTMLElement>('.ag-set-filter-group-closed-icon');
    const opened = item.querySelector<HTMLElement>('.ag-set-filter-group-opened-icon');
    const visible = closed && !closed.classList.contains('ag-hidden') ? closed : opened;
    if (!visible) {
        throw new Error(`Tree group "${label}" has no expand icon (not a group?)`);
    }
    await firePointerLikeClick(visible);
    await asyncSetTimeout(0);
}

describe('Set Filter — tree list with dates', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    const DATE_ROWS = [
        { when: new Date(2020, 0, 5) },
        { when: new Date(2020, 0, 20) },
        { when: new Date(2020, 5, 15) },
        { when: new Date(2021, 2, 10) },
    ];

    test('date values group into a year → month → day tree, collapsed by default', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: DATE_ROWS,
        });

        await ColumnFilterHarness.open(api, 'when');
        // Collapsed: only (Select All) + the two year groups are rendered.
        expect(setItemLabels()).toEqual(['(Select All)', '2020', '2021']);

        await new FilterDom(api, 'date tree collapsed', { colId: 'when' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ 2020
            ☑ 2021
            model: null
        `);

        // Expand 2020 → month groups appear, labelled by the default date treeListFormatter (month names).
        await toggleGroupExpand('2020');
        expect(setItemLabels()).toEqual(['(Select All)', '2020', 'January', 'June', '2021']);

        // Expand January → its day leaves appear (05, 20).
        await toggleGroupExpand('January');
        expect(setItemLabels()).toEqual(['(Select All)', '2020', 'January', '05', '20', 'June', '2021']);

        await new FilterDom(api, 'date tree expanded', { colId: 'when' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ 2020
              ☑ January
                ☑ 05
                ☑ 20
              ☑ June
            ☑ 2021
            model: null
        `);
    });

    test('ArrowRight on a focused group expands it and ArrowLeft collapses it', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: DATE_ROWS,
        });
        await ColumnFilterHarness.open(api, 'when');
        const pressOn = async (label: string, key: string) => {
            const row = Array.from(
                document.querySelectorAll<HTMLElement>(`${SET_LIST_SELECTOR} .ag-virtual-list-item`)
            ).find((el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim() === label)!;
            row.focus();
            row.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            await asyncSetTimeout(0);
        };

        await pressOn('2020', 'ArrowRight');
        expect(setItemLabels()).toEqual(['(Select All)', '2020', 'January', 'June', '2021']);
        await pressOn('2020', 'ArrowLeft');
        expect(setItemLabels()).toEqual(['(Select All)', '2020', '2021']);
    });

    test('deselecting a leaf makes its ancestor groups indeterminate and filters rows', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: DATE_ROWS,
        });

        const filter = await ColumnFilterHarness.open(api, 'when');
        await toggleGroupExpand('2020');

        // Toggle the whole June group off (single leaf under it).
        await filter.toggleSetItem('June');
        await asyncSetTimeout(0);

        // 2020 and (Select All) are now indeterminate (▪); June is unchecked.
        await new FilterDom(api, 'date tree partial selection', { colId: 'when' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ▪ (Select All)
            ▪ 2020
              ☑ January
              ☐ June
            ☑ 2021
            model:
              values:
                - "2020-01-05"
                - "2020-01-20"
                - "2021-03-10"
              filterType: "set"
        `);

        const model = filter.getModel();
        expect(model.filterType).toBe('set');
        // June's leaf key is excluded from the applied values.
        expect(model.values).not.toContain(null);
        expect(Array.isArray(model.values)).toBe(true);

        await new GridRows(api, 'date tree partial rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 when:"2020-01-05"
            ├── LEAF id:1 when:"2020-01-20"
            └── LEAF id:3 when:"2021-03-10"
        `);
    });

    test('null dates render as (Blanks) in the tree and can be isolated', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: [{ when: new Date(2020, 0, 5) }, { when: null }, { when: new Date(2021, 2, 10) }, { when: null }],
        });

        const filter = await ColumnFilterHarness.open(api, 'when');
        expect(setItemLabels()).toContain('(Blanks)');

        await new FilterDom(api, 'date tree with blanks', { colId: 'when' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ (Blanks)
            ☑ 2020
            ☑ 2021
            model: null
        `);

        // Keep only the blanks.
        await filter.toggleSetItem('2020');
        await filter.toggleSetItem('2021');
        await asyncSetTimeout(0);

        await new GridRows(api, 'date tree blanks-only rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 when:null
            └── LEAF id:3 when:null
        `);
    });

    test('a collapsed indeterminate group keeps (Select All) indeterminate', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: [{ when: new Date(2020, 0, 5) }, { when: new Date(2020, 0, 20) }],
        });

        // Select one of the two days in the only year, then open: 2020 renders collapsed and
        // indeterminate, so (Select All) must be indeterminate — a naive leaf-count would see the one
        // visible group as "unchecked" and wrongly demand (Select All) be fully unchecked.
        await api.setColumnFilterModel('when', { filterType: 'set', values: ['2020-01-05'] });
        await ColumnFilterHarness.open(api, 'when');
        await new FilterDom(api, 'collapsed indeterminate group', { colId: 'when' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ▪ (Select All)
            ▪ 2020
            model:
              filterType: "set"
              values:
                - "2020-01-05"
        `);
        await new GridRows(api, 'collapsed indeterminate group rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 when:"2020-01-05"
            └── LEAF id:1 when:"2020-01-20"
        `);
    });

    test.each([
        ['date', new Date(2020, 2, 8)],
        ['dateString', '2020-03-08'],
    ])('a %s column labels a single-digit month by name', async (cellDataType, when) => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'when', cellDataType, filter: 'agSetColumnFilter', filterParams: { treeList: true } },
            ],
            rowData: [{ when }],
        });

        await ColumnFilterHarness.open(api, 'when');
        await toggleGroupExpand('2020');
        expect(setItemLabels()).toEqual(['(Select All)', '2020', 'March']);
    });

    test('treeListFormatter receives a two-digit month path key', async () => {
        const treeListFormatter = vi.fn((pathKey: string | null, _level: number) => String(pathKey));
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'when',
                    cellDataType: 'date',
                    filter: 'agSetColumnFilter',
                    filterParams: { treeList: true, treeListFormatter },
                },
            ],
            rowData: [{ when: new Date(2020, 2, 8) }],
        });

        await ColumnFilterHarness.open(api, 'when');
        await toggleGroupExpand('2020');
        expect(treeListFormatter.mock.calls.filter(([, level]) => level === 1).map(([pathKey]) => pathKey)).toContain(
            '03'
        );
    });

    test('raw Date values with no cell data type show a two-digit month in the inferred tree', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'when', cellDataType: false, filter: 'agSetColumnFilter', filterParams: { treeList: true } },
            ],
            rowData: [{ when: new Date(2020, 2, 8) }],
        });

        await ColumnFilterHarness.open(api, 'when');
        await toggleGroupExpand('2020');
        expect(setItemLabels()).toEqual(['(Select All)', '2020', '03']);
    });
});

describe('Set Filter — dates before 1000AD', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    /** `new Date(87, ...)` maps 0-99 into the 1900s, so the year has to be applied separately. */
    function dateInYear(year: number, month: number, day: number): Date {
        const date = new Date(2000, month, day);
        date.setFullYear(year);
        return date;
    }

    const EARLY_DATE_ROWS = [
        { when: dateInYear(87, 0, 1) },
        { when: dateInYear(987, 5, 15) },
        { when: new Date(2020, 0, 5) },
    ];

    test('set filter keys zero-pad the year to four digits', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            // Date columns default to a tree list; flat keys are what the model stores either way.
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: false } }],
            rowData: EARLY_DATE_ROWS,
        });

        const filter = await ColumnFilterHarness.open(api, 'when');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', '0087-01-01', '0987-06-15', '2020-01-05']);

        // The padded key is what the model stores, and filtering by it matches the row.
        await api.setColumnFilterModel('when', { filterType: 'set', values: ['0087-01-01'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await new GridRows(api, 'filtered to the year 87 row').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 when:"0087-01-01"
        `);
    });

    test('an unpadded year key matches nothing', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter' }],
            rowData: EARLY_DATE_ROWS,
        });

        // Set filter keys are matched by string equality, never re-parsed, so a model saved before
        // the year was padded no longer lines up with the key derived from the same date.
        await api.setColumnFilterModel('when', { filterType: 'set', values: ['87-01-01'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await new GridRows(api, 'unpadded key matches no rows').check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('tree list groups a Date under its real year, not the 1900s equivalent', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: EARLY_DATE_ROWS,
        });

        await ColumnFilterHarness.open(api, 'when');
        // Year group labels come from `_getDateParts`, which does not pad — unlike the leaf keys above.
        expect(setItemLabels()).toEqual(['(Select All)', '87', '987', '2020']);

        await toggleGroupExpand('87');
        expect(setItemLabels()).toEqual(['(Select All)', '87', 'January', '987', '2020']);

        await toggleGroupExpand('January');
        expect(setItemLabels()).toEqual(['(Select All)', '87', 'January', '01', '987', '2020']);
    });

    test('tree list groups a date string under its real year, not the 1900s equivalent', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: [{ when: '0087-01-01' }, { when: '0987-06-15' }, { when: '2020-01-05' }],
        });

        await ColumnFilterHarness.open(api, 'when');
        expect(setItemLabels()).toEqual(['(Select All)', '87', '987', '2020']);

        await toggleGroupExpand('87');
        expect(setItemLabels()).toEqual(['(Select All)', '87', 'January', '987', '2020']);
    });

    test('selecting a leaf under an early year filters to that row', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', filterParams: { treeList: true } }],
            rowData: EARLY_DATE_ROWS,
        });

        const filter = await ColumnFilterHarness.open(api, 'when');
        await filter.toggleSetItem('987');
        await filter.toggleSetItem('2020');
        await asyncSetTimeout(0);

        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['0087-01-01'] });
        await new GridRows(api, 'tree list early year selection rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 when:"0087-01-01"
        `);
    });
});

describe('Set Filter — treeListPathGetter and treeListFormatter', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('treeListPathGetter builds a custom hierarchy from string values', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'path',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        treeList: true,
                        treeListPathGetter: (value: string | null) => (value ? value.split('/') : null),
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ path: 'Europe/Italy' }, { path: 'Europe/France' }, { path: 'Asia/Japan' }],
        });

        await ColumnFilterHarness.open(api, 'path');
        expect(setItemLabels()).toEqual(['(Select All)', 'Asia', 'Europe']);

        await toggleGroupExpand('Europe');
        expect(setItemLabels()).toEqual(['(Select All)', 'Asia', 'Europe', 'France', 'Italy']);

        await new FilterDom(api, 'custom path tree', { colId: 'path' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Asia
            ☑ Europe
              ☑ France
              ☑ Italy
            model: null
        `);
    });

    test('treeListFormatter re-labels each level without changing the underlying keys', async () => {
        const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'when',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        treeList: true,
                        treeListFormatter: (pathKey: string | null, level: number) => {
                            if (pathKey == null) {
                                return '(none)';
                            }
                            return level === 1 ? (MONTHS[Number(pathKey) - 1] ?? pathKey) : pathKey;
                        },
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ when: new Date(2020, 0, 5) }, { when: new Date(2020, 5, 15) }],
        });

        await ColumnFilterHarness.open(api, 'when');
        await toggleGroupExpand('2020');
        // Month level is re-labelled (1 → Jan, 6 → Jun); year + day are untouched.
        expect(setItemLabels()).toEqual(['(Select All)', '2020', 'Jan', 'Jun']);

        await new FilterDom(api, 'formatted tree labels', { colId: 'when' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ 2020
              ☑ Jan
              ☑ Jun
            model: null
        `);
    });

    // The same value the Advanced Filter's own list passes, so a renderer drawing a path agrees with both.
    test('a cellRenderer is given the formatted label, not the tree key beneath it', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        treeList: true,
                        treeListPathGetter: (value: string | null) => (value ? value.split('/') : null),
                        // Every level, leaf included, so the label and the tree key beneath it differ.
                        treeListFormatter: (pathKey: string | null) => `${pathKey}!`,
                        cellRenderer: (p: { value: string | null }) => `<em>${p.value ?? ''}</em>`,
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ country: 'Europe/Poland' }, { country: 'Americas/Jamaica' }],
        });

        await ColumnFilterHarness.open(api, 'country');
        await toggleGroupExpand('Americas!');

        expect(Array.from(document.querySelectorAll('.ag-set-filter-list em')).map((e) => e.textContent)).toEqual([
            '(Select All)',
            'Americas!',
            'Jamaica!',
            'Europe!',
        ]);
    });
});

describe('Set Filter — tree list with caseSensitive', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('a lower-case search finds the leaf and selecting it puts every casing in the model', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'name',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        treeList: true,
                        caseSensitive: true,
                        defaultToNothingSelected: true,
                        treeListPathGetter: (value: string | null) => (value ? [value] : null),
                    } as ISetFilterParams,
                },
            ],
            rowData: [{ name: 'Michael' }, { name: 'michael' }, { name: 'MICHAEL' }, { name: 'Sarah' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'name');
        await filter.miniFilterSearch('mich');
        await asyncSetTimeout(0);
        expect(setItemLabels()).toHaveLength(2);

        await filter.toggleSetItem('(Select All)');
        await asyncSetTimeout(0);
        expect((filter.getModel() as SetFilterModel).values.slice().sort()).toEqual(['MICHAEL', 'Michael', 'michael']);
        expect(api.getDisplayedRowCount()).toBe(3);
    });
});

describe('Set Filter — a tree path several values share', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    /** Lossy on purpose: `US` and `USA` give the same one-segment path, so they share a single row. */
    const FLAT_PREFIX_PARAMS = {
        treeList: true,
        treeListPathGetter: (value: string | null) => (value ? [value.slice(0, 2)] : null),
    } satisfies ISetFilterParams;

    /** As above, one level deeper: the shared leaf `US` sits under group `U`. */
    const NESTED_PREFIX_PARAMS = {
        treeList: true,
        treeListPathGetter: (value: string | null) => (value ? [value[0], value.slice(0, 2)] : null),
    } satisfies ISetFilterParams;

    const PREFIX_ROWS = [{ country: 'US' }, { country: 'USA' }, { country: 'IT' }];

    test('unticking a shared row excludes every value it stands for', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: FLAT_PREFIX_PARAMS }],
            rowData: PREFIX_ROWS,
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // One row, because nothing in the path tells the two values apart.
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'IT', 'US']);

        await filter.toggleSetItem('US');
        await asyncSetTimeout(0);

        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['IT'] });
        await new GridRows(api, 'shared tree path unticked').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 country:"IT"
        `);
    });

    test('Select All under a mini filter covers every value a shared row stands for', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: FLAT_PREFIX_PARAMS }],
            rowData: PREFIX_ROWS,
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // Only with a mini filter does Select All work from the displayed rows rather than every key.
        await filter.miniFilterSearch('US');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'US']);

        await filter.toggleSetItem('(Select All)');
        await asyncSetTimeout(0);

        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['IT'] });
        await new GridRows(api, 'shared tree path deselected under mini filter').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 country:"IT"
        `);
    });

    test('a shared row reads as partly selected when a model names only one of its values', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: FLAT_PREFIX_PARAMS }],
            rowData: PREFIX_ROWS,
        });

        // A model can name one of the two values, which nothing in the list can do; the row is then neither
        // wholly in nor wholly out, and must not read as ticked while a value it covers is filtered away.
        await api.setColumnFilterModel('country', { filterType: 'set', values: ['US'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'shared tree path partly selected', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ▪ (Select All)
            ☐ IT
            ▪ US
            model:
              filterType: "set"
              values:
                - "US"
        `);

        await new GridRows(api, 'shared tree path partly selected rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 country:"US"
        `);
    });

    test('a shared row stays in the list while any value it stands for is still available', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'country', filter: 'agSetColumnFilter', filterParams: FLAT_PREFIX_PARAMS },
                { field: 'region', filter: 'agSetColumnFilter' },
            ],
            rowData: [
                { country: 'US', region: 'West' },
                { country: 'USA', region: 'East' },
                { country: 'IT', region: 'East' },
            ],
        });

        // The region filter leaves `US` with no rows, but `USA`, which shares its row, still has one.
        await api.setColumnFilterModel('region', { filterType: 'set', values: ['East'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'shared row still available', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ IT
            ☑ US
            model: null
        `);
    });

    test('a group reads as partly selected when a shared leaf under it is', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: NESTED_PREFIX_PARAMS }],
            rowData: PREFIX_ROWS,
        });

        await api.setColumnFilterModel('country', { filterType: 'set', values: ['IT', 'US'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await ColumnFilterHarness.open(api, 'country');
        await toggleGroupExpand('U');

        // `U` holds one leaf standing for `US` and `USA`, and only `US` is selected.
        await new FilterDom(api, 'shared leaf under a group', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ▪ (Select All)
            ☑ I
            ▪ U
              ▪ US
            model:
              filterType: "set"
              values:
                - "IT"
                - "US"
        `);
    });

    test('unticking a group excludes every value a shared leaf under it stands for', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: NESTED_PREFIX_PARAMS }],
            rowData: PREFIX_ROWS,
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'I', 'U']);

        await filter.toggleSetItem('U');
        await asyncSetTimeout(0);

        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['IT'] });
        await new GridRows(api, 'group holding a shared leaf unticked').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 country:"IT"
        `);
    });

    test('defaultToNothingSelected still renders a shared row as partly selected', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: { ...FLAT_PREFIX_PARAMS, defaultToNothingSelected: true },
                },
            ],
            rowData: PREFIX_ROWS,
        });

        await api.setColumnFilterModel('country', { filterType: 'set', values: ['US'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'shared row under defaultToNothingSelected', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ▪ (Select All)
            ☐ IT
            ▪ US
            model:
              filterType: "set"
              values:
                - "US"
        `);
    });

    test('a date column shares a path with no custom path getter at all', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'when', cellDataType: 'date', filter: 'agSetColumnFilter' }],
            rowData: [{ when: new Date(2020, 0, 5) }, { when: 'abc' }, { when: null }],
        });

        // An unreadable value and a missing one are two keys, and the default date path getter gives both an
        // empty path, so the shape needs no lossy getter to arise.
        const filter = await ColumnFilterHarness.open(api, 'when');
        const labels = filter.setFilterItemLabels();
        expect(labels.length).toBe(3);

        // By position, so the test does not pin what that row is labelled.
        await filter.toggleSetItem(labels[1]);
        await asyncSetTimeout(0);

        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['2020-01-05'] });
        await new GridRows(api, 'date tree shared blank path unticked').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 when:"2020-01-05"
        `);
    });

    test('a path segment that is also a value of its own can be unticked', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'path',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        treeList: true,
                        treeListPathGetter: (value: string | null) => (value ? value.split('/') : null),
                    } satisfies ISetFilterParams,
                },
            ],
            rowData: [{ path: 'Europe/Italy' }, { path: 'Europe' }, { path: 'Asia' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'path');
        await toggleGroupExpand('Europe');

        // `Europe` is a group and a value: it has a child, and it is also the whole path of a row of its own.
        await new FilterDom(api, 'group that is also a value', { colId: 'path' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Asia
            ☑ Europe
              ☑ Italy
            model: null
        `);

        await filter.toggleSetItem('Europe');
        await asyncSetTimeout(0);

        expect(filter.getModel()).toEqual({ filterType: 'set', values: ['Asia'] });
        await new GridRows(api, 'group that is also a value unticked').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 path:"Asia"
        `);
    });
});

describe('Set Filter — excelMode', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => {
        gridsManager.reset();
        // One test suppresses #207, which would otherwise stay suppressed for every describe after it.
        enableDevValidations({ throwOn: ALL_SEVERITIES });
    });

    test('windows mode shows Apply + Cancel buttons and puts (Blanks) last', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'windows' } }],
            rowData: [{ country: 'Italy' }, { country: null }, { country: 'Australia' }],
        });

        await ColumnFilterHarness.open(api, 'country');
        // Excel windows: blanks sink to the bottom of the list (not right after Select All).
        expect(setItemLabels()).toEqual(['(Select All)', 'Australia', 'Italy', '(Blanks)']);

        await new FilterDom(api, 'excel windows buttons', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Australia
            ☑ Italy
            ☑ (Blanks)
            buttons: Apply | Cancel
            model: null
        `);
    });

    test('windows mode: deselecting everything and applying clears the model (Excel semantics)', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'windows' } }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        await filter.toggleSetItem('(Select All)');
        await asyncSetTimeout(0);
        await filter.apply();
        await asyncSetTimeout(0);

        // Excel windows treats "nothing selected + apply" as no filter (model cleared) → all rows visible.
        expect(api.getColumnFilterModel('country')).toBeNull();
        await new GridRows(api, 'excel windows deselect-all rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Italy"
            ├── LEAF id:1 country:"Australia"
            └── LEAF id:2 country:"France"
        `);
    });

    test('windows mode: a lower-case search selects every casing, Select All Search Results re-selects them and Enter applies', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'name',
                    filter: 'agSetColumnFilter',
                    filterParams: { excelMode: 'windows', caseSensitive: true } as ISetFilterParams,
                },
            ],
            rowData: [{ name: 'Michael' }, { name: 'michael' }, { name: 'MICHAEL' }, { name: null }, { name: 'Sarah' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'name');
        await filter.miniFilterSearch('mich');
        await asyncSetTimeout(0);
        const labels = setItemLabels();
        expect(labels).not.toContain('(Blanks)');
        expect(labels.filter((l) => l.toLowerCase() === 'michael')).toHaveLength(3);

        await filter.toggleSetItem('(Select All Search Results)');
        await new FilterDom(api, 'excel search results cleared', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: "mich"
            ☐ (Select All Search Results)
            ☐ Add current selection to filter
            ☐ MICHAEL
            ☐ Michael
            ☐ michael
            buttons: Apply ⊘ | Cancel
            model: null
        `);

        await filter.toggleSetItem('(Select All Search Results)');
        await new FilterDom(api, 'excel search results re-selected', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: "mich"
            ☑ (Select All Search Results)
            ☐ Add current selection to filter
            ☑ MICHAEL
            ☑ Michael
            ☑ michael
            buttons: Apply | Cancel
            model: null
        `);

        document
            .querySelector('.ag-filter-menu .ag-mini-filter input')!
            .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await asyncSetTimeout(0);

        expect((filter.getModel() as SetFilterModel).values.slice().sort()).toEqual(['MICHAEL', 'Michael', 'michael']);
        expect(api.getDisplayedRowCount()).toBe(3);
    });

    test('mac mode shows a single Reset button', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'mac' } }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'excel mac buttons', { colId: 'country' }).checkFilterDom(`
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

    test('windows mode reveals "Add current selection to filter" when the mini-filter has text', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'windows' } }],
            rowData: [{ country: 'Australia' }, { country: 'Austria' }, { country: 'Italy' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        // No add-current-selection row until the mini-filter is used.
        expect(setItemLabels()).not.toContain('Add current selection to filter');

        await filter.miniFilterSearch('Aus');
        await asyncSetTimeout(0);
        expect(setItemLabels()).toEqual([
            '(Select All Search Results)',
            'Add current selection to filter',
            'Australia',
            'Austria',
        ]);

        await new FilterDom(api, 'excel windows add-current-selection', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: "Aus"
            ☑ (Select All Search Results)
            ☐ Add current selection to filter
            ☑ Australia
            ☑ Austria
            buttons: Apply | Cancel
            model: null
        `);

        // Mini-filter search only narrows the panel list; grid rows stay unfiltered (model null).
        await new GridRows(api, 'excel windows mini-filter search rows unchanged').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Australia"
            ├── LEAF id:1 country:"Austria"
            └── LEAF id:2 country:"Italy"
        `);
    });

    test('mac mode also sinks (Blanks) to the bottom of the list', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { excelMode: 'mac' } }],
            rowData: [{ country: 'Italy' }, { country: null }, { country: 'Australia' }],
        });

        await ColumnFilterHarness.open(api, 'country');
        // Both excel modes push blanks last (shared excelMode behaviour), unlike the default (blanks first).
        expect(setItemLabels()).toEqual(['(Select All)', 'Australia', 'Italy', '(Blanks)']);

        await new FilterDom(api, 'excel mac blanks last', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Australia
            ☑ Italy
            ☑ (Blanks)
            buttons: Reset
            model: null
        `);
    });

    test('defaultToNothingSelected is ignored under excelMode and warns', async () => {
        // This test deliberately combines defaultToNothingSelected with excelMode, which warns #207
        // when the filter is created (asynchronously, on open). Suppress before that fires.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [207] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: { excelMode: 'windows', defaultToNothingSelected: true },
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }],
        });

        await ColumnFilterHarness.open(api, 'country');
        // Warning #207: defaultToNothingSelected ignored under excelMode.
        expect(warnSpy).toHaveBeenCalledWith(
            expect.any(String),
            expect.stringContaining('defaultToNothingSelected'),
            expect.any(String)
        );

        // Everything stays selected (defaultToNothingSelected had no effect).
        await new FilterDom(api, 'excel ignores defaultToNothingSelected', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ (Select All)
            ☑ Australia
            ☑ Italy
            buttons: Apply | Cancel
            model: null
        `);

        // Ignored defaultToNothingSelected means no filtering applied → all rows visible.
        await new GridRows(api, 'excel ignores defaultToNothingSelected rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Italy"
            └── LEAF id:1 country:"Australia"
        `);

        warnSpy.mockRestore();
    });
});

describe('Set Filter — default selection state', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('suppressSelectAll removes the (Select All) row', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', filterParams: { suppressSelectAll: true } }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        await ColumnFilterHarness.open(api, 'country');
        expect(setItemLabels()).toEqual(['Australia', 'France', 'Italy']);

        await new FilterDom(api, 'suppressSelectAll', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☑ Australia
            ☑ France
            ☑ Italy
            model: null
        `);
    });

    test('defaultToNothingSelected unchecks all in the UI but does not filter until a value is selected', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: { defaultToNothingSelected: true },
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'country');
        await new FilterDom(api, 'defaultToNothingSelected initial', { colId: 'country' }).checkFilterDom(`
            COLUMN FILTER (set)
            mini-filter: ""
            ☐ (Select All)
            ☐ Australia
            ☐ France
            ☐ Italy
            model: null
        `);

        // Nothing selected in the UI, but no filter is applied yet → grid stays unfiltered (all rows).
        await new GridRows(api, 'defaultToNothingSelected initial unfiltered rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Italy"
            ├── LEAF id:1 country:"Australia"
            └── LEAF id:2 country:"France"
        `);

        // Selecting one value applies a single-value filter.
        await filter.toggleSetItem('Italy');
        await asyncSetTimeout(0);

        const model = filter.getModel();
        expect(model).toEqual({ filterType: 'set', values: ['Italy'] });
        await new GridRows(api, 'defaultToNothingSelected one selected rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 country:"Italy"
        `);
    });

    test('replacing rowData re-derives available values and preserves the applied model', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }],
        });

        await api.setColumnFilterModel('country', { filterType: 'set', values: ['Italy'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        // New data introduces Germany and drops France; Italy (still present) stays filtered-in.
        api.setGridOption('rowData', [{ country: 'Italy' }, { country: 'Germany' }, { country: 'Australia' }]);
        await asyncSetTimeout(0);

        expect(api.getColumnFilterModel('country')).toEqual({ filterType: 'set', values: ['Italy'] });

        const filter = await ColumnFilterHarness.open(api, 'country');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', 'Australia', 'Germany', 'Italy']);

        await new GridRows(api, 'set filter after rowData replace rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 country:"Italy"
        `);
    });
});
