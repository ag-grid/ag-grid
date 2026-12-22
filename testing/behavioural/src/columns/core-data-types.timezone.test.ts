import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DATE_TYPES, DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how the built-in date cell data types infer, parse, format and key date values today, in every test zone.
 * `date` and `dateTime` read every string as local wall-clock time: a `Z`, an offset and milliseconds are all dropped.
 * The string types hand the value back as it is.
 */

/** The instant `2020-10-10T23:30:00` (local) is in each zone, as `date` and `dateTime` parse it. */
const LOCAL_2330_AS_UTC: Record<TestTimezone, string> = {
    UTC: '2020-10-10T23:30:00.000Z',
    'America/New_York': '2020-10-11T03:30:00.000Z',
    'Europe/London': '2020-10-10T22:30:00.000Z',
    'Asia/Kolkata': '2020-10-10T18:00:00.000Z',
    'Pacific/Auckland': '2020-10-10T10:30:00.000Z',
    'America/Santiago': '2020-10-11T02:30:00.000Z',
};

/** The instant local midnight of `2020-10-10` is in each zone. */
const LOCAL_MIDNIGHT_AS_UTC: Record<TestTimezone, string> = {
    UTC: '2020-10-10T00:00:00.000Z',
    'America/New_York': '2020-10-10T04:00:00.000Z',
    'Europe/London': '2020-10-09T23:00:00.000Z',
    'Asia/Kolkata': '2020-10-09T18:30:00.000Z',
    'Pacific/Auckland': '2020-10-09T11:00:00.000Z',
    'America/Santiago': '2020-10-10T03:00:00.000Z',
};

/**
 * What `date` and `dateTime` parse each zone's DST strings to. A time in the gap moves forward by the hour skipped; a
 * time in the overlap resolves to its first occurrence, still on the offset before the change.
 */
const DST_PARSED: Record<TestTimezone, { gap: string; overlap: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T07:30:00.000Z', overlap: '2020-11-01T05:30:00.000Z' },
    'Europe/London': { gap: '2020-03-29T01:30:00.000Z', overlap: '2020-10-25T00:30:00.000Z' },
    'Pacific/Auckland': { gap: '2020-09-26T14:30:00.000Z', overlap: '2020-04-04T13:30:00.000Z' },
    'America/Santiago': { gap: '2020-09-06T04:30:00.000Z', overlap: '2020-04-05T02:30:00.000Z' },
};

/** The local wall-clock time each zone's DST gap string lands on once parsed. */
const DST_GAP_LOCAL_HOURS: Record<TestTimezone, number | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': 3,
    'Europe/London': 2,
    'Pacific/Auckland': 3,
    'America/Santiago': 1,
};

const TIME_STRING_KEYS = [
    'noOffset',
    'spaceSeparator',
    'utc',
    'milliseconds',
    'positiveOffset',
    'negativeOffset',
    'shortOffset',
] as const;

