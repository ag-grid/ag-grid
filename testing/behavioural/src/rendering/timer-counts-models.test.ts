import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import type { TimerCeilings, TimerCounts } from './timer-counts-harness';
import { checkTimerCounts, columnFields, makeRows, trackTimers } from './timer-counts-harness';

/** Ceilings per `module|scenario|phase`, 1.5× the count at the 37.0.0 baseline (see `timer-counts.test.ts`). */
const CEILINGS: TimerCeilings = {
    'AllCommunityModule|filtering|clear filter': { timeout: 6, interval: 4, raf: 6 },
    'AllCommunityModule|filtering|column filter': { timeout: 8, interval: 4, raf: 5 },
    'AllCommunityModule|filtering|quick filter': { timeout: 5, interval: 4, raf: 5 },
    'AllCommunityModule|filtering|setup': { timeout: 23, interval: 5, raf: 20 },
    'AllCommunityModule|infinite row model|refreshInfiniteCache': { timeout: 7, interval: 4, raf: 5 },
    'AllCommunityModule|infinite row model|setup': { timeout: 32, interval: 5, raf: 21 },
    'AllCommunityModule|infinite row model|sort': { timeout: 9, interval: 4, raf: 7 },
    'AllEnterpriseModule|filtering|clear filter': { timeout: 4, interval: 4, raf: 4 },
    'AllEnterpriseModule|filtering|column filter': { timeout: 6, interval: 4, raf: 5 },
    'AllEnterpriseModule|filtering|quick filter': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|filtering|setup': { timeout: 24, interval: 5, raf: 20 },
    'AllEnterpriseModule|infinite row model|refreshInfiniteCache': { timeout: 9, interval: 4, raf: 5 },
    'AllEnterpriseModule|infinite row model|setup': { timeout: 36, interval: 5, raf: 21 },
    'AllEnterpriseModule|infinite row model|sort': { timeout: 10, interval: 4, raf: 6 },
    'AllEnterpriseModule|master detail|collapse detail rows': { timeout: 50, interval: 4, raf: 42 },
    'AllEnterpriseModule|master detail|expand 5 detail rows': { timeout: 65, interval: 4, raf: 33 },
    'AllEnterpriseModule|master detail|setup': { timeout: 24, interval: 5, raf: 23 },
    'AllEnterpriseModule|server-side row grouping|collapse all': { timeout: 10, interval: 4, raf: 5 },
    'AllEnterpriseModule|server-side row grouping|expand 5 groups': { timeout: 42, interval: 4, raf: 9 },
    'AllEnterpriseModule|server-side row grouping|setup': { timeout: 33, interval: 5, raf: 18 },
    'AllEnterpriseModule|server-side row model|refreshServerSide': { timeout: 9, interval: 4, raf: 6 },
    'AllEnterpriseModule|server-side row model|setup': { timeout: 33, interval: 5, raf: 18 },
    'AllEnterpriseModule|server-side row model|sort': { timeout: 10, interval: 4, raf: 5 },
};

type Measure = (phase: string, action: () => unknown) => Promise<void>;

interface Scenario {
    name: string;
    enterpriseOnly?: boolean;
    options: () => GridOptions;
    run: (api: GridApi, measure: Measure) => Promise<void>;
}

const plainColumns: ColDef[] = columnFields.map((field) => ({ field }));
const allRows = makeRows(0);

/** Serves the page the grid asks for, synchronously: the grid's own scheduling is what is counted. */
const infiniteDatasource = {
    getRows: (params: any) => params.successCallback(allRows.slice(params.startRow, params.endRow), allRows.length),
};

const serverSideDatasource = {
    getRows: (params: any) => {
        const { groupKeys, rowGroupCols } = params.request;
        const rowData = groupKeys.length
            ? allRows.filter((row) => String(row.g) === groupKeys[0])
            : rowGroupCols.length
              ? Array.from({ length: 10 }, (_, g) => ({ g, id: `group-${g}` }))
              : allRows;
        params.success({ rowData, rowCount: rowData.length });
    },
};

