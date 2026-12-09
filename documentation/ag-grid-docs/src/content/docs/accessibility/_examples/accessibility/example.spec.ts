import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Names the grid and exposes the full row count', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const grid = page.locator('[role="grid"]').first();
        await expect(grid).toHaveAttribute('aria-label', 'Olympic medal winners');
        // 8,618 data rows plus the header row, although only the rows in view are rendered.
        await expect(grid).toHaveAttribute('aria-rowcount', '8619');
    });

    test.eachFramework('Header tooltip opens on keyboard focus and Escape closes it', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const tooltip = page.locator('.ag-tooltip:not(.ag-tooltip-hiding)');
        const header = agIdFor.headerCell('total');

        await header.focus();
        await expect(header).toBeFocused();
        await expect(tooltip).toContainText('Gold, silver and bronze medals combined');

        await page.keyboard.press('Escape');
        await expect(tooltip).toHaveCount(0);
        await expect(header).toBeFocused();
    });

    test.eachFramework('Cell tooltip opens on keyboard focus and Escape closes it', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const tooltip = page.locator('.ag-tooltip:not(.ag-tooltip-hiding)');
        // Second record in olympic-winners.json: Michael Phelps, 2004, 6 gold, 0 silver, 2 bronze.
        const cell = agIdFor.cell('1', 'total');

        await cell.focus();
        await expect(cell).toBeFocused();
        await expect(tooltip).toContainText('Gold 6, silver 0, bronze 2');

        await page.keyboard.press('Escape');
        await expect(tooltip).toHaveCount(0);
        await expect(cell).toBeFocused();
    });

    test.eachFramework('Selecting a row with its checkbox sets aria-selected', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const row = agIdFor.rowNode('0').first();
        await expect(row).toHaveAttribute('aria-selected', 'false');

        await agIdFor.cell('0', 'ag-Grid-SelectionColumn').locator('input[type="checkbox"]').click();
        await expect(row).toHaveAttribute('aria-selected', 'true');
    });
});
