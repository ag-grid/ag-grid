import { TestGridsManager } from 'ag-test-utils';
import { it } from 'vitest';

import type { GridApi, RowNode } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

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
        expect(api.getRowNode('row-group-v-2020-10-10')).toBe(api.getDisplayedRowAtIndex(0));
    });

    // AG-19888
    it.fails('date group value is the day at local midnight', async () => {
        const api = await createGroupedGrid('date', dateValues());
        expect((api.getDisplayedRowAtIndex(0) as RowNode).groupValue).toEqual(local(2020, 10, 10));
    });

    test('dateTime groups by the local date and time', async () => {
        const values = dateValues();
        const api = await createGroupedGrid('dateTime', values);

        expect(groupSummaries(api)).toEqual(DATE_TIME_GROUPS[timezone]);
        expect((api.getDisplayedRowAtIndex(0) as RowNode).groupValue).toBe(values[0]);
    });

    // AG-19892
    it.fails('dateString groups by day', async () => {
        const api = await createGroupedGrid('dateString', ['2020-10-10', '2020-10-11', '2020-10-10T00:00:00Z']);
        expect(groupSummaries(api)).toEqual([
            { key: '2020-10-10', display: '2020-10-10', leaves: ['0', '2'] },
            { key: '2020-10-11', display: '2020-10-11', leaves: ['1'] },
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

        expect(groupSummaries(api)).toEqual(
            strings.map((value, index) => ({ key: value, display: value, leaves: [String(index)] }))
        );
    });
    // AG-19892
    it.fails('dateTimeString combines equivalent instants', async () => {
        const values = [
            DATE_STRINGS.utc,
            '2020-10-10T23:30:00.000Z',
            '2020-10-11T04:30:00+05:00',
            '2020-10-11T00:30:00+01:00',
            '2020-10-10T16:30:00-07:00',
            '2020-10-11T08:30:00+09:00',
        ];
        const api = await createGroupedGrid('dateTimeString', values);
        expect(groupSummaries(api).map((group) => group.leaves)).toEqual([['0', '1', '2', '3', '4', '5']]);
    });
});
