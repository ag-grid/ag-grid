import { getByTestId, waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { DateFilterModel, GridApi, ISimpleFilterModelPresetType } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';

describe('Date Filter - Equals', () => {
    const gridsManager = new TestGridsManager({
        modules: [DateFilterModule, ClientSideRowModelModule],
    });

    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    test('filters string date column (YYYY-MM-DD) with equals', async () => {
        const userSession = userEvent.setup();

        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter' }],
            rowData: [{ date: '2024-01-15' }, { date: '2024-03-20' }, { date: '2024-01-15' }, { date: '2024-07-04' }],
        });
        await new GridColumns(api, `filters string date column (YYYY-MM-DD) with equals setup`).checkColumns(`
            CENTER
            └── date "Date" width:200
        `);
        await new GridRows(api, `filters string date column (YYYY-MM-DD) with equals setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 date:"2024-01-15"
            ├── LEAF id:1 date:"2024-03-20"
            ├── LEAF id:2 date:"2024-01-15"
            └── LEAF id:3 date:"2024-07-04"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0);

        const filterBtn = getByTestId(gridDiv, agTestIdFor.headerFilterButton('date'));
        await userSession.click(filterBtn);
        await asyncSetTimeout(0);

        const dateInput = getByTestId<HTMLInputElement>(
            gridDiv,
            agTestIdFor.dateFilterInstanceInput({ source: 'column-filter' })
        );

        dateInput.valueAsDate = new Date('2024-01-15');
        dateInput.dispatchEvent(new Event('input', { bubbles: true }));
        dateInput.dispatchEvent(new Event('change', { bubbles: true }));
        await asyncSetTimeout(0);

        await waitFor(() => {
            const model = api.getFilterModel()?.date as DateFilterModel;
            expect(model).toBeTruthy();
            expect(model.type).toBe('equals');
        });

        expect(api.getDisplayedRowCount()).toBe(2);
        expect(api.getDisplayedRowAtIndex(0)?.data.date).toBe('2024-01-15');
        expect(api.getDisplayedRowAtIndex(1)?.data.date).toBe('2024-01-15');
        await new GridRows(api, `filters string date column (YYYY-MM-DD) with equals final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 date:"2024-01-15"
            └── LEAF id:2 date:"2024-01-15"
        `);
    });

    test('filters Date object column (cellDataType: dateTime) with equals', async () => {
        const userSession = userEvent.setup();

        // Use midnight dates so the default comparator (which does exact datetime comparison) matches correctly.
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', cellDataType: 'dateTime' }],
            rowData: [
                { date: new Date(2024, 0, 15, 0, 0, 0) }, // Jan 15 midnight — matches
                { date: new Date(2024, 2, 20, 0, 0, 0) }, // Mar 20 midnight — no match
                { date: new Date(2024, 0, 15, 0, 0, 0) }, // Jan 15 midnight — matches
                { date: new Date(2024, 6, 4, 0, 0, 0) }, // Jul 4 midnight — no match
            ],
        });
        await new GridColumns(api, `filters Date object column (cellDataType: dateTime) with equals setup`)
            .checkColumns(`
                CENTER
                └── date "Date" width:200
            `);
        await new GridRows(api, `filters Date object column (cellDataType: dateTime) with equals setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 date:"2024-01-15T00:00:00"
            ├── LEAF id:1 date:"2024-03-20T00:00:00"
            ├── LEAF id:2 date:"2024-01-15T00:00:00"
            └── LEAF id:3 date:"2024-07-04T00:00:00"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0);

        const filterBtn = getByTestId(gridDiv, agTestIdFor.headerFilterButton('date'));
        await userSession.click(filterBtn);
        await asyncSetTimeout(0);

        // For cellDataType: 'dateTime', the filter renders an input[type="datetime-local"]
        const dateInput = getByTestId<HTMLInputElement>(
            gridDiv,
            agTestIdFor.dateFilterInstanceInput({ source: 'column-filter' })
        );

        // datetime-local inputs expect the format 'YYYY-MM-DDTHH:mm:ss'
        dateInput.value = '2024-01-15T00:00:00';
        dateInput.dispatchEvent(new Event('input', { bubbles: true }));
        dateInput.dispatchEvent(new Event('change', { bubbles: true }));
        await asyncSetTimeout(0);

        await waitFor(() => {
            const model = api.getFilterModel()?.date as DateFilterModel;
            expect(model).toBeTruthy();
            expect(model.type).toBe('equals');
        });

        expect(api.getDisplayedRowCount()).toBe(2);
        expect(api.getDisplayedRowAtIndex(0)?.data.date).toEqual(new Date(2024, 0, 15, 0, 0, 0));
        expect(api.getDisplayedRowAtIndex(1)?.data.date).toEqual(new Date(2024, 0, 15, 0, 0, 0));
        await new GridRows(api, `filters Date object column (cellDataType: dateTime) with equals final state`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 date:"2024-01-15T00:00:00"
                └── LEAF id:2 date:"2024-01-15T00:00:00"
            `
        );
    });

    test('filters Date object column (cellDataType: dateTime) by exact non-midnight time with equals', async () => {
        const userSession = userEvent.setup();

        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'date', filter: 'agDateColumnFilter', cellDataType: 'dateTime' }],
            rowData: [
                { date: new Date(2024, 0, 15, 10, 30, 0) }, // Jan 15 10:30:00 — matches
                { date: new Date(2024, 0, 15, 14, 0, 0) }, // Jan 15 14:00:00 — same date, different time
                { date: new Date(2024, 0, 15, 10, 30, 0) }, // Jan 15 10:30:00 — matches
                { date: new Date(2024, 2, 20, 10, 30, 0) }, // Mar 20 10:30:00 — different date
            ],
        });
        await new GridColumns(
            api,
            `filters Date object column (cellDataType: dateTime) by exact non-midnight time w setup`
        ).checkColumns(`
            CENTER
            └── date "Date" width:200
        `);
        await new GridRows(
            api,
            `filters Date object column (cellDataType: dateTime) by exact non-midnight time w setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 date:"2024-01-15T10:30:00"
            ├── LEAF id:1 date:"2024-01-15T14:00:00"
            ├── LEAF id:2 date:"2024-01-15T10:30:00"
            └── LEAF id:3 date:"2024-03-20T10:30:00"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0);

        const filterBtn = getByTestId(gridDiv, agTestIdFor.headerFilterButton('date'));
        await userSession.click(filterBtn);
        await asyncSetTimeout(0);

        const dateInput = getByTestId<HTMLInputElement>(
            gridDiv,
            agTestIdFor.dateFilterInstanceInput({ source: 'column-filter' })
        );

        dateInput.value = '2024-01-15T10:30:00';
        dateInput.dispatchEvent(new Event('input', { bubbles: true }));
        dateInput.dispatchEvent(new Event('change', { bubbles: true }));
        await asyncSetTimeout(0);

        await waitFor(() => {
            const model = api.getFilterModel()?.date as DateFilterModel;
            expect(model).toBeTruthy();
            expect(model.type).toBe('equals');
        });

        // Only the two rows with exactly 10:30:00 match — same date but different time does not
        expect(api.getDisplayedRowCount()).toBe(2);
        expect(api.getDisplayedRowAtIndex(0)?.data.date).toEqual(new Date(2024, 0, 15, 10, 30, 0));
        expect(api.getDisplayedRowAtIndex(1)?.data.date).toEqual(new Date(2024, 0, 15, 10, 30, 0));
        await new GridRows(
            api,
            `filters Date object column (cellDataType: dateTime) by exact non-midnight time w final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 date:"2024-01-15T10:30:00"
            └── LEAF id:2 date:"2024-01-15T10:30:00"
        `);
    });

    // A preset range is looked up once per row, so a comparator that normalises the date it is handed must
    // not leave the next row judged against what it wrote.
    test('a comparator that mutates the date it is given cannot corrupt a preset range', async () => {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const hoursFromToday = (hours: number) => new Date(startOfToday.getTime() + hours * 3_600_000);

        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'date',
                    filter: 'agDateColumnFilter',
                    filterParams: {
                        filterOptions: ['today'],
                        comparator: (filterDate: Date, cellValue: unknown) => {
                            const filterTime = filterDate.getTime();
                            filterDate.setTime(0); // free to normalise what it is handed
                            const cellTime = (cellValue as Date).getTime();
                            if (cellTime < filterTime) {
                                return -1;
                            }
                            return cellTime > filterTime ? 1 : 0;
                        },
                    },
                },
            ],
            // Three rows inside the range: the second and third are the ones a corrupted range would drop.
            rowData: [
                { date: hoursFromToday(-12) },
                { date: hoursFromToday(1) },
                { date: hoursFromToday(9) },
                { date: hoursFromToday(17) },
                { date: hoursFromToday(30) },
            ],
        });

        await api.setColumnFilterModel('date', { filterType: 'date', type: 'today' });
        api.onFilterChanged();

        // Asserted by id, not as a GridRows snapshot: the rows are built relative to the clock, so a
        // snapshot of their dates would pass only on the day it was generated.
        const displayed = Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i));
        expect(displayed.map((row) => row?.id)).toStrictEqual(['1', '2', '3']);
    });
});

