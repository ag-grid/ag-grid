import { TestGridsManager, objectUrls } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ExcelExportMultipleSheetParams, ExcelExportParams, ExcelImage, GridApi } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { ExcelExportModule, exportMultipleSheetsAsExcel, getMultipleSheetsAsExcel } from 'ag-grid-enterprise';

import { ExcelCreator } from '../../../../packages/ag-grid-enterprise/src/excelExport/grid-adapter/excelCreator';
import { sharedWorkbookSession } from '../../../../packages/ag-grid-enterprise/src/excelExport/grid-adapter/sessions/sharedWorkbookSession';
import { readExcelWorkbook } from './excelWorkbookTestUtils';

const sheetExtras: ExcelExportParams = {
    exportAsExcelTable: { name: 'DiscardedTable' },
    processNoteCallback: () => ({ text: 'Discarded note' }),
    addImageToCell: (_row, _column, value) => ({
        value,
        image: {
            id: 'discarded-image',
            base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
            imageType: 'png',
            width: 20,
            height: 12,
        },
    }),
};

const expectWorkbook = async (
    blob: Blob | string | undefined,
    expected: { name: string; rows: (string | number)[][] }[]
) => {
    const { data, zip, readXml } = await readExcelWorkbook(blob);
    const sheets = Array.from(readXml('/xl/workbook.xml').querySelectorAll('sheets > sheet'));
    const relationships = Array.from(readXml('/xl/_rels/workbook.xml.rels').querySelectorAll('Relationship')).filter(
        (relationship) => relationship.getAttribute('Type')?.endsWith('/worksheet')
    );
    expect(sheets.map((sheet) => sheet.getAttribute('name'))).toEqual(expected.map(({ name }) => name));
    expect(relationships).toHaveLength(expected.length);
    expect(zip.FullPaths.filter((path: string) => /\/xl\/worksheets\/sheet\d+\.xml$/.test(path))).toHaveLength(
        expected.length
    );

    const workbook = XLSX.read(data, { type: 'array' });
    expect(workbook.SheetNames).toEqual(expected.map(({ name }) => name));
    for (const [index, { name, rows }] of expected.entries()) {
        const relationship = relationships.find(
            (entry) => entry.getAttribute('Id') === sheets[index].getAttribute('r:id')
        );
        expect(relationship?.getAttribute('Target')).toBe(`worksheets/sheet${index + 1}.xml`);
        expect(XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1 })).toEqual(rows);
    }
    return { zip, readXml };
};

const expectNoSheetExtras = ({ zip, readXml }: Awaited<ReturnType<typeof expectWorkbook>>) => {
    expect(
        zip.FullPaths.filter(
            (path: string) =>
                !path.endsWith('/') &&
                /\/xl\/(tables\/|media\/|drawings\/|comments\d+\.xml|worksheets\/_rels\/)/.test(path)
        )
    ).toEqual([]);
    expect(
        Array.from(readXml('/[Content_Types].xml').documentElement.children)
            .map((entry) => entry.getAttribute('ContentType'))
            .filter((type) => /table|drawing|comments|image/i.test(type ?? ''))
    ).toEqual([]);
    expect(readXml('/xl/worksheets/sheet1.xml').querySelector('tableParts, drawing, legacyDrawing')).toBeNull();
};

