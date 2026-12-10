import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import type { TimerCeilings, TimerCounts } from './timer-counts-harness';
import {
    REPLACED_ROWS_OFFSET,
    checkTimerCounts,
    columnFields,
    makeRows,
    mockCellWrapperHeights,
    settleTimers,
    trackTimers,
    updateAllRowsData,
} from './timer-counts-harness';

/**
 * Ceilings per `module|scenario|phase`, 1.5× the count at the 37.0.0 baseline. Per-cell timers that exist by design
 * (animate renderers, auto height) and the per-cell frame callbacks with `cellSelection` are in the hundreds.
 */
// The flash scenario's raf ceilings are loose: its animations are timed in wall-clock ms, so the frame count varies with load.
const CEILINGS: TimerCeilings = {
    'AllCommunityModule|auto height|setup': { timeout: 627, interval: 5, raf: 23 },
    'AllCommunityModule|auto height|sort': { timeout: 21, interval: 4, raf: 6 },
    'AllCommunityModule|auto height|transaction update all rows': { timeout: 5, interval: 4, raf: 5 },
    'AllCommunityModule|auto size columns|autoSizeAllColumns': { timeout: 10, interval: 4, raf: 10 },
    'AllCommunityModule|auto size columns|setup': { timeout: 24, interval: 5, raf: 20 },
    'AllCommunityModule|auto size columns|transaction update then autoSizeAllColumns': {
        timeout: 5,
        interval: 4,
        raf: 5,
    },
    'AllCommunityModule|base|move column': { timeout: 10, interval: 4, raf: 5 },
    'AllCommunityModule|base|refreshCells force': { timeout: 4, interval: 4, raf: 5 },
    'AllCommunityModule|base|replace rowData': { timeout: 5, interval: 4, raf: 5 },
    'AllCommunityModule|base|resize columns': { timeout: 8, interval: 4, raf: 7 },
    'AllCommunityModule|base|setup': { timeout: 24, interval: 5, raf: 20 },
    'AllCommunityModule|base|sort': { timeout: 7, interval: 4, raf: 5 },
    'AllCommunityModule|base|transaction update all rows': { timeout: 5, interval: 4, raf: 5 },
    'AllCommunityModule|cell flash and animate renderers|replace rowData': { timeout: 455, interval: 4, raf: 60 },
    'AllCommunityModule|cell flash and animate renderers|setup': { timeout: 24, interval: 5, raf: 21 },
    'AllCommunityModule|cell flash and animate renderers|transaction update all rows': {
        timeout: 456,
        interval: 4,
        raf: 60,
    },
    'AllCommunityModule|row selection|deselect all': { timeout: 8, interval: 4, raf: 5 },
    'AllCommunityModule|row selection|select 20 rows one by one': { timeout: 35, interval: 4, raf: 5 },
    'AllCommunityModule|row selection|select all': { timeout: 8, interval: 4, raf: 5 },
    'AllCommunityModule|row selection|setup': { timeout: 24, interval: 5, raf: 20 },
    'AllEnterpriseModule|auto height|setup': { timeout: 630, interval: 5, raf: 23 },
    'AllEnterpriseModule|auto height|sort': { timeout: 23, interval: 4, raf: 5 },
    'AllEnterpriseModule|auto height|transaction update all rows': { timeout: 7, interval: 4, raf: 5 },
    'AllEnterpriseModule|auto size columns|autoSizeAllColumns': { timeout: 10, interval: 4, raf: 10 },
    'AllEnterpriseModule|auto size columns|setup': { timeout: 26, interval: 5, raf: 20 },
    'AllEnterpriseModule|auto size columns|transaction update then autoSizeAllColumns': {
        timeout: 7,
        interval: 4,
        raf: 5,
    },
    'AllEnterpriseModule|base|move column': { timeout: 10, interval: 4, raf: 5 },
    'AllEnterpriseModule|base|refreshCells force': { timeout: 4, interval: 4, raf: 1502 },
    'AllEnterpriseModule|base|replace rowData': { timeout: 7, interval: 4, raf: 1502 },
    'AllEnterpriseModule|base|resize columns': { timeout: 8, interval: 4, raf: 6 },
    'AllEnterpriseModule|base|setup': { timeout: 26, interval: 5, raf: 20 },
    'AllEnterpriseModule|base|sort': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|base|transaction update all rows': { timeout: 7, interval: 4, raf: 1502 },
    'AllEnterpriseModule|cell flash and animate renderers|replace rowData': { timeout: 458, interval: 4, raf: 60 },
    'AllEnterpriseModule|cell flash and animate renderers|setup': { timeout: 26, interval: 5, raf: 21 },
    'AllEnterpriseModule|cell flash and animate renderers|transaction update all rows': {
        timeout: 459,
        interval: 4,
        raf: 60,
    },
    'AllEnterpriseModule|row grouping|collapse all': { timeout: 9, interval: 4, raf: 7 },
    'AllEnterpriseModule|row grouping|expand all': { timeout: 9, interval: 4, raf: 8 },
    'AllEnterpriseModule|row grouping|setup': { timeout: 26, interval: 5, raf: 21 },
    'AllEnterpriseModule|row grouping|transaction update all rows': { timeout: 7, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|deselect all': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|select 20 rows one by one': { timeout: 35, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|select all': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|setup': { timeout: 26, interval: 5, raf: 20 },
};

type Measure = (phase: string, action: () => unknown) => Promise<void>;

interface Scenario {
    name: string;
    enterpriseOnly?: boolean;
    /** Tick length (ms) of the settle wait, for a scenario whose timers are real delays. */
    settleMs?: number;
    options: (enterprise: boolean) => GridOptions;
    run: (api: GridApi, measure: Measure) => Promise<void>;
}

const plainColumns: ColDef[] = columnFields.map((field) => ({ field }));

const updateAllRows = (api: GridApi) => api.applyTransaction({ update: updateAllRowsData(api) });

const scenarios: Scenario[] = [
    {
        name: 'base',
        options: (enterprise) => ({ columnDefs: plainColumns, ...(enterprise ? { cellSelection: true } : {}) }),
        run: async (api, measure) => {
            await measure('transaction update all rows', () => updateAllRows(api));
            await measure('refreshCells force', () => api.refreshCells({ force: true }));
            await measure('replace rowData', () => api.setGridOption('rowData', makeRows(REPLACED_ROWS_OFFSET)));
            await measure('move column', () => api.moveColumns(['c0'], 5));
            await measure('resize columns', () =>
                api.setColumnWidths([
                    { key: 'c1', newWidth: 200 },
                    { key: 'c2', newWidth: 150 },
                ])
            );
            await measure('sort', () => api.applyColumnState({ state: [{ colId: 'c3', sort: 'desc' }] }));
        },
    },
    {
        name: 'row selection',
        options: () => ({ columnDefs: plainColumns, rowSelection: { mode: 'multiRow' } }),
        run: async (api, measure) => {
            await measure('select all', () => api.selectAll());
            await measure('deselect all', () => api.deselectAll());
            await measure('select 20 rows one by one', () => {
                for (let i = 0; i < 20; ++i) {
                    api.getRowNode(String(i))!.setSelected(true);
                }
            });
        },
    },
    {
        name: 'cell flash and animate renderers',
        settleMs: 30,
        options: () => ({
            cellFlashDuration: 20,
            cellFadeDuration: 20,
            columnDefs: columnFields.map((field, i) => ({
                field,
                cellRenderer:
                    i === 0 ? 'agAnimateShowChangeCellRenderer' : i === 1 ? 'agAnimateSlideCellRenderer' : undefined,
            })),
            defaultColDef: { enableCellChangeFlash: true },
        }),
        run: async (api, measure) => {
            await measure('transaction update all rows', () => updateAllRows(api));
            await measure('replace rowData', () => api.setGridOption('rowData', makeRows(REPLACED_ROWS_OFFSET)));
        },
    },
    {
        name: 'auto height',
        options: () => ({
            columnDefs: columnFields.map((field, i) => ({ field, autoHeight: i < 2, wrapText: i < 2 })),
            defaultColDef: { autoHeaderHeight: true },
        }),
        run: async (api, measure) => {
            await measure('transaction update all rows', () => updateAllRows(api));
            await measure('sort', () => api.applyColumnState({ state: [{ colId: 'c3', sort: 'desc' }] }));
        },
    },
    {
        name: 'auto size columns',
        options: () => ({ columnDefs: plainColumns }),
        run: async (api, measure) => {
            await measure('autoSizeAllColumns', () => api.autoSizeAllColumns());
            await measure('transaction update then autoSizeAllColumns', () => {
                updateAllRows(api);
                api.autoSizeAllColumns();
            });
        },
    },
    {
        name: 'row grouping',
        enterpriseOnly: true,
        options: () => ({
            columnDefs: [{ field: 'g', rowGroup: true, hide: true }, ...plainColumns],
            groupDefaultExpanded: 0,
        }),
        run: async (api, measure) => {
            await measure('expand all', () => api.expandAll());
            await measure('collapse all', () => api.collapseAll());
            await measure('transaction update all rows', () => updateAllRows(api));
        },
    },
];

describe.each([
    ['AllCommunityModule', [AllCommunityModule], false],
    ['AllEnterpriseModule', [AllEnterpriseModule], true],
])('timer counts: %s', (label, modules, enterprise) => {
    const gridsManager = new TestGridsManager({ modules });

    afterEach(() => gridsManager.reset());

    it.each(scenarios.filter((s) => enterprise || !s.enterpriseOnly))(
        'schedules a bounded number of timers: $name',
        async (scenario) => {
            const restoreLayout = scenario.name === 'auto height' ? mockCellWrapperHeights() : undefined;
            const tracker = trackTimers();
            try {
                const measured = new Map<string, TimerCounts>();
                const measure: Measure = async (phase, action) => {
                    tracker.reset();
                    await action();
                    await settleTimers(tracker, scenario.settleMs, phase);
                    measured.set(`${label}|${scenario.name}|${phase}`, tracker.read());
                };

                let api!: GridApi;
                await measure('setup', async () => {
                    api = await gridsManager.createGridAndWait('myGrid', {
                        getRowId: (p) => String(p.data.id),
                        rowData: makeRows(0),
                        ...scenario.options(enterprise),
                    });
                });
                await scenario.run(api, measure);

                checkTimerCounts(measured, CEILINGS, 'vanilla');
            } finally {
                tracker.stop();
                restoreLayout?.();
            }
        }
    );
});
