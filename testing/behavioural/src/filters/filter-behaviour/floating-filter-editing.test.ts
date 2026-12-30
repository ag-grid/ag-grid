import { fireEvent, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    FilterDom,
    FloatingFilterHarness,
    GridRows,
    LEGACY_FILTER_WARNING_IDS,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    setNativeInputValue,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';
import { onTestFinished } from 'vitest';
import type { MockInstance } from 'vitest';

import type {
    ColDef,
    GridApi,
    IDoesFilterPassParams,
    IFilterComp,
    SuppressHeaderKeyboardEventParams,
} from 'ag-grid-community';
import {
    BigIntFilterModule,
    ClientSideRowModelModule,
    CustomFilterModule,
    DateFilterModule,
    LocaleModule,
    NumberFilterModule,
    TextFilterModule,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { MultiFilterModule, SetFilterModule } from 'ag-grid-enterprise';

/** Asserts AG Grid logged warning `#id`, its message containing `phrase`, to the silenced `console.warn`. */
const expectWarned = (warnSpy: MockInstance, id: number, phrase: string): void =>
    expect(warnSpy).toHaveBeenCalledWith(
        `AG Grid: warning #${id}`,
        expect.stringContaining(phrase),
        expect.any(String)
    );

/**
 * Black-box coverage for editing/displaying floating filters (floatingFilter:true) across text,
 * number, date and set columns: typing updates model + rows, API writeback updates the display,
 * read-only filters (set, range) show a summary, and clearing. Driven via GridApi + real DOM only.
 */

const floatingBody = (api: GridApi, colId: string): HTMLElement => FloatingFilterHarness.get(api, colId).body;

const floatingInput = (api: GridApi, colId: string): HTMLInputElement => FloatingFilterHarness.get(api, colId).input();

const typeInto = setNativeInputValue;

describe('Floating filter editing', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            LocaleModule,
            TextFilterModule,
            NumberFilterModule,
            BigIntFilterModule,
            DateFilterModule,
            SetFilterModule,
        ],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    // --- Text ---

    test('text: typing filters (contains), API writeback updates display, clearing resets', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agTextColumnFilter',
                    filterParams: { debounceMs: 0 },
                    floatingFilter: true,
                },
            ],
            rowData: [{ country: 'Ireland' }, { country: 'Italy' }, { country: 'Australia' }],
        });
        await asyncSetTimeout(0);

        // Starts empty, no model, all rows.
        expect(floatingInput(api, 'country').value).toBe('');
        expect(api.getColumnFilterModel('country')).toBeNull();

        // Type into the floating filter → default option is `contains`.
        typeInto(floatingInput(api, 'country'), 'ital');
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);

        expect(api.getColumnFilterModel('country')).toEqual({ filterType: 'text', type: 'contains', filter: 'ital' });
        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'text typed contains').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 country:"Italy"
        `);

        // Setting a different model via API writes back to the floating display.
        await api.setColumnFilterModel('country', { filterType: 'text', type: 'contains', filter: 'aus' });
        await api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(floatingInput(api, 'country').value).toBe('aus');
        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'text api writeback').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 country:"Australia"
        `);
        await new FilterDom(api, 'text floating editable', { mode: 'floating-filter', colId: 'country' })
            .checkFilterDom(`
                FLOATING FILTER country
                input: "aus"
                active: true
                model:
                  filterType: "text"
                  type: "contains"
                  filter: "aus"
            `);

        // Clearing the floating input clears the model and restores all rows.
        typeInto(floatingInput(api, 'country'), '');
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(api.getColumnFilterModel('country')).toBeNull();
        expect(api.getDisplayedRowCount()).toBe(3);
        await new GridRows(api, 'text cleared restores all').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Ireland"
            ├── LEAF id:1 country:"Italy"
            └── LEAF id:2 country:"Australia"
        `);
    });

    test('text: a locale phrases how the summary joins combined conditions', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', floatingFilter: true }],
            rowData: [{ country: 'Italy' }, { country: 'Iceland' }],
            localeText: { orCondition: 'または', filterSummaryJoin: '${left}、${operator}${right}' },
        });

        await api.setColumnFilterModel('country', {
            filterType: 'text',
            operator: 'OR',
            conditions: [
                { filterType: 'text', type: 'contains', filter: 'ita' },
                { filterType: 'text', type: 'contains', filter: 'ice' },
            ],
        });
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        expect(floatingInput(api, 'country').value).toBe('ita、またはice');
    });

    test('number: a locale phrases the read-only range summary', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'age', filter: 'agNumberColumnFilter', floatingFilter: true }],
            rowData: [{ age: 10 }, { age: 25 }],
            localeText: { filterSummaryFloatingRange: '${from}～${to}' },
        });

        await api.setColumnFilterModel('age', { filterType: 'number', type: 'inRange', filter: 20, filterTo: 35 });
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        expect(floatingInput(api, 'age').value).toBe('20～35');
    });

    test.each([
        ['text', 'agTextColumnFilter'],
        ['number', 'agNumberColumnFilter'],
        ['bigint', 'agBigIntColumnFilter'],
        ['date', 'agDateColumnFilter'],
    ])('%s: blank options show their name, or the translation of it', async (filterType, filter) => {
        const columnDefs: ColDef[] = [{ field: 'value', filter, floatingFilter: true }];
        const showModel = async (api: GridApi, model: object, expected: string): Promise<void> => {
            await api.setColumnFilterModel('value', model);
            api.onFilterChanged();
            // A date column also has its hidden date picker input, so find the read-only text input.
            const readOnlyInput = () => floatingBody(api, 'value').querySelector<HTMLInputElement>('input[readonly]');
            await waitFor(() => expect(readOnlyInput()?.value).toBe(expected));
        };
        const blank = { filterType, type: 'blank' };
        const notBlank = { filterType, type: 'notBlank' };

        const api = await gridsManager.createGridAndWait('grid1', { columnDefs, rowData: [{ value: null }] });
        await showModel(api, blank, 'Blank');
        await showModel(api, notBlank, 'Not blank');
        await showModel(api, { filterType, operator: 'OR', conditions: [blank, notBlank] }, 'Blank OR Not blank');

        const translatedApi = await gridsManager.createGridAndWait('grid2', {
            columnDefs,
            rowData: [{ value: null }],
            localeText: { blank: 'Vide', notBlank: 'Non vide' },
        });
        await showModel(translatedApi, blank, 'Vide');
        await showModel(translatedApi, notBlank, 'Non vide');
    });

    test('set: a locale phrases the read-only summary, with and without hidden values', async () => {
        const countries = Array.from({ length: 12 }, (_, i) => `C${String(i).padStart(2, '0')}`);
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', floatingFilter: true }],
            rowData: countries.map((country) => ({ country })),
            localeText: {
                filterSummaryListSeparator: '、',
                filterSummaryFloatingList: '${values}（${count}件）',
            },
        });

        await api.setColumnFilterModel('country', { filterType: 'set', values: ['C00', 'C01'] });
        await api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(floatingInput(api, 'country').value).toBe('C00、C01（2件）');

        // Eleven of the twelve values, so the filter stays active and one more than the ten shown is hidden.
        await api.setColumnFilterModel('country', { filterType: 'set', values: countries.slice(0, 11) });
        await api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(floatingInput(api, 'country').value).toBe(`${countries.slice(0, 10).join('、')}、...（11件）`);
    });

    test('text: a combined (two-condition) model set via API renders read-only with a summary', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agTextColumnFilter',
                    filterParams: { debounceMs: 0 },
                    floatingFilter: true,
                },
            ],
            rowData: [{ country: 'Ireland' }, { country: 'Italy' }, { country: 'Iceland' }, { country: 'France' }],
        });
        await asyncSetTimeout(0);

        await api.setColumnFilterModel('country', {
            filterType: 'text',
            operator: 'OR',
            conditions: [
                { filterType: 'text', type: 'contains', filter: 'ita' },
                { filterType: 'text', type: 'contains', filter: 'ice' },
            ],
        });
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        // A combined model is never editable in the floating filter: input is read-only and shows a summary.
        const input = floatingInput(api, 'country');
        expect(input.readOnly).toBe(true);
        expect(input.value).toBe('ita OR ice');
        expect(api.getDisplayedRowCount()).toBe(2);
        await new GridRows(api, 'text combined rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 country:"Italy"
            └── LEAF id:2 country:"Iceland"
        `);
        await new FilterDom(api, 'text floating read-only', { mode: 'floating-filter', colId: 'country' })
            .checkFilterDom(`
                FLOATING FILTER country
                input: "ita OR ice" [read-only]
                active: true
                model:
                  filterType: "text"
                  operator: "OR"
                  conditions:
                    - filterType: "text"
                      type: "contains"
                      filter: "ita"
                    - filterType: "text"
                      type: "contains"
                      filter: "ice"
            `);
    });

    // --- Number ---

    test('number: typing filters (equals), API writeback updates display, clearing resets', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 }, floatingFilter: true },
            ],
            rowData: [{ age: 10 }, { age: 20 }, { age: 30 }],
        });
        await asyncSetTimeout(0);

        expect(floatingInput(api, 'age').value).toBe('');

        // Type `20` → default option is `equals`.
        typeInto(floatingInput(api, 'age'), '20');
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(api.getColumnFilterModel('age')).toEqual({ filterType: 'number', type: 'equals', filter: 20 });
        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'number typed equals').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 age:20
        `);

        // API writeback to a different equals value.
        await api.setColumnFilterModel('age', { filterType: 'number', type: 'equals', filter: 30 });
        await api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(floatingInput(api, 'age').value).toBe('30');
        await new GridRows(api, 'number api writeback').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 age:30
        `);

        // Clear.
        typeInto(floatingInput(api, 'age'), '');
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(api.getColumnFilterModel('age')).toBeNull();
        expect(api.getDisplayedRowCount()).toBe(3);
        await new GridRows(api, 'number cleared restores all').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 age:10
            ├── LEAF id:1 age:20
            └── LEAF id:2 age:30
        `);
    });

    test('number: a range (inRange) model set via API renders read-only in the floating filter', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 }, floatingFilter: true },
            ],
            rowData: [{ age: 10 }, { age: 25 }, { age: 40 }],
        });
        await asyncSetTimeout(0);

        await api.setColumnFilterModel('age', { filterType: 'number', type: 'inRange', filter: 20, filterTo: 35 });
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        // A 2-input option is not editable in the floating filter: the single input is read-only and
        // shows the range summary rather than an editable value.
        const input = floatingInput(api, 'age');
        expect(input.readOnly).toBe(true);
        expect(input.value).toContain('20');
        expect(input.value).toContain('35');
        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'number inRange rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 age:25
        `);
        await new FilterDom(api, 'number floating read-only', { mode: 'floating-filter', colId: 'age' })
            .checkFilterDom(`
                FLOATING FILTER age
                input: "20-35" [read-only]
                active: true
                model:
                  filterType: "number"
                  type: "inRange"
                  filter: 20
                  filterTo: 35
            `);
    });

    test('number: non-numeric typing produces no model and leaves all rows', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 }, floatingFilter: true },
            ],
            rowData: [{ age: 10 }, { age: 20 }, { age: 30 }],
        });
        await asyncSetTimeout(0);

        // input[type=number] discards non-numeric text, so the parsed value stays empty → no model.
        typeInto(floatingInput(api, 'age'), 'abc');
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);

        expect(api.getColumnFilterModel('age')).toBeNull();
        expect(api.getDisplayedRowCount()).toBe(3);
        await new GridRows(api, 'number non-numeric unchanged').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 age:10
            ├── LEAF id:1 age:20
            └── LEAF id:2 age:30
        `);
    });

    // --- Date ---

    test('date: editable equals input types a date and filters rows', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'date', filter: 'agDateColumnFilter', filterParams: { debounceMs: 0 }, floatingFilter: true },
            ],
            rowData: [{ date: '2024-01-01' }, { date: '2024-05-01' }, { date: '2024-09-01' }],
        });
        await asyncSetTimeout(0);

        // Default equals option → an editable date input is shown.
        const input = floatingInput(api, 'date');
        expect(input.type).toBe('date');
        expect(input.readOnly).toBe(false);

        typeInto(input, '2024-05-01');
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);

        const model = api.getColumnFilterModel<{ type: string; dateFrom: string }>('date');
        expect(model?.type).toBe('equals');
        expect(model?.dateFrom).toContain('2024-05-01');
        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'date typed equals').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 date:"2024-05-01"
        `);
    });

    test('date: a single equals model set via API writes back into the editable date input', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'date', filter: 'agDateColumnFilter', filterParams: { debounceMs: 0 }, floatingFilter: true },
            ],
            rowData: [{ date: '2024-01-01' }, { date: '2024-05-01' }, { date: '2024-09-01' }],
        });
        await asyncSetTimeout(0);

        await api.setColumnFilterModel('date', {
            filterType: 'date',
            type: 'equals',
            dateFrom: '2024-09-01',
            dateTo: null,
        });
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        // Single-input equals stays editable: the date input (not the read-only text) shows the value.
        const input = floatingInput(api, 'date');
        expect(input.type).toBe('date');
        expect(input.readOnly).toBe(false);
        expect(input.value).toBe('2024-09-01');
        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'date api writeback rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 date:"2024-09-01"
        `);
        await new FilterDom(api, 'date floating editable', { mode: 'floating-filter', colId: 'date' }).checkFilterDom(`
            FLOATING FILTER date
            input [date]: "2024-09-01"
            active: true
            model:
              filterType: "date"
              type: "equals"
              dateFrom: "2024-09-01"
              dateTo: null
        `);
    });

    test('date: a range (inRange) model set via API renders the read-only summary and hides the date input', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'date', filter: 'agDateColumnFilter', filterParams: { debounceMs: 0 }, floatingFilter: true },
            ],
            rowData: [{ date: '2024-01-01' }, { date: '2024-05-01' }, { date: '2024-09-01' }],
        });
        await asyncSetTimeout(0);

        await api.setColumnFilterModel('date', {
            filterType: 'date',
            type: 'inRange',
            dateFrom: '2024-03-15',
            dateTo: '2024-06-30',
        });
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        // Read-only: the visible input is the summary text, not the editable date input.
        const input = floatingInput(api, 'date');
        expect(input.type).toBe('text');
        expect(input.readOnly).toBe(true);
        expect(input.value).toContain('2024-03-15');
        expect(input.value).toContain('2024-06-30');

        // The editable date input is hidden while read-only.
        const dateInput = floatingBody(api, 'date').querySelector<HTMLInputElement>('input[type="date"]');
        expect(dateInput?.closest('.ag-hidden')).not.toBeNull();

        expect(api.getDisplayedRowCount()).toBe(1);
        await new GridRows(api, 'date inRange rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 date:"2024-05-01"
        `);
        await new FilterDom(api, 'date floating read-only', { mode: 'floating-filter', colId: 'date' }).checkFilterDom(`
            FLOATING FILTER date
            input: "2024-03-15-2024-06-30" [read-only]
            active: true
            model:
              filterType: "date"
              type: "inRange"
              dateFrom: "2024-03-15"
              dateTo: "2024-06-30"
        `);
    });

    // Every range is complete: a half-filled one applies nothing, so the outcome assertion would be vacuous.
    test.each([
        ['country', 'agTextColumnFilter', 1, { filterType: 'text', type: 'contains', filter: 'ita' }, false],
        ['age', 'agNumberColumnFilter', 2, { filterType: 'number', type: 'inRange', filter: 20, filterTo: 35 }, true],
        [
            'date',
            'agDateColumnFilter',
            2,
            { filterType: 'date', type: 'inRange', dateFrom: '2024-01-01', dateTo: '2024-03-01' },
            true,
        ],
        ['big', 'agBigIntColumnFilter', 1, { filterType: 'bigint', type: 'equals', filter: '9' }, false],
    ])('%s mounts %s inputs, read-only or not', async (colId, filter, expectedInputs, model, readOnlyWhenApplied) => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: colId, filter, filterParams: { debounceMs: 0 }, floatingFilter: true }],
            rowData: [{ [colId]: '2024-01-01' }],
        });
        await asyncSetTimeout(0);

        const floating = FloatingFilterHarness.get(api, colId);
        expect(floating.allInputs()).toHaveLength(expectedInputs);
        expect(floating.inputs()).toHaveLength(1);

        await api.setColumnFilterModel(colId, model);
        await api.onFilterChanged();
        await asyncSetTimeout(0);

        // Whatever the model, exactly one input is on show and the element count never moves. Which one it is
        // does move: a two-value option has no single editor, so the summary takes the slot.
        expect(floating.allInputs()).toHaveLength(expectedInputs);
        expect(floating.inputs()).toHaveLength(1);
        expect(floating.input().readOnly).toBe(readOnlyWhenApplied);
        expect(floating.input().value).not.toBe('');
    });

    test('a key pressed in a floating filter the grid holds no header focus for is not suppressed', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agTextColumnFilter',
                    floatingFilter: true,
                    filterParams: { debounceMs: 0 },
                    suppressHeaderKeyboardEvent: () => false,
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Spain' }],
        });
        await asyncSetTimeout(0);

        // Nothing has registered header focus, so there is no cell to describe to `suppressHeaderKeyboardEvent`.
        const floating = FloatingFilterHarness.get(api, 'country');
        // Suppression is `stopPropagation`, so an ancestor listener is what observes it not happening.
        let reachedGrid = false;
        getGridElement(api)!.addEventListener('keydown', () => {
            reachedGrid = true;
        });
        // A listener that throws still propagates, so the throw itself is what has to be asserted on.
        const errors: string[] = [];
        const onError = (event: ErrorEvent) => {
            errors.push(event.message);
        };
        window.addEventListener('error', onError);
        try {
            fireEvent.keyDown(floating.input(), { key: 'Enter' });
            await asyncSetTimeout(0);
        } finally {
            window.removeEventListener('error', onError);
        }
        expect(errors).toEqual([]);
        expect(reachedGrid).toBe(true);

        await floating.setValue('ita');
        await asyncSetTimeout(0);
        expect(api.getColumnFilterModel('country')).toEqual({ filterType: 'text', type: 'contains', filter: 'ita' });
    });

    test('suppressHeaderKeyboardEvent is still consulted for a floating filter the grid holds no focus for', async () => {
        const seen: SuppressHeaderKeyboardEventParams[] = [];
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    filter: 'agTextColumnFilter',
                    floatingFilter: true,
                    filterParams: { debounceMs: 0 },
                    suppressHeaderKeyboardEvent: (params) => {
                        seen.push(params);
                        return true;
                    },
                },
            ],
            rowData: [{ country: 'Italy' }, { country: 'Spain' }],
        });
        await asyncSetTimeout(0);

        // Nothing has registered header focus, so the callback is described by the cell the key landed on
        // rather than being skipped: a column that suppresses still gets its say.
        fireEvent.keyDown(FloatingFilterHarness.get(api, 'country').input(), { key: 'Enter' });
        await asyncSetTimeout(0);

        expect(seen).toHaveLength(1);
        expect(seen[0].headerRowIndex).toBe(1);
        expect(seen[0].column).toBe(api.getColumn('country'));
    });

    describe.each([false, true])('set (enableFilterHandlers: %s)', (enableFilterHandlers) => {
        let warnSpy: MockInstance | undefined;

        beforeEach(() => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
            // Every test here builds a grid with the deprecated `enableFilterHandlers: false`, so each warns #348.
            warnSpy = enableFilterHandlers ? undefined : vi.spyOn(console, 'warn').mockImplementation(() => {});
        });

        afterEach(() => {
            try {
                if (warnSpy) {
                    expectWarned(warnSpy, 348, '`enableFilterHandlers: false` is deprecated');
                }
            } finally {
                warnSpy?.mockRestore();
            }
        });

        test('read-only floating filter shows the selection summary and clears', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                enableFilterHandlers,
                columnDefs: [{ field: 'country', filter: 'agSetColumnFilter', floatingFilter: true }],
                rowData: [
                    { country: 'Italy' },
                    { country: 'Australia' },
                    { country: 'France' },
                    { country: 'Australia' },
                ],
            });
            await asyncSetTimeout(0);

            // No model → the read-only input is empty.
            const input = floatingInput(api, 'country');
            expect(input.readOnly).toBe(true);
            expect(input.value).toBe('');

            // Single value selected via API → `(1) Australia`.
            await api.setColumnFilterModel('country', { filterType: 'set', values: ['Australia'] });
            await api.onFilterChanged();
            await asyncSetTimeout(0);
            expect(floatingInput(api, 'country').value).toBe('(1) Australia');
            expect(api.getDisplayedRowCount()).toBe(2);
            await new GridRows(api, `set one value ${enableFilterHandlers}`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Australia"
                └── LEAF id:3 country:"Australia"
            `);

            // Two values → `(2) Australia,France`.
            await api.setColumnFilterModel('country', { filterType: 'set', values: ['Australia', 'France'] });
            await api.onFilterChanged();
            await asyncSetTimeout(0);
            expect(floatingInput(api, 'country').value).toBe('(2) Australia,France');
            expect(api.getDisplayedRowCount()).toBe(3);
            await new GridRows(api, `set two values ${enableFilterHandlers}`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Australia"
                ├── LEAF id:2 country:"France"
                └── LEAF id:3 country:"Australia"
            `);
            await new FilterDom(api, `set floating summary ${enableFilterHandlers}`, {
                mode: 'floating-filter',
                colId: 'country',
            }).checkFilterDom(`
                FLOATING FILTER country
                input: "(2) Australia,France" [read-only]
                active: true
                model:
                  filterType: "set"
                  values:
                    - "Australia"
                    - "France"
            `);

            // Clearing the model empties the summary and restores all rows.
            await api.setColumnFilterModel('country', null);
            await api.onFilterChanged();
            await asyncSetTimeout(0);
            expect(floatingInput(api, 'country').value).toBe('');
            expect(api.getDisplayedRowCount()).toBe(4);
            await new GridRows(api, `set cleared ${enableFilterHandlers}`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 country:"Italy"
                ├── LEAF id:1 country:"Australia"
                ├── LEAF id:2 country:"France"
                └── LEAF id:3 country:"Australia"
            `);
        });

        test('selecting items in the popup writes the summary into the read-only floating filter', async () => {
            const api = await gridsManager.createGridAndWait('grid1', {
                enableFilterHandlers,
                // suppressFloatingFilterButton keeps the popup on the header button so the harness can open it,
                // while the floating filter row (and its read-only summary) still renders.
                columnDefs: [
                    {
                        field: 'country',
                        filter: 'agSetColumnFilter',
                        floatingFilter: true,
                        suppressFloatingFilterButton: true,
                    },
                ],
                rowData: [{ country: 'Italy' }, { country: 'Australia' }, { country: 'France' }, { country: 'Italy' }],
            });
            await asyncSetTimeout(0);

            // Deselect everything except Italy through the real popup (user "selecting").
            const filter = await ColumnFilterHarness.open(api, 'country');
            await filter.toggleSetItem('Australia');
            await filter.toggleSetItem('France');
            await asyncSetTimeout(0);

            expect(api.getColumnFilterModel('country')).toEqual({ filterType: 'set', values: ['Italy'] });
            expect(floatingInput(api, 'country').value).toBe('(1) Italy');
            expect(api.getDisplayedRowCount()).toBe(2);
            await new GridRows(api, `set popup select ${enableFilterHandlers}`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 country:"Italy"
                └── LEAF id:3 country:"Italy"
            `);
        });
    });
});

