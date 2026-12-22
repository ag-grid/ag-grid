import { AdvancedFilterHarness, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, DateFilterModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

import type { DateType } from '../../date-lock-in-utils';
import { DATE_STRINGS, DATE_TYPES, local } from '../../date-lock-in-utils';
import type { TestTimezone } from '../../timezone-test-utils';
import { describeInTimezones } from '../../timezone-test-utils';

/**
 * Locks in how the Advanced Filter's relative date options (today, yesterday, tomorrow) filter date columns today, in
 * every test zone. Days run from local midnight to local midnight of the clock's local date.
 */

const COLUMN_NAMES: Record<DateType, string> = {
    date: 'Date',
    dateTime: 'Date Time',
    dateString: 'Date String',
    dateTimeString: 'Date Time String',
};

/** The `date`/`dateTime` rows on each local day, with the clock at local noon on the 10th. */
const INSTANT_DAYS: Record<TestTimezone, { yesterday: number[]; today: number[]; tomorrow: number[] }> = {
    UTC: { yesterday: [6], today: [0, 1, 2, 3, 4], tomorrow: [5] },
    'America/New_York': { yesterday: [1, 6], today: [0, 2, 3, 4], tomorrow: [5] },
    'Europe/London': { yesterday: [6], today: [1, 2, 3, 4], tomorrow: [0, 5] },
    'Asia/Kolkata': { yesterday: [6], today: [1, 2, 3, 4], tomorrow: [0, 5] },
    'Pacific/Auckland': { yesterday: [6], today: [1, 2, 3, 4], tomorrow: [0, 5] },
    'America/Santiago': { yesterday: [1, 6], today: [0, 2, 3, 4], tomorrow: [5] },
};

/** The rows `today` lets through with the clock at 2020-10-10T23:30Z, already the 11th east of UTC. */
const TODAY_AT_2330Z: Record<TestTimezone, { instants: number[]; strings: number[] }> = {
    UTC: { instants: [0, 1, 2, 3, 4], strings: [0, 1, 2, 3, 4, 5, 6, 7] },
    'America/New_York': { instants: [0, 2, 3, 4], strings: [0, 1, 2, 3, 4, 5, 6, 7] },
    'Europe/London': { instants: [0, 5], strings: [8] },
    'Asia/Kolkata': { instants: [0, 5], strings: [8] },
    'Pacific/Auckland': { instants: [0, 5], strings: [8] },
    'America/Santiago': { instants: [0, 2, 3, 4], strings: [0, 1, 2, 3, 4, 5, 6, 7] },
};

const STRING_DAYS = { yesterday: [9], today: [0, 1, 2, 3, 4, 5, 6, 7], tomorrow: [8] };

describeInTimezones('Advanced Filter relative date options', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, DateFilterModule, AdvancedFilterModule, ClientSideRowModelModule],
    });
    afterEach(() => {
        vi.useRealTimers();
        gridsManager.reset();
    });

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
        return gridsManager.createGridAndWait('advancedFilterRelativeDates', {
            columnDefs: [
                { field: 'id' },
                ...DATE_TYPES.map((type) => ({
                    field: type,
                    cellDataType: type,
                    filter: 'agDateColumnFilter',
                    filterParams: { filterOptions: ['equals', 'today', 'yesterday', 'tomorrow'] },
                })),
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

    async function rowsPassing(api: GridApi, type: DateType, option: string): Promise<number[]> {
        api.setAdvancedFilterModel({ filterType: type, colId: type, type: option } as any);
        api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(api.getAdvancedFilterModel()).toEqual({ filterType: type, colId: type, type: option });
        expect(AdvancedFilterHarness.get(api).value).toBe(`[${COLUMN_NAMES[type]}] is ${option}`);
        const rows: number[] = [];
        api.forEachNodeAfterFilter((node) => rows.push(node.data.id));
        return rows;
    }

    test.each(DATE_TYPES)('%s: yesterday, today and tomorrow run between local midnights', async (type) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(local(2020, 10, 10, 12));
        const api = await createGrid();
        const expected = type === 'date' || type === 'dateTime' ? INSTANT_DAYS[timezone] : STRING_DAYS;
        for (const option of ['yesterday', 'today', 'tomorrow'] as const) {
            expect(await rowsPassing(api, type, option)).toEqual(expected[option]);
        }
    });

    test.each(DATE_TYPES)('%s: today is the local date of the clock', async (type) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2020-10-10T23:30:00Z'));
        const api = await createGrid();
        const { instants, strings } = TODAY_AT_2330Z[timezone];
        expect(await rowsPassing(api, type, 'today')).toEqual(
            type === 'date' || type === 'dateTime' ? instants : strings
        );
    });
});
