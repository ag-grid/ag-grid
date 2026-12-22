import { TestGridsManager } from 'ag-test-utils';
import * as XLSX from 'xlsx';

import type { ColDef, ExcelExportParams, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { ExcelExportModule, PivotModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, TO_STRING_ZONE, local } from '../date-lock-in-utils';
import { readExcelWorkbook } from '../export/excelWorkbookTestUtils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what Excel export writes for each date cell data type today, in every test zone. Body cells read from the
 * sheet XML as the grid wrote it: `[cell type, text]`, shared strings resolved. A body Date is written as a shared
 * string of its formatted text. A native PivotTable writes dates as serial numbers of the local wall-clock time.
 */

/** Dates first, then strings, so the two Date types sit side by side. */
const COLUMNS = ['date', 'dateTime', 'dateString', 'dateTimeString'] as const;

/** Excel serials of local `2020-10-10T23:30:15`, `2020-10-10T23:30`, `2020-10-10` and `2020-10-11`. */
const SERIAL = { withSeconds: 44114.97934027778, withMinutes: 44114.979166666664, oct10: 44114, oct11: 44115 };

describeInTimezones('date lock-in: Excel export', (timezone) => {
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

        // current behaviour: date rows hold text, not Excel dates; a null Date writes no cell.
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

    test('with useValueFormatterForExport false, writes Date.toString() for Dates', async () => {
        const api = await createGrid({ useValueFormatterForExport: false });
        const zone = TO_STRING_ZONE[timezone];

        expect(await bodyCells(api)).toEqual([
            [
                ['s', `Sat Oct 10 2020 23:30:15 ${zone}`],
                ['s', `Sat Oct 10 2020 23:30:15 ${zone}`],
                ['s', '2020-10-10'],
                ['s', '2020-10-10T23:30:00'],
            ],
            [
                ['s', `Sun Oct 11 2020 00:00:00 ${zone}`],
                ['s', `Sun Oct 11 2020 00:00:00 ${zone}`],
                ['s', '2020-10-11'],
                ['s', '2020-10-10T23:30:00+05:00'],
            ],
            [
                ['s', '2020-10-12'],
                ['s', '2020-10-10T23:30:00Z'],
            ],
        ]);
    });

    test('an Excel style with dataType DateTime writes a d cell, Dates as Date.toString()', async () => {
        const api = await createGrid(
            { cellClass: 'dateTimeStyle' },
            { excelStyles: [{ id: 'dateTimeStyle', dataType: 'DateTime', numberFormat: { format: 'yyyy-mm-dd' } }] }
        );
        const zone = TO_STRING_ZONE[timezone];

        // current behaviour: a `d` cell should hold ISO 8601 text, but a Date is written with its zone name; a string
        // keeps its `Z` or offset.
        expect(await bodyCells(api)).toEqual([
            [
                ['d', `Sat Oct 10 2020 23:30:15 ${zone}`],
                ['d', `Sat Oct 10 2020 23:30:15 ${zone}`],
                ['d', '2020-10-10'],
                ['d', '2020-10-10T23:30:00'],
            ],
            [
                ['d', `Sun Oct 11 2020 00:00:00 ${zone}`],
                ['d', `Sun Oct 11 2020 00:00:00 ${zone}`],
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

        // current behaviour: the same serials in every zone; the `+05:00` offset is dropped.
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
