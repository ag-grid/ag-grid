import { TestGridsManager, objectUrls } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { CellClassParams, ExcelFont, ExcelStyle } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule } from 'ag-grid-community';
import { ExcelExportModule, getMultipleSheetsAsExcel } from 'ag-grid-enterprise';

const readWorkbook = async (blob: Blob | string | undefined) => {
    expect(blob).toBeInstanceOf(Blob);
    if (!(blob instanceof Blob)) {
        throw new Error('Expected an Excel workbook');
    }
    const data = new Uint8Array(await blob.arrayBuffer());
    const zip = XLSX.CFB.read(data, { type: 'array' });
    const readXml = (path: string) => {
        const xml = new DOMParser().parseFromString(
            new TextDecoder().decode(XLSX.CFB.find(zip, path).content),
            'application/xml'
        );
        expect(xml.querySelector('parsererror')).toBeNull();
        return xml;
    };
    const styles = readXml('/xl/styles.xml');
    const getFormat = (ref: string, sheet = 1) => {
        const cell = readXml(`/xl/worksheets/sheet${sheet}.xml`).querySelector(`c[r="${ref}"]`)!;
        return styles.querySelectorAll('cellXfs > xf')[Number(cell.getAttribute('s'))];
    };
    const getFont = (ref: string, sheet = 1) =>
        styles.querySelectorAll('fonts > font')[Number(getFormat(ref, sheet).getAttribute('fontId'))];
    return { data, readXml, styles, getFormat, getFont };
};

