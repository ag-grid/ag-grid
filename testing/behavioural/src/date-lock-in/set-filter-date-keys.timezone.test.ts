import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';
import { local } from './date-lock-in-utils';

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

/** The tree list leaves of the `date` keys above: year, month, day. */
const DATE_LEAVES: Record<TestTimezone, Record<string, string[]>> = {
    UTC: { '2020/10/10': ['2020-10-10'] },
    'America/New_York': { '2020/10/09': ['2020-10-09'], '2020/10/10': ['2020-10-10'] },
    'Europe/London': { '2020/10/10': ['2020-10-10'], '2020/10/11': ['2020-10-11'] },
    'Asia/Kolkata': { '2020/10/10': ['2020-10-10'], '2020/10/11': ['2020-10-11'] },
    'Pacific/Auckland': { '2020/10/10': ['2020-10-10'], '2020/10/11': ['2020-10-11'] },
    'America/Santiago': { '2020/10/09': ['2020-10-09'], '2020/10/10': ['2020-10-10'] },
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

/** The tree list leaf paths of the `dateTime` keys above: year, month, day, hour, `:mm`, `:ss`. */
const DATE_TIME_LEAVES: Record<TestTimezone, string[]> = {
    UTC: ['2020/10/10/00/:00/:00', '2020/10/10/00/:30/:00', '2020/10/10/12/:00/:00', '2020/10/10/23/:30/:00'],
    'America/New_York': [
        '2020/10/09/20/:30/:00',
        '2020/10/10/00/:00/:00',
        '2020/10/10/12/:00/:00',
        '2020/10/10/19/:30/:00',
        '2020/10/10/23/:30/:00',
    ],
    'Europe/London': [
        '2020/10/10/00/:00/:00',
        '2020/10/10/01/:30/:00',
        '2020/10/10/12/:00/:00',
        '2020/10/10/23/:30/:00',
        '2020/10/11/00/:30/:00',
    ],
    'Asia/Kolkata': [
        '2020/10/10/00/:00/:00',
        '2020/10/10/06/:00/:00',
        '2020/10/10/12/:00/:00',
        '2020/10/10/23/:30/:00',
        '2020/10/11/05/:00/:00',
    ],
    'Pacific/Auckland': [
        '2020/10/10/00/:00/:00',
        '2020/10/10/12/:00/:00',
        '2020/10/10/13/:30/:00',
        '2020/10/10/23/:30/:00',
        '2020/10/11/12/:30/:00',
    ],
    'America/Santiago': [
        '2020/10/09/21/:30/:00',
        '2020/10/10/00/:00/:00',
        '2020/10/10/12/:00/:00',
        '2020/10/10/20/:30/:00',
        '2020/10/10/23/:30/:00',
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

/** Each tree list leaf, as its `/`-joined path, mapped to the keys under it. */
function treeLeaves(api: GridApi, colId: string): Record<string, (string | null)[]> {
    const handler: any = api.getColumnFilterHandler(colId);
    const leaves: Record<string, (string | null)[]> = {};
    const walk = (items: Map<any, any>, path: string[]) => {
        for (const item of items.values()) {
            const itemPath = [...path, String(item.treeKey)];
            if (item.children) {
                walk(item.children, itemPath);
            } else {
                leaves[itemPath.join('/')] = item.keys;
            }
        }
    };
    walk(handler.createDisplayValueTree(handler.getFilterKeys()), []);
    return leaves;
}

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
                { field: 'date', cellDataType: 'date', filter: 'agSetColumnFilter' },
                { field: 'dateTime', cellDataType: 'dateTime', filter: 'agSetColumnFilter' },
            ],
            rowData: instants.map((instant, id) => ({ id, date: instant, dateTime: instant })),
        });
    }

    test('date keys are the local day and bucket by local year, month and day', async () => {
        const api = await createGrid();
        const handler: any = api.getColumnFilterHandler('date');
        expect([...handler.getFilterKeys()].sort()).toEqual(DATE_KEYS[timezone]);
        // current behaviour: the month level is not zero-padded but the day level is (`2020/3/08` for March).
        expect(treeLeaves(api, 'date')).toEqual(DATE_LEAVES[timezone]);
        const formatter = handler.params.filterParams.treeListFormatter;
        expect([formatter('2020', 0), formatter('10', 1), formatter('10', 2)]).toEqual(['2020', 'October', '10']);
    });

    test('dateTime keys are the local wall-clock time to the second, one leaf each', async () => {
        const api = await createGrid();
        const handler: any = api.getColumnFilterHandler('dateTime');
        expect([...handler.getFilterKeys()].sort()).toEqual(DATE_TIME_KEYS[timezone]);
        const leaves = treeLeaves(api, 'dateTime');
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
