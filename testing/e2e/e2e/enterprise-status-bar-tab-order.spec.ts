import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

async function mountStatusPanel(page: Page, html: string, shadowDom = false) {
    const mounted = await mountGrid(page, {
        enterprise: true,
        shadowDom,
        options: () => ({
            columnDefs: [{ field: 'name' }, { field: 'country' }],
            rowData: [{ name: 'Alice', country: 'UK' }],
            tabToNextCell: () => false,
            statusBar: {
                statusPanels: [
                    {
                        statusPanel: class {
                            public getGui() {
                                const panel = document.createElement('div');
                                panel.id = 'panel';
                                return panel;
                            }
                        },
                    },
                ],
            },
        }),
    });
    await mounted.grid.locator('#panel').evaluate((panel, content) => {
        panel.innerHTML = content;
    }, html);
    return mounted;
}

test('Tab skips controls that reject focus when tabToNextCell returns false', async ({ page }) => {
    const { cell, grid } = await mountStatusPanel(
        page,
        `
        <fieldset disabled><button>Disabled</button></fieldset>
        <div inert><button>Inert</button></div>
        <button>Action</button>
    `
    );
    await page.evaluate(() => document.body.append(document.createElement('input')));
    const action = grid.getByRole('button', { name: 'Action' });
    await cell(0, 'name').click();
    await page.keyboard.press('Tab');
    await expect(action).toBeFocused();

    await action.evaluate((button) => button.remove());
    await cell(0, 'name').click();
    await page.keyboard.press('Tab');
    await expect(page.locator('body > input')).toBeFocused();
});

for (const { action, shadowDom } of [
    { action: 'remove', shadowDom: false },
    { action: 'blur', shadowDom: true },
] as const) {
    test(`Tab continues when a status button calls ${action} on focus`, async ({ page }) => {
        const { cell, grid } = await mountStatusPanel(page, '<button>First</button><button>Second</button>', shadowDom);
        await grid.getByRole('button', { name: 'First' }).evaluate((button, method) => {
            button.onfocus = () => button[method]();
        }, action);

        await cell(0, 'name').click();
        await page.keyboard.press('Tab');
        await expect(grid.getByRole('button', { name: 'Second' })).toBeFocused();
    });
}

for (const attribute of ['disabled', 'inert']) {
    test(`Tab reaches the enabled radio when the checked radio is in a fieldset with ${attribute}`, async ({
        page,
    }) => {
        const { cell, grid, withApi } = await mountStatusPanel(
            page,
            `
            <fieldset ${attribute}><input type="radio" name="choice" checked></fieldset>
            <input type="radio" name="choice" aria-label="Available">
        `
        );
        await withApi((api) => api.setGridOption('pagination', true));

        await cell(0, 'name').click();
        await page.keyboard.press('Tab');
        await expect(grid.getByRole('radio', { name: 'Available' })).toBeFocused();
    });
}