describe('Excel export styles', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellStyleModule, ExcelExportModule],
    });

    beforeEach(() => objectUrls.init());

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    test.each([false, true])('preserves legacy font and theme defaults (compressed: %s)', async (compressed) => {
        const fonts: (ExcelFont | undefined)[] = [
            undefined,
            {},
            { bold: true },
            { color: '#123456' },
            { fontName: 'Arial', size: 18 },
            { fontName: 'Calibri', family: 'Swiss' },
            { fontName: 'Calibri', family: 'Swiss', bold: false },
            { fontName: 'Calibri', family: 'Swiss', color: '#000000' },
        ];
        const excelStyles = fonts.map((font, i) => ({ id: `font${i}`, font }));
        const originalStyles = structuredClone(excelStyles);
        const api = gridsManager.createGrid('legacy-fonts', {
            columnDefs: fonts.map((_font, i) => ({
                colId: `col${i}`,
                valueGetter: () => 'Text',
                cellClass: `font${i}`,
            })),
            rowData: [{}],
            excelStyles,
        });
        let blob;
        if (compressed) {
            void api.exportDataAsExcel({ fontSize: 14 });
            blob = await objectUrls.pullBlob();
        } else {
            blob = api.getDataAsExcel({ fontSize: 14 });
        }
        const { getFont, getFormat, styles, readXml } = await readWorkbook(blob);

        for (const ref of ['A2', 'F2']) {
            const font = getFont(ref);
            expect(font.querySelector('name')!.getAttribute('val')).toBe('Calibri');
            expect(font.querySelector('scheme')!.getAttribute('val')).toBe('minor');
            expect(font.querySelector('color')!.getAttribute('theme')).toBe('1');
            expect(font.querySelector('sz')!.getAttribute('val')).toBe('14');
            expect(getFormat(ref).hasAttribute('applyFont')).toBe(false);
        }
        for (const ref of ['B2', 'C2', 'D2', 'E2', 'G2', 'H2']) {
            const font = getFont(ref);
            expect(font.querySelector('scheme')).toBeNull();
            expect(font.querySelector('color')!.hasAttribute('theme')).toBe(false);
            expect(getFormat(ref).getAttribute('applyFont')).toBe('1');
        }
        expect(getFont('B2').querySelector('color')!.getAttribute('rgb')).toBe('FF000000');
        expect(getFont('C2').querySelector('b')).not.toBeNull();
        expect(getFont('D2').querySelector('color')!.getAttribute('rgb')).toBe('FF123456');
        expect(getFont('E2').querySelector('name')!.getAttribute('val')).toBe('Arial');
        expect(getFont('E2').querySelector('sz')!.getAttribute('val')).toBe('18');
        expect(getFont('G2').querySelector('b')).toBeNull();
        expect(getFont('H2').querySelector('color')!.getAttribute('rgb')).toBe('FF000000');
        expect(styles.querySelector('cellStyles > cellStyle')!.getAttribute('name')).toBe('Normal');
        expect(
            readXml('/xl/theme/theme1.xml')
                .getElementsByTagName('a:minorFont')[0]
                .getElementsByTagName('a:latin')[0]
                .getAttribute('typeface')
        ).toBe('Calibri');
        expect(excelStyles).toEqual(originalStyles);
    });

    test('writes one colour representation and Excel font element ordering', async () => {
        const api = gridsManager.createGrid('font-xml', {
            columnDefs: [{ field: 'value', cellClass: 'decorated' }],
            rowData: [{ value: 'Text' }],
            excelStyles: [
                {
                    id: 'decorated',
                    font: {
                        bold: true,
                        italic: true,
                        strikeThrough: true,
                        outline: true,
                        shadow: true,
                        underline: 'Double',
                        verticalAlign: 'Superscript',
                        family: 'Roman',
                    },
                },
            ],
        });
        const { styles, getFont } = await readWorkbook(api.getDataAsExcel());
        const defaultColour = styles.querySelector('fonts > font > color')!;
        expect(defaultColour.getAttributeNames()).toEqual(['theme']);
        expect(defaultColour.getAttribute('theme')).toBe('1');
        expect(Array.from(getFont('A2').children, (child) => child.tagName)).toEqual([
            'b',
            'i',
            'strike',
            'outline',
            'shadow',
            'u',
            'vertAlign',
            'sz',
            'color',
            'name',
            'family',
        ]);
    });

    test.each([false, true])(
        'keeps sheet-local styles when exporting multiple grids (compressed: %s)',
        async (compressed) => {
            const makeGrid = (id: string, color: string) =>
                gridsManager.createGrid(id, {
                    columnDefs: [{ field: 'value' }, { field: 'value', cellClass: 'emphasis' }],
                    rowData: [{ value: 'Text' }],
                    excelStyles: [
                        { id: 'cell', font: { color } },
                        { id: 'header', font: { color, bold: true } },
                        { id: 'emphasis', font: { italic: true } },
                    ],
                });
            const red = makeGrid('red', '#FF0000');
            const blue = makeGrid('blue', '#0000FF');
            const redSheet = red.getSheetDataForExcel({ sheetName: 'Red' })!;
            const blueSheet = blue.getSheetDataForExcel({ sheetName: 'Blue' })!;
            const redAgain = red.getSheetDataForExcel({ sheetName: 'Red Again' })!;
            const params = { data: [blueSheet, redAgain, redSheet] };
            let blob;
            if (compressed) {
                void blue.exportMultipleSheetsAsExcel(params);
                blob = await objectUrls.pullBlob();
            } else {
                blob = getMultipleSheetsAsExcel(params);
            }
            const { getFont, getFormat } = await readWorkbook(blob);
            for (const [sheet, color] of [
                [1, 'FF0000FF'],
                [2, 'FFFF0000'],
                [3, 'FFFF0000'],
            ] as const) {
                for (const ref of ['A1', 'A2', 'B2']) {
                    expect(getFont(ref, sheet).querySelector('color')!.getAttribute('rgb')).toBe(color);
                }
                expect(getFont('A1', sheet).querySelector('b')).not.toBeNull();
                expect(getFont('B2', sheet).querySelector('i')).not.toBeNull();
            }
            expect(getFormat('A2', 2)).toBe(getFormat('A2', 3));
            expect(getFormat('B2', 2)).toBe(getFormat('B2', 3));

            const green = makeGrid('green', '#008000');
            const next = await readWorkbook(green.getDataAsExcel());
            expect(next.getFont('A2').querySelector('color')!.getAttribute('rgb')).toBe('FF008000');
            expect(next.getFont('A2').querySelector('sz')!.getAttribute('val')).toBe('11');
        }
    );

    test('does not confuse customer IDs with generated style IDs or combinations', async () => {
        const excelStyles: ExcelStyle[] = [
            { id: 'a-b', font: { color: '#FF0000' } },
            { id: 'c', font: { bold: true } },
            { id: 'a', font: { color: '#0000FF' } },
            { id: 'b-c', font: { italic: true } },
            { id: 'mixedStyle1', font: { color: '#008000' } },
            { id: 'constructor', font: { color: '#800080' } },
        ];
        const api = gridsManager.createGrid('style-id-collisions', {
            columnDefs: [
                { colId: 'red', cellClass: ['a-b', 'c'], valueGetter: () => 'Red' },
                { colId: 'blue', cellClass: ['a', 'b-c'], valueGetter: () => 'Blue' },
                { colId: 'green', cellClass: 'mixedStyle1', valueGetter: () => 'Green' },
                { colId: 'purple', cellClass: 'constructor', valueGetter: () => 'Purple' },
            ],
            rowData: [{}],
            excelStyles,
        });
        const { getFont } = await readWorkbook(api.getDataAsExcel());
        for (const [ref, color] of [
            ['A2', 'FFFF0000'],
            ['B2', 'FF0000FF'],
            ['C2', 'FF008000'],
            ['D2', 'FF800080'],
        ]) {
            expect(getFont(ref).querySelector('color')!.getAttribute('rgb')).toBe(color);
        }
        expect(getFont('A2').querySelector('b')).not.toBeNull();
        expect(getFont('B2').querySelector('i')).not.toBeNull();
    });

    test('keeps customer styles distinct from quote-prefix and spanning-header styles', async () => {
        const api = gridsManager.createGrid('internal-style-ids', {
            columnDefs: [
                { headerName: 'Group', children: [{ field: 'value' }] },
                { field: 'quoted', cellClass: '_quotePrefix', headerClass: '_agSpanningHeader' },
            ],
            rowData: [{ value: 'Text', quoted: "'Quoted" }],
            excelStyles: [
                { id: '_quotePrefix', font: { color: '#FF0000' } },
                { id: '_agSpanningHeader', font: { bold: true } },
            ],
        });
        const { getFont, getFormat } = await readWorkbook(api.getDataAsExcel());
        expect(getFont('B1').querySelector('b')).not.toBeNull();
        expect(getFormat('B1').querySelector('alignment')!.getAttribute('vertical')).toBe('center');
        expect(getFont('B3').querySelector('color')!.getAttribute('rgb')).toBe('FFFF0000');
        expect(getFormat('B3').getAttribute('quotePrefix')).toBe('1');
    });

    test('deduplicates formatting without losing value types, alignment, borders, fills or protection', async () => {
        const base: ExcelStyle = {
            id: 'cell',
            font: { color: '#123456', size: 15 },
            interior: { pattern: 'Solid', color: '#FFFF00' },
            borders: { borderBottom: { lineStyle: 'Continuous', weight: 2, color: '#000000' } },
            alignment: {
                horizontal: 'Right',
                vertical: 'Center',
                wrapText: true,
                indent: 1,
                readingOrder: 'RightToLeft',
                rotate: 30,
                shrinkToFit: true,
            },
            numberFormat: { format: '0.0000' },
            protection: { protected: false, hideFormula: true },
        };
        const api = gridsManager.createGrid('format-identity', {
            columnDefs: [
                { colId: 'number', valueGetter: () => 12.5, cellClass: 'number' },
                { colId: 'string', valueGetter: () => 12.5, cellClass: 'string' },
                { colId: 'override', valueGetter: () => 12.5, cellClass: 'override' },
            ],
            rowData: [{}],
            excelStyles: [
                base,
                { id: 'number', dataType: 'Number' },
                { id: 'string', dataType: 'String' },
                {
                    id: 'override',
                    alignment: { wrapText: false, indent: 0 },
                    protection: { protected: true, hideFormula: false },
                },
            ],
        });
        const { styles, getFormat, data } = await readWorkbook(api.getDataAsExcel());
        const numberFormat = getFormat('A2');
        expect(numberFormat).toBe(getFormat('B2'));
        expect(numberFormat).not.toBe(getFormat('C2'));
        const numberFormatId = numberFormat.getAttribute('numFmtId');
        expect(styles.querySelector(`numFmt[numFmtId="${numberFormatId}"]`)!.getAttribute('formatCode')).toBe('0.0000');
        const fill = styles.querySelectorAll('fills > fill')[Number(numberFormat.getAttribute('fillId'))];
        expect(fill.querySelector('patternFill')!.getAttribute('patternType')).toBe('solid');
        expect(fill.querySelector('fgColor')!.getAttribute('rgb')).toBe('FFFFFF00');
        const border = styles.querySelectorAll('borders > border')[Number(numberFormat.getAttribute('borderId'))];
        expect(border.querySelector('bottom')!.getAttribute('style')).toBe('medium');
        expect(border.querySelector('bottom > color')!.getAttribute('rgb')).toBe('FF000000');
        const alignment = numberFormat.querySelector('alignment')!;
        expect(Object.fromEntries(Array.from(alignment.attributes, ({ name, value }) => [name, value]))).toEqual({
            horizontal: 'right',
            vertical: 'center',
            wrapText: 'true',
            indent: '1',
            readingOrder: '2',
            textRotation: '30',
            shrinkToFit: 'true',
        });
        expect(numberFormat.querySelector('protection')!.getAttribute('locked')).toBe('0');
        expect(numberFormat.querySelector('protection')!.getAttribute('hidden')).toBe('1');
        expect(getFormat('C2').querySelector('alignment')!.getAttribute('indent')).toBe('0');
        expect(getFormat('C2').querySelector('alignment')!.hasAttribute('wrapText')).toBe(false);
        expect(getFormat('C2').querySelector('protection')!.getAttribute('locked')).toBe('1');
        expect(getFormat('C2').querySelector('protection')!.getAttribute('hidden')).toBe('0');
        const workbook = XLSX.read(data, { type: 'array' });
        expect(workbook.Sheets[workbook.SheetNames[0]].A2.t).toBe('n');
        expect(workbook.Sheets[workbook.SheetNames[0]].B2.t).toBe('s');
    });

    test('resolves repeated style combinations in definition order without caching callbacks', async () => {
        const calls: CellClassParams[] = [];
        const rule = vi.fn(() => true);
        const api = gridsManager.createGrid('excel-style-combinations', {
            columnDefs: [
                {
                    field: 'value',
                    cellClass: (params) => {
                        calls.push(params);
                        return ['green', 'missing', 'red'];
                    },
                    cellClassRules: { green: rule },
                },
            ],
            rowData: [{ value: 'first' }, { value: 'second' }, { value: "'literal" }],
            excelStyles: [
                { id: 'cell', alignment: { vertical: 'Center' } },
                { id: 'red', font: { color: '#FF0000', bold: true } },
                { id: 'green', font: { color: '#00FF00' } },
            ],
        });
        calls.length = 0;
        rule.mockClear();

        const { data, readXml, styles } = await readWorkbook(api.getDataAsExcel());
        const sheet = readXml('/xl/worksheets/sheet1.xml');
        const styleIds = ['A2', 'A3', 'A4'].map((ref) =>
            Number(sheet.querySelector(`c[r="${ref}"]`)!.getAttribute('s'))
        );
        const formats = styles.querySelectorAll('cellXfs > xf');
        const normalStyle = formats[styleIds[0]];
        const quotedStyle = formats[styleIds[2]];
        const font = styles.querySelectorAll('fonts > font')[Number(normalStyle.getAttribute('fontId'))];

        expect(calls.map(({ value }) => value)).toEqual(['first', 'second', "'literal"]);
        expect(new Set(calls).size).toBe(3);
        expect(rule).toHaveBeenCalledTimes(3);
        expect(styleIds[0]).toBe(styleIds[1]);
        expect(quotedStyle.getAttribute('quotePrefix')).toBe('1');
        expect(quotedStyle.getAttribute('fontId')).toBe(normalStyle.getAttribute('fontId'));
        expect(normalStyle.querySelector('alignment')!.getAttribute('vertical')).toBe('center');
        expect(font.querySelector('color')!.getAttribute('rgb')).toBe('FF00FF00');
        expect(font.querySelector('b')).not.toBeNull();
        const workbook = XLSX.read(data, { type: 'array' });
        expect(workbook.Sheets[workbook.SheetNames[0]].A4.v).toBe('literal');
    });
});
