import { TestGridsManager } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ColDef, ExcelExportParams, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { ExcelExportModule, PivotModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { readExcelWorkbook } from '../export/excelWorkbookTestUtils';
import { describeInTimezones } from '../timezone-test-utils';

/** Dates first, then strings, so the two Date types sit side by side. */
const COLUMNS = ['date', 'dateTime', 'dateString', 'dateTimeString'] as const;

/** Excel serials of local `2020-10-10T23:30:15`, `2020-10-10T23:30`, `2020-10-10` and `2020-10-11`. */
const SERIAL = { withSeconds: 44114.97934027778, withMinutes: 44114.979166666664, oct10: 44114, oct11: 44115 };

describeInTimezones('date lock-in: Excel export', () => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, ExcelExportModule, PivotModule],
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

    it('a DateTime style preserves local dates and times and leaves ISO strings unchanged', async () => {
        const api = await createGrid(
            { cellClass: 'dateTimeStyle' },
            { excelStyles: [{ id: 'dateTimeStyle', dataType: 'DateTime', numberFormat: { format: 'yyyy-mm-dd' } }] }
        );

        expect(await bodyCells(api)).toEqual([
            [
                ['d', '2020-10-10T23:30:15.000'],
                ['d', '2020-10-10T23:30:15.000'],
                ['d', '2020-10-10'],
                ['d', '2020-10-10T23:30:00'],
            ],
            [
                ['d', '2020-10-11T00:00:00.000'],
                ['d', '2020-10-11T00:00:00.000'],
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
    });

    test('a DateTime style writes a group date average as a date, whatever its formatter', async () => {
        const api = await gridsManager.createGridAndWait('excel', {
            excelStyles: [{ id: 'dateTimeStyle', dataType: 'DateTime' }],
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                {
                    field: 'v',
                    cellDataType: 'dateTime',
                    aggFunc: 'avg',
                    cellClass: 'dateTimeStyle',
                    valueFormatter: () => 'F',
                },
            ],
            rowData: [
                { g: 'x', v: local(2020, 10, 10, 10) },
                { g: 'x', v: local(2020, 10, 10, 12) },
            ],
        });

        const [groupRow] = await bodyCells(api);
        expect(groupRow[1]).toEqual(['d', '2020-10-10T11:00:00.000']);
    });

    test('String-styled and merged cells write Dates as local ISO text', async () => {
        const api = await gridsManager.createGridAndWait('excel', {
            excelStyles: [{ id: 'text', dataType: 'String' }],
            columnDefs: [
                { field: 'text', cellDataType: 'date', cellClass: 'text' },
                { field: 'merged', cellDataType: 'date', colSpan: () => 2 },
                { field: 'covered' },
            ],
            rowData: [{ text: local(2020, 10, 10, 23, 30), merged: local(2020, 10, 10, 23, 30) }],
        });

        expect(await bodyCells(api)).toEqual([
            [
                ['s', '2020-10-10'],
                ['s', '2020-10-10'],
            ],
        ]);
    });

    test('a leaf in a typed group column keeps its own type (multipleColumns)', async () => {
        const api = await gridsManager.createGridAndWait('excel', {
            columnDefs: [{ field: 'date', cellDataType: 'date', rowGroup: true, hide: true }],
            autoGroupColumnDef: { field: 'dateTime', cellDataType: 'dateTime', cellClass: 'text' },
            rowData: rowData().slice(0, 1),
            groupDisplayType: 'multipleColumns',
            groupDefaultExpanded: -1,
            excelStyles: [{ id: 'text', dataType: 'String' }],
        });

        expect(await bodyCells(api)).toEqual([[['s', '2020-10-10']], [['s', '2020-10-10T23:30:15']]]);
    });

    test.each([undefined, 'text'])(
        'a Date returned by processRowGroupCallback for a full width group takes the type of the grouped column (cellClass: %s)',
        async (cellClass) => {
            const api = await gridsManager.createGridAndWait('excel', {
                columnDefs: [
                    { field: 'dateTime', cellDataType: 'dateTime', rowGroup: true, hide: true },
                    { field: 'date', cellDataType: 'date', cellClass },
                ],
                rowData: rowData().slice(0, 1),
                groupDisplayType: 'groupRows',
                groupDefaultExpanded: -1,
                excelStyles: [{ id: 'text', dataType: 'String' }],
            });

            expect(
                await bodyCells(api, { processRowGroupCallback: ({ node }) => node.allLeafChildren![0].data.dateTime })
            ).toEqual([[['s', '2020-10-10T23:30:15']], [['s', '2020-10-10']]]);
        }
    );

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
                ['d', '2020-10-10T23:30:15.000'],
            ],
        ]);
    });

    test('regular cells and the PivotTable cache preserve the same local time across seasons', async () => {
        const api = await gridsManager.createGridAndWait('date-parity', {
            columnDefs: [{ field: 'country' }, { field: 'when', cellDataType: 'dateTime', cellClass: 'timestamp' }],
            excelStyles: [{ id: 'timestamp', dataType: 'DateTime' }],
            rowData: [
                { country: 'A', when: new Date(2020, 0, 1) },
                { country: 'B', when: new Date(2020, 6, 1, 23, 59, 59, 123) },
            ],
        });
        const expected = ['2020-01-01T00:00:00.000', '2020-07-01T23:59:59.123'];
        const cells = await bodyCells(api);
        expect(cells.map((row) => row[1])).toEqual(expected.map((value) => ['d', value]));

        api.applyColumnState({
            state: [
                { colId: 'country', rowGroup: true },
                { colId: 'when', aggFunc: 'max' },
            ],
        });
        api.setGridOption('pivotMode', true);
        const { readXml } = await readExcelWorkbook(api.getDataAsExcel({ exportAsExcelPivotTable: true }));
        const records = readXml('/xl/pivotCache/pivotCacheRecords1.xml');
        expect(Array.from(records.querySelectorAll('r > d'), (date) => date.getAttribute('v'))).toEqual(expected);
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
            ['2020-10-10T23:30:00.000Z', 1, null],
            ['2020-10-11T06:30:00.000Z', null, 2],
        ]);
        expect(source).toEqual([
            ['When', 'Day', 'Gold'],
            ['2020-10-10T23:30:00.000Z', '2020-10-10', 1],
            ['2020-10-11T06:30:00.000Z', '2020-10-11', 2],
        ]);
    });
});
