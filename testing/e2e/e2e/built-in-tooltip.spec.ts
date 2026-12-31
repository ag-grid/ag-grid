import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import type { IBuiltInTooltipParams } from 'ag-grid-community';

import { mountGrid } from '../src/mountGrid';

async function expectSideBarTooltips(page: Page, grid: Locator, side: 'left' | 'right') {
    for (const name of ['Columns', 'Filters']) {
        const button = grid.getByRole('tab', { name, exact: true });
        await button.hover();
        const tooltip = page.getByRole('tooltip');
        await expect(tooltip).toHaveText(`Configure ${name.toLowerCase()}`);
        await expect(async () => {
            const target = (await button.boundingBox())!;
            const popup = (await tooltip.boundingBox())!;
            if (side === 'left') {
                expect(popup.x + popup.width).toBeLessThan(target.x);
            } else {
                expect(popup.x).toBeGreaterThan(target.x + target.width);
            }
            expect(popup.y + popup.height / 2).toBeCloseTo(target.y + target.height / 2, 0);
        }).toPass();
    }
    await page.keyboard.press('Escape');
}

test('sidebar hints face the grid and allow moving between labelled and icon-only tabs', async ({ page }) => {
    const { grid, withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableControlTooltips: true,
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'One' }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columnsToolPanel',
                        toolPanel: 'agColumnsToolPanel',
                        tooltipDefault: 'Configure columns',
                    },
                    {
                        id: 'filters',
                        labelDefault: 'Filters',
                        labelKey: 'filters',
                        iconKey: 'filter',
                        toolPanel: 'agFiltersToolPanel',
                        tooltipDefault: 'Configure filters',
                    },
                ],
                defaultToolPanel: 'columns',
            },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    for (const iconOnly of [false, true]) {
        if (iconOnly) {
            await page.addStyleTag({ content: '.ag-side-button-label { display: none; }' });
        }
        await withApi((api) => api.setSideBarPosition('right'));
        await expectSideBarTooltips(page, grid, 'left');
        await withApi((api) => api.closeToolPanel());
        await withApi((api) => api.setSideBarPosition('left'));
        await expectSideBarTooltips(page, grid, 'right');
        await withApi((api) => api.openToolPanel('columns'));
    }
});

test('sidebar hints follow the visual side in RTL', async ({ page }) => {
    const { grid, withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableControlTooltips: true,
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'One' }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columnsToolPanel',
                        toolPanel: 'agColumnsToolPanel',
                        tooltipDefault: 'Configure columns',
                    },
                    {
                        id: 'filters',
                        labelDefault: 'Filters',
                        labelKey: 'filters',
                        iconKey: 'filter',
                        toolPanel: 'agFiltersToolPanel',
                        tooltipDefault: 'Configure filters',
                    },
                ],
                defaultToolPanel: 'columns',
            },
            enableRtl: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    await expectSideBarTooltips(page, grid, 'right');
    await withApi((api) => api.setSideBarPosition('left'));
    await expectSideBarTooltips(page, grid, 'left');
});

test('sidebar hints respect restored position, focus persistence and placement callbacks', async ({ page }) => {
    const { grid, withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableControlTooltips: true,
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'One' }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columnsToolPanel',
                        toolPanel: 'agColumnsToolPanel',
                        tooltipDefault: 'Configure columns',
                    },
                    {
                        id: 'filters',
                        labelDefault: 'Filters',
                        labelKey: 'filters',
                        iconKey: 'filter',
                        toolPanel: 'agFiltersToolPanel',
                        tooltipDefault: 'Configure filters',
                    },
                ],
                defaultToolPanel: 'columns',
            },
            initialState: { sideBar: { visible: true, position: 'left', openToolPanel: 'columns', toolPanels: {} } },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            tooltipPosition: () => undefined,
        }),
    });
    await expectSideBarTooltips(page, grid, 'right');
    const columns = grid.getByRole('tab', { name: 'Columns', exact: true });
    await page.keyboard.press('Tab');
    await columns.focus();
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toHaveText('Configure columns');
    const search = grid.getByRole('textbox', { name: 'Search columns' });
    const searchBounds = (await search.boundingBox())!;
    await search.hover({ position: { x: searchBounds.width - 4, y: searchBounds.height / 2 } });
    await expect(columns).toBeFocused();
    await expect(tooltip).toHaveText('Configure columns');
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await withApi((api) =>
        api.setGridOption('tooltipPosition', ({ control }) => (control === 'toolPanel' ? 'right-end' : undefined))
    );
    await columns.hover();
    await expect(tooltip).toHaveClass(/ag-tooltip-position-right-end/);
});

