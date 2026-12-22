import { TestGridsManager } from 'ag-test-utils';

import type { GridApi, RowNode } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how row grouping keys date values today, in every test zone. `date` and `dateTime` group by the keyCreator's
 * local date (and time), so a `Date` built from a UTC instant lands in a different group per zone. The string types
 * group by the raw string: an offset or `Z` makes its own group.
 */

interface GroupSummary {
    key: string | null;
    display: string | null | undefined;
    leaves: string[];
}

/**
 * Rows of `date` and `dateTime` values: local 23:30, local midnight, the instant `2020-10-10T23:30:00Z`, and local
 * midnight the next day.
 */
const dateValues = () => [
    local(2020, 10, 10, 23, 30),
    local(2020, 10, 10),
    new Date(DATE_STRINGS.utc),
    local(2020, 10, 11),
];

/** Local date groups: the UTC instant falls on 10 October west of UTC, and on 11 October from London east. */
const DATE_GROUPS_WEST: GroupSummary[] = [
    { key: '2020-10-10', display: '2020-10-10', leaves: ['0', '1', '2'] },
    { key: '2020-10-11', display: '2020-10-11', leaves: ['3'] },
];
const DATE_GROUPS_EAST: GroupSummary[] = [
    { key: '2020-10-10', display: '2020-10-10', leaves: ['0', '1'] },
    { key: '2020-10-11', display: '2020-10-11', leaves: ['2', '3'] },
];
const DATE_GROUPS: Record<TestTimezone, GroupSummary[]> = {
    UTC: DATE_GROUPS_WEST,
    'America/New_York': DATE_GROUPS_WEST,
    'Europe/London': DATE_GROUPS_EAST,
    'Asia/Kolkata': DATE_GROUPS_EAST,
    'Pacific/Auckland': DATE_GROUPS_EAST,
    'America/Santiago': DATE_GROUPS_WEST,
};

const dateTimeGroup = (key: string, leaves: string[]): GroupSummary => ({ key, display: key, leaves });

/** `dateTime` groups: the UTC instant's group is its local wall-clock time; in UTC it shares local 23:30's group. */
const DATE_TIME_GROUPS: Record<TestTimezone, GroupSummary[]> = {
    UTC: [
        dateTimeGroup('2020-10-10T23:30:00', ['0', '2']),
        dateTimeGroup('2020-10-10T00:00:00', ['1']),
        dateTimeGroup('2020-10-11T00:00:00', ['3']),
    ],
    'America/New_York': [
        dateTimeGroup('2020-10-10T23:30:00', ['0']),
        dateTimeGroup('2020-10-10T00:00:00', ['1']),
        dateTimeGroup('2020-10-10T19:30:00', ['2']),
        dateTimeGroup('2020-10-11T00:00:00', ['3']),
    ],
    'Europe/London': [
        dateTimeGroup('2020-10-10T23:30:00', ['0']),
        dateTimeGroup('2020-10-10T00:00:00', ['1']),
        dateTimeGroup('2020-10-11T00:30:00', ['2']),
        dateTimeGroup('2020-10-11T00:00:00', ['3']),
    ],
    'Asia/Kolkata': [
        dateTimeGroup('2020-10-10T23:30:00', ['0']),
        dateTimeGroup('2020-10-10T00:00:00', ['1']),
        dateTimeGroup('2020-10-11T05:00:00', ['2']),
        dateTimeGroup('2020-10-11T00:00:00', ['3']),
    ],
    'Pacific/Auckland': [
        dateTimeGroup('2020-10-10T23:30:00', ['0']),
        dateTimeGroup('2020-10-10T00:00:00', ['1']),
        dateTimeGroup('2020-10-11T12:30:00', ['2']),
        dateTimeGroup('2020-10-11T00:00:00', ['3']),
    ],
    'America/Santiago': [
        dateTimeGroup('2020-10-10T23:30:00', ['0']),
        dateTimeGroup('2020-10-10T00:00:00', ['1']),
        dateTimeGroup('2020-10-10T20:30:00', ['2']),
        dateTimeGroup('2020-10-11T00:00:00', ['3']),
    ],
};

describeInTimezones('date lock-in: row grouping', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });

    afterEach(() => gridsManager.reset());

    function createGroupedGrid(type: DateType, values: unknown[]): Promise<GridApi> {
        return gridsManager.createGridAndWait('grouped', {
            columnDefs: [{ field: 'v', cellDataType: type, rowGroup: true }],
            rowData: values.map((v) => ({ v })),
            groupDefaultExpanded: -1,
        });
    }

    function groupSummaries(api: GridApi): GroupSummary[] {
        const groups: GroupSummary[] = [];
        api.forEachNode((node) => {
            if (node.group) {
                groups.push({
                    key: node.key ?? null,
                    display: api.getCellValue({ rowNode: node, colKey: 'ag-Grid-AutoColumn', useFormatter: true }),
                    leaves: node.allLeafChildren!.map((leaf) => leaf.id!),
                });
            }
        });
        return groups;
    }

    test('date groups by the local date', async () => {
        const values = dateValues();
        const api = await createGroupedGrid('date', values);

        expect(groupSummaries(api)).toEqual(DATE_GROUPS[timezone]);
        // current behaviour: a group's value is its first leaf's Date, time and all.
        const firstGroup = api.getDisplayedRowAtIndex(0)!;
        expect((firstGroup as RowNode).groupValue).toBe(values[0]);
        expect(api.getRowNode('row-group-v-2020-10-10')).toBe(firstGroup);
    });

    test('dateTime groups by the local date and time', async () => {
        const values = dateValues();
        const api = await createGroupedGrid('dateTime', values);

        expect(groupSummaries(api)).toEqual(DATE_TIME_GROUPS[timezone]);
        expect((api.getDisplayedRowAtIndex(0) as RowNode).groupValue).toBe(values[0]);
    });

    test('dateString groups by the raw string', async () => {
        const api = await createGroupedGrid('dateString', ['2020-10-10', '2020-10-11', DATE_STRINGS.utc]);

        // current behaviour: a date-time string in a dateString column is its own group, not 2020-10-10's.
        expect(groupSummaries(api)).toEqual([
            { key: '2020-10-10', display: '2020-10-10', leaves: ['0'] },
            { key: '2020-10-11', display: '2020-10-11', leaves: ['1'] },
            { key: DATE_STRINGS.utc, display: DATE_STRINGS.utc, leaves: ['2'] },
        ]);
    });

    test('dateTimeString groups by the raw string, so each offset is its own group', async () => {
        const strings = [
            DATE_STRINGS.noOffset,
            DATE_STRINGS.spaceSeparator,
            DATE_STRINGS.utc,
            DATE_STRINGS.milliseconds,
            DATE_STRINGS.positiveOffset,
            DATE_STRINGS.negativeOffset,
            '2020-10-11T00:00:00',
        ];
        const api = await createGroupedGrid('dateTimeString', strings);

        // current behaviour: the same wall-clock time written two ways is two groups, and `Z` and an offset are kept.
        expect(groupSummaries(api)).toEqual(
            strings.map((value, index) => ({ key: value, display: value, leaves: [String(index)] }))
        );
    });
});
