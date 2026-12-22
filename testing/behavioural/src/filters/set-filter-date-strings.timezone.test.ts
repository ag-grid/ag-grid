import { TestGridsManager, asyncSetTimeout, installFilterLayoutMock, uninstallFilterLayoutMock } from 'ag-test-utils';

import type { GridApi, SetFilterHandler } from 'ag-grid-community';
import { ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DST_TIMES, setFilterTreeLeaves } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how the Set Filter keys, buckets and matches `dateString` and `dateTimeString` values today, in every test
 * zone. Keys are the raw strings; only the tree list parses them, as local wall-clock time.
 */

const STRINGS = Object.values(DATE_STRINGS);

/** The 7 strings of `DATE_STRINGS` with a time of day. */
const TIME_STRINGS = STRINGS.filter((value) => value !== DATE_STRINGS.dateOnly);

/** The rendered tree list leaves of each zone's DST strings in a `dateString` column. */
const DST_DATE_LEAVES: Record<TestTimezone, Record<string, string[]>> = {
    UTC: {},
    'Asia/Kolkata': {},
    'America/New_York': { '2020/March/08': ['2020-03-08T02:30:00'], '2020/November/01': ['2020-11-01T01:30:00'] },
    'Europe/London': { '2020/March/29': ['2020-03-29T01:30:00'], '2020/October/25': ['2020-10-25T01:30:00'] },
    'Pacific/Auckland': { '2020/September/27': ['2020-09-27T02:30:00'], '2020/April/05': ['2020-04-05T02:30:00'] },
    'America/Santiago': { '2020/September/06': ['2020-09-06T00:30:00'], '2020/April/04': ['2020-04-04T23:30:00'] },
};

/**
 * The rendered tree list leaves of each zone's DST strings in a `dateTimeString` column.
 * current behaviour: the gap time is bucketed an hour later than its key reads, as parsing moves it past the gap.
 */
const DST_DATE_TIME_LEAVES: Record<TestTimezone, Record<string, string[]>> = {
    UTC: {},
    'Asia/Kolkata': {},
    'America/New_York': {
        '2020/March/08/03/:30/:00': ['2020-03-08T02:30:00'],
        '2020/November/01/01/:30/:00': ['2020-11-01T01:30:00'],
    },
    'Europe/London': {
        '2020/March/29/02/:30/:00': ['2020-03-29T01:30:00'],
        '2020/October/25/01/:30/:00': ['2020-10-25T01:30:00'],
    },
    'Pacific/Auckland': {
        '2020/September/27/03/:30/:00': ['2020-09-27T02:30:00'],
        '2020/April/05/02/:30/:00': ['2020-04-05T02:30:00'],
    },
    'America/Santiago': {
        '2020/September/06/01/:30/:00': ['2020-09-06T00:30:00'],
        '2020/April/04/23/:30/:00': ['2020-04-04T23:30:00'],
    },
};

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
    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock(2000);
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    const dstStrings = Object.values(DST_TIMES[timezone] ?? {});

    function createGrid() {
        return gridsManager.createGridAndWait('setFilterDateStrings', {
            columnDefs: [
                { field: 'id' },
                {
                    field: 'dateString',
                    cellDataType: 'dateString',
                    filter: 'agSetColumnFilter',
                    filterParams: { treeList: true },
                },
                {
                    field: 'dateTimeString',
                    cellDataType: 'dateTimeString',
                    filter: 'agSetColumnFilter',
                    filterParams: { treeList: true },
                },
            ],
            rowData: [...STRINGS, ...dstStrings].map((value, id) => ({ id, dateString: value, dateTimeString: value })),
        });
    }

    test.each(['dateString', 'dateTimeString'])('%s keys are the raw strings, in data order', async (colId) => {
        const api = await createGrid();
        const handler = api.getColumnFilterHandler(colId) as SetFilterHandler;
        // current behaviour: equal instants and wall-clock times written differently stay separate keys.
        expect(handler.getFilterKeys()).toEqual([...STRINGS, ...dstStrings]);
    });

    test('dateString buckets by the local date, dropping the time, Z and offset', async () => {
        const api = await createGrid();
        expect(await setFilterTreeLeaves(api, 'dateString')).toEqual({
            '2020/October/10': [...STRINGS].sort(),
            ...DST_DATE_LEAVES[timezone],
        });
    });

    test('dateTimeString buckets by the local wall-clock time, dropping the Z, offset and milliseconds', async () => {
        const api = await createGrid();
        expect(await setFilterTreeLeaves(api, 'dateTimeString')).toEqual({
            '2020/October/10/00/:00/:00': [DATE_STRINGS.dateOnly],
            '2020/October/10/23/:30/:00': [...TIME_STRINGS].sort(),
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
