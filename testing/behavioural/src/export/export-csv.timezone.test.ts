import { TestGridsManager } from 'ag-test-utils';
import { it } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/** Dates first, then strings, so the two Date types sit side by side. */
const COLUMNS = ['date', 'dateTime', 'dateString', 'dateTimeString'] as const;

const HEADER = '"Date","Date Time","Date String","Date Time String"';

const csv = (...rows: string[][]) => [HEADER, ...rows.map((row) => row.map((v) => `"${v}"`).join(','))].join('\r\n');

describeInTimezones('date lock-in: CSV export', () => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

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

    function createGrid(colDef: ColDef = {}): Promise<GridApi> {
        return gridsManager.createGridAndWait('csv', {
            columnDefs: COLUMNS.map((type) => ({ field: type, cellDataType: type, ...colDef })),
            rowData: rowData(),
        });
    }

    test('writes the formatted value: local date and time for Dates, strings unchanged', async () => {
        const api = await createGrid();

        expect(api.getDataAsCsv()).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    // AG-19887
    test('with useValueFormatterForExport false, writes Dates as local ISO text, date-only for date columns', async () => {
        const api = await createGrid({ useValueFormatterForExport: false });

        expect(api.getDataAsCsv()).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    test('with useValueFormatterForExport false, a type extending date is date-only and an untyped Date keeps its time', async () => {
        const api = await gridsManager.createGridAndWait('csv', {
            dataTypeDefinitions: {
                day: { baseDataType: 'date', extendsDataType: 'date', valueFormatter: () => 'F' },
            },
            columnDefs: [
                { field: 'day', cellDataType: 'day', useValueFormatterForExport: false },
                { field: 'untyped', cellDataType: false },
                { field: 'invalid', cellDataType: 'dateTime', useValueFormatterForExport: false },
            ],
            rowData: [
                {
                    day: local(2020, 10, 10, 23, 30, 15),
                    untyped: local(2020, 10, 10, 23, 30, 15),
                    invalid: new Date(NaN),
                },
            ],
        });

        expect(api.getDataAsCsv()).toBe(
            '"Day","Untyped","Invalid"\r\n"2020-10-10","2020-10-10T23:30:15","Invalid Date"'
        );
    });

    test('a Date returned by processCellCallback is written as local ISO text', async () => {
        const api = await createGrid();

        expect(api.getDataAsCsv({ processCellCallback: ({ value }) => value })).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    test('a custom valueFormatter wins for every type', async () => {
        const api = await createGrid({ valueFormatter: () => 'F' });

        expect(api.getDataAsCsv()).toBe(csv(['F', 'F', 'F', 'F'], ['F', 'F', 'F', 'F'], ['F', 'F', 'F', 'F']));
    });

    test('processCellCallback receives the raw value, and formatValue gives the local formatted text', async () => {
        const api = await createGrid();
        const seen: Record<string, unknown[]> = {};

        const out = api.getDataAsCsv({
            processCellCallback: ({ column, value, formatValue }) => {
                (seen[column.getColId()] ??= []).push(value, formatValue(value));
                return value instanceof Date ? `ms:${value.getTime()}` : String(value);
            },
        });

        expect(seen).toEqual({
            date: [local(2020, 10, 10, 23, 30, 15), '2020-10-10', local(2020, 10, 11), '2020-10-11', null, ''],
            dateTime: [
                local(2020, 10, 10, 23, 30, 15),
                '2020-10-10T23:30:15',
                local(2020, 10, 11),
                '2020-10-11T00:00:00',
                null,
                '',
            ],
            dateString: ['2020-10-10', '2020-10-10', '2020-10-11', '2020-10-11', '2020-10-12', '2020-10-12'],
            dateTimeString: [
                '2020-10-10T23:30:00',
                '2020-10-10T23:30:00',
                '2020-10-10T23:30:00+05:00',
                '2020-10-10T23:30:00+05:00',
                '2020-10-10T23:30:00Z',
                '2020-10-10T23:30:00Z',
            ],
        });
        const first = local(2020, 10, 10, 23, 30, 15).getTime();
        const second = local(2020, 10, 11).getTime();
        expect(out).toBe(
            csv(
                [`ms:${first}`, `ms:${first}`, '2020-10-10', '2020-10-10T23:30:00'],
                [`ms:${second}`, `ms:${second}`, '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['null', 'null', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });
});
