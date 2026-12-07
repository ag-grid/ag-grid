import { waitFor } from '@testing-library/dom';
import {
    AdvancedFilterBuilderHarness,
    FilterDom,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    firePointerLikeClick,
    installFilterLayoutMock,
    nudgeVirtualList,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type {
    ColDef,
    GridApi,
    IFilterParams,
    ISetFilterParams,
    SetAdvancedFilterModel,
    ValueFormatterParams,
    ValueGetterParams,
} from 'ag-grid-community';
import { MultiFilterModule } from 'ag-grid-enterprise';

import { DEFAULT_OPTIONS, ROW_DATA, SET_MODULES, SET_OPTIONS, TEXT_OPTIONS } from './advancedFilterSetFixture';

describe('Advanced Filter - Set Filter in the Builder', () => {
    const gridsManager = new TestGridsManager({ modules: SET_MODULES });

    beforeAll(() => installFilterLayoutMock());
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('only value pills that open a picker show the select icon', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'join',
            type: 'AND',
            conditions: [
                {
                    filterType: 'set',
                    colId: 'country',
                    type: 'isAnyOf',
                    values: ['Jamaica'],
                },
                {
                    filterType: 'number',
                    colId: 'age',
                    type: 'greaterThanOrEqual',
                    filter: 25,
                },
            ],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [setItem, inputItem] = await builder.conditionItems();
        const setPill = builder.valuePills(setItem)[0];

        expect(setPill.querySelector('.ag-icon-small-down')).not.toBeNull();
        expect(builder.valuePills(inputItem)[0].querySelector('.ag-icon-small-down')).toBeNull();
        expect(setPill.classList.contains('ag-advanced-filter-builder-set-values-pill')).toBe(true);
        expect(setPill.parentElement?.classList.contains('ag-advanced-filter-builder-set-values-pill-wrapper')).toBe(
            true
        );
        expect(
            setItem
                .closest('.ag-advanced-filter-builder-virtual-list-item')
                ?.classList.contains('ag-advanced-filter-builder-set-value-list')
        ).toBe(true);
        expect(
            inputItem
                .closest('.ag-advanced-filter-builder-virtual-list-item')
                ?.classList.contains('ag-advanced-filter-builder-set-value-list')
        ).toBe(false);
    });

    test('the value pill shows the chosen values', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica', 'Poland'],
        });
        api.showAdvancedFilterBuilder();
        await asyncSetTimeout(0);

        await new FilterDom(api, 'builder set pill').checkFilterDom(`
            BUILDER
            AND
              Country is any of (2) Jamaica, Poland
              + add
            buttons: Apply | Cancel
            model:
              filterType: "set"
              colId: "country"
              type: "isAnyOf"
              values:
                - "Jamaica"
                - "Poland"
        `);
    });

    test('a long list is shortened on the pill', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica', 'Poland', 'United Kingdom', 'United States'],
        });
        api.showAdvancedFilterBuilder();
        await asyncSetTimeout(0);

        await new FilterDom(api, 'builder long list').checkFilterDom(`
            BUILDER
            AND
              Country is any of (4) Jamaica, Poland, United Kingdom, +1 more
              + add
            buttons: Apply | Cancel
            model:
              filterType: "set"
              colId: "country"
              type: "isAnyOf"
              values:
                - "Jamaica"
                - "Poland"
                - "United Kingdom"
                - "United States"
        `);
    });

    test('an is none of condition reads on the pill as the option it is', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isNoneOf',
            values: ['Jamaica'],
        });
        api.showAdvancedFilterBuilder();
        await asyncSetTimeout(0);

        await new FilterDom(api, 'builder is none of pill').checkFilterDom(`
            BUILDER
            AND
              Country is none of (1) Jamaica
              + add
            buttons: Apply | Cancel
            model:
              filterType: "set"
              colId: "country"
              type: "isNoneOf"
              values:
                - "Jamaica"
        `);
    });

    test('a tree path shows on the pill as the path it is', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'athlete' },
                {
                    field: 'country',
                    filter: 'agSetColumnFilter',
                    filterParams: {
                        treeList: true,
                        treeListPathGetter: (value: string | null) => (value ? value.split('/') : null),
                    } satisfies ISetFilterParams,
                },
            ],
            rowData: [{ athlete: 'Anna Kowalski', country: 'Europe/Poland' }],
            enableAdvancedFilter: true,
        });

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Europe/Poland'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        expect(builder.valuePillText(item)).toBe('(1) Europe › Poland');
    });

    test('a value the column does not hold still shows on the pill as it is stored', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Atlantis', null],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        // No path resolves for a key the values no longer hold, so the pill falls back to the key itself;
        // a blank does resolve, and reads as the Set Filter's own label for it.
        expect(builder.valuePillText(item)).toBe('(2) Atlantis, (Blanks)');
    });

    test('the pill opens the column Set Filter itself', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        await firePointerLikeClick(builder.valuePills(item)[0]);
        await asyncSetTimeout(0);

        const picker = document.querySelector('.ag-advanced-filter-builder-set-picker');
        // Asserted first: `picker?.querySelector(...)` is undefined when nothing opened, which is not null.
        expect(picker).not.toBeNull();
        expect(picker!.querySelector('.ag-set-filter-list')).not.toBeNull();
        expect(picker!.querySelector('.ag-mini-filter')).not.toBeNull();
    });

    test('a column naming the set options in `filterOptions` opens the Set Filter, not its own', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            ...DEFAULT_OPTIONS,
            columnDefs: [
                {
                    field: 'athlete',
                    filter: 'agTextColumnFilter',
                    filterParams: { filterOptions: ['contains', 'isAnyOf'] },
                },
                { field: 'country', filter: 'agSetColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ],
        });

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'athlete',
            type: 'isAnyOf',
            values: ['Usain Bolt'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        await firePointerLikeClick(builder.valuePills(item)[0]);
        await asyncSetTimeout(0);

        const picker = document.querySelector('.ag-advanced-filter-builder-set-picker');
        expect(picker).not.toBeNull();
        expect(picker!.querySelector('.ag-set-filter-list')).not.toBeNull();
        expect(picker!.querySelector('.ag-mini-filter')).not.toBeNull();
    });

    test('the pill toggles the Set Filter it opened', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();
        const pill = builder.valuePills(item)[0];

        await firePointerLikeClick(pill);
        await asyncSetTimeout(0);
        expect(document.querySelector('.ag-advanced-filter-builder-set-picker')).not.toBeNull();

        await firePointerLikeClick(pill);
        await asyncSetTimeout(0);
        expect(document.querySelector('.ag-advanced-filter-builder-set-picker')).toBeNull();

        await firePointerLikeClick(pill);
        await asyncSetTimeout(0);
        expect(document.querySelector('.ag-advanced-filter-builder-set-picker')).not.toBeNull();
    });

    test('a click away from the pill closes the Set Filter it opened', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        await firePointerLikeClick(builder.valuePills(item)[0]);
        await asyncSetTimeout(0);
        expect(document.querySelector('.ag-advanced-filter-builder-set-picker')).not.toBeNull();

        await firePointerLikeClick(document.body);
        await asyncSetTimeout(0);
        expect(document.querySelector('.ag-advanced-filter-builder-set-picker')).toBeNull();
    });
});

