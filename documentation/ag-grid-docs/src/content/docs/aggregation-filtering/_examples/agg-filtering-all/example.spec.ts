import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const totalFilterInput = agIdFor.numberFilterInstanceInput({ source: 'floating-filter', colId: 'total' });
        const norwayRowId = 'row-group-country-Norway';
        const australiaRowId = 'row-group-country-Australia';

        // The initial filter keeps Norway, the only group whose aggregated total is 192
        await expect(totalFilterInput).toHaveValue('192');
        await expect(agIdFor.autoGroupCell(norwayRowId)).toContainText('Norway', { useInnerText: true });
        await expect(agIdFor.rowNode(australiaRowId)).toHaveCount(0);

        // Disable groupAggFiltering: no leaf row has a total of 192
        await page.locator('#groupAggFiltering').click();
        await expect(page.locator('.ag-grid-scrolling-container .ag-row[row-id]')).toHaveCount(0);
        await expect(agIdFor.overlay()).toContainText('No Matching Rows');

        await page.locator('#groupAggFiltering').click();
        await expect(agIdFor.rowNode(norwayRowId)).toHaveCount(1);

        await totalFilterInput.fill('609');
        await totalFilterInput.press('Enter');

        await expect(agIdFor.autoGroupCell(australiaRowId)).toContainText('Australia', { useInnerText: true });
        await expect(agIdFor.rowNode(australiaRowId)).toHaveCount(1);
        await expect(agIdFor.rowNode(norwayRowId)).toHaveCount(0);
    });
});