const readOnlyRowData = [
    { country: 'Italy', age: 25, date: '2024-04-01' },
    { country: 'France', age: 40, date: '2024-09-01' },
];

const setFilter: ColDef = { field: 'country', filter: 'agSetColumnFilter' };
const twoConditions: ColDef = { field: 'age', filter: 'agNumberColumnFilter' };
const textRange: ColDef = {
    field: 'country',
    filter: 'agTextColumnFilter',
    filterParams: { filterOptions: ['contains', 'notContains'], debounceMs: 0 },
};
const dateRange: ColDef = { field: 'date', filter: 'agDateColumnFilter' };
const readOnlyText: ColDef = { field: 'country', filter: 'agTextColumnFilter', filterParams: { readOnly: true } };

const READ_ONLY_CASES: [string, ColDef, object][] = [
    ['a set filter', setFilter, { filterType: 'set', values: ['Italy'] }],
    [
        'a number filter with two conditions',
        twoConditions,
        {
            filterType: 'number',
            operator: 'AND',
            conditions: [
                { filterType: 'number', type: 'greaterThan', filter: 20 },
                { filterType: 'number', type: 'lessThan', filter: 30 },
            ],
        },
    ],
    [
        'a text filter with two conditions',
        textRange,
        {
            filterType: 'text',
            operator: 'AND',
            conditions: [
                { filterType: 'text', type: 'contains', filter: 'ita' },
                { filterType: 'text', type: 'notContains', filter: 'z' },
            ],
        },
    ],
    ['a date range', dateRange, { filterType: 'date', type: 'inRange', dateFrom: '2024-03-15', dateTo: '2024-06-30' }],
];

