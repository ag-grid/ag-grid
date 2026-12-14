import { expect, test } from '@utils/grid/test-utils';

test.agExample(import.meta, () => {
    test.eachFramework('Example', async ({ agIdFor, page }) => {
        // Validate United States group row: first(total)=8, min(total)=1
        const usRowId = 'row-group-country-United States';
        await expect(agIdFor.autoGroupCell(usRowId)).toContainText('United States', {
            useInnerText: true,
        });
        await expect(agIdFor.cell(usRowId, 'total')).toContainText('8');
        await expect(agIdFor.cell(usRowId, 'total_1')).toContainText('1');

        // Validate Russia group row: first(total)=6, min(total)=1
        const russiaRowId = 'row-group-country-Russia';
        await expect(agIdFor.cell(russiaRowId, 'total')).toContainText('6');
        await expect(agIdFor.cell(russiaRowId, 'total_1')).toContainText('1');

        const expectAllowedAggFuncs = async (colId: string, aggFuncs: RegExp[]) => {
            await agIdFor.headerCell(colId).hover();
            await agIdFor.headerCellMenuButton(colId).click();
            await agIdFor.menuOption('Value Aggregation').hover();
            await expect(page.locator('.ag-menu-list').nth(1).locator('.ag-menu-option-text')).toHaveText([
                /^none$/i,
                ...aggFuncs,
            ]);
            await page.keyboard.press('Escape');
            await expect(page.locator('.ag-menu')).toHaveCount(0);
        };

        await expectAllowedAggFuncs('total', [/^first$/i, /^last$/i]);
        await expectAllowedAggFuncs('total_1', [/^min$/i, /^max$/i]);
    });
});
