import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DATE_TYPES, DST_INSTANTS, DST_TIMES, LOCAL_TIME_INSTANTS, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how the built-in date cell data types infer, parse, format and key date values today, in every test zone.
 * `date` and `dateTime` read every string as local wall-clock time: a `Z`, an offset and milliseconds are all dropped.
 * The string types hand the value back as it is, and key it by its day (`dateString`) or instant (`dateTimeString`).
 */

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
            expect(parsed.toISOString()).toBe(LOCAL_TIME_INSTANTS[timezone]['2020-10-10T00:00:00']);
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
                Object.fromEntries(
                    TIME_STRING_KEYS.map((stringKey) => [
                        stringKey,
                        LOCAL_TIME_INSTANTS[timezone][DATE_STRINGS.noOffset],
                    ])
                )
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

        expect({ gap: gap.toISOString(), overlap: overlap.toISOString() }).toEqual(DST_INSTANTS[timezone]);
        expect(gap.getHours()).toBe(DST_GAP_LOCAL_HOURS[timezone]);
        expect(gap.getMinutes()).toBe(30);
    });

    test.each(['dateString', 'dateTimeString'] as const)(
        '%s valueParser and valueFormatter return the string unchanged',
        async (type) => {
            const api = await createTypedGrid();
            const strings: Record<string, string> = { ...DATE_STRINGS, ...DST_TIMES[timezone] };

            for (const value of Object.values(strings)) {
                expect(parse(api, type, value)).toBe(value);
                expect(format(api, type, value)).toBe(value);
            }
        }
    );

    test('dateString keyCreator writes the day as written', async () => {
        const api = await createTypedGrid();

        for (const value of Object.values<string>({ ...DATE_STRINGS, ...DST_TIMES[timezone] })) {
            expect(key(api, 'dateString', value)).toBe(value.slice(0, 10));
        }
    });

    test('dateTimeString keyCreator writes the UTC instant', async () => {
        const api = await createTypedGrid();
        const keysOf = (strings: Record<string, string>) =>
            Object.fromEntries(
                Object.entries(strings).map(([name, value]) => [name, key(api, 'dateTimeString', value)])
            );

        expect(keysOf(DATE_STRINGS)).toEqual({
            dateOnly: LOCAL_TIME_INSTANTS[timezone]['2020-10-10T00:00:00'],
            noOffset: LOCAL_TIME_INSTANTS[timezone][DATE_STRINGS.noOffset],
            spaceSeparator: LOCAL_TIME_INSTANTS[timezone][DATE_STRINGS.noOffset],
            utc: '2020-10-10T23:30:00.000Z',
            milliseconds: '2020-10-10T23:30:00.123Z',
            positiveOffset: '2020-10-10T18:30:00.000Z',
            negativeOffset: '2020-10-11T06:30:00.000Z',
            shortOffset: '2020-10-10T18:30:00.000Z',
        });
        expect(keysOf(DST_TIMES[timezone] ?? {})).toEqual(DST_INSTANTS[timezone] ?? {});
    });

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
