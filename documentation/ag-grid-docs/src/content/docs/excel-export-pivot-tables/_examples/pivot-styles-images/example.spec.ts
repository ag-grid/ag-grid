import { expect, test } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Styles and flags both sheets, highlighting values below $50', async ({ page }) => {
        const { sheetNames, sheets, rows, zip, readXml } = await downloadExcelWorkbook(page, 'Export PivotTable');
        const currency = { t: 'n', z: '[$$-409]#,##0' };
        const highlight = { patternType: 'solid', fgColor: { rgb: 'FFC7CE' } };
        const flagNames = (drawing: number) =>
            page.evaluate(
                (xml) => {
                    const doc = new DOMParser().parseFromString(xml, 'application/xml');
                    return Array.from(doc.getElementsByTagNameNS('*', 'cNvPr'), (pic) => pic.getAttribute('name'));
                },
                readXml(`/xl/drawings/drawing${drawing}.xml`)
            );

        expect(sheetNames).toEqual(['Sales', 'Data']);
        expect(rows('Sales')).toEqual([
            ['Sum of Sales', 'Year', null],
            ['Country', '2023', '2024'],
            ['France', 75, 120],
            ['Germany', 25, 60],
            ['Italy', 45, 30],
        ]);

        expect(sheets.Data.C2).toMatchObject({ ...currency, v: 40, s: highlight });
        expect(sheets.Data.C3).toMatchObject({ ...currency, v: 35, s: highlight });
        expect(sheets.Data.C4).toMatchObject({ ...currency, v: 120 });
        expect(sheets.Data.C4).not.toHaveProperty('s.fgColor.rgb', 'FFC7CE');
        expect(sheets.Sales.B3).toMatchObject({ ...currency, v: 75 });
        expect(sheets.Sales.B3).not.toHaveProperty('s.fgColor.rgb', 'FFC7CE');
        expect(sheets.Sales.B4).toMatchObject({ ...currency, v: 25, s: highlight });
        expect(sheets.Sales.C5).toMatchObject({ ...currency, v: 30, s: highlight });

        expect(zip.FullPaths.filter((path: string) => /\/xl\/media\/image\d+\.png$/.test(path))).toHaveLength(3);
        expect(await flagNames(1)).toEqual(['France', 'Germany', 'Italy']);
        expect(await flagNames(2)).toEqual(['France', 'France', 'France', 'Germany', 'Germany', 'Italy', 'Italy']);
    });
});
