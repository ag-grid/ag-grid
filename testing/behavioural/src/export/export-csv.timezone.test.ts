import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import { DATE_STRINGS, TO_STRING_ZONE, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what CSV export writes for each date cell data type today, in every test zone. By default every type is
 * written as its value formatter shows it: `date` and `dateTime` as local wall-clock time, the string types unchanged.
 */

/** Dates first, then strings, so the two Date types sit side by side. */
const COLUMNS = ['date', 'dateTime', 'dateString', 'dateTimeString'] as const;

const HEADER = '"Date","Date Time","Date String","Date Time String"';

const csv = (...rows: string[][]) => [HEADER, ...rows.map((row) => row.map((v) => `"${v}"`).join(','))].join('\r\n');

describeInTimezones('date lock-in: CSV export', (timezone) => {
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

        // current behaviour: the `Z` and the offset are written as they are, not converted.
        expect(api.getDataAsCsv()).toBe(
            csv(
                ['2020-10-10', '2020-10-10T23:30:15', '2020-10-10', '2020-10-10T23:30:00'],
                ['2020-10-11', '2020-10-11T00:00:00', '2020-10-11', '2020-10-10T23:30:00+05:00'],
                ['', '', '2020-10-12', '2020-10-10T23:30:00Z']
            )
        );
    });

    test('with useValueFormatterForExport false, writes Date.toString() for Dates', async () => {
        const api = await createGrid({ useValueFormatterForExport: false });
        const zone = TO_STRING_ZONE[timezone];

        // current behaviour: the zone's name ends up in the file.
        expect(api.getDataAsCsv()).toBe(
            csv(
                [
                    `Sat Oct 10 2020 23:30:15 ${zone}`,
                    `Sat Oct 10 2020 23:30:15 ${zone}`,
                    '2020-10-10',
                    '2020-10-10T23:30:00',
                ],
                [
                    `Sun Oct 11 2020 00:00:00 ${zone}`,
                    `Sun Oct 11 2020 00:00:00 ${zone}`,
                    '2020-10-11',
                    '2020-10-10T23:30:00+05:00',
                ],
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
