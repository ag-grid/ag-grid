import { GridRows, TestGridsManager, runToIdle, waitForEvent } from 'ag-test-utils';
import { waitForNoLoadingRows } from 'ag-test-utils/ssrm-test-utils';
import { test } from 'vitest';

import type {
    AdvancedFilterModel,
    ColDef,
    FilterState,
    GridApi,
    GridOptions,
    GridState,
    IServerSideGetRowsParams,
    IServerSideGetRowsRequest,
} from 'ag-grid-community';
import { GridStateModule, NumberFilterModule, TextFilterModule } from 'ag-grid-community';
import {
    AdvancedFilterModule,
    RowGroupingModule,
    ServerSideRowModelApiModule,
    ServerSideRowModelModule,
} from 'ag-grid-enterprise';

/**
 * Characterisation tests (golden-master) pinning the CURRENT sort/filter refresh-scope
 * behaviour of the SSRM grid options `serverSideSortAllLevels`,
 * `serverSideOnlyRefreshFilteredGroups` and `purgeClosedRowNodes`.
 *
 * These tests document mechanics as they exist today — including any quirks. A failing
 * assertion here means behaviour changed, not necessarily that it is wrong; update the
 * baseline deliberately.
 */

// A two-group-level dataset: country -> sport -> athlete leaves.
// Distinct scores give an unambiguous asc ordering; gold is the aggregated value column.
const LEAF_ROWS = [
    { country: 'UK', sport: 'Cycling', athlete: 'Alice', gold: 3, score: 30 },
    { country: 'UK', sport: 'Cycling', athlete: 'Bob', gold: 7, score: 10 },
    { country: 'UK', sport: 'Rowing', athlete: 'Carol', gold: 2, score: 20 },
    { country: 'US', sport: 'Swimming', athlete: 'Dan', gold: 5, score: 50 },
    { country: 'US', sport: 'Swimming', athlete: 'Eve', gold: 1, score: 40 },
];

type Request = {
    groupKeys: string[];
    sort: unknown;
    filter: unknown;
};

// Records every getRows request so tests can assert WHICH group routes get re-requested
// and what sort/filter each carries.
function createGroupedGridOptions(requests: Request[], overrides: Partial<GridOptions> = {}): GridOptions {
    return {
        columnDefs: [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'sport', rowGroup: true, hide: true },
            { field: 'athlete' },
            // Plain leaf column (no aggFunc, not a group column): sorting/filtering it does not
            // set valueColChanged, so the refresh-scope flags become observable.
            { field: 'score', filter: 'agNumberColumnFilter' },
            { field: 'gold', aggFunc: 'sum' },
        ],
        autoGroupColumnDef: { field: 'athlete' },
        rowModelType: 'serverSide',
        // One block holds every store (at most 3 rows); the grid walks every index of a block on each load.
        cacheBlockSize: 100,
        getRowId: (p) => {
            const { country, sport, athlete } = p.data;
            if (athlete) {
                return `leaf-${country}-${sport}-${athlete}`;
            }
            if (sport) {
                return `g-${country}-${sport}`;
            }
            return `g-${country}`;
        },
        serverSideDatasource: {
            getRows: (params: IServerSideGetRowsParams) => {
                const groupKeys = params.request.groupKeys ?? [];
                requests.push({
                    groupKeys: [...groupKeys],
                    sort: params.request.sortModel,
                    filter: params.request.filterModel,
                });

                if (groupKeys.length === 0) {
                    const countries = Array.from(new Set(LEAF_ROWS.map((r) => r.country)));
                    const rows = countries.map((country) => ({ country }));
                    params.success({ rowData: rows, rowCount: rows.length });
                    return;
                }
                if (groupKeys.length === 1) {
                    const country = groupKeys[0];
                    const sports = Array.from(
                        new Set(LEAF_ROWS.filter((r) => r.country === country).map((r) => r.sport))
                    );
                    const rows = sports.map((sport) => ({ country, sport }));
                    params.success({ rowData: rows, rowCount: rows.length });
                    return;
                }
                const [country, sport] = groupKeys;
                const rows = LEAF_ROWS.filter((r) => r.country === country && r.sport === sport);
                params.success({ rowData: [...rows], rowCount: rows.length });
            },
        },
        ...overrides,
    };
}

