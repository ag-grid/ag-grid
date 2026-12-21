import { fireEvent, getByRole } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, getVisibleTooltips } from 'ag-test-utils';

import type { IBuiltInTooltipParams } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('Drop zone menu tooltips', () => {
    const grids = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        grids.reset();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    test.each([false, true])('all five pill locations follow runtime opt-in (native=%s)', async (native) => {
        const api = await grids.createGridAndWait('locations', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [{ country: 'Ireland', year: 2026, gold: 1 }],
            pivotMode: true,
            rowGroupPanelShow: 'always',
            pivotPanelShow: 'always',
            sideBar: 'columns',
            enableBrowserTooltips: native,
            tooltipTrigger: 'focus',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const buttons = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-column-drop-cell-menu-button');
        expect(buttons).toHaveLength(5);
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        for (const enabled of [undefined, true, false]) {
            if (enabled !== undefined) {
                api.setGridOption('enableControlTooltips', enabled);
            }
            for (const button of buttons) {
                await user.hover(button);
                await vi.advanceTimersByTimeAsync(0);
                if (native) {
                    expect(button.getAttribute('title')).toBe(enabled ? 'Open menu' : null);
                } else {
                    expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(
                        enabled ? ['Open menu'] : []
                    );
                }
                expect(button).not.toHaveAttribute('tabindex');
                await user.unhover(button);
                await vi.advanceTimersByTimeAsync(100);
            }
        }
    });

    test('localised custom hints retain the column and zone metadata, independently of header hints', async () => {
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
        const api = await grids.createGridAndWait('localised', {
            columnDefs: [{ field: 'country', rowGroup: true }],
            rowData: [{ country: 'Ireland' }],
            rowGroupPanelShow: 'always',
            enableControlTooltips: true,
            localeText: { tooltipOpenMenu: 'Pill actions', tooltipColumnMenu: 'Header actions' },
            builtInTooltipComponent: Hint,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const grid = getGridElement(api)! as HTMLElement;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        const button = grid.querySelector<HTMLElement>('.ag-column-drop-cell-menu-button')!;
        await user.hover(button.closest<HTMLElement>('.ag-column-drop-cell')!);
        await user.hover(button);
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Pill actions');
        expect(init).toHaveBeenLastCalledWith(
            expect.objectContaining({
                text: 'Pill actions',
                control: 'columnMenu',
                location: 'rowGroupColumnsList',
                column: api.getColumn('country'),
            })
        );
        await user.unhover(button);
        await vi.advanceTimersByTimeAsync(100);
        const headerButton = grid.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
        await user.hover(headerButton.closest<HTMLElement>('.ag-header-cell')!);
        await user.hover(headerButton);
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Header actions');
    });

    test.each([
        { name: 'Alt+Down', key: { key: 'ArrowDown', altKey: true } },
        { name: 'Shift+F10', key: { key: 'F10', shiftKey: true } },
        { name: 'context menu key', key: { key: 'ContextMenu' } },
        { name: 'right-click', key: undefined },
    ])('$name suppresses the hint until the menu closes and the pointer re-enters', async ({ key }) => {
        const api = await grids.createGridAndWait('menu', {
            columnDefs: [{ field: 'country', rowGroup: true }],
            rowData: [{ country: 'Ireland' }],
            rowGroupPanelShow: 'always',
            enableControlTooltips: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const grid = getGridElement(api)! as HTMLElement;
        const pill = grid.querySelector<HTMLElement>('.ag-column-drop-cell')!;
        const button = pill.querySelector<HTMLElement>('.ag-column-drop-cell-menu-button')!;
        vi.useFakeTimers();
        const user = userEvent.setup({ delay: null });
        pill.focus();
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()).toEqual([]);
        await user.hover(pill);
        await user.hover(button);
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Open menu');
        if (key) {
            fireEvent.keyDown(pill, key);
        } else {
            fireEvent.contextMenu(pill);
        }
        await vi.advanceTimersByTimeAsync(2000);
        expect(getByRole(grid, 'menu')).toBeVisible();
        expect(getVisibleTooltips()).toEqual([]);
        await user.unhover(button);
        await user.hover(button);
        await vi.advanceTimersByTimeAsync(2000);
        expect(getVisibleTooltips()).toEqual([]);
        await user.keyboard('{Escape}');
        await vi.advanceTimersByTimeAsync(2000);
        expect(getVisibleTooltips()).toEqual([]);
        await user.unhover(button);
        await user.hover(pill);
        await user.hover(button);
        await vi.advanceTimersByTimeAsync(0);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Open menu');
    });

    test('native hints suppress inherited pill titles while the menu is open', async () => {
        const api = await grids.createGridAndWait('native-menu', {
            columnDefs: [{ field: 'country', rowGroup: true, headerTooltip: 'Country details' }],
            rowData: [{ country: 'Ireland' }],
            rowGroupPanelShow: 'always',
            enableControlTooltips: true,
            enableBrowserTooltips: true,
        });
        const grid = getGridElement(api)! as HTMLElement;
        const pill = grid.querySelector<HTMLElement>('.ag-column-drop-cell')!;
        const button = pill.querySelector<HTMLElement>('.ag-column-drop-cell-menu-button')!;
        expect(pill).toHaveAttribute('title', 'Country details');
        expect(button).toHaveAttribute('title', 'Open menu');
        const user = userEvent.setup();
        await user.click(button);
        expect(getByRole(grid, 'menu')).toBeVisible();
        expect(button).toHaveAttribute('title', '');
        await user.unhover(button);
        await user.hover(button);
        expect(button).toHaveAttribute('title', '');
        await user.keyboard('{Escape}');
        expect(button).toHaveAttribute('title', 'Open menu');
        api.setGridOption('enableControlTooltips', false);
        expect(button).not.toHaveAttribute('title');
        api.setGridOption('enableControlTooltips', true);
        await user.click(button);
        expect(getByRole(grid, 'menu')).toBeVisible();
        expect(() => api.destroy()).not.toThrow();
    });
});
