import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test('Tab skips controls that reject focus when tabToNextCell returns false', async ({ page }) => {
    const { cell, grid } = await mountGrid(page, {
        enterprise: true,
        options: () => ({
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            tabToNextCell: () => false,
            statusBar: {
                statusPanels: [
                    {
                        statusPanel: class {
                            public getGui() {
                                const panel = document.createElement('div');
                                panel.innerHTML = `
                                    <fieldset disabled><button>Disabled</button></fieldset>
                                    <div inert><button>Inert</button></div>
                                    <button>Action</button>
                                `;
                                return panel;
                            }
                        },
                    },
                ],
            },
        }),
    });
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
