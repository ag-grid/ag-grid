import {
    ColumnFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { GridApi, KeyCreatorParams, SetFilterHandler } from 'ag-grid-community';
import { ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { RowGroupingModule, ServerSideRowModelModule, SetFilterModule } from 'ag-grid-enterprise';

import {
    DATE_STRINGS,
    DST_TIMES,
    LOCAL_TIME_INSTANTS,
    SAME_INSTANT_STRINGS,
    setFilterTreeLeaves,
} from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in how the Set Filter keys, buckets and matches `dateString` and `dateTimeString` values today, in every test
 * zone. A `dateString` key is the day as written and a `dateTimeString` key the UTC instant; the tree list buckets each
 * key by the local wall-clock time of its first string.
 */

const STRINGS = Object.values(DATE_STRINGS);

/** Each zone's DST strings, gap then overlap: the instant `dateTimeString` keys it by, and its tree list leaf. */
const DST_KEYS: Record<TestTimezone, { instant: string; day: string; time: string }[]> = {
    UTC: [],
    'Asia/Kolkata': [],
    'America/New_York': [
        { instant: '2020-03-08T07:30:00.000Z', day: '2020/March/08', time: '03/:30/:00' },
        { instant: '2020-11-01T05:30:00.000Z', day: '2020/November/01', time: '01/:30/:00' },
    ],
    'Europe/London': [
        { instant: '2020-03-29T01:30:00.000Z', day: '2020/March/29', time: '02/:30/:00' },
        { instant: '2020-10-25T00:30:00.000Z', day: '2020/October/25', time: '01/:30/:00' },
    ],
    'Pacific/Auckland': [
        { instant: '2020-09-26T14:30:00.000Z', day: '2020/September/27', time: '03/:30/:00' },
        { instant: '2020-04-04T13:30:00.000Z', day: '2020/April/05', time: '02/:30/:00' },
    ],
    'America/Santiago': [
        { instant: '2020-09-06T04:30:00.000Z', day: '2020/September/06', time: '01/:30/:00' },
        { instant: '2020-04-05T02:30:00.000Z', day: '2020/April/04', time: '23/:30/:00' },
    ],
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

    const localInstants = LOCAL_TIME_INSTANTS[timezone];
    const dateKeys = ['2020-10-10', ...dstStrings.map((value) => value.slice(0, 10))];
    /** The keys of the strings with a time of day; only in UTC is the string without an offset the same instant as the `Z` one. */
    const timeKeys = [
        ...new Set([
            localInstants[DATE_STRINGS.noOffset],
            '2020-10-10T23:30:00.000Z',
            '2020-10-10T23:30:00.123Z',
            '2020-10-10T18:30:00.000Z',
            '2020-10-11T06:30:00.000Z',
        ]),
    ];

    test('dateString keys are the days as written, in data order', async () => {
        const api = await createGrid();
        const handler = api.getColumnFilterHandler('dateString') as SetFilterHandler;
        expect(handler.getFilterKeys()).toEqual(dateKeys);
    });

    test('dateTimeString keys are the instants, in data order', async () => {
        const api = await createGrid();
        const handler = api.getColumnFilterHandler('dateTimeString') as SetFilterHandler;
        expect(handler.getFilterKeys()).toEqual([
            localInstants['2020-10-10T00:00:00'],
            ...timeKeys,
            ...DST_KEYS[timezone].map(({ instant }) => instant),
        ]);
    });

    test('dateString buckets by the local date, dropping the time, Z and offset', async () => {
        const api = await createGrid();
        expect(await setFilterTreeLeaves(api, 'dateString')).toEqual({
            '2020/October/10': ['2020-10-10'],
            ...Object.fromEntries(DST_KEYS[timezone].map(({ day }, index) => [day, [dateKeys[index + 1]]])),
        });
    });

    test("dateTimeString buckets by the wall-clock time of a key's first string, dropping its Z, offset and milliseconds", async () => {
        const api = await createGrid();
        expect(await setFilterTreeLeaves(api, 'dateTimeString')).toEqual({
            '2020/October/10/00/:00/:00': [localInstants['2020-10-10T00:00:00']],
            '2020/October/10/23/:30/:00': [...timeKeys].sort(),
            // current behaviour: the gap time is bucketed an hour later than written, as parsing moves it past the gap
            ...Object.fromEntries(DST_KEYS[timezone].map(({ instant, day, time }) => [`${day}/${time}`, [instant]])),
        });
    });

    test('a key matches every string of its day or instant, and a raw string matches none', async () => {
        const api = await createGrid();
        expect(await rowsPassingSetFilter(api, 'dateString', ['2020-10-10'])).toEqual(STRINGS.map((_, id) => id));
        await api.setColumnFilterModel('dateString', null);

        expect(await rowsPassingSetFilter(api, 'dateTimeString', ['2020-10-10T18:30:00.000Z'])).toEqual([5, 7]);
        expect(await rowsPassingSetFilter(api, 'dateTimeString', [localInstants[DATE_STRINGS.noOffset]])).toEqual(
            timezone === 'UTC' ? [1, 2, 3] : [1, 2]
        );
        expect(await rowsPassingSetFilter(api, 'dateTimeString', [DATE_STRINGS.positiveOffset])).toEqual([]);
    });
});

describe('Set Filter dateTimeString keys', () => {
    const gridsManager = new TestGridsManager({
        modules: [SetFilterModule, ClientSideRowModelModule, RowGroupingModule, ServerSideRowModelModule],
    });
    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock(2000);
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('one list entry holds the strings of one instant, shown as the first', async () => {
        const api = await gridsManager.createGridAndWait('list', {
            columnDefs: [
                {
                    field: 'when',
                    cellDataType: 'dateTimeString',
                    filter: 'agSetColumnFilter',
                    filterParams: { treeList: false },
                },
            ],
            rowData: SAME_INSTANT_STRINGS.map((when) => ({ when })),
        });

        const filter = await ColumnFilterHarness.open(api, 'when');
        expect(filter.setFilterItemLabels()).toEqual(['(Select All)', DATE_STRINGS.utc]);
    });

    test('a group column tree list groups by the row group key', async () => {
        const api = await gridsManager.createGridAndWait('group', {
            columnDefs: [{ field: 'when', cellDataType: 'dateTimeString', rowGroup: true }, { field: 'name' }],
            autoGroupColumnDef: {
                field: 'name',
                filter: 'agSetColumnFilter',
                filterParams: { treeList: true, keyCreator: ({ value }: KeyCreatorParams) => value.join('#') },
            },
            rowData: SAME_INSTANT_STRINGS.slice(0, 3).map((when, index) => ({ when, name: `n${index}` })),
        });

        expect(await setFilterTreeLeaves(api, 'ag-Grid-AutoColumn')).toEqual({
            '2020-10-10T23:30:00.000Z/n0': ['2020-10-10T23:30:00.000Z#n0'],
            '2020-10-10T23:30:00.000Z/n1': ['2020-10-10T23:30:00.000Z#n1'],
            '2020-10-10T23:30:00.000Z/n2': ['2020-10-10T23:30:00.000Z#n2'],
        });
    });

    test('the server-side row model keeps the strings provided as keys', async () => {
        const values = [DATE_STRINGS.utc, DATE_STRINGS.positiveOffset];
        const api = await gridsManager.createGridAndWait('serverSide', {
            columnDefs: [
                {
                    field: 'when',
                    cellDataType: 'dateTimeString',
                    filter: 'agSetColumnFilter',
                    filterParams: { values },
                },
            ],
            rowModelType: 'serverSide',
            serverSideDatasource: { getRows: (params) => params.success({ rowData: [], rowCount: 0 }) },
        });

        expect((api.getColumnFilterHandler('when') as SetFilterHandler).getFilterKeys()).toEqual(values);
    });
});
