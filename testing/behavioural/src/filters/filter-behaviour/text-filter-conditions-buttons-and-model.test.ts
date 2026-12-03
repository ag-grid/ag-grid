import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    ColumnFilterHarness,
    FilterDom,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    firePointerLikeClick,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    TextFilterModule,
    agTestIdFor,
    enableDevValidations,
    setupAgTestIds,
} from 'ag-grid-community';

/** Silences `console.warn` for the running test, restored after it; reads each warning printed, as one line. */
function captureWarnings(): () => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return () => warnSpy.mock.calls.map((args) => args.join(' '));
}

/** Deprecation #348: legacy filter mode, chosen with `enableFilterHandlers: false`. */
const LEGACY_FILTER_MODE_DEPRECATED = expect.stringMatching(/warning #348 `enableFilterHandlers: false` is deprecated/);

/** Clicks an apply-panel button by label (harness only exposes Apply/Clear; Reset needs this). */
async function clickPanelButton(label: string): Promise<void> {
    const button = Array.from(document.querySelectorAll<HTMLButtonElement>('.ag-filter-apply-panel button')).find(
        (b) => b.textContent?.trim() === label
    );
    if (!button) {
        throw new Error(`Apply-panel button "${label}" not found`);
    }
    await firePointerLikeClick(button);
    await asyncSetTimeout(0);
}

/**
 * Black-box coverage for agTextColumnFilter model lifecycle: apply/clear/reset buttons defer and reset
 * the model, and setColumnFilterModel / getColumnFilterModel round-trip drives the panel and filters rows.
 */
describe('Text Filter — buttons & model round-trip', () => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('buttons defer the model until Apply; Clear wipes the form but keeps the active filter, Reset removes it', async () => {
        // No debounceMs: it is ignored (and warns) when an apply button is present.
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'name',
                    filter: 'agTextColumnFilter',
                    filterParams: { maxNumConditions: 1, buttons: ['apply', 'clear', 'reset'] },
                },
            ],
            rowData: [{ name: 'Apple' }, { name: 'Banana' }, { name: 'Cherry' }],
        });

        const filter = await ColumnFilterHarness.open(api, 'name');
        await filter.selectOperator('Contains');
        await filter.setText('an');
        await asyncSetTimeout(0);

        // Typed but not applied: model stays null and rows are unfiltered.
        expect(filter.getModel()).toBeNull();
        await new FilterDom(api, 'buttons before apply', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER
            operator: "Contains"
            input: "an"
            buttons: Apply | Clear | Reset
            model: null
        `);
        await new GridRows(api, 'buttons before apply rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 name:"Apple"
            ├── LEAF id:1 name:"Banana"
            └── LEAF id:2 name:"Cherry"
        `);

        await filter.apply();
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'text', type: 'contains', filter: 'an' });
        await new GridRows(api, 'buttons after apply rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 name:"Banana"
        `);

        // Clear wipes the form UI only — the active filter (and filtered rows) remain.
        await filter.clear();
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'text', type: 'contains', filter: 'an' });
        await new FilterDom(api, 'buttons after clear', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER
            operator: "Contains"
            input: "" ⟨Filter...⟩
            buttons: Apply | Clear | Reset
            model:
              filterType: "text"
              type: "contains"
              filter: "an"
        `);
        await new GridRows(api, 'buttons after clear rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 name:"Banana"
        `);

        // Re-apply, then Reset — Reset clears both the form and the active filter.
        await filter.setText('an');
        await asyncSetTimeout(0);
        await filter.apply();
        await asyncSetTimeout(0);
        expect(filter.getModel()).toEqual({ filterType: 'text', type: 'contains', filter: 'an' });

        await clickPanelButton('Reset');
        expect(filter.getModel()).toBeNull();
        await new FilterDom(api, 'buttons after reset', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER
            operator: "Contains"
            input: "" ⟨Filter...⟩
            buttons: Apply | Clear | Reset
            model: null
        `);
        await new GridRows(api, 'buttons after reset rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 name:"Apple"
            ├── LEAF id:1 name:"Banana"
            └── LEAF id:2 name:"Cherry"
        `);
    });

    test('model round-trip: setColumnFilterModel drives the panel and filters rows', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0, maxNumConditions: 1 } },
            ],
            rowData: [{ name: 'Apple' }, { name: 'Banana' }, { name: 'Cherry' }, { name: 'apple pie' }],
        });

        await api.setColumnFilterModel('name', { filterType: 'text', type: 'startsWith', filter: 'app' });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        expect(api.getColumnFilterModel('name')).toEqual({ filterType: 'text', type: 'startsWith', filter: 'app' });

        const filter = await ColumnFilterHarness.open(api, 'name');
        expect(filter.getModel()).toEqual({ filterType: 'text', type: 'startsWith', filter: 'app' });
        await new FilterDom(api, 'roundtrip panel', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER
            operator: "Begins with"
            input: "app"
            model:
              filterType: "text"
              type: "startsWith"
              filter: "app"
        `);
        await new GridRows(api, 'roundtrip rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 name:"Apple"
            └── LEAF id:3 name:"apple pie"
        `);
    });

    test('model round-trip: combined AND model drives a two-condition panel', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
            rowData: [{ name: 'Alice' }, { name: 'Albert' }, { name: 'Charlie' }, { name: 'Bob' }],
        });

        await api.setColumnFilterModel('name', {
            filterType: 'text',
            operator: 'AND',
            conditions: [
                { filterType: 'text', type: 'contains', filter: 'a' },
                { filterType: 'text', type: 'endsWith', filter: 'e' },
            ],
        });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        const filter = await ColumnFilterHarness.open(api, 'name');
        expect(filter.getModel()).toEqual({
            filterType: 'text',
            operator: 'AND',
            conditions: [
                { filterType: 'text', type: 'contains', filter: 'a' },
                { filterType: 'text', type: 'endsWith', filter: 'e' },
            ],
        });
        await new FilterDom(api, 'combined roundtrip panel', { colId: 'name' }).checkFilterDom(`
            COLUMN FILTER
            operator: "Contains"
            input: "a"
            AND
            operator: "Ends with"
            input: "e"
            model:
              filterType: "text"
              operator: "AND"
              conditions:
                - filterType: "text"
                  type: "contains"
                  filter: "a"
                - filterType: "text"
                  type: "endsWith"
                  filter: "e"
        `);
        await new GridRows(api, 'combined roundtrip rows').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 name:"Alice"
            └── LEAF id:2 name:"Charlie"
        `);
    });

    test.each([false, true])(
        'the join radio revealed by typing can be found by its test ID (enableFilterHandlers: %s)',
        async (enableFilterHandlers) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [348] });
            const warnings = captureWarnings();
            const api: GridApi = await gridsManager.createGridAndWait('grid1', {
                enableFilterHandlers,
                columnDefs: [{ field: 'name', filter: 'agTextColumnFilter', filterParams: { buttons: ['apply'] } }],
                rowData: [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Eve' }],
            });

            const filter = await ColumnFilterHarness.open(api, 'name');
            await filter.setText('li');

            const orTestId = agTestIdFor.filterConditionRadioButton({ source: 'column-filter' }, 'OR');
            // Bounded below TestIdService's 500ms delayed pass scheduled by opening, so only typing can stamp
            // the radios it reveals.
            const orRadio = await waitFor(
                () => {
                    const radio = document.querySelector<HTMLInputElement>(`[data-testid="${orTestId}"]`);
                    expect(radio).not.toBeNull();
                    return radio!;
                },
                { timeout: 250 }
            );
            await firePointerLikeClick(orRadio);
            await filter.setText('bo', 1);
            await filter.apply();

            expect(api.getColumnFilterModel('name')).toEqual({
                filterType: 'text',
                operator: 'OR',
                conditions: [
                    { filterType: 'text', type: 'contains', filter: 'li' },
                    { filterType: 'text', type: 'contains', filter: 'bo' },
                ],
            });
            await new GridRows(api, 'joined with OR').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 name:"Alice"
                └── LEAF id:1 name:"Bob"
            `);
            expect(warnings()).toEqual(enableFilterHandlers ? [] : [LEGACY_FILTER_MODE_DEPRECATED]);
        }
    );

    // `OR` is the case that separates a model joining nothing from one matching nothing: `[].some()` is false.
    test.each([
        ['missing', 'AND', undefined],
        ['empty', 'AND', []],
        ['missing', 'OR', undefined],
        ['empty', 'OR', []],
    ] as const)(
        'a combined %s-conditions %s model with a wrong filterType leaves every row through',
        async (_name, operator, conditions) => {
            const api: GridApi = await gridsManager.createGridAndWait('grid1', {
                columnDefs: [{ field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
                rowData: [{ name: 'Alice' }, { name: 'Bob' }],
            });

            // Filtered first, so leaving every row through has to be this model's doing rather than the start state.
            await api.setColumnFilterModel('name', { filterType: 'text', type: 'equals', filter: 'Alice' });
            api.onFilterChanged();
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));

            // Spread, so the missing case omits the key outright rather than setting it to `undefined`.
            const combined = { filterType: 'number', operator, ...(conditions ? { conditions } : {}) };
            // A wrong `filterType` is what makes the grid re-stamp the conditions.
            await api.setColumnFilterModel('name', combined);
            api.onFilterChanged();
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));

            // Strict: a key the caller never supplied must not come back as `undefined`.
            expect(api.getColumnFilterModel('name')).toStrictEqual({ ...combined, filterType: 'text' });
            // A model that constrains nothing is still a model, so the column keeps advertising a filter.
            expect(api.isColumnFilterPresent()).toBe(true);
            await new GridRows(api, 'unfiltered').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 name:"Alice"
                └── LEAF id:1 name:"Bob"
            `);
        }
    );
});