describe('Excel export lifecycle', () => {
    const gridsManager = new TestGridsManager({
        modules: [CellStyleModule, ClientSideRowModelModule, ExcelExportModule],
    });

    beforeEach(() => objectUrls.init());

    test.each(['single getter', 'single download', 'multi getter', 'multi download', 'package getter'] as const)(
        'reports error 255 for an invalid ZIP entry name through the %s',
        async (path) => {
            const api = gridsManager.createGrid('invalid-zip-path', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Value' }],
            });
            const image: ExcelImage = {
                id: 'image',
                base64: 'data:image/png;base64,AA==',
                // @ts-expect-error JavaScript callers can supply an invalid extension used in the ZIP path.
                imageType: '\ud800',
                width: 1,
                height: 1,
            };
            const params: ExcelExportParams = { addImageToCell: () => ({ image }) };
            if (path === 'single getter') {
                expect(() => api.getDataAsExcel(params)).toThrow(/error #255/);
            } else if (path === 'single download') {
                await expect(api.exportDataAsExcel(params)).rejects.toThrow(/error #255/);
            } else {
                const data = [api.getSheetDataForExcel(params)!];
                if (path === 'multi download') {
                    await expect(api.exportMultipleSheetsAsExcel({ data })).rejects.toThrow(/error #255/);
                } else if (path === 'multi getter') {
                    expect(() => api.getMultipleSheetsAsExcel({ data })).toThrow(/error #255/);
                } else {
                    expect(() => getMultipleSheetsAsExcel({ data })).toThrow(/error #255/);
                }
            }
            expect(objectUrls.all()).toHaveLength(0);
            await expectWorkbook(api.getDataAsExcel({ sheetName: 'Recovered' }), [
                { name: 'Recovered', rows: [['Value'], ['Value']] },
            ]);
        }
    );

    afterEach(() => {
        try {
            // Finish interrupted exports through the public API so a red test cannot leak multi-sheet mode.
            for (const api of gridsManager.getAllGrids()) {
                const sheet = api.getSheetDataForExcel({ sheetName: 'Cleanup' })!;
                api.getMultipleSheetsAsExcel({ data: [sheet] });
            }
        } finally {
            gridsManager.reset();
            vi.restoreAllMocks();
        }
    });

    test.each([false, true])('mode changes preserve prepared sheets (compressed: %s)', async (compressed) => {
        const api = gridsManager.createGrid('mode-change', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'First' }],
        });
        // IExcelCreator exposes the shared mode setter, but GridApi does not.
        const creator = new ExcelCreator();
        creator.setFactoryMode('MULTI_SHEET');
        const first = api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'First' })!;
        api.setGridOption('rowData', [{ value: 'Second' }]);
        const second = api.getSheetDataForExcel({ sheetName: 'Second' })!;
        api.setGridOption('rowData', [{ value: 'Third' }]);
        const third = api.getSheetDataForExcel({ sheetName: 'Third' })!;

        creator.setFactoryMode('SINGLE_SHEET');
        expect(creator.getFactoryMode()).toBe('SINGLE_SHEET');
        const single = await expectWorkbook(api.getDataAsExcel({ sheetName: 'Independent' }), [
            { name: 'Independent', rows: [['Value'], ['Third']] },
        ]);
        expectNoSheetExtras(single);

        let blob;
        if (compressed) {
            await api.exportMultipleSheetsAsExcel({ data: [first, second, third] });
            blob = await objectUrls.pullBlob();
        } else {
            blob = api.getMultipleSheetsAsExcel({ data: [first, second, third] });
        }
        const result = await expectWorkbook(blob, [
            { name: 'First', rows: [['Value'], ['First']] },
            { name: 'Second', rows: [['Value'], ['Second']] },
            { name: 'Third', rows: [['Value'], ['Third']] },
        ]);
        expect(result.readXml('/xl/comments1.xml').documentElement.textContent).toContain('Discarded note');
        expect(result.zip.FullPaths.filter((path: string) => /\/media\/image/.test(path))).toHaveLength(1);
        expect(result.readXml('/xl/tables/table1.xml').documentElement.getAttribute('displayName')).toBe(
            'DiscardedTable'
        );
        expect(creator.getFactoryMode()).toBe('SINGLE_SHEET');
    });

    describe.each(['grid getter', 'grid download', 'package getter', 'package download'] as const)('%s', (path) => {
        const packageSheets = async (api: GridApi, params: ExcelExportMultipleSheetParams) => {
            if (path === 'grid getter') {
                return api.getMultipleSheetsAsExcel(params);
            }
            if (path === 'package getter') {
                return getMultipleSheetsAsExcel(params);
            }
            if (path === 'grid download') {
                await api.exportMultipleSheetsAsExcel(params);
            } else {
                exportMultipleSheetsAsExcel(params);
            }
            return objectUrls.pullBlob();
        };

        test.each(['flat', 'wrapped', 'mixed'])(
            'AG-13596: keeps the cover tab with its content for %s data',
            async (shape) => {
                const api = gridsManager.createGrid('cover-page', {
                    columnDefs: [{ field: 'athlete' }],
                    rowData: [{ athlete: 'Ada' }],
                });
                const grid = api.getSheetDataForExcel()!;
                const cover = api.getSheetDataForExcel({
                    sheetName: 'cover',
                    prependContent: [{ cells: [{ data: { type: 'String', value: 'Heading 1' } }] }],
                    skipColumnHeaders: true,
                    shouldRowBeSkipped: () => true,
                })!;
                // Older JavaScript callers wrapped each returned string in a single-element array.
                const data = [shape === 'flat' ? cover : [cover], shape === 'wrapped' ? [grid] : grid];
                Object.freeze(data);
                await expectWorkbook(await packageSheets(api, { data: data as string[] }), [
                    { name: 'cover', rows: [['Heading 1']] },
                    { name: 'ag-grid', rows: [['Athlete'], ['Ada']] },
                ]);
            }
        );

        test('includes sheets and workbook options prepared by the data getter', async () => {
            const api = gridsManager.createGrid('lazy-sheet', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'A' }],
            });
            api.getSheetDataForExcel({ sheetName: 'First', processNoteCallback: () => ({ text: 'Note A' }) });
            api.setGridOption('rowData', [{ value: 'B' }]);

            const blob = await packageSheets(api, {
                author: 'First author',
                get data() {
                    this.author = 'Second author';
                    const sheet = api.getSheetDataForExcel({
                        sheetName: 'Second',
                        processNoteCallback: () => ({ text: 'Note B' }),
                    })!;
                    return [sheet];
                },
            });
            const { readXml } = await expectWorkbook(blob, [{ name: 'Second', rows: [['Value'], ['B']] }]);
            const comments = readXml('/xl/comments1.xml');
            expect(comments.querySelector('author')?.textContent).toBe('Second author');
            expect(comments.querySelector('comment')?.textContent).toContain('Note B');
        });

        const malformedInputs: Record<string, (sheet: string, api: GridApi) => unknown> = {
            'multi-sheet wrapper': (sheet, api) => [[sheet, api.getSheetDataForExcel({ sheetName: 'Second' })!]],
            'nested wrapper': (sheet) => [[[sheet]]],
            'empty wrapper': () => [[]],
            'non-string': () => [null],
            'wrapped non-string': () => [[42]],
            'non-array': (sheet) => ({ 0: sheet, length: 1 }),
            'blank string': () => [' '],
            'non-worksheet XML': () => ['<workbook/>'],
            'unclosed worksheet': (sheet) => [sheet.replace('</worksheet>', '')],
            'non-numeric shared string': (sheet) => [sheet.replace('<v>0</v>', '<v>invalid</v>')],
            'unknown shared string': (sheet) => [sheet.replace('<v>0</v>', '<v>99</v>')],
        };

        test.each([
            'duplicate',
            'incompatible duplicate',
            'edited subset',
            'reordered edits',
            ...Object.keys(malformedInputs),
            'completed',
            'failed',
            'empty',
        ] as const)('warns without producing a file for %s data and permits immediate recovery', async (scenario) => {
            enableDevValidations({ suppress: [159, 363] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('invalid-worksheets', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Value' }],
            });
            const sheet = api.getSheetDataForExcel({ sheetName: 'Original' })!;
            let data = [sheet];
            if (scenario === 'duplicate') {
                data.push(sheet);
            } else if (scenario === 'incompatible duplicate') {
                api.getSheetDataForExcel({ sheetName: 'Table', exportAsExcelTable: true });
                data.push(sheet);
            } else if (scenario === 'edited subset') {
                const table = api.getSheetDataForExcel({ sheetName: 'Table', exportAsExcelTable: true })!;
                data = [table.replace('rightToLeft="0"', 'rightToLeft="1"')];
            } else if (scenario === 'reordered edits') {
                const drawing = api.getSheetDataForExcel({
                    sheetName: 'Drawing',
                    addImageToCell: sheetExtras.addImageToCell,
                })!;
                data = [drawing, sheet].map((xml) => xml.replace('rightToLeft="0"', 'rightToLeft="1"'));
            } else if (scenario === 'completed') {
                api.getMultipleSheetsAsExcel({ data });
            } else if (scenario === 'failed') {
                const failure = new Error('Packaging failure');
                expect(() =>
                    api.getMultipleSheetsAsExcel({
                        data,
                        customMetadata: {
                            get status(): string {
                                throw failure;
                            },
                        },
                    })
                ).toThrow(failure);
            } else if (scenario === 'empty') {
                data = [];
            } else {
                // Exercise malformed JavaScript input without widening the public string[] type.
                data = malformedInputs[scenario](sheet, api) as string[];
            }

            if (path === 'grid getter') {
                expect(api.getMultipleSheetsAsExcel({ data })).toBeUndefined();
            } else if (path === 'grid download') {
                await expect(api.exportMultipleSheetsAsExcel({ data })).resolves.toBeUndefined();
            } else if (path === 'package getter') {
                expect(getMultipleSheetsAsExcel({ data })).toBeUndefined();
            } else {
                expect(exportMultipleSheetsAsExcel({ data })).toBeUndefined();
                await Promise.resolve();
            }
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toBe(`AG Grid: warning #${scenario === 'empty' ? 159 : 363}`);
            expect(objectUrls.all()).toHaveLength(0);
            api.setGridOption('rowData', [{ value: 'Recovered' }]);
            await expectWorkbook(api.getDataAsExcel({ sheetName: 'Recovered' }), [
                { name: 'Recovered', rows: [['Value'], ['Recovered']] },
            ]);
        });

        test('keeps notes, drawings and tables with reordered sheets when one is edited', async () => {
            const api = gridsManager.createGrid('edited-reorder', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'A' }],
            });
            const a = api.getSheetDataForExcel({
                sheetName: 'Notes',
                processNoteCallback: () => ({ text: 'Note for A' }),
                addImageToCell: sheetExtras.addImageToCell,
            })!;
            api.setGridOption('rowData', [{ value: 'B' }]);
            const b = api.getSheetDataForExcel({ sheetName: 'Table', exportAsExcelTable: true })!;
            const edited = b.replace('rightToLeft="0"', 'rightToLeft="1"');
            expect(edited).not.toBe(b);

            const { readXml } = await expectWorkbook(await packageSheets(api, { data: [edited, a] }), [
                { name: 'Table', rows: [['Value'], ['B']] },
                { name: 'Notes', rows: [['Value'], ['A']] },
            ]);
            const first = readXml('/xl/worksheets/sheet1.xml');
            expect(first.querySelector('sheetView')?.getAttribute('rightToLeft')).toBe('1');
            const tableId = first.querySelector('tablePart')!.getAttribute('r:id');
            expect(
                readXml('/xl/worksheets/_rels/sheet1.xml.rels')
                    .querySelector(`Relationship[Id="${tableId}"]`)
                    ?.getAttribute('Target')
            ).toBe('../tables/table1.xml');
            const secondRels = readXml('/xl/worksheets/_rels/sheet2.xml.rels');
            expect(
                Array.from(secondRels.querySelectorAll('Relationship'), (rel) => rel.getAttribute('Target'))
            ).toEqual(['../drawings/drawing1.xml', '../drawings/vmlDrawing1.vml', '../comments1.xml']);
            expect(readXml('/xl/comments1.xml').documentElement.textContent).toContain('Note for A');
        });

        test.each([1, 2])('preserves preparation order when an edit matches sheet %i', async (value) => {
            const api = gridsManager.createGrid('edited-collision', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 1 }],
            });
            const first = api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'First' })!;
            api.setGridOption('rowData', [{ value: 2 }]);
            const second = api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Second' })!;
            // Equal worksheet resources keep the XML identical apart from the numeric cell.
            expect(second).not.toBe(first);
            const data = [first.replace('<v>1</v>', `<v>${value}</v>`), second.replace('<v>2</v>', `<v>${value}</v>`)];
            expect(data[0]).toBe(data[1]);

            const blob = await packageSheets(api, { data });
            const result = await expectWorkbook(blob, [
                { name: 'First', rows: [['Value'], [value]] },
                { name: 'Second', rows: [['Value'], [value]] },
            ]);
            expect(
                result
                    .readXml('/xl/worksheets/_rels/sheet1.xml.rels')
                    .querySelector('Relationship[Target="../tables/table1.xml"]')
            ).not.toBeNull();
            expect(
                result
                    .readXml('/xl/worksheets/_rels/sheet2.xml.rels')
                    .querySelector('Relationship[Target="../tables/table2.xml"]')
            ).not.toBeNull();
        });

        test('retains earlier contributions after a later Grid callback fails', async () => {
            const firstGrid = gridsManager.createGrid('completed-contributor', {
                columnDefs: [{ field: 'value', cellClass: 'saved' }],
                excelStyles: [{ id: 'saved', font: { color: '#112233' } }],
                rowData: [{ value: 'Saved value' }],
            });
            const api = gridsManager.createGrid('failed-contributor', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Partial value' }, { value: 'Throw' }],
            });
            const first = firstGrid.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Saved' })!;
            const failure = new Error('Callback failed');
            expect(() =>
                api.getSheetDataForExcel({
                    ...sheetExtras,
                    sheetName: 'Retry',
                    processCellCallback: ({ value }) => {
                        if (value === 'Throw') {
                            throw failure;
                        }
                        return value;
                    },
                })
            ).toThrow(failure);

            const single = await expectWorkbook(api.getDataAsExcel({ sheetName: 'Independent' }), [
                { name: 'Independent', rows: [['Value'], ['Partial value'], ['Throw']] },
            ]);
            expectNoSheetExtras(single);
            api.setGridOption('rowData', [{ value: 'Retry value' }]);
            const retry = api.getSheetDataForExcel({ sheetName: 'Retry' })!;
            const data = [first, retry];
            const blob = await packageSheets(api, { data });
            const result = await expectWorkbook(blob, [
                { name: 'Saved', rows: [['Value'], ['Saved value']] },
                { name: 'Retry', rows: [['Value'], ['Retry value']] },
            ]);
            expect(result.readXml('/xl/sharedStrings.xml').documentElement.textContent).not.toContain('Partial value');
            expect(result.readXml('/xl/styles.xml').querySelector('color[rgb="FF112233"]')).not.toBeNull();
            expect(result.readXml('/xl/worksheets/sheet1.xml').querySelector('drawing')).not.toBeNull();
            expect(result.readXml('/xl/worksheets/sheet1.xml').querySelector('legacyDrawing')).not.toBeNull();
            expect(
                result.readXml('/xl/worksheets/sheet2.xml').querySelector('tableParts, drawing, legacyDrawing')
            ).toBeNull();
        });
    });

    test.each([false, true])(
        'retains a replacement session after an earlier asynchronous export settles (failure: %s)',
        async (failure) => {
            const api = gridsManager.createGrid('overlapping-exports', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'First value' }],
            });
            const first = api.getSheetDataForExcel({
                sheetName: 'First',
                addImageToCell: failure
                    ? () => ({
                          image: {
                              id: 'invalid-image',
                              imageType: 'png',
                              base64: 'data:image/png;base64,%%%',
                              width: 1,
                              height: 1,
                          },
                      })
                    : undefined,
            })!;
            const pending = api.exportMultipleSheetsAsExcel({ data: [first] });
            const settled = failure ? expect(pending).rejects.toThrow() : expect(pending).resolves.toBeUndefined();
            api.setGridOption('rowData', [{ value: 'Second value' }]);
            const second = api.getSheetDataForExcel({ sheetName: 'Second' })!;

            await settled;

            await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [second] }), [
                { name: 'Second', rows: [['Value'], ['Second value']] },
            ]);
        }
    );

    test('keeps tab colours and custom rows on the selected sheets in output order', async () => {
        const api = gridsManager.createGrid('tab-colours', {
            columnDefs: [{ field: 'a' }],
            rowData: [{ a: 'Data' }],
        });
        const prepare = (sheetName: string, tabColor?: string) =>
            api.getSheetDataForExcel({
                sheetName,
                tabColor,
                prependContent: [{ cells: [{ data: { type: 'String', value: sheetName } }] }],
                appendContent: [{ cells: [{ data: { type: 'String', value: 'End ' + sheetName } }] }],
            })!;
        const first = prepare('First', '#127ABC');
        prepare('Omitted', '#AAAAAA');
        const second = prepare('Second', 'CC5544');
        const third = prepare('Third');
        const { readXml } = await expectWorkbook(
            api.getMultipleSheetsAsExcel({ data: [second, first, third] }),
            ['Second', 'First', 'Third'].map((name) => ({ name, rows: [[name], ['A'], ['Data'], ['End ' + name]] }))
        );
        const colour = (index: number) =>
            readXml('/xl/worksheets/sheet' + index + '.xml').querySelector('sheetPr > tabColor');
        expect(colour(1)?.getAttribute('rgb')).toBe('FFCC5544');
        expect(colour(2)?.getAttribute('rgb')).toBe('FF127ABC');
        expect(colour(3)).toBeNull();
    });

    test('uses the default tab colour for single-sheet exports and ignores invalid overrides', async () => {
        enableDevValidations({ suppress: [365] });
        const api = gridsManager.createGrid('tab-colour', {
            columnDefs: [{ field: 'a' }],
            defaultExcelExportParams: { tabColor: '#127ABC' },
        });
        const defaults = await readExcelWorkbook(api.getDataAsExcel());
        const tab = defaults.readXml('/xl/worksheets/sheet1.xml').querySelector('sheetPr > tabColor');
        expect(tab?.getAttribute('rgb')).toBe('FF127ABC');

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const override = await readExcelWorkbook(api.getDataAsExcel({ tabColor: 'red" & blue' }));
        expect(override.readXml('/xl/worksheets/sheet1.xml').querySelector('tabColor')).toBeNull();
        expect(warn.mock.calls[0]?.[0]).toBe('AG Grid: warning #365');
    });

    test('accepts separately prepared sheets with identical XML', async () => {
        const api = gridsManager.createGrid('identical-worksheets', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Value' }],
        });
        const first = api.getSheetDataForExcel({ sheetName: 'First' })!;
        const second = api.getSheetDataForExcel({ sheetName: 'Second' })!;
        expect(first).toBe(second);
        await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [first, second] }), [
            { name: 'First', rows: [['Value'], ['Value']] },
            { name: 'Second', rows: [['Value'], ['Value']] },
        ]);
    });

    test('combines two Grid contributors and a resolved worksheet in the same workbook', async () => {
        const first = gridsManager.createGrid('first-contributor', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'First grid' }],
        });
        const second = gridsManager.createGrid('second-contributor', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Second grid' }],
        });
        const firstSheet = first.getSheetDataForExcel({ sheetName: 'First' })!;
        const applicationSheet = sharedWorkbookSession.prepare().addWorksheet([], {
            name: 'Application data',
            table: {
                columns: [{ width: 100 }],
                rows: [{ cells: [{ data: { type: 's', value: 'Not loaded in either grid' } }] }],
            },
        });
        const secondSheet = second.getSheetDataForExcel({ sheetName: 'Second' })!;

        await expectWorkbook(getMultipleSheetsAsExcel({ data: [secondSheet, applicationSheet.xml, firstSheet] }), [
            { name: 'Second', rows: [['Value'], ['Second grid']] },
            { name: 'Application data', rows: [['Not loaded in either grid']] },
            { name: 'First', rows: [['Value'], ['First grid']] },
        ]);
    });

    test.each([false, true])('packages only the second prepared sheet (compressed: %s)', async (compressed) => {
        const api = gridsManager.createGrid('subset', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Excluded value' }],
        });
        const first = api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Excluded' })!;
        api.setGridOption('rowData', [{ value: 'Included value' }, { value: 'Another included value' }]);
        const second = api.getSheetDataForExcel({ sheetName: 'Included' })!;
        expect(second).not.toBe(first);

        let blob;
        if (compressed) {
            await api.exportMultipleSheetsAsExcel({ data: [second] });
            blob = await objectUrls.pullBlob();
        } else {
            blob = api.getMultipleSheetsAsExcel({ data: [second] });
        }

        const workbook = await expectWorkbook(blob, [
            { name: 'Included', rows: [['Value'], ['Included value'], ['Another included value']] },
        ]);
        expectNoSheetExtras(workbook);
        expect(workbook.readXml('/xl/sharedStrings.xml').documentElement.textContent).not.toContain('Excluded value');
    });

    test('omits retained strings after a failed contribution without changing shared or numeric values', async () => {
        const api = gridsManager.createGrid('abandoned-sheets', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Private' }, { value: 'Shared' }],
        });
        api.getSheetDataForExcel({ sheetName: 'Retained' });
        expect(() =>
            api.getSheetDataForExcel({
                processCellCallback: () => {
                    throw new Error('Stopped');
                },
            })
        ).toThrow('Stopped');
        api.setGridOption('rowData', [{ value: 'Shared' }, { value: 'Public' }, { value: 1 }]);
        const next = api.getSheetDataForExcel({ sheetName: 'Public' })!;
        const { readXml } = await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [next] }), [
            { name: 'Public', rows: [['Value'], ['Shared'], ['Public'], [1]] },
        ]);
        expect(readXml('/xl/sharedStrings.xml').documentElement.textContent).not.toContain('Private');
    });

    test('keeps the selected sheet resources when earlier media and table IDs are omitted', async () => {
        const api = gridsManager.createGrid('selected-resources', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Excluded' }],
        });
        api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Excluded' });
        api.setGridOption('rowData', [{ value: 'Included' }]);
        const sheet = api.getSheetDataForExcel({
            sheetName: 'Included',
            exportAsExcelTable: { name: 'IncludedTable' },
            processNoteCallback: () => ({ text: 'Included note' }),
            addImageToCell: (row, column, value) => {
                const cell = sheetExtras.addImageToCell!(row, column, value)!;
                return { ...cell, image: { ...cell.image, id: 'included-image' } };
            },
        })!;

        const result = await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [sheet] }), [
            { name: 'Included', rows: [['Value'], ['Included']] },
        ]);
        expect(result.zip.FullPaths.filter((path: string) => /\/media\/image/.test(path))).toEqual([
            'Root Entry/xl/media/image2.png',
        ]);
        expect(
            result.readXml('/xl/drawings/_rels/drawing1.xml.rels').querySelector('Relationship')?.getAttribute('Target')
        ).toBe('../media/image2.png');
        expect(result.readXml('/xl/comments1.xml').documentElement.textContent).toContain('Included note');
        expect(result.readXml('/xl/tables/table2.xml').documentElement.getAttribute('displayName')).toBe(
            'IncludedTable'
        );
        expect(
            Array.from(result.readXml('/xl/worksheets/_rels/sheet1.xml.rels').querySelectorAll('Relationship')).map(
                (relationship) => relationship.getAttribute('Target')
            )
        ).toEqual([
            '../drawings/drawing1.xml',
            '../drawings/vmlDrawing1.vml',
            '../tables/table2.xml',
            '../comments1.xml',
        ]);
    });

    test('remaps only live string references when selecting and reordering customised sheets', async () => {
        const api = gridsManager.createGrid('edited-strings', {
            columnDefs: [{ field: 'value' }],
        });
        const prepare = (value: string) => {
            api.setGridOption('rowData', [{ value }]);
            return api.getSheetDataForExcel({ sheetName: value, skipColumnHeaders: true })!;
        };
        const first = prepare('Alpha');
        prepare('Private');
        const last = prepare('Gamma');
        const edited = first.replace('<v>0</v>', '<!-- value --><v>0</v>');
        const { readXml } = await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [last, edited] }), [
            { name: 'Gamma', rows: [['Gamma']] },
            { name: 'Alpha', rows: [['Alpha']] },
        ]);
        expect(readXml('/xl/sharedStrings.xml').documentElement.textContent).not.toContain('Private');
    });

    test('matches relationship attributes by namespace, not prefix or text in comments', async () => {
        const api = gridsManager.createGrid('relationship-namespaces', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Test' }],
        });
        const sheet = api.getSheetDataForExcel(sheetExtras)!;
        const edited = sheet
            .replace('xmlns:r=', 'xmlns:links=')
            .replaceAll('r:id=', 'links:id=')
            .replace('</worksheet>', '<!-- <drawing r:id="rId999"/> --></worksheet>');
        const { readXml } = await readExcelWorkbook(api.getMultipleSheetsAsExcel({ data: [edited] }));
        expect(readXml('/xl/worksheets/sheet1.xml').querySelector('tablePart')?.getAttribute('links:id')).toBe('rId3');
    });

    test.each(['swapped', 'missing', 'removed', 'duplicate', 'misplaced', 'unknown', 'wrong namespace'])(
        'rejects invalid worksheet references (%s) and permits immediate recovery',
        async (scenario) => {
            enableDevValidations({ suppress: [363] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('edited-references', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Value' }],
            });
            const sheet = api.getSheetDataForExcel(sheetExtras)!;
            const table = '<tablePart r:id="rId3"/>';
            const edits: Record<string, string> = {
                swapped: sheet
                    .replace('drawing r:id="rId1"', 'drawing r:id="rId3"')
                    .replace(table, '<tablePart r:id="rId1"/>'),
                missing: sheet.replace(table, '<tablePart/>'),
                removed: sheet.replace(table, ''),
                duplicate: sheet.replace(table, table + table),
                misplaced: sheet.replace(table, '').replace('</worksheet>', table + '</worksheet>'),
                unknown: sheet.replace(table, '<tablePart r:id="rId99"/>'),
                'wrong namespace': sheet.replace(table, '<tablePart xmlns:r="urn:other" r:id="rId3"/>'),
            };
            expect(edits[scenario]).not.toBe(sheet);
            expect(api.getMultipleSheetsAsExcel({ data: [edits[scenario]] })).toBeUndefined();
            expect(warn.mock.calls[0]?.[0]).toBe('AG Grid: warning #363');
            expect(api.getDataAsExcel()).toBeInstanceOf(Blob);
        }
    );

    test('bounds duplicate worksheet names before escaping', async () => {
        const api = gridsManager.createGrid('sheet-names', { columnDefs: [{ field: 'value' }] });
        const name = 'R&D' + 'a'.repeat(28);
        const data = [name, name, name.toUpperCase()].map((sheetName) => api.getSheetDataForExcel({ sheetName })!);
        const { readXml } = await readExcelWorkbook(api.getMultipleSheetsAsExcel({ data }));
        const sheets = readXml('/xl/workbook.xml').querySelectorAll('sheet');
        expect(Array.from(sheets, (sheet) => sheet.getAttribute('name'))).toEqual([
            name,
            name.slice(0, 29) + '_1',
            name.slice(0, 29).toUpperCase() + '_2',
        ]);
    });

    test.each([undefined, ''])('preserves the Grid note author fallback with author %j', async (author) => {
        const api = gridsManager.createGrid('note-author', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Value' }],
        });
        const params: ExcelExportParams = { author, processNoteCallback: () => ({ text: 'Review' }) };
        const single = api.getDataAsExcel(params);
        const sheet = api.getSheetDataForExcel(params)!;
        const multiple = api.getMultipleSheetsAsExcel({ author, data: [sheet] });
        for (const blob of [single, multiple]) {
            const { readXml } = await readExcelWorkbook(blob);
            expect(readXml('/docProps/core.xml').getElementsByTagName('dc:creator')[0].textContent).toBe(
                author ?? 'AG Grid'
            );
            expect(readXml('/xl/comments1.xml').querySelector('author')?.textContent).toBe('AG Grid');
        }
    });

    test('preserves special characters in the workbook author', async () => {
        const api = gridsManager.createGrid('author', { columnDefs: [{ field: 'value' }] });
        const author = 'Research & Development\t<Team>\r\nLondon';
        const { readXml } = await readExcelWorkbook(api.getDataAsExcel({ author }));
        expect(readXml('/docProps/core.xml').getElementsByTagName('dc:creator')[0].textContent).toBe(author);
    });

    test('preserves the positional fallback for caller-edited worksheet XML', async () => {
        const api = gridsManager.createGrid('edited-xml', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Original value' }],
        });
        const sheet = api.getSheetDataForExcel({ sheetName: 'Edited' })!;
        const edited = sheet.replace('rightToLeft="0"', 'rightToLeft="1"');
        expect(edited).not.toBe(sheet);

        const result = await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [edited] }), [
            { name: 'Edited', rows: [['Value'], ['Original value']] },
        ]);
        expect(
            result.readXml('/xl/worksheets/sheet1.xml').querySelector('sheetView')?.getAttribute('rightToLeft')
        ).toBe('1');
    });

    test.each([false, true])(
        'recovers a normal export after sheet preparation throws (earlier sheet from another grid: %s)',
        async (prepareEarlierSheet) => {
            const api = gridsManager.createGrid('failing-sheet', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Partial value' }, { value: 'Throw' }],
            });
            let earlierSheet: string | undefined;
            if (prepareEarlierSheet) {
                const earlier = gridsManager.createGrid('earlier-sheet', {
                    columnDefs: [{ field: 'value' }],
                    rowData: [{ value: 'Earlier value' }],
                });
                earlierSheet = earlier.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Earlier' });
                expect(earlierSheet).toEqual(expect.any(String));
            }
            const failure = new Error('processCellCallback failed');

            expect(() =>
                api.getSheetDataForExcel({
                    ...sheetExtras,
                    sheetName: 'Failed',
                    processCellCallback: ({ value }) => {
                        if (value === 'Throw') {
                            throw failure;
                        }
                        return value;
                    },
                })
            ).toThrow(failure);

            api.setGridOption('rowData', [{ value: 'Recovered value' }]);
            const workbook = await expectWorkbook(api.getDataAsExcel({ sheetName: 'Recovered' }), [
                { name: 'Recovered', rows: [['Value'], ['Recovered value']] },
            ]);
            expectNoSheetExtras(workbook);
            if (earlierSheet) {
                await expectWorkbook(api.getMultipleSheetsAsExcel({ data: [earlierSheet] }), [
                    { name: 'Earlier', rows: [['Value'], ['Earlier value']] },
                ]);
            }
        }
    );

    test.each(['getter', 'download', 'new sheet'] as const)(
        'recovers immediately through the %s after direct worksheet preparation fails',
        async (exportPath) => {
            const api = gridsManager.createGrid('failed-direct-worksheet', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Discarded value' }],
            });
            api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Discarded' });
            const failed = sharedWorkbookSession.prepare();
            const failure = new Error('Worksheet value could not be read');

            try {
                expect(() =>
                    failed.addWorksheet([], {
                        name: 'Failed',
                        table: {
                            columns: [{ width: 100 }, { width: 100 }],
                            rows: [
                                {
                                    cells: [
                                        { data: { type: 's', value: 'Partial value' } },
                                        {
                                            data: {
                                                type: 's',
                                                get value(): string {
                                                    throw failure;
                                                },
                                            },
                                        },
                                    ],
                                },
                            ],
                        },
                    })
                ).toThrow(failure);

                api.setGridOption('rowData', [{ value: 'Recovered value' }]);
                let blob;
                if (exportPath === 'getter') {
                    blob = api.getDataAsExcel({ sheetName: 'Recovered' });
                } else if (exportPath === 'download') {
                    await api.exportDataAsExcel({ sheetName: 'Recovered' });
                    blob = await objectUrls.pullBlob();
                } else {
                    const sheet = api.getSheetDataForExcel({ sheetName: 'Recovered' })!;
                    blob = api.getMultipleSheetsAsExcel({ data: [sheet] });
                }
                const workbook = await expectWorkbook(blob, [
                    { name: 'Recovered', rows: [['Value'], ['Recovered value']] },
                ]);
                expectNoSheetExtras(workbook);
            } finally {
                // Also clear a broken session when this regression test fails.
                sharedWorkbookSession.finish(failed);
            }
        }
    );

    test("warns and discards another grid's prepared sheet after direct worksheet preparation fails", async () => {
        enableDevValidations({ suppress: [363] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const contributor = gridsManager.createGrid('orphaned-contributor', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Orphaned value' }],
        });
        const orphaned = contributor.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Orphaned' })!;
        const failed = sharedWorkbookSession.prepare();
        const failure = new Error('Worksheet value could not be read');

        try {
            expect(() =>
                failed.addWorksheet([], {
                    name: 'Failed',
                    table: {
                        columns: [{ width: 100 }],
                        rows: [
                            {
                                cells: [
                                    {
                                        data: {
                                            type: 's',
                                            get value(): string {
                                                throw failure;
                                            },
                                        },
                                    },
                                ],
                            },
                        ],
                    },
                })
            ).toThrow(failure);

            expect(contributor.getMultipleSheetsAsExcel({ data: [orphaned] })).toBeUndefined();
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toBe('AG Grid: warning #363');
            expect(objectUrls.all()).toHaveLength(0);
            await expectWorkbook(contributor.getDataAsExcel({ sheetName: 'Recovered' }), [
                { name: 'Recovered', rows: [['Value'], ['Orphaned value']] },
            ]);
        } finally {
            // Also clear a broken session when this regression test fails.
            sharedWorkbookSession.finish(failed);
        }
    });

    test.each([false, true])('recovers after a normal export callback throws (compressed: %s)', async (compressed) => {
        const api = gridsManager.createGrid('failing-normal-export', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Partial value' }, { value: 'Throw' }],
        });
        const failure = new Error('processCellCallback failed');
        const params: ExcelExportParams = {
            ...sheetExtras,
            sheetName: 'Failed',
            processCellCallback: ({ value }) => {
                if (value === 'Throw') {
                    throw failure;
                }
                return value;
            },
        };

        if (compressed) {
            await expect(api.exportDataAsExcel(params)).rejects.toThrow(failure);
            expect(objectUrls.all()).toHaveLength(0);
        } else {
            expect(() => api.getDataAsExcel(params)).toThrow(failure);
        }

        api.setGridOption('rowData', [{ value: 'Recovered value' }]);
        let blob;
        if (compressed) {
            await api.exportDataAsExcel({ sheetName: 'Recovered' });
            blob = await objectUrls.pullBlob();
        } else {
            blob = api.getDataAsExcel({ sheetName: 'Recovered' });
        }
        const workbook = await expectWorkbook(blob, [{ name: 'Recovered', rows: [['Value'], ['Recovered value']] }]);
        expectNoSheetExtras(workbook);
    });

    test.each(['package getter', 'third-grid getter', 'third-grid download'] as const)(
        'packages existing sheets from two grids with the %s',
        async (packager) => {
            const first = gridsManager.createGrid('first-source', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'First value' }],
            });
            const second = gridsManager.createGrid('second-source', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Second value' }, { value: 'Another second value' }],
            });
            const other = gridsManager.createGrid('packaging-grid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Not included' }],
            });
            const firstSheet = first.getSheetDataForExcel({ sheetName: 'First' })!;
            const secondSheet = second.getSheetDataForExcel({ sheetName: 'Second' })!;
            // Different row counts keep this reorder unambiguous even with sheet-local shared strings.
            expect(secondSheet).not.toBe(firstSheet);
            const params = { data: [secondSheet, firstSheet] };

            let blob;
            if (packager === 'package getter') {
                blob = getMultipleSheetsAsExcel(params);
            } else if (packager === 'third-grid getter') {
                blob = other.getMultipleSheetsAsExcel(params);
            } else {
                await other.exportMultipleSheetsAsExcel(params);
                blob = await objectUrls.pullBlob();
            }

            const workbook = await expectWorkbook(blob, [
                { name: 'Second', rows: [['Value'], ['Second value'], ['Another second value']] },
                { name: 'First', rows: [['Value'], ['First value']] },
            ]);
            expectNoSheetExtras(workbook);

            const fresh = await expectWorkbook(first.getDataAsExcel({ sheetName: 'Fresh' }), [
                { name: 'Fresh', rows: [['Value'], ['First value']] },
            ]);
            expectNoSheetExtras(fresh);
        }
    );
});
