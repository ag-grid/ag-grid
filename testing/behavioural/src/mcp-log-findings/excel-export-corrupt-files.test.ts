import { TestGridsManager, objectUrls } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ExcelExportParams, GridOptions } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { ExcelExportModule } from 'ag-grid-enterprise';

import { readExcelWorkbook } from '../export/excelWorkbookTestUtils';

const PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=';

const customRow = { cells: [{ data: { type: 'String' as const, value: 'Note' } }] };

describe('Excel workbook integrity', () => {
    const gridsManager = new TestGridsManager({
        modules: [CellStyleModule, ClientSideRowModelModule, ExcelExportModule],
    });

    beforeEach(() => {
        objectUrls.init();
        gridsManager.reset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        gridsManager.reset();
    });

    const oneColumn: GridOptions = { columnDefs: [{ field: 'a' }], rowData: [{ a: 'x' }, { a: 'y' }] };

    const exportParts = async (options: GridOptions, params: ExcelExportParams) => {
        const api = gridsManager.createGrid('excel-corrupt', options);
        void api.exportDataAsExcel(params);
        return readExcelWorkbook(await objectUrls.pullBlob());
    };

    const sheetXml = async (options: GridOptions, params: ExcelExportParams) =>
        (await exportParts(options, params)).readXml('/xl/worksheets/sheet1.xml');

    const sheetNames = (workbook: Document) =>
        Array.from(workbook.querySelectorAll('sheet'), (sheet) => sheet.getAttribute('name'));

    test('prependContent merged row wider than the grid: every <col> has min and max', async () => {
        const xml = await sheetXml(oneColumn, {
            prependContent: [
                {
                    cells: [
                        { data: { type: 'String', value: 'Title' }, mergeAcross: 1 },
                        { data: { type: 'String', value: 'Note' } },
                    ],
                },
            ],
        });
        const cols = xml.querySelectorAll('col');
        expect(cols.length).toBeGreaterThan(0);
        for (const col of cols) {
            expect(col.getAttribute('min')).toMatch(/^\d+$/);
            expect(col.getAttribute('max')).toMatch(/^\d+$/);
        }
    });

    test('custom content wider than the grid does not extend the table', async () => {
        const { readXml } = await exportParts(oneColumn, {
            exportAsExcelTable: true,
            prependContent: [
                { cells: [{ data: { type: 'String', value: 'Title' } }, { data: { type: 'String', value: 'Note' } }] },
            ],
        });
        const table = readXml('/xl/tables/table1.xml');
        expect(table.documentElement.getAttribute('ref')).toBe('A2:A4');
        expect(table.querySelectorAll('tableColumn')).toHaveLength(1);
        expect(table.querySelector('tableColumn')?.getAttribute('name')).toBe('A');
    });

    test('table columns and worksheet headers use the same non-empty, unique names', async () => {
        const { readXml, data } = await exportParts(
            {
                columnDefs: [
                    { field: 'a', headerName: 'Total' },
                    { field: 'b', headerName: 'total' },
                    { field: 'c', headerName: '' },
                    { field: 'd', headerName: 'Total_2' },
                ],
                rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
            },
            { exportAsExcelTable: true, prependContent: [customRow] }
        );
        const table = readXml('/xl/tables/table1.xml');
        const names = Array.from(table.querySelectorAll('tableColumn'), (column) => column.getAttribute('name'));
        expect(names).toEqual(['Total', 'total_2', 'Column3', 'Total_2_2']);
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        expect(['A2', 'B2', 'C2', 'D2'].map((ref) => sheet[ref].v)).toEqual(names);
    });

    test.each([
        { count: 2, prependContent: [], ref: 'A1:A2' },
        { count: 1, prependContent: [customRow], ref: 'A2:A2' },
    ])('headerless table includes exactly the data rows: $ref', async ({ count, prependContent, ref }) => {
        const { readXml, data } = await exportParts(
            { ...oneColumn, rowData: oneColumn.rowData!.slice(0, count) },
            { exportAsExcelTable: true, skipColumnHeaders: true, prependContent, appendContent: [customRow] }
        );
        const table = readXml('/xl/tables/table1.xml');
        expect(table.documentElement.getAttribute('ref')).toBe(ref);
        expect(table.documentElement.getAttribute('headerRowCount')).toBe('0');
        expect(table.querySelector('autoFilter')).toBeNull();
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        expect(sheet[ref.split(':')[0]].v).toBe('x');
    });

    test('no data rows means no table part or reference', async () => {
        const { readXml, zip } = await exportParts(
            { ...oneColumn, rowData: [] },
            { exportAsExcelTable: true, prependContent: [customRow], appendContent: [customRow] }
        );
        expect(readXml('/xl/worksheets/sheet1.xml').querySelector('tableParts')).toBeNull();
        expect(XLSX.CFB.find(zip, '/xl/tables/table1.xml')).toBeNull();
    });

    test.each([
        ['A1', '_A1'],
        ['xfd1048576', '_xfd1048576'],
        ['R1C1', '_R1C1'],
        ['YTD2024', 'YTD2024'],
    ])('table name %s does not conflict with a cell reference', async (name, expected) => {
        const { readXml } = await exportParts(oneColumn, { exportAsExcelTable: { name } });
        const table = readXml('/xl/tables/table1.xml').documentElement;
        expect(table.getAttribute('displayName')).toBe(expected);
        expect(table.getAttribute('name')).toBe(expected);
    });

    test.each([
        ['Sales/2024', 'Sales_2024'],
        ["'Sales'", '_Sales_'],
        ['', 'ag-grid'],
        ['History', 'ag-grid'],
    ])('worksheet name "%s" is safe to open', async (sheetName, expected) => {
        const { readXml } = await exportParts(oneColumn, { sheetName });
        expect(sheetNames(readXml('/xl/workbook.xml'))).toEqual([expected]);
    });

    test('duplicate 31-character sheet names: the deduplicated name stays within 31 characters', async () => {
        const api = gridsManager.createGrid('excel-corrupt', oneColumn);
        const sheetName = 'abcdefghijklmnopqrstuvwxyz12345';
        const data = [api.getSheetDataForExcel({ sheetName }), api.getSheetDataForExcel({ sheetName })].filter(
            (sheet): sheet is string => sheet != null
        );
        expect(data).toHaveLength(2);
        const blob = api.getMultipleSheetsAsExcel({ data });
        if (blob === undefined) {
            throw new Error('getMultipleSheetsAsExcel returned no workbook');
        }
        const { readXml } = await readExcelWorkbook(blob);
        expect(sheetNames(readXml('/xl/workbook.xml'))).toEqual([sheetName, sheetName.slice(0, 29) + '_1']);
    });

    test('author containing an ampersand is preserved', async () => {
        const { readXml } = await exportParts(oneColumn, { author: 'Smith & Sons' });
        expect(readXml('/docProps/core.xml').getElementsByTagName('dc:creator')[0].textContent).toBe('Smith & Sons');
    });

    test('image id and altText containing XML characters: the drawing escapes them', async () => {
        const parts = await exportParts(oneColumn, {
            addImageToCell: (rowIndex, _column, value) =>
                rowIndex === 2
                    ? {
                          image: { id: 'a&b', base64: PNG, imageType: 'png', width: 20, height: 12, altText: 'x "y"' },
                          value,
                      }
                    : undefined,
        });
        const drawing = parts.readXml('/xl/drawings/drawing1.xml');
        const pic = drawing.getElementsByTagName('xdr:cNvPr')[0];
        expect(pic.getAttribute('name')).toBe('a&b');
        expect(pic.getAttribute('descr')).toBe('x "y"');
    });

    test('headerFooterConfig follows schema order regardless of property order', async () => {
        const xml = await sheetXml(oneColumn, {
            headerFooterConfig: {
                all: { footer: [{ value: 'f' }], header: [{ value: 'h' }] },
                first: { header: [{ value: 'fh' }] },
                even: { header: [{ value: 'eh' }] },
            },
        });
        expect(Array.from(xml.querySelectorAll('headerFooter > *'), (child) => child.localName)).toEqual([
            'oddHeader',
            'oddFooter',
            'evenHeader',
            'firstHeader',
        ]);
    });

    test('custom outline levels are clamped on the row and worksheet', async () => {
        const xml = await sheetXml(oneColumn, {
            prependContent: [{ ...customRow, outlineLevel: 9 }],
        });
        expect(xml.querySelector('row')?.getAttribute('outlineLevel')).toBe('7');
        expect(xml.querySelector('sheetFormatPr')?.getAttribute('outlineLevelRow')).toBe('7');
    });

    test.each([
        ['Number', Infinity],
        ['Error', 'oops'],
        ['Boolean', 'yes'],
        ['DateTime', '2025-02-29'],
        ['DateTime', new Date(NaN)],
    ] as const)('invalid %s value %s is preserved as text', async (dataType, value) => {
        enableDevValidations({ suppress: [364] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { data } = await exportParts(
            {
                columnDefs: [{ field: 'a', cellClass: 'typed' }],
                excelStyles: [{ id: 'typed', dataType }],
                rowData: [{ a: value }],
            },
            {}
        );
        const sheet = XLSX.read(data, { type: 'array' }).Sheets['ag-grid'];
        expect(sheet.A2).toMatchObject({ t: 's', v: String(value) });
        expect(warn.mock.calls[0]?.[0]).toBe('AG Grid: warning #364');
    });

    test('Date objects under a DateTime style are written as local ISO dates', async () => {
        const date = new Date(2020, 0, 1);
        const xml = await sheetXml(
            {
                columnDefs: [{ field: 'a', cellClass: 'date' }],
                excelStyles: [{ id: 'date', dataType: 'DateTime' }],
                rowData: [{ a: date }],
            },
            {}
        );
        expect(xml.querySelector('c[r="A2"][t="d"] v')?.textContent).toBe('2020-01-01T00:00:00.000');
    });
});
