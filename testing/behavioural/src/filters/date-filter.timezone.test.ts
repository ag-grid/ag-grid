import { getByTestId, waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, DateFilterModel, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    GridStateModule,
    TextFilterModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { AdvancedFilterModule, AiToolkitModule } from 'ag-grid-enterprise';

import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * AG-17194 (the Date Filter model a datetime filter produces) and AG-16444 (reading it back), both behind
 * `enableTimezoneConversion`. Every test runs west of UTC, east of UTC and in UTC.
 *
 * Rows r1–r3 are fixed UTC instants (08:10:10Z, 09:10:10Z, 10:10:10Z); r4 is 10:10:10 local and r5 local midnight.
 * Expected rows are worked out from those instants, so in UTC r4 matches what r3 matches.
 */
interface Row {
    id: string;
    when: Date;
}

function buildRows(): Row[] {
    return [
        { id: 'r1', when: new Date(Date.UTC(2020, 9, 10, 8, 10, 10)) },
        { id: 'r2', when: new Date(Date.UTC(2020, 9, 10, 9, 10, 10)) },
        { id: 'r3', when: new Date(Date.UTC(2020, 9, 10, 10, 10, 10)) },
        { id: 'r4', when: new Date(2020, 9, 10, 10, 10, 10) },
        { id: 'r5', when: new Date(2020, 9, 10) },
    ];
}

/** Local `YYYY-MM-DDThh:mm:ss`, as a `dateTimeString` cell holds it with no timezone. */
function toLocalString(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
}

function idsWhere(rows: Row[], predicate: (time: number) => boolean): string[] {
    return rows.filter((row) => predicate(row.when.getTime())).map((row) => row.id);
}

function displayedIds(api: GridApi<Row>): string[] {
    const ids: string[] = [];
    api.forEachNodeAfterFilterAndSort((node) => ids.push(node.data!.id));
    return ids;
}

const LOCAL_10_10_10 = () => new Date(2020, 9, 10, 10, 10, 10);
const UTC_10_10_10 = Date.UTC(2020, 9, 10, 10, 10, 10);
/** Whether `time` falls on 2020-10-10 in local time. */
/** `date` at local midnight, as a `date` cell holds it. */
const toLocalMidnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const isLocal_2020_10_10 = (time: number) => toLocalString(new Date(time)).startsWith('2020-10-10');

/**
 * Guards `describeInTimezones`: each test must really run in its timezone. `process.env.TZ` is ignored in a worker
 * thread, so if this project ever ran in one, every timezone would silently be the one the run started in.
 */
const EXPECTED_OFFSET_MINUTES: Record<TestTimezone, { summer: number; winter: number }> = {
    // `getTimezoneOffset()` is UTC minus local, so west of UTC is positive.
    'America/New_York': { summer: 240, winter: 300 },
    'Asia/Tokyo': { summer: -540, winter: -540 },
    UTC: { summer: 0, winter: 0 },
};

describeInTimezones('timezone guard', (timezone) => {
    test('local time uses the timezone the test runs in', () => {
        const { summer, winter } = EXPECTED_OFFSET_MINUTES[timezone];
        expect(new Date(2020, 9, 10, 10, 10, 10).getTimezoneOffset()).toBe(summer);
        expect(new Date(2020, 0, 10, 10, 10, 10).getTimezoneOffset()).toBe(winter);
        expect(new Date(2020, 9, 10, 10, 10, 10).getTime() - Date.UTC(2020, 9, 10, 10, 10, 10)).toBe(summer * 60_000);
    });
});

describeInTimezones('Date Filter model with enableTimezoneConversion', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, DateFilterModule, GridStateModule],
    });

    beforeAll(() => setupAgTestIds());
    afterEach(() => gridsManager.reset());

    async function createGrid(
        enableTimezoneConversion: boolean,
        colDef: ColDef<Row> = {},
        extra: GridOptions<Row> = {}
    ) {
        const rows = buildRows();
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [{ field: 'when', cellDataType: 'dateTime', filter: 'agDateColumnFilter', ...colDef }],
            rowData: rows,
            getRowId: ({ data }) => data.id,
            enableTimezoneConversion,
            ...extra,
        });
        return { api, rows };
    }

    /** Opens the filter popup and types `values` into its date inputs, from first to last, as a user would. */
    async function typeIntoPopup(api: GridApi<Row>, values: string[]): Promise<void> {
        const gridDiv = getGridElement(api)! as HTMLElement;
        await asyncSetTimeout(0);
        // With a floating filter the popup button moves from the header cell to the floating filter.
        const buttonTestId = api.getColumnDef('when')?.floatingFilter
            ? agTestIdFor.floatingFilterButton('when')
            : agTestIdFor.headerFilterButton('when');
        await userEvent.setup().click(getByTestId(gridDiv, buttonTestId));
        await asyncSetTimeout(0);
        const inputs = gridDiv.ownerDocument.querySelectorAll<HTMLInputElement>('.ag-filter .ag-filter-body input');
        values.forEach((value, index) => {
            const input = inputs[index];
            input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await asyncSetTimeout(0);
    }

    function whenModel(api: GridApi<Row>): DateFilterModel {
        return api.getFilterModel().when as DateFilterModel;
    }

    function floatingInput(api: GridApi<Row>): HTMLInputElement {
        return (getGridElement(api) as HTMLElement).querySelector<HTMLInputElement>(
            '.ag-floating-filter-body input[type="datetime-local"]'
        )!;
    }

    describe('model the filter produces (AG-17194)', () => {
        test('dateTime: popup input gives Date.toISOString() with the option, v36 local text without it', async () => {
            const on = (await createGrid(true)).api;
            await typeIntoPopup(on, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(on)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
            expect(whenModel(on).type).toBe('equals');
            gridsManager.reset();

            const off = (await createGrid(false)).api;
            await typeIntoPopup(off, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(off)?.dateFrom).toBe('2020-10-10 10:10:10'));
        });

        test('dateTimeString: popup input gives Date.toISOString()', async () => {
            const { api } = await createGrid(
                true,
                { cellDataType: 'dateTimeString' },
                {
                    rowData: buildRows().map((row) => ({ ...row, when: toLocalString(row.when) as unknown as Date })),
                }
            );
            await typeIntoPopup(api, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
        });

        test('inRange: both bounds are Date.toISOString()', async () => {
            const { api } = await createGrid(true);
            api.setFilterModel({
                when: {
                    filterType: 'date',
                    type: 'inRange',
                    dateFrom: '2020-10-10 09:00:00',
                    dateTo: '2020-10-10 11:00:00',
                } satisfies DateFilterModel,
            });
            await typeIntoPopup(api, ['2020-10-10T09:00:00', '2020-10-10T11:30:00']);
            await waitFor(() =>
                expect(whenModel(api)).toMatchObject({
                    type: 'inRange',
                    dateFrom: new Date(2020, 9, 10, 9).toISOString(),
                    dateTo: new Date(2020, 9, 10, 11, 30).toISOString(),
                })
            );
        });

        test('useIsoSeparator does not change the output with the option', async () => {
            const { api } = await createGrid(true, { filterParams: { useIsoSeparator: true } });
            await typeIntoPopup(api, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
        });

        test('date column stays YYYY-MM-DD, and includeTime on it gives Date.toISOString()', async () => {
            const dateOnly = (await createGrid(true, { cellDataType: 'date' })).api;
            await typeIntoPopup(dateOnly, ['2020-10-10']);
            await waitFor(() => expect(whenModel(dateOnly)?.dateFrom).toBe('2020-10-10'));
            gridsManager.reset();

            const withTime = (await createGrid(true, { cellDataType: 'date', filterParams: { includeTime: true } }))
                .api;
            await typeIntoPopup(withTime, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(withTime)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
        });

        test('dateString column stays YYYY-MM-DD (TC5)', async () => {
            const { api } = await createGrid(
                true,
                { cellDataType: 'dateString' },
                {
                    rowData: buildRows().map((row) => ({
                        ...row,
                        when: toLocalString(row.when).slice(0, 10) as unknown as Date,
                    })),
                }
            );
            await typeIntoPopup(api, ['2020-10-10']);
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe('2020-10-10'));
        });

        test('reactive floating filter (enableFilterHandlers) gives Date.toISOString() and shows local time', async () => {
            const { api } = await createGrid(true, { floatingFilter: true }, { enableFilterHandlers: true });
            await asyncSetTimeout(0);
            const input = (getGridElement(api) as HTMLElement).querySelector<HTMLInputElement>(
                '.ag-floating-filter-body input[type="datetime-local"]'
            )!;
            input.value = '2020-10-10T10:10:10';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
            expect(input.value).toBe('2020-10-10T10:10:10');
        });
    });

    describe('model the filter reads (AG-16444)', () => {
        test.each([
            ['space separator', '2020-10-10 10:10:10'],
            ['T separator', '2020-10-10T10:10:10'],
        ])('v36 value without a timezone (%s) is local time, with or without the option', async (_, dateFrom) => {
            for (const enabled of [true, false]) {
                const { api, rows } = await createGrid(enabled);
                api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom } });
                const local = LOCAL_10_10_10().getTime();
                expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === local));
                gridsManager.reset();
            }
        });

        test.each([
            ['Z', '2020-10-10T10:10:10Z', UTC_10_10_10],
            ['.sssZ', '2020-10-10T10:10:10.000Z', UTC_10_10_10],
            ['±hh:mm', '2020-10-10T12:10:10+02:00', UTC_10_10_10],
            ['±hhmm', '2020-10-10T10:10:10+0200', Date.UTC(2020, 9, 10, 8, 10, 10)],
            ['±hh', '2020-10-10T05:10:10-05', UTC_10_10_10],
        ])('value with %s is that instant', async (_, dateFrom, instant) => {
            const { api, rows } = await createGrid(true);
            api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom } });
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === instant));
        });

        test('without the option a Z value is read as local wall time, as in v36', async () => {
            const { api, rows } = await createGrid(false);
            api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10T10:10:10Z' } });
            const local = LOCAL_10_10_10().getTime();
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === local));
        });

        test('inRange reads both UTC bounds', async () => {
            const { api, rows } = await createGrid(true);
            api.setFilterModel({
                when: {
                    filterType: 'date',
                    type: 'inRange',
                    dateFrom: '2020-10-10T09:00:00Z',
                    dateTo: '2020-10-10T11:00:00Z',
                },
            });
            const from = Date.UTC(2020, 9, 10, 9);
            const to = Date.UTC(2020, 9, 10, 11);
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t > from && t < to));
        });

        test.each([
            ['date', toLocalMidnight],
            ['dateString', (when: Date) => toLocalString(when).slice(0, 10)],
        ] as const)('%s column: a Z value is the date it names, as in v36', async (cellDataType, toCell) => {
            const { api, rows } = await createGrid(
                true,
                { cellDataType },
                { rowData: buildRows().map((row) => ({ ...row, when: toCell(row.when) as unknown as Date })) }
            );
            api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10T00:00:00Z' } });
            expect(displayedIds(api)).toEqual(idsWhere(rows, isLocal_2020_10_10));
        });

        test('date-only value is local midnight', async () => {
            const { api, rows } = await createGrid(true);
            api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10' } });
            const midnight = new Date(2020, 9, 10).getTime();
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === midnight));
        });

        test('floating filter shows a v36 value without a timezone as that local time (TC1), with or without the option', async () => {
            for (const enabled of [true, false]) {
                const { api } = await createGrid(enabled, { floatingFilter: true });
                api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10 10:10:10' } });
                await asyncSetTimeout(0);
                expect(floatingInput(api).value).toBe('2020-10-10T10:10:10');
                gridsManager.reset();
            }
        });

        test('floating filter shows the local time of a Z value', async () => {
            const { api } = await createGrid(true, { floatingFilter: true });
            api.setFilterModel({ when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10T10:10:10Z' } });
            await asyncSetTimeout(0);
            expect(floatingInput(api).value).toBe(toLocalString(new Date(UTC_10_10_10)));
        });

        test('initialState with a Z value keeps that instant', async () => {
            const { api, rows } = await createGrid(
                true,
                {},
                {
                    initialState: {
                        filter: {
                            filterModel: {
                                when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10T10:10:10Z' },
                            },
                        },
                    },
                }
            );
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === UTC_10_10_10));
        });
    });

    describe('round trip (AG-16444 TC6)', () => {
        test('the model the popup produces restores to the same rows with setFilterModel and setState', async () => {
            const { api } = await createGrid(true);
            await typeIntoPopup(api, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
            const model = api.getFilterModel();
            const state = api.getState();
            const kept = displayedIds(api);
            expect(kept.length).toBeGreaterThan(0);

            api.setFilterModel(null);
            expect(displayedIds(api)).toHaveLength(5);
            api.setFilterModel(model);
            expect(displayedIds(api)).toEqual(kept);
            expect(api.getFilterModel()).toEqual(model);

            api.setFilterModel(null);
            api.setState(state);
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(kept);
        });

        test('the floating filter shows the typed local time after the produced model is restored (TC6)', async () => {
            const { api } = await createGrid(true, { floatingFilter: true });
            await typeIntoPopup(api, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
            const model = api.getFilterModel();

            api.setFilterModel(null);
            await asyncSetTimeout(0);
            expect(floatingInput(api).value).toBe('');
            api.setFilterModel(model);
            await asyncSetTimeout(0);
            expect(floatingInput(api).value).toBe('2020-10-10T10:10:10');
        });

        test('dateTimeString: the produced model restores to the same rows', async () => {
            const { api } = await createGrid(
                true,
                { cellDataType: 'dateTimeString' },
                {
                    rowData: buildRows().map((row) => ({ ...row, when: toLocalString(row.when) as unknown as Date })),
                }
            );
            await typeIntoPopup(api, ['2020-10-10T10:10:10']);
            await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(LOCAL_10_10_10().toISOString()));
            const model = api.getFilterModel();
            const kept = displayedIds(api);
            expect(kept).toContain('r4');

            api.setFilterModel(null);
            expect(displayedIds(api)).toHaveLength(5);
            api.setFilterModel(model);
            expect(displayedIds(api)).toEqual(kept);
            expect(api.getFilterModel()).toEqual(model);
        });
    });
});