test('short control hints stay on one line at the right edge of the grid', async ({ page }) => {
    const { grid, headerCell } = await mountGrid(page, {
        enterprise: true,
        width: 650,
        options: () => ({
            enableControlTooltips: true,
            columnDefs: [{ field: 'athlete' }, { field: 'country' }],
            defaultColDef: { flex: 1 },
            rowData: [
                { athlete: 'One', country: 'UK' },
                { athlete: 'Two', country: 'US' },
            ],
            pagination: true,
            paginationPageSize: 1,
            paginationPageSizeSelector: false,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    for (const control of [
        grid.getByRole('button', { name: 'Go to last page', exact: true }),
        headerCell('country').locator('.ag-header-cell-menu-button'),
    ]) {
        await control.hover();
        const tooltip = page.getByRole('tooltip');
        await expect(tooltip).toBeVisible();
        await expect(async () => {
            const lines = await tooltip.evaluate((element) => {
                const range = document.createRange();
                range.selectNodeContents(element);
                return new Set(Array.from(range.getClientRects(), (rect) => rect.top)).size;
            });
            expect(lines).toBe(1);
            const popup = (await tooltip.boundingBox())!;
            const bounds = (await grid.boundingBox())!;
            expect(popup.x).toBeGreaterThanOrEqual(bounds.x);
            expect(popup.x + popup.width).toBeLessThanOrEqual(bounds.x + bounds.width);
        }).toPass({ timeout: 3000 });
        await page.keyboard.press('Escape');
    }
});

test('Advanced Filter add buttons open their picker without an action hint', async ({ page }) => {
    const { grid, withApi } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableControlTooltips: true,
            columnDefs: [{ field: 'country', filter: true }],
            rowData: [{ country: 'UK' }],
            enableAdvancedFilter: true,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    await withApi((api) => {
        api.setAdvancedFilterModel({
            filterType: 'join',
            type: 'AND',
            conditions: [{ filterType: 'text', colId: 'country', type: 'equals', filter: 'UK' }],
        });
        api.showAdvancedFilterBuilder();
    });
    const buttons = grid.getByRole('combobox', { name: 'Add Filter or Group', exact: true });
    await expect(buttons).toHaveCount(2);
    for (const button of await buttons.all()) {
        await button.hover();
        await button.click();
        await expect(grid.getByRole('option', { name: 'Add Filter', exact: true })).toBeVisible();
        await expect(page.getByRole('tooltip')).toHaveCount(0);
        await page.keyboard.press('Escape');
    }
});

test('dialog Close retains focus without an action hint', async ({ page }) => {
    const { withApi, headerCell } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableControlTooltips: true,
            columnDefs: [{ field: 'athlete', headerNameEditable: true }],
            rowData: [{ athlete: 'Michael Phelps' }],
            columnHeaderEdit: { applyMode: 'deferred' },
        }),
    });
    await withApi((api) => api.showColumnMenu('athlete'));
    await page.getByRole('menuitem', { name: 'Edit Column Name' }).click();
    const input = page.getByRole('textbox', { name: 'Column Name Editor' });
    await expect(input).toBeFocused();
    await input.fill('Competitor');
    const close = page.getByRole('button', { name: 'Close', exact: true });
    await close.focus();
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await expect(close).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(input).toHaveCount(0);
    await expect(headerCell('athlete')).toContainText('Athlete');
});

