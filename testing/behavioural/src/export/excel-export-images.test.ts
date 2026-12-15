import { waitFor } from '@testing-library/dom';
import { TestGridsManager, objectUrls } from 'ag-test-utils';

import type { ExcelExportParams, ExcelHeaderFooterImage, ExcelImage, GridApi } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule } from 'ag-grid-community';
import { ExcelExportModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

import { readExcelWorkbook } from './excelWorkbookTestUtils';

const png: Pick<ExcelImage, 'base64' | 'imageType'> = {
    base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
    imageType: 'png',
};
const emusPerPixel = 9525;

const exportImages = async (api: GridApi, params: ExcelExportParams, compressed: boolean) => {
    let blob: Blob | string | undefined;
    if (compressed) {
        await api.exportDataAsExcel(params);
        blob = await objectUrls.pullBlob();
    } else {
        blob = api.getDataAsExcel(params);
    }
    const { zip, readFile, readXml } = await readExcelWorkbook(blob);
    return {
        readXml,
        readFile,
        anchors: Array.from(readXml('/xl/drawings/drawing1.xml').getElementsByTagName('xdr:twoCellAnchor')),
        worksheet: readXml('/xl/worksheets/sheet1.xml'),
        media: zip.FullPaths.filter((path: string) => /\/xl\/media\/[^/]+$/.test(path)),
    };
};

const marker = (anchor: Element, side: 'from' | 'to') => {
    const element = anchor.getElementsByTagName(`xdr:${side}`)[0];
    return {
        column: Number(element.getElementsByTagName('xdr:col')[0].textContent),
        row: Number(element.getElementsByTagName('xdr:row')[0].textContent),
        offsetX: Number(element.getElementsByTagName('xdr:colOff')[0].textContent),
        offsetY: Number(element.getElementsByTagName('xdr:rowOff')[0].textContent),
    };
};

const extent = (anchor: Element) => {
    const element = anchor.getElementsByTagName('a:xfrm')[0].getElementsByTagName('a:ext')[0];
    return { width: Number(element.getAttribute('cx')), height: Number(element.getAttribute('cy')) };
};

describe.each([false, true])('Excel export images (compressed: %s)', (compressed) => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellStyleModule, ExcelExportModule, RowGroupingModule, PivotModule],
    });

    beforeEach(() => objectUrls.init());
    afterEach(() => gridsManager.reset());

    test('shares flags between PivotTable labels, source records and the report header without replacing values', async () => {
        const api = gridsManager.createGrid('pivot-flags', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', rowGroup: true, cellClass: ['flag', 'aligned'] },
                { field: 'year', pivot: true },
                { field: 'sales', aggFunc: 'sum' },
            ],
            excelStyles: [
                { id: 'flag', alignment: { indent: 4 } },
                { id: 'aligned', alignment: { vertical: 'Center' } },
            ],
            rowData: [
                { country: 'Brazil', year: 2024, sales: 2 },
                { country: 'Brazil', year: 2024, sales: 3 },
            ],
        });
        const image = Object.freeze({
            ...png,
            id: 'Brazil',
            width: 20,
            height: 12,
            position: Object.freeze({ offsetX: 17, offsetY: 14 }),
        });
        const { anchors, media, worksheet, readXml } = await exportImages(
            api,
            {
                exportAsExcelPivotTable: true,
                columnKeys: ['sales', 'country', 'year'],
                rowHeight: 30,
                headerFooterConfig: {
                    all: { header: [{ value: '&[Picture]', image: { ...image, brightness: 50, contrast: 50 } }] },
                },
                addImageToCell: (_row, column, value) =>
                    column.getColId() === 'country' && value === 'Brazil' ? { image, value: 'Replacement' } : undefined,
            },
            compressed
        );

        expect(media).toHaveLength(1);
        const offsets = { offsetX: 17 * emusPerPixel, offsetY: 14 * emusPerPixel };
        expect(anchors.map((a) => marker(a, 'from'))).toEqual([{ column: 0, row: 2, ...offsets }]);
        const sourceAnchors = readXml('/xl/drawings/drawing2.xml').getElementsByTagName('xdr:twoCellAnchor');
        expect(Array.from(sourceAnchors, (a) => marker(a, 'from'))).toEqual([
            { column: 1, row: 1, ...offsets },
            { column: 1, row: 2, ...offsets },
        ]);
        const source = readXml('/xl/worksheets/sheet2.xml');
        expect(Array.from(source.querySelectorAll('sheetData row'), (row) => row.getAttribute('ht'))).toEqual([
            '22.5',
            '22.5',
            '22.5',
        ]);
        const strings = readXml('/xl/sharedStrings.xml').querySelectorAll('si');
        const styles = readXml('/xl/styles.xml').querySelectorAll('cellXfs xf');
        for (const cell of [worksheet.querySelector('c[r="A3"]')!, source.querySelector('c[r="B2"]')!]) {
            expect(strings[Number(cell.querySelector('v')!.textContent)].querySelector('t')?.textContent).toBe(
                'Brazil'
            );
            const alignment = styles[Number(cell.getAttribute('s'))].querySelector('alignment');
            expect(alignment?.getAttribute('indent')).toBe('4');
            expect(alignment?.getAttribute('vertical')).toBe('center');
        }
        expect(worksheet.querySelector('c[r="B3"] v')?.textContent).toBe('5');
        expect(source.querySelector('c[r="A2"] v')?.textContent).toBe('2');
        expect(
            readXml('/xl/pivotCache/pivotCacheDefinition1.xml').querySelector('sharedItems s')?.getAttribute('v')
        ).toBe('Brazil');
        const reportRels = readXml('/xl/worksheets/_rels/sheet1.xml.rels');
        const sourceRels = readXml('/xl/worksheets/_rels/sheet2.xml.rels');
        for (const [sheet, rels, name, target] of [
            [worksheet, reportRels, 'drawing', '../drawings/drawing1.xml'],
            [worksheet, reportRels, 'legacyDrawingHF', '../drawings/vmlDrawing1.vml'],
            [source, sourceRels, 'drawing', '../drawings/drawing2.xml'],
            [source, sourceRels, 'tablePart', '../tables/table1.xml'],
        ] as const) {
            const id = sheet.querySelector(name)!.getAttribute('r:id');
            expect(rels.querySelector(`[Id="${id}"]`)?.getAttribute('Target')).toBe(target);
        }
        expect(reportRels.querySelector('[Target="../pivotTables/pivotTable1.xml"]')).not.toBeNull();
    });

    test('maps pivot column labels and sparse values to their original and generated columns', async () => {
        const api = gridsManager.createGrid('pivot-results', {
            pivotMode: true,
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', pivot: true },
                { field: 'sales', aggFunc: 'sum' },
            ],
            rowData: [
                { region: 'East', country: 'Canada', sales: 4 },
                { region: 'West', country: 'Brazil', sales: 3 },
            ],
        });
        const canada = api.getPivotResultColumn(['Canada'], 'sales');
        const { anchors, worksheet } = await exportImages(
            api,
            {
                exportAsExcelPivotTable: true,
                addImageToCell: (row, column, value) => {
                    if (
                        (column.getColId() === 'country' && value === 'Canada') ||
                        (column === canada && value === '4' && row === 3)
                    ) {
                        return { image: { ...png, id: 'Canada' } };
                    }
                },
            },
            compressed
        );
        expect(anchors.map((a) => marker(a, 'from'))).toMatchObject([
            { column: 2, row: 1 },
            { column: 2, row: 2 },
        ]);
        expect(worksheet.querySelector('c[r="C3"] v')?.textContent).toBe('4');
    });

    test('uses the original measure for a grand total added only in Excel', async () => {
        const api = gridsManager.createGrid('pivot-total', {
            pivotMode: true,
            columnDefs: [
                { field: 'region', rowGroup: true },
                { field: 'country', pivot: true },
                { field: 'sales', aggFunc: 'sum' },
            ],
            rowData: [
                { region: 'East', country: 'Canada', sales: 4 },
                { region: 'East', country: 'Brazil', sales: 3 },
            ],
        });
        const { anchors } = await exportImages(
            api,
            {
                exportAsExcelPivotTable: { showRowGrandTotals: true },
                addImageToCell: (_, column, value) => {
                    if (column.getColId() === 'sales' && value === '7') {
                        return { image: { ...png, id: 'total' } };
                    }
                },
            },
            compressed
        );
        expect(anchors.map((anchor) => marker(anchor, 'from'))).toMatchObject([{ column: 3, row: 2 }]);
    });

    test('keeps drawings for extra source fields off the report and passes typed values as text', async () => {
        const date = new Date(2025, 2, 15, 12);
        const api = gridsManager.createGrid('pivot-source-only', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sales', aggFunc: 'sum' },
                { field: 'approved' },
                { field: 'date' },
            ],
            rowData: [{ country: 'Brazil', sales: 0, approved: false, date }],
        });
        const { anchors, worksheet, readXml } = await exportImages(
            api,
            {
                exportAsExcelPivotTable: true,
                columnKeys: ['country', 'sales', 'approved', 'date'],
                addImageToCell: (row, column, value) => {
                    if (
                        row === 2 &&
                        ((column.getColId() === 'approved' && value === 'false') ||
                            (column.getColId() === 'date' && value === date.toISOString()))
                    ) {
                        return { image: { ...png, id: 'source' } };
                    }
                },
            },
            compressed
        );
        expect(worksheet.querySelector('drawing')).toBeNull();
        expect(readXml('/xl/worksheets/sheet2.xml').querySelector('drawing')).not.toBeNull();
        expect(anchors.map((a) => marker(a, 'from'))).toMatchObject([
            { column: 2, row: 1 },
            { column: 3, row: 1 },
        ]);
        const record = readXml('/xl/pivotCache/pivotCacheRecords1.xml').querySelector('r')!;
        expect(record.querySelector('b')?.getAttribute('v')).toBe('0');
        const booleans = readXml('/xl/pivotCache/pivotCacheDefinition1.xml').querySelectorAll('sharedItems')[2];
        expect(booleans.getAttribute('containsString')).toBe('1');
        expect(record.querySelector('d')?.getAttribute('v')).toBe('2025-03-15T12:00:00.000');
    });

    test('snapshots inherited image properties for body and header pictures', async () => {
        class Logo implements ExcelHeaderFooterImage {
            public readonly imageType = 'png';
            public readonly width = 20;
            public readonly height = 12;
            public readonly brightness = 50;
            public readonly contrast = 50;

            constructor(public readonly id: string) {}

            public get base64() {
                return png.base64;
            }

            public get altText() {
                return this.id + ' description';
            }
        }
        const api = gridsManager.createGrid('getter-images', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Body' }],
        });
        const { anchors, readFile } = await exportImages(
            api,
            {
                addImageToCell: () => ({ image: new Logo('Body') }),
                headerFooterConfig: { all: { header: [{ value: '&[Picture]', image: new Logo('Header') }] } },
            },
            compressed
        );
        for (const file of ['image1.png', 'image2.png']) {
            expect(Array.from(readFile('/xl/media/' + file))).toEqual(
                Array.from(atob(png.base64.split(',')[1]), (c) => c.charCodeAt(0))
            );
        }
        expect(anchors[0].getElementsByTagName('xdr:cNvPr')[0].getAttribute('descr')).toBe('Body description');
    });

    test('uses the custom cell type for image callback values and keeps image-only cells blank', async () => {
        const api = gridsManager.createGrid('custom-image-values', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const image = { ...png, id: 'logo' };
        const { worksheet, readXml, anchors } = await exportImages(
            api,
            {
                skipColumnHeaders: true,
                prependContent: [
                    { cells: [{ data: { type: 'String', value: 'identifier' } }] },
                    { cells: [{ data: { type: 'Formula', value: 'total' }, mergeAcross: 1 }] },
                    { cells: [{ data: { type: 'String', value: 'image only' } }] },
                ],
                addImageToCell: (_row, _column, value) => {
                    if (value === 'identifier') {
                        return { image, value: '00123' };
                    }
                    if (value === 'total') {
                        return { image, value: 'SUM(1,2)' };
                    }
                    return { image };
                },
            },
            compressed
        );

        expect(anchors).toHaveLength(3);
        expect(worksheet.querySelector('c[r="A1"]')?.getAttribute('t')).toBe('s');
        expect(readXml('/xl/sharedStrings.xml').querySelector('si t')?.textContent).toBe('00123');
        expect(worksheet.querySelector('c[r="A2"] f')?.textContent).toBe('SUM(1,2)');
        expect(worksheet.querySelector('mergeCell')?.getAttribute('ref')).toBe('A2:B2');
        expect(worksheet.querySelector('c[r="A3"] v')).toBeNull();
    });

    test.each([1, 3])('positions images after a custom merge across %i additional columns', async (mergeAcross) => {
        const api = gridsManager.createGrid('merged-images', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
        });
        const fields: (string | undefined)[] = [];
        const { worksheet, anchors } = await exportImages(
            api,
            {
                skipColumnHeaders: true,
                prependContent: [
                    {
                        cells: [
                            { data: { type: 'String', value: 'First' }, mergeAcross },
                            { data: { type: 'String', value: 'Next' } },
                        ],
                    },
                ],
                addImageToCell: (_row, column, value) => {
                    fields.push(column?.getColId());
                    return { image: { ...png, id: 'logo' }, value };
                },
            },
            compressed
        );

        expect(fields).toEqual(['a', mergeAcross === 1 ? 'c' : undefined]);
        expect(anchors.map((anchor) => marker(anchor, 'from').column)).toEqual([0, mergeAcross + 1]);
        expect(Array.from(worksheet.querySelectorAll('c'), (cell) => cell.getAttribute('r'))).toEqual([
            'A1',
            mergeAcross === 1 ? 'C1' : 'E1',
        ]);
        const columns = Array.from(worksheet.querySelectorAll('col'));
        expect(columns).toHaveLength(mergeAcross + 2);
        for (const [index, column] of columns.entries()) {
            expect(column.getAttribute('min')).toBe(String(index + 1));
            expect(column.getAttribute('max')).toBe(String(index + 1));
        }
    });

    test.each([false, true])('uses the right media for a reused ID (include both sheets: %s)', async (both) => {
        const api = gridsManager.createGrid('selected-images', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'First' }],
        });
        const gif = {
            id: 'logo',
            imageType: 'gif',
            base64: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
            width: 10,
            height: 10,
            brightness: 50,
            contrast: 50,
        } satisfies ExcelHeaderFooterImage;
        const previous = both ? png : { ...gif, base64: gif.base64.replace('AAP///', 'AP8AA') };
        const first = api.getSheetDataForExcel({ addImageToCell: () => ({ image: { ...previous, id: 'logo' } }) })!;
        const sheet = api.getSheetDataForExcel({
            sheetName: 'Visible',
            addImageToCell: () => ({ image: gif }),
            headerFooterConfig: { all: { header: [{ value: '&[Picture]', image: gif }] } },
        })!;
        const data = both ? [sheet, first] : [sheet];
        let blob: Blob | undefined;
        if (compressed) {
            await api.exportMultipleSheetsAsExcel({ data });
            blob = await objectUrls.pullBlob();
        } else {
            blob = api.getMultipleSheetsAsExcel({ data });
        }
        const { zip, readXml, readFile } = await readExcelWorkbook(blob);
        const media = zip.FullPaths.filter((file: string) => file.includes('/xl/media/image'));
        expect(media).toHaveLength(both ? 2 : 1);
        expect(Array.from(readFile('/xl/media/image2.gif'))).toEqual(
            Array.from(atob(gif.base64.split(',')[1]), (c) => c.charCodeAt(0))
        );
        for (const part of ['drawing1.xml', 'vmlDrawing1.vml']) {
            const rel = readXml('/xl/drawings/_rels/' + part + '.rels').querySelector('Relationship');
            expect(rel?.getAttribute('Target')).toBe('../media/image2.gif');
        }
        if (both) {
            const rel = readXml('/xl/drawings/_rels/drawing2.xml.rels').querySelector('Relationship');
            expect(rel?.getAttribute('Target')).toBe('../media/image1.png');
        }
    });

    test('defaults zero coordinates to each exported occurrence of a repeated column', async () => {
        const api = gridsManager.createGrid('repeated-image-columns', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'First' }, { value: 'Second' }],
        });
        const { anchors } = await exportImages(
            api,
            {
                columnKeys: ['value', 'value'],
                addImageToCell: () => ({ image: { ...png, id: 'image', position: { row: 0, column: 0 } } }),
            },
            compressed
        );
        expect(anchors.map((anchor) => marker(anchor, 'from'))).toEqual([
            { row: 1, column: 0, offsetX: 0, offsetY: 0 },
            { row: 1, column: 1, offsetX: 0, offsetY: 0 },
            { row: 2, column: 0, offsetX: 0, offsetY: 0 },
            { row: 2, column: 1, offsetX: 0, offsetY: 0 },
        ]);
    });

    test('writes each positioning mode and round-trips escaped image identifiers and alt text', async () => {
        const api = gridsManager.createGrid('image-positioning', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Default' }, { value: 'Fixed' }, { value: 'Move' }, { value: 'Resize' }],
        });
        const modes: ExcelImage['positioning'][] = [undefined, 'fixed', 'move', 'moveAndResize'];
        const id = 'Logo "A&B" <image>';
        const altText = 'A "quoted" & <described> image';
        const { anchors } = await exportImages(
            api,
            {
                addImageToCell: (row, _column, value) => ({
                    value,
                    image: { ...png, id, altText, width: 20, height: 12, positioning: modes[row - 2] },
                }),
            },
            compressed
        );

        expect(anchors.map((anchor) => anchor.getAttribute('editAs'))).toEqual([
            'absolute',
            'absolute',
            'oneCell',
            'twoCell',
        ]);
        for (const anchor of anchors) {
            const properties = anchor.getElementsByTagName('xdr:cNvPr')[0];
            expect(properties.getAttribute('name')).toBe(id);
            expect(properties.getAttribute('descr')).toBe(altText);
        }
    });

    test.each(['Grayscale', 'Sepia', 'Washout', undefined] as const)(
        'preserves image accessibility metadata and effects (recolour: %s)',
        async (recolor) => {
            const api = gridsManager.createGrid('image-accessibility', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Image' }],
            });
            const altText = 'A "quoted" & <described> image';
            const { anchors } = await exportImages(
                api,
                {
                    addImageToCell: () => ({
                        image: { ...png, id: 'image', altText, recolor, width: 20, height: 12 },
                    }),
                },
                compressed
            );

            expect(anchors).toHaveLength(1);
            const properties = anchors[0].getElementsByTagName('xdr:cNvPr')[0];
            expect(properties.getAttribute('descr')).toBe(altText);
            expect(properties.getElementsByTagName('a16:creationId')).toHaveLength(0);

            const extensions = properties.getElementsByTagName('a:ext');
            expect(extensions).toHaveLength(recolor ? 1 : 0);
            if (recolor) {
                expect(extensions[0].getAttribute('uri')).toBe('{C183D7F6-B498-43B3-948B-1728B52AA6E4}');
                const decorative = extensions[0].getElementsByTagName('adec:decorative');
                expect(decorative).toHaveLength(1);
                expect(decorative[0].namespaceURI).toBe('http://schemas.microsoft.com/office/drawing/2017/decorative');
                expect(decorative[0].getAttribute('val')).toBe('0');
                const effects = { Grayscale: 'a:grayscl', Sepia: 'a:duotone', Washout: 'a:lum' };
                expect(
                    anchors[0].getElementsByTagName('a:blip')[0].getElementsByTagName(effects[recolor])
                ).toHaveLength(1);
            }
        }
    );

    test('reuses a frozen callback image across rows and exports without changing it or duplicating media', async () => {
        const api = gridsManager.createGrid('reused-image', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'First' }, { value: 'Second' }, { value: 'Third' }],
        });
        const image: ExcelImage = Object.freeze({
            ...png,
            id: 'shared-image',
            width: 20,
            height: 12,
            position: Object.freeze({ offsetX: 3, offsetY: 4 }),
        });
        const original = structuredClone(image);
        const callbackResult = Object.freeze({ image, value: 'Image' });

        for (let attempt = 0; attempt < 2; attempt++) {
            const { anchors, media, readXml } = await exportImages(
                api,
                { addImageToCell: () => callbackResult },
                compressed
            );

            expect(image).toEqual(original);
            expect(media).toHaveLength(1);
            expect(anchors.map((anchor) => marker(anchor, 'from'))).toEqual(
                [1, 2, 3].map((row) => ({
                    column: 0,
                    row,
                    offsetX: 3 * emusPerPixel,
                    offsetY: 4 * emusPerPixel,
                }))
            );
            const relationships = readXml('/xl/drawings/_rels/drawing1.xml.rels').getElementsByTagName('Relationship');
            expect(relationships).toHaveLength(1);
            expect(relationships[0].getAttribute('Target')).toBe('../media/image1.png');
            for (const anchor of anchors) {
                expect(anchor.getElementsByTagName('a:blip')[0].getAttribute('r:embed')).toBe(
                    relationships[0].getAttribute('Id')
                );
                expect(extent(anchor)).toEqual({ width: 20 * emusPerPixel, height: 12 * emusPerPixel });
            }
        }
    });

    test('preserves an explicit row or column when the other coordinate is omitted or zero', async () => {
        const api = gridsManager.createGrid('partial-image-position', {
            columnDefs: [{ field: 'ignored' }, { field: 'row' }, { field: 'column' }, { field: 'target' }],
            rowData: [
                { row: 'First row', column: 'First column', target: '' },
                { row: 'Second row', column: 'Second column', target: '' },
            ],
        });
        const { anchors } = await exportImages(
            api,
            {
                columnKeys: ['target', 'column', 'row'],
                addImageToCell: (row, column) => {
                    const id = column.getColId();
                    if (id === 'target') {
                        return;
                    }
                    const position = id === 'row' ? { row: 5 } : { column: 1 };
                    return {
                        image: {
                            ...png,
                            id,
                            width: 20,
                            height: 12,
                            position: row === 2 ? position : { row: 0, column: 0, ...position },
                        },
                    };
                },
            },
            compressed
        );

        expect(anchors.map((anchor) => marker(anchor, 'from'))).toEqual([
            { row: 1, column: 0, offsetX: 0, offsetY: 0 },
            { row: 4, column: 2, offsetX: 0, offsetY: 0 },
            { row: 2, column: 0, offsetX: 0, offsetY: 0 },
            { row: 4, column: 2, offsetX: 0, offsetY: 0 },
        ]);
    });

    test('fits images to emitted custom, header and body row dimensions, with positive default extents', async () => {
        const api = gridsManager.createGrid('fit-images', {
            columnDefs: [{ field: 'value', width: 400 }],
            rowHeight: 90,
            rowData: [{ value: 'Header image' }, { value: 'Body image' }],
        });
        const { anchors, worksheet } = await exportImages(
            api,
            {
                columnWidth: 100,
                headerRowHeight: 36,
                rowHeight: ({ rowIndex }) => (rowIndex === 3 ? 24 : 48),
                prependContent: [{ height: 18, cells: [{ data: { type: 'String', value: 'Cover' } }] }],
                addImageToCell: (_row, _column, value) => ({
                    value,
                    image: {
                        ...png,
                        id: value,
                        ...(value === 'Cover' ? {} : { fitCell: true, width: 9, height: 7 }),
                        ...(value === 'Header image'
                            ? { position: { row: 2, column: 1, offsetX: 7, offsetY: 4 } }
                            : {}),
                    },
                }),
            },
            compressed
        );

        expect(Array.from(worksheet.querySelectorAll('row'), (row) => row.getAttribute('ht'))).toEqual([
            '18',
            '36',
            '24',
            '48',
        ]);
        expect(worksheet.querySelector('col')!.getAttribute('width')).toBe('14');
        expect(anchors.map((anchor) => marker(anchor, 'from'))).toEqual([
            { row: 0, column: 0, offsetX: 0, offsetY: 0 },
            { row: 1, column: 0, offsetX: 7 * emusPerPixel, offsetY: 4 * emusPerPixel },
            { row: 3, column: 0, offsetX: 0, offsetY: 0 },
        ]);
        expect(anchors.map((anchor) => marker(anchor, 'to'))).toEqual(
            [1, 2, 4].map((row) => ({ row, column: 1, offsetX: 0, offsetY: 0 }))
        );
        // The emitted width is 14 characters = 98px; row heights in OOXML are points.
        expect(anchors.map(extent)).toEqual([
            { width: 98 * emusPerPixel, height: 24 * emusPerPixel },
            { width: 91 * emusPerPixel, height: 44 * emusPerPixel },
            { width: 98 * emusPerPixel, height: 64 * emusPerPixel },
        ]);

        const defaults = await exportImages(
            api,
            { columnWidth: 100, addImageToCell: () => ({ image: { ...png, id: 'default-fit' } }) },
            compressed
        );
        expect(defaults.anchors).toHaveLength(2);
        for (const anchor of defaults.anchors) {
            expect(extent(anchor)).toEqual({ width: 98 * emusPerPixel, height: 16 * 12700 });
        }
    });

    test('matches stored OOXML widths across four columns and the worksheet default beyond them', async () => {
        const api = gridsManager.createGrid('image-column-widths', {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }, { field: 'd' }],
            rowData: [{ a: 'Fit' }, { a: 'Span' }, { a: 'Trailing' }, { a: 'Crossing' }],
        });
        const { anchors, worksheet } = await exportImages(
            api,
            {
                columnWidth: 100,
                addImageToCell: (_row, column, value) => {
                    if (column.getColId() !== 'a') {
                        return;
                    }
                    return {
                        image: {
                            ...png,
                            id: value,
                            positioning: 'moveAndResize',
                            ...(value === 'Span' ? { width: 392, height: 10 } : {}),
                            ...(value === 'Crossing' ? { width: 542, height: 10 } : {}),
                            ...(value === 'Trailing' ? { position: { column: 5 } } : {}),
                        },
                    };
                },
            },
            compressed
        );

        const columns = Array.from(worksheet.querySelectorAll('cols > col'));
        const widths = Array.from({ length: 4 }, (_, index) => {
            const column = columns.find(
                (col) => Number(col.getAttribute('min')) <= index + 1 && Number(col.getAttribute('max')) >= index + 1
            )!;
            const storedWidth = Number(column.getAttribute('width'));
            // ISO/IEC 29500 col@width to pixels, independently of the layout implementation.
            return Math.trunc(((256 * storedWidth + Math.trunc(128 / 7)) / 256) * 7);
        });
        expect(widths).toEqual([98, 98, 98, 98]);
        const format = worksheet.querySelector('sheetFormatPr')!;
        expect(format.hasAttribute('defaultColWidth')).toBe(false);
        const defaultPixels = Number(format.getAttribute('baseColWidth')) * 7 + 5;
        expect(defaultPixels).toBe(75);
        const total = widths.reduce((sum, width) => sum + width, 0);

        expect(anchors.map((anchor) => extent(anchor).width)).toEqual(
            [widths[0], total, defaultPixels, total + 2 * defaultPixels].map((width) => width * emusPerPixel)
        );
        expect(anchors.map((anchor) => marker(anchor, 'to').column)).toEqual([1, 4, 5, 6]);
        expect(anchors.map((anchor) => marker(anchor, 'to').offsetX)).toEqual([0, 0, 0, 0]);
        expect(anchors.map((anchor) => anchor.getAttribute('editAs'))).toEqual(Array(4).fill('twoCell'));
        expect(Number(anchors[2].getElementsByTagName('a:off')[0].getAttribute('x'))).toBe(total * emusPerPixel);
    });

    test('preserves legacy explicit spans without changing automatic positioning', async () => {
        const api = gridsManager.createGrid('legacy-image-spans', {
            columnDefs: [
                { field: 'a', width: 100 },
                { field: 'b', width: 100 },
            ],
            rowData: [
                { a: 'Legacy', b: 'Automatic' },
                { a: '', b: '' },
            ],
        });
        const { anchors } = await exportImages(
            api,
            {
                columnWidth: 150,
                addImageToCell: (_row, _col, value) =>
                    value
                        ? {
                              image: {
                                  ...png,
                                  id: value,
                                  width: 140,
                                  height: 40,
                                  position: { colSpan: 2, rowSpan: 2 },
                                  positioning: value === 'Legacy' ? undefined : 'move',
                              },
                          }
                        : undefined,
            },
            compressed
        );
        expect(marker(anchors[0], 'to')).toEqual({
            column: 1,
            row: 2,
            offsetX: 40 * emusPerPixel,
            offsetY: 13 * emusPerPixel,
        });
        expect(marker(anchors[1], 'to')).toEqual({
            column: 1,
            row: 2,
            offsetX: 140 * emusPerPixel,
            offsetY: 40 * emusPerPixel - 16 * 12700,
        });
    });

    test('normalises image spans and oversized offsets using exported widths and per-row heights', async () => {
        const api = gridsManager.createGrid('image-spans', {
            columnDefs: [
                { field: 'a', width: 400 },
                { field: 'b', width: 500 },
                { field: 'c', width: 600 },
            ],
            rowHeight: 90,
            rowData: [
                { a: 'First', b: 'B1', c: 'C1' },
                { a: 'Second', b: 'B2', c: 'C2' },
            ],
        });
        const { anchors, worksheet } = await exportImages(
            api,
            {
                columnWidth: ({ index }) => [100, 70, 140][index],
                headerRowHeight: 36,
                rowHeight: ({ rowIndex }) => (rowIndex === 3 ? 24 : 48),
                prependContent: [{ height: 18, cells: [{ data: { type: 'String', value: 'Cover' } }] }],
                addImageToCell: (_row, _column, value) =>
                    value === 'Cover'
                        ? {
                              image: {
                                  ...png,
                                  id: 'spanning-image',
                                  width: 180,
                                  height: 110,
                                  position: { colSpan: 3, rowSpan: 4, offsetX: 120, offsetY: 30 },
                              },
                          }
                        : undefined,
            },
            compressed
        );

        expect(Array.from(worksheet.querySelectorAll('col'), (column) => column.getAttribute('width'))).toEqual([
            '14',
            '10',
            '20',
        ]);
        expect(anchors).toHaveLength(1);
        expect(marker(anchors[0], 'from')).toEqual({
            column: 1,
            row: 1,
            offsetX: 22 * emusPerPixel,
            offsetY: 6 * emusPerPixel,
        });
        expect(marker(anchors[0], 'to')).toEqual({
            column: 2,
            row: 3,
            offsetX: 132 * emusPerPixel,
            offsetY: 36 * emusPerPixel,
        });
        expect(extent(anchors[0])).toEqual({ width: 180 * emusPerPixel, height: 110 * emusPerPixel });
    });

    test('writes move-and-resize anchors alongside collapsed row outline metadata', async () => {
        const api = gridsManager.createGrid('grouped-images', {
            columnDefs: [{ field: 'group', rowGroup: true, hide: true }, { field: 'value' }],
            groupDefaultExpanded: -1,
            rowData: [
                { group: 'Group', value: 'First' },
                { group: 'Group', value: 'Second' },
            ],
        });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
        const { anchors, worksheet } = await exportImages(
            api,
            {
                rowGroupExpandState: 'collapsed',
                addImageToCell: (_row, column, value) =>
                    column.getColId() === 'value' && value
                        ? { image: { ...png, id: 'group-image', width: 20, height: 12, positioning: 'moveAndResize' } }
                        : undefined,
            },
            compressed
        );

        expect(worksheet.querySelector('sheetFormatPr')!.getAttribute('outlineLevelRow')).toBe('1');
        expect(Array.from(worksheet.querySelectorAll('row'), (row) => row.getAttribute('outlineLevel'))).toEqual([
            null,
            null,
            '1',
            '1',
        ]);
        expect(
            Array.from(worksheet.querySelectorAll('row[outlineLevel="1"]'), (row) => row.getAttribute('hidden'))
        ).toEqual(['1', '1']);
        expect(anchors.map((anchor) => anchor.getAttribute('editAs'))).toEqual(['twoCell', 'twoCell']);
        expect(anchors.map((anchor) => marker(anchor, 'from').row)).toEqual([2, 3]);
    });

    test('shares body and header/footer media without losing placements, XML attributes or relationships', async () => {
        const api = gridsManager.createGrid('header-footer-images', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Body' }],
        });
        const image: ExcelHeaderFooterImage = Object.freeze({
            ...png,
            id: 'Shared "A&B" <logo>',
            altText: 'Logo "quoted" & <described>',
            width: 20,
            height: 12,
            brightness: 50,
            contrast: 50,
        });
        const header = Object.freeze({ value: '&[Picture]', image });
        const footer = Object.freeze({ position: 'Right' as const, value: '&[Picture]', image });
        const headerFooterConfig = {
            all: Object.freeze({ header: [header], footer: [footer] }),
        };
        Object.freeze(headerFooterConfig.all.header);
        Object.freeze(headerFooterConfig.all.footer);
        Object.freeze(headerFooterConfig);
        const originalConfig = structuredClone(headerFooterConfig);
        const { anchors, media, worksheet, readXml } = await exportImages(
            api,
            {
                addImageToCell: () => ({ image: { ...image, recolor: undefined } }),
                headerFooterConfig,
            },
            compressed
        );
        const shapes = Array.from(readXml('/xl/drawings/vmlDrawing1.vml').getElementsByTagName('v:shape'));
        const vmlRelationships = Array.from(
            readXml('/xl/drawings/_rels/vmlDrawing1.vml.rels').getElementsByTagName('Relationship')
        );
        const bodyRelationships = Array.from(
            readXml('/xl/drawings/_rels/drawing1.xml.rels').getElementsByTagName('Relationship')
        );
        const sheetRelationships = Array.from(
            readXml('/xl/worksheets/_rels/sheet1.xml.rels').getElementsByTagName('Relationship')
        );

        expect(headerFooterConfig).toEqual(originalConfig);
        expect(header).not.toHaveProperty('position');
        expect(media).toHaveLength(1);
        expect(anchors).toHaveLength(1);
        expect(shapes.map((shape) => shape.getAttribute('id'))).toEqual(['LH', 'RF']);
        expect(new Set(shapes.map((shape) => shape.getAttribute('o:spid'))).size).toBe(2);
        for (const shape of shapes) {
            expect(shape.getAttribute('o:spid')).toBeTruthy();
            expect(shape.getAttribute('alt')).toBe(image.altText);
            const data = shape.getElementsByTagName('v:imagedata')[0];
            expect(data.getAttribute('o:title')).toBe(image.id);
            expect(
                vmlRelationships
                    .find((relationship) => relationship.getAttribute('Id') === data.getAttribute('o:relid'))
                    ?.getAttribute('Target')
            ).toBe('../media/image1.png');
        }
        const bodyImage = anchors[0].getElementsByTagName('a:blip')[0];
        expect(
            bodyRelationships
                .find((relationship) => relationship.getAttribute('Id') === bodyImage.getAttribute('r:embed'))
                ?.getAttribute('Target')
        ).toBe('../media/image1.png');
        for (const [tag, target] of [
            ['drawing', '../drawings/drawing1.xml'],
            ['legacyDrawingHF', '../drawings/vmlDrawing1.vml'],
        ]) {
            const id = worksheet.querySelector(tag)!.getAttribute('r:id');
            expect(
                sheetRelationships
                    .find((relationship) => relationship.getAttribute('Id') === id)
                    ?.getAttribute('Target')
            ).toBe(target);
        }
        expect(worksheet.querySelector('oddHeader')!.textContent).toContain('&L&G');
        expect(worksheet.querySelector('oddFooter')!.textContent).toContain('&R&G');
    });
});