describeInTimezones('date lock-in: core data types', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    async function createTypedGrid(): Promise<GridApi> {
        return gridsManager.createGridAndWait('typed', {
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: [{}],
        });
    }

    function colDefFor(api: GridApi, type: DateType): ColDef {
        return api.getColumn(type)!.getColDef();
    }

    function callbackParams(api: GridApi, type: DateType) {
        const column = api.getColumn(type)!;
        return { data: {}, node: null, colDef: column.getColDef(), column, api, context: undefined } as any;
    }

    function parse(api: GridApi, type: DateType, newValue: string): unknown {
        return (colDefFor(api, type).valueParser as any)({ ...callbackParams(api, type), newValue, oldValue: null });
    }

    function format(api: GridApi, type: DateType, value: unknown): string {
        return (colDefFor(api, type).valueFormatter as any)({ ...callbackParams(api, type), value });
    }

    function key(api: GridApi, type: DateType, value: unknown): string {
        return (colDefFor(api, type).keyCreator as any)({ ...callbackParams(api, type), value });
    }

    test('infers date for every Date and a string type for every ISO string', async () => {
        const row: Record<string, unknown> = {
            dateMidnight: local(2020, 10, 10),
            dateWithTime: local(2020, 10, 10, 23, 30),
            ...DATE_STRINGS,
            ...DST_TIMES[timezone],
        };
        const api = await gridsManager.createGridAndWait('inferred', {
            columnDefs: Object.keys(row).map((field) => ({ field })),
            rowData: [row],
        });

        const inferred = Object.fromEntries(
            Object.keys(row).map((field) => [field, api.getColumn(field)!.getColDef().cellDataType])
        );

        // current behaviour: a Date with a time is inferred as `date`, never `dateTime`.
        expect(inferred).toEqual({
            dateMidnight: 'date',
            dateWithTime: 'date',
            dateOnly: 'dateString',
            noOffset: 'dateTimeString',
            spaceSeparator: 'dateTimeString',
            utc: 'dateTimeString',
            milliseconds: 'dateTimeString',
            positiveOffset: 'dateTimeString',
            negativeOffset: 'dateTimeString',
            shortOffset: 'dateTimeString',
            ...(DST_TIMES[timezone] ? { gap: 'dateTimeString', overlap: 'dateTimeString' } : {}),
        });
    });

    test.each(['date', 'dateTime'] as const)(
        '%s valueParser reads a date-only string as local midnight',
        async (type) => {
            const api = await createTypedGrid();

            const parsed = parse(api, type, DATE_STRINGS.dateOnly) as Date;

            expect(parsed).toBeInstanceOf(Date);
            expect(parsed.toISOString()).toBe(LOCAL_MIDNIGHT_AS_UTC[timezone]);
            expect(parsed.getTime()).toBe(local(2020, 10, 10).getTime());
        }
    );

    test.each(['date', 'dateTime'] as const)(
        '%s valueParser drops the offset, Z and milliseconds and reads the wall-clock time as local',
        async (type) => {
            const api = await createTypedGrid();

            const parsed = Object.fromEntries(
                TIME_STRING_KEYS.map((stringKey) => [
                    stringKey,
                    (parse(api, type, DATE_STRINGS[stringKey]) as Date).toISOString(),
                ])
            );

            // current behaviour: `Z`, `+05:00`, `-07:00` and `.123` make no difference.
            expect(parsed).toEqual(
                Object.fromEntries(TIME_STRING_KEYS.map((stringKey) => [stringKey, LOCAL_2330_AS_UTC[timezone]]))
            );
        }
    );

    test.each(['date', 'dateTime'] as const)('%s valueParser resolves DST gap and overlap times', async (type) => {
        const dstTimes = DST_TIMES[timezone];
        if (!dstTimes) {
            return;
        }
        const api = await createTypedGrid();

        const gap = parse(api, type, dstTimes.gap) as Date;
        const overlap = parse(api, type, dstTimes.overlap) as Date;

        expect({ gap: gap.toISOString(), overlap: overlap.toISOString() }).toEqual(DST_PARSED[timezone]);
        expect(gap.getHours()).toBe(DST_GAP_LOCAL_HOURS[timezone]);
        expect(gap.getMinutes()).toBe(30);
    });

    test.each(['dateString', 'dateTimeString'] as const)(
        '%s valueParser, valueFormatter and keyCreator return the string unchanged',
        async (type) => {
            const api = await createTypedGrid();
            const strings: Record<string, string> = { ...DATE_STRINGS, ...DST_TIMES[timezone] };

            for (const value of Object.values(strings)) {
                expect(parse(api, type, value)).toBe(value);
                expect(format(api, type, value)).toBe(value);
                expect(key(api, type, value)).toBe(value);
            }
        }
    );

    test('date valueFormatter and keyCreator write the local date', async () => {
        const api = await createTypedGrid();
        const value = local(2020, 10, 10, 23, 30, 15);
        value.setMilliseconds(500);

        expect(format(api, 'date', value)).toBe('2020-10-10');
        expect(key(api, 'date', value)).toBe('2020-10-10');
    });

    test('dateTime valueFormatter and keyCreator write the local date and time to the second', async () => {
        const api = await createTypedGrid();
        const value = local(2020, 10, 10, 23, 30, 15);
        value.setMilliseconds(500);

        expect(format(api, 'dateTime', value)).toBe('2020-10-10T23:30:15');
        expect(key(api, 'dateTime', value)).toBe('2020-10-10T23:30:15');
    });

    test.each(['date', 'dateTime'] as const)('%s valueFormatter writes Invalid Date for a non-Date', async (type) => {
        const api = await createTypedGrid();

        expect(format(api, type, new Date(NaN))).toBe('Invalid Date');
        // current behaviour: a string in a Date column is not parsed for display.
        expect(format(api, type, '2020-10-10')).toBe('Invalid Date');
    });
});
