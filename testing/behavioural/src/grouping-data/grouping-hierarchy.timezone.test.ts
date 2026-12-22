import { TestGridsManager } from 'ag-test-utils';

import type { GridApi, IRowNode } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in the date group hierarchy (`groupHierarchy: ['year', 'month', 'day', 'hour', 'minute']`) today, in every test
 * zone. Every level reads the local date parts; strings go through the column's date parser first, which drops any
 * offset or `Z`. Below the hierarchy levels, the source column still groups by its own key.
 */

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
 * the overlap time keeps its wall-clock hour.
 */
const DST_PATHS: Record<TestTimezone, { gap: GroupPath; overlap: GroupPath } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': {
        gap: '2020 / 3 / 08 / 03 / :30 / 2020-03-08T02:30:00',
        overlap: '2020 / 11 / 01 / 01 / :30 / 2020-11-01T01:30:00',
    },
    'Europe/London': {
        gap: '2020 / 3 / 29 / 02 / :30 / 2020-03-29T01:30:00',
        overlap: '2020 / 10 / 25 / 01 / :30 / 2020-10-25T01:30:00',
    },
    'Pacific/Auckland': {
        gap: '2020 / 9 / 27 / 03 / :30 / 2020-09-27T02:30:00',
        overlap: '2020 / 4 / 05 / 02 / :30 / 2020-04-05T02:30:00',
    },
    'America/Santiago': {
        gap: '2020 / 9 / 06 / 01 / :30 / 2020-09-06T00:30:00',
        overlap: '2020 / 4 / 04 / 23 / :30 / 2020-04-04T23:30:00',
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

    test('dateString parses each string and drops its Z', async () => {
        const api = await createHierarchyGrid('dateString', ['2020-10-10', '2020-10-11', DATE_STRINGS.utc]);

        // current behaviour: a `Z` string is read as local 23:30, the same in every zone.
        expect(leafPaths(api)).toEqual({
            0: '2020 / 10 / 10 / 00 / :00 / 2020-10-10',
            1: '2020 / 10 / 11 / 00 / :00 / 2020-10-11',
            2: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.utc}`,
        });
    });

    test('dateTimeString reads every offset as local wall-clock time', async () => {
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

        // current behaviour: `Z`, `+05:00` and `-07:00` all land in local hour 23 of 10 October, yet the source column
        // still splits them into one group per string below it.
        expect(leafPaths(api)).toEqual({
            0: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.noOffset}`,
            1: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.spaceSeparator}`,
            2: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.utc}`,
            3: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.milliseconds}`,
            4: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.positiveOffset}`,
            5: `2020 / 10 / 10 / 23 / :30 / ${DATE_STRINGS.negativeOffset}`,
            6: '2020 / 10 / 11 / 00 / :00 / 2020-10-11T00:00:00',
        });
    });

    test('dateTimeString moves a DST gap time forward and keeps an overlap time', async () => {
        const dstTimes = DST_TIMES[timezone];
        if (!dstTimes) {
            return;
        }
        const api = await createHierarchyGrid('dateTimeString', [dstTimes.gap, dstTimes.overlap]);

        // current behaviour: the month is not zero-padded, while the day and hour are.
        expect(leafPaths(api)).toEqual({ 0: DST_PATHS[timezone]!.gap, 1: DST_PATHS[timezone]!.overlap });
    });
});
