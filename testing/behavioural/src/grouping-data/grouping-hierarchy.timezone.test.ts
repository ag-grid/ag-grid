import { TestGridsManager } from 'ag-test-utils';

import type { GridApi, IRowNode } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DST_INSTANTS, DST_TIMES, LOCAL_TIME_INSTANTS, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

const HIERARCHY = ['year', 'month', 'day', 'hour', 'minute'] as const;

/** The group keys from the top level down to the leaf's own group, joined with ` / `. */
type GroupPath = string;

/**
 * Where the instant `2020-10-10T23:30:00Z` lands, as the `date` and `dateTime` hierarchies key it (the last key is the
 * source column's own: the local date for `date`, the local date-time for `dateTime`).
 */
const UTC_INSTANT_PATH: Record<TestTimezone, { date: GroupPath; dateTime: GroupPath }> = {
    UTC: {
        date: '2020 / 10 / 10 / 23 / :30 / 2020-10-10',
        dateTime: '2020 / 10 / 10 / 23 / :30 / 2020-10-10T23:30:00',
    },
    'America/New_York': {
        date: '2020 / 10 / 10 / 19 / :30 / 2020-10-10',
        dateTime: '2020 / 10 / 10 / 19 / :30 / 2020-10-10T19:30:00',
    },
    'Europe/London': {
        date: '2020 / 10 / 11 / 00 / :30 / 2020-10-11',
        dateTime: '2020 / 10 / 11 / 00 / :30 / 2020-10-11T00:30:00',
    },
    'Asia/Kolkata': {
        date: '2020 / 10 / 11 / 05 / :00 / 2020-10-11',
        dateTime: '2020 / 10 / 11 / 05 / :00 / 2020-10-11T05:00:00',
    },
    'Pacific/Auckland': {
        date: '2020 / 10 / 11 / 12 / :30 / 2020-10-11',
        dateTime: '2020 / 10 / 11 / 12 / :30 / 2020-10-11T12:30:00',
    },
    'America/Santiago': {
        date: '2020 / 10 / 10 / 20 / :30 / 2020-10-10',
        dateTime: '2020 / 10 / 10 / 20 / :30 / 2020-10-10T20:30:00',
    },
};

/**
 * Where each zone's DST strings land in a `dateTimeString` hierarchy: the gap time's hour moves forward past the gap,
 * the overlap time keeps its wall-clock hour. The innermost key, the instant, is left out.
 */
const DST_PATHS: Record<TestTimezone, { gap: GroupPath; overlap: GroupPath } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': {
        gap: '2020 / 03 / 08 / 03 / :30',
        overlap: '2020 / 11 / 01 / 01 / :30',
    },
    'Europe/London': {
        gap: '2020 / 03 / 29 / 02 / :30',
        overlap: '2020 / 10 / 25 / 01 / :30',
    },
    'Pacific/Auckland': {
        gap: '2020 / 09 / 27 / 03 / :30',
        overlap: '2020 / 04 / 05 / 02 / :30',
    },
    'America/Santiago': {
        gap: '2020 / 09 / 06 / 01 / :30',
        overlap: '2020 / 04 / 04 / 23 / :30',
    },
};

