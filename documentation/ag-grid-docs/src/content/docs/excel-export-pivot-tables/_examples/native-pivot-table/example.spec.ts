import { expect, test } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Exports an editable PivotTable with a local source table', async ({ page }) => {
        const { sheetNames, rows, readAttributes } = await downloadExcelWorkbook(page, 'Export PivotTable');

        expect(sheetNames).toEqual(['Medals', 'Data']);

        // Australia's two 2024 records contribute 3 + 1 gold medals.
        expect(rows('Medals')).toEqual([
            ['Sum of Gold', 'Year', null, null],
            ['Country', '2020', '2024', 'Grand Total'],
            ['Australia', 2, 4, 6],
            ['Brazil', 1, 2, 3],
            ['Canada', 3, 2, 5],
            ['Grand Total', 6, 8, 14],
        ]);

        // The source retains all seven individual records, including repeated country/year pairs.
        expect(rows('Data')).toEqual([
            ['Country', 'Year', 'Gold'],
            ['Australia', 2020, 2],
            ['Australia', 2024, 3],
            ['Australia', 2024, 1],
            ['Brazil', 2020, 1],
            ['Brazil', 2024, 2],
            ['Canada', 2020, 3],
            ['Canada', 2024, 2],
        ]);

        const pivot = await readAttributes('/xl/pivotTables/pivotTable1.xml');
        const table = await readAttributes('/xl/tables/table1.xml');
        const cache = '/xl/pivotCache/pivotCacheDefinition1.xml';
        expect(pivot.name).toBe('PivotTable1');
        expect(table.name).toBeTruthy();
        expect(table.ref).toBe('A1:C8');
        expect((await readAttributes(cache)).recordCount).toBe('7');
        expect((await readAttributes(cache, 'worksheetSource')).name).toBe(table.name);
    });

    test.eachFramework('Exports a static snapshot with totals but no source data or PivotTable', async ({ page }) => {
        const { sheetNames, rows, zip } = await downloadExcelWorkbook(page, 'Export Snapshot');

        expect(sheetNames).toEqual(['Medals']);
        expect(zip.FullPaths.filter((path: string) => /\/xl\/(pivotTables|pivotCache|tables)\//.test(path))).toEqual(
            []
        );

        // The snapshot uses the grid's group labels and preserves the same aggregated results.
        expect(rows('Medals').slice(-4)).toEqual([
            [expect.stringContaining('Australia'), 2, 4, 6],
            [expect.stringContaining('Brazil'), 1, 2, 3],
            [expect.stringContaining('Canada'), 3, 2, 5],
            [expect.stringContaining('Total'), 6, 8, 14],
        ]);
    });
});
