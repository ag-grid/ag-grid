import { expect, test } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('a field is aggregated by two functions in separate columns', async ({ agIdFor }) => {
        const usRowId = 'row-group-country-United States';

        await expect(agIdFor.headerCell('gold')).toContainText('max(Gold)');
        await expect(agIdFor.headerCell('goldCopy')).toContainText('min(Gold)');
        await expect(agIdFor.cell(usRowId, 'gold')).toHaveText('8');
        await expect(agIdFor.cell(usRowId, 'goldCopy')).toHaveText('0');
    });

    test.eachFramework('Duplicate Column adds a copy that can use another function', async ({ agIdFor, page }) => {
        const silverHeader = agIdFor.headerCell('silver');
        await silverHeader.hover();
        await silverHeader.locator('.ag-header-cell-menu-button').click();
        await page.getByRole('menuitem', { name: 'Duplicate Column' }).click();

        await expect(agIdFor.headerCell('duplicate_1')).toContainText('Silver');
    });

    test.eachFramework('Reset to Initial State restores the initial state', async ({ agIdFor, page }) => {
        await page.getByRole('button', { name: 'Clear Aggregations and Duplicates' }).click();
        await expect(agIdFor.headerCell('goldCopy')).toHaveCount(0);

        await page.getByRole('button', { name: 'Reset to Initial State' }).click();

        await expect(agIdFor.headerCell('gold')).toContainText('max(Gold)');
        await expect(agIdFor.headerCell('goldCopy')).toContainText('min(Gold)');
        await expect(agIdFor.cell('row-group-country-United States', 'goldCopy')).toHaveText('0');
    });

    test.eachFramework(
        'Clear Aggregations and Duplicates returns to the column definitions',
        async ({ agIdFor, page }) => {
            await expect(agIdFor.headerCell('goldCopy')).toBeVisible();

            await page.getByRole('button', { name: 'Clear Aggregations and Duplicates' }).click();

            await expect(agIdFor.headerCell('goldCopy')).toHaveCount(0);
            await expect(agIdFor.headerCell('gold')).toHaveText('Gold');

            const goldHeader = agIdFor.headerCell('gold');
            await goldHeader.hover();
            await goldHeader.locator('.ag-header-cell-menu-button').click();
            await page.getByRole('menuitem', { name: 'Duplicate Column' }).click();
            await expect(agIdFor.headerCell('duplicate_1')).toContainText('Gold');
        }
    );
});
