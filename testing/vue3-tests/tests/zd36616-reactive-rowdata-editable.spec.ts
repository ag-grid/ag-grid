import { expect, test } from '@playwright/test';

test('reactive rowdata', async ({ page }) => {
    test.setTimeout(5_000);

    await page.goto('/zd36616');

    await expect(page.getByRole('gridcell')).toHaveText('2');
    await expect(page.getByLabel('value')).toHaveText('2');

    await page.getByRole('gridcell').dblclick();

    await expect(page.getByLabel('Input Editor')).toBeVisible();
    await expect(page.getByLabel('Input Editor')).toBeEditable();
    await page.getByLabel('Input Editor').fill('10');
    await page.getByLabel('Input Editor').press('Enter');

    await expect(page.getByRole('gridcell')).toHaveText('10');
    await expect(page.getByLabel('value')).toHaveText('10');
});
