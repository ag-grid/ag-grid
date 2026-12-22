import { TestGridsManager } from 'ag-test-utils';
import { it } from 'vitest';
import * as XLSX from 'xlsx';

import type { ColDef, ExcelExportParams, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { ExcelExportModule, PivotModule, TreeDataModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { readExcelWorkbook } from '../export/excelWorkbookTestUtils';
import { describeInTimezones } from '../timezone-test-utils';

/** Dates first, then strings, so the two Date types sit side by side. */
const COLUMNS = ['date', 'dateTime', 'dateString', 'dateTimeString'] as const;

/** Excel serials of local `2020-10-10T23:30:15`, `2020-10-10T23:30`, `2020-10-10` and `2020-10-11`. */
const SERIAL = { withSeconds: 44114.97934027778, withMinutes: 44114.979166666664, oct10: 44114, oct11: 44115 };

describeInTimezones('date lock-in: Excel export', () => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, ExcelExportModule, PivotModule, TreeDataModule],
    });

    afterEach(() => gridsManager.reset());

    function rowData() {
        return [
            {
                date: local(2020, 10, 10, 23, 30, 15),
                dateTime: local(2020, 10, 10, 23, 30, 15),
                dateString: DATE_STRINGS.dateOnly,
                dateTimeString: DATE_STRINGS.noOffset,
            },
            {
                date: local(2020, 10, 11),
                dateTime: local(2020, 10, 11),
                dateString: '2020-10-11',
                dateTimeString: DATE_STRINGS.positiveOffset,
            },
            { date: null, dateTime: null, dateString: '2020-10-12', dateTimeString: DATE_STRINGS.utc },
        ];
    }

    function createGrid(colDef: ColDef = {}, gridOptions: GridOptions = {}): Promise<GridApi> {
        return gridsManager.createGridAndWait('excel', {
            columnDefs: COLUMNS.map((type) => ({ field: type, cellDataType: type, ...colDef })),
            rowData: rowData(),
            ...gridOptions,
        });
    }

    /** The body rows (header row dropped), each cell `[t, text]` as written to the sheet XML. */
    async function bodyCells(api: GridApi, params?: ExcelExportParams): Promise<[string | null, string | null][][]> {
        const { readXml } = await readExcelWorkbook(api.getDataAsExcel(params));
        const shared = Array.from(readXml('/xl/sharedStrings.xml').querySelectorAll('si'), (si) =>
            si.textContent?.trim()
        );
        const rows = Array.from(readXml('/xl/worksheets/sheet1.xml').querySelectorAll('row')).slice(1);
        return rows.map((row) =>
            Array.from(row.querySelectorAll('c'), (cell) => {
                const type = cell.getAttribute('t');
                const text = cell.querySelector('v')?.textContent ?? null;
                return [type, type === 's' && text != null ? shared[Number(text)] : text];
            })
        );
    }

    test('writes each body date as a shared string of its formatted value', async () => {
        const api = await createGrid();

        expect(await bodyCells(api)).toEqual([
            [
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:15'],
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:00'],
            ],
            [
                ['s', '2020-10-11'],
                ['s', '2020-10-11T00:00:00'],
                ['s', '2020-10-11'],
                ['s', '2020-10-10T23:30:00+05:00'],
            ],
            [
                ['s', '2020-10-12'],
                ['s', '2020-10-10T23:30:00Z'],
            ],
        ]);
    });

    // AG-19887
    test('with useValueFormatterForExport false, writes Dates as local ISO text, date-only for date columns', async () => {
        const api = await createGrid({ useValueFormatterForExport: false });

        expect(await bodyCells(api)).toEqual([
            [
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:15'],
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:00'],
            ],
            [
                ['s', '2020-10-11'],
                ['s', '2020-10-11T00:00:00'],
                ['s', '2020-10-11'],
                ['s', '2020-10-10T23:30:00+05:00'],
            ],
            [
                ['s', '2020-10-12'],
                ['s', '2020-10-10T23:30:00Z'],
            ],
        ]);
    });

    // AG-19887
    test.each([true, false])(
        'an Excel style with dataType DateTime writes Dates as yyyy-mm-ddThh:mm:ss in d cells (useValueFormatterForExport %s)',
        async (useValueFormatterForExport) => {
            const api = await createGrid(
                { cellClass: 'dateTimeStyle', useValueFormatterForExport },
                { excelStyles: [{ id: 'dateTimeStyle', dataType: 'DateTime', numberFormat: { format: 'yyyy-mm-dd' } }] }
            );

            expect(await bodyCells(api)).toEqual([
                [
                    ['d', '2020-10-10T23:30:15'],
                    ['d', '2020-10-10T23:30:15'],
                    ['d', '2020-10-10'],
                    ['d', '2020-10-10T23:30:00'],
                ],
                [
                    ['d', '2020-10-11T00:00:00'],
                    ['d', '2020-10-11T00:00:00'],
                    ['d', '2020-10-11'],
                    ['d', '2020-10-10T23:30:00+05:00'],
                ],
                [
                    [null, null],
                    [null, null],
                    ['d', '2020-10-12'],
                    ['d', '2020-10-10T23:30:00Z'],
                ],
            ]);
        }
    );

    test('a String-styled, a merged and an Invalid Date cell write no Date.toString() text', async () => {
        const api = await gridsManager.createGridAndWait('excel', {
            excelStyles: [
                { id: 'text', dataType: 'String' },
                { id: 'dateTimeStyle', dataType: 'DateTime' },
            ],
            columnDefs: [
                { field: 'styled', cellDataType: 'date', cellClass: 'text' },
                { field: 'merged', cellDataType: 'date', colSpan: () => 2 },
                { field: 'covered' },
                { field: 'invalid', cellDataType: 'dateTime', cellClass: 'dateTimeStyle' },
            ],
            rowData: [
                { styled: local(2020, 10, 10, 23, 30), merged: local(2020, 10, 10, 23, 30), invalid: new Date(NaN) },
            ],
        });

        expect(await bodyCells(api)).toEqual([
            [
                ['s', '2020-10-10'],
                ['s', '2020-10-10'],
                [null, null],
            ],
        ]);
    });

    test('a Date returned by processCellCallback is written as local ISO text in s and d cells', async () => {
        const api = await gridsManager.createGridAndWait('excel', {
            excelStyles: [{ id: 'dateTimeStyle', dataType: 'DateTime' }],
            columnDefs: [
                { field: 'date', cellDataType: 'date' },
                { field: 'dateTime', cellDataType: 'dateTime' },
                { field: 'styled', cellDataType: 'date', cellClass: 'dateTimeStyle' },
            ],
            rowData: [
                {
                    date: local(2020, 10, 10, 23, 30, 15),
                    dateTime: local(2020, 10, 10, 23, 30, 15),
                    styled: local(2020, 10, 10, 23, 30, 15),
                },
            ],
        });

        expect(await bodyCells(api, { processCellCallback: ({ value }) => value })).toEqual([
            [
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:15'],
                ['d', '2020-10-10T23:30:15'],
            ],
        ]);
    });

    test('processCellCallback gets the Date instant, written as the string it returns', async () => {
        const api = await createGrid();
        const first = local(2020, 10, 10, 23, 30, 15).toISOString();
        const second = local(2020, 10, 11).toISOString();

        const cells = await bodyCells(api, {
            processCellCallback: ({ value }) => (value instanceof Date ? value.toISOString() : value),
        });

        expect(cells).toEqual([
            [
                ['s', first],
                ['s', first],
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:00'],
            ],
            [
                ['s', second],
                ['s', second],
                ['s', '2020-10-11'],
                ['s', '2020-10-10T23:30:00+05:00'],
            ],
            [
                ['s', '2020-10-12'],
                ['s', '2020-10-10T23:30:00Z'],
            ],
        ]);
    });

    describe('group cells with useValueFormatterForExport false write local ISO text', () => {
        const groupRows = () => [
            { day: local(2020, 10, 10), kind: 'a', at: local(2020, 10, 10, 23, 30, 15) },
            { day: local(2020, 10, 10), kind: 'b', at: local(2020, 10, 10, 8, 0) },
        ];
        const groupColumns: ColDef[] = [
            { field: 'day', cellDataType: 'date', rowGroup: true, hide: true, useValueFormatterForExport: false },
            { field: 'kind', rowGroup: true, hide: true },
            { field: 'at', cellDataType: 'dateTime', aggFunc: 'max', useValueFormatterForExport: false },
        ];

        test('single group column', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns,
                rowData: groupRows(),
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(
                [
                    '" -> 2020-10-10","2020-10-10T23:30:15"',
                    '" -> 2020-10-10 -> a","2020-10-10T23:30:15"',
                    '"","2020-10-10T23:30:15"',
                    '" -> 2020-10-10 -> b","2020-10-10T08:00:00"',
                    '"","2020-10-10T08:00:00"',
                ].join('\r\n')
            );
        });

        test('multiple group columns', async () => {
            const api = await gridsManager.createGridAndWait('group', {
                columnDefs: groupColumns,
                rowData: groupRows(),
                groupDisplayType: 'multipleColumns',
                showOpenedGroup: true,
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(
                [
                    '"2020-10-10","","2020-10-10T23:30:15"',
                    '"2020-10-10","a","2020-10-10T23:30:15"',
                    '"2020-10-10","a","2020-10-10T23:30:15"',
                    '"2020-10-10","b","2020-10-10T08:00:00"',
                    '"2020-10-10","b","2020-10-10T08:00:00"',
                ].join('\r\n')
            );
        });

        test('tree data', async () => {
            const api = await gridsManager.createGridAndWait('tree', {
                treeData: true,
                columnDefs: [{ field: 'at', cellDataType: 'dateTime', useValueFormatterForExport: false }],
                autoGroupColumnDef: { useValueFormatterForExport: false },
                rowData: [
                    { path: ['root'], at: local(2020, 10, 11) },
                    { path: ['root', 'leaf'], at: local(2020, 10, 10, 23, 30, 15) },
                ],
                getDataPath: (data) => data.path,
                groupDefaultExpanded: -1,
            });

            expect(api.getDataAsCsv({ skipColumnHeaders: true })).toBe(
                '" -> root","2020-10-11T00:00:00"\r\n" -> root -> leaf","2020-10-10T23:30:15"'
            );
        });
    });

    async function pivotSheets(gridOptions: GridOptions) {
        const api = await gridsManager.createGridAndWait('pivot', { pivotMode: true, ...gridOptions });
        const { data } = await readExcelWorkbook(api.getDataAsExcel({ exportAsExcelPivotTable: true }));
        const book = XLSX.read(data, { type: 'array' });
        return book.SheetNames.map((name) =>
            XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: null, raw: true })
        );
    }

    test('a native PivotTable writes date values as serials of the local wall-clock time', async () => {
        const [report, source] = await pivotSheets({
            columnDefs: [
                { field: 'country', rowGroup: true },
                ...COLUMNS.map((type) => ({ field: type, cellDataType: type, aggFunc: 'max' })),
            ],
            rowData: rowData()
                .slice(0, 2)
                .map((row, index) => ({ ...row, country: `C${index}` })),
        });

        const values = [
            ['C0', SERIAL.withSeconds, SERIAL.withSeconds, SERIAL.oct10, SERIAL.withMinutes],
            ['C1', SERIAL.oct11, SERIAL.oct11, SERIAL.oct11, SERIAL.withMinutes],
        ];
        expect(report).toEqual([
            ['Country', 'Max of Date', 'Max of Date Time', 'Max of Date String', 'Max of Date Time String'],
            ...values,
        ]);
        expect(source).toEqual([['Country', 'Date', 'Date Time', 'Date String', 'Date Time String'], ...values]);
    });

    test('a native PivotTable writes date dimensions as their key text', async () => {
        const [report, source] = await pivotSheets({
            columnDefs: [
                { field: 'when', cellDataType: 'dateTimeString', rowGroup: true },
                { field: 'day', cellDataType: 'date', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { when: DATE_STRINGS.utc, day: local(2020, 10, 10, 23, 30), gold: 1 },
                { when: DATE_STRINGS.negativeOffset, day: local(2020, 10, 11), gold: 2 },
            ],
        });

        expect(report).toEqual([
            ['Sum of Gold', 'Day', null],
            ['When', '2020-10-10', '2020-10-11'],
            ['2020-10-10T23:30:00Z', 1, null],
            ['2020-10-10T23:30:00-07:00', null, 2],
        ]);
        expect(source).toEqual([
            ['When', 'Day', 'Gold'],
            ['2020-10-10T23:30:00Z', '2020-10-10', 1],
            ['2020-10-10T23:30:00-07:00', '2020-10-11', 2],
        ]);
    });
});
