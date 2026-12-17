import { ensureGridReady, expect, test, waitForGridContent, waitForRowAnimations } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Full Name valueGetter combines first and last name', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        await expect(agIdFor.cell('0', 'firstName')).toContainText('Mair');
        await expect(agIdFor.cell('0', 'lastName')).toContainText('Inworth');
        await expect(agIdFor.cell('0', 'fullName')).toContainText('Mair Inworth');
        await expect(agIdFor.cell('0', 'age')).toContainText('23');
        await expect(agIdFor.cell('0', 'company')).toContainText('Rhyzio');
    });

    test.eachFramework('Sorting by age reorders the rows', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        // Ferrell Towhey (data index 9) has the unique maximum age of 40.
        const ferrell = agIdFor.rowNode('9');
        await agIdFor.headerCell('age').click();
        await waitForRowAnimations(page);
        await expect(ferrell).not.toHaveAttribute('row-index', '0');
        await agIdFor.headerCell('age').click();
        await waitForRowAnimations(page);
        await expect(ferrell).toHaveAttribute('row-index', '0');
    });

    test.eachFramework('Export to Excel downloads a workbook', async ({ page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const [download] = await Promise.all([
            page.waitForEvent('download'),
            page.getByRole('button', { name: 'Export to Excel', exact: true }).click(),
        ]);
        expect(download.suggestedFilename()).toBe('export.xlsx');
        await expect(page.locator('.ag-root')).toBeVisible();
    });
});
