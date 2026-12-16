import { getByTestId, waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, DateFilterModel, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    GridStateModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';

import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';
import {
    LOCAL_10_10_10,
    UTC_10_10_10,
    buildRows,
    displayedIds,
    idsWhere,
    isLocal_2020_10_10,
    toLocalMidnight,
    toLocalString,
} from './date-filter-timezone-test-utils';
import type { Row } from './date-filter-timezone-test-utils';

/**
 * AG-17194 (the Date Filter model a datetime filter produces) and AG-16444 (reading it back), both behind
 * `enableTimezoneConversion`. Every test runs west of UTC, east of UTC and in UTC. The Advanced Filter and AI Toolkit
 * cases are in `date-filter-advanced.timezone.test.ts`.
 */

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

    describe.each([
        ['inferred dateTimeString', { cellDataType: undefined }, (when: Date) => toLocalString(when)],
        [
            'custom type extending dateTime',
            { cellDataType: 'instant' },
            (when: Date) => when,
            { dataTypeDefinitions: { instant: { baseDataType: 'dateTime', extendsDataType: 'dateTime' } } },
        ],
        [
            'custom type extending dateTimeString',
            { cellDataType: 'instantString' },
            (when: Date) => toLocalString(when),
            {
                dataTypeDefinitions: {
                    instantString: { baseDataType: 'dateTimeString', extendsDataType: 'dateTimeString' },
                },
            },
        ],
    ] as [string, ColDef<Row>, (when: Date) => unknown, GridOptions<Row>?][])(
        '%s column',
        (_, colDef, toCell, extra = {}) => {
            const create = () =>
                createGrid(true, colDef, {
                    rowData: buildRows().map((row) => ({ ...row, when: toCell(row.when) as Date })),
                    ...extra,
                });

            test('popup input gives Date.toISOString()', async () => {
                const { api } = await create();
                // The picker of a custom type has no time, as in v36: it takes its time flag from `cellDataType`.
                const custom = colDef.cellDataType !== undefined;
                await typeIntoPopup(api, [custom ? '2020-10-10' : '2020-10-10T10:10:10']);
                const expected = custom ? new Date(2020, 9, 10) : LOCAL_10_10_10();
                await waitFor(() => expect(whenModel(api)?.dateFrom).toBe(expected.toISOString()));
            });

            test('a Z model value is that instant', async () => {
                const { api, rows } = await create();
                api.setFilterModel({
                    when: { filterType: 'date', type: 'equals', dateFrom: '2020-10-10T10:10:10Z' },
                });
                expect(displayedIds(api)).toEqual(idsWhere(rows, (t) => t === UTC_10_10_10));
            });
        }
    );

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
