// @vitest-environment node
import * as XLSX from 'xlsx';

import { getWorkbookAsExcel, getWorkbookAsExcelCompressed } from './excelWorkbookWriter';
import { Workbook } from './excelXlsxFactory';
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
    test.each(['complete', 'fail'] as const)('notifies its owner once on %s after releasing resources', (action) => {
        const onClose = vi.fn((closed: Workbook) => {
            expect(closed.getSheets()).toEqual([]);
            expect(closed.sharedStrings.getTemplate().properties?.rawMap).toMatchObject({ count: 0, uniqueCount: 0 });
        });
        const workbook = new Workbook(onClose);
        workbook.addWorksheet([], worksheet('Sheet', 'Value'));
        expect(onClose).not.toHaveBeenCalled();

        workbook[action]();
        workbook[action]();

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

        const blob = compressed ? await getWorkbookAsExcelCompressed(workbook) : getWorkbookAsExcel(workbook);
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
        const result = await readWorkbook(getWorkbookAsExcel(workbook));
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

        const secondBlob = compressed ? getWorkbookAsExcelCompressed(second) : getWorkbookAsExcel(second);
        const firstBlob = compressed
            ? getWorkbookAsExcelCompressed(first, {}, { sheets: [laterSheet, firstSheet] })
            : getWorkbookAsExcel(first, {}, { sheets: [laterSheet, firstSheet] });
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

    test.each(['reverse', 'subset'])('uses sheet identity when XML is identical: %s', async (selection) => {
        const workbook = new Workbook();
        const first = workbook.addWorksheet([], worksheet('First', 'same value'));
        const second = workbook.addWorksheet([], worksheet('Second', 'same value'));
        expect(first.xml).toBe(second.xml);
        const selected = selection === 'reverse' ? [second, first] : [second];

        const result = await readWorkbook(getWorkbookAsExcel(workbook, {}, { sheets: selected }));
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
        const result = await readWorkbook(getWorkbookAsExcel(workbook, {}, selection));

        expect(result.workbook.Sheets.A.A1.v).toBe('Repeated');
        expect(result.workbook.Sheets.B.A1.v).toBe('Repeated');
        expect(a.xml).toContain('<v>1</v>');
        const strings = result.xml('/xl/sharedStrings.xml');
        expect(strings).not.toContain('Private');
        expect(strings).not.toContain('Before edit');
        expect(strings).toContain('uniqueCount="1"');
        expect(strings).toContain('count="2"');
    });

    test('a packaging failure only terminates its own workbook', async () => {
        const failed = new Workbook();
        failed.addWorksheet([], worksheet('Failed', 'failed value'));
        const other = new Workbook();
        other.addWorksheet([], worksheet('Other', 'other value'));
        const failure = new Error('Metadata could not be read');

        expect(() =>
            getWorkbookAsExcel(failed, {
                customMetadata: {
                    get status(): string {
                        throw failure;
                    },
                },
            })
        ).toThrow(failure);
        expect(() => failed.addWorksheet([], worksheet('Retry', 'value'))).toThrow('failed');
        const result = await readWorkbook(getWorkbookAsExcel(other));
        expect(result.workbook.SheetNames).toEqual(['Other']);
        expect(result.workbook.Sheets.Other.A1.v).toBe('other value');
        expect(result.xml('/xl/sharedStrings.xml')).not.toContain('failed value');
    });

    test('rejects foreign sheet handles without consuming their owner', async () => {
        const owner = new Workbook();
        const sheet = owner.addWorksheet([], worksheet('Owned', 'owned value'));
        const other = new Workbook();
        other.addWorksheet([], worksheet('Other', 'other value'));

        expect(() => getWorkbookAsExcel(other, {}, { sheets: [sheet] })).toThrow('sheetSelection');
        const result = await readWorkbook(getWorkbookAsExcel(owner));
        expect(result.workbook.SheetNames).toEqual(['Owned']);
        expect(result.workbook.Sheets.Owned.A1.v).toBe('owned value');
    });

    test('rejects duplicate sheet handles', () => {
        const workbook = new Workbook();
        const sheet = workbook.addWorksheet([], worksheet('Once', 'value'));
        expect(() => getWorkbookAsExcel(workbook, {}, { sheets: [sheet, sheet] })).toThrow('sheetSelection');
    });

    test('rejects changes and repeated writes while compression is in progress', async () => {
        const workbook = new Workbook();
        workbook.addWorksheet([], worksheet('Original', 'original value'));
        const output = getWorkbookAsExcelCompressed(workbook);

        expect(() => workbook.addWorksheet([], worksheet('Too late', 'value'))).toThrow('writing');
        expect(() => getWorkbookAsExcel(workbook)).toThrow('writing');

        const result = await readWorkbook(await output);
        expect(result.workbook.SheetNames).toEqual(['Original']);
        expect(result.workbook.Sheets.Original.A1.v).toBe('original value');
        expect(() => getWorkbookAsExcel(workbook)).toThrow('complete');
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

        await expect(getWorkbookAsExcelCompressed(failed)).rejects.toThrow();
        expect(() => failed.addWorksheet([], worksheet('Retry', 'value'))).toThrow('failed');
        const result = await readWorkbook(await getWorkbookAsExcelCompressed(other));
        expect(result.workbook.Sheets.Other.A1.v).toBe('other value');
    });
});
