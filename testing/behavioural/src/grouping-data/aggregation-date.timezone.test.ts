import { TestGridsManager, waitForEvent } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, RowGroupingModule, StatusBarModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DATE_TYPES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in group aggregation and status bar aggregation over date cells today, in every test zone. `min` and `max`
 * compare `Date`s by instant and parse strings with the column's date parser, which drops any offset or `Z`; the
 * result is the original value. `avg` and `sum` ignore dates.
 */

const AGG_FUNCS = ['min', 'max', 'first', 'last', 'count', 'avg', 'sum'] as const;

/** Local 23:30 on 10 October, the instant `2020-10-10T23:30:00Z`, and local midnight on 10 October. */
const dateValues = () => [local(2020, 10, 10, 23, 30), new Date(DATE_STRINGS.utc), local(2020, 10, 10)];

/**
 * Which row `max` picks: the UTC instant is later than local 23:30 from London east. In UTC the two are the same
 * instant and the first wins; west of UTC local 23:30 is later.
 */
const MAX_ROW: Record<TestTimezone, number> = {
    UTC: 0,
    'America/New_York': 0,
    'Europe/London': 1,
    'Asia/Kolkata': 1,
    'Pacific/Auckland': 1,
    'America/Santiago': 0,
};

/** The formatted `max` for `date` and `dateTime`: the UTC instant's local date and time from London east. */
const FORMATTED_MAX: Record<TestTimezone, { date: string; dateTime: string }> = {
    UTC: { date: '2020-10-10', dateTime: '2020-10-10T23:30:00' },
    'America/New_York': { date: '2020-10-10', dateTime: '2020-10-10T23:30:00' },
    'Europe/London': { date: '2020-10-11', dateTime: '2020-10-11T00:30:00' },
    'Asia/Kolkata': { date: '2020-10-11', dateTime: '2020-10-11T05:00:00' },
    'Pacific/Auckland': { date: '2020-10-11', dateTime: '2020-10-11T12:30:00' },
    'America/Santiago': { date: '2020-10-10', dateTime: '2020-10-10T23:30:00' },
};

/** The status bar's label and value for each item, or `null` for a hidden item. */
function statusBarItems(api: GridApi): Record<string, string | null> {
    const gridDiv = TestGridsManager.getHTMLElement(api)!;
    const items: Record<string, string | null> = {};
    for (const item of gridDiv.querySelectorAll<HTMLElement>('.ag-status-name-value')) {
        const label = item.querySelector('span')!.textContent!;
        const hidden = item.closest('.ag-hidden') != null;
        items[label] = hidden ? null : item.querySelector('.ag-status-name-value-value')!.textContent;
    }
    return items;
}

describeInTimezones('date lock-in: aggregation', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, CellSelectionModule, StatusBarModule],
    });

    afterEach(() => gridsManager.reset());

    /** Groups every row under one group and aggregates `v` with each aggregation function, one column per function. */
    async function aggregate(type: DateType, values: unknown[]) {
        const api = await gridsManager.createGridAndWait('aggregation', {
            columnDefs: [
                { field: 'g', rowGroup: true },
                ...AGG_FUNCS.map((aggFunc) => ({ colId: aggFunc, field: 'v', cellDataType: type, aggFunc })),
            ],
            rowData: values.map((v) => ({ g: 'x', v })),
        });
        const rowNode = api.getRowNode('row-group-g-x')!;
        const raw: Record<string, unknown> = {};
        const formatted: Record<string, unknown> = {};
        for (const aggFunc of AGG_FUNCS) {
            raw[aggFunc] = api.getCellValue({ rowNode, colKey: aggFunc });
            formatted[aggFunc] = api.getCellValue({ rowNode, colKey: aggFunc, useFormatter: true });
        }
        return { raw, formatted };
    }

    test.each(['date', 'dateTime'] as const)('%s aggregates Dates by instant', async (type) => {
        const values = dateValues();
        const { raw, formatted } = await aggregate(type, values);

        expect(raw.min).toBe(values[2]);
        expect(raw.max).toBe(values[MAX_ROW[timezone]]);
        expect(raw.first).toBe(values[0]);
        expect(raw.last).toBe(values[2]);
        expect(raw.count).toEqual({ value: 3 });
        // current behaviour: `avg` counts no dates, and `sum` ignores them.
        expect(raw.avg).toEqual({ count: 0, value: null });
        expect(raw.sum).toBeNull();

        const dateTime = type === 'dateTime';
        expect(formatted).toEqual({
            min: dateTime ? '2020-10-10T00:00:00' : '2020-10-10',
            max: FORMATTED_MAX[timezone][type],
            first: dateTime ? '2020-10-10T23:30:00' : '2020-10-10',
            last: dateTime ? '2020-10-10T00:00:00' : '2020-10-10',
            count: '3',
            avg: '',
            sum: null,
        });
    });

    test('dateString aggregates the parsed dates and returns the original strings', async () => {
        const { raw, formatted } = await aggregate('dateString', ['2020-10-10', '2020-10-11', '2020-10-09']);

        expect(raw).toEqual({
            min: '2020-10-09',
            max: '2020-10-11',
            first: '2020-10-10',
            last: '2020-10-09',
            count: { value: 3 },
            avg: { count: 0, value: null },
            sum: null,
        });
        expect(formatted).toEqual({
            min: '2020-10-09',
            max: '2020-10-11',
            first: '2020-10-10',
            last: '2020-10-09',
            count: '3',
            avg: '',
            sum: null,
        });
    });

    test('dateTimeString compares offset strings as local wall-clock times', async () => {
        const { raw } = await aggregate('dateTimeString', [
            DATE_STRINGS.utc,
            DATE_STRINGS.positiveOffset,
            DATE_STRINGS.negativeOffset,
            '2020-10-10T22:00:00',
        ]);

        // current behaviour: the offsets are dropped, so the three 23:30 strings tie and the first wins `max`. By
        // instant, `+05:00` is the earliest of all four and `-07:00` the latest.
        expect(raw).toEqual({
            min: '2020-10-10T22:00:00',
            max: DATE_STRINGS.utc,
            first: DATE_STRINGS.utc,
            last: '2020-10-10T22:00:00',
            count: { value: 4 },
            avg: { count: 0, value: null },
            sum: null,
        });
    });

    test.each(DATE_TYPES)('status bar only counts %s cells', async (type) => {
        const values =
            type === 'date' || type === 'dateTime'
                ? dateValues()
                : type === 'dateString'
                  ? ['2020-10-10', '2020-10-11', '2020-10-09']
                  : [DATE_STRINGS.utc, DATE_STRINGS.positiveOffset, DATE_STRINGS.negativeOffset];
        const api = await gridsManager.createGridAndWait('status-bar', {
            columnDefs: [{ field: 'v', cellDataType: type }],
            rowData: values.map((v) => ({ v })),
            cellSelection: true,
            statusBar: { statusPanels: [{ statusPanel: 'agAggregationComponent' }] },
        });

        const selectionChanged = waitForEvent('cellSelectionChanged', api);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: values.length - 1, columns: ['v'] });
        await selectionChanged;

        // current behaviour: dates count towards Count only; Average, Min, Max and Sum stay hidden.
        expect(statusBarItems(api)).toEqual({ Average: null, Count: '3', Min: null, Max: null, Sum: null });
    });
});