describe('Advanced Filter - Set Filter Builder round trip', () => {
    const gridsManager = new TestGridsManager({ modules: [...SET_MODULES, MultiFilterModule] });

    beforeAll(() => installFilterLayoutMock());
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    const PICKER = '.ag-advanced-filter-builder-set-picker';

    async function openPicker(api: GridApi): Promise<{ builder: AdvancedFilterBuilderHarness; item: HTMLElement }> {
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();
        await firePointerLikeClick(builder.valuePills(item)[0]);
        await asyncSetTimeout(0);
        nudgeVirtualList(`${PICKER} .ag-virtual-list-viewport`);
        await asyncSetTimeout(0);
        return { builder, item };
    }

    async function togglePickerItem(label: string): Promise<void> {
        nudgeVirtualList(`${PICKER} .ag-virtual-list-viewport`);
        const item = Array.from(document.querySelectorAll<HTMLElement>(`${PICKER} .ag-set-filter-item`)).find(
            (el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim() === label
        );
        if (!item) {
            throw new Error(`Set Filter item "${label}" not in the Builder picker`);
        }
        await firePointerLikeClick(item.querySelector<HTMLElement>('input[type="checkbox"]') ?? item);
        await asyncSetTimeout(0);
    }

    test('a condition retargeted onto a Set Filter column in the Builder applies as a set model', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({ filterType: 'text', colId: 'athlete', type: 'contains', filter: 'a' });
        const builder = await AdvancedFilterBuilderHarness.open(api);

        const [item] = await builder.conditionItems();
        await builder.selectColumn(item, 'Country');
        await builder.selectOperator(item, 'is any of');

        await firePointerLikeClick(builder.valuePills(item)[0]);
        await asyncSetTimeout(0);
        await togglePickerItem('Jamaica');
        await builder.apply();

        expect(api.getAdvancedFilterModel()).toEqual({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        await new GridRows(api, 'builder authored set condition').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 athlete:"Usain Bolt" country:"Jamaica" age:25
        `);
    });

    test('ticking the last unticked value keeps every value, rather than reading as nothing selected', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['United States', 'United Kingdom', 'Jamaica', 'Poland'],
        });
        const { builder, item } = await openPicker(api);
        expect(builder.valuePillText(item)).toBe('(4) United States, United Kingdom, Jamaica, +1 more');

        // To the Set Filter an all-ticked list is "no selection to apply"; to a condition it is every value.
        await togglePickerItem('(Blanks)');

        // Every value, spelled out in the order the column's own list offers them.
        expect(builder.valuePillText(item)).toBe('(5) (Blanks), Jamaica, Poland, +2 more');
        expect(builder.applyDisabled()).toBe(false);
        await builder.apply();
        expect((api.getAdvancedFilterModel() as SetAdvancedFilterModel).values).toEqual([
            null,
            'Jamaica',
            'Poland',
            'United Kingdom',
            'United States',
        ]);
    });

    test('the picker shows the values the condition already holds as selected', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        await openPicker(api);

        const checked = Array.from(document.querySelectorAll<HTMLElement>(`${PICKER} .ag-set-filter-item`))
            .filter((el) => el.querySelector('input[type="checkbox"]:checked'))
            .map((el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim());
        expect(checked).toEqual(['Jamaica']);
    });

    test('with preservePreviousValues the picker keeps a condition value whose rows are gone, in its sorted place', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            ...DEFAULT_OPTIONS,
            columnDefs: [
                { field: 'athlete', filter: 'agTextColumnFilter' },
                { field: 'country', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: true } },
            ],
        });
        api.setAdvancedFilterModel({ filterType: 'set', colId: 'country', type: 'isAnyOf', values: ['Jamaica'] });
        api.setGridOption(
            'rowData',
            ROW_DATA.filter((row) => row.country !== 'Jamaica')
        );
        await asyncSetTimeout(0);
        await openPicker(api);

        const items = Array.from(document.querySelectorAll<HTMLElement>(`${PICKER} .ag-set-filter-item`));
        const label = (el: HTMLElement) => el.querySelector('.ag-checkbox-label')?.textContent?.trim();
        expect(items.filter((el) => el.querySelector('input[type="checkbox"]:checked')).map(label)).toEqual([
            'Jamaica',
        ]);
        expect(items.filter((el) => el.classList.contains('ag-set-filter-item-missing')).map(label)).toEqual([
            'Jamaica',
        ]);
        const countries = items.map(label).filter((text) => text !== '(Select All)');
        expect(countries).toContain('Jamaica');
        expect(countries).toEqual([...countries].sort());
    });

    test('with preservePreviousValues from filterParams as objects or functions, a value leaving before first use is kept, on a Set Filter or a Multi Filter child', async () => {
        const setParams = { preservePreviousValues: true };
        const defs: ColDef[] = [
            { field: 'country', filter: 'agSetColumnFilter', filterParams: () => setParams },
            {
                field: 'country',
                filter: 'agMultiColumnFilter',
                filterParams: {
                    filters: [
                        { filter: 'agTextColumnFilter' },
                        { filter: 'agSetColumnFilter', filterParams: setParams },
                    ],
                },
            },
            {
                field: 'country',
                filter: 'agMultiColumnFilter',
                // Reads a param only a filter is handed, as an app's function may.
                filterParams: (params: IFilterParams) => ({
                    filters: [
                        { filter: 'agTextColumnFilter' },
                        {
                            filter: typeof params.getValue === 'function' ? 'agSetColumnFilter' : 'x',
                            filterParams: setParams,
                        },
                    ],
                }),
            },
        ];
        const retained: string[][] = [];
        for (const def of defs) {
            const api = await gridsManager.createGridAndWait('grid1', {
                ...DEFAULT_OPTIONS,
                columnDefs: [{ field: 'athlete', filter: 'agTextColumnFilter' }, def],
            });
            const remaining = ROW_DATA.filter((row) => row.country !== 'Jamaica');
            api.setGridOption('rowData', remaining);
            await asyncSetTimeout(0);
            api.setAdvancedFilterModel({
                filterType: 'set',
                colId: 'country',
                type: 'isAnyOf',
                values: [remaining[0].country],
            });
            await openPicker(api);
            const items = Array.from(document.querySelectorAll<HTMLElement>(`${PICKER} .ag-set-filter-item-missing`));
            retained.push(items.map((el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim() ?? ''));
            gridsManager.reset();
        }

        expect(retained).toEqual([['Jamaica'], ['Jamaica'], ['Jamaica']]);
    });

    test('the Advanced Filter caps the values it keeps, sparing those its applied expression names in either case rule', async () => {
        const columnDefs = (caseSensitive: boolean): ColDef[] => [
            { field: 'athlete', filter: 'agTextColumnFilter' },
            {
                field: 'country',
                filter: 'agSetColumnFilter',
                filterParams: { preservePreviousValues: true, preservePreviousValuesLimit: 1, caseSensitive },
            },
        ];
        const api = await gridsManager.createGridAndWait('grid1', {
            ...DEFAULT_OPTIONS,
            columnDefs: columnDefs(false),
        });
        api.setAdvancedFilterModel({ filterType: 'set', colId: 'country', type: 'isAnyOf', values: ['Jamaica'] });
        // an evicted value would come back known only by its key, listed last
        api.setGridOption('columnDefs', columnDefs(true));
        await asyncSetTimeout(0);
        for (const gone of ['Jamaica', 'United Kingdom', 'United States']) {
            api.setGridOption(
                'rowData',
                ROW_DATA.filter((row) => row.country === 'Poland' || row.country === gone)
            );
            await asyncSetTimeout(0);
        }
        api.setGridOption(
            'rowData',
            ROW_DATA.filter((row) => row.country === 'Poland')
        );
        await asyncSetTimeout(0);
        await openPicker(api);

        const missing = Array.from(document.querySelectorAll<HTMLElement>(`${PICKER} .ag-set-filter-item-missing`));
        expect(missing.map((el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim())).toEqual([
            'Jamaica',
            'United States',
        ]);
    });

    test('the clear actions, and turning the option off, discard the values it keeps but those its expression names', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            ...DEFAULT_OPTIONS,
            columnDefs: [
                { field: 'athlete', filter: 'agTextColumnFilter' },
                { field: 'country', filter: 'agSetColumnFilter', filterParams: { preservePreviousValues: true } },
            ],
        });
        api.setAdvancedFilterModel({ filterType: 'set', colId: 'country', type: 'isAnyOf', values: ['Jamaica'] });
        const removeCountries = async (...countries: string[]) => {
            api.setGridOption(
                'rowData',
                ROW_DATA.filter((row) => !countries.some((country) => country === row.country))
            );
            await asyncSetTimeout(0);
        };
        const missingInPicker = async () => {
            const { builder } = await openPicker(api);
            const missing = Array.from(document.querySelectorAll<HTMLElement>(`${PICKER} .ag-set-filter-item-missing`));
            const labels = missing.map((el) => el.querySelector('.ag-checkbox-label')?.textContent?.trim());
            await builder.close();
            return labels;
        };

        await removeCountries('Jamaica', 'Poland');
        expect(await missingInPicker()).toEqual(['Jamaica', 'Poland']);
        api.doFilterAction({ colId: 'country', action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(await missingInPicker()).toEqual(['Jamaica']);

        await removeCountries('Jamaica', 'United Kingdom');
        expect(await missingInPicker()).toEqual(['Jamaica', 'United Kingdom']);
        api.doFilterAction({ action: 'clearPreservedValues' });
        await asyncSetTimeout(0);
        expect(await missingInPicker()).toEqual(['Jamaica']);

        await removeCountries('Jamaica', 'United States');
        expect(await missingInPicker()).toEqual(['Jamaica', 'United States']);
        api.doFilterAction({ colId: 'country', action: 'clearUnselectedPreservedValues' });
        await asyncSetTimeout(0);
        expect(await missingInPicker()).toEqual(['Jamaica']);

        // Turning the option off discards them all, the expression's value included.
        await removeCountries('Jamaica', 'Poland');
        expect(await missingInPicker()).toEqual(['Jamaica', 'Poland']);
        api.setGridOption('columnDefs', [
            { field: 'athlete', filter: 'agTextColumnFilter' },
            { field: 'country', filter: 'agSetColumnFilter' },
        ]);
        await asyncSetTimeout(0);
        expect(await missingInPicker()).toEqual([]);
    });

    test("a Multi Filter's Set Filter child configures the picker, with the Multi Filter's params given as an object or a function", async () => {
        const setChild = {
            filter: 'agSetColumnFilter',
            filterParams: { valueFormatter: (p: ValueFormatterParams) => `#${p.value}` },
        };
        const labels: string[][] = [];
        for (const filterParams of [
            { filters: [setChild] },
            // Children only when called with the grid's params.
            (params: IFilterParams) => typeof params.getValue === 'function' && { filters: [setChild] },
        ]) {
            const api = await gridsManager.createGridAndWait('grid1', {
                ...DEFAULT_OPTIONS,
                columnDefs: [
                    { field: 'athlete', filter: 'agTextColumnFilter' },
                    { field: 'country', filter: 'agMultiColumnFilter', filterParams },
                ],
            });
            api.setAdvancedFilterModel({ filterType: 'set', colId: 'country', type: 'isAnyOf', values: ['Jamaica'] });
            await openPicker(api);
            labels.push(
                Array.from(document.querySelectorAll(`${PICKER} .ag-set-filter-item .ag-checkbox-label`)).map(
                    (el) => el.textContent?.trim() ?? ''
                )
            );
            gridsManager.reset();
        }

        expect(labels[0]).toEqual([
            '(Select All)',
            '#null',
            '#Jamaica',
            '#Poland',
            '#United Kingdom',
            '#United States',
        ]);
        expect(labels[1]).toEqual(labels[0]);
    });

    test("a Multi Filter's Set Filter child reads the values through its own `filterValueGetter`", async () => {
        const setChild = {
            filter: 'agSetColumnFilter',
            filterValueGetter: (p: ValueGetterParams) => `x-${p.data.country}`,
        };
        const api = await gridsManager.createGridAndWait('grid1', {
            ...DEFAULT_OPTIONS,
            columnDefs: [
                { field: 'athlete', filter: 'agTextColumnFilter' },
                { field: 'country', filter: 'agMultiColumnFilter', filterParams: { filters: [setChild] } },
            ],
        });
        api.setAdvancedFilterModel({ filterType: 'set', colId: 'country', type: 'isAnyOf', values: ['x-Jamaica'] });
        await openPicker(api);

        expect(
            Array.from(document.querySelectorAll(`${PICKER} .ag-set-filter-item .ag-checkbox-label`)).map(
                (el) => el.textContent?.trim() ?? ''
            )
        ).toEqual(['(Select All)', 'x-Jamaica', 'x-Poland', 'x-United Kingdom', 'x-United States', 'x-null']);
        await new GridRows(api, 'set child getter').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 athlete:"Usain Bolt" country:"Jamaica"
        `);
    });

    test('choosing another value in the picker updates the pill, the model and the rows', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const { builder, item } = await openPicker(api);
        await togglePickerItem('Poland');

        // The pill follows the picker straight away; the model waits for the Builder's own Apply.
        expect(builder.valuePillText(item)).toBe('(2) Jamaica, Poland');
        expect(api.getAdvancedFilterModel()).toEqual({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });

        await builder.apply();

        await new FilterDom(api, 'builder picker selection applied').checkFilterDom(`
            ADVANCED FILTER
            input: "[Country] is any of ["Jamaica", "Poland"]"
            valid: true
            buttons: Apply ⊘ | Builder
            model:
              filterType: "set"
              colId: "country"
              type: "isAnyOf"
              values:
                - "Jamaica"
                - "Poland"
        `);
        await new GridRows(api, 'builder picker selection rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:2 athlete:"Usain Bolt" country:"Jamaica" age:25
            └── LEAF id:3 athlete:"Anna Kowalski" country:"Poland" age:19
        `);
    });

    test('changing a set option for one that takes a value drops the values and the set filterType', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        await builder.selectOperator(item, 'contains');
        expect(
            item
                .closest('.ag-advanced-filter-builder-virtual-list-item')
                ?.classList.contains('ag-advanced-filter-builder-set-value-list')
        ).toBe(false);
        await builder.setValue(item, 'Pol');
        await builder.apply();

        // `values` is not one of the operand keys, so leaving a list option has to drop it on its own account.
        expect(api.getAdvancedFilterModel()).toEqual({
            filterType: 'text',
            colId: 'country',
            type: 'contains',
            filter: 'Pol',
        });
        await new GridRows(api, 'set condition changed to a text one').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:3 athlete:"Anna Kowalski" country:"Poland" age:19
        `);
    });

    test('changing a set option for one that takes nothing leaves no values behind either', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();

        await builder.selectOperator(item, 'is blank');
        await builder.apply();

        expect(api.getAdvancedFilterModel()).toEqual({ filterType: 'text', colId: 'country', type: 'blank' });
        await new GridRows(api, 'set condition changed to is blank').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:4 athlete:"Li Wei" country:null age:28
        `);
    });

    test('a set option changed away and back leaves nothing chosen, not the values it held before', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [item] = await builder.conditionItems();
        expect(builder.valuePillText(item)).toBe('(1) Jamaica');

        await builder.selectOperator(item, 'contains');
        await builder.selectOperator(item, 'is any of');

        // The values left with the option, so coming back to it is a fresh choice rather than the old one.
        // Only reachable this way: an applied model is re-parsed from the text, which never carries them.
        expect(builder.valuePillText(item)).toBe('Enter a value...');
        expect(builder.valuePills(item)[0].classList.contains('ag-advanced-filter-builder-set-values-pill-empty')).toBe(
            true
        );
        expect(builder.applyDisabled()).toBe(true);
    });

    test('Tab on a set option in the operator picker applies it, adding the values pill', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);
        const builder = await AdvancedFilterBuilderHarness.open(api);
        await builder.addCondition();
        const [item] = await builder.conditionItems();
        await builder.selectColumn(item, 'Country');

        const pill = await builder.openOperatorPicker(item);
        for (let i = 0; i < TEXT_OPTIONS.length; ++i) {
            pill.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        }
        await waitFor(() => expect(builder.highlightedOption()).toBe(SET_OPTIONS[0]));
        pill.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        await asyncSetTimeout(0);

        expect(builder.operatorPillText(item)).toBe(SET_OPTIONS[0]);
        expect(builder.valuePills(item)[0].classList.contains('ag-advanced-filter-builder-set-values-pill-empty')).toBe(
            true
        );
    });

    test('Escape closes the picker and hands focus back to the pill, as the input pill does', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        const { builder, item } = await openPicker(api);
        const pill = builder.valuePills(item)[0];

        // The popup only answers Escape while it holds focus, which is also what makes the restore matter.
        const miniFilter = document.querySelector<HTMLElement>(`${PICKER} .ag-mini-filter input`)!;
        miniFilter.focus();
        expect(document.activeElement).toBe(miniFilter);

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await asyncSetTimeout(0);

        expect(document.querySelector(PICKER)).toBeNull();
        expect(document.activeElement).toBe(pill);
    });

    test('deselecting the last value leaves the pill with nothing to show', async () => {
        const api = await gridsManager.createGridAndWait('grid1', DEFAULT_OPTIONS);

        api.setAdvancedFilterModel({
            filterType: 'set',
            colId: 'country',
            type: 'isAnyOf',
            values: ['Jamaica'],
        });
        await openPicker(api);
        await togglePickerItem('Jamaica');

        await new FilterDom(api, 'builder picker emptied').checkFilterDom(`
            BUILDER
            AND
              Country is any of Enter a value... ✗
              + add
            buttons: Apply ⊘ | Cancel
            model:
              filterType: "set"
              colId: "country"
              type: "isAnyOf"
              values:
                - "Jamaica"
        `);
    });
});
