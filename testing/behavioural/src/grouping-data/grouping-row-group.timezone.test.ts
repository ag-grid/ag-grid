import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, DataTypeDefinition, GridApi, GridOptions, RowNode } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, LOCAL_TIME_INSTANTS, SAME_INSTANT_STRINGS, local, localIso } from '../date-lock-in-utils';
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

/** Local midnight of a `yyyy-MM-dd` group key. */
function localDay(key: string): Date {
    const [year, month, day] = key.split('-').map(Number);
    return local(year, month, day);
}

const AUTO_COL = 'ag-Grid-AutoColumn';

describeInTimezones('date lock-in: row grouping', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });

    afterEach(() => gridsManager.reset());

    function createGroupedGrid(
        type: DateType | string,
        values: unknown[],
        colDef: ColDef = {},
        gridOptions: GridOptions = {}
    ): Promise<GridApi> {
        return gridsManager.createGridAndWait('grouped', {
            columnDefs: [{ field: 'v', cellDataType: type, rowGroup: true, ...colDef }],
            rowData: values.map((v) => ({ v })),
            groupDefaultExpanded: -1,
            ...gridOptions,
        });
    }

    function groupNodes(api: GridApi): RowNode[] {
        const groups: RowNode[] = [];
        api.forEachNode((node) => node.group && groups.push(node as RowNode));
        return groups;
    }

    function sortedGroupKeys(api: GridApi, sort: 'asc' | 'desc'): (string | null)[] {
        api.applyColumnState({ state: [{ colId: AUTO_COL, sort }] });
        const keys: (string | null)[] = [];
        api.forEachNodeAfterFilterAndSort((node) => node.group && keys.push(node.key));
        return keys;
    }

    function groupSummaries(api: GridApi): GroupSummary[] {
        return groupNodes(api).map((node) => ({
            key: node.key ?? null,
            display: api.getCellValue({ rowNode: node, colKey: AUTO_COL, useFormatter: true }),
            leaves: node.allLeafChildren!.map((leaf) => leaf.id!),
        }));
    }

    test('date groups by the local date', async () => {
        const values = dateValues();
        const api = await createGroupedGrid('date', values);

        expect(groupSummaries(api)).toEqual(DATE_GROUPS[timezone]);
        expect(api.getRowNode('row-group-v-2020-10-10')).toBe(api.getDisplayedRowAtIndex(0));
    });

    test('date group value is the day at local midnight', async () => {
        // 6 September 2020 has no local midnight in Santiago.
        const values = [...dateValues(), local(2020, 9, 6, 12)];
        const api = await createGroupedGrid('date', values);

        for (const group of groupNodes(api)) {
            const day = localDay(group.key!);
            expect(group.groupValue).toEqual(day);
            expect(group.groupData![AUTO_COL]).toEqual(day);
            expect(api.getCellValue({ rowNode: group, colKey: AUTO_COL, useFormatter: true })).toBe(group.key);
        }
        expect(api.getRowNode('0')!.data.v).toBe(values[0]);
        expect(values[0]).toEqual(local(2020, 10, 10, 23, 30));
    });

    test('date group keeps its first leaf at local midnight', async () => {
        const values = [local(2020, 10, 10), local(2020, 10, 10, 12)];
        const api = await createGroupedGrid('date', values);

        expect(groupNodes(api)[0].groupValue).toBe(values[0]);
    });

    test('date groups sort by day', async () => {
        const api = await createGroupedGrid('date', [
            local(2020, 10, 11, 5),
            local(2020, 10, 9, 23),
            local(2020, 10, 10, 12),
        ]);

        expect(sortedGroupKeys(api, 'asc')).toEqual(['2020-10-09', '2020-10-10', '2020-10-11']);
        expect(sortedGroupKeys(api, 'desc')).toEqual(['2020-10-11', '2020-10-10', '2020-10-09']);
    });

    test.each<[string, ColDef, GridOptions?, string?]>([
        ['a day-level valueFormatter', { valueFormatter: ({ value }) => value && localIso(value).slice(5) }],
        ['a day-level keyCreator', { keyCreator: ({ value }) => localIso(value) }],
        ['a month-level valueFormatter', { valueFormatter: ({ value }) => value && localIso(value).slice(0, 7) }],
        [
            'a custom type extending date',
            {},
            { dataTypeDefinitions: { myDate: { extendsDataType: 'date', baseDataType: 'date' } } },
            'myDate',
        ],
    ])('date group value is the day with %s', async (_, colDef, gridOptions, type = 'date') => {
        const api = await createGroupedGrid(type, [local(2020, 10, 10, 23, 30)], colDef, gridOptions);

        expect(groupNodes(api)[0].groupValue).toEqual(local(2020, 10, 10));
    });

    test.each<[string, ColDef]>([
        ['valueFormatter', { valueFormatter: ({ value }) => value && localIso(value, true) }],
        ['keyCreator', { keyCreator: ({ value }) => localIso(value, true).slice(0, 13) }],
        ['keyCreator reading the row data', { keyCreator: ({ data }) => localIso(data.v, true).slice(0, 13) }],
    ])('date group keyed finer than a day by its %s keeps the leaf value', async (_, colDef) => {
        const values = [local(2020, 10, 10, 0, 30), local(2020, 10, 10, 8), local(2020, 10, 10, 23, 30)];
        const api = await createGroupedGrid('date', values, colDef);

        expect(groupNodes(api).map((group) => group.groupValue)).toEqual(values);
        const keys = groupNodes(api).map((group) => group.key);
        expect(sortedGroupKeys(api, 'desc')).toEqual(keys.reverse());
    });

    test('dateTime groups by the local date and time', async () => {
        const values = dateValues();
        const api = await createGroupedGrid('dateTime', values);

        expect(groupSummaries(api)).toEqual(DATE_TIME_GROUPS[timezone]);
        expect((api.getDisplayedRowAtIndex(0) as RowNode).groupValue).toBe(values[0]);
    });

    test('dateString groups by the day as written', async () => {
        const api = await createGroupedGrid('dateString', [
            '2020-10-10T00:00:00Z',
            '2020-10-11',
            '2020-10-10',
            '2020-10-10T23:30:00-07:00',
        ]);

        expect(groupSummaries(api)).toEqual([
            { key: '2020-10-10', display: '2020-10-10', leaves: ['0', '2', '3'] },
            { key: '2020-10-11', display: '2020-10-11', leaves: ['1'] },
        ]);
    });

    test('dateString groups sort by day, whatever the offset of their first leaf', async () => {
        const api = await createGroupedGrid('dateString', ['2020-10-10T23:30:00-07:00', '2020-10-11', '2020-10-09']);

        expect(sortedGroupKeys(api, 'asc')).toEqual(['2020-10-09', '2020-10-10', '2020-10-11']);
        expect(sortedGroupKeys(api, 'desc')).toEqual(['2020-10-11', '2020-10-10', '2020-10-09']);
    });

    test('dateString group keyed finer than a day by its valueFormatter keeps the leaf value', async () => {
        const values = [DATE_STRINGS.utc, DATE_STRINGS.negativeOffset];
        const api = await createGroupedGrid('dateString', values, { valueFormatter: ({ value }) => value ?? '' });

        expect(groupNodes(api).map((group) => group.groupValue)).toEqual(values);
    });

    test('dateTimeString groups by the instant, reading a string without an offset as local time', async () => {
        const strings = [
            DATE_STRINGS.noOffset,
            DATE_STRINGS.spaceSeparator,
            DATE_STRINGS.utc,
            DATE_STRINGS.milliseconds,
            DATE_STRINGS.positiveOffset,
            DATE_STRINGS.shortOffset,
            DATE_STRINGS.negativeOffset,
        ];
        // current behaviour: a group shows its first leaf's string
        const api = await createGroupedGrid('dateTimeString', strings);

        const localKey = LOCAL_TIME_INSTANTS[timezone][DATE_STRINGS.noOffset];
        const isUtc = timezone === 'UTC';
        expect(groupSummaries(api)).toEqual([
            { key: localKey, display: DATE_STRINGS.noOffset, leaves: isUtc ? ['0', '1', '2'] : ['0', '1'] },
            ...(isUtc ? [] : [{ key: '2020-10-10T23:30:00.000Z', display: DATE_STRINGS.utc, leaves: ['2'] }]),
            { key: '2020-10-10T23:30:00.123Z', display: DATE_STRINGS.milliseconds, leaves: ['3'] },
            { key: '2020-10-10T18:30:00.000Z', display: DATE_STRINGS.positiveOffset, leaves: ['4', '5'] },
            { key: '2020-10-11T06:30:00.000Z', display: DATE_STRINGS.negativeOffset, leaves: ['6'] },
        ]);
    });

    test('dateTimeString combines equivalent instants', async () => {
        const api = await createGroupedGrid('dateTimeString', SAME_INSTANT_STRINGS);

        expect(groupSummaries(api)).toEqual([
            { key: '2020-10-10T23:30:00.000Z', display: DATE_STRINGS.utc, leaves: ['0', '1', '2', '3', '4', '5'] },
        ]);
        expect(api.getRowNode('row-group-v-2020-10-10T23:30:00.000Z')).toBe(api.getDisplayedRowAtIndex(0));
    });

    const written = [DATE_STRINGS.utc, SAME_INSTANT_STRINGS[2]];
    test.each<[string, string[], ColDef, DataTypeDefinition | undefined]>([
        ["the column's valueFormatter", written, { valueFormatter: ({ value }) => value ?? '' }, undefined],
        [
            "a custom type's valueFormatter",
            written,
            {},
            {
                extendsDataType: 'dateTimeString',
                baseDataType: 'dateTimeString',
                valueFormatter: ({ value }) => value ?? '',
            },
        ],
        [
            "the text a custom type's dateParser reads",
            written,
            {},
            {
                extendsDataType: 'dateTimeString',
                baseDataType: 'dateTimeString',
                dateParser: (value) => (value ? new Date(value) : undefined),
            },
        ],
        [
            'the instant with a custom type that keeps the built-in formatter and parser',
            ['2020-10-10T23:30:00.000Z'],
            {},
            { extendsDataType: 'dateTimeString', baseDataType: 'dateTimeString' },
        ],
    ])('dateTimeString groups by %s', async (_, keys, colDef, definition) => {
        const api = await createGroupedGrid(
            definition ? 'custom' : 'dateTimeString',
            written,
            colDef,
            definition && { dataTypeDefinitions: { custom: definition } }
        );

        expect(groupNodes(api).map((group) => group.key)).toEqual(keys);
    });

    test.each(['dateString', 'dateTimeString'])('%s missing and invalid values share the blank group', async (type) => {
        const api = await createGroupedGrid(type, ['2020-10-10', null, '', 'abc', '2020-13-40']);

        expect(groupSummaries(api).map(({ leaves }) => leaves)).toEqual([['0'], ['1', '2', '3', '4']]);
        expect(groupNodes(api)[1].key).toBe('');
    });
});
