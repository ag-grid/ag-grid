import { TestGridsManager, objectUrls } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ExcelExportParams, ExcelImage, GridApi } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { ExcelExportModule, exportMultipleSheetsAsExcel, getMultipleSheetsAsExcel } from 'ag-grid-enterprise';

import { ExcelCreator } from '../../../../packages/ag-grid-enterprise/src/excelExport/excelCreator';
import {
    endExcelWorkbookSession,
    getExcelWorkbookSession,
} from '../../../../packages/ag-grid-enterprise/src/excelExport/excelWorkbookSession';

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
        const packageSheets = async (api: GridApi, data: string[]) => {
            if (path === 'grid getter') {
                return api.getMultipleSheetsAsExcel({ data });
            }
            if (path === 'package getter') {
                return getMultipleSheetsAsExcel({ data });
            }
            if (path === 'grid download') {
                await api.exportMultipleSheetsAsExcel({ data });
            } else {
                exportMultipleSheetsAsExcel({ data });
            }
            return objectUrls.pullBlob();
        };

        test.each(['duplicate', 'completed', 'failed', 'empty'] as const)(
            'warns without producing a file for %s data and permits immediate recovery',
            async (scenario) => {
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
                } else {
                    data = [];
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
            }
        );

        test('preserves prepared sheets when edited XML matches another sheet', async () => {
            const api = gridsManager.createGrid('edited-collision', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 1 }],
            });
            const first = api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'First' })!;
            api.setGridOption('rowData', [{ value: 2 }]);
            const second = api.getSheetDataForExcel({ ...sheetExtras, sheetName: 'Second' })!;
            // Equal worksheet resources keep the XML identical apart from the numeric cell.
            const edited = second.replace('<v>2</v>', '<v>1</v>');
            expect(second).not.toBe(first);
            expect(edited).toBe(first);
            const data = [first, edited];

            const blob = await packageSheets(api, data);
            const result = await expectWorkbook(blob, [
                { name: 'First', rows: [['Value'], [1]] },
                { name: 'Second', rows: [['Value'], [1]] },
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
            const blob = await packageSheets(api, data);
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
        const applicationSheet = getExcelWorkbookSession().addWorksheet([], {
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
            const failed = getExcelWorkbookSession();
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
                endExcelWorkbookSession(failed);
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
        const failed = getExcelWorkbookSession();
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
            endExcelWorkbookSession(failed);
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
