import { expect, test } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Exports Sport first on the source sheet without adding it to the report', async ({ page }) => {
        const { sheetNames, rows } = await downloadExcelWorkbook(page, 'Export PivotTable');

        expect(sheetNames).toEqual(['Medals', 'Data']);
        expect(rows('Data')).toEqual([
            ['Sport', 'Country', 'Year', 'Gold'],
            ['Swimming', 'Australia', 2024, 3],
            ['Cycling', 'Australia', 2024, 1],
            ['Judo', 'Brazil', 2024, 2],
            ['Swimming', 'Canada', 2024, 2],
        ]);
        expect(rows('Medals')).toEqual([
            ['Sum of Gold', 'Year'],
            ['Country', '2024'],
            ['Australia', 4],
            ['Brazil', 2],
            ['Canada', 2],
        ]);
    });
});
