import { expect, test } from '@utils/grid/test-utils';
import { downloadExcelWorkbook } from '@utils/grid/test/downloadExcelWorkbook';

test.agExample(import.meta, () => {
    test.eachFramework('Highlights individual sales below $50 but not their PivotTable sum', async ({ page }) => {
        const { sheets } = await downloadExcelWorkbook(page, 'Export PivotTable');
        const currency = { t: 'n', z: '[$$-409]#,##0' };
        const highlight = { patternType: 'solid', fgColor: { rgb: 'FFC7CE' } };

        expect(sheets.Data.C2).toMatchObject({ ...currency, v: 40, s: highlight });
        expect(sheets.Data.C3).toMatchObject({ ...currency, v: 35, s: highlight });
        expect(sheets.Sales.A3.v).toBe('Australia');
        expect(sheets.Sales.B3).toMatchObject({ ...currency, v: 75 });
        expect(sheets.Sales.B3).not.toHaveProperty('s.fgColor.rgb', 'FFC7CE');
        expect(sheets.Sales.B4).toMatchObject({ ...currency, v: 25, s: highlight });
    });
});