// Expand a displayed group by its key, waiting for the child load to settle.
async function expandGroupByKey(api: GridApi, key: string): Promise<void> {
    for (let i = 0, len = api.getDisplayedRowCount(); i < len; ++i) {
        const node = api.getDisplayedRowAtIndex(i);
        if (node?.key === key && !node.expanded) {
            api.setRowNodeExpanded(node, true);
            await waitForNoLoadingRows(api);
            return;
        }
    }
}

async function collapseGroupByKey(api: GridApi, key: string): Promise<void> {
    for (let i = 0, len = api.getDisplayedRowCount(); i < len; ++i) {
        const node = api.getDisplayedRowAtIndex(i);
        if (node?.key === key && node.expanded) {
            api.setRowNodeExpanded(node, false);
            return;
        }
    }
}

// Normalise the recorded request stream to the group-route strings, for readable assertions.
function routes(requests: Request[]): string[] {
    return requests.map((r) => (r.groupKeys.length === 0 ? '<root>' : r.groupKeys.join('/')));
}

describe('SSRM sort/filter refresh-scope characterisation', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ServerSideRowModelModule,
            ServerSideRowModelApiModule,
            RowGroupingModule,
            NumberFilterModule,
            GridStateModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    // --- Scenario 1: serverSideSortAllLevels -------------------------------------------------

    test('serverSideSortAllLevels default (false): sorting a leaf column re-requests only the affected leaf store', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(null, createGroupedGridOptions(requests));
        await waitForEvent('firstDataRendered', api);

        // Expand two group levels: UK -> Cycling.
        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');

        // Clear the setup/expansion requests so we only observe the sort refresh.
        requests.length = 0;

        api.applyColumnState({ state: [{ colId: 'score', sort: 'asc' }] });
        await waitForNoLoadingRows(api);

        // Flag OFF: a leaf-column sort only refreshes the leaf store — the group stores are untouched.
        expect(routes(requests)).toEqual(['UK/Cycling']);

        await new GridRows(api, 'sortAllLevels-false after sort').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ GROUP id:g-UK ag-Grid-AutoColumn:"UK" country:"UK"
            │ ├─┬ GROUP-leafGroup id:g-UK-Cycling ag-Grid-AutoColumn:"Cycling" country:"UK" sport:"Cycling"
            │ │ ├── LEAF id:leaf-UK-Cycling-Alice ag-Grid-AutoColumn:"Alice" country:"UK" sport:"Cycling" athlete:"Alice" score:30 gold:3
            │ │ └── LEAF id:leaf-UK-Cycling-Bob ag-Grid-AutoColumn:"Bob" country:"UK" sport:"Cycling" athlete:"Bob" score:10 gold:7
            │ └── GROUP-leafGroup collapsed id:g-UK-Rowing ag-Grid-AutoColumn:"Rowing" country:"UK" sport:"Rowing"
            └── GROUP collapsed id:g-US ag-Grid-AutoColumn:"US" country:"US"
        `);
    });

    test.skip('reversing the sort of a group column, or changing only its sort type, re-requests the level it groups', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(null, createGroupedGridOptions(requests));
        await waitForEvent('firstDataRendered', api);
        api.applyColumnState({ state: [{ colId: 'country', sort: 'asc' }] });
        await waitForNoLoadingRows(api);
        requests.length = 0;

        // the same column at the same place in the sort: only its direction changes
        api.applyColumnState({ state: [{ colId: 'country', sort: 'desc' }] });
        await waitForNoLoadingRows(api);

        expect(requests).toEqual([
            {
                groupKeys: [],
                sort: [{ colId: 'country', sort: 'desc', type: 'default' }],
                filter: expect.anything(),
            },
        ]);
        requests.length = 0;

        api.applyColumnState({ state: [{ colId: 'country', sort: 'desc', sortType: 'absolute' }] });
        await waitForNoLoadingRows(api);

        expect(requests).toEqual([
            {
                groupKeys: [],
                sort: [{ colId: 'country', sort: 'desc', type: 'absolute' }],
                filter: expect.anything(),
            },
        ]);
    });

    test('reversing the sort of a group column re-requests the level it groups', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(null, createGroupedGridOptions(requests));
        await waitForEvent('firstDataRendered', api);
        api.applyColumnState({ state: [{ colId: 'country', sort: 'asc' }] });
        await waitForNoLoadingRows(api);
        requests.length = 0;

        // the same column at the same place in the sort: only its direction changes
        api.applyColumnState({ state: [{ colId: 'country', sort: 'desc' }] });
        await waitForNoLoadingRows(api);

        expect(requests).toEqual([
            { groupKeys: [], sort: [{ colId: 'country', sort: 'desc', type: 'default' }], filter: expect.anything() },
        ]);
    });

    test('a columnDefs update adding a sort refreshes the expanded group as a sort, keeping its nodes', async () => {
        const requests: Request[] = [];
        const options = createGroupedGridOptions(requests);
        const api = gridsManager.createGrid(null, options);
        await waitForEvent('firstDataRendered', api);
        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');
        const ukNode = api.getRowNode('g-UK');
        requests.length = 0;

        api.setGridOption(
            'columnDefs',
            options.columnDefs!.map((def) => ('field' in def && def.field === 'score' ? { ...def, sort: 'asc' } : def))
        );
        await waitForNoLoadingRows(api);

        // the same requests as applyColumnState with the sort: the root store is not reset
        expect({ routes: routes(requests), ukKept: api.getRowNode('g-UK') === ukNode }).toEqual({
            routes: ['UK/Cycling'],
            ukKept: true,
        });
    });

    test('a columnDefs update adding a sort re-sorts the loaded rows of a flat grid without a request', async () => {
        const requests: string[] = [];
        const columnDefs = [{ field: 'year' }, { field: 'name' }];
        const rows = [
            { year: 2, name: 'b' },
            { year: 3, name: 'c' },
            { year: 1, name: 'a' },
        ];
        const api = gridsManager.createGrid(null, {
            columnDefs,
            rowModelType: 'serverSide',
            serverSideEnableClientSideSort: true,
            getRowId: (p) => p.data.name,
            serverSideDatasource: {
                getRows: (params) => {
                    requests.push('getRows');
                    params.success({ rowData: rows.map((row) => ({ ...row })), rowCount: rows.length });
                },
            },
        });
        await waitForEvent('firstDataRendered', api);
        const nodeB = api.getRowNode('b');
        requests.length = 0;

        api.setGridOption('columnDefs', [{ field: 'year', sort: 'desc' }, columnDefs[1]]);
        await waitForNoLoadingRows(api);

        const displayedIds: (string | undefined)[] = [];
        api.forEachNode((node) => displayedIds.push(node.id));
        expect({ requests, order: displayedIds, bKept: api.getRowNode('b') === nodeB }).toEqual({
            requests: [],
            order: ['c', 'b', 'a'],
            bKept: true,
        });
    });

    test('serverSideSortAllLevels true: applying a sort re-requests all expanded levels', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(
            null,
            createGroupedGridOptions(requests, { serverSideSortAllLevels: true })
        );
        await waitForEvent('firstDataRendered', api);

        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');

        requests.length = 0;

        api.applyColumnState({ state: [{ colId: 'score', sort: 'asc' }] });
        await waitForNoLoadingRows(api);

        // Flag ON: every expanded store is refreshed, even for a leaf-only sort column.
        expect(routes(requests).sort()).toEqual(['<root>', 'UK', 'UK/Cycling'].sort());
    });

    // --- Scenario 2: serverSideOnlyRefreshFilteredGroups -------------------------------------

    test('serverSideOnlyRefreshFilteredGroups default (false): applying a filter re-requests all expanded levels', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(null, createGroupedGridOptions(requests));
        await waitForEvent('firstDataRendered', api);

        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');

        requests.length = 0;

        api.setFilterModel({ score: { filterType: 'number', type: 'greaterThan', filter: 25 } });
        await waitForNoLoadingRows(api);

        // Flag OFF: a filter refreshes every expanded store regardless of which groups match.
        expect(routes(requests).sort()).toEqual(['<root>', 'UK', 'UK/Cycling'].sort());
    });

    test('serverSideOnlyRefreshFilteredGroups true: applying a filter narrows the re-requested routes', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(
            null,
            createGroupedGridOptions(requests, { serverSideOnlyRefreshFilteredGroups: true })
        );
        await waitForEvent('firstDataRendered', api);

        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');

        requests.length = 0;

        api.setFilterModel({ score: { filterType: 'number', type: 'greaterThan', filter: 25 } });
        await waitForNoLoadingRows(api);

        // Flag ON: a leaf-column filter narrows the refresh to just the affected leaf store.
        expect(routes(requests)).toEqual(['UK/Cycling']);
    });

    test('serverSideOnlyRefreshFilteredGroups true: an advanced filter re-requests the stores of the group columns it names or stopped naming', async () => {
        const requests: Request[] = [];
        const base = createGroupedGridOptions(requests, {
            serverSideOnlyRefreshFilteredGroups: true,
            enableAdvancedFilter: true,
        });
        const cellDataTypes: Record<string, 'number' | 'text'> = { sport: 'text', score: 'number', athlete: 'text' };
        const api = gridsManager.createGrid(
            null,
            {
                ...base,
                columnDefs: base.columnDefs!.map((def) => {
                    const field = 'field' in def ? def.field : undefined;
                    return field && cellDataTypes[field]
                        ? { ...def, cellDataType: cellDataTypes[field], filter: true }
                        : def;
                }),
            },
            { modules: [AdvancedFilterModule] }
        );
        await waitForEvent('firstDataRendered', api);
        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');
        const sportIsCycling: AdvancedFilterModel = {
            filterType: 'text',
            colId: 'sport',
            type: 'equals',
            filter: 'Cycling',
        };
        const scoreAbove25: AdvancedFilterModel = {
            filterType: 'number',
            colId: 'score',
            type: 'greaterThan',
            filter: 25,
        };
        const routesAfter = async (action: () => void): Promise<string[]> => {
            requests.length = 0;
            action();
            await waitForNoLoadingRows(api);
            return routes(requests);
        };

        const steps = {
            leafConditionsJoined: await routesAfter(() =>
                api.setAdvancedFilterModel({
                    filterType: 'join',
                    type: 'AND',
                    conditions: [scoreAbove25, { filterType: 'text', colId: 'athlete', type: 'contains', filter: 'a' }],
                })
            ),
            groupConditionInNestedJoin: await routesAfter(() =>
                api.setAdvancedFilterModel({
                    filterType: 'join',
                    type: 'AND',
                    conditions: [
                        scoreAbove25,
                        { filterType: 'join', type: 'OR', conditions: [sportIsCycling, scoreAbove25] },
                    ],
                })
            ),
            groupConditionDropped: await routesAfter(() => api.setAdvancedFilterModel(scoreAbove25)),
            groupConditionAlone: await routesAfter(() => api.setAdvancedFilterModel(sportIsCycling)),
        };

        expect(steps).toEqual({
            leafConditionsJoined: ['UK/Cycling'],
            groupConditionInNestedJoin: ['UK', 'UK/Cycling'],
            groupConditionDropped: ['UK', 'UK/Cycling'],
            groupConditionAlone: ['UK', 'UK/Cycling'],
        });
    });

    test('serverSideOnlyRefreshFilteredGroups true: turning the Advanced Filter off with a group column filter held re-requests the stores of that group level', async () => {
        const requests: Request[] = [];
        const sportIsCycling = { sport: { filterType: 'text', type: 'equals', filter: 'Cycling' } };
        const base = createGroupedGridOptions(requests, {
            serverSideOnlyRefreshFilteredGroups: true,
            enableAdvancedFilter: true,
            initialState: { filter: { filterModel: sportIsCycling } },
        });
        const api = gridsManager.createGrid(
            null,
            {
                ...base,
                columnDefs: base.columnDefs!.map((def) =>
                    'field' in def && def.field === 'sport' ? { ...def, filter: 'agTextColumnFilter' } : def
                ),
            },
            { modules: [AdvancedFilterModule, TextFilterModule] }
        );
        await waitForEvent('firstDataRendered', api);
        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');
        requests.length = 0;

        api.setGridOption('enableAdvancedFilter', false);
        await waitForNoLoadingRows(api);

        // as an advanced filter naming the group column does: its level and the stores under it
        expect(requests.map((r) => `${routes([r])[0]} ${JSON.stringify(r.filter)}`)).toEqual([
            `UK ${JSON.stringify(sportIsCycling)}`,
            `UK/Cycling ${JSON.stringify(sportIsCycling)}`,
        ]);
    });

    test.skip.each([
        { toggle: 'on', from: 'a column filter' },
        { toggle: 'off', from: 'an advanced filter' },
    ])(
        'serverSideOnlyRefreshFilteredGroups true: turning the Advanced Filter $toggle, dropping $from on a group column, re-requests the stores of that group level',
        async (row) => {
            const requests: Request[] = [];
            const turningOn = row.toggle === 'on';
            const base = createGroupedGridOptions(requests, {
                serverSideOnlyRefreshFilteredGroups: true,
                enableAdvancedFilter: !turningOn,
            });
            const api = gridsManager.createGrid(
                null,
                {
                    ...base,
                    columnDefs: base.columnDefs!.map((def) =>
                        'field' in def && def.field === 'sport'
                            ? { ...def, cellDataType: 'text', filter: 'agTextColumnFilter' }
                            : def
                    ),
                },
                { modules: [AdvancedFilterModule, TextFilterModule] }
            );
            await waitForEvent('firstDataRendered', api);
            if (turningOn) {
                api.setFilterModel({ sport: { filterType: 'text', type: 'equals', filter: 'Cycling' } });
            } else {
                api.setAdvancedFilterModel({ filterType: 'text', colId: 'sport', type: 'equals', filter: 'Cycling' });
            }
            await waitForNoLoadingRows(api);
            await expandGroupByKey(api, 'UK');
            await expandGroupByKey(api, 'Cycling');
            requests.length = 0;

            api.setGridOption('enableAdvancedFilter', turningOn);
            await waitForNoLoadingRows(api);

            // as dropping a group condition from an advanced filter does: its level and the stores under it
            expect(routes(requests)).toEqual(['UK', 'UK/Cycling']);
        }
    );

    test('turning the Advanced Filter on drops the column filters from the next request, and off drops the advanced one', async () => {
        const requests: Request[] = [];
        const columnDefs: ColDef[] = [
            { field: 'athlete', cellDataType: 'text' },
            { field: 'score', cellDataType: 'number', filter: 'agNumberColumnFilter' },
        ];
        const api = gridsManager.createGrid(
            null,
            {
                columnDefs,
                rowModelType: 'serverSide',
                serverSideDatasource: {
                    getRows: (params: IServerSideGetRowsParams) => {
                        requests.push({
                            groupKeys: [],
                            sort: params.request.sortModel,
                            filter: params.request.filterModel,
                        });
                        params.success({ rowData: LEAF_ROWS.map((row) => ({ ...row })), rowCount: LEAF_ROWS.length });
                    },
                },
            },
            { modules: [AdvancedFilterModule] }
        );
        await waitForEvent('firstDataRendered', api);
        const columnFilter = { score: { filterType: 'number', type: 'greaterThan', filter: 25 } };
        api.setFilterModel(columnFilter);
        await waitForNoLoadingRows(api);
        const withColumnFilter = requests.at(-1)?.filter;

        api.setGridOption('enableAdvancedFilter', true);
        await waitForNoLoadingRows(api);
        const withAdvancedOn = requests.at(-1)?.filter;

        // off and on again before any advanced model is set
        api.setGridOption('enableAdvancedFilter', false);
        await waitForNoLoadingRows(api);
        const offWithoutModel = requests.at(-1)?.filter;
        api.setGridOption('enableAdvancedFilter', true);
        await waitForNoLoadingRows(api);

        const model: AdvancedFilterModel = { filterType: 'number', colId: 'score', type: 'lessThan', filter: 45 };
        api.setAdvancedFilterModel(model);
        await waitForNoLoadingRows(api);
        const withAdvancedModel = requests.at(-1)?.filter;

        api.setGridOption('enableAdvancedFilter', false);
        await waitForNoLoadingRows(api);

        const afterOff = requests.at(-1)?.filter;
        expect({ withColumnFilter, withAdvancedOn, offWithoutModel, withAdvancedModel, afterOff }).toEqual({
            withColumnFilter: columnFilter,
            withAdvancedOn: null,
            offWithoutModel: {},
            withAdvancedModel: model,
            afterOff: {},
        });
    });

    test('turning the Advanced Filter on raises filterChanged for the dropped column filter before the reloaded rows raise modelUpdated', async () => {
        const api = gridsManager.createGrid(
            null,
            {
                columnDefs: [
                    { field: 'athlete', cellDataType: 'text' },
                    { field: 'score', cellDataType: 'number', filter: 'agNumberColumnFilter' },
                ],
                rowModelType: 'serverSide',
                serverSideDatasource: {
                    getRows: (params: IServerSideGetRowsParams) =>
                        params.success({ rowData: LEAF_ROWS.map((row) => ({ ...row })), rowCount: LEAF_ROWS.length }),
                },
            },
            { modules: [AdvancedFilterModule] }
        );
        await waitForEvent('firstDataRendered', api);
        api.setFilterModel({ score: { filterType: 'number', type: 'greaterThan', filter: 25 } });
        await waitForNoLoadingRows(api);
        const events: string[] = [];
        api.addEventListener('filterChanged', () => events.push('filterChanged'));
        api.addEventListener('modelUpdated', () => events.push('modelUpdated'));

        api.setGridOption('enableAdvancedFilter', true);
        await waitForNoLoadingRows(api);

        expect({ first: events[0], reloaded: events.includes('modelUpdated') }).toEqual({
            first: 'filterChanged',
            reloaded: true,
        });
    });

    test('a sort and the Advanced Filter turned on before the datasource is set refresh nothing, and the first request carries the sort', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(
            null,
            {
                columnDefs: [
                    { field: 'athlete', cellDataType: 'text' },
                    { field: 'score', cellDataType: 'number', filter: true },
                ],
                rowModelType: 'serverSide',
            },
            { modules: [AdvancedFilterModule] }
        );
        const events: string[] = [];
        api.addEventListener('modelUpdated', () => events.push('modelUpdated'));
        await runToIdle(() => {
            api.applyColumnState({ state: [{ colId: 'score', sort: 'desc' }] });
            api.setGridOption('enableAdvancedFilter', true);
        });
        const beforeDatasource = [...events];

        api.setGridOption('serverSideDatasource', {
            getRows: (params: IServerSideGetRowsParams) => {
                requests.push({ groupKeys: [], sort: params.request.sortModel, filter: params.request.filterModel });
                params.success({ rowData: LEAF_ROWS.map((row) => ({ ...row })), rowCount: LEAF_ROWS.length });
            },
        });
        await waitForNoLoadingRows(api);

        expect({ beforeDatasource, modelUpdatedAfter: events.length > 0, requests }).toEqual({
            beforeDatasource: [],
            modelUpdatedAfter: true,
            requests: [{ groupKeys: [], sort: [{ colId: 'score', sort: 'desc', type: 'default' }], filter: null }],
        });
    });

    function createRequestRecordingGrid(requests: IServerSideGetRowsRequest[], overrides: Partial<GridOptions> = {}) {
        return gridsManager.createGrid(null, {
            columnDefs: [
                { colId: 'by', field: 'country', rowGroup: true, hide: true },
                { field: 'athlete' },
                { field: 'gold', aggFunc: 'sum', filter: 'agNumberColumnFilter' },
            ],
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) => {
                    requests.push(params.request);
                    params.success({
                        rowData: [{ country: 'UK', sport: 'Rowing', athlete: 'Alice', gold: 1 }],
                        rowCount: 1,
                    });
                },
            },
            ...overrides,
        });
    }

    test('a columnDefs update changing the field a row group column reads requests the rows grouped by it', async () => {
        const requests: IServerSideGetRowsRequest[] = [];
        const api = createRequestRecordingGrid(requests);
        await waitForEvent('firstDataRendered', api);
        requests.length = 0;

        api.setGridOption('columnDefs', [
            { colId: 'by', field: 'sport', rowGroup: true, hide: true },
            { field: 'athlete' },
            { field: 'gold', aggFunc: 'sum', filter: 'agNumberColumnFilter' },
        ]);
        await waitForNoLoadingRows(api);

        expect(requests.map((request) => request.rowGroupCols.map((col) => col.field))).toEqual([['sport']]);
    });

    const modelUpdatedBy = async (state: GridState): Promise<number> => {
        const api = createRequestRecordingGrid([], {
            columnDefs: [{ field: 'country' }, { field: 'athlete' }, { field: 'gold', filter: 'agNumberColumnFilter' }],
        });
        await waitForEvent('firstDataRendered', api);
        let count = 0;
        api.addEventListener('modelUpdated', () => ++count);
        await runToIdle(() => api.setState({ ...api.getState(), ...state }));
        gridsManager.reset();
        return count;
    };
    const goldFilter: FilterState | undefined = {
        filterModel: { gold: { filterType: 'number', type: 'greaterThan', filter: 0 } },
    };

    test.skip('a state adding a sort to a filter raises as many modelUpdated as the filter alone', async () => {
        const filterOnly = await modelUpdatedBy({ filter: goldFilter });
        const both = await modelUpdatedBy({
            filter: goldFilter,
            sort: { sortModel: [{ colId: 'gold', sort: 'desc' }] },
        });

        expect(filterOnly).toBeGreaterThan(0);
        expect(both).toBe(filterOnly);
    });

    test.skip.each([
        { title: 'the row groups', state: { rowGroup: { groupColIds: ['country'] } } },
        { title: 'the pivot columns', state: { pivot: { pivotMode: false, pivotColIds: ['athlete'] } } },
    ] satisfies { title: string; state: GridState }[])(
        'a state adding a filter to $title raises as many modelUpdated as $title alone',
        async (row) => {
            const stateOnly = await modelUpdatedBy(row.state);
            const both = await modelUpdatedBy({ ...row.state, filter: goldFilter });

            expect(stateOnly).toBeGreaterThan(0);
            expect(both).toBe(stateOnly);
        }
    );

    // --- Scenario 3: purgeClosedRowNodes -----------------------------------------------------

    test('purgeClosedRowNodes default (false): collapsed group children are retained (not re-requested on re-expand)', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(null, createGroupedGridOptions(requests));
        await waitForEvent('firstDataRendered', api);

        // Expand UK -> Cycling (loads Cycling children).
        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');

        requests.length = 0;

        // Collapse then re-expand Cycling.
        await collapseGroupByKey(api, 'Cycling');
        await expandGroupByKey(api, 'Cycling');

        // With the flag OFF, the Cycling block is NOT re-fetched — children were retained.
        expect(routes(requests)).toEqual([]);
    });

    test('purgeClosedRowNodes true: collapsed group children are discarded (re-requested on re-expand)', async () => {
        const requests: Request[] = [];
        const api = gridsManager.createGrid(null, createGroupedGridOptions(requests, { purgeClosedRowNodes: true }));
        await waitForEvent('firstDataRendered', api);

        await expandGroupByKey(api, 'UK');
        await expandGroupByKey(api, 'Cycling');

        requests.length = 0;

        await collapseGroupByKey(api, 'Cycling');
        await expandGroupByKey(api, 'Cycling');

        // With the flag ON, the Cycling block is re-fetched on re-expand.
        expect(routes(requests)).toEqual(['UK/Cycling']);
    });
});