describeInTimezones('Advanced Filter model values with enableTimezoneConversion (AG-16444 TC7)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextFilterModule, DateFilterModule, AdvancedFilterModule],
    });

    afterEach(() => gridsManager.reset());

    async function createGrid(
        enableTimezoneConversion: boolean,
        cellDataType: 'date' | 'dateTime' | 'dateString' | 'dateTimeString'
    ) {
        const rows = buildRows();
        const toCell = {
            date: toLocalMidnight,
            dateTime: (when: Date) => when,
            dateString: (when: Date) => toLocalString(when).slice(0, 10),
            dateTimeString: (when: Date) => toLocalString(when),
        }[cellDataType];
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [{ field: 'when', cellDataType, filter: true }],
            rowData: rows.map((row) => ({ ...row, when: toCell(row.when) as unknown as Date })),
            getRowId: ({ data }) => data.id,
            enableAdvancedFilter: true,
            enableTimezoneConversion,
        });
        return { api, rows };
    }

    describe.each(['dateTime', 'dateTimeString'] as const)('%s column', (cellDataType) => {
        test.each([
            ['Z', '2020-10-10T10:10:10Z'],
            ['offset', '2020-10-10T12:10:10+02:00'],
        ])('equals with %s keeps that instant', async (_, filter) => {
            const { api, rows } = await createGrid(true, cellDataType);
            api.setAdvancedFilterModel({ filterType: cellDataType, colId: 'when', type: 'equals', filter });
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === UTC_10_10_10));
        });

        test('without the option a Z value is local wall time, as in v36', async () => {
            const { api, rows } = await createGrid(false, cellDataType);
            api.setAdvancedFilterModel({
                filterType: cellDataType,
                colId: 'when',
                type: 'equals',
                filter: '2020-10-10T10:10:10Z',
            });
            await asyncSetTimeout(0);
            const local = LOCAL_10_10_10().getTime();
            expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === local));
        });
    });

    test('inRange reads both bounds with Z', async () => {
        const { api, rows } = await createGrid(true, 'dateTime');
        api.setAdvancedFilterModel({
            filterType: 'dateTime',
            colId: 'when',
            type: 'inRange',
            filter: '2020-10-10T09:00:00Z',
            filterTo: '2020-10-10T11:00:00Z',
        });
        await asyncSetTimeout(0);
        const from = Date.UTC(2020, 9, 10, 9);
        const to = Date.UTC(2020, 9, 10, 11);
        expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t > from && t < to));
    });

    test('equals with Z keeps the instant in the hour a DST change repeats', async () => {
        // In America/New_York both instants are 01:30 local time on 2020-11-01.
        const first = Date.UTC(2020, 10, 1, 5, 30);
        const second = Date.UTC(2020, 10, 1, 6, 30);
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [{ field: 'when', cellDataType: 'dateTime', filter: true }],
            rowData: [
                { id: 'first', when: new Date(first) },
                { id: 'second', when: new Date(second) },
            ],
            getRowId: ({ data }) => data.id,
            enableAdvancedFilter: true,
            enableTimezoneConversion: true,
        });
        for (const [filter, expected] of [
            ['2020-11-01T05:30:00Z', ['first']],
            ['2020-11-01T06:30:00Z', ['second']],
        ] as const) {
            api.setAdvancedFilterModel({ filterType: 'dateTime', colId: 'when', type: 'equals', filter });
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(expected);
        }
    });

    describe.each(['date', 'dateString'] as const)('%s column', (cellDataType) => {
        test('a Z value is the date it names, as in v36', async () => {
            const { api, rows } = await createGrid(true, cellDataType);
            api.setAdvancedFilterModel({
                filterType: cellDataType,
                colId: 'when',
                type: 'equals',
                filter: '2020-10-10T00:00:00Z',
            });
            await asyncSetTimeout(0);
            expect(displayedIds(api)).toEqual(idsWhere(rows, isLocal_2020_10_10));
        });
    });
});

