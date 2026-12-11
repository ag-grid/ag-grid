import { expect, test } from '@playwright/test';

test('an own __proto__ key in row data stays a key and does not become the row prototype', async ({ page }) => {
    await page.goto('/ag-19343');

    const cells = page.getByRole('gridcell');
    await expect(cells).toHaveText(['row', 'none', 'true']);
});
