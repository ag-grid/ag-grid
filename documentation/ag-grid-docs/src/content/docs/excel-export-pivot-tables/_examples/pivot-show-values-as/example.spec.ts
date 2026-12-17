import { ensureGridReady, expect, test, waitForGridContent } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Exports all five Show Values As calculations', async ({ agIdFor, page }) => {
        await ensureGridReady(page);
        await waitForGridContent(page);

        const cell = agIdFor.cell('row-group-region-Americas-country-Brazil', 'pivot_year-quarter_2024-Q1_sales');
        const pivot = '/xl/pivotTables/pivotTable1.xml';
        const modes = [
            ['percentOfGrandTotal', '10.00%', 100, { showDataAs: 'percentOfTotal' }],
            ['percentOfColumnTotal', '33.33%', 30, { showDataAs: 'percentOfCol' }],
            ['percentOfRowTotal', '25.00%', 40, { showDataAs: 'percentOfRow' }],
            ['percentOfParentRowTotal', '40.00%', 25, { pivotShowAs: 'percentOfParentRow' }],
            ['percentOfParentColumnTotal', '50.00%', 20, { pivotShowAs: 'percentOfParentCol' }],
        ] as const;

        for (const [mode, percentage, denominator, attributes] of modes) {
            await page.getByRole('combobox', { name: 'Show Values As' }).selectOption(mode);
            await expect(cell).toHaveText(percentage);

            const { sheets, readAttributes } = await downloadExcelWorkbook(page, 'Export PivotTable');
            expect(sheets.Sales.A5.v).toBe('Brazil');
            expect(sheets.Sales.B5).toMatchObject({ t: 'n', z: '0.00%' });
            expect(sheets.Sales.B5.v).toBeCloseTo(10 / denominator, 10);
            expect(sheets.Data.E2).toMatchObject({ t: 'n', v: 10 });

            const selector = 'pivotShowAs' in attributes ? 'dataField ext > *' : 'dataField';
            expect(await readAttributes(pivot, selector)).toMatchObject(attributes);
        }
    });
});
