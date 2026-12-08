import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';

const row = 'row-group-country-United States';
const year2000Group = 'pivotGroup_year_2000_0';
const year2000Total = 'pivot_year_2000_';

test.agExample(import.meta, () => {
    test.eachFramework('Collapsed year groups show only the combined Total column', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        await expect(agIdFor.headerGroupCell(year2000Group).locator('.ag-header-expand-icon-collapsed')).toBeVisible();

        // US 2000: 130 gold + 61 silver + 52 bronze = 243
        await expect(agIdFor.cell(row, year2000Total)).toContainText('243');

        await expect(agIdFor.headerCell('pivot_year_2000_gold')).toHaveCount(0);
        await expect(agIdFor.headerCell('pivot_year_2000_silver')).toHaveCount(0);
        await expect(agIdFor.headerCell('pivot_year_2000_bronze')).toHaveCount(0);
    });

    test.eachFramework(
        'Expanding a year group reveals the medal breakdown, with the Total still shown after it',
        async ({ agIdFor, page }) => {
            await ensureGridReady(page);
            await waitForGridContent(page);

            await agIdFor.headerGroupCell(year2000Group).locator('.ag-header-expand-icon-collapsed').click();

            await expect(agIdFor.cell(row, 'pivot_year_2000_gold')).toContainText('130');
            await expect(agIdFor.cell(row, 'pivot_year_2000_silver')).toContainText('61');
            await expect(agIdFor.cell(row, 'pivot_year_2000_bronze')).toContainText('52');
            await expect(agIdFor.cell(row, year2000Total)).toContainText('243');

            // Header cells animate into place after expanding, so retry until their offsets settle.
            await expect(async () => {
                const bronzeBox = await agIdFor.headerCell('pivot_year_2000_bronze').boundingBox();
                const totalBox = await agIdFor.headerCell(year2000Total).boundingBox();
                expect(bronzeBox).not.toBeNull();
                expect(totalBox).not.toBeNull();
                expect(totalBox!.x).toBeGreaterThan(bronzeBox!.x);
            }).toPass();
        }
    );
});
