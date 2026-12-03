import { clickHeaderToSort, ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';
import type { Locator, Page } from 'playwright/test';

async function getWidth(header: Locator): Promise<number> {
    return (await header.boundingBox())?.width ?? 0;
}

async function widenColumn(page: Page, header: Locator): Promise<void> {
    const handle = header.locator('.ag-header-cell-resize').first();
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
}

test.agExample(import.meta, () => {
    test.eachFramework('The extra column is added and removed', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        await expect(agIdFor.headerCell('age')).toHaveCount(0);
        await expect(agIdFor.cell('0', 'cityCol')).toContainText('London');

        await page.getByRole('button', { name: 'Add Extra Column' }).click();
        await expect(agIdFor.headerCell('age')).toHaveCount(1);
        await expect(agIdFor.cell('0', 'cityCol')).toContainText('London');

        await page.getByRole('button', { name: 'Remove Extra Column' }).click();
        await expect(agIdFor.headerCell('age')).toHaveCount(0);
    });

    test.eachFramework(
        'Columns matched by definition object, colId and field keep their sort across updates',
        async ({ page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);

            for (const name of ['Same Definition Object', 'Matched by colId', 'Matched by field']) {
                const header = page.getByRole('columnheader', { name });
                await clickHeaderToSort(header);
                await expect(header).toHaveAttribute('aria-sort', 'ascending');

                await page.getByRole('button', { name: 'Add Extra Column' }).click();
                await expect(page.getByRole('columnheader', { name: 'Extra Column' })).toHaveCount(1);
                await page.getByRole('button', { name: 'Remove Extra Column' }).click();
                await expect(page.getByRole('columnheader', { name: 'Extra Column' })).toHaveCount(0);

                await expect(header).toHaveAttribute('aria-sort', 'ascending');
            }
        }
    );

    test.eachFramework('A matched column keeps its width and the new colId column resets it', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const matched = page.getByRole('columnheader', { name: 'Matched by field' });
        const resets = page.getByRole('columnheader', { name: 'New colId Each Time' });
        const matchedBefore = await getWidth(matched);
        const resetsBefore = await getWidth(resets);

        await widenColumn(page, matched);
        await widenColumn(page, resets);
        const matchedWidened = await getWidth(matched);
        expect(matchedWidened).toBeGreaterThan(matchedBefore);
        expect(await getWidth(resets)).toBeGreaterThan(resetsBefore);

        await page.getByRole('button', { name: 'Add Extra Column' }).click();
        await expect(page.getByRole('columnheader', { name: 'Extra Column' })).toHaveCount(1);
        expect(await getWidth(matched)).toBeCloseTo(matchedWidened, 0);
        expect(await getWidth(resets)).toBeCloseTo(resetsBefore, 0);
    });

    test.eachFramework('The column given a new colId each time loses its sort on every update', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const header = page.getByRole('columnheader', { name: 'New colId Each Time' });
        await clickHeaderToSort(header);
        await expect(header).toHaveAttribute('aria-sort', 'ascending');

        await page.getByRole('button', { name: 'Add Extra Column' }).click();
        await expect(page.getByRole('columnheader', { name: 'Extra Column' })).toHaveCount(1);
        await expect(header).not.toHaveAttribute('aria-sort', 'ascending');
    });
});
