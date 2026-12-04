import { expect, test } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework(
        'the copy restored from the initial state shows the duplicate icon and its source values',
        async ({ agIdFor }) => {
            const copyHeader = agIdFor.headerCell('revenueCopy');
            await expect(copyHeader).toContainText('Revenue');
            await expect(copyHeader.locator('.ag-duplicate-column-icon')).toBeVisible();
            await expect(agIdFor.headerCell('revenue').locator('.ag-duplicate-column-icon')).toHaveCount(0);
            await expect(agIdFor.cell('0', 'revenueCopy')).toContainText('142000');
        }
    );

    test.eachFramework('Duplicate Column adds a copy and Remove Column removes it', async ({ agIdFor, page }) => {
        const costHeader = agIdFor.headerCell('cost');
        await costHeader.hover();
        await costHeader.locator('.ag-header-cell-menu-button').click();
        await page.getByRole('menuitem', { name: 'Duplicate Column' }).click();

        const copyHeader = agIdFor.headerCell('duplicate_1');
        await expect(copyHeader).toContainText('Cost');
        await expect(agIdFor.cell('0', 'duplicate_1')).toContainText('96000');

        await copyHeader.hover();
        await copyHeader.locator('.ag-header-cell-menu-button').click();
        await page.getByRole('menuitem', { name: 'Remove Column' }).click();
        await expect(copyHeader).toHaveCount(0);
        await expect(agIdFor.headerCell('cost')).toBeVisible();
    });

    test.eachFramework('Restore State brings back the copies saved with Save State', async ({ agIdFor, page }) => {
        await page.getByRole('button', { name: 'Save State' }).click();

        const copyHeader = agIdFor.headerCell('revenueCopy');
        await copyHeader.hover();
        await copyHeader.locator('.ag-header-cell-menu-button').click();
        await page.getByRole('menuitem', { name: 'Remove Column' }).click();
        await expect(copyHeader).toHaveCount(0);

        await page.getByRole('button', { name: 'Restore State' }).click();
        await expect(copyHeader).toContainText('Revenue');
        await expect(agIdFor.cell('0', 'revenueCopy')).toContainText('142000');
    });
});