describe.each([false, true])('Read-only floating filter inputs (enableFilterHandlers: %s)', (enableFilterHandlers) => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            TextFilterModule,
            NumberFilterModule,
            DateFilterModule,
            SetFilterModule,
            MultiFilterModule,
        ],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    let warnSpy: MockInstance | undefined;
    beforeEach(() => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
        warnSpy = enableFilterHandlers ? undefined : vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
        try {
            if (warnSpy) {
                expectWarned(warnSpy, 348, '`enableFilterHandlers: false` is deprecated');
            }
        } finally {
            warnSpy?.mockRestore();
            gridsManager.reset();
        }
    });

    const createWithModel = async (colDef: ColDef, model: object): Promise<GridApi> => {
        const api = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers,
            columnDefs: [{ ...colDef, floatingFilter: true }],
            rowData: readOnlyRowData,
        });
        await api.setColumnFilterModel(colDef.field!, model);
        api.onFilterChanged();
        await asyncSetTimeout(0);
        return api;
    };

    const filterButton = (floating: FloatingFilterHarness): HTMLElement =>
        floating.body.closest('.ag-floating-filter')!.querySelector<HTMLElement>('.ag-floating-filter-button-button')!;

    test.each(READ_ONLY_CASES)(
        '%s: the input is read-only, not disabled, and can be focused',
        async (_, colDef, model) => {
            const api = await createWithModel(colDef, model);
            const input = FloatingFilterHarness.get(api, colDef.field!).input();

            expect({ readOnly: input.readOnly, disabled: input.disabled }).toEqual({ readOnly: true, disabled: false });
            input.focus();
            expect(document.activeElement).toBe(input);
        }
    );

    test.each(READ_ONLY_CASES)('%s: the clear button removes the filter', async (_, colDef, model) => {
        const colId = colDef.field!;
        const api = await createWithModel(colDef, model);
        expect(api.getDisplayedRowCount()).toBe(1);
        const floating = FloatingFilterHarness.get(api, colId);

        floating.clearButton()!.click();

        await waitFor(() => expect(api.getColumnFilterModel(colId)).toBeNull());
        expect(api.getDisplayedRowCount()).toBe(2);
        expect(floating.input().value).toBe('');
        expect(floating.clearButton()).toBeNull();
    });

    test('a set filter input has no clear button when no filter is applied', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers,
            columnDefs: [{ ...setFilter, floatingFilter: true }],
            rowData: readOnlyRowData,
        });

        expect(FloatingFilterHarness.get(api, 'country').clearButton()).toBeNull();
    });

    test('after clearing two conditions, focus stays on the input, which can be typed into', async () => {
        const api = await createWithModel(twoConditions, READ_ONLY_CASES[1][2]);
        const floating = FloatingFilterHarness.get(api, 'age');

        await userEvent.setup().click(floating.clearButton()!);

        await waitFor(() => expect(floating.input().readOnly).toBe(false));
        expect(document.activeElement).toBe(floating.input());
    });

    test.each<[string, ColDef, object]>([
        ...READ_ONLY_CASES,
        ['a readOnly: true filter', readOnlyText, { filterType: 'text', type: 'contains', filter: 'ita' }],
    ])('%s: clicking the input opens the filter popup without focusing the input', async (_, colDef, model) => {
        const api = await createWithModel(colDef, model);
        const input = FloatingFilterHarness.get(api, colDef.field!).input();

        await userEvent.setup().click(input);

        await waitFor(() => expect(document.querySelector('.ag-filter-menu')).not.toBeNull());
        expect(document.activeElement).not.toBe(input);
    });

    test('clicking an editable input focuses it and does not open the filter popup', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers,
            columnDefs: [{ field: 'country', filter: 'agTextColumnFilter', floatingFilter: true }],
            rowData: readOnlyRowData,
        });
        const input = FloatingFilterHarness.get(api, 'country').input();

        await userEvent.setup().click(input);
        await asyncSetTimeout(0);

        expect(document.activeElement).toBe(input);
        expect(document.querySelector('.ag-filter-menu')).toBeNull();
    });

    test.each<[string, ColDef]>([
        ['text', readOnlyText],
        ['set', { ...setFilter, filterParams: { readOnly: true } }],
    ])('a readOnly: true %s filter shows no clear button', async (_, colDef) => {
        const model =
            colDef.filter === 'agSetColumnFilter'
                ? { filterType: 'set', values: ['Italy'] }
                : { filterType: 'text', type: 'contains', filter: 'ita' };
        const api = await createWithModel(colDef, model);

        expect(FloatingFilterHarness.get(api, 'country').clearButton()).toBeNull();
    });

    test('Tab moves from a read-only input to its clear button, then to the filter button', async () => {
        const api = await createWithModel(setFilter, READ_ONLY_CASES[0][2]);
        const floating = FloatingFilterHarness.get(api, 'country');
        const user = userEvent.setup();

        floating.input().focus();
        await user.tab();
        expect(document.activeElement).toBe(floating.clearButton());
        await user.tab();
        expect(document.activeElement).toBe(filterButton(floating));
    });

    test('Enter on the floating filter cell focuses the read-only input without opening the popup', async () => {
        const api = await createWithModel(setFilter, READ_ONLY_CASES[0][2]);
        const floating = FloatingFilterHarness.get(api, 'country');

        floating.body.closest<HTMLElement>('.ag-floating-filter')!.focus();
        await userEvent.setup().keyboard('{Enter}');

        expect(document.activeElement).toBe(floating.input());
        expect(document.querySelector('.ag-filter-menu')).toBeNull();
    });

    test.each<[string, ColDef, object]>([
        ...READ_ONLY_CASES,
        ['a readOnly: true filter', readOnlyText, { filterType: 'text', type: 'contains', filter: 'ita' }],
    ])('%s: focusing the input puts the caret at the start of the summary', async (_, colDef, model) => {
        const api = await createWithModel(colDef, model);
        const input = FloatingFilterHarness.get(api, colDef.field!).input();

        input.focus();

        expect(input.value).not.toBe('');
        expect([input.selectionStart, input.selectionEnd]).toEqual([0, 0]);
    });

    test('focusing an editable input keeps the caret at the end of its value', async () => {
        const api = await createWithModel(
            { field: 'country', filter: 'agTextColumnFilter' },
            { filterType: 'text', type: 'contains', filter: 'ita' }
        );
        const input = FloatingFilterHarness.get(api, 'country').input();

        input.focus();

        expect(input.readOnly).toBe(false);
        expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
    });

    test('keys pressed in a read-only text input leave the filter unchanged', async () => {
        const model = READ_ONLY_CASES[2][2];
        const api = await createWithModel(textRange, model);
        const input = FloatingFilterHarness.get(api, 'country').input();

        input.focus();
        await userEvent.setup().keyboard('{ArrowRight}{Enter}x');
        await asyncSetTimeout(0);

        expect(api.getColumnFilterModel('country')).toEqual(model);
    });

    test('inside a multi filter, clearing the shown child from the keyboard shows the other child, focused', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers,
            columnDefs: [
                {
                    field: 'country',
                    floatingFilter: true,
                    filter: 'agMultiColumnFilter',
                    filterParams: { filters: [{ filter: 'agTextColumnFilter' }, { filter: 'agSetColumnFilter' }] },
                },
            ],
            rowData: readOnlyRowData,
        });
        await api.setColumnFilterModel('country', {
            filterType: 'multi',
            filterModels: [
                { filterType: 'text', type: 'contains', filter: 'a' },
                { filterType: 'set', values: ['Italy'] },
            ],
        });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        const floating = FloatingFilterHarness.get(api, 'country');
        expect(floating.input().value).toBe('(1) Italy');
        const user = userEvent.setup();

        floating.input().focus();
        await user.tab();
        await user.keyboard('{Enter}');

        await waitFor(() =>
            expect(api.getColumnFilterModel('country')).toEqual({
                filterType: 'multi',
                filterModels: [{ filterType: 'text', type: 'contains', filter: 'a' }, null],
            })
        );
        await waitFor(() => expect(floating.inputs().map((input) => input.value)).toEqual(['a']));
        expect(api.getDisplayedRowCount()).toBe(2);
        expect(document.activeElement).toBe(floating.input());
    });

    test('inside a multi filter, a child emptied by typing stays shown while another child is active', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            enableFilterHandlers,
            columnDefs: [
                {
                    field: 'country',
                    floatingFilter: true,
                    filter: 'agMultiColumnFilter',
                    filterParams: {
                        filters: [
                            { filter: 'agSetColumnFilter' },
                            { filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                        ],
                    },
                },
            ],
            rowData: readOnlyRowData,
        });
        await api.setColumnFilterModel('country', {
            filterType: 'multi',
            filterModels: [
                { filterType: 'set', values: ['Italy'] },
                { filterType: 'text', type: 'contains', filter: 'a' },
            ],
        });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        const floating = FloatingFilterHarness.get(api, 'country');
        const input = floating.input();
        expect(input.value).toBe('a');
        input.focus();

        typeInto(input, '');

        await waitFor(() =>
            expect(api.getColumnFilterModel('country')).toEqual({
                filterType: 'multi',
                filterModels: [{ filterType: 'set', values: ['Italy'] }, null],
            })
        );
        expect(floating.inputs()).toEqual([input]);
        expect(document.activeElement).toBe(input);
    });
});

