import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

async function mountPanelGrid(page: Page, enableRtl = false) {
    await page.evaluate((rtl) => (window.toolPanelTestRtl = rtl), enableRtl);
    const mounted = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            enableRtl: window.toolPanelTestRtl,
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'custom',
                        labelKey: 'customPanel',
                        labelDefault: 'Custom panel',
                        iconKey: 'columns',
                        toolPanel: class {
                            private readonly gui = document.createElement('input');

                            public getGui() {
                                this.gui.setAttribute('aria-label', 'Panel value');
                                return this.gui;
                            }
                        },
                    },
                ],
                defaultToolPanel: 'custom',
            },
        }),
    });
    await page.evaluate(() => {
        const before = document.createElement('input');
        before.id = 'before-grid';
        before.setAttribute('aria-label', 'Before grid');
        document.querySelector('#myGrid')!.before(before);
        const after = document.createElement('input');
        after.id = 'after-grid';
        after.setAttribute('aria-label', 'After grid');
        document.querySelector('#myGrid')!.after(after);
    });
    return mounted;
}

for (const enableRtl of [false, true]) {
    for (const position of ['left', 'right'] as const) {
        test(`Tab follows the physical sidebar position in both directions (${position}, RTL ${enableRtl})`, async ({
            page,
        }) => {
            const { grid, cell, headerCell } = await mountPanelGrid(page, enableRtl);
            await page.evaluate((side) => window.gridApi.setSideBarPosition(side), position);
            const splitter = grid.getByRole('separator', { name: 'Resize Custom panel panel', exact: true });
            const input = grid.getByRole('textbox', { name: 'Panel value' });
            const button = grid.getByRole('tab', { name: 'Custom panel', exact: true });
            const body = [headerCell('name'), cell(0, 'name')];
            const physicalLeft = (position === 'left') !== enableRtl;
            const order = physicalLeft ? [button, input, splitter, ...body] : [...body, splitter, input, button];

            await page.locator('#before-grid').focus();
            for (const target of [...order, page.locator('#after-grid')]) {
                await page.keyboard.press('Tab');
                await expect(target).toBeFocused();
            }
            for (const target of [...order].reverse().concat(page.locator('#before-grid'))) {
                await page.keyboard.press('Shift+Tab');
                await expect(target).toBeFocused();
            }

            await page.evaluate(() => window.gridApi.closeToolPanel());
            const closedOrder = physicalLeft ? [button, ...body] : [...body, button];
            for (const target of [...closedOrder, page.locator('#after-grid')]) {
                await page.keyboard.press('Tab');
                await expect(target).toBeFocused();
            }
            await expect(splitter).toBeHidden();
        });
    }
}

test('Shift+Tab enters the left sidebar without skipping the splitter when tabToNextCell returns false', async ({
    page,
}) => {
    const { grid, cell, withApi } = await mountPanelGrid(page);
    await withApi((api) => {
        api.setSideBarPosition('left');
        api.setGridOption('tabToNextCell', () => false);
    });
    await cell(0, 'name').click();
    await page.keyboard.press('Shift+Tab');
    await expect(grid.getByRole('separator', { name: 'Resize Custom panel panel', exact: true })).toBeFocused();
});

test('changing sidebar position preserves splitter focus and updates its neighbours', async ({ page }) => {
    const { grid, headerCell } = await mountPanelGrid(page);
    const splitter = grid.getByRole('separator', { name: 'Resize Custom panel panel', exact: true });
    await splitter.focus();
    await page.evaluate(() => window.gridApi.setSideBarPosition('left'));
    await expect(splitter).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(headerCell('name')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(splitter).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(grid.getByRole('textbox', { name: 'Panel value' })).toBeFocused();
});

test('Shift+Tab from the first cell reaches the left splitter when headers and side buttons are hidden', async ({
    page,
}) => {
    const { grid, cell } = await mountPanelGrid(page);
    await page.evaluate(() => {
        window.gridApi.setGridOption('headerHeight', 0);
        window.gridApi.setGridOption('sideBar', {
            ...window.gridApi.getSideBar(),
            position: 'left',
            hideButtons: true,
        });
    });
    await cell(0, 'name').click();
    await page.keyboard.press('Shift+Tab');
    await expect(grid.getByRole('separator', { name: 'Resize Custom panel panel', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cell(0, 'name')).toBeFocused();
});
