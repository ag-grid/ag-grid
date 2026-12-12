import { TestGridsManager } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ExcelRow } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { ExcelExportModule } from 'ag-grid-enterprise';

import { readExcelWorkbook } from './excelWorkbookTestUtils';

describe('Excel custom content', () => {
    const gridsManager = new TestGridsManager({
        modules: [CellStyleModule, ClientSideRowModelModule, ExcelExportModule],
    });

    afterEach(() => {
        vi.restoreAllMocks();
        gridsManager.reset();
    });

    test('AG-19190: preserves declared types above, below and between grid rows', async () => {
        const api = gridsManager.createGrid('types', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
            rowData: [{ a: 42 }],
        });
        const content: ExcelRow[] = [
            {
                cells: [
                    { data: { type: 'String', value: '123' } },
                    { data: { type: 's', value: '00123' }, mergeAcross: 1 },
                ],
            },
        ];
        const { data } = await readExcelWorkbook(
            api.getDataAsExcel({
                prependContent: content,
                getCustomContentBelowRow: () => content,
                appendContent: content,
            })
        );
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        for (const row of [1, 4, 5]) {
            expect(sheet['A' + row]).toMatchObject({ t: 's', v: '123' });
            expect(sheet['B' + row]).toMatchObject({ t: 's', v: '00123' });
        }
        expect(sheet.A3).toMatchObject({ t: 'n', v: 42 });
    });

    test('warns and preserves incompatible custom values as text, including merged cells', async () => {
        enableDevValidations({ suppress: [364] });
        const api = gridsManager.createGrid('mismatches', {
            columnDefs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((field) => ({ field })),
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { data } = await readExcelWorkbook(
            api.getDataAsExcel({
                prependContent: [
                    {
                        cells: [
                            { data: { type: 'Number', value: '$1,234' }, mergeAcross: 1 },
                            { data: { type: 'b', value: 'yes' } },
                            { data: { type: 'DateTime', value: '2025-02-29' } },
                            { data: { type: 'Error', value: 'A&B < C' } },
                            { data: { type: 'empty', value: 'x' } },
                            { data: { type: 'n', value: 'Infinity' } },
                        ],
                    },
                ],
            })
        );
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        expect(['A1', 'C1', 'D1', 'E1', 'F1', 'G1'].map((ref) => [sheet[ref]?.t, sheet[ref]?.v])).toEqual([
            ['s', '$1,234'],
            ['s', 'yes'],
            ['s', '2025-02-29'],
            ['s', 'A&B < C'],
            ['s', 'x'],
            ['s', 'Infinity'],
        ]);
        expect(warn.mock.calls[0]?.[0]).toBe('AG Grid: warning #364');
    });

    test('accepts boolean variants and leaves blank or overridden declarations alone', async () => {
        const api = gridsManager.createGrid('overrides', {
            columnDefs: ['a', 'b', 'c', 'd', 'e', 'f'].map((field) => ({ field })),
            excelStyles: [{ id: 'text', dataType: 'String' }],
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { data, readXml } = await readExcelWorkbook(
            api.getDataAsExcel({
                autoConvertFormulas: true,
                prependContent: [
                    {
                        cells: [
                            { data: { type: 'Boolean', value: 'TRUE' } },
                            { data: { type: 'b', value: 'False' } },
                            { data: { type: 'Number', value: 'text' }, styleId: 'text' },
                            { data: { type: 'Number', value: '=1+2' } },
                            { data: { type: 'Boolean', value: null } },
                            { data: { type: 'Number', value: '123' } },
                        ],
                    },
                ],
            })
        );
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        const xml = readXml('/xl/worksheets/sheet1.xml');
        expect(Array.from(xml.querySelectorAll('c[t="b"] v'), (v) => v.textContent)).toEqual(['1', '0']);
        expect(sheet.A1).toMatchObject({ t: 'b', v: true });
        expect(sheet.B1).toMatchObject({ t: 'b', v: false });
        expect(sheet.C1).toMatchObject({ t: 's', v: 'text' });
        expect(sheet.D1?.f).toBe('1+2');
        expect(sheet.E1).toBeUndefined();
        expect(sheet.F1).toMatchObject({ t: 'n', v: 123 });
        expect(warn).not.toHaveBeenCalled();
    });

    test('exports styled grid formulas with either prefix and normalises styled booleans', async () => {
        const api = gridsManager.createGrid('grid-styles', {
            columnDefs: [
                { field: 'expression', cellClass: 'formula' },
                { field: 'flag', cellClass: 'flag' },
            ],
            rowData: [
                { expression: 'CONCAT("A&B","C")', flag: 'true' },
                { expression: '=IF(1<2,1,0)', flag: 'false' },
            ],
            excelStyles: [
                { id: 'formula', dataType: 'Formula' },
                { id: 'flag', dataType: 'Boolean' },
            ],
        });
        const { readXml } = await readExcelWorkbook(api.getDataAsExcel());
        const xml = readXml('/xl/worksheets/sheet1.xml');
        expect(Array.from(xml.querySelectorAll('f'), (f) => f.textContent)).toEqual([
            '_xlfn.CONCAT("A&B","C")',
            'IF(1<2,1,0)',
        ]);
        expect(Array.from(xml.querySelectorAll('c[t="b"] v'), (v) => v.textContent)).toEqual(['1', '0']);
    });

    test('AG-5662: applies the wrapping style to prepended and appended multiline text', async () => {
        const api = gridsManager.createGrid('wrap', {
            columnDefs: [{ field: 'a' }],
            rowData: [{ a: 'Data' }],
            excelStyles: [{ id: 'wrapped', alignment: { wrapText: true } }],
        });
        const content: ExcelRow[] = [{ cells: [{ styleId: 'wrapped', data: { type: 'String', value: 'One\nTwo' } }] }];
        const { data, readXml } = await readExcelWorkbook(
            api.getDataAsExcel({ prependContent: content, appendContent: content })
        );
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        const xml = readXml('/xl/worksheets/sheet1.xml');
        const formats = readXml('/xl/styles.xml').querySelectorAll('cellXfs > xf');
        for (const ref of ['A1', 'A4']) {
            expect(sheet[ref].v).toBe('One\nTwo');
            const style = xml.querySelector('c[r="' + ref + '"]')!.getAttribute('s');
            expect(formats[Number(style)].querySelector('alignment')?.getAttribute('wrapText')).toBe('true');
        }
    });

    test('AG-6904: writes explicit formulas with or without a leading equals sign and keeps text literal', async () => {
        const api = gridsManager.createGrid('formulas', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
            rowData: [{ a: 42 }],
        });
        const { readXml } = await readExcelWorkbook(
            api.getDataAsExcel({
                prependContent: [
                    {
                        cells: [
                            { data: { type: 'Formula', value: '=IF(A3<50,"A&B","C")' }, mergeAcross: 1 },
                            { data: { type: 'String', value: '=A3' } },
                        ],
                    },
                ],
                appendContent: [{ cells: [{ data: { type: 'f', value: 'SUM(A3:B3)' } }] }],
            })
        );
        const sheet = readXml('/xl/worksheets/sheet1.xml');
        expect(Array.from(sheet.querySelectorAll('f'), (f) => f.textContent)).toEqual([
            'IF(A3<50,"A&B","C")',
            'SUM(A3:B3)',
        ]);
        expect(sheet.querySelector('c[r="C1"]')?.getAttribute('t')).toBe('s');
    });

    test('honours style overrides and automatic formulas, and escapes inline and plain strings', async () => {
        const api = gridsManager.createGrid('styles', {
            columnDefs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((field) => ({ field })),
            excelStyles: [{ id: 'text', dataType: 'String' }],
        });
        const { readXml } = await readExcelWorkbook(
            api.getDataAsExcel({
                autoConvertFormulas: true,
                prependContent: [
                    {
                        cells: [
                            { data: { type: 'Number', value: '001' }, styleId: 'text' },
                            { data: { type: 'String', value: '=1+2' } },
                            { data: { type: 'inlineStr', value: ' A&B ' } },
                            { data: { type: 'str', value: 'X<Y' } },
                            { data: { type: 'Boolean', value: 'true' } },
                            { data: { type: 'DateTime', value: '2026-01-01T00:00:00' } },
                            { data: { type: 'Error', value: '#N/A' } },
                        ],
                    },
                ],
            })
        );
        const sheet = readXml('/xl/worksheets/sheet1.xml');
        const cells = Array.from(sheet.querySelectorAll('row[r="1"] c'));
        expect(cells.map((c) => c.getAttribute('t'))).toEqual(['s', 'str', 'inlineStr', 'str', 'b', 'd', 'e']);
        expect(cells[1].querySelector('f')?.textContent).toBe('1+2');
        const inlineText = cells[2].querySelector('is t');
        expect(inlineText?.textContent).toBe(' A&B ');
        expect(inlineText?.getAttribute('xml:space')).toBe('preserve');
        expect(cells[3].querySelector('v')?.textContent).toBe('X<Y');
        expect(cells[4].querySelector('v')?.textContent).toBe('1');
        expect(cells[5].querySelector('v')?.textContent).toBe('2026-01-01T00:00:00');
        expect(cells[6].querySelector('v')?.textContent).toBe('#N/A');
    });
});
