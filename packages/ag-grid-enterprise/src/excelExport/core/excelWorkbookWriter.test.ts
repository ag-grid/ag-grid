// @vitest-environment node
import * as XLSX from 'xlsx';

import * as excelImage from './assets/excelImage';
import worksheetFactory from './ooxml/worksheet';
import { createReport, pivotFixture as pivot } from './test/workbookFixture';
import { Workbook } from './workbook';
import type { ResolvedWorksheet } from './workbookTypes';

const worksheet = (name: string, value: string): ResolvedWorksheet => ({
    name,
    table: {
        columns: [{ width: 100 }],
        rows: [{ cells: [{ data: { type: 's', value }, styleId: 'shared' }] }],
    },
});

const readWorkbook = async (blob: Blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const zip = XLSX.CFB.read(bytes, { type: 'array' });
    return {
        workbook: XLSX.read(bytes, { type: 'array' }),
        zip,
        xml: (path: string) => new TextDecoder().decode(XLSX.CFB.find(zip, path).content),
    };
};

describe('isolated Excel workbook writer', () => {
    test('binds each PivotTable to its final source table after reordering and compression', async () => {
        const book = new Workbook();
        const a = book.addPivotReport(pivot, [['A', true, 5]]);
        const b = book.addPivotReport(pivot, [['B', false, 9]]);
        const { workbook, xml } = await readWorkbook(
            await book.writeCompressed({}, { sheets: [a.report, b.source, b.report, a.source] })
        );
        expect(workbook.SheetNames).toEqual(['Report', 'Data_1', 'Report_1', 'Data']);
        expect(xml('/xl/pivotTables/pivotTable2.xml')).toContain('name="Sales_2"');
        expect(xml('/xl/pivotCache/pivotCacheDefinition1.xml')).toContain('worksheetSource name="Orders_2"');
        expect(xml('/xl/pivotCache/pivotCacheDefinition2.xml')).toContain('worksheetSource name="Orders"');
        expect(xml('/xl/pivotCache/pivotCacheRecords1.xml').replaceAll(/>\s+</g, '><')).toContain(
            '<x v="0"/><x v="0"/><n v="5"/>'
        );
        const rels = xml('/xl/_rels/workbook.xml.rels');
        const ids = Array.from(rels.matchAll(/ Id="([^"]+)"/g), (match) => match[1]);
        expect(new Set(ids).size).toBe(ids.length);
        const caches = Array.from(xml('/xl/workbook.xml').matchAll(/<pivotCache cacheId="(\d+)" r:id="([^"]+)"/g));
        expect(caches).toHaveLength(2);
        for (const [, cacheId, id] of caches) {
            expect(rels).toMatch(
                new RegExp(`Id="${id}" [^>]*Target="pivotCache/pivotCacheDefinition${Number(cacheId) + 1}.xml"`)
            );
        }
    });

    test('removes excluded reports, source data and caches together', async () => {
        const book = new Workbook();
        book.addPivotReport(pivot, [['Excluded', false, 10]]);
        const { report, source } = book.addPivotReport(pivot, [['Retained', true, 2]]);
        const { xml, zip } = await readWorkbook(book.write({}, { sheets: [report, source] }));
        expect(xml('/xl/sharedStrings.xml')).not.toContain('Excluded');
        expect(xml('/xl/pivotCache/pivotCacheDefinition1.xml')).toContain('worksheetSource name="Orders"');
        expect(zip.FullPaths).not.toContain('Root Entry/xl/pivotTables/pivotTable2.xml');
    });

    test.each(['missing', 'edit'] as const)('rejects a detached PivotTable source (%s)', (action) => {
        const book = new Workbook();
        const { report, source } = book.addPivotReport(pivot, [['A', true, 1]]);
        const selection =
            action === 'missing'
                ? { sheets: [report] }
                : { sheets: [report, source], xmlOverrides: new Map([[source, source.xml.replace('>1<', '>2<')]]) };
        expect(() => book.write({}, selection)).toThrow('sheetSelection');
        expect(() => book.write()).toThrow('failed');
    });

    test('keeps date cache records in sync with worksheet serials around the 1900 leap-year boundary', async () => {
        const book = new Workbook();
        book.addPivotReport({ ...pivot, values: [{ field: 2, summary: 'min', caption: 'Earliest' }] }, [
            ['A', true, new Date('1900-02-28T12:00:00Z')],
            ['A', true, new Date('1900-03-01T00:00:00Z')],
        ]);
        const { workbook, xml } = await readWorkbook(book.write());
        expect(workbook.Sheets.Data.C2.v).toBe(59.5);
        expect(workbook.Sheets.Data.C3.v).toBe(61);
        expect(workbook.Sheets.Report.B3.v).toBe(59.5);
        expect(xml('/xl/pivotCache/pivotCacheRecords1.xml')).toContain('<d v="1900-02-28T12:00:00.000"');
    });

    test('snapshots reused typed rows before sorting shared cache indices', async () => {
        const book = new Workbook();
        function* records() {
            const date = new Date('2024-01-02T03:04:05.678Z');
            const row = ['B', true, date];
            yield row;
            date.setUTCDate(3);
            row[0] = 'A';
            row[1] = false;
            yield row;
        }
        book.addPivotReport(
            {
                ...pivot,
                rows: [{ field: 0, subtotals: false, sort: 'ascending' }],
                values: [{ field: 2, summary: 'max', caption: 'Latest' }],
            },
            records()
        );
        const { workbook, xml } = await readWorkbook(book.write());
        expect(workbook.Sheets.Data.A2.v).toBe('B');
        expect(workbook.Sheets.Data.A3.v).toBe('A');
        expect(workbook.Sheets.Data.C3.v - workbook.Sheets.Data.C2.v).toBe(1);
        const cache = xml('/xl/pivotCache/pivotCacheRecords1.xml').replaceAll(/>\s+</g, '><');
        expect(cache).toContain('<r><x v="1"/><x v="0"/><d v="2024-01-02T03:04:05.678"/></r>');
        expect(cache).toContain('<r><x v="0"/><x v="1"/><d v="2024-01-03T03:04:05.678"/></r>');
    });

    test('resolves sparse merges, styled placeholders and subsequent columns from the same position', async () => {
        const book = new Workbook();
        const sheet = worksheet('Sparse', 'First');
        sheet.table.columns = Array.from({ length: 11 }, () => ({ width: 100 }));
        sheet.table.rows[0].cells[0].mergeAcross = 1;
        sheet.table.rows[0].cells.push(
            { columnIndex: 4, mergeAcross: 2, mergeDown: 1, styleId: 'shared', data: { type: 's', value: 'Second' } },
            { data: { type: 's', value: 'Next' } },
            { columnIndex: 10, mergeDown: 1, data: { type: 's', value: 'Last' } }
        );
        book.addWorksheet([{ id: 'shared', font: { bold: true } }], sheet);
        const { workbook, xml } = await readWorkbook(book.write());
        expect(workbook.Sheets.Sparse.H1.v).toBe('Next');
        expect(workbook.Sheets.Sparse.K1.v).toBe('Last');
        const content = xml('/xl/worksheets/sheet1.xml');
        expect(content).toContain('ref="E1:G2"');
        expect(content).toContain('ref="K1:K2"');
        expect(content).toMatch(/<c r="F1" [^>]*s="1"/);
        expect(content).toMatch(/<c r="G1" [^>]*s="1"/);
    });

    test('validates the record stream before reserving either worksheet', () => {
        const book = new Workbook();
        expect(() => book.addPivotReport(pivot, [['A', true, Number.NaN]])).toThrow('pivot');
        expect(book.getSheets()).toEqual([]);
        expect(() => book.addPivotReport(pivot, [['B', false, 2]])).not.toThrow();
    });

    test.each([false, true])(
        'packages a styled report with sheet-local resources (compressed: %s)',
        async (compressed) => {
            const book = createReport();
            const { workbook, xml, zip } = await readWorkbook(compressed ? await book.writeCompressed() : book.write());
            expect(workbook.SheetNames).toEqual(['Sales', 'Summary']);
            expect(workbook.Sheets.Sales.A2.v).toBe('North & West');
            expect(workbook.Sheets.Sales.B2.v).toBe(42);
            expect(workbook.Sheets.Summary.A1.f).toBe('Sales!B2');
            expect(xml('/xl/worksheets/sheet1.xml')).toMatch(/<c r="B2" [^>]*s="1"/);
            expect(xml('/xl/worksheets/sheet2.xml')).toMatch(/<c r="A1" [^>]*s="2"/);
            expect(xml('/xl/styles.xml')).toContain('numFmtId="4"');
            expect(xml('/xl/comments1.xml')).toContain('Quarterly sales');
            expect(xml('/xl/tables/table1.xml')).toContain('ref="A1:B2"');
            expect(xml('/xl/drawings/_rels/drawing1.xml.rels')).toContain('../media/image1.png');
            expect(zip.FullPaths).toContain('Root Entry/xl/media/image1.png');
            expect(zip.FullPaths).not.toContain('Root Entry/xl/worksheets/_rels/sheet2.xml.rels');
            expect(xml('/docProps/core.xml')).not.toContain('AG Grid');
        }
    );

    test('can reuse frozen worksheet input without retaining a mutable document handle', async () => {
        const book = new Workbook();
        const input = worksheet('Report', 'Original');
        const { columns, rows } = input.table;
        const cell = rows[0].cells[0];
        cell.mergeAcross = 1;
        cell.collapsibleRanges = [[0, 1]];
        Object.freeze(cell.data);
        Object.freeze(cell);
        Object.freeze(rows[0].cells);
        Object.freeze(columns[0]);
        Object.freeze(columns);
        const first = book.addWorksheet([], input);
        const second = book.addWorksheet([], input);
        expect(first.xml).toBe(second.xml);
        expect(Object.isFrozen(first)).toBe(true);
        expect(first).not.toHaveProperty('resources');
        const { workbook } = await readWorkbook(book.write());
        expect(workbook.Sheets.Report.A1.v).toBe('Original');
        expect(workbook.Sheets.Report_1.A1.v).toBe('Original');
    });

    test('rejects unsupported compression without affecting uncompressed writes', async () => {
        const compressed = createReport();
        vi.stubGlobal('CompressionStream', undefined);
        try {
            await expect(compressed.writeCompressed()).rejects.toThrow();
            expect(() => compressed.write()).toThrow('failed');
            const { workbook } = await readWorkbook(createReport().write());
            expect(workbook.SheetNames).toEqual(['Sales', 'Summary']);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    test.each(['write', 'dispose'] as const)('notifies its owner once on %s after releasing resources', (action) => {
        const onClose = vi.fn((closed: Workbook) => {
            expect(closed.getSheets()).toEqual([]);
        });
        const workbook = new Workbook(onClose);
        workbook.addWorksheet([], worksheet('Sheet', 'Value'));
        expect(onClose).not.toHaveBeenCalled();

        workbook[action]();
        workbook.dispose();

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledWith(workbook);
    });

    test.each([false, true])('writes resolved data without a Grid or DOM (compressed: %s)', async (compressed) => {
        expect(typeof window).toBe('undefined');
        expect(typeof document).toBe('undefined');
        const workbook = new Workbook();
        workbook.addWorksheet([], {
            name: 'Application data',
            table: {
                columns: [{ width: 100 }, { width: 100 }],
                rows: [
                    {
                        cells: [
                            { data: { type: 's', value: 'Name & value' } },
                            { data: { type: 's', value: 'Total' } },
                        ],
                    },
                    { cells: [{ data: { type: 's', value: 'Record' } }, { data: { type: 'n', value: '42' } }] },
                ],
            },
        });

        const blob = compressed ? await workbook.writeCompressed() : workbook.write();
        const result = await readWorkbook(blob);
        expect(result.workbook.SheetNames).toEqual(['Application data']);
        expect(XLSX.utils.sheet_to_json(result.workbook.Sheets['Application data'], { header: 1 })).toEqual([
            ['Name & value', 'Total'],
            ['Record', 42],
        ]);
        expect(() => workbook.addWorksheet([], worksheet('Later', 'value'))).toThrow('complete');
    });

    test('keeps inline text, shared strings and formulas distinct in worksheet XML', async () => {
        const workbook = new Workbook();
        const sheet = workbook.addWorksheet([], {
            name: 'Values',
            table: {
                columns: [{}, {}, {}],
                rows: [
                    {
                        cells: [
                            { data: { type: 'inlineStr', value: 'A & B' } },
                            { data: { type: 's', value: 'Shared' } },
                            { data: { type: 'f', value: 'A1&B1' } },
                        ],
                    },
                ],
            },
        });
        expect(sheet.xml).toMatch(/<c r="A1" t="inlineStr">\s*<is>\s*<t>A &amp; B<\/t>/);
        expect(sheet.xml).toMatch(/<c r="B1" t="s">\s*<v>0<\/v>/);
        expect(sheet.xml).toMatch(/<c r="C1" t="str">\s*<f>A1&amp;B1<\/f>/);
        const result = await readWorkbook(workbook.write());
        expect(result.xml('/xl/worksheets/sheet1.xml')).toBe(sheet.xml);
        expect(result.workbook.Sheets.Values.A1.v).toBe('A & B');
        expect(result.workbook.Sheets.Values.B1.v).toBe('Shared');
    });

    test.each([false, true])('isolates interleaved strings, styles and images (compressed: %s)', async (compressed) => {
        const first = new Workbook();
        const firstSheet = first.addWorksheet(
            [{ id: 'shared', font: { color: '#112233' } }],
            worksheet('First', 'first value'),
            {
                images: [
                    {
                        id: 'same-image-id',
                        imageType: 'png',
                        base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
                        width: 1,
                        height: 1,
                        position: { row: 1, column: 1 },
                    },
                ],
            }
        );
        const second = new Workbook();
        second.addWorksheet([{ id: 'shared', font: { color: '#445566' } }], worksheet('Second', 'second value'), {
            images: [
                {
                    id: 'same-image-id',
                    imageType: 'gif',
                    base64: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
                    width: 1,
                    height: 1,
                    position: { row: 1, column: 1 },
                },
            ],
        });
        const laterSheet = first.addWorksheet(
            [{ id: 'shared', font: { bold: true } }],
            worksheet('Later', 'later value')
        );

        const secondBlob = compressed ? second.writeCompressed() : second.write();
        const firstBlob = compressed
            ? first.writeCompressed({}, { sheets: [laterSheet, firstSheet] })
            : first.write({}, { sheets: [laterSheet, firstSheet] });
        const [firstResult, secondResult] = await Promise.all([firstBlob, secondBlob]);
        const a = await readWorkbook(firstResult);
        const b = await readWorkbook(secondResult);
        expect(a.workbook.SheetNames).toEqual(['Later', 'First']);
        expect(a.workbook.Sheets.First.A1.v).toBe('first value');
        expect(a.workbook.Sheets.Later.A1.v).toBe('later value');
        expect(b.workbook.SheetNames).toEqual(['Second']);
        expect(b.workbook.Sheets.Second.A1.v).toBe('second value');
        expect(a.xml('/xl/sharedStrings.xml')).not.toContain('second value');
        expect(b.xml('/xl/sharedStrings.xml')).not.toContain('first value');
        expect(a.xml('/xl/styles.xml')).toContain('FF112233');
        expect(a.xml('/xl/styles.xml')).not.toContain('FF445566');
        expect(b.xml('/xl/styles.xml')).toContain('FF445566');
        expect(b.xml('/xl/styles.xml')).not.toContain('FF112233');
        expect(a.zip.FullPaths.filter((path: string) => /\/media\/image/.test(path))).toEqual([
            'Root Entry/xl/media/image1.png',
        ]);
        expect(b.zip.FullPaths.filter((path: string) => /\/media\/image/.test(path))).toEqual([
            'Root Entry/xl/media/image1.gif',
        ]);
        expect(a.xml('/xl/drawings/_rels/drawing1.xml.rels')).toContain('../media/image1.png');
        expect(b.xml('/xl/drawings/_rels/drawing1.xml.rels')).toContain('../media/image1.gif');
    });

    test('omits the drawing when no requested images resolve to placements', async () => {
        const workbook = new Workbook();
        const resolve = vi.spyOn(excelImage, 'resolveExcelImages').mockReturnValueOnce([]);
        try {
            workbook.addWorksheet([], worksheet('Filtered', 'Value'), {
                images: [{ id: 'logo', imageType: 'png', base64: 'AA==' }],
            });
        } finally {
            resolve.mockRestore();
        }
        const { xml, zip } = await readWorkbook(workbook.write());
        expect(xml('/xl/worksheets/sheet1.xml')).not.toContain('<drawing');
        expect(xml('/[Content_Types].xml')).not.toContain('/xl/drawings/');
        expect(zip.FullPaths).not.toContain('Root Entry/xl/worksheets/_rels/sheet1.xml.rels');
    });

    test('packages a recorded drawing even if its placements are filtered after serialisation', async () => {
        const workbook = new Workbook();
        const template = vi.spyOn(worksheetFactory, 'getTemplate');
        try {
            workbook.addWorksheet([], worksheet('Recorded', 'Value'), {
                images: [{ id: 'logo', imageType: 'png', base64: 'data:image/png;base64,AA==' }],
            });
            template.mock.calls[0][0].resources.images.length = 0;
        } finally {
            template.mockRestore();
        }
        const { xml } = await readWorkbook(workbook.write());
        expect(xml('/xl/worksheets/sheet1.xml')).toContain('<drawing r:id="rId1"');
        expect(xml('/xl/worksheets/_rels/sheet1.xml.rels')).toMatch(
            /Id="rId1"[^>]*Target="\.\.\/drawings\/drawing1.xml"/
        );
        expect(xml('/xl/drawings/drawing1.xml')).toContain('<xdr:wsDr');
        expect(xml('/xl/drawings/_rels/drawing1.xml.rels')).toContain('../media/image1.png');
        expect(xml('/[Content_Types].xml')).toContain('/xl/drawings/drawing1.xml');
    });

    test.each(['reverse', 'subset'])('uses sheet identity when XML is identical: %s', async (selection) => {
        const workbook = new Workbook();
        const first = workbook.addWorksheet([], worksheet('First', 'same value'));
        const second = workbook.addWorksheet([], worksheet('Second', 'same value'));
        expect(first.xml).toBe(second.xml);
        const selected = selection === 'reverse' ? [second, first] : [second];

        const result = await readWorkbook(workbook.write({}, { sheets: selected }));
        expect(result.workbook.SheetNames).toEqual(selected.map((sheet) => sheet.name));
        expect(result.xml('/xl/_rels/workbook.xml.rels').match(/relationships\/worksheet"/g)).toHaveLength(
            selected.length
        );
        expect(result.zip.FullPaths.filter((path: string) => /\/worksheets\/sheet\d+\.xml$/.test(path))).toHaveLength(
            selected.length
        );
    });

    test('compacts string references from the final XML without mutating selected handles', async () => {
        const workbook = new Workbook();
        workbook.addWorksheet([], worksheet('Omitted', 'Private'));
        const a = workbook.addWorksheet([], worksheet('A', 'Before edit'));
        const b = workbook.addWorksheet([], worksheet('B', 'Repeated'));
        const edited = a.xml.replace('<v>1</v>', '<v>2</v>');
        expect(edited).not.toBe(a.xml);
        const selection = { sheets: [b, a], xmlOverrides: new Map([[a, edited]]) };
        const result = await readWorkbook(workbook.write({}, selection));

        expect(result.workbook.Sheets.A.A1.v).toBe('Repeated');
        expect(result.workbook.Sheets.B.A1.v).toBe('Repeated');
        expect(a.xml).toContain('<v>1</v>');
        const strings = result.xml('/xl/sharedStrings.xml');
        expect(strings).not.toContain('Private');
        expect(strings).not.toContain('Before edit');
        expect(strings).toContain('uniqueCount="1"');
        expect(strings).toContain('count="2"');
    });

    test('preserves edited XML and ignores string-like content in comments, CDATA and extensions', async () => {
        const workbook = new Workbook();
        workbook.addWorksheet([], worksheet('Omitted', 'Private'));
        const selected = workbook.addWorksheet([], worksheet('Visible', 'Public'));
        const fake = '<c t="s"><v>0</v></c>';
        const edited = selected.xml
            .replace('<worksheet ', '<worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ')
            .replace(
                /<c [^>]+>[\s\S]*?<\/c>/,
                `<x:c r="A1" t='s'><!-- value --><x:v> 1 </x:v></x:c><!--${fake}--><c r="B1" t="inlineStr"><is><t><![CDATA[${fake}]]></t></is></c>`
            )
            .replace(
                '</worksheet>',
                `<extLst><ext uri="other"><data xmlns="urn:other">${fake}</data></ext></extLst></worksheet>`
            );
        const blob = workbook.write(
            {},
            {
                sheets: [selected],
                xmlOverrides: new Map([[selected, edited]]),
            }
        );
        const { xml } = await readWorkbook(blob);
        expect(xml('/xl/worksheets/sheet1.xml')).toBe(edited.replace(' 1 </x:v>', ' 0 </x:v>'));
        expect(xml('/xl/sharedStrings.xml')).toContain('<t>Public</t>');
        expect(xml('/xl/sharedStrings.xml')).not.toContain('Private');
    });

    test.each([
        ['<!-- ref 9 -->1', '<!-- ref 9 -->0'],
        ['<![CDATA[1]]>', '<![CDATA[0]]>'],
        ['0<!-- ref -->1', '0<!-- ref -->'],
        ['&#49;', '0'],
    ])('remaps a shared index written as %s without disturbing markup', async (value, expected) => {
        const workbook = new Workbook();
        workbook.addWorksheet([], worksheet('Omitted', 'Private'));
        const sheet = workbook.addWorksheet([], worksheet('Visible', 'Public'));
        const edited = sheet.xml.replace('<v>1</v>', `<v>${value}</v>`);
        const result = await readWorkbook(
            workbook.write(
                {},
                {
                    sheets: [sheet],
                    xmlOverrides: new Map([[sheet, edited]]),
                }
            )
        );
        expect(result.xml('/xl/worksheets/sheet1.xml')).toBe(sheet.xml.replace('<v>1</v>', `<v>${expected}</v>`));
        expect(result.xml('/xl/sharedStrings.xml')).not.toContain('Private');
    });

    test('does not convert an empty shared-string cell to index zero in a subset', async () => {
        const workbook = new Workbook();
        workbook.addWorksheet([], worksheet('Omitted', 'Private'));
        const sheet = workbook.addWorksheet([], worksheet('Visible', ''));
        const result = await readWorkbook(workbook.write({}, { sheets: [sheet] }));
        expect(result.xml('/xl/worksheets/sheet1.xml')).toBe(sheet.xml);
        expect(result.xml('/xl/sharedStrings.xml')).toContain('uniqueCount="0"');
    });

    test('a packaging failure only terminates its own workbook', async () => {
        const failed = new Workbook();
        failed.addWorksheet([], worksheet('Failed', 'failed value'));
        const other = new Workbook();
        other.addWorksheet([], worksheet('Other', 'other value'));
        const failure = new Error('Metadata could not be read');

        expect(() =>
            failed.write({
                customMetadata: {
                    get status(): string {
                        throw failure;
                    },
                },
            })
        ).toThrow(failure);
        expect(() => failed.addWorksheet([], worksheet('Retry', 'value'))).toThrow('failed');
        const result = await readWorkbook(other.write());
        expect(result.workbook.SheetNames).toEqual(['Other']);
        expect(result.workbook.Sheets.Other.A1.v).toBe('other value');
        expect(result.xml('/xl/sharedStrings.xml')).not.toContain('failed value');
    });

    test('rejects foreign sheet handles without consuming their owner', async () => {
        const owner = new Workbook();
        const sheet = owner.addWorksheet([], worksheet('Owned', 'owned value'));
        const other = new Workbook();
        other.addWorksheet([], worksheet('Other', 'other value'));

        expect(() => other.write({}, { sheets: [sheet] })).toThrow('sheetSelection');
        const result = await readWorkbook(owner.write());
        expect(result.workbook.SheetNames).toEqual(['Owned']);
        expect(result.workbook.Sheets.Owned.A1.v).toBe('owned value');
    });

    test('rejects an override for an unselected sheet without consuming the workbook', async () => {
        const book = new Workbook();
        const first = book.addWorksheet([], worksheet('A & B', 'First'));
        const other = book.addWorksheet([], worksheet('Other', 'Second'));
        expect(first.name).toBe('A & B');
        expect(() => book.write({}, { sheets: [first], xmlOverrides: new Map([[other, first.xml]]) })).toThrow(
            'sheetSelection'
        );
        const { workbook } = await readWorkbook(book.write());
        expect(workbook.SheetNames).toEqual(['A & B', 'Other']);
    });

    test('rejects duplicate sheet handles', () => {
        const workbook = new Workbook();
        const sheet = workbook.addWorksheet([], worksheet('Once', 'value'));
        expect(() => workbook.write({}, { sheets: [sheet, sheet] })).toThrow('sheetSelection');
    });

    test('rejects changes and repeated writes while compression is in progress', async () => {
        const workbook = new Workbook();
        workbook.addWorksheet([], worksheet('Original', 'original value'));
        const output = workbook.writeCompressed();

        expect(() => workbook.addWorksheet([], worksheet('Too late', 'value'))).toThrow('writing');
        expect(() => workbook.write()).toThrow('writing');

        const result = await readWorkbook(await output);
        expect(result.workbook.SheetNames).toEqual(['Original']);
        expect(result.workbook.Sheets.Original.A1.v).toBe('original value');
        expect(() => workbook.write()).toThrow('complete');
    });

    test('releases a workbook after asynchronous packaging fails without affecting another job', async () => {
        const failed = new Workbook();
        failed.addWorksheet([], worksheet('Failed', 'failed value'), {
            images: [
                {
                    id: 'invalid-image',
                    imageType: 'png',
                    base64: 'data:image/png;base64,%%%',
                    width: 1,
                    height: 1,
                    position: { row: 1, column: 1 },
                },
            ],
        });
        const other = new Workbook();
        other.addWorksheet([], worksheet('Other', 'other value'));

        await expect(failed.writeCompressed()).rejects.toThrow();
        expect(() => failed.addWorksheet([], worksheet('Retry', 'value'))).toThrow('failed');
        const result = await readWorkbook(await other.writeCompressed());
        expect(result.workbook.Sheets.Other.A1.v).toBe('other value');
    });
});
