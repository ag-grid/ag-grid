// @vitest-environment node
import type { ExcelImage } from 'ag-grid-community';
import { _resetValidationLogging } from 'ag-grid-community';

import { Workbook } from '../core/excelXlsxFactory';
import { getMultipleSheetsAsExcel } from './excelCreator';

describe('Excel ZIP diagnostics without ValidationModule', () => {
    beforeEach(() => _resetValidationLogging());
    afterEach(() => _resetValidationLogging());

    test('preserves error 255 and its documentation link without the expanded message', () => {
        const workbook = new Workbook();
        const image: ExcelImage = {
            id: 'image',
            base64: 'data:image/png;base64,AA==',
            // @ts-expect-error Exercise the ZIP path validation for malformed JavaScript input.
            imageType: '\ud800',
            width: 1,
            height: 1,
            position: { row: 1, column: 1 },
        };
        const sheet = workbook.addWorksheet(
            [],
            {
                name: 'Sheet',
                table: { columns: [{ width: 100 }], rows: [{ cells: [{ data: { type: 's', value: 'Value' } }] }] },
            },
            { images: [image] }
        );
        let failure: unknown;
        try {
            getMultipleSheetsAsExcel({ data: [sheet.xml] }, workbook);
        } catch (error) {
            failure = error;
        }

        expect(failure).toBeInstanceOf(Error);
        expect(String(failure)).toContain('error #255');
        expect(String(failure)).toMatch(/https:\/\/[^/\s]+\/javascript-data-grid\/errors\/255\?/);
        expect(String(failure)).toContain('point=55296');
        expect(String(failure)).not.toContain('Lone surrogate');
    });
});
