import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { mountGrid } from '../src/mountGrid';

const openLongList = async (page: Page, rowIndex = 0) => {
    const { cell } = await mountGrid(page, {
        options: () => ({
            columnDefs: [
                {
                    field: 'country',
                    editable: true,
                    cellEditor: 'agSelectCellEditor',
                    cellEditorParams: {
                        values: Array.from({ length: 26 }, (_, i) => `${String.fromCharCode(65 + i)} country`),
                        valueListMaxHeight: 150,
                    },
                },
            ],
            rowData: [{ country: 'A country' }, { country: 'M country' }],
        }),
    });
    await cell(rowIndex, 'country').dblclick();
    await page.keyboard.press('Enter');
    return page.locator('.ag-list-item.ag-active-item');
};

const movePointerOver = async (page: Page, target: Locator, steps = 3) => {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps });
};

test.describe('select list under a still pointer', () => {
    test('keeps selection separate from keyboard focus and commits the clicked option', async ({ page }) => {
        const highlighted = await openLongList(page, 1);
        const selected = page.locator('.ag-list-item[aria-selected="true"]');
        await expect(selected).toHaveText('M country');
        await page.keyboard.press('ArrowUp');
        await expect(highlighted).toHaveText('L country');
        await expect(selected).toHaveText('M country');

        const other = page.getByRole('option', { name: 'K country', exact: true });
        await other.hover();
        await expect(highlighted).toHaveText('L country');
        await expect(other).toHaveAttribute('aria-selected', 'false');
        await other.click();
        await expect(page.locator('.ag-row[row-index="1"] .ag-cell[col-id="country"]')).toHaveText('K country');
    });

    test('rich select keeps keyboard focus when the pointer leaves and commits with Tab', async ({ page }) => {
        const { cell } = await mountGrid(page, {
            enterprise: true,
            options: () => ({
                columnDefs: [
                    {
                        field: 'colour',
                        editable: true,
                        cellEditor: 'agRichSelectCellEditor',
                        cellEditorParams: { values: ['Blue', 'Green', 'Violet'] },
                    },
                ],
                rowData: [{ colour: 'Violet' }],
            }),
        });
        await cell(0, 'colour').dblclick();
        const highlighted = page.locator('.ag-rich-select-row-highlighted');
        await expect(highlighted).toHaveText('Violet');
        await page.keyboard.press('ArrowUp');
        await expect(highlighted).toHaveText('Green');
        await page.getByRole('option', { name: 'Blue', exact: true }).hover();
        await page.mouse.move(750, 400);
        await expect(highlighted).toHaveText('Green');
        await expect(page.getByRole('option', { selected: true })).toHaveText('Violet');
        await page.keyboard.press('Tab');
        await expect(cell(0, 'colour')).toHaveText('Green');
    });

    test('keeps the option reached by typing when the list scrolls', async ({ page }) => {
        const highlighted = await openLongList(page);
        await expect(highlighted).toHaveText('A country');

        await movePointerOver(page, page.locator('.ag-list-item').nth(2));
        await expect(highlighted).toHaveText('A country');

        await page.keyboard.press('z');
        await expect(highlighted).toHaveText('Z country');

        // The window in which the browser would report a hover for the scrolled list.
        await page.waitForTimeout(300);
        await expect(highlighted).toHaveText('Z country');

        await page.keyboard.press('Enter');
        await expect(page.locator('.ag-row[row-index="0"] .ag-cell[col-id="country"]')).toHaveText('Z country');
    });

    test('continues keyboard navigation from the typed option after pointer movement', async ({ page }) => {
        const highlighted = await openLongList(page);
        await movePointerOver(page, page.locator('.ag-list-item').nth(2));

        await page.keyboard.press('z');
        await expect(highlighted).toHaveText('Z country');

        await movePointerOver(page, page.locator('.ag-list-item').nth(24), 1);
        await expect(highlighted).toHaveText('Z country');
        await page.keyboard.press('ArrowUp');
        await expect(highlighted).toHaveText('Y country');
    });

    test('keeps the current value highlighted when the list opens', async ({ page }) => {
        // A value below the first screen of options, so opening the list scrolls it under the pointer.
        const highlighted = await openLongList(page, 1);
        await movePointerOver(page, page.locator('.ag-list-item', { hasText: 'L country' }));
        await expect(highlighted).toHaveText('M country');

        await page.keyboard.press('Escape');
        await page.keyboard.press('Enter');

        // The window in which the browser would report a hover for the opened list.
        await page.waitForTimeout(300);
        await expect(highlighted).toHaveText('M country');
    });
});