describe('Read-only floating filter of a legacy custom child in a multi filter', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CustomFilterModule, TextFilterModule, MultiFilterModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    beforeEach(() => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: LEGACY_FILTER_WARNING_IDS });
    });
    afterEach(() => gridsManager.reset());

    class CountryFilter implements IFilterComp {
        private model: string | null = null;
        public init(): void {}
        public getGui(): HTMLElement {
            return document.createElement('div');
        }
        public isFilterActive(): boolean {
            return this.model != null;
        }
        public doesFilterPass(params: IDoesFilterPassParams): boolean {
            return params.data.country === this.model;
        }
        public getModel(): string | null {
            return this.model;
        }
        public setModel(model: string | null): void {
            this.model = model;
        }
        public getModelAsString(model: string | null): string {
            return `is ${model}`;
        }
    }

    test('clearing the shown child shows the other child', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'country',
                    floatingFilter: true,
                    filter: 'agMultiColumnFilter',
                    filterParams: { filters: [{ filter: 'agTextColumnFilter' }, { filter: CountryFilter }] },
                },
            ],
            rowData: readOnlyRowData,
        });
        await api.setColumnFilterModel('country', {
            filterType: 'multi',
            filterModels: [{ filterType: 'text', type: 'contains', filter: 'a' }, 'Italy'],
        });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        const floating = FloatingFilterHarness.get(api, 'country');
        expect(floating.input().value).toBe('is Italy');

        floating.clearButton()!.click();

        await waitFor(() =>
            expect(api.getColumnFilterModel('country')).toEqual({
                filterType: 'multi',
                filterModels: [{ filterType: 'text', type: 'contains', filter: 'a' }, null],
            })
        );
        await waitFor(() => expect(floating.inputs().map((input) => input.value)).toEqual(['a']));
        expect(api.getDisplayedRowCount()).toBe(2);
        expectWarned(warnSpy, 343, 'A custom filter component is used without `enableFilterHandlers` set');
    });
});
