import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import {
    AdvancedFilterBuilderHarness,
    FilterDom,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { AdvancedFilterModel, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, NumberFilterModule, TextFilterModule, setupAgTestIds } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

/** Regression baseline for the Builder keyboard surface: item navigation and Move Up/Down reorder. */
interface Row {
    athlete: string;
    age: number;
}

const ROW_DATA: Row[] = [
    { athlete: 'Bolt', age: 25 },
    { athlete: 'Bond', age: 40 },
    { athlete: 'Ng', age: 28 },
];

const OPTS: GridOptions<Row> = {
    columnDefs: [
        { field: 'athlete', filter: true },
        { field: 'age', filter: true },
    ],
    rowData: ROW_DATA,
    enableAdvancedFilter: true,
    advancedFilterBuilderParams: { showMoveButtons: true },
};

const AND_MODEL: AdvancedFilterModel = {
    filterType: 'join',
    type: 'AND',
    conditions: [
        { filterType: 'text', colId: 'athlete', type: 'contains', filter: 'B' },
        { filterType: 'number', colId: 'age', type: 'greaterThan', filter: 26 },
    ],
};

/** The focus wrapper of a builder condition row (the virtual-list item that the nav feature highlights). */
function focusWrapper(item: HTMLElement): HTMLElement {
    const wrapper = item.closest<HTMLElement>('.ag-advanced-filter-builder-virtual-list-item');
    if (!wrapper) {
        throw new Error('builder item has no virtual-list focus wrapper');
    }
    return wrapper;
}

const HIGHLIGHT = 'ag-advanced-filter-builder-virtual-list-item-highlight';

describe('Advanced Filter — builder keyboard navigation & reorder', () => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, NumberFilterModule, AdvancedFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('Enter focuses into a row and Escape returns focus to the row, toggling the highlight', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(AND_MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        const wrapper = focusWrapper(condition);

        // Focusing the row highlights it.
        wrapper.focus();
        await waitFor(() => expect(wrapper.classList.contains(HIGHLIGHT)).toBe(true));

        // Enter moves focus into the row's editable pills.
        wrapper.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await waitFor(() => {
            expect(document.activeElement).not.toBe(wrapper);
            expect(condition.contains(document.activeElement)).toBe(true);
        });

        // Escape returns focus to the row wrapper.
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await waitFor(() => expect(document.activeElement).toBe(wrapper));

        // Moving focus away removes the highlight.
        wrapper.blur();
        wrapper.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        await waitFor(() => expect(wrapper.classList.contains(HIGHLIGHT)).toBe(false));
    });

    test('typing on a focused column pill opens it on the column it starts, and Enter selects it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(AND_MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        const pill = condition.querySelector<HTMLElement>('.ag-advanced-filter-builder-column-pill')!;
        const highlighted = () =>
            document.querySelector('.ag-rich-select-row-highlighted')?.textContent?.trim() ?? null;
        const user = userEvent.setup();

        pill.focus();
        await user.keyboard('ag');
        await waitFor(() => expect(highlighted()).toBe('Age'));
        // The typed letters went into the pill's search input, which the picker focused.
        const input = pill.querySelector<HTMLInputElement>('.ag-rich-select-field-input input')!;
        expect(input.value).toBe('ag');
        expect(document.activeElement).toBe(input);

        await user.keyboard('{Enter}');
        await waitFor(() => expect(builder.columnPillText(condition)).toBe('Age'));
        await waitFor(() =>
            expect(document.activeElement?.classList.contains('ag-advanced-filter-builder-column-pill')).toBe(true)
        );
    });

    test.each(['Tab', 'Enter'])('%s commits the first operator and its operand to the filter model', async (key) => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        const builder = await AdvancedFilterBuilderHarness.open(api);
        await builder.addCondition();
        const [condition] = await builder.conditionItems();
        await builder.selectColumn(condition, 'Age');

        const pill = await builder.openOperatorPicker(condition);
        pill.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

        await waitFor(() => expect(builder.valuePills(condition)).toHaveLength(1));
        expect(builder.operatorPillText(condition)).toBe('=');
        await builder.setValue(condition, '25');
        await builder.apply();
        expect(api.getAdvancedFilterModel()).toEqual({
            filterType: 'number',
            colId: 'age',
            type: 'equals',
            filter: 25,
        });
    });

    test('Tab commits a column change and rebuilds its operator and operand controls', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel({ filterType: 'text', colId: 'athlete', type: 'contains', filter: 'B' });
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [condition] = await builder.conditionItems();
        const pill = condition.querySelector<HTMLElement>('.ag-advanced-filter-builder-column-pill')!;
        const user = userEvent.setup();
        pill.focus();
        await user.keyboard('ag');
        await waitFor(() => expect(document.querySelector('.ag-rich-select-row-highlighted')?.textContent).toBe('Age'));
        await user.keyboard('{Tab}');

        await waitFor(() => expect(builder.operatorPillText(condition)).toBe('Select an option'));
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        expect(builder.columnPillText(condition)).toBe('Age');
        await waitFor(() =>
            expect(document.activeElement?.classList.contains('ag-advanced-filter-builder-option-pill')).toBe(true)
        );
        await builder.selectOperator(condition, '=');
        await builder.setValue(condition, '25');
        await builder.apply();
        expect(api.getAdvancedFilterModel()).toEqual({
            filterType: 'number',
            colId: 'age',
            type: 'equals',
            filter: 25,
        });
    });

    test.each(['Tab', 'Escape'])('%s commits or cancels a highlighted join operator', async (key) => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(AND_MODEL);
        const builder = await AdvancedFilterBuilderHarness.open(api);
        const [join] = await builder.joinItems();
        const pill = await builder.openJoinPicker(join);
        pill.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await waitFor(() =>
            expect(document.querySelector('.ag-rich-select-row-highlighted')?.textContent?.trim()).toBe('OR')
        );
        pill.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await waitFor(() => expect(document.querySelector('.ag-rich-select-list')).toBeNull());
        await builder.apply();

        expect(api.getAdvancedFilterModel()).toEqual({ ...AND_MODEL, type: key === 'Tab' ? 'OR' : 'AND' });
    });

    test('the Move Down button reorders sibling conditions (keyboard Enter)', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(AND_MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const conditions = await builder.conditionItems();
        await new FilterDom(api, 'builder before keyboard move down', { mode: 'builder' }).checkFilterDom(`
            BUILDER
            AND
              Athlete contains "B"
              Age > 26
              + add
            buttons: Apply | Cancel
            model:
              filterType: "join"
              type: "AND"
              conditions:
                - filterType: "text"
                  colId: "athlete"
                  type: "contains"
                  filter: "B"
                - filterType: "number"
                  colId: "age"
                  type: "greaterThan"
                  filter: 26
        `);

        // Move the first (Athlete) condition down via the keyboard, then commit.
        await builder.moveWithKeyboard(conditions[0], 'down');
        await new FilterDom(api, 'builder after keyboard move down, before apply', { mode: 'builder' }).checkFilterDom(`
            BUILDER
            AND
              Age > 26
              Athlete contains "B"
              + add
            buttons: Apply | Cancel
            model:
              filterType: "join"
              type: "AND"
              conditions:
                - filterType: "text"
                  colId: "athlete"
                  type: "contains"
                  filter: "B"
                - filterType: "number"
                  colId: "age"
                  type: "greaterThan"
                  filter: 26
        `);

        await builder.apply();

        // Order flips in the persisted model; AND is commutative so the rows are unchanged.
        await waitFor(() =>
            expect(api.getAdvancedFilterModel()).toEqual({
                filterType: 'join',
                type: 'AND',
                conditions: [
                    { filterType: 'number', colId: 'age', type: 'greaterThan', filter: 26 },
                    { filterType: 'text', colId: 'athlete', type: 'contains', filter: 'B' },
                ],
            })
        );
        // contains 'B' AND age>26 ⇒ Bond only.
        await new GridRows(api, 'after keyboard move down').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 athlete:"Bond" age:40
        `);
    });

    test('the Move Up button reorders sibling conditions (click)', async () => {
        const api = await gridsManager.createGridAndWait('grid1', OPTS);
        api.setAdvancedFilterModel(AND_MODEL);
        await asyncSetTimeout(0);

        const builder = await AdvancedFilterBuilderHarness.open(api);
        const conditions = await builder.conditionItems();
        await new FilterDom(api, 'builder before click move up', { mode: 'builder' }).checkFilterDom(`
            BUILDER
            AND
              Athlete contains "B"
              Age > 26
              + add
            buttons: Apply | Cancel
            model:
              filterType: "join"
              type: "AND"
              conditions:
                - filterType: "text"
                  colId: "athlete"
                  type: "contains"
                  filter: "B"
                - filterType: "number"
                  colId: "age"
                  type: "greaterThan"
                  filter: 26
        `);

        // Move the second (Age) condition up above the first.
        await builder.move(conditions[1], 'up');
        await new FilterDom(api, 'builder after click move up, before apply', { mode: 'builder' }).checkFilterDom(`
            BUILDER
            AND
              Age > 26
              Athlete contains "B"
              + add
            buttons: Apply | Cancel
            model:
              filterType: "join"
              type: "AND"
              conditions:
                - filterType: "text"
                  colId: "athlete"
                  type: "contains"
                  filter: "B"
                - filterType: "number"
                  colId: "age"
                  type: "greaterThan"
                  filter: 26
        `);

        await builder.apply();

        await waitFor(() =>
            expect(api.getAdvancedFilterModel()).toEqual({
                filterType: 'join',
                type: 'AND',
                conditions: [
                    { filterType: 'number', colId: 'age', type: 'greaterThan', filter: 26 },
                    { filterType: 'text', colId: 'athlete', type: 'contains', filter: 'B' },
                ],
            })
        );
        await new GridRows(api, 'after click move up').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 athlete:"Bond" age:40
        `);
    });
});