const scenarios: Scenario[] = [
    {
        name: 'filtering',
        options: () => ({
            columnDefs: plainColumns,
            defaultColDef: { filter: true, floatingFilter: true },
            rowData: allRows,
            getRowId: (p) => String(p.data.id),
        }),
        run: async (api, measure) => {
            await measure('column filter', () =>
                api.setFilterModel({ c0: { type: 'greaterThan', filter: 100, filterType: 'number' } })
            );
            await measure('clear filter', () => api.setFilterModel(null));
            await measure('quick filter', () => api.setGridOption('quickFilterText', '5'));
        },
    },
    {
        name: 'infinite row model',
        options: () => ({
            columnDefs: plainColumns,
            rowModelType: 'infinite',
            cacheBlockSize: 50,
            datasource: infiniteDatasource,
            getRowId: (p) => String(p.data.id),
        }),
        run: async (api, measure) => {
            await measure('refreshInfiniteCache', () => api.refreshInfiniteCache());
            await measure('sort', () => api.applyColumnState({ state: [{ colId: 'c3', sort: 'desc' }] }));
        },
    },
    {
        name: 'master detail',
        enterpriseOnly: true,
        options: () => ({
            columnDefs: [{ field: 'c0', cellRenderer: 'agGroupCellRenderer' }, ...plainColumns.slice(1)],
            masterDetail: true,
            detailCellRendererParams: {
                detailGridOptions: { columnDefs: [{ field: 'x' }] },
                getDetailRowData: (p: any) => p.successCallback([{ x: 1 }, { x: 2 }]),
            },
            rowData: allRows.slice(0, 10),
            getRowId: (p) => String(p.data.id),
        }),
        run: async (api, measure) => {
            await measure('expand 5 detail rows', () => {
                for (let i = 0; i < 5; ++i) {
                    api.getDisplayedRowAtIndex(i)!.setExpanded(true);
                }
            });
            await measure('collapse detail rows', () => {
                for (let i = 0; i < 5; ++i) {
                    api.getDisplayedRowAtIndex(i)!.setExpanded(false);
                }
            });
        },
    },
    {
        name: 'server-side row model',
        enterpriseOnly: true,
        options: () => ({
            columnDefs: plainColumns,
            rowModelType: 'serverSide',
            serverSideDatasource,
            getRowId: (p) => String(p.data.id),
        }),
        run: async (api, measure) => {
            await measure('refreshServerSide', () => api.refreshServerSide({ purge: true }));
            await measure('sort', () => api.applyColumnState({ state: [{ colId: 'c3', sort: 'desc' }] }));
        },
    },
    {
        name: 'server-side row grouping',
        enterpriseOnly: true,
        options: () => ({
            columnDefs: [{ field: 'g', rowGroup: true, hide: true }, ...plainColumns],
            rowModelType: 'serverSide',
            serverSideDatasource,
            getRowId: (p) => String(p.data.id),
        }),
        run: async (api, measure) => {
            await measure('expand 5 groups', async () => {
                for (let i = 0; i < 5; ++i) {
                    api.getDisplayedRowAtIndex(i)!.setExpanded(true);
                    await asyncSetTimeout(0);
                }
            });
            await measure('collapse all', () => api.collapseAll());
        },
    },
];

describe.each([
    ['AllCommunityModule', [AllCommunityModule], false],
    ['AllEnterpriseModule', [AllEnterpriseModule], true],
])('timer counts, row models, filtering and master detail: %s', (label, modules, enterprise) => {
    const gridsManager = new TestGridsManager({ modules });

    afterEach(() => gridsManager.reset());

    it.each(scenarios.filter((s) => enterprise || !s.enterpriseOnly))(
        'schedules a bounded number of timers: $name',
        async (scenario) => {
            const tracker = trackTimers();
            try {
                const measured = new Map<string, TimerCounts>();
                const measure: Measure = async (phase, action) => {
                    tracker.reset();
                    await action();
                    await asyncSetTimeout(0);
                    measured.set(`${label}|${scenario.name}|${phase}`, tracker.read());
                };

                let api!: GridApi;
                await measure('setup', async () => {
                    api = await gridsManager.createGridAndWait('myGrid', scenario.options());
                });
                await scenario.run(api, measure);

                checkTimerCounts(measured, CEILINGS, 'models');
            } finally {
                tracker.stop();
            }
        }
    );
});
