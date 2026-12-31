import { TestGridsManager, asyncSetTimeout, installFilterLayoutMock, uninstallFilterLayoutMock } from 'ag-test-utils';

import type { GridApi, SetFilterHandler } from 'ag-grid-community';
import { ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

import { local, setFilterTreeLeaves } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how the Set Filter keys, buckets and matches `date` and `dateTime` values today, in every test zone. A
 * `date` key is the local day of the value and a `dateTime` key its local wall-clock time to the second, so two
 * instants near midnight land on different days depending on the zone.
 */

/** The local `date` keys of the rows below, sorted. */
const DATE_KEYS: Record<TestTimezone, string[]> = {
    UTC: ['2020-10-10'],
    'America/New_York': ['2020-10-09', '2020-10-10'],
    'Europe/London': ['2020-10-10', '2020-10-11'],
    'Asia/Kolkata': ['2020-10-10', '2020-10-11'],
    'Pacific/Auckland': ['2020-10-10', '2020-10-11'],
    'America/Santiago': ['2020-10-09', '2020-10-10'],
};

/** The rendered tree list leaves of the `date` keys above: year, month, day. */
const DATE_LEAVES: Record<TestTimezone, Record<string, string[]>> = {
    UTC: { '2020/October/10': ['2020-10-10'] },
    'America/New_York': { '2020/October/09': ['2020-10-09'], '2020/October/10': ['2020-10-10'] },
    'Europe/London': { '2020/October/10': ['2020-10-10'], '2020/October/11': ['2020-10-11'] },
    'Asia/Kolkata': { '2020/October/10': ['2020-10-10'], '2020/October/11': ['2020-10-11'] },
    'Pacific/Auckland': { '2020/October/10': ['2020-10-10'], '2020/October/11': ['2020-10-11'] },
    'America/Santiago': { '2020/October/09': ['2020-10-09'], '2020/October/10': ['2020-10-10'] },
};

/** The local `dateTime` keys of the rows below, sorted. Rows 2 to 4 are local times, the same in every zone. */
const DATE_TIME_KEYS: Record<TestTimezone, string[]> = {
    UTC: ['2020-10-10T00:00:00', '2020-10-10T00:30:00', '2020-10-10T12:00:00', '2020-10-10T23:30:00'],
    'America/New_York': [
        '2020-10-09T20:30:00',
        '2020-10-10T00:00:00',
        '2020-10-10T12:00:00',
        '2020-10-10T19:30:00',
        '2020-10-10T23:30:00',
    ],
    'Europe/London': [
        '2020-10-10T00:00:00',
        '2020-10-10T01:30:00',
        '2020-10-10T12:00:00',
        '2020-10-10T23:30:00',
        '2020-10-11T00:30:00',
    ],
    'Asia/Kolkata': [
        '2020-10-10T00:00:00',
        '2020-10-10T06:00:00',
        '2020-10-10T12:00:00',
        '2020-10-10T23:30:00',
        '2020-10-11T05:00:00',
    ],
    'Pacific/Auckland': [
        '2020-10-10T00:00:00',
        '2020-10-10T12:00:00',
        '2020-10-10T13:30:00',
        '2020-10-10T23:30:00',
        '2020-10-11T12:30:00',
    ],
    'America/Santiago': [
        '2020-10-09T21:30:00',
        '2020-10-10T00:00:00',
        '2020-10-10T12:00:00',
        '2020-10-10T20:30:00',
        '2020-10-10T23:30:00',
    ],
};

/** The rendered tree list leaf paths of the `dateTime` keys above: year, month, day, hour, `:mm`, `:ss`. */
const DATE_TIME_LEAVES: Record<TestTimezone, string[]> = {
    UTC: [
        '2020/October/10/00/:00/:00',
        '2020/October/10/00/:30/:00',
        '2020/October/10/12/:00/:00',
        '2020/October/10/23/:30/:00',
    ],
    'America/New_York': [
        '2020/October/09/20/:30/:00',
        '2020/October/10/00/:00/:00',
        '2020/October/10/12/:00/:00',
        '2020/October/10/19/:30/:00',
        '2020/October/10/23/:30/:00',
    ],
    'Europe/London': [
        '2020/October/10/00/:00/:00',
        '2020/October/10/01/:30/:00',
        '2020/October/10/12/:00/:00',
        '2020/October/10/23/:30/:00',
        '2020/October/11/00/:30/:00',
    ],
    'Asia/Kolkata': [
        '2020/October/10/00/:00/:00',
        '2020/October/10/06/:00/:00',
        '2020/October/10/12/:00/:00',
        '2020/October/10/23/:30/:00',
        '2020/October/11/05/:00/:00',
    ],
    'Pacific/Auckland': [
        '2020/October/10/00/:00/:00',
        '2020/October/10/12/:00/:00',
        '2020/October/10/13/:30/:00',
        '2020/October/10/23/:30/:00',
        '2020/October/11/12/:30/:00',
    ],
    'America/Santiago': [
        '2020/October/09/21/:30/:00',
        '2020/October/10/00/:00/:00',
        '2020/October/10/12/:00/:00',
        '2020/October/10/20/:30/:00',
        '2020/October/10/23/:30/:00',
    ],
};

/** The rows the `date` key `2020-10-10` lets through. */
const ROWS_ON_10TH: Record<TestTimezone, number[]> = {
    UTC: [0, 1, 2, 3, 4],
    'America/New_York': [0, 2, 3, 4],
    'Europe/London': [1, 2, 3, 4],
    'Asia/Kolkata': [1, 2, 3, 4],
    'Pacific/Auckland': [1, 2, 3, 4],
    'America/Santiago': [0, 2, 3, 4],
};

/** The rows the `dateTime` key `2020-10-10T23:30:00` lets through. */
const ROWS_AT_2330: Record<TestTimezone, number[]> = {
    UTC: [0, 2],
    'America/New_York': [2],
    'Europe/London': [2],
    'Asia/Kolkata': [2],
    'Pacific/Auckland': [2],
    'America/Santiago': [2],
};

async function rowsPassingSetFilter(api: GridApi, colId: string, values: string[]): Promise<number[]> {
    await api.setColumnFilterModel(colId, { filterType: 'set', values });
    api.onFilterChanged();
    await asyncSetTimeout(0);
    const ids: number[] = [];
    api.forEachNodeAfterFilter((node) => ids.push(node.data.id));
    return ids;
}

describeInTimezones('Set Filter date and dateTime keys', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [SetFilterModule, ClientSideRowModelModule] });
    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock(2000);
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    function createGrid() {
        const instants = [
            new Date('2020-10-10T23:30:00Z'),
            new Date('2020-10-10T00:30:00Z'),
            local(2020, 10, 10, 23, 30),
            local(2020, 10, 10),
            local(2020, 10, 10, 12),
        ];
        return gridsManager.createGridAndWait('setFilterDateKeys', {
            columnDefs: [
                { field: 'id' },
                { field: 'date', cellDataType: 'date', filter: 'agSetColumnFilter', filterParams: { treeList: true } },
                {
                    field: 'dateTime',
                    cellDataType: 'dateTime',
                    filter: 'agSetColumnFilter',
                    filterParams: { treeList: true },
                },
            ],
            rowData: instants.map((instant, id) => ({ id, date: instant, dateTime: instant })),
        });
    }

    test('date keys are the local day and bucket by local year, month and day', async () => {
        const api = await createGrid();
        const handler = api.getColumnFilterHandler('date') as SetFilterHandler;
        expect([...handler.getFilterKeys()].sort()).toEqual(DATE_KEYS[timezone]);
        expect(await setFilterTreeLeaves(api, 'date')).toEqual(DATE_LEAVES[timezone]);
    });

    test('dateTime keys are the local wall-clock time to the second, one leaf each', async () => {
        const api = await createGrid();
        const handler = api.getColumnFilterHandler('dateTime') as SetFilterHandler;
        expect([...handler.getFilterKeys()].sort()).toEqual(DATE_TIME_KEYS[timezone]);
        const leaves = await setFilterTreeLeaves(api, 'dateTime');
        expect(Object.keys(leaves).sort()).toEqual(DATE_TIME_LEAVES[timezone]);
        expect(Object.values(leaves).every((keys) => keys.length === 1)).toBe(true);
    });

    test('selecting a date key lets through every value on that local day', async () => {
        const api = await createGrid();
        expect(await rowsPassingSetFilter(api, 'date', ['2020-10-10'])).toEqual(ROWS_ON_10TH[timezone]);
        // In UTC every value is on the 10th, so selecting that key selects everything and the filter is inactive.
        const model = timezone === 'UTC' ? null : { filterType: 'set', values: ['2020-10-10'] };
        expect(api.getColumnFilterModel('date')).toEqual(model);
    });

    test('selecting a dateTime key lets through only values at that local second', async () => {
        const api = await createGrid();
        expect(await rowsPassingSetFilter(api, 'dateTime', ['2020-10-10T23:30:00'])).toEqual(ROWS_AT_2330[timezone]);
        expect(api.getColumnFilterModel('dateTime')).toEqual({ filterType: 'set', values: ['2020-10-10T23:30:00'] });
    });
});
