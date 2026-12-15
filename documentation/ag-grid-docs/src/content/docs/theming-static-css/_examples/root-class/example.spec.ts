import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const gridThemeRoot = page.locator('.ag-static-css-theme', { has: page.locator('.ag-root-wrapper') });
        await expect(gridThemeRoot).toHaveClass(/\bmy-theme\b/);
        await expect(page.locator('.ag-row-selected')).toHaveCount(3);

        await page.locator('.ag-header-cell[col-id="make"] .ag-header-cell-menu-button').click();
        const menu = page.locator('.ag-menu');
        await expect(menu).toBeVisible();
        await expect(gridThemeRoot.locator('.ag-menu')).toHaveCount(0);
        await expect(page.locator('.ag-static-css-theme', { has: menu })).toHaveClass(/\bmy-theme\b/);
    });
});