for (const focused of [false, true]) {
    test(`direct entry to a nested header control, handover and Escape (header focused: ${focused})`, async ({
        page,
    }) => {
        const { headerCell } = await mountGrid(page, {
            enterprise: true,
            options: () => ({
                enableControlTooltips: true,
                columnDefs: [{ field: 'value', headerTooltip: 'Column description', width: 350 }],
                rowData: [{ value: 'One' }],
                tooltipTrigger: 'hoverOrFocus',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            }),
        });
        const header = headerCell('value');
        const tooltip = page.getByRole('tooltip');
        if (focused) {
            await header.focus();
            await expect(tooltip).toHaveText('Column description');
        }
        await page.mouse.move(500, 250);
        await header.locator('.ag-header-cell-menu-button').hover();
        await expect(tooltip).toHaveCount(1);
        await expect(tooltip).toHaveText('Open column menu');
        await header.locator('.ag-header-cell-text').hover();
        await expect(tooltip).toHaveCount(1);
        await expect(tooltip).toHaveText('Column description');
        await page.keyboard.press('Escape');
        await expect(tooltip).toHaveCount(0);
        await page.mouse.move(500, 250);
        await header.locator('.ag-header-cell-menu-button').hover();
        await expect(tooltip).toHaveText('Open column menu');
        await page.keyboard.press('Escape');
        await expect(tooltip).toHaveCount(0);
    });
}

for (const horizontal of [false, true]) {
    test(`a drop zone chip can be clicked while its column tooltip shows (horizontal: ${horizontal})`, async ({
        page,
    }) => {
        const { grid, withApi } = await mountGrid(page, {
            enterprise: true,
            options: () => ({
                columnDefs: [{ field: 'country', rowGroup: true, headerTooltip: 'Country details' }],
                rowData: [{ country: 'Ireland' }],
                rowGroupPanelShow: 'always',
                sideBar: 'columns',
                tooltipShowDelay: 0,
            }),
        });
        const label = grid.locator(
            `.ag-column-drop-${horizontal ? 'horizontal' : 'vertical'}.ag-column-drop-rowgroup .ag-column-drop-cell-text`
        );
        await label.hover();
        await expect(page.getByRole('tooltip')).toHaveText('Country details');

        // Pressed where the pointer already is, so a tooltip covering the chip would take the click.
        await page.mouse.down();
        await page.mouse.up();
        await expect
            .poll(() => withApi((api) => api.getColumnState().find((state) => state.colId === 'country')?.sort))
            .toBe('asc');
    });
}

for (const horizontal of [false, true]) {
    test(`pill menu hints hand over from text and stay hidden over the menu (horizontal: ${horizontal})`, async ({
        page,
    }) => {
        const { grid } = await mountGrid(page, {
            enterprise: true,
            options: () => ({
                columnDefs: [{ field: 'country', rowGroup: true, headerTooltip: 'Country details' }],
                rowData: [{ country: 'Ireland' }],
                rowGroupPanelShow: 'always',
                sideBar: 'columns',
                enableControlTooltips: true,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            }),
        });
        const pill = grid.locator(
            `.ag-column-drop-${horizontal ? 'horizontal' : 'vertical'}.ag-column-drop-rowgroup .ag-column-drop-cell`
        );
        const button = pill.locator('.ag-column-drop-cell-menu-button');
        const label = pill.locator('.ag-column-drop-cell-text');
        const tooltip = page.getByRole('tooltip');

        // Direct entry must choose the nested hint even when the pill has its own text tooltip.
        await button.hover();
        await expect(tooltip).toHaveText('Open menu');
        const source = (await button.boundingBox())!;
        const popup = (await tooltip.boundingBox())!;
        expect(popup.x + popup.width / 2).toBeGreaterThanOrEqual(source.x);
        expect(popup.x + popup.width / 2).toBeLessThanOrEqual(source.x + source.width);
        await label.hover();
        await expect(tooltip).toHaveText('Country details');
        await button.hover();
        await expect(tooltip).toHaveText('Open menu');

        await button.click();
        await expect(grid.getByRole('menu')).toBeVisible();
        await expect(tooltip).toHaveCount(0);
        await page.mouse.move(10, 490);
        await button.hover();
        // The pill's ordinary text tooltip remains independent and consumes the first Escape.
        await expect(tooltip).toHaveText('Country details');
        await page.keyboard.press('Escape');
        await expect(tooltip).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(grid.getByRole('menu')).toHaveCount(0);
        await expect(tooltip).toHaveCount(0);

        await page.mouse.move(10, 490);
        await button.hover();
        await expect(tooltip).toHaveText('Open menu');
        await page.keyboard.press('Escape');
        await page.mouse.move(10, 490);
        await pill.focus();
        await page.keyboard.press('Alt+ArrowDown');
        await expect(grid.getByRole('menu')).toBeVisible();
        await button.hover();
        await expect(tooltip).toHaveText('Country details');
    });
}