describe('AI Toolkit date filter schema with enableTimezoneConversion (AG-17194)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, DateFilterModule, AiToolkitModule],
    });

    afterEach(() => gridsManager.reset());

    function dateFromSchema(
        enableTimezoneConversion: boolean,
        colDef: ColDef
    ): { pattern: string; description: string } {
        const api = gridsManager.createGrid('grid', {
            columnDefs: [{ field: 'when', filter: 'agDateColumnFilter', ...colDef }],
            rowData: [],
            enableTimezoneConversion,
        });
        const schema = JSON.parse(JSON.stringify(api.getStructuredSchema()));
        let dateFilter = schema.properties.filter.properties.filterModel.properties.when;
        dateFilter = dateFilter.anyOf?.find((sub: any) => sub.type === 'object') ?? dateFilter;
        const condition = dateFilter.properties.conditions?.items ?? dateFilter;
        return condition.properties.dateFrom;
    }

    const ISO_UTC = String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`;
    const V36_SPACE = String.raw`^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$`;
    const V36_ISO_SEPARATOR = String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$`;

    test('dateTime and dateTimeString columns take Date.toISOString() values with the option', () => {
        for (const cellDataType of ['dateTime', 'dateTimeString']) {
            const dateFrom = dateFromSchema(true, { cellDataType, filterParams: { useIsoSeparator: true } });
            expect(dateFrom.pattern).toBe(ISO_UTC);
            expect(new RegExp(dateFrom.pattern).test(new Date(2020, 9, 10, 10, 10, 10).toISOString())).toBe(true);
            gridsManager.reset();
        }
    });

    test('without the option the schema is as in v36', () => {
        expect(dateFromSchema(false, { cellDataType: 'dateTime' })).toMatchObject({
            pattern: V36_SPACE,
            description: 'Primary date filter value in YYYY-MM-DD HH:mm:ss format',
        });
        gridsManager.reset();
        expect(
            dateFromSchema(false, { cellDataType: 'dateTime', filterParams: { useIsoSeparator: true } }).pattern
        ).toBe(V36_ISO_SEPARATOR);
    });

    test('a date column keeps the v36 pattern with the option', () => {
        expect(dateFromSchema(true, { cellDataType: 'date' }).pattern).toBe(V36_SPACE);
    });
});
