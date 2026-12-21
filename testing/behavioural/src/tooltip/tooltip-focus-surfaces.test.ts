import { getByRole, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    AdvancedFilterHarness,
    ColumnFilterHarness,
    TestGridsManager,
    fakeElementAttribute,
    getGridHTMLElement,
    getRegisteredTooltipSources,
    getVisibleTooltips,
    nudgeVirtualList,
} from 'ag-test-utils';

import { getGridElement, setupAgTestIds } from 'ag-grid-community';
import type { GridOptions } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('Tooltip focus surfaces', () => {
    const grids = new TestGridsManager({ modules: [AllEnterpriseModule] });

    beforeAll(() => setupAgTestIds());

    beforeEach(() => {
        fakeElementAttribute('offsetHeight', 300, '.ag-virtual-list-viewport');
    });

    afterEach(() => {
        grids.reset();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const visibleText = () => getVisibleTooltips().map((tooltip) => tooltip.textContent);
    const enter = (element: HTMLElement, clientX: number) =>
        element.dispatchEvent(new MouseEvent('mouseenter', { clientX, clientY: 10 }));
    const leave = (element: HTMLElement) => element.dispatchEvent(new MouseEvent('mouseleave'));
    const press = (element: HTMLElement, key: string) =>
        element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    async function createCells(options: GridOptions = {}) {
        const api = await grids.createGridAndWait('focus-handover', {
            columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }],
            rowData: [{ value: 'First' }, { value: 'Second' }, { value: 'Third' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            ...options,
        });
        const cells = Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell'));
        vi.useFakeTimers();
        return cells;
    }

    /** Emulates the browser heuristic: keyboard focus is visible, a mouse click makes it not. */
    function mockFocusVisible() {
        const state = { visible: true };
        const matches = HTMLElement.prototype.matches;
        vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector) {
            return selector === ':focus-visible'
                ? state.visible && document.activeElement === this
                : matches.call(this, selector);
        });
        return state;
    }

    class Panel {
        private readonly gui = document.createElement('div');
        public getGui(): HTMLElement {
            return this.gui;
        }
    }

    async function createSideBarTab() {
        const api = await grids.createGridAndWait('focus-control', {
            enableControlTooltips: true,
            columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            sideBar: {
                toolPanels: [
                    {
                        id: 'panel',
                        labelDefault: 'Panel',
                        labelKey: 'panelLabel',
                        iconKey: 'columns',
                        toolPanel: Panel,
                        tooltipKey: 'panelHint',
                        tooltipDefault: 'Panel hint',
                    },
                ],
            },
        });
        const tab = getByRole(getGridHTMLElement(api)!, 'tab', { name: 'Panel' });
        vi.useFakeTimers();
        return tab;
    }

    test('a hovered source is described by its tooltip again once it loses focus', async () => {
        const [first] = await createCells();
        enter(first, 10);
        await vi.advanceTimersByTimeAsync(0);
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(first).toHaveAccessibleDescription('Tip First');
        first.blur();
        await vi.advanceTimersByTimeAsync(200);
        const tooltips = getVisibleTooltips();
        expect(visibleText()).toEqual(['Tip First']);
        expect(first).toHaveAttribute('aria-describedby', tooltips[0].id);
    });

    test('blurring a source whose tooltip a hover replaced leaves the hovered tooltip and its description', async () => {
        const [first, second] = await createCells();
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Tip First']);
        enter(second, 50);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Tip Second']);
        first.blur();
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['Tip Second']);
        expect(second).toHaveAccessibleDescription('Tip Second');
        expect(first).not.toHaveAttribute('aria-describedby');
    });

    test('destroying the grid removes the hidden description of its focused cell', async () => {
        const api = await grids.createGridAndWait('focused-destroy', {
            columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'focus',
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        cell.focus();
        const description = document.getElementById(cell.getAttribute('aria-describedby') ?? '');
        expect(description).toHaveTextContent('Tip First');
        api.destroy();
        expect(description!.isConnected).toBe(false);
    });

    test('clicking a keyboard-focused control drops its focus description', async () => {
        const focusVisible = mockFocusVisible();
        const tab = await createSideBarTab();
        tab.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(tab).toHaveAccessibleDescription('Panel hint');
        focusVisible.visible = false;
        tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
        expect(tab).not.toHaveAttribute('aria-describedby');
    });

    test('a clicked control stays dismissed while the pointer moves over it during another focus tooltip', async () => {
        mockFocusVisible();
        const tab = await createSideBarTab();
        const cell = document.querySelector<HTMLElement>('.ag-cell')!;
        enter(tab, 10);
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Panel hint']);
        tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual([]);
        cell.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Tip First']);
        tab.dispatchEvent(new MouseEvent('mousemove', { clientX: 30, clientY: 10, bubbles: true }));
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['Tip First']);
    });

    test('a clicked control stays dismissed after another control is clicked', async () => {
        mockFocusVisible();
        const api = await grids.createGridAndWait('focus-two-controls', {
            enableControlTooltips: true,
            columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            sideBar: {
                toolPanels: ['one', 'two'].map((id) => ({
                    id,
                    labelDefault: id,
                    labelKey: id,
                    iconKey: 'columns',
                    toolPanel: Panel,
                    tooltipKey: `${id}Hint`,
                    tooltipDefault: `Hint ${id}`,
                })),
            },
        });
        const grid = getGridHTMLElement(api)!;
        const one = getByRole(grid, 'tab', { name: 'one' });
        const two = getByRole(grid, 'tab', { name: 'two' });
        const cell = grid.querySelector<HTMLElement>('.ag-cell')!;
        vi.useFakeTimers();
        enter(one, 10);
        await vi.advanceTimersByTimeAsync(0);
        const hovered = visibleText();
        one.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        two.focus();
        await vi.advanceTimersByTimeAsync(0);
        const focused = visibleText();
        two.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        cell.focus();
        await vi.advanceTimersByTimeAsync(0);
        one.dispatchEvent(new MouseEvent('mousemove', { clientX: 30, clientY: 10, bubbles: true }));
        await vi.advanceTimersByTimeAsync(200);
        expect({ hovered, focused, after: visibleText() }).toEqual({
            hovered: ['Hint one'],
            focused: ['Hint two'],
            after: ['Tip First'],
        });
    });

    test('a clicked control shows its tooltip again once the pointer comes back or keyboard focus arrives', async () => {
        mockFocusVisible();
        const tab = await createSideBarTab();
        const click = () => tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        enter(tab, 10);
        await vi.advanceTimersByTimeAsync(0);
        click();
        await vi.advanceTimersByTimeAsync(0);
        const dismissed = visibleText();
        leave(tab);
        await vi.advanceTimersByTimeAsync(200);
        enter(tab, 10);
        await vi.advanceTimersByTimeAsync(0);
        const reentered = visibleText();
        click();
        await vi.advanceTimersByTimeAsync(0);
        tab.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect({ dismissed, reentered, focused: visibleText() }).toEqual({
            dismissed: [],
            reentered: ['Panel hint'],
            focused: ['Panel hint'],
        });
    });

    test('a tooltip dismissed with Escape after focus took over a crossed source stays hidden', async () => {
        const [first, second] = await createCells();
        enter(first, 10);
        await vi.advanceTimersByTimeAsync(0);
        leave(first);
        enter(second, 50);
        second.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Tip Second']);
        press(second, 'Escape');
        await vi.advanceTimersByTimeAsync(500);
        expect(visibleText()).toEqual([]);
    });

    test.each(['Escape', 'a column move'])(
        'dismissing with %s while the pointer crosses to another source shows nothing until the pointer enters again',
        async (dismissal) => {
            const api = await grids.createGridAndWait('grace-dismissal', {
                columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }, { field: 'other' }],
                rowData: [{ value: 'First' }, { value: 'Second' }],
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const [first, second] = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell[col-id="value"]');
            vi.useFakeTimers();
            enter(first, 10);
            await vi.advanceTimersByTimeAsync(0);
            leave(first);
            enter(second, 50);
            if (dismissal === 'Escape') {
                press(second, 'Escape');
            } else {
                api.moveColumns(['other'], 0);
            }
            await vi.advanceTimersByTimeAsync(500);
            const dismissed = visibleText();
            leave(second);
            enter(second, 60);
            await vi.advanceTimersByTimeAsync(0);
            expect({ dismissed, reentered: visibleText() }).toEqual({ dismissed: [], reentered: ['Tip Second'] });
        }
    );

    test.each([0, 1])(
        'focus arriving while a left tooltip waits out its leave delay lets the next hovered source show at once (focused cell %s)',
        async (focusedIndex) => {
            const cells = await createCells();
            enter(cells[0], 10);
            await vi.advanceTimersByTimeAsync(0);
            leave(cells[0]);
            cells[focusedIndex].focus();
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual([`Tip ${['First', 'Second'][focusedIndex]}`]);
            enter(cells[2], 90);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleText()).toEqual(['Tip Third']);
        }
    );

    test('a tooltip waits the leave delay from the later of losing the pointer and losing focus', async () => {
        const [first] = await createCells();
        enter(first, 10);
        first.focus();
        await vi.advanceTimersByTimeAsync(0);
        leave(first);
        await vi.advanceTimersByTimeAsync(50);
        first.blur();
        await vi.advanceTimersByTimeAsync(60);
        expect(visibleText()).toEqual(['Tip First']);
        await vi.advanceTimersByTimeAsync(40);
        expect(visibleText()).toEqual([]);
    });

    test('a focus tooltip that replaced one the pointer left across its gap hides on blur', async () => {
        const api = await grids.createGridAndWait('gap-then-focus', {
            enableControlTooltips: true,
            columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }],
            rowData: [{ value: 'First' }],
            rowSelection: { mode: 'multiRow' },
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const grid = getGridHTMLElement(api)!;
        const selectAll = grid.querySelector<HTMLElement>('.ag-header-select-all')!;
        const cell = grid.querySelector<HTMLElement>('.ag-cell[col-id="value"]')!;
        vi.useFakeTimers();
        vi.spyOn(selectAll, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 20, 20));
        enter(selectAll, 110);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(140, 100, 100, 30));
        selectAll.dispatchEvent(new MouseEvent('mouseleave', { clientX: 125, clientY: 110 }));
        await vi.advanceTimersByTimeAsync(200);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
        cell.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(visibleText()).toEqual(['Tip First']);
        cell.blur();
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual([]);
    });

    test('typing in another focused cell keeps the tooltip of a source crossed on the way', async () => {
        const [first, second, third] = await createCells({ tooltipTrigger: 'hover' });
        third.focus();
        enter(first, 10);
        await vi.advanceTimersByTimeAsync(0);
        leave(first);
        enter(second, 50);
        press(third, 'a');
        await vi.advanceTimersByTimeAsync(200);
        expect(visibleText()).toEqual(['Tip Second']);
    });

    test.each(['focus', 'hoverOrFocus'] as const)(
        'preserves the Advanced Filter show-delay override in %s mode',
        async (tooltipTrigger) => {
            const api = await grids.createGridAndWait('advanced-filter-tooltip-delay', {
                columnDefs: [{ field: 'value', filter: true }],
                rowData: [{ value: 7 }],
                enableAdvancedFilter: true,
                tooltipTrigger,
                tooltipShowDelay: 0,
            });
            const filter = AdvancedFilterHarness.get(api);
            await filter.type('[Missing] equals "value"');

            vi.useFakeTimers();
            filter.input.focus();
            expect(filter.input).toHaveFocus();
            expect(getGridElement(api)!.querySelector('.ag-advanced-filter')).toHaveAccessibleDescription(
                /Column not found/
            );
            await vi.advanceTimersByTimeAsync(999);
            expect(getVisibleTooltips()).toHaveLength(0);
            await vi.advanceTimersByTimeAsync(1);
            expect(getVisibleTooltips()).toHaveLength(1);
            expect(getVisibleTooltips()[0]).toHaveTextContent('Column not found');
        }
    );

    test('headers and Columns Tool Panel items expose their descriptions before the visual delay', async () => {
        const api = await grids.createGridAndWait('focus-surfaces', {
            columnDefs: [
                {
                    headerName: 'Group',
                    headerTooltip: 'Group description',
                    children: [{ field: 'value', headerTooltip: 'Column description' }],
                },
            ],
            rowData: [{ value: 'First' }],
            sideBar: 'columns',
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 200,
        });
        const grid = getGridElement(api)!;
        await waitFor(() => expect(grid.querySelectorAll('.ag-column-select-column')).toHaveLength(1));
        vi.useFakeTimers();
        const sources: [HTMLElement, string][] = [
            [grid.querySelector<HTMLElement>('.ag-header-group-cell')!, 'Group description'],
            [grid.querySelector<HTMLElement>('.ag-header-cell')!, 'Column description'],
            [
                grid.querySelector('.ag-column-select-column-group')!.closest<HTMLElement>('[role="treeitem"]')!,
                'Group description',
            ],
            [
                grid.querySelector('.ag-column-select-column')!.closest<HTMLElement>('[role="treeitem"]')!,
                'Column description',
            ],
        ];
        for (const [source, description] of sources) {
            source.focus();
            expect(source).toHaveFocus();
            expect(source).toHaveAccessibleDescription(new RegExp(description));
            expect(getVisibleTooltips()).toHaveLength(0);
            await vi.advanceTimersByTimeAsync(200);
            expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual([description]);
            source.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }
    });

    test('a set filter item holds no tooltip source until its first focus, which exposes its description', async () => {
        const api = await grids.createGridAndWait('set-filter-tooltips', {
            columnDefs: [{ field: 'value', filter: 'agSetColumnFilter', filterParams: { showTooltips: true } }],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 200,
        });
        await ColumnFilterHarness.open(api, 'value');
        const item = Array.from(document.querySelectorAll<HTMLElement>('.ag-set-filter-item')).find(
            (element) => element.textContent?.trim() === 'First'
        )!;
        const source = item.closest<HTMLElement>('.ag-filter-virtual-list-item')!;
        const checkbox = item.querySelector('input')!;
        expect(getRegisteredTooltipSources([source])).toHaveLength(0);
        vi.useFakeTimers();
        checkbox.focus();
        expect(getRegisteredTooltipSources([source])).toHaveLength(1);
        expect(checkbox).toHaveAccessibleDescription('First');
        expect(getVisibleTooltips()).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(200);
        expect(getVisibleTooltips()[0]).toHaveTextContent('First');
    });

    test.each([
        { panel: 'columns', selector: '.ag-column-select-virtual-list-item', names: ['Metrics', 'First', 'Second'] },
        { panel: 'columns', selector: '.ag-column-drop-vertical .ag-column-drop-cell', names: ['Second'] },
        {
            panel: 'filters',
            selector: '.ag-filter-toolpanel-header:not(.ag-hidden)',
            names: ['Metrics', 'First', 'Second'],
        },
        { panel: 'filters-new', selector: '.ag-filter-card-expand', names: ['First', 'Second'] },
    ])(
        'items of the $panel panel ($names) hold no tooltip source until each is hovered',
        async ({ panel, selector, names }) => {
            const api = await grids.createGridAndWait('panel-item-tooltips', {
                columnDefs: [
                    { groupId: 'metrics', headerName: 'Metrics', children: [{ field: 'first' }] },
                    { field: 'second', rowGroup: true },
                ],
                defaultColDef: { filter: 'agTextColumnFilter', headerTooltip: 'Details' },
                rowData: [{ first: 1, second: 2 }],
                enableFilterHandlers: true,
                sideBar: panel,
            });
            if (panel === 'filters-new') {
                api.getToolPanelInstance('filters-new')!.setFilterCards(['first', 'second']);
            } else if (panel === 'columns') {
                nudgeVirtualList('.ag-column-select-virtual-list-viewport');
            }
            const items = await waitFor(() => {
                const elements = Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>(selector));
                expect(elements.map((element) => element.textContent!.trim())).toEqual(names);
                return elements;
            });
            expect(items.map((item) => getRegisteredTooltipSources([item]).length)).toEqual(items.map(() => 0));
            items[0].dispatchEvent(new MouseEvent('mouseenter'));
            expect(items.map((item) => getRegisteredTooltipSources([item]).length)).toEqual(
                items.map((_, index) => (index === 0 ? 1 : 0))
            );
        }
    );

    test.each([undefined, null, ''])(
        'a suggestion selected before mounting respects the tooltip description (%s)',
        async (description) => {
            const label = 'Revenue with a long label';
            const selector = 'body .ag-calculated-column-suggestion-label';
            fakeElementAttribute('scrollWidth', 200, selector);
            fakeElementAttribute('clientWidth', 100, selector);
            const api = await grids.createGridAndWait('calculated-column-tooltips', {
                calculatedColumns: { applyMode: 'deferred' },
                columnDefs: [{ field: 'revenue', headerName: label }],
                rowData: [{ revenue: 10 }],
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 0,
                getTooltipAriaDescription: () => description,
            });
            api.openAddCalculatedColumnDialog();
            const input = document.querySelector<HTMLTextAreaElement>('.ag-calculated-column-form textarea')!;
            await userEvent.type(input, '[[');
            await waitFor(() => expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual([label]));

            const option = document.getElementById(input.getAttribute('aria-activedescendant')!)!;
            expect(option).toHaveAttribute('role', 'option');
            expect(option).toHaveAccessibleDescription(description === undefined ? label : '');
            expect(option.hasAttribute('aria-describedby')).toBe(description === undefined);
        }
    );

    test('a highlighted Select option describes its truncated label until the highlight moves on', async () => {
        const api = await grids.createGridAndWait('select-highlight', {
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditor: 'agSelectCellEditor',
                    cellEditorParams: { values: ['Short', 'A long option'] },
                },
            ],
            rowData: [{ value: 'Short' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
        });
        api.startEditingCell({ rowIndex: 0, colKey: 'value', key: 'Enter' });
        await waitFor(() => expect(document.querySelectorAll('.ag-list-item[role=option]')).toHaveLength(2));
        const options = Array.from(document.querySelectorAll<HTMLElement>('.ag-list-item[role=option]'));
        for (const option of options) {
            vi.spyOn(option.querySelector('.ag-list-item-text')!, 'scrollWidth', 'get').mockReturnValue(2000);
        }
        const described = () => options.map((option) => option.hasAttribute('aria-describedby'));

        await userEvent.keyboard('{ArrowDown}');
        expect(described()).toEqual([false, true]);
        expect(options[1]).toHaveAccessibleDescription('A long option');
        await userEvent.keyboard('{ArrowUp}');
        expect(described()).toEqual([true, false]);
        expect(options[0]).toHaveAccessibleDescription('Short');
    });

    test('Rich Select describes the active option, not its presentational child', async () => {
        fakeElementAttribute('scrollWidth', 200, '.ag-rich-select-row span');
        fakeElementAttribute('clientWidth', 100, '.ag-rich-select-row span');
        const api = await grids.createGridAndWait('rich-select-tooltips', {
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: { values: ['First', 'Second'] },
                },
            ],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
        });
        api.setFocusedCell(0, 'value');
        api.startEditingCell({ rowIndex: 0, colKey: 'value', key: 'Enter' });
        await waitFor(() => expect(document.querySelectorAll('.ag-rich-select-row')).toHaveLength(2));
        await userEvent.keyboard('{ArrowDown}');
        const combobox = document.activeElement!;
        const active = document.getElementById(combobox.getAttribute('aria-activedescendant')!)!;
        expect(active).toHaveAttribute('role', 'option');
        expect(active).toHaveAccessibleDescription('Second');
        expect(active.querySelector('.ag-rich-select-row')).not.toHaveAttribute('aria-describedby');
    });

    test('a rich select keeps its own description while its list highlights a row', async () => {
        fakeElementAttribute('scrollWidth', 200, '.ag-picker-field-display');
        const api = await grids.createGridAndWait('rich-select-description', {
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditor: 'agRichSelectCellEditor',
                    cellEditorParams: { values: ['First', 'Second'] },
                },
            ],
            rowData: [{ value: 'First' }],
            tooltipTrigger: 'focus',
            tooltipShowDelay: 0,
        });
        api.setFocusedCell(0, 'value');
        api.startEditingCell({ rowIndex: 0, colKey: 'value', key: 'Enter' });
        await waitFor(() => expect(document.querySelectorAll('.ag-rich-select-row')).toHaveLength(2));
        const richSelect = document.activeElement!.closest('.ag-rich-select')!;
        const activeRow = () => {
            const id = richSelect.querySelector('[aria-activedescendant]')!.getAttribute('aria-activedescendant')!;
            return document.getElementById(id)!.textContent;
        };
        expect(richSelect).toHaveAccessibleDescription('First');
        await userEvent.keyboard('{ArrowDown}');
        expect(activeRow()).toBe('Second');
        expect(richSelect).toHaveAccessibleDescription('First');
        await userEvent.keyboard('{ArrowUp}');
        expect(activeRow()).toBe('First');
        expect(richSelect).toHaveAccessibleDescription('First');
    });
});