for (const custom of [false, true]) {
    test(`${custom ? 'custom' : 'default'} built-in tooltips stay target-anchored with arrows despite pointer tracking`, async ({
        page,
    }) => {
        const { grid, withApi } = await mountGrid(page, {
            options: () => ({
                enableControlTooltips: true,
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'One' }, { value: 'Two' }],
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: false,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
                tooltipMouseTrack: true,
                tooltipAnchor: 'pointer',
                popupParent: document.body,
            }),
        });
        if (custom) {
            await withApi((api) =>
                api.setGridOption(
                    'builtInTooltipComponent',
                    class {
                        private readonly gui = document.createElement('div');
                        init(params: IBuiltInTooltipParams): void {
                            this.gui.textContent = params.text;
                        }
                        getGui(): HTMLElement {
                            return this.gui;
                        }
                    }
                )
            );
        }
        const next = grid.getByRole('button', { name: 'Go to next page' });
        const tooltip = page.getByRole('tooltip');
        await next.hover({ position: { x: 2, y: 2 } });
        await expect(tooltip).toHaveText('Go to next page');
        const arrow = await tooltip.evaluate((element) => {
            const style = getComputedStyle(element, '::after');
            return { content: style.content, width: parseFloat(style.width), height: parseFloat(style.height) };
        });
        expect(arrow.content).not.toBe('none');
        expect(arrow.width).toBeGreaterThan(0);
        expect(arrow.height).toBeGreaterThan(0);
        const expectAboveTarget = async () => {
            await expect(async () => {
                const source = (await next.boundingBox())!;
                const popup = (await tooltip.boundingBox())!;
                expect(popup.y + popup.height).toBeLessThan(source.y);
                expect(popup.x + popup.width / 2).toBeCloseTo(source.x + source.width / 2, 0);
            }).toPass();
        };
        await expectAboveTarget();
        const source = (await next.boundingBox())!;
        await next.hover({ position: { x: source.width - 2, y: source.height - 2 } });
        await expectAboveTarget();

        await page.mouse.move(500, 250);
        await expect(tooltip).toHaveCount(0);
        await withApi((api) =>
            api.setGridOption('tooltipPosition', ({ control }) => (control === 'nextPage' ? 'bottom' : undefined))
        );
        await next.hover();
        await expect(tooltip).toHaveText('Go to next page');
        await expect(async () => {
            const source = (await next.boundingBox())!;
            const popup = (await tooltip.boundingBox())!;
            expect(popup.y).toBeGreaterThan(source.y + source.height);
        }).toPass();
    });
}