/**
 * The relative date options whose range moves by whole months, applied on the days where a shorter month
 * used to roll the range into the following month.
 */
interface TestRow {
    day: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** One row for every day from 1 Dec 2025 to 31 Mar 2028. */
const ROW_DATA: TestRow[] = [];
for (let date = new Date(2025, 11, 1); date < new Date(2028, 3, 1); date.setDate(date.getDate() + 1)) {
    ROW_DATA.push({ day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` });
}

// [today, option, first day shown, last day shown]
const CASES: [string, ISimpleFilterModelPresetType, string, string][] = [
    ['2026-05-31', 'thisQuarter', '2026-04-01', '2026-06-30'],
    ['2026-05-31', 'lastQuarter', '2026-01-01', '2026-03-31'],
    ['2026-05-31', 'nextQuarter', '2026-07-01', '2026-09-30'],
    ['2026-05-31', 'nextMonth', '2026-06-01', '2026-06-30'],
    ['2026-07-31', 'thisQuarter', '2026-07-01', '2026-09-30'],
    ['2026-03-31', 'nextQuarter', '2026-04-01', '2026-06-30'],
    ['2026-01-30', 'nextMonth', '2026-02-01', '2026-02-28'],
    ['2026-10-31', 'nextMonth', '2026-11-01', '2026-11-30'],
    ['2026-08-31', 'last6Months', '2026-02-28', '2026-08-31'],
    ['2026-12-31', 'last6Months', '2026-06-30', '2026-12-31'],
    ['2028-02-29', 'last12Months', '2027-02-28', '2028-02-29'],
    ['2028-02-29', 'last24Months', '2026-02-28', '2028-02-29'],
];

describe('Date Filter relative options at the end of a month', () => {
    const gridsManager = new TestGridsManager({
        modules: [DateFilterModule, ClientSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.useRealTimers();
    });

    function getDisplayedDays(api: GridApi<TestRow>): string[] {
        const days: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => days.push(node.data!.day));
        return days;
    }

    test.each(CASES)('on %s, %s shows %s to %s', async (today, option, first, last) => {
        const [year, month, day] = today.split('-').map(Number);
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(year, month - 1, day, 12));

        const api = await gridsManager.createGridAndWait<TestRow>('grid1', {
            columnDefs: [
                {
                    field: 'day',
                    cellDataType: 'dateString',
                    filter: 'agDateColumnFilter',
                    filterParams: { filterOptions: [option] },
                },
            ],
            rowData: ROW_DATA,
        });

        await api.setColumnFilterModel('day', { filterType: 'date', type: option });
        api.onFilterChanged();
        await asyncSetTimeout(0);

        const days = getDisplayedDays(api);
        expect([days[0], days[days.length - 1]]).toEqual([first, last]);
        // The range is contiguous, so its row count pins it as tightly as its ends do.
        expect(days.length).toBe(
            ROW_DATA.findIndex((row) => row.day === last) - ROW_DATA.findIndex((row) => row.day === first) + 1
        );
    });
});
