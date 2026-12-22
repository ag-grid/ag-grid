import { expect, test } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Exports a named tabular PivotTable with both grand totals', async ({ agIdFor, page }) => {
        const { sheetNames, rows, readAttributes } = await downloadExcelWorkbook(page, 'Export PivotTable');

        expect(sheetNames).toEqual(['Medals', 'Entries']);
        expect(await readAttributes('/xl/pivotTables/pivotTable1.xml')).toMatchObject({
            name: 'MedalsByCountry',
            compact: '0',
            outline: '0',
            rowGrandTotals: '1',
            colGrandTotals: '1',
        });
        const table = await readAttributes('/xl/tables/table1.xml');
        const source = await readAttributes('/xl/pivotCache/pivotCacheDefinition1.xml', 'worksheetSource');
        expect(table.name).toBe('Results');
        expect(source.name).toBe(table.name);

        // The grid supplies the totals column, but only the export adds the totals row.
        await expect(agIdFor.rowNode('rowGroupFooter_ROOT_NODE_ID').first()).not.toBeVisible();
        expect(rows('Medals').slice(1)).toEqual([
            ['Country', '2020', '2024', 'Grand Total'],
            ['Australia', 2, 4, 6],
            ['Brazil', 1, 2, 3],
            ['Canada', 3, 2, 5],
            ['Grand Total', 6, 8, 14],
        ]);
    });
});
