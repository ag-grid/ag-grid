import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import {
    AdvancedFilterBuilderHarness,
    TestGridsManager,
    asyncSetTimeout,
    getRichSelectRowLabels,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { AdvancedFilterModel, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, NumberFilterModule, TextFilterModule, setupAgTestIds } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

/** With `enablePillSearch`, typing in the builder's column and operator pickers filters the list on any part of the name. */
interface Row {
    athlete: string;
    age: number;
    country: string;
    sport: string;
}

const OPTS: GridOptions<Row> = {
    columnDefs: [
        { field: 'athlete', filter: true },
        { field: 'age', filter: true },
        { field: 'country', filter: true },
        { field: 'sport', filter: true },
    ],
    rowData: [{ athlete: 'Bolt', age: 25, country: 'Jamaica', sport: 'Sprint' }],
    enableAdvancedFilter: true,
    advancedFilterBuilderParams: { enablePillSearch: true },
};

const MODEL: AdvancedFilterModel = { filterType: 'text', colId: 'athlete', type: 'contains', filter: 'B' };

const COLUMN_PILL = '.ag-advanced-filter-builder-column-pill';

function searchInput(pill: HTMLElement): HTMLInputElement {
    const input = pill.querySelector<HTMLInputElement>('.ag-rich-select-field-input input');
    if (!input) {
        throw new Error('column pill has no search input');
    }
    return input;
}

/** Types as a user does: keys go to whatever has focus, which the open picker gives to its search input. */
async function typeKeys(text: string): Promise<void> {
    await userEvent.setup().keyboard(text);
}

function isShown(el: Element | null): boolean {
    return !!el && !el.closest('.ag-hidden');
}

describe('Advanced Filter Builder — column picker search', () => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, NumberFilterModule, AdvancedFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    async function openColumnPicker() {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        const closedPill = condition.querySelector<HTMLElement>(COLUMN_PILL)!;
        expect(isShown(closedPill.querySelector('.ag-advanced-filter-builder-pill-display'))).toBe(true);
        expect(isShown(closedPill.querySelector('.ag-rich-select-field-input'))).toBe(false);

        const pill = await builder.openColumnPicker(condition);
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Age', 'Athlete', 'Country', 'Sport']));
        await waitFor(() => expect(document.activeElement).toBe(searchInput(pill)));
        return { api, builder, condition, pill };
    }

    test('the open picker swaps the pill text for a focused, empty search input', async () => {
        const { pill } = await openColumnPicker();
        const input = searchInput(pill);

        await waitFor(() => expect(document.activeElement).toBe(input));
        expect(input.value).toBe('');
        expect(input.placeholder).toBe('Athlete');
        expect(isShown(pill.querySelector('.ag-advanced-filter-builder-pill-display'))).toBe(false);
    });

    test('typing keeps only columns containing the text anywhere, highlighting the match', async () => {
        await openColumnPicker();

        await typeKeys('t');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Athlete', 'Country', 'Sport']));

        await typeKeys('{Backspace}ort');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Sport']));
        const highlight = document.querySelector('.ag-rich-select-row .ag-rich-select-row-text-highlight');
        expect(highlight?.textContent).toBe('ort');
    });

    test('Enter selects the filtered column and restores the pill text', async () => {
        const { builder, condition } = await openColumnPicker();

        await typeKeys('count');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Country']));
        await typeKeys('{Enter}');

        await waitFor(() => expect(builder.columnPillText(condition)).toBe('Country'));
        // The picker closes a tick after the selection.
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        const livePill = document.querySelector<HTMLElement>(COLUMN_PILL)!;
        expect(isShown(livePill.querySelector('.ag-advanced-filter-builder-pill-display'))).toBe(true);
        expect(isShown(livePill.querySelector('.ag-rich-select-field-input'))).toBe(false);
    });

    test('text matching no column shows the No matches row', async () => {
        await openColumnPicker();

        await typeKeys('zz');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual([]));
        expect(document.querySelector('.ag-rich-select-list')?.textContent).toContain('No matches');
    });

    test('Escape keeps the column and reopening starts from the full list', async () => {
        const { api, builder, condition } = await openColumnPicker();

        await typeKeys('sp');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Sport']));
        await typeKeys('{Escape}');
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        expect(builder.columnPillText(condition)).toBe('Athlete');

        await builder.openColumnPicker(condition);
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Age', 'Athlete', 'Country', 'Sport']));
        expect(api.getAdvancedFilterModel()).toEqual(MODEL);
    });

    test('clicking into the search input keeps the picker open', async () => {
        const { pill } = await openColumnPicker();
        const input = searchInput(pill);
        await typeKeys('co');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Country']));

        await userEvent.setup().pointer({ keys: '[MouseLeft]', target: input, offset: 0 });
        await asyncSetTimeout(0);

        expect(document.querySelector('.ag-rich-select-list')).not.toBeNull();
        expect(document.activeElement).toBe(input);
        expect(input.value).toBe('co');
    });

    test('the search input is the combobox while searching, tracking the highlighted option', async () => {
        const { pill } = await openColumnPicker();
        const input = searchInput(pill);

        expect(input.getAttribute('role')).toBe('combobox');
        expect(input.getAttribute('aria-label')).toBeTruthy();
        expect(input.getAttribute('aria-expanded')).toBe('true');
        expect(pill.getAttribute('role')).toBeNull();
        expect(document.getElementById(input.getAttribute('aria-controls')!)).not.toBeNull();

        await typeKeys('{ArrowDown}');
        await waitFor(() => expect(input.getAttribute('aria-activedescendant')).toBeTruthy());
        expect(document.getElementById(input.getAttribute('aria-activedescendant')!)).not.toBeNull();

        await typeKeys('{Escape}');
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        expect(input.getAttribute('aria-activedescendant')).toBeNull();
        expect(document.querySelector(COLUMN_PILL)?.getAttribute('role')).toBe('combobox');
    });

    test('Shift+Tab from the search input leaves the column pill', async () => {
        const { pill } = await openColumnPicker();

        await typeKeys('{Shift>}{Tab}{/Shift}');
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        await asyncSetTimeout(0);

        const livePill = document.querySelector<HTMLElement>(COLUMN_PILL)!;
        expect(document.activeElement).not.toBe(livePill);
        expect(livePill.contains(document.activeElement)).toBe(false);
        expect(pill.getAttribute('tabindex')).not.toBe('-1');
    });

    test('typing in the operator picker filters its options too', async () => {
        const { builder, condition } = await openColumnPicker();
        await typeKeys('{Escape}');
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());

        const operatorPill = await builder.openOperatorPicker(condition);
        await waitFor(() => expect(document.activeElement).toBe(searchInput(operatorPill)));
        await typeKeys('with');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['begins with', 'ends with']));

        await typeKeys('{ArrowDown}{Enter}');
        await waitFor(() => expect(builder.operatorPillText(condition)).toBe('ends with'));
    });
    test('typing on a focused column pill opens it on the column it starts, and Enter selects it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        const pill = condition.querySelector<HTMLElement>(COLUMN_PILL)!;

        pill.focus();
        await typeKeys('ag');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Age']));
        // The typed letters went into the pill's search input, which the picker focused.
        const input = searchInput(pill);
        expect(input.value).toBe('ag');
        expect(document.activeElement).toBe(input);

        await typeKeys('{Enter}');
        await waitFor(() => expect(builder.columnPillText(condition)).toBe('Age'));
        await waitFor(() => expect(document.activeElement?.matches(COLUMN_PILL)).toBe(true));
    });

    test('Tab from the search input commits the column and moves to the operator pill', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        condition.querySelector<HTMLElement>(COLUMN_PILL)!.focus();
        await typeKeys('ag');
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Age']));
        await typeKeys('{Tab}');

        await waitFor(() => expect(builder.operatorPillText(condition)).toBe('Select an option'));
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        expect(builder.columnPillText(condition)).toBe('Age');
        await waitFor(() =>
            expect(document.activeElement?.classList.contains('ag-advanced-filter-builder-option-pill')).toBe(true)
        );
    });
});

describe('Advanced Filter Builder — pill search off by default', () => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, NumberFilterModule, AdvancedFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('without enablePillSearch the open column picker has no search input and lists every column', async () => {
        const { advancedFilterBuilderParams: _, ...opts } = OPTS;
        const api = await gridsManager.createGridAndWait('grid1', opts);
        api.setAdvancedFilterModel(MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        const pill = await builder.openColumnPicker(condition);
        await waitFor(() => expect(getRichSelectRowLabels()).toEqual(['Age', 'Athlete', 'Country', 'Sport']));

        expect(isShown(pill.querySelector('.ag-rich-select-field-input'))).toBe(false);
        expect(isShown(pill.querySelector('.ag-advanced-filter-builder-pill-display'))).toBe(true);
        expect(pill.getAttribute('role')).toBe('combobox');

        await typeKeys('sp');
        await asyncSetTimeout(0);
        expect(getRichSelectRowLabels()).toEqual(['Age', 'Athlete', 'Country', 'Sport']);
    });
});
