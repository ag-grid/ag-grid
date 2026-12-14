import { expect, test } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Reuses country flags on both sheets without replacing cell values', async ({ page }) => {
        const { sheetNames, rows, zip, readXml } = await downloadExcelWorkbook(page, 'Export PivotTable');

        expect(sheetNames).toEqual(['Medals', 'Data']);
        expect(zip.FullPaths.filter((path: string) => /\/xl\/media\/image\d+\.png$/.test(path))).toHaveLength(3);
        const flagNames = (drawing: number) =>
            page.evaluate(
                (xml) => {
                    const doc = new DOMParser().parseFromString(xml, 'application/xml');
                    return Array.from(doc.getElementsByTagNameNS('*', 'cNvPr'), (pic) => pic.getAttribute('name'));
                },
                readXml(`/xl/drawings/drawing${drawing}.xml`)
            );

        expect(await flagNames(1)).toEqual(['France', 'Germany', 'Italy']);
        expect(rows('Medals')).toEqual([
            ['Sum of Gold', 'Year', null],
            ['Country', '2020', '2024'],
            ['France', 2, 3],
            ['Germany', 1, 2],
            ['Italy', 3, 2],
        ]);
        expect(await flagNames(2)).toEqual(['France', 'France', 'Germany', 'Germany', 'Italy', 'Italy']);
        expect(rows('Data')).toEqual([
            ['Country', 'Year', 'Gold'],
            ['France', 2020, 2],
            ['France', 2024, 3],
            ['Germany', 2020, 1],
            ['Germany', 2024, 2],
            ['Italy', 2020, 3],
            ['Italy', 2024, 2],
        ]);
    });
});
