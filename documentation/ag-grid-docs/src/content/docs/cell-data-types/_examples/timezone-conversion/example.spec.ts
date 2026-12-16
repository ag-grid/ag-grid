import { expect, test, waitForGridContent } from '@utils/grid/test-utils';

const RAW_VALUES = [
    '2024-03-10T09:00:00Z',
    '2024-03-10T11:00:00+02:00',
    '2024-03-10T14:30:00+0530',
    '2024-03-10T04:00:00-05',
];

test.agExample(import.meta, () => {
    // A fixed timezone east of UTC, so 09:00:00Z is 14:30:00 local
    test.use({ timezoneId: 'Asia/Kolkata' });

    test.eachFramework('the same instant in four timezones shows the same local time', async ({ agIdFor, page }) => {
        await waitForGridContent(page);

        for (const [rowId, raw] of RAW_VALUES.entries()) {
            await expect(agIdFor.cell(String(rowId), 'raw')).toHaveText(raw);
            await expect(agIdFor.cell(String(rowId), 'local')).toHaveText('2024-03-10 14:30:00');
        }
    });

    test.eachFramework('the initial UTC filter keeps the rows at that instant', async ({ agIdFor, page }) => {
        await waitForGridContent(page);

        for (const rowId of ['0', '1', '2', '3']) {
            await expect(agIdFor.rowNode(rowId)).toBeVisible();
        }
        // 09:00:00 local, local midnight and 18:00:00Z are outside 08:00:00Z to 10:00:00Z
        for (const rowId of ['4', '5', '6']) {
            await expect(agIdFor.rowNode(rowId)).toHaveCount(0);
        }
        await expect(page.locator('#filterModel')).toContainText('"dateFrom":"2024-03-10T08:00:00.000Z"');
        await expect(page.locator('#filterModel')).toContainText('"dateTo":"2024-03-10T10:00:00.000Z"');
    });

    test.eachFramework('a filter entered in local time produces an ISO 8601 UTC model', async ({ agIdFor, page }) => {
        await waitForGridContent(page);

        await agIdFor.headerFilterButton('local').click();
        const from = agIdFor.dateFilterInstanceInput({ source: 'column-filter', index: 0 });
        const to = agIdFor.dateFilterInstanceInput({ source: 'column-filter', index: 1 });
        await expect(from).toBeVisible();

        // 08:00:00 to 10:00:00 local is 02:30:00Z to 04:30:00Z: it keeps the 09:00:00 local row only
        await from.fill('2024-03-10T08:00:00');
        await from.dispatchEvent('input');
        await to.fill('2024-03-10T10:00:00');
        await to.dispatchEvent('input');

        await expect(page.locator('#filterModel')).toContainText('"dateFrom":"2024-03-10T02:30:00.000Z"');
        await expect(page.locator('#filterModel')).toContainText('"dateTo":"2024-03-10T04:30:00.000Z"');
        await expect(agIdFor.rowNode('4')).toBeVisible();
        await expect(agIdFor.rowNode('0')).toHaveCount(0);
    });
});
