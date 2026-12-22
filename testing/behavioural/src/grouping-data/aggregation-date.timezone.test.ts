import { TestGridsManager, waitForEvent } from 'ag-test-utils';
import { it } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule } from 'ag-grid-community';
import { CellSelectionModule, RowGroupingModule, StatusBarModule } from 'ag-grid-enterprise';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DATE_TYPES, local, localIso } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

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
        modules: [ClientSideRowModelModule, RowGroupingModule, CellSelectionModule, StatusBarModule, DateFilterModule],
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
        const average = values.reduce((total, value) => total + value.getTime(), 0) / values.length;
        expect(raw.avg).toEqual({ value: average, count: 3 });

        expect(raw.sum).toBeNull();

        const dateTime = type === 'dateTime';
        expect(formatted).toMatchObject({
            min: dateTime ? '2020-10-10T00:00:00' : '2020-10-10',
            max: FORMATTED_MAX[timezone][type],
            first: dateTime ? '2020-10-10T23:30:00' : '2020-10-10',
            last: dateTime ? '2020-10-10T00:00:00' : '2020-10-10',
            count: '3',
            avg: localIso(new Date(Math.round(average)), dateTime),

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

    // AG-19888
    it.fails('dateTimeString compares offset strings by instant', async () => {
        const { raw } = await aggregate('dateTimeString', [
            DATE_STRINGS.utc,
            DATE_STRINGS.positiveOffset,
            DATE_STRINGS.negativeOffset,
        ]);

        expect(raw).toMatchObject({
            min: DATE_STRINGS.positiveOffset,
            max: DATE_STRINGS.negativeOffset,
            first: DATE_STRINGS.utc,
            last: DATE_STRINGS.negativeOffset,
            count: { value: 3 },
        });
    });

    test('shows the average date', async () => {
        const { formatted } = await aggregate('date', [local(2020, 10, 9), local(2020, 10, 11)]);
        expect(formatted.avg).toBe('2020-10-10');
    });

    /** Group `a` holds 2 October, group `b` three rows of 10 October, both under group `x`, averaged in column `v`. */
    function createNestedAverageGrid(gridOptions: GridOptions = {}) {
        const rows = [local(2020, 10, 2), local(2020, 10, 10), local(2020, 10, 10), local(2020, 10, 10)];
        return gridsManager.createGridAndWait('nested-average', {
            columnDefs: [
                { field: 'g1', rowGroup: true },
                { field: 'g2', rowGroup: true },
                { field: 'v', cellDataType: 'date', aggFunc: 'avg', filter: 'agDateColumnFilter' },
            ],
            rowData: rows.map((v, i) => ({ g1: 'x', g2: i === 0 ? 'a' : 'b', v })),
            ...gridOptions,
        });
    }

    test('weights nested date averages by row count', async () => {
        const api = await createNestedAverageGrid({ grandTotalRow: 'bottom' });
        const rowNode = api.getRowNode('row-group-g1-x')!;
        const grandTotal = api.getDisplayedRowAtIndex(api.getDisplayedRowCount() - 1)!;

        expect(api.getCellValue({ rowNode, colKey: 'v', useFormatter: true })).toBe('2020-10-08');
        expect(api.getCellValue({ rowNode: grandTotal, colKey: 'v', useFormatter: true })).toBe('2020-10-08');
        expect(api.getCellValue({ rowNode, colKey: 'v' })).toEqual({ value: local(2020, 10, 8).getTime(), count: 4 });
        expect(rowNode.getDataValue('v', 'value')).toEqual(local(2020, 10, 8));
    });

    test('date filter compares group date averages by instant', async () => {
        const api = await createNestedAverageGrid({ groupAggFiltering: true, groupDefaultExpanded: -1 });

        // only the top group's average is 8 October, so no leaf or child group matches on its own
        api.setFilterModel({ v: { filterType: 'date', type: 'equals', dateFrom: '2020-10-08' } });

        const groups: string[] = [];
        api.forEachNodeAfterFilter((node) => node.group && groups.push(node.id!));
        expect(groups).toEqual(['row-group-g1-x', 'row-group-g1-x-g2-a', 'row-group-g1-x-g2-b']);
    });

    test('status bar counts a group date average without adding it up', async () => {
        const api = await createNestedAverageGrid({
            groupDefaultExpanded: -1,
            cellSelection: true,
            statusBar: { statusPanels: [{ statusPanel: 'agAggregationComponent' }] },
        });

        const selectionChanged = waitForEvent('cellSelectionChanged', api);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['v'] });
        await selectionChanged;

        expect(statusBarItems(api)).toEqual({ Average: null, Count: '2', Min: null, Max: null, Sum: null });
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

        expect(statusBarItems(api)).toEqual({ Average: null, Count: '3', Min: null, Max: null, Sum: null });
    });
});
