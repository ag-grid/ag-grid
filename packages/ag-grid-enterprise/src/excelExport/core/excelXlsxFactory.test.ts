// @vitest-environment node
import * as XLSX from 'xlsx';

import { createXlsxComments, createXlsxCustomProperties, createXlsxWorkbook } from './excelXlsxFactory';
import { Workbook } from './workbook';

const basicWorksheet = (name: string, cellValue: string = '1') => ({
    name,
    table: {
        columns: [{ width: 100 }],
        rows: [{ cells: [{ data: { type: 'n' as const, value: cellValue } }] }],
    },
});

const readParts = async (blob: Blob) => {
    const zip = XLSX.CFB.read(new Uint8Array(await blob.arrayBuffer()), { type: 'array' });
    return (path: string) => new TextDecoder().decode(XLSX.CFB.find(zip, path).content);
};

describe('excelXlsxFactory Workbook', () => {
    it('orders multi-sheet exports according to supplied data array', () => {
        const workbook = new Workbook();
        const sheetA = workbook.addWorksheet([], basicWorksheet('First', '1'));
        const sheetB = workbook.addWorksheet([], basicWorksheet('Second', '2'));

        // export with reversed order
        const workbookXml = createXlsxWorkbook([sheetB, sheetA], 0);
        expect(Array.from(workbookXml.matchAll(/<sheet\b[^>]*\bname="([^"]+)"/g), (match) => match[1])).toEqual([
            'Second',
            'First',
        ]);
        expect(workbook.getSheets().map((sheet) => sheet.name)).toEqual(['First', 'Second']);
    });

    it('writes frozen panes and RTL sheet view markers', () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet([], basicWorksheet('Frozen'), {
            frozenRowCount: 1,
            frozenColumnCount: 1,
            rightToLeft: true,
        });

        expect(worksheetXml).toMatch(/rightToLeft="1"/);
        expect(worksheetXml).toMatch(/<pane\b(?=[^>]*xSplit="1")(?=[^>]*ySplit="1")(?=[^>]*topLeftCell="B2")/);
    });

    it('applies header/footer token replacements', () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet([], basicWorksheet('HeaderFooter'), {
            headerFooterConfig: {
                all: {
                    header: [{ value: 'Page &[Page]' }],
                },
            },
        });

        expect(worksheetXml).toMatch(/&(amp;)?P/);
    });

    it('writes sheet protection when enabled', () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet([], basicWorksheet('Protected'), { protectSheet: true });

        expect(worksheetXml).toMatch(/<sheetProtection\b[^>]*sheet="1"/);
    });

    it('writes sheet protection settings and password hash', () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet([], basicWorksheet('Protected'), {
            protectSheet: {
                password: 'password',
                formatCells: true,
                selectLockedCells: false,
            },
        });

        expect(worksheetXml).toMatch(/<sheetProtection\b[^>]*password="83AF"/);
        expect(worksheetXml).toMatch(/formatCells="0"/);
        expect(worksheetXml).toMatch(/selectLockedCells="1"/);
    });

    it('adds drawing relationship when body images are present', () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet([], basicWorksheet('Images'), {
            images: [
                {
                    id: 'img-1',
                    base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
                    imageType: 'png',
                    width: 10,
                    height: 10,
                    position: { row: 1, column: 1 },
                },
            ],
        });

        expect(worksheetXml).toContain('<drawing');
    });

    it('falls back to the workbook author when a note author is not provided', async () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet([], {
            name: 'AuthorFallback',
            table: {
                columns: [{ width: 100 }],
                rows: [
                    {
                        cells: [
                            {
                                data: { type: 's', value: 'One' },
                                note: { text: 'Needs review' },
                            },
                        ],
                    },
                ],
            },
        });

        expect(worksheetXml).toContain('legacyDrawing');
        const xml = await readParts(workbook.write({ author: 'Workbook Author' }));
        expect(xml('/xl/comments1.xml')).toContain('<author>Workbook Author</author>');
    });

    it('omits bold author prefix when suppressPrependAuthorToNotes is true', () => {
        const comments = [{ ref: 'A1', text: 'Review this cell', author: 'Reviewer' }];
        const withAuthor = createXlsxComments(comments, 'Workbook Author');
        expect(withAuthor).toContain('<b/>');
        expect(withAuthor).toContain('Review this cell');

        const withoutAuthor = createXlsxComments(comments, 'Workbook Author', true);
        expect(withoutAuthor).toContain('Review this cell');
        expect(withoutAuthor).not.toContain('<b/>');
    });

    it('keeps comment data aligned when sheet order is reordered', async () => {
        const workbook = new Workbook();
        const sheetA = workbook.addWorksheet([], {
            name: 'First',
            table: {
                columns: [{ width: 100 }],
                rows: [{ cells: [{ data: { type: 's', value: 'A' }, note: { text: 'First note' } }] }],
            },
        });
        const sheetB = workbook.addWorksheet([], {
            name: 'Second',
            table: {
                columns: [{ width: 100 }],
                rows: [{ cells: [{ data: { type: 's', value: 'B' }, note: { text: 'Second note' } }] }],
            },
        });

        const selected = [sheetB, sheetA];

        expect(createXlsxWorkbook(selected, 0)).toMatch(/name="Second"[\s\S]*name="First"/);
        const xml = await readParts(workbook.write({}, { sheets: selected }));
        expect(xml('/xl/comments1.xml')).toContain('Second note');
        expect(xml('/xl/comments2.xml')).toContain('First note');
    });

    it('adds note and header/footer relationships on the same worksheet', async () => {
        const workbook = new Workbook();
        const { xml: worksheetXml } = workbook.addWorksheet(
            [],
            {
                name: 'Combined',
                table: {
                    columns: [{ width: 100 }],
                    rows: [{ cells: [{ data: { type: 's', value: 'One' }, note: { text: 'Cell note' } }] }],
                },
            },
            {
                headerFooterConfig: {
                    all: {
                        header: [
                            {
                                value: '&[Picture]',
                                image: {
                                    id: 'logo',
                                    base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
                                    imageType: 'png',
                                    width: 20,
                                    height: 20,
                                    brightness: 50,
                                    contrast: 50,
                                },
                            },
                        ],
                    },
                },
            }
        );

        expect(worksheetXml).toContain('legacyDrawing');
        expect(worksheetXml).toContain('legacyDrawingHF');
        const xml = await readParts(workbook.write());
        expect(xml('/xl/worksheets/_rels/sheet1.xml.rels')).toContain('relationships/comments');
        expect(xml('/xl/drawings/vmlDrawing1.vml')).toContain('ObjectType="Note"');
    });
});

