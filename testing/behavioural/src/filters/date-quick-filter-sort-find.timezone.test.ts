import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { FindModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how the quick filter, sorting and Find treat the four date cell data types. The quick filter searches a
 * Date as `Date.toString()`, Find searches the local formatted value, and date-time strings sort as plain text.
 */

type Rows = Record<string, string[]>;

const QUICK_FILTER_TEXTS = ['2020-10-10', 'Oct 10 2020', 'Oct 11 2020', '23:30', 'T23:30', 'GMT', 'GMT+1300', 'Z'];

/** Rows `local` (local 2020-10-10 23:30) and `utc` (2020-10-10T23:30Z) that each quick filter text keeps. */
const QUICK_FILTER_DATE: Record<TestTimezone, Rows> = {
    UTC: {
        '2020-10-10': [],
        'Oct 10 2020': ['local', 'utc'],
        'Oct 11 2020': [],
        '23:30': ['local', 'utc'],
        'T23:30': [],
        GMT: ['local', 'utc'],
        'GMT+1300': [],
        Z: [],
    },
    'America/New_York': {
        '2020-10-10': [],
        'Oct 10 2020': ['local', 'utc'],
        'Oct 11 2020': [],
        '23:30': ['local'],
        'T23:30': [],
        GMT: ['local', 'utc'],
        'GMT+1300': [],
        Z: [],
    },
    'Europe/London': {
        '2020-10-10': [],
        'Oct 10 2020': ['local', 'utc'],
        'Oct 11 2020': ['utc'],
        '23:30': ['local'],
        'T23:30': [],
        GMT: ['local', 'utc'],
        'GMT+1300': [],
        Z: [],
    },
    'Asia/Kolkata': {
        '2020-10-10': [],
        'Oct 10 2020': ['local'],
        'Oct 11 2020': ['utc'],
        '23:30': ['local'],
        'T23:30': [],
        GMT: ['local', 'utc'],
        'GMT+1300': [],
        Z: [],
    },
    'Pacific/Auckland': {
        '2020-10-10': [],
        'Oct 10 2020': ['local'],
        'Oct 11 2020': ['utc'],
        '23:30': ['local'],
        'T23:30': [],
        GMT: ['local', 'utc'],
        'GMT+1300': ['local', 'utc'],
        // current behaviour: `Z` matches the zone name in "New Zealand Daylight Time".
        Z: ['local', 'utc'],
    },
    'America/Santiago': {
        '2020-10-10': [],
        'Oct 10 2020': ['local', 'utc'],
        'Oct 11 2020': [],
        '23:30': ['local'],
        'T23:30': [],
        GMT: ['local', 'utc'],
        'GMT+1300': [],
        Z: [],
    },
};

/** String columns: `local` holds '2020-10-10' or '2020-10-10T23:30:00', `utc` '2020-10-11' or '2020-10-10T23:30:00Z'. */
const QUICK_FILTER_STRING: Record<'dateString' | 'dateTimeString', Rows> = {
    dateString: {
        '2020-10-10': ['local'],
        'Oct 10 2020': [],
        'Oct 11 2020': [],
        '23:30': [],
        'T23:30': [],
        GMT: [],
        'GMT+1300': [],
        Z: [],
    },
    dateTimeString: {
        '2020-10-10': ['local', 'utc'],
        'Oct 10 2020': [],
        'Oct 11 2020': [],
        '23:30': ['local', 'utc'],
        'T23:30': ['local', 'utc'],
        GMT: [],
        'GMT+1300': [],
        Z: ['utc'],
    },
};

const INSTANTS = [
    '2020-10-09T23:30:00Z',
    '2020-10-10T00:30:00Z',
    '2020-10-10T12:00:00Z',
    '2020-10-10T23:30:00Z',
    '2020-10-11T00:30:00Z',
];

const FIND_TEXTS = ['2020-10-10', 'T23:30', '23:30', 'Z'];

/** Rows i0..i4 (the instants above) with a Find match on a `date` or `dateTime` column, by local date. */
const FIND_LOCAL_DAY: Record<TestTimezone, string[]> = {
    UTC: ['i1', 'i2', 'i3'],
    'America/New_York': ['i2', 'i3', 'i4'],
    'Europe/London': ['i0', 'i1', 'i2'],
    'Asia/Kolkata': ['i0', 'i1', 'i2'],
    'Pacific/Auckland': ['i0', 'i1'],
    'America/Santiago': ['i2', 'i3', 'i4'],
};

function expectedFind(type: DateType, timezone: TestTimezone): Rows {
    switch (type) {
        case 'date':
            return { '2020-10-10': FIND_LOCAL_DAY[timezone], 'T23:30': [], '23:30': [], Z: [] };
        case 'dateTime': {
            // Only UTC has a local 23:30 among the instants.
            const at2330 = timezone === 'UTC' ? ['i0', 'i3'] : [];
            return { '2020-10-10': FIND_LOCAL_DAY[timezone], 'T23:30': at2330, '23:30': at2330, Z: [] };
        }
        case 'dateString':
            return { '2020-10-10': ['i1', 'i2', 'i3'], 'T23:30': [], '23:30': [], Z: [] };
        case 'dateTimeString':
            return {
                '2020-10-10': ['i1', 'i2', 'i3'],
                'T23:30': ['i0', 'i3'],
                '23:30': ['i0', 'i3'],
                Z: ['i0', 'i1', 'i2', 'i3', 'i4'],
            };
    }
}

describeInTimezones('date lock-in: quick filter, sort and find on dates', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule, FindModule] });

    afterEach(() => gridsManager.reset());

    function displayedIds(api: GridApi): string[] {
        const ids: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => ids.push(node.data.id));
        return ids;
    }

    function createGrid(type: DateType, values: unknown[], ids: string[]): Promise<GridApi> {
        return gridsManager.createGridAndWait(type, {
            columnDefs: [{ field: 'v', cellDataType: type }],
            rowData: values.map((v, i) => ({ id: ids[i], v })),
            getRowId: (params) => params.data.id,
        });
    }

    async function quickFilterResults(type: DateType, values: unknown[]): Promise<Rows> {
        const api = await createGrid(type, values, ['local', 'utc']);
        const results: Rows = {};
        for (const text of QUICK_FILTER_TEXTS) {
            api.setGridOption('quickFilterText', text);
            results[text] = displayedIds(api);
        }
        return results;
    }

    test.each(['date', 'dateTime'] as const)('quick filter on a %s column searches Date.toString()', async (type) => {
        const results = await quickFilterResults(type, [local(2020, 10, 10, 23, 30), new Date('2020-10-10T23:30:00Z')]);

        // current behaviour: ISO text never matches a Date, and the matches depend on the zone's name and offset.
        expect(results).toEqual(QUICK_FILTER_DATE[timezone]);
    });

    test.each([
        ['dateString', ['2020-10-10', '2020-10-11']],
        ['dateTimeString', ['2020-10-10T23:30:00', '2020-10-10T23:30:00Z']],
    ] as const)('quick filter on a %s column searches the raw string', async (type, values) => {
        expect(await quickFilterResults(type, [...values])).toEqual(QUICK_FILTER_STRING[type]);
    });

    test('sorting compares Date instants, and date strings as plain text', async () => {
        const dateTimeStrings = [
            '2020-10-10T23:30:00+05:00',
            '2020-10-10T20:00:00Z',
            '2020-10-10T22:00:00-07:00',
            '2020-10-10 21:00:00',
            '2020-10-10',
            '2020-10-09T23:59:59',
        ];
        const dateStrings = ['2020-10-10', '2020-09-30', '2020-10-01', '2020-10-10', '2020-10-02', '2020-10-09'];
        const api = await gridsManager.createGridAndWait('sort', {
            columnDefs: [
                { field: 'dateTimeString', cellDataType: 'dateTimeString' },
                { field: 'dateString', cellDataType: 'dateString' },
                { field: 'date', cellDataType: 'date' },
                { field: 'dateTime', cellDataType: 'dateTime' },
            ],
            rowData: dateTimeStrings.map((dateTimeString, i) => ({
                id: `r${i}`,
                dateTimeString,
                dateString: dateStrings[i],
                date: new Date(INSTANTS[i % 5]),
                dateTime: new Date(INSTANTS[i % 5]),
            })),
            getRowId: (params) => params.data.id,
        });

        const sortedBy = (colId: string) => {
            api.applyColumnState({ state: [{ colId, sort: 'asc' }], defaultState: { sort: null } });
            return displayedIds(api);
        };

        // current behaviour: offsets are ignored; '2020-10-10T23:30:00+05:00' (18:30Z) sorts last.
        expect(sortedBy('dateTimeString')).toEqual(['r5', 'r4', 'r3', 'r1', 'r2', 'r0']);
        expect(sortedBy('dateString')).toEqual(['r1', 'r2', 'r4', 'r5', 'r0', 'r3']);
        expect(sortedBy('date')).toEqual(['r0', 'r5', 'r1', 'r2', 'r3', 'r4']);
        expect(sortedBy('dateTime')).toEqual(['r0', 'r5', 'r1', 'r2', 'r3', 'r4']);
    });

    test.each(['date', 'dateString', 'dateTime', 'dateTimeString'] as const)(
        'find on a %s column searches the formatted value',
        async (type) => {
            const isDate = type === 'date' || type === 'dateTime';
            const values = INSTANTS.map((iso) =>
                isDate ? new Date(iso) : type === 'dateString' ? iso.slice(0, 10) : iso
            );
            const api = await createGrid(
                type,
                values,
                INSTANTS.map((_, i) => `i${i}`)
            );
            const column = api.getColumn('v')!;

            const results: Rows = {};
            for (const text of FIND_TEXTS) {
                api.setGridOption('findSearchValue', text);
                await asyncSetTimeout(0);
                const matched: string[] = [];
                api.forEachNode((node) => {
                    if (api.findGetNumMatches({ node, column }) > 0) {
                        matched.push(node.id!);
                    }
                });
                // Each matching cell holds the text once.
                expect(api.findGetTotalMatches()).toBe(matched.length);
                results[text] = matched;
            }

            // current behaviour: Date columns are searched by their local formatted value, so the day matched follows
            // the zone.
            expect(results).toEqual(expectedFind(type, timezone));
        }
    );
});