test('automatic floating filter previews follow truncation and edits independently of control hints', async ({
    page,
}) => {
    const { grid } = await mountGrid(page, {
        options: () => ({
            tooltipShowMode: 'auto',
            columnDefs: [{ field: 'value', filter: 'agTextColumnFilter', floatingFilter: true, width: 180 }],
            rowData: [{ value: 'A long filter value that cannot fit in the floating filter input' }],
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
        }),
    });
    const input = grid.locator('.ag-floating-filter-input input');
    const tooltip = page.getByRole('tooltip');
    const value = 'A long filter value that cannot fit in the floating filter input';
    await input.fill(value);
    expect(await input.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    await input.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(input).toBeFocused();
    await expect(tooltip).toHaveText(value);

    await input.fill('A');
    expect(await input.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false);
    await expect(tooltip).toHaveCount(0);
    await page.clock.install();
    await input.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(input).toBeFocused();
    await page.clock.runFor(1);
    await expect(tooltip).toHaveCount(0);
});

test('control hints distinguish keyboard focus from clicks and reopen only after re-entry or new focus', async ({
    page,
}) => {
    const { grid, cell, withApi } = await mountGrid(page, {
        options: () => ({
            columnDefs: [{ field: 'value', tooltip: true }],
            rowData: Array.from({ length: 8 }, (_, i) => ({ value: `Row ${i}` })),
            pagination: true,
            paginationPageSize: 1,
            paginationPageSizeSelector: false,
            enableControlTooltips: true,
            tooltipTrigger: 'hoverOrFocus',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    const next = grid.getByRole('button', { name: 'Go to next page', exact: true });
    const last = grid.getByRole('button', { name: 'Go to last page', exact: true });
    const tooltip = page.getByRole('tooltip');
    await next.hover();
    await expect(tooltip).toHaveText('Go to next page');
    await next.click();
    await expect(next).toBeFocused();
    await expect(tooltip).toHaveCount(0);
    await page.clock.install();
    await page.clock.runFor(1000);
    await expect(tooltip).toHaveCount(0);

    await page.mouse.move(700, 250);
    await page.clock.runFor(1000);
    await expect(next).toBeFocused();
    await expect(tooltip).toHaveCount(0);
    await next.hover();
    await expect(tooltip).toHaveText('Go to next page');
    await next.click();
    await expect(tooltip).toHaveCount(0);

    await page.keyboard.press('Tab');
    await expect(last).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(next).toBeFocused();
    await expect(next).toHaveJSProperty('tabIndex', 0);
    expect(await next.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
    await expect(tooltip).toHaveText('Go to next page');
    await page.mouse.move(700, 250);
    await page.clock.runFor(1000);
    await expect(tooltip).toHaveText('Go to next page');

    await page.keyboard.press('Enter');
    await expect(next).toBeFocused();
    await page.clock.runFor(1000);
    await expect(tooltip).toHaveCount(0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(next).toBeFocused();
    await expect(tooltip).toHaveText('Go to next page');

    await withApi((api) => api.paginationGoToFirstPage());
    await cell(0, 'value').click();
    await expect(tooltip).toHaveText('Row 0');
    await page.mouse.move(700, 250);
    await page.clock.runFor(1000);
    await expect(cell(0, 'value')).toBeFocused();
    await expect(tooltip).toHaveText('Row 0');
});

test('a hovered select-all tooltip closes after shrinking away from the pointer', async ({ page }) => {
    const { grid, withApi } = await mountGrid(page, {
        css: '#myGrid { margin: 150px 0 0 250px; }',
        options: () => ({
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'One' }, { value: 'Two' }],
            rowSelection: { mode: 'multiRow' },
            enableControlTooltips: true,
            popupParent: document.body,
            tooltipPosition: 'top',
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
    });
    const source = grid.locator('.ag-header-select-all');
    const checkbox = source.locator('input');
    const tooltip = page.getByRole('tooltip');
    await source.hover();
    await expect(tooltip).toHaveText('Select all rows');
    const shortBounds = (await tooltip.boundingBox())!;
    await withApi((api) => api.selectAll());
    await expect(checkbox).toBeChecked();
    await expect(tooltip).toHaveText('Deselect all rows');
    const longBounds = (await tooltip.boundingBox())!;
    const point = { x: longBounds.x + longBounds.width - 3, y: longBounds.y + longBounds.height / 2 };
    expect(point.x).toBeGreaterThan(shortBounds.x + shortBounds.width);
    await page.mouse.move(point.x, point.y, { steps: 5 });
    expect(await tooltip.evaluate((element) => element.matches(':hover'))).toBe(true);
    await expect(checkbox).not.toBeFocused();

    await page.clock.install();
    await withApi((api) => api.deselectAll());
    await page.clock.runFor(1);
    await expect(tooltip).toHaveText('Select all rows');
    await expect(checkbox).not.toBeChecked();
    await page.mouse.move(point.x + 100, point.y);
    await page.clock.runFor(1000);
    await expect(tooltip).toHaveCount(0);
});

test('clicking a control cancels a pending hover hint until pointer re-entry', async ({ page }) => {
    const { grid } = await mountGrid(page, {
        options: () => ({
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'One' }, { value: 'Two' }, { value: 'Three' }],
            pagination: true,
            paginationPageSize: 1,
            paginationPageSizeSelector: false,
            enableControlTooltips: true,
            tooltipShowDelay: 500,
            tooltipSwitchShowDelay: 0,
        }),
    });
    await page.clock.install();
    const next = grid.getByRole('button', { name: 'Go to next page', exact: true });
    const tooltip = page.getByRole('tooltip');
    await next.hover();
    await page.clock.runFor(100);
    await expect(tooltip).toHaveCount(0);
    await next.click();
    await page.clock.runFor(1000);
    await expect(next).toBeFocused();
    await expect(tooltip).toHaveCount(0);
    await page.mouse.move(700, 250);
    await next.hover();
    await page.clock.runFor(500);
    await expect(tooltip).toHaveText('Go to next page');
});
