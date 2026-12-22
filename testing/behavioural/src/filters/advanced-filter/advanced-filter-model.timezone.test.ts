import { AdvancedFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { AdvancedFilterModel, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, local } from '../../date-lock-in-utils';
import type { TestTimezone } from '../../timezone-test-utils';
import { describeInTimezones } from '../../timezone-test-utils';

/**
 * Locks in how the Advanced Filter reads and writes date models set through `api.setAdvancedFilterModel` today, in
 * every test zone. The model's `filter` is read as local wall-clock time (a `Z` or offset is dropped) and written back
 * as local `yyyy-MM-ddTHH:mm:ss`, or `yyyy-MM-dd` for a `date`/`dateString` filter at midnight. Comparisons are on the
 * exact instant.
 */

/** Rows whose `date`/`dateTime` value is after local midnight of the 10th. */
const AFTER_MIDNIGHT: Record<TestTimezone, number[]> = {
    UTC: [0, 1, 2, 3, 5],
    'America/New_York': [0, 2, 3, 5],
    'Europe/London': [0, 1, 2, 3, 5],
    'Asia/Kolkata': [0, 1, 2, 3, 5],
    'Pacific/Auckland': [0, 1, 2, 3, 5],
    'America/Santiago': [0, 2, 3, 5],
};

/** Rows whose `date`/`dateTime` value is before local midnight of the 10th. */
const BEFORE_MIDNIGHT: Record<TestTimezone, number[]> = {
    UTC: [6],
    'America/New_York': [1, 6],
    'Europe/London': [6],
    'Asia/Kolkata': [6],
    'Pacific/Auckland': [6],
    'America/Santiago': [1, 6],
};

/** Rows whose `dateTime` value is exactly local 2020-10-10 23:30. */
const AT_2330: Record<TestTimezone, number[]> = {
    UTC: [0, 2],
    'America/New_York': [2],
    'Europe/London': [2],
    'Asia/Kolkata': [2],
    'Pacific/Auckland': [2],
    'America/Santiago': [2],
};

/** Rows whose `dateTime` value is after local 2020-10-10 23:30. */
const AFTER_2330: Record<TestTimezone, number[]> = {
    UTC: [3, 5],
    'America/New_York': [3, 5],
    'Europe/London': [0, 3, 5],
    'Asia/Kolkata': [0, 3, 5],
    'Pacific/Auckland': [0, 3, 5],
    'America/Santiago': [3, 5],
};

/** Rows whose `dateTime` value is before local 2020-10-10 23:30. */
const BEFORE_2330: Record<TestTimezone, number[]> = {
    UTC: [1, 4, 6],
    'America/New_York': [0, 1, 4, 6],
    'Europe/London': [1, 4, 6],
    'Asia/Kolkata': [1, 4, 6],
    'Pacific/Auckland': [1, 4, 6],
    'America/Santiago': [0, 1, 4, 6],
};

describeInTimezones('Advanced Filter date models', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, DateFilterModule, AdvancedFilterModule, ClientSideRowModelModule],
    });
    afterEach(() => gridsManager.reset());

    function createGrid() {
        const instants = [
            new Date('2020-10-10T23:30:00Z'),
            new Date('2020-10-10T00:30:00Z'),
            local(2020, 10, 10, 23, 30),
            local(2020, 10, 10, 23, 30, 15),
            local(2020, 10, 10),
            local(2020, 10, 11),
            local(2020, 10, 9, 23, 59, 59),
        ];
        const strings = [...Object.values(DATE_STRINGS), '2020-10-11', '2020-10-09T23:59:59'];
        return gridsManager.createGridAndWait('advancedFilterDateModels', {
            columnDefs: [
                { field: 'id' },
                ...DATE_TYPES.map((type) => ({ field: type, cellDataType: type, filter: 'agDateColumnFilter' })),
            ],
            rowData: strings.map((value, id) => ({
                id,
                date: instants[id] ?? null,
                dateTime: instants[id] ?? null,
                dateString: value,
                dateTimeString: value,
            })),
            enableAdvancedFilter: true,
        });
    }

    /** Sets the model, then reads back the rows passing, the model and the expression text. */
    async function apply(api: GridApi, model: AdvancedFilterModel) {
        api.setAdvancedFilterModel(model);
        api.onFilterChanged();
        await asyncSetTimeout(0);
        const rows: number[] = [];
        api.forEachNodeAfterFilter((node) => rows.push(node.data.id));
        return { rows, model: api.getAdvancedFilterModel(), text: AdvancedFilterHarness.get(api).value };
    }

    test.each([
        ['date', 'Date', AT_2330[timezone], [4], [3]],
        ['dateString', 'Date String', [1, 2, 3, 4, 5, 6, 7], [0], []],
    ] as const)(
        '%s equals keeps the time a filter has and matches that exact local time',
        async (type, columnName, rows2330, atMidnight, at233015) => {
            const api = await createGrid();
            const expected: [string, string, readonly number[]][] = [
                ['2020-10-10', '2020-10-10', atMidnight],
                ['2020-10-10T00:00:00', '2020-10-10', atMidnight],
                ['2020-10-10T23:30:00', '2020-10-10T23:30:00', rows2330],
                ['2020-10-10 23:30:00', '2020-10-10T23:30:00', rows2330],
                // current behaviour: the `Z` and the offset are dropped, and the time read as local.
                ['2020-10-10T23:30:00Z', '2020-10-10T23:30:00', rows2330],
                ['2020-10-10T23:30:00+05:00', '2020-10-10T23:30:00', rows2330],
                ['2020-10-10T23:30:15', '2020-10-10T23:30:15', at233015],
            ];
            for (const [filter, written, rows] of expected) {
                expect(await apply(api, { filterType: type, colId: type, type: 'equals', filter })).toEqual({
                    rows,
                    model: { filterType: type, colId: type, type: 'equals', filter: written },
                    text: `[${columnName}] = "${written}"`,
                });
            }
        }
    );

    test.each([
        ['date', 'Date', [...AT_2330[timezone], 3]],
        ['dateString', 'Date String', [1, 2, 3, 4, 5, 6, 7]],
    ] as const)('%s inRange keeps the time of two bounds on the same day', async (type, columnName, rows) => {
        const api = await createGrid();
        const model = {
            filterType: type,
            colId: type,
            type: 'inRange',
            filter: '2020-10-10T23:00:00',
            filterTo: '2020-10-10T23:45:00',
        } as const;
        expect(await apply(api, model)).toEqual({
            rows,
            model,
            text: `[${columnName}] is between ("2020-10-10T23:00:00", "2020-10-10T23:45:00")`,
        });
    });

    test('a dateString model set on a date column is read without a date-string formatter', async () => {
        const api = await createGrid();
        const model = { filterType: 'dateString', colId: 'date', type: 'equals', filter: '2020-10-10' } as const;
        await expect(apply(api, model)).resolves.toBeDefined();
    });

    test('dateTime equals is written with a T and matches the exact local instant', async () => {
        const api = await createGrid();
        const expected: [string, string, number[]][] = [
            ['2020-10-10', '2020-10-10T00:00:00', [4]],
            ['2020-10-10T23:30:00', '2020-10-10T23:30:00', AT_2330[timezone]],
            ['2020-10-10 23:30:00', '2020-10-10T23:30:00', AT_2330[timezone]],
            // current behaviour: the `Z` and the offset are dropped, and the time read as local.
            ['2020-10-10T23:30:00Z', '2020-10-10T23:30:00', AT_2330[timezone]],
            ['2020-10-10T23:30:00+05:00', '2020-10-10T23:30:00', AT_2330[timezone]],
            ['2020-10-10T23:30:15', '2020-10-10T23:30:15', [3]],
        ];
        for (const [filter, written, rows] of expected) {
            expect(await apply(api, { filterType: 'dateTime', colId: 'dateTime', type: 'equals', filter })).toEqual({
                rows,
                model: { filterType: 'dateTime', colId: 'dateTime', type: 'equals', filter: written },
                text: `[Date Time] = "${written}"`,
            });
        }
    });

    test('dateTimeString equals is written with a T and matches strings at that local wall-clock time', async () => {
        const api = await createGrid();
        const expected: [string, string, number[]][] = [
            ['2020-10-10', '2020-10-10T00:00:00', [0]],
            // current behaviour: every string at 23:30 passes, whatever its `Z` or offset.
            ['2020-10-10T23:30:00', '2020-10-10T23:30:00', [1, 2, 3, 4, 5, 6, 7]],
            ['2020-10-10 23:30:00', '2020-10-10T23:30:00', [1, 2, 3, 4, 5, 6, 7]],
            ['2020-10-10T23:30:00Z', '2020-10-10T23:30:00', [1, 2, 3, 4, 5, 6, 7]],
            ['2020-10-10T23:30:00+05:00', '2020-10-10T23:30:00', [1, 2, 3, 4, 5, 6, 7]],
            ['2020-10-10T23:30:15', '2020-10-10T23:30:15', []],
        ];
        for (const [filter, written, rows] of expected) {
            const model = { filterType: 'dateTimeString', colId: 'dateTimeString', type: 'equals', filter } as const;
            expect(await apply(api, model)).toEqual({
                rows,
                model: { ...model, filter: written },
                text: `[Date Time String] = "${written}"`,
            });
        }
    });

    /** The rows passing `greaterThan` and `lessThan` the given filter. */
    async function compare(api: GridApi, type: string, filter: string) {
        const greater = await apply(api, { filterType: type, colId: type, type: 'greaterThan', filter } as any);
        const less = await apply(api, { filterType: type, colId: type, type: 'lessThan', filter } as any);
        return [greater.rows, less.rows];
    }

    test.each(['date', 'dateTime'] as const)(
        '%s greaterThan and lessThan compare with the local instant',
        async (type) => {
            const api = await createGrid();
            expect(await compare(api, type, '2020-10-10')).toEqual([
                AFTER_MIDNIGHT[timezone],
                BEFORE_MIDNIGHT[timezone],
            ]);
            // current behaviour: the `Z` is dropped, so this is local 23:30, not 23:30 UTC.
            expect(await compare(api, type, '2020-10-10T23:30:00Z')).toEqual([
                AFTER_2330[timezone],
                BEFORE_2330[timezone],
            ]);
        }
    );

    test.each(['dateString', 'dateTimeString'] as const)('%s greaterThan and lessThan', async (type) => {
        const api = await createGrid();
        expect(await compare(api, type, '2020-10-10')).toEqual([[1, 2, 3, 4, 5, 6, 7, 8], [9]]);
        expect(await compare(api, type, '2020-10-10T23:30:00')).toEqual([[8], [0, 9]]);
    });
});
