import { expect, test } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

test.describe('read-only floating filter input', () => {
    test('Enter on the cell focuses a summary wider than the input with the caret at its start', async ({ page }) => {
        const { withApi } = await mountGrid(page, {
            options: () => ({
                columnDefs: [
                    {
                        field: 'athlete',
                        width: 150,
                        filter: 'agTextColumnFilter',
                        floatingFilter: true,
                        filterParams: { readOnly: true },
                    },
                ],
                rowData: [{ athlete: 'Michael Phelps' }],
                initialState: {
                    filter: {
                        filterModel: {
                            athlete: { filterType: 'text', type: 'contains', filter: 'a much longer value than fits' },
                        },
                    },
                },
            }),
        });
        const input = page.locator('.ag-floating-filter input');
        await expect(input).toHaveValue(/longer value/);
        expect(await input.evaluate((el: HTMLInputElement) => el.scrollWidth > el.clientWidth)).toBe(true);

        await withApi((api) => api.setFocusedHeader('athlete', true));
        await page.keyboard.press('Enter');

        await expect(input).toBeFocused();
        expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 0]);
    });
});