describeInTimezones('date lock-in: group hierarchy', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });

    afterEach(() => gridsManager.reset());

    function createHierarchyGrid(type: DateType, values: unknown[]): Promise<GridApi> {
        return gridsManager.createGridAndWait('hierarchy', {
            columnDefs: [{ field: 'v', cellDataType: type, rowGroup: true, groupHierarchy: [...HIERARCHY] }],
            rowData: values.map((v) => ({ v })),
            groupDefaultExpanded: -1,
        });
    }

    /** Each leaf's group path, by leaf id. */
    function leafPaths(api: GridApi): Record<string, GroupPath> {
        const paths: Record<string, GroupPath> = {};
        api.forEachLeafNode((leaf) => {
            const keys: string[] = [];
            for (let node: IRowNode | null = leaf.parent; node && node.level >= 0; node = node.parent) {
                keys.unshift(node.key!);
            }
            paths[leaf.id!] = keys.join(' / ');
        });
        return paths;
    }

    test('date reads the local year, month, day, hour and minute', async () => {
        const api = await createHierarchyGrid('date', [
            local(2020, 10, 10, 23, 30),
            local(2020, 10, 10),
            new Date(DATE_STRINGS.utc),
            local(2020, 10, 11),
        ]);

        expect(leafPaths(api)).toEqual({
            0: '2020 / 10 / 10 / 23 / :30 / 2020-10-10',
            1: '2020 / 10 / 10 / 00 / :00 / 2020-10-10',
            2: UTC_INSTANT_PATH[timezone].date,
            3: '2020 / 10 / 11 / 00 / :00 / 2020-10-11',
        });
    });

    test('dateTime reads the local year, month, day, hour and minute', async () => {
        const api = await createHierarchyGrid('dateTime', [
            local(2020, 10, 10, 23, 30),
            local(2020, 10, 10),
            new Date(DATE_STRINGS.utc),
            local(2020, 10, 11),
        ]);

        expect(leafPaths(api)).toEqual({
            0: '2020 / 10 / 10 / 23 / :30 / 2020-10-10T23:30:00',
            1: '2020 / 10 / 10 / 00 / :00 / 2020-10-10T00:00:00',
            2: UTC_INSTANT_PATH[timezone].dateTime,
            3: '2020 / 10 / 11 / 00 / :00 / 2020-10-11T00:00:00',
        });
    });

    test('dateString parses each string, drops its Z and keys it by day', async () => {
        const api = await createHierarchyGrid('dateString', ['2020-10-10', '2020-10-11', DATE_STRINGS.utc]);

        expect(leafPaths(api)).toEqual({
            0: '2020 / 10 / 10 / 00 / :00 / 2020-10-10',
            1: '2020 / 10 / 11 / 00 / :00 / 2020-10-11',
            2: '2020 / 10 / 10 / 23 / :30 / 2020-10-10',
        });
    });

    test('dateTimeString reads every offset as local wall-clock time, above a group of the instant', async () => {
        const strings = [
            DATE_STRINGS.noOffset,
            DATE_STRINGS.spaceSeparator,
            DATE_STRINGS.utc,
            DATE_STRINGS.milliseconds,
            DATE_STRINGS.positiveOffset,
            DATE_STRINGS.negativeOffset,
            '2020-10-11T00:00:00',
        ];
        const api = await createHierarchyGrid('dateTimeString', strings);
        const localInstants = LOCAL_TIME_INSTANTS[timezone];

        expect(leafPaths(api)).toEqual({
            0: `2020 / 10 / 10 / 23 / :30 / ${localInstants[DATE_STRINGS.noOffset]}`,
            1: `2020 / 10 / 10 / 23 / :30 / ${localInstants[DATE_STRINGS.noOffset]}`,
            // current behaviour: the hierarchy ignores the Z and offsets that the innermost key honours
            2: '2020 / 10 / 10 / 23 / :30 / 2020-10-10T23:30:00.000Z',
            3: '2020 / 10 / 10 / 23 / :30 / 2020-10-10T23:30:00.123Z',
            4: '2020 / 10 / 10 / 23 / :30 / 2020-10-10T18:30:00.000Z',
            5: '2020 / 10 / 10 / 23 / :30 / 2020-10-11T06:30:00.000Z',
            6: `2020 / 10 / 11 / 00 / :00 / ${localInstants['2020-10-11T00:00:00']}`,
        });
    });

    test.each([
        { type: 'date', value: () => local(2020, 3, 8, 3, 5), path: '2020 / 03 / 08 / 03 / :05 / 2020-03-08' },
        {
            type: 'dateTime',
            value: () => local(2020, 3, 8, 3, 5),
            path: '2020 / 03 / 08 / 03 / :05 / 2020-03-08T03:05:00',
        },
        { type: 'dateString', value: () => '2020-03-08', path: '2020 / 03 / 08 / 00 / :00 / 2020-03-08' },
    ] as const)('$type pads a single-digit month', async ({ type, value, path }) => {
        const api = await createHierarchyGrid(type, [value()]);

        expect(leafPaths(api)).toEqual({ 0: path });
    });

    const dstTimes = DST_TIMES[timezone];
    if (dstTimes) {
        test('dateTimeString pads the month, moves a DST gap time forward and keeps an overlap time', async () => {
            const api = await createHierarchyGrid('dateTimeString', [dstTimes.gap, dstTimes.overlap]);

            const paths = DST_PATHS[timezone]!;
            const instants = DST_INSTANTS[timezone]!;
            expect(leafPaths(api)).toEqual({
                0: `${paths.gap} / ${instants.gap}`,
                1: `${paths.overlap} / ${instants.overlap}`,
            });
        });
    }
});
