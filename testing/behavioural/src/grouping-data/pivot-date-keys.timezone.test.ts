import { TestGridsManager } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, isColumnGroup } from 'ag-grid-community';
import { PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, SAME_INSTANT_STRINGS, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/** One pivot result column: its pivot key (also its column group's header) and the summed `n` of its rows. */
type PivotTotal = [pivotKey: string, total: number];

const pivotTotal = (pivotKey: string, total: number): PivotTotal => [pivotKey, total];

/** Rows: local 23:30, local midnight, the instant `2020-10-10T23:30:00Z`, and local midnight the next day. */
const dateValues = () => [
    local(2020, 10, 10, 23, 30),
    local(2020, 10, 10),
    new Date(DATE_STRINGS.utc),
    local(2020, 10, 11),
];

/** The UTC instant (row 2, n = 3) falls on 10 October west of UTC, and on 11 October from London east. */
const DATE_TOTALS_WEST = [pivotTotal('2020-10-10', 6), pivotTotal('2020-10-11', 4)];
const DATE_TOTALS_EAST = [pivotTotal('2020-10-10', 3), pivotTotal('2020-10-11', 7)];
const DATE_TOTALS: Record<TestTimezone, PivotTotal[]> = {
    UTC: DATE_TOTALS_WEST,
    'America/New_York': DATE_TOTALS_WEST,
    'Europe/London': DATE_TOTALS_EAST,
    'Asia/Kolkata': DATE_TOTALS_EAST,
    'Pacific/Auckland': DATE_TOTALS_EAST,
    'America/Santiago': DATE_TOTALS_WEST,
};

/** `dateTime` pivots on the local wall-clock time, so the UTC instant (n = 3) gets its own column outside UTC. */
const DATE_TIME_TOTALS: Record<TestTimezone, PivotTotal[]> = {
    UTC: [
        pivotTotal('2020-10-10T00:00:00', 2),
        pivotTotal('2020-10-10T23:30:00', 4),
        pivotTotal('2020-10-11T00:00:00', 4),
    ],
    'America/New_York': [
        pivotTotal('2020-10-10T00:00:00', 2),
        pivotTotal('2020-10-10T19:30:00', 3),
        pivotTotal('2020-10-10T23:30:00', 1),
        pivotTotal('2020-10-11T00:00:00', 4),
    ],
    'Europe/London': [
        pivotTotal('2020-10-10T00:00:00', 2),
        pivotTotal('2020-10-10T23:30:00', 1),
        pivotTotal('2020-10-11T00:00:00', 4),
        pivotTotal('2020-10-11T00:30:00', 3),
    ],
    'Asia/Kolkata': [
        pivotTotal('2020-10-10T00:00:00', 2),
        pivotTotal('2020-10-10T23:30:00', 1),
        pivotTotal('2020-10-11T00:00:00', 4),
        pivotTotal('2020-10-11T05:00:00', 3),
    ],
    'Pacific/Auckland': [
        pivotTotal('2020-10-10T00:00:00', 2),
        pivotTotal('2020-10-10T23:30:00', 1),
        pivotTotal('2020-10-11T00:00:00', 4),
        pivotTotal('2020-10-11T12:30:00', 3),
    ],
    'America/Santiago': [
        pivotTotal('2020-10-10T00:00:00', 2),
        pivotTotal('2020-10-10T20:30:00', 3),
        pivotTotal('2020-10-10T23:30:00', 1),
        pivotTotal('2020-10-11T00:00:00', 4),
    ],
};

/** `dateTimeString` pivots on the instant: the two strings without an offset (n = 1 and 2) are local time. */
const DATE_TIME_STRING_TOTALS: Record<TestTimezone, PivotTotal[]> = {
    UTC: [
        pivotTotal('2020-10-10T18:30:00.000Z', 5),
        pivotTotal('2020-10-10T23:30:00.000Z', 6),
        pivotTotal('2020-10-10T23:30:00.123Z', 4),
        pivotTotal('2020-10-11T06:30:00.000Z', 6),
    ],
    'America/New_York': [
        pivotTotal('2020-10-10T18:30:00.000Z', 5),
        pivotTotal('2020-10-10T23:30:00.000Z', 3),
        pivotTotal('2020-10-10T23:30:00.123Z', 4),
        pivotTotal('2020-10-11T03:30:00.000Z', 3),
        pivotTotal('2020-10-11T06:30:00.000Z', 6),
    ],
    'Europe/London': [
        pivotTotal('2020-10-10T18:30:00.000Z', 5),
        pivotTotal('2020-10-10T22:30:00.000Z', 3),
        pivotTotal('2020-10-10T23:30:00.000Z', 3),
        pivotTotal('2020-10-10T23:30:00.123Z', 4),
        pivotTotal('2020-10-11T06:30:00.000Z', 6),
    ],
    'Asia/Kolkata': [
        pivotTotal('2020-10-10T18:00:00.000Z', 3),
        pivotTotal('2020-10-10T18:30:00.000Z', 5),
        pivotTotal('2020-10-10T23:30:00.000Z', 3),
        pivotTotal('2020-10-10T23:30:00.123Z', 4),
        pivotTotal('2020-10-11T06:30:00.000Z', 6),
    ],
    'Pacific/Auckland': [
        pivotTotal('2020-10-10T10:30:00.000Z', 3),
        pivotTotal('2020-10-10T18:30:00.000Z', 5),
        pivotTotal('2020-10-10T23:30:00.000Z', 3),
        pivotTotal('2020-10-10T23:30:00.123Z', 4),
        pivotTotal('2020-10-11T06:30:00.000Z', 6),
    ],
    'America/Santiago': [
        pivotTotal('2020-10-10T18:30:00.000Z', 5),
        pivotTotal('2020-10-10T23:30:00.000Z', 3),
        pivotTotal('2020-10-10T23:30:00.123Z', 4),
        pivotTotal('2020-10-11T02:30:00.000Z', 3),
        pivotTotal('2020-10-11T06:30:00.000Z', 6),
    ],
};

describeInTimezones('date lock-in: pivot keys', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, PivotModule],
    });

    afterEach(() => gridsManager.reset());

    function createPivotGrid(type: DateType, values: unknown[]): Promise<GridApi> {
        return gridsManager.createGridAndWait('pivot', {
            columnDefs: [
                { field: 'g', rowGroup: true },
                { field: 'v', cellDataType: type, pivot: true },
                { field: 'n', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: values.map((v, i) => ({ g: 'x', v, n: i + 1 })),
        });
    }

    /**
     * Each pivot result column's key and total, in column order. Also checks the column id, the value header and the
     * column group header, which all follow the pivot key.
     */
    function pivotTotals(api: GridApi): PivotTotal[] {
        const group = api.getRowNode('row-group-g-x')!;
        const groupHeaders = api
            .getAllDisplayedColumnGroups()!
            .filter(isColumnGroup)
            .filter((columnGroup) => columnGroup.getGroupId().startsWith('pivotGroup_'))
            .map((columnGroup) => columnGroup.getColGroupDef()?.headerName);
        const columns = api.getPivotResultColumns()!;
        expect(groupHeaders).toEqual(columns.map((column) => column.getColDef().pivotKeys![0]));
        return columns.map((column) => {
            const [pivotKey] = column.getColDef().pivotKeys!;
            expect(column.getColId()).toBe(`pivot_v_${pivotKey}_n`);
            expect(api.getDisplayNameForColumn(column, 'header')).toBe('N');
            return pivotTotal(pivotKey, api.getCellValue({ rowNode: group, colKey: column }));
        });
    }

    test('date pivots on the local date', async () => {
        const api = await createPivotGrid('date', dateValues());

        expect(pivotTotals(api)).toEqual(DATE_TOTALS[timezone]);
    });

    test('dateTime pivots on the local date-time', async () => {
        const api = await createPivotGrid('dateTime', dateValues());

        expect(pivotTotals(api)).toEqual(DATE_TIME_TOTALS[timezone]);
    });

    test('dateString pivots by the day as written', async () => {
        const api = await createPivotGrid('dateString', ['2020-10-10', '2020-10-11', '2020-10-10T00:00:00Z']);

        expect(pivotTotals(api)).toEqual([pivotTotal('2020-10-10', 4), pivotTotal('2020-10-11', 2)]);
    });

    test('dateTimeString pivots on the instant, in chronological order', async () => {
        const api = await createPivotGrid('dateTimeString', [
            DATE_STRINGS.noOffset,
            DATE_STRINGS.spaceSeparator,
            DATE_STRINGS.utc,
            DATE_STRINGS.milliseconds,
            DATE_STRINGS.positiveOffset,
            DATE_STRINGS.negativeOffset,
        ]);

        expect(pivotTotals(api)).toEqual(DATE_TIME_STRING_TOTALS[timezone]);
    });

    test('dateTimeString combines equivalent instants', async () => {
        const api = await createPivotGrid('dateTimeString', SAME_INSTANT_STRINGS);

        expect(pivotTotals(api)).toEqual([pivotTotal('2020-10-10T23:30:00.000Z', 21)]);
    });
});
