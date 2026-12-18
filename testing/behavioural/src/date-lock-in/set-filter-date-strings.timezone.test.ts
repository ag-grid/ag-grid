import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';
import { DATE_STRINGS, DST_TIMES } from './date-lock-in-utils';

/**
 * Locks in how the Set Filter keys, buckets and matches `dateString` and `dateTimeString` values today, in every test
 * zone. Keys are the raw strings; only the tree list parses them, as local wall-clock time.
 */

const STRINGS = Object.values(DATE_STRINGS);

/** The 7 strings of `DATE_STRINGS` with a time of day. */
const TIME_STRINGS = STRINGS.filter((value) => value !== DATE_STRINGS.dateOnly);

/** The tree list leaves of each zone's DST strings in a `dateString` column. */
const DST_DATE_LEAVES: Record<TestTimezone, Record<string, string[]>> = {
    UTC: {},
    'Asia/Kolkata': {},
    'America/New_York': { '2020/3/08': ['2020-03-08T02:30:00'], '2020/11/01': ['2020-11-01T01:30:00'] },
    'Europe/London': { '2020/3/29': ['2020-03-29T01:30:00'], '2020/10/25': ['2020-10-25T01:30:00'] },
    'Pacific/Auckland': { '2020/9/27': ['2020-09-27T02:30:00'], '2020/4/05': ['2020-04-05T02:30:00'] },
    'America/Santiago': { '2020/9/06': ['2020-09-06T00:30:00'], '2020/4/04': ['2020-04-04T23:30:00'] },
};

/**
 * The tree list leaves of each zone's DST strings in a `dateTimeString` column.
 * current behaviour: the gap time is bucketed an hour later than its key reads, as parsing moves it past the gap.
 */
const DST_DATE_TIME_LEAVES: Record<TestTimezone, Record<string, string[]>> = {
    UTC: {},
    'Asia/Kolkata': {},
    'America/New_York': {
        '2020/3/08/03/:30/:00': ['2020-03-08T02:30:00'],
        '2020/11/01/01/:30/:00': ['2020-11-01T01:30:00'],
    },
    'Europe/London': {
        '2020/3/29/02/:30/:00': ['2020-03-29T01:30:00'],
        '2020/10/25/01/:30/:00': ['2020-10-25T01:30:00'],
    },
    'Pacific/Auckland': {
        '2020/9/27/03/:30/:00': ['2020-09-27T02:30:00'],
        '2020/4/05/02/:30/:00': ['2020-04-05T02:30:00'],
    },
    'America/Santiago': {
        '2020/9/06/01/:30/:00': ['2020-09-06T00:30:00'],
        '2020/4/04/23/:30/:00': ['2020-04-04T23:30:00'],
    },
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

describeInTimezones('Set Filter dateString and dateTimeString keys', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [SetFilterModule, ClientSideRowModelModule] });
    afterEach(() => gridsManager.reset());

    const dstStrings = Object.values(DST_TIMES[timezone] ?? {});

    function createGrid() {
        return gridsManager.createGridAndWait('setFilterDateStrings', {
            columnDefs: [
                { field: 'id' },
                { field: 'dateString', cellDataType: 'dateString', filter: 'agSetColumnFilter' },
                { field: 'dateTimeString', cellDataType: 'dateTimeString', filter: 'agSetColumnFilter' },
            ],
            rowData: [...STRINGS, ...dstStrings].map((value, id) => ({ id, dateString: value, dateTimeString: value })),
        });
    }

    test.each(['dateString', 'dateTimeString'])('%s keys are the raw strings, in data order', async (colId) => {
        const api = await createGrid();
        const handler: any = api.getColumnFilterHandler(colId);
        // current behaviour: equal instants and wall-clock times written differently stay separate keys.
        expect(handler.getFilterKeys()).toEqual([...STRINGS, ...dstStrings]);
    });

    test('dateString buckets by the local date, dropping the time, Z and offset', async () => {
        const api = await createGrid();
        expect(treeLeaves(api, 'dateString')).toEqual({ '2020/10/10': STRINGS, ...DST_DATE_LEAVES[timezone] });
        const formatter = (api.getColumnFilterHandler('dateString') as any).params.filterParams.treeListFormatter;
        expect([formatter('2020', 0), formatter('3', 1), formatter('08', 2)]).toEqual(['2020', 'March', '08']);
    });

    test('dateTimeString buckets by the local wall-clock time, dropping the Z, offset and milliseconds', async () => {
        const api = await createGrid();
        expect(treeLeaves(api, 'dateTimeString')).toEqual({
            '2020/10/10/00/:00/:00': [DATE_STRINGS.dateOnly],
            '2020/10/10/23/:30/:00': TIME_STRINGS,
            ...DST_DATE_TIME_LEAVES[timezone],
        });
    });

    test.each(['dateString', 'dateTimeString'])('%s matches only the exact string selected', async (colId) => {
        const api = await createGrid();
        // current behaviour: the other strings in the same tree leaf (rows 2 to 7) do not pass.
        expect(await rowsPassingSetFilter(api, colId, [DATE_STRINGS.noOffset])).toEqual([1]);
        expect(api.getColumnFilterModel(colId)).toEqual({ filterType: 'set', values: [DATE_STRINGS.noOffset] });
    });
});
