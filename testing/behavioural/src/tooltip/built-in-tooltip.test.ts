import { getByRole, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    AdvancedFilterHarness,
    TestGridsManager,
    getGridHTMLElement,
    getRegisteredTooltipSources,
    getVisibleTooltips,
} from 'ag-test-utils';

import type {
    GridOptions,
    IBuiltInTooltipParams,
    IErrorValidationParams,
    ITooltipParams,
    TooltipPositionParams,
} from 'ag-grid-community';
import {
    DragAndDropModule,
    LocaleModule,
    PaginationModule,
    PaginationPageNumbersModule,
    RowDragModule,
    RowSelectionModule,
    TextEditorModule,
    TextFilterModule,
    TooltipModule,
    getGridElement,
} from 'ag-grid-community';
import {
    AdvancedFilterModule,
    ColumnMenuModule,
    ColumnsToolPanelModule,
    FiltersToolPanelModule,
    FindModule,
    NewFiltersToolPanelModule,
    RowGroupingModule,
    RowGroupingPanelModule,
    SetFilterModule,
    ToolbarModule,
} from 'ag-grid-enterprise';

describe('Built-in control tooltips', () => {
    const grids = new TestGridsManager({ modules: [TooltipModule] });
    const tooltipTexts = () => getVisibleTooltips().map((tooltip) => tooltip.textContent);

    beforeEach(() => {
        const matches = HTMLElement.prototype.matches;
        vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector) {
            return selector === ':focus-visible' ? document.activeElement === this : matches.call(this, selector);
        });
    });

    afterEach(() => {
        grids.reset();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    test('control components require opt-in and native Find titles return when disabled', async () => {
        const init = vi.fn();
        class Hint {
            private readonly gui = document.createElement('div');
            public init(params: IBuiltInTooltipParams): void {
                init(params);
                this.gui.textContent = params.text;
            }
            public getGui(): HTMLElement {
                return this.gui;
            }
        }
        const api = await grids.createGridAndWait(
            'opt-in',
            {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }, { value: 'One' }],
                toolbar: { items: ['agFindToolbarItem'] },
                findSearchValue: 'One',
                builtInTooltipComponent: Hint,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ToolbarModule, FindModule] }
        );
        const next = getByRole(getGridElement(api)! as HTMLElement, 'button', { name: 'Go to next match' });
        expect(next).toHaveAttribute('title', 'Go to next match');
        vi.useFakeTimers();
        next.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(2000);
        expect(init).not.toHaveBeenCalled();
        api.setGridOption('enableControlTooltips', true);
        expect(next).not.toHaveAttribute('title');
        next.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(0);
        expect(init).toHaveBeenCalledTimes(1);
        expect(tooltipTexts()).toEqual(['Go to next match']);
        expect(next).not.toHaveAttribute('aria-describedby');
        api.setGridOption('enableControlTooltips', false);
        expect(next).toHaveAttribute('title', 'Go to next match');
        expect(tooltipTexts()).toEqual([]);
    });

    test('a built-in control hovered or focused while enableControlTooltips is off has no tooltip once it is on', async () => {
        const api = await grids.createGridAndWait(
            'control-first-use',
            {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }, { value: 'Two' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                enableControlTooltips: true,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [PaginationModule] }
        );
        const next = getByRole(getGridHTMLElement(api)!, 'button', { name: 'Go to next page' });
        const observed = () => ({ sources: getRegisteredTooltipSources([next]).length, shown: tooltipTexts() });
        const none = { sources: 0, shown: [] };

        api.setGridOption('enableControlTooltips', false);
        next.dispatchEvent(new MouseEvent('mouseenter'));
        next.focus();
        expect(observed()).toEqual(none);

        // Neither the hover nor the focus was a first use with the option on.
        api.setGridOption('enableControlTooltips', true);
        expect(observed()).toEqual(none);

        next.dispatchEvent(new MouseEvent('mouseleave'));
        next.blur();
        next.dispatchEvent(new MouseEvent('mouseenter'));
        await waitFor(() => expect(tooltipTexts()).toEqual(['Go to next page']));
    });

    test('a find button tooltip waiting to show survives the search losing its matches', async () => {
        const api = await grids.createGridAndWait(
            'find-waiting',
            {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }],
                toolbar: { items: ['agFindToolbarItem'] },
                findSearchValue: 'One',
                enableControlTooltips: true,
                tooltipShowDelay: 1000,
            },
            { modules: [ToolbarModule, FindModule] }
        );
        const next = getByRole(document.body, 'button', { name: 'Go to next match' });
        vi.useFakeTimers();
        next.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(300);
        api.setGridOption('findSearchValue', 'None');
        await vi.advanceTimersByTimeAsync(100);
        expect(next).toBeDisabled();
        await vi.advanceTimersByTimeAsync(599);
        expect(tooltipTexts()).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(tooltipTexts()).toEqual(['Go to next match']);
    });

    test.each([
        ['an eagerly added', 'Go to next match'],
        ['a deferred', 'Go to next page'],
    ] as const)(
        'turning enableControlTooltips off cancels %s control tooltip pending or shown',
        async (_kind, name) => {
            const api = await grids.createGridAndWait(
                'control-off',
                {
                    enableControlTooltips: true,
                    columnDefs: [{ field: 'value' }],
                    rowData: [{ value: 'One' }, { value: 'One' }],
                    toolbar: { items: ['agFindToolbarItem'] },
                    findSearchValue: 'One',
                    pagination: true,
                    paginationPageSize: 1,
                    paginationPageSizeSelector: false,
                    tooltipShowDelay: 500,
                    tooltipSwitchShowDelay: 500,
                },
                { modules: [ToolbarModule, FindModule, PaginationModule] }
            );
            const button = getByRole(getGridHTMLElement(api)!, 'button', { name });
            vi.useFakeTimers();

            button.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(100);
            api.setGridOption('enableControlTooltips', false);
            await vi.advanceTimersByTimeAsync(1000);
            expect(tooltipTexts()).toEqual([]);

            api.setGridOption('enableControlTooltips', true);
            button.dispatchEvent(new MouseEvent('mouseleave'));
            button.dispatchEvent(new MouseEvent('mouseenter'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(tooltipTexts()).toEqual([name]);
            api.setGridOption('enableControlTooltips', false);
            await vi.advanceTimersByTimeAsync(1000);
            expect(tooltipTexts()).toEqual([]);
        }
    );

    test.each([
        ['hover', 'pageSummary'],
        ['focus', 'pageNumbers'],
    ] as const)(
        'keyboard focus is immediate with tooltipTrigger=%s (%s), without changing ordinary tooltips',
        async (tooltipTrigger, panel) => {
            const api = await grids.createGridAndWait(
                'focus',
                {
                    enableControlTooltips: true,
                    columnDefs: [{ field: 'value', tooltip: 'Cell detail' }],
                    rowData: [{ value: 'One' }, { value: 'Two' }],
                    pagination: true,
                    paginationPageSize: 1,
                    paginationPageSizeSelector: false,
                    paginationPanels: [panel],
                    tooltipTrigger,
                    tooltipShowDelay: 800,
                    tooltipSwitchShowDelay: 800,
                },
                { modules: [PaginationModule, PaginationPageNumbersModule] }
            );
            const grid = getGridElement(api)! as HTMLElement;
            const next = getByRole(grid, 'button', { name: 'Go to next page' });
            const cell = grid.querySelector<HTMLElement>('.ag-cell')!;
            vi.useFakeTimers();
            const user = userEvent.setup({ delay: null });

            next.focus();
            await vi.advanceTimersByTimeAsync(0);
            expect(tooltipTexts()).toEqual(['Go to next page']);
            expect(next).toHaveAccessibleName('Go to next page');
            expect(next).not.toHaveAttribute('aria-describedby');

            await user.keyboard('{Escape}');
            expect(tooltipTexts()).toEqual([]);
            expect(next).toHaveFocus();
            next.blur();
            if (tooltipTrigger === 'hover') {
                await user.hover(cell);
            } else {
                cell.focus();
            }
            await vi.advanceTimersByTimeAsync(799);
            expect(tooltipTexts()).toEqual([]);
            await vi.advanceTimersByTimeAsync(1);
            expect(tooltipTexts()).toEqual(['Cell detail']);
        }
    );

    test('focus immediately shows a pending hover tooltip without undoing Escape dismissal', async () => {
        const api = await grids.createGridAndWait(
            'pending-focus',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }, { value: 'Two' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                tooltipShowDelay: 800,
            },
            { modules: [PaginationModule] }
        );
        const next = getByRole(getGridElement(api)! as HTMLElement, 'button', { name: 'Go to next page' });
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });

        await user.hover(next);
        await vi.advanceTimersByTimeAsync(100);
        expect(tooltipTexts()).toEqual([]);
        next.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(tooltipTexts()).toEqual(['Go to next page']);

        await user.keyboard('{Escape}');
        await vi.advanceTimersByTimeAsync(800);
        expect(tooltipTexts()).toEqual([]);
        expect(next).toHaveFocus();
    });

    test('a focused control gets a hidden description only when its tooltip has text that differs from its accessible name', async () => {
        class Panel {
            private readonly gui = document.createElement('div');
            public getGui(): HTMLElement {
                return this.gui;
            }
        }
        const api = await grids.createGridAndWait(
            'hidden-description',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }, { value: 'Two' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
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
                        {
                            id: 'none',
                            labelDefault: 'No hint',
                            labelKey: 'noneLabel',
                            iconKey: 'columns',
                            toolPanel: Panel,
                            tooltipKey: 'missingWithoutDefault',
                        },
                    ],
                },
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [PaginationModule, ColumnsToolPanelModule] }
        );
        const grid = getGridHTMLElement(api)!;
        const next = getByRole(grid, 'button', { name: 'Go to next page' });
        const tab = getByRole(grid, 'tab', { name: 'Panel' });
        // Any hidden element outside the grid, so a description that lost its id still counts.
        const descriptions = () =>
            Array.from(document.querySelectorAll<HTMLElement>('div[hidden]'))
                .filter((element) => !grid.contains(element))
                .map((element) => element.textContent);
        vi.useFakeTimers();

        next.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(tooltipTexts()).toEqual(['Go to next page']);
        expect(next).toHaveAccessibleName('Go to next page');
        expect(descriptions()).toEqual([]);

        next.blur();
        await vi.advanceTimersByTimeAsync(100);
        tab.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(tooltipTexts()).toEqual(['Panel hint']);
        expect(tab).toHaveAccessibleName('Panel');
        expect(tab).toHaveAccessibleDescription('Panel hint');
        expect(descriptions()).toEqual(['Panel hint']);

        tab.blur();
        await vi.advanceTimersByTimeAsync(100);
        const noHint = getByRole(grid, 'tab', { name: 'No hint' });
        noHint.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(noHint).toHaveFocus();
        expect(tooltipTexts()).toEqual([]);
        expect(noHint).not.toHaveAttribute('aria-describedby');
        expect(descriptions()).toEqual([]);
    });

    test('an unsorted indicator does not replace its containing header tooltip', async () => {
        const api = await grids.createGridAndWait('unsorted', {
            enableControlTooltips: true,
            columnDefs: [{ field: 'value', headerTooltip: 'Column description', unSortIcon: true }],
            rowData: [{ value: 'One' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const grid = getGridElement(api)! as HTMLElement;
        const label = grid.querySelector<HTMLElement>('.ag-header-cell-text')!;
        const icon = grid.querySelector<HTMLElement>('.ag-sort-none-icon')!;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });

        await user.hover(label);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        expect(tooltip).toHaveTextContent('Column description');

        await user.hover(icon);
        await vi.advanceTimersByTimeAsync(100);
        expect(getVisibleTooltips()).toEqual([tooltip]);
        await user.hover(label);
        await vi.advanceTimersByTimeAsync(100);
        expect(getVisibleTooltips()).toEqual([tooltip]);
    });

    test('a focused nested control keeps its tooltip when the pointer enters its containing header cell', async () => {
        const api = await grids.createGridAndWait(
            'nested-focused',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value', headerTooltip: 'Column description' }],
                rowData: [{ value: 'One' }],
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ColumnMenuModule] }
        );
        const grid = getGridElement(api)!;
        const header = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
        const menu = header.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
        expect(menu).not.toBeNull();
        vi.useFakeTimers();

        menu.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(menu).toHaveFocus();
        const tooltip = getVisibleTooltips()[0];
        expect(tooltipTexts()).toEqual(['Open column menu']);

        header.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(100);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
        expect(tooltipTexts()).toEqual(['Open column menu']);
    });

    test('a hovered nested control keeps its tooltip when its containing header cell then attempts to show', async () => {
        const api = await grids.createGridAndWait(
            'nested-hovered',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value', headerTooltip: 'Column description' }],
                rowData: [{ value: 'One' }],
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ColumnMenuModule] }
        );
        const grid = getGridElement(api)!;
        const header = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
        const menu = header.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });

        // The containing cell is entered first, as a browser does.
        await user.hover(header);
        await user.hover(menu);
        await vi.advanceTimersByTimeAsync(0);
        const tooltip = getVisibleTooltips()[0];
        expect(tooltipTexts()).toEqual(['Open column menu']);

        header.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(100);
        expect(getVisibleTooltips().map((element) => element === tooltip)).toEqual([true]);
        expect(tooltipTexts()).toEqual(['Open column menu']);
    });

    test('a select-all checkbox shows its tooltip and description on the first focus of its header', async () => {
        const api = await grids.createGridAndWait(
            'select-all-first-focus',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }],
                rowSelection: { mode: 'multiRow' },
                selectionColumnDef: { headerTooltip: 'Selection header' },
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [RowSelectionModule] }
        );
        const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-header-select-all input')!;
        vi.useFakeTimers();

        input.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(input).toHaveFocus();
        expect(tooltipTexts()).toEqual(['Select all rows']);
        expect(input).toHaveAccessibleDescription('Select all rows');
    });

    test('hover keeps show and switch delays, and runtime suppression cancels visible and pending tooltips', async () => {
        const api = await grids.createGridAndWait(
            'hover',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }, { value: 'Two' }, { value: 'Three' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                tooltipTrigger: 'focus',
                tooltipShowDelay: 400,
                tooltipSwitchShowDelay: 120,
            },
            { modules: [PaginationModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        const next = getByRole(grid, 'button', { name: 'Go to next page' });
        const last = getByRole(grid, 'button', { name: 'Go to last page' });
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });

        await user.hover(next);
        await vi.advanceTimersByTimeAsync(399);
        expect(tooltipTexts()).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(tooltipTexts()).toEqual(['Go to next page']);
        await user.unhover(next);
        await vi.advanceTimersByTimeAsync(100);
        await user.hover(last);
        await vi.advanceTimersByTimeAsync(119);
        expect(tooltipTexts()).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(tooltipTexts()).toEqual(['Go to last page']);

        api.setGridOption('enableControlTooltips', false);
        expect(tooltipTexts()).toEqual([]);
        await user.unhover(last);
        api.setGridOption('enableControlTooltips', true);
        await user.hover(next);
        api.setGridOption('enableControlTooltips', false);
        await vi.advanceTimersByTimeAsync(800);
        expect(tooltipTexts()).toEqual([]);

        api.setGridOption('enableControlTooltips', true);
        next.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(tooltipTexts()).toEqual(['Go to next page']);
    });

    test('native titles follow suppression without suppressing an ordinary cell title', async () => {
        const api = await grids.createGridAndWait(
            'native',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value', tooltip: 'Cell detail' }],
                rowData: [{ value: 'One' }, { value: 'Two' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                enableBrowserTooltips: true,
            },
            { modules: [PaginationModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        const next = getByRole(grid, 'button', { name: 'Go to next page' });
        const cell = grid.querySelector('.ag-cell')!;
        expect(next).toHaveAttribute('title', 'Go to next page');
        expect(cell).toHaveAttribute('title', 'Cell detail');

        vi.useFakeTimers();
        await userEvent.setup({ delay: null }).hover(next);
        next.focus();
        await vi.advanceTimersByTimeAsync(2000);
        expect(tooltipTexts()).toEqual([]);
        api.setGridOption('enableControlTooltips', false);
        expect(next).not.toHaveAttribute('title');
        expect(cell).toHaveAttribute('title', 'Cell detail');
        api.setGridOption('enableControlTooltips', true);
        expect(next).toHaveAttribute('title', 'Go to next page');
    });

    test('retained header controls carry their own context and current state', async () => {
        const position = vi.fn<(params: TooltipPositionParams) => undefined>(() => undefined);
        const api = await grids.createGridAndWait(
            'sources',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value', filter: true, sort: 'asc', rowDrag: true }],
                rowData: [{ value: 'One' }],
                rowSelection: { mode: 'multiRow' },
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
                tooltipPosition: position,
            },
            { modules: [ColumnMenuModule, TextFilterModule, RowSelectionModule, RowDragModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        const sources = [
            ['.ag-header-cell[col-id="value"] .ag-header-cell-menu-button', 'columnMenu', 'Open column menu', 'header'],
            ['.ag-header-cell[col-id="value"] .ag-header-cell-filter-button', 'filter', 'Open filter', 'header'],
            ['.ag-header-cell[col-id="value"] .ag-sort-ascending-icon', 'sort', 'Sorted ascending', 'header'],
            ['.ag-header-select-all', 'selectAll', 'Select all rows', 'header'],
        ] as const;
        for (const [selector, control, text, location] of sources) {
            const source = grid.querySelector<HTMLElement>(selector)!;
            expect(source).not.toBeNull();
            // user-event enters descendants before ancestors; enter the containing cell first, as a browser does.
            await user.hover(source.closest<HTMLElement>('.ag-header-cell, .ag-cell')!);
            await user.hover(source);
            await vi.advanceTimersByTimeAsync(0);
            expect(tooltipTexts()).toEqual([text]);
            expect(position).toHaveBeenLastCalledWith(expect.objectContaining({ control, location, value: text }));
            await user.unhover(source);
            await vi.advanceTimersByTimeAsync(100);
            expect(tooltipTexts()).toEqual([]);
        }

        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });
        const descending = grid.querySelector<HTMLElement>('.ag-header-cell[col-id="value"] .ag-sort-descending-icon')!;
        await user.hover(descending.closest<HTMLElement>('.ag-header-cell')!);
        await user.hover(descending);
        await vi.advanceTimersByTimeAsync(0);
        expect(tooltipTexts()).toEqual(['Sorted descending']);
    });

    test('a custom header template shows the sort tooltip on the drawn sort icon only', async () => {
        const api = await grids.createGridAndWait('custom-template-sort', {
            enableControlTooltips: true,
            columnDefs: [
                {
                    field: 'value',
                    sort: 'asc',
                    headerComponentParams: {
                        template: `<div class="ag-cell-label-container" role="presentation">
                            <div data-ref="eLabel" class="ag-header-cell-label" role="presentation">
                                <span data-ref="eText" class="ag-header-cell-text"></span>
                                <span data-ref="eSortAsc" class="ag-sort-ascending-icon"></span>
                                <span data-ref="eSortDesc" class="ag-sort-descending-icon"></span>
                            </div>
                        </div>`,
                    },
                },
            ],
            rowData: [{ value: 'One' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="value"]')!;
        const ascending = header.querySelector<HTMLElement>('.ag-sort-ascending-icon')!;
        const descending = header.querySelector<HTMLElement>('.ag-sort-descending-icon')!;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        const shownOn = async (icon: HTMLElement) => {
            await user.hover(header);
            await user.hover(icon);
            await vi.advanceTimersByTimeAsync(0);
            const texts = tooltipTexts();
            await user.unhover(icon);
            await user.unhover(header);
            await vi.advanceTimersByTimeAsync(100);
            return texts;
        };
        expect([await shownOn(ascending), await shownOn(descending)]).toEqual([['Sorted ascending'], []]);
        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });
        expect([await shownOn(ascending), await shownOn(descending)]).toEqual([[], ['Sorted descending']]);
    });

    test('a sort tooltip hides when its icon changes under the same text', async () => {
        const api = await grids.createGridAndWait('same-text-sort', {
            enableControlTooltips: true,
            columnDefs: [{ field: 'value', sort: 'asc' }],
            rowData: [{ value: 1 }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const indicator = getGridElement(api)!.querySelector<HTMLElement>(
            '.ag-header-cell .ag-sort-indicator-container'
        )!;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        await user.hover(indicator);
        await vi.advanceTimersByTimeAsync(0);
        const before = tooltipTexts();
        api.applyColumnState({ state: [{ colId: 'value', sort: 'asc', sortType: 'absolute' }] });
        const after = tooltipTexts();
        await user.unhover(indicator);
        await user.hover(indicator);
        await vi.advanceTimersByTimeAsync(0);
        expect({ before, after, hoveredAgain: tooltipTexts() }).toEqual({
            before: ['Sorted ascending'],
            after: [],
            hoveredAgain: ['Sorted ascending'],
        });
    });

    test('native dndSource handles have no control hint', async () => {
        const position = vi.fn<(params: TooltipPositionParams) => undefined>(() => undefined);
        const rowData = [{ value: 'One' }];
        const api = await grids.createGridAndWait(
            'native-drag-source',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value', dndSource: true }],
                rowData,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
                tooltipPosition: position,
            },
            { modules: [DragAndDropModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        const handle = grid.querySelector<HTMLElement>('.ag-row-drag[draggable="true"]')!;
        expect(handle).not.toBeNull();
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        await user.hover(handle.closest<HTMLElement>('.ag-cell')!);
        await user.hover(handle);
        await vi.advanceTimersByTimeAsync(2000);
        expect(tooltipTexts()).toEqual([]);
        expect(position).not.toHaveBeenCalled();
        api.setGridOption('rowData', []);
        await waitFor(() => expect(handle).not.toBeInTheDocument());
        await waitFor(() => expect(tooltipTexts()).toEqual([]));
    });

    test('custom built-in tooltips do not inherit the column component or its params', async () => {
        const builtInInit = vi.fn();
        const columnInit = vi.fn();
        class BuiltInTooltip {
            private readonly gui = document.createElement('div');
            init(params: IBuiltInTooltipParams & { prefix: string }): void {
                builtInInit(params);
                this.gui.className = 'ag-tooltip-custom';
                this.gui.textContent = params.prefix + params.text;
            }
            getGui(): HTMLElement {
                return this.gui;
            }
        }
        class ColumnTooltip {
            private readonly gui = document.createElement('div');
            init(params: ITooltipParams): void {
                columnInit(params);
                this.gui.className = 'ag-tooltip-custom';
                this.gui.textContent = String(params.value);
            }
            getGui(): HTMLElement {
                return this.gui;
            }
        }
        const api = await grids.createGridAndWait(
            'custom',
            {
                enableControlTooltips: true,
                columnDefs: [
                    {
                        field: 'value',
                        tooltip: 'Cell detail',
                        headerTooltip: false,
                        tooltipComponent: ColumnTooltip,
                        tooltipComponentParams: { columnOnly: true },
                    },
                ],
                rowData: [{ value: 'One' }],
                builtInTooltipComponent: BuiltInTooltip,
                builtInTooltipComponentParams: { prefix: 'Hint: ' },
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ColumnMenuModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        const menu = grid.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
        const user = userEvent.setup();
        await user.hover(menu.closest<HTMLElement>('.ag-header-cell')!);
        await user.hover(menu);
        await waitFor(() => expect(tooltipTexts()).toEqual(['Hint: Open column menu']));
        const params = builtInInit.mock.lastCall![0] as IBuiltInTooltipParams;
        expect(params).toMatchObject({
            text: 'Open column menu',
            control: 'columnMenu',
            location: 'header',
            column: api.getColumn('value'),
            api,
        });
        expect(params).not.toHaveProperty('columnOnly');
        expect(columnInit).not.toHaveBeenCalled();
        params.hideTooltipCallback();
        expect(tooltipTexts()).toEqual([]);

        await user.unhover(menu);
        await user.hover(grid.querySelector<HTMLElement>('.ag-cell')!);
        await waitFor(() => expect(tooltipTexts()).toEqual(['Cell detail']));
        expect(columnInit).toHaveBeenLastCalledWith(expect.objectContaining({ columnOnly: true, location: 'cell' }));
        expect(columnInit.mock.lastCall![0].control).toBeUndefined();
    });

    test.each(['shorthand', 'full definitions'])('side bar %s do not supply default hints', async (definition) => {
        const sideBar: GridOptions['sideBar'] =
            definition === 'shorthand'
                ? ['columns', 'filters']
                : {
                      toolPanels: [
                          {
                              id: 'columns',
                              labelDefault: 'Columns',
                              labelKey: 'columns',
                              iconKey: 'columns',
                              toolPanel: 'agColumnsToolPanel',
                          },
                          {
                              id: 'filters',
                              labelDefault: 'Filters',
                              labelKey: 'filters',
                              iconKey: 'filter',
                              toolPanel: 'agFiltersToolPanel',
                          },
                      ],
                  };
        const api = await grids.createGridAndWait(
            'sidebar',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }],
                sideBar,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ColumnsToolPanelModule, FiltersToolPanelModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        vi.useFakeTimers();
        for (const name of ['Columns', 'Filters']) {
            const button = getByRole(grid, 'tab', { name });
            button.focus();
            await vi.advanceTimersByTimeAsync(0);
            expect(tooltipTexts()).toEqual([]);
            expect(button).not.toHaveAttribute('aria-describedby');
            button.blur();
            await vi.advanceTimersByTimeAsync(100);
            expect(tooltipTexts()).toEqual([]);
        }
    });

    test('custom side bar tooltip keys fall back to tooltipDefault, never labelDefault; a default alone shows as it is', async () => {
        class Panel {
            private readonly gui = document.createElement('div');
            public getGui(): HTMLElement {
                return this.gui;
            }
        }
        const api = await grids.createGridAndWait(
            'custom-sidebar',
            {
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }],
                sideBar: {
                    toolPanels: [
                        {
                            id: 'localised',
                            labelDefault: 'Localised',
                            labelKey: 'localisedLabel',
                            iconKey: 'columns',
                            toolPanel: Panel,
                            tooltipKey: 'customHint',
                            tooltipDefault: 'Fallback',
                        },
                        {
                            id: 'fallback',
                            labelDefault: 'Fallback',
                            labelKey: 'fallbackLabel',
                            iconKey: 'columns',
                            toolPanel: Panel,
                            tooltipKey: 'missingHint',
                            tooltipDefault: 'Fallback hint',
                        },
                        {
                            id: 'none',
                            labelDefault: 'No tooltip',
                            labelKey: 'noneLabel',
                            iconKey: 'columns',
                            toolPanel: Panel,
                            tooltipKey: 'missingWithoutDefault',
                        },
                        {
                            id: 'plain',
                            labelDefault: 'Plain',
                            labelKey: 'plainLabel',
                            iconKey: 'columns',
                            toolPanel: Panel,
                            tooltipDefault: 'Plain hint',
                        },
                        {
                            id: 'bare',
                            labelDefault: 'Bare',
                            labelKey: 'bareLabel',
                            iconKey: 'columns',
                            toolPanel: Panel,
                        },
                    ],
                },
                localeText: { customHint: 'Localised hint' },
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            },
            { modules: [ColumnsToolPanelModule, LocaleModule] }
        );
        const grid = getGridHTMLElement(api)!;
        vi.useFakeTimers();
        api.setGridOption('enableControlTooltips', false);
        const localised = getByRole(grid, 'tab', { name: 'Localised' });
        localised.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(tooltipTexts()).toEqual([]);
        localised.blur();
        api.setGridOption('enableControlTooltips', true);
        for (const [name, text] of [
            ['Localised', 'Localised hint'],
            ['Fallback', 'Fallback hint'],
            ['No tooltip', undefined],
            ['Plain', 'Plain hint'],
        ]) {
            const button = getByRole(grid, 'tab', { name });
            button.focus();
            await vi.advanceTimersByTimeAsync(0);
            expect(tooltipTexts()).toEqual(text ? [text] : []);
            button.blur();
            await vi.advanceTimersByTimeAsync(100);
        }
        const bare = getByRole(grid, 'tab', { name: 'Bare' });
        bare.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect({ shown: tooltipTexts(), sources: getRegisteredTooltipSources([bare]).length }).toEqual({
            shown: [],
            sources: 0,
        });
    });

    test('a draggable column group has no control hint', async () => {
        const api = await grids.createGridAndWait(
            'locked-visibility',
            {
                enableControlTooltips: true,
                columnDefs: [
                    {
                        headerName: 'Locked',
                        children: [
                            { field: 'a', lockVisible: true },
                            { field: 'b', lockVisible: true },
                        ],
                    },
                    { field: 'c' },
                ],
                rowData: [{ a: 1, b: 2, c: 3 }],
                sideBar: 'columns',
                tooltipShowDelay: 0,
            },
            { modules: [ColumnsToolPanelModule] }
        );
        const group = getGridElement(api)!.querySelector<HTMLElement>('.ag-column-select-column-group')!;
        expect(group).toHaveClass('ag-column-select-column-group-readonly');
        const handle = group.querySelector<HTMLElement>('.ag-column-select-column-group-drag-handle')!;
        expect(handle).toBeVisible();
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        await user.hover(group);
        await user.hover(handle);
        await vi.advanceTimersByTimeAsync(2000);
        expect(tooltipTexts()).toEqual([]);
    });

    test.each([0, 1000])(
        'the drop zone chip menu hint is suppressed while its menu is open, tooltipShowDelay=%i',
        async (tooltipShowDelay) => {
            const api = await grids.createGridAndWait(
                'chipMenuButton',
                {
                    enableControlTooltips: true,
                    columnDefs: [{ field: 'a', rowGroup: true, enableRowGroup: true }],
                    rowData: [{ a: 1 }],
                    rowGroupPanelShow: 'always',
                    tooltipShowDelay,
                },
                { modules: [RowGroupingModule, RowGroupingPanelModule] }
            );
            const grid = getGridElement(api)! as HTMLElement;
            const button = grid.querySelector<HTMLElement>('.ag-column-drop-cell-menu-button')!;
            vi.useFakeTimers();
            const user = userEvent.setup({ delay: null });
            await user.hover(button.closest<HTMLElement>('.ag-column-drop-cell')!);
            await user.hover(button);
            await vi.advanceTimersByTimeAsync(0);
            expect(tooltipTexts()).toEqual(tooltipShowDelay ? [] : ['Open menu']);

            await user.click(button);
            await vi.advanceTimersByTimeAsync(2000);
            expect(getByRole(grid, 'menu')).toBeVisible();
            expect(tooltipTexts()).toEqual([]);
        }
    );

    test('group expansion dismisses the old action tooltip and exposes the new action', async () => {
        const api = await grids.createGridAndWait('group-expansion', {
            enableControlTooltips: true,
            columnDefs: [
                {
                    groupId: 'details',
                    headerName: 'Details',
                    children: [{ field: 'name' }, { field: 'value', columnGroupShow: 'open' }],
                },
            ],
            rowData: [{ name: 'One', value: 1 }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const grid = getGridElement(api)! as HTMLElement;
        const user = userEvent.setup();
        for (const [state, text, expanded] of [
            ['collapsed', 'Expand column group', true],
            ['expanded', 'Collapse column group', false],
        ] as const) {
            const group = grid.querySelector<HTMLElement>('.ag-header-group-cell')!;
            const toggle = group.querySelector<HTMLElement>(`.ag-header-expand-icon-${state}`)!;
            await user.hover(group);
            await user.hover(toggle);
            await waitFor(() => expect(tooltipTexts()).toEqual([text]));
            await user.click(toggle);
            await waitFor(() => expect(api.getColumnGroup('details')!.isExpanded()).toBe(expanded));
            await waitFor(() => expect(tooltipTexts()).toEqual([]));
            await user.unhover(toggle);
        }
    });

    test('with browser titles only the shown group expand icon carries its action', async () => {
        const api = await grids.createGridAndWait('group-expansion-titles', {
            enableBrowserTooltips: true,
            enableControlTooltips: true,
            columnDefs: [
                {
                    groupId: 'details',
                    headerName: 'Details',
                    children: [{ field: 'name' }, { field: 'value', columnGroupShow: 'open' }],
                },
            ],
            rowData: [{ name: 'One', value: 1 }],
        });
        const group = getGridHTMLElement(api)!.querySelector<HTMLElement>('.ag-header-group-cell')!;
        const expandIcon = group.querySelector<HTMLElement>('.ag-header-expand-icon-collapsed')!;
        const collapseIcon = group.querySelector<HTMLElement>('.ag-header-expand-icon-expanded')!;
        const user = userEvent.setup();

        await user.hover(expandIcon);
        await waitFor(() => expect(expandIcon).toHaveAttribute('title', 'Expand column group'));
        expect(collapseIcon).not.toHaveAttribute('title');

        await user.click(expandIcon);
        await waitFor(() => expect(collapseIcon).toHaveAttribute('title', 'Collapse column group'));
        expect(expandIcon).not.toHaveAttribute('title');
    });

    test('suppression leaves Advanced Filter validation and its show delay unchanged', async () => {
        const api = await grids.createGridAndWait(
            'validation',
            {
                columnDefs: [{ field: 'value', filter: true }],
                rowData: [{ value: 'One' }],
                enableAdvancedFilter: true,
                enableControlTooltips: false,
                tooltipTrigger: 'focus',
                tooltipShowDelay: 0,
            },
            { modules: [AdvancedFilterModule, TextFilterModule] }
        );
        const filter = AdvancedFilterHarness.get(api);
        await filter.type('[Missing] equals "value"');
        vi.useFakeTimers();
        filter.input.focus();
        expect(getGridElement(api)!.querySelector('.ag-advanced-filter')).toHaveAccessibleDescription(
            /Column not found/
        );
        await vi.advanceTimersByTimeAsync(999);
        expect(tooltipTexts()).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Column not found');
    });

    test('a destroyed grid leaves nothing of a tooltip never hovered on its controls, headers, panels and items', async () => {
        // happy-dom lays nothing out: a virtual list this tall draws a column group's item and its columns' items too.
        const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!.get!;
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
            return this.classList.contains('ag-virtual-list-viewport') ? 200 : offsetHeight.call(this);
        });
        const api = await grids.createGridAndWait(
            'pending-tooltips-released',
            {
                enableControlTooltips: true,
                enableFilterHandlers: true,
                columnDefs: [
                    {
                        headerName: 'Group',
                        children: [
                            {
                                field: 'a',
                                headerTooltip: 'Column A',
                                filter: 'agTextColumnFilter',
                                floatingFilter: true,
                            },
                            { field: 'b', columnGroupShow: 'open', filter: 'agSetColumnFilter' },
                        ],
                    },
                    { field: 'c', rowGroup: true, enableRowGroup: true },
                    {
                        field: 'd',
                        sort: 'asc',
                        headerComponentParams: {
                            template: `<div class="ag-cell-label-container" role="presentation">
                                <div data-ref="eLabel" class="ag-header-cell-label" role="presentation">
                                    <span data-ref="eText" class="ag-header-cell-text"></span>
                                    <span data-ref="eSortAsc" class="ag-sort-ascending-icon"></span>
                                    <span data-ref="eSortDesc" class="ag-sort-descending-icon"></span>
                                </div>
                            </div>`,
                        },
                    },
                ],
                rowData: [{ a: 1, b: 2, c: 'x', d: 'y' }],
                rowSelection: { mode: 'multiRow', headerCheckbox: true },
                pagination: true,
                rowGroupPanelShow: 'always',
                toolbar: { items: ['agFindToolbarItem'] },
                sideBar: {
                    toolPanels: [
                        {
                            id: 'columns',
                            labelDefault: 'Columns',
                            labelKey: 'columns',
                            iconKey: 'columns',
                            toolPanel: 'agColumnsToolPanel',
                            tooltipDefault: 'Columns',
                        },
                        'filters',
                        'filters-new',
                    ],
                },
            },
            {
                modules: [
                    PaginationModule,
                    RowSelectionModule,
                    TextFilterModule,
                    SetFilterModule,
                    ColumnMenuModule,
                    ColumnsToolPanelModule,
                    FiltersToolPanelModule,
                    NewFiltersToolPanelModule,
                    RowGroupingModule,
                    RowGroupingPanelModule,
                    ToolbarModule,
                    FindModule,
                ],
            }
        );
        // An active filter gets a card in the new filters tool panel.
        await api.setColumnFilterModel('a', { filterType: 'text', type: 'contains', filter: '1' });
        api.onFilterChanged();
        api.openToolPanel('filters-new');
        api.openToolPanel('filters');
        // Expanding the filters tool panel's filters opens the set filter's list.
        api.getToolPanelInstance('filters')!.expandFilters();
        api.openToolPanel('columns');
        const grid = getGridHTMLElement(api)!;
        // The grid's own keys are the `ag`-named symbols; the DOM implementation keeps others of its own.
        const holdingState = (elements: Element[]) =>
            elements.filter((element) =>
                Object.getOwnPropertySymbols(element).some(
                    (key) => key.description?.startsWith('ag') && Reflect.get(element, key) !== undefined
                )
            );
        const owners = {
            paginationButton: getByRole(grid, 'button', { name: 'Go to next page' }),
            columnMenuButton: grid.querySelector('.ag-header-cell-menu-button'),
            headerFilterIcon: grid.querySelector('.ag-header-label-icon.ag-filter-icon'),
            sortIndicator: grid.querySelector('.ag-sort-indicator-container'),
            templateSortAscIcon: grid.querySelector('.ag-header-cell[col-id="d"] .ag-sort-ascending-icon'),
            templateSortDescIcon: grid.querySelector('.ag-header-cell[col-id="d"] .ag-sort-descending-icon'),
            groupExpandIcon: grid.querySelector('.ag-header-expand-icon-collapsed'),
            floatingFilterButton: grid.querySelector('.ag-floating-filter-button-button'),
            selectAllCheckbox: grid.querySelector('.ag-header-select-all'),
            sideBarButton: grid.querySelector('.ag-side-button-button'),
            columnsPanelGroup: grid.querySelector('.ag-column-select-column-group')?.closest('.ag-virtual-list-item'),
            columnsPanelColumn: grid.querySelector('.ag-column-select-column')?.closest('.ag-virtual-list-item'),
            filtersPanelGroup: grid.querySelector('.ag-filter-toolpanel-group-title-bar'),
            filtersPanelFilter: grid.querySelector('.ag-filter-toolpanel-instance-header'),
            setFilterItem: grid.querySelector('.ag-filter-virtual-list-item'),
            filterCard: grid.querySelector('.ag-filter-card-expand'),
            dropZoneChip: grid.querySelector('.ag-column-drop-horizontal-cell'),
            dropZoneChipMenuButton: grid.querySelector('.ag-column-drop-cell-menu-button'),
            findButton: grid.querySelector('.ag-toolbar-find-button'),
        };
        const allElements = [grid, ...Array.from(grid.querySelectorAll('*'))];
        const pending = holdingState(allElements);
        expect(
            Object.fromEntries(
                Object.entries(owners).map(([owner, element]) => [owner, !!element && pending.includes(element)])
            )
        ).toEqual(Object.fromEntries(Object.keys(owners).map((owner) => [owner, true])));

        api.destroy();
        expect(holdingState(allElements)).toEqual([]);
    });

    test('with browser titles only a source with a control or a text element watches hover and text, once however often it refreshes', async () => {
        const addListener = vi.spyOn(HTMLElement.prototype, 'addEventListener');
        const observe = vi.spyOn(MutationObserver.prototype, 'observe');
        const hoverListeners = (element: Element) =>
            addListener.mock.calls.filter(
                ([type], i) => type === 'mouseenter' && addListener.mock.contexts[i] === element
            ).length;
        const api = await grids.createGridAndWait(
            'hover-listeners',
            {
                enableControlTooltips: true,
                enableBrowserTooltips: true,
                columnDefs: [
                    {
                        field: 'value',
                        sort: 'asc',
                        editable: true,
                        cellEditorParams: {
                            getValidationErrors: (params: IErrorValidationParams) =>
                                String(params.value).includes('bad') ? ['Rejected'] : null,
                        },
                    },
                ],
                rowData: [{ value: 'One' }, { value: 'Two' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
            },
            { modules: [PaginationModule, TextEditorModule] }
        );
        const grid = getGridElement(api)! as HTMLElement;
        const next = getByRole(grid, 'button', { name: 'Go to next page' });
        const sortIndicator = grid.querySelector<HTMLElement>('.ag-sort-indicator-container')!;
        const cell = grid.querySelector<HTMLElement>('.ag-cell')!;
        const hoverListenersOfSources = () => [next, sortIndicator, cell].map(hoverListeners);
        expect(hoverListenersOfSources()).toEqual([1, 1, 1]);

        const user = userEvent.setup();
        await user.hover(next);
        await user.hover(sortIndicator);
        await user.hover(cell);
        api.paginationGoToNextPage();
        api.applyColumnState({ state: [{ colId: 'value', sort: 'desc' }] });
        api.setGridOption('enableControlTooltips', false);
        api.setGridOption('enableControlTooltips', true);
        // a text source watches its text for change; a control has none, so nothing watches it
        const watched = observe.mock.calls.map(([target]) => target);
        expect({
            hoverListeners: hoverListenersOfSources(),
            watched: {
                next: watched.includes(next),
                sortIndicator: watched.includes(sortIndicator),
                cell: watched.includes(cell),
            },
        }).toEqual({
            hoverListeners: [1, 1, 1],
            watched: { next: false, sortIndicator: false, cell: true },
        });

        // an editor's validation message sits on a source with neither a control nor text of its own
        const observedBeforeEditing = observe.mock.calls.length;
        api.startEditingCell({ rowIndex: 1, colKey: 'value' });
        const input = await waitFor(() => grid.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!);
        await user.type(input, 'bad');
        await waitFor(() => expect(input).toHaveAttribute('title', 'Rejected'));
        const watchedNow = observe.mock.calls.slice(observedBeforeEditing).map(([target]) => target);
        expect({
            hoverListeners: hoverListeners(input),
            watched: { input: watchedNow.includes(input), editedCell: watchedNow.includes(input.closest('.ag-cell')!) },
        }).toEqual({ hoverListeners: 0, watched: { input: false, editedCell: true } });
    });
});