describe('excelXlsxFactory custom metadata', () => {
    it('writes custom properties using stringified values', () => {
        const xml = createXlsxCustomProperties({
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_Enabled': true,
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_SetDate': '2026-01-01T12:00:00Z',
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_Method': 'Privileged',
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_Name': 'Confidential',
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_SiteId': '2c6d7f14-91e8-4a2f-b0b5-9c1d3e4f6a72',
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_ActionId': 'a17d9c6b-43f5-4c82-9a8e-6b2f1e3c9d40',
            'MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_ContentBits': 2,
        });

        expect(xml).toContain('custom-properties');
        expect(xml).toContain('MSIP_Label_8f3c2a91-bd44-4e6a-9d7c-5e3b9c2f1a84_Enabled');
        expect(xml).toContain('<vt:lpwstr>true</vt:lpwstr>');
        expect(xml).toContain('<vt:lpwstr>2026-01-01T12:00:00Z</vt:lpwstr>');
        expect(xml).toContain('<vt:lpwstr>Confidential</vt:lpwstr>');
        expect(xml).toContain('<vt:lpwstr>2c6d7f14-91e8-4a2f-b0b5-9c1d3e4f6a72</vt:lpwstr>');
        expect(xml).toContain('<vt:lpwstr>a17d9c6b-43f5-4c82-9a8e-6b2f1e3c9d40</vt:lpwstr>');
        expect(xml).toContain('<vt:lpwstr>2</vt:lpwstr>');
    });

    it('adds custom properties parts to rels and content types', async () => {
        const workbook = new Workbook();
        workbook.addWorksheet([], basicWorksheet('Metadata'));
        const xml = await readParts(workbook.write({ customMetadata: { label: 'Report' } }));
        const rels = xml('/_rels/.rels');
        const contentTypes = xml('/[Content_Types].xml');

        expect(rels).toContain('custom-properties');
        expect(contentTypes).toContain('custom-properties');
        expect(contentTypes).toContain('/docProps/custom.xml');
    });
});
