import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import type { TimerCeilings, TimerCounts } from './timer-counts-harness';
import { checkTimerCounts, columnFields, makeRows, settleTimers, trackTimers } from './timer-counts-harness';

/** Ceilings per `module|scenario|phase`, 1.5× the count at the 37.0.0 baseline (see `timer-counts.test.ts`). */
const CEILINGS: TimerCeilings = {
    'AllCommunityModule|column filter popup|hide popup': { timeout: 5, interval: 4, raf: 5 },
    'AllCommunityModule|column filter popup|setup': { timeout: 24, interval: 5, raf: 20 },
    'AllCommunityModule|column filter popup|show column filter': { timeout: 8, interval: 5, raf: 7 },
    'AllCommunityModule|tooltips|data change under a shown tooltip': { timeout: 6, interval: 4, raf: 5 },
    'AllCommunityModule|tooltips|hover 20 cells': { timeout: 30, interval: 4, raf: 4 },
    'AllCommunityModule|tooltips|setup': { timeout: 24, interval: 5, raf: 20 },
    'AllCommunityModule|tooltips|show one tooltip': { timeout: 7, interval: 4, raf: 5 },
    'AllEnterpriseModule|column filter popup|hide popup': { timeout: 4, interval: 4, raf: 5 },
    'AllEnterpriseModule|column filter popup|setup': { timeout: 26, interval: 5, raf: 20 },
    'AllEnterpriseModule|column filter popup|show column filter': { timeout: 9, interval: 5, raf: 8 },
    'AllEnterpriseModule|column menu|hide popup': { timeout: 5, interval: 4, raf: 5 },
    'AllEnterpriseModule|column menu|hide popup again': { timeout: 5, interval: 4, raf: 5 },
    'AllEnterpriseModule|column menu|setup': { timeout: 26, interval: 5, raf: 21 },
    'AllEnterpriseModule|column menu|show column menu': { timeout: 7, interval: 5, raf: 6 },
    'AllEnterpriseModule|column menu|show column menu on another column': { timeout: 7, interval: 5, raf: 6 },
    'AllEnterpriseModule|set filter|clear filter': { timeout: 14, interval: 4, raf: 12 },
    'AllEnterpriseModule|set filter|hide popup': { timeout: 4, interval: 4, raf: 4 },
    'AllEnterpriseModule|set filter|replace rowData with a set filter': { timeout: 17, interval: 4, raf: 12 },
    'AllEnterpriseModule|set filter|set filter model': { timeout: 11, interval: 4, raf: 8 },
    'AllEnterpriseModule|set filter|setup': { timeout: 26, interval: 5, raf: 21 },
    'AllEnterpriseModule|set filter|show set filter': { timeout: 9, interval: 5, raf: 8 },
    'AllEnterpriseModule|tooltips|data change under a shown tooltip': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|tooltips|hover 20 cells': { timeout: 30, interval: 4, raf: 4 },
    'AllEnterpriseModule|tooltips|setup': { timeout: 26, interval: 5, raf: 21 },
    'AllEnterpriseModule|tooltips|show one tooltip': { timeout: 7, interval: 4, raf: 5 },
};

type Measure = (phase: string, action: () => unknown) => Promise<void>;

interface Scenario {
    name: string;
    enterpriseOnly?: boolean;
    /** Tick length (ms) of the settle wait, for a scenario whose timers are real delays. */
    settleMs?: number;
    options: () => GridOptions;
    run: (api: GridApi, measure: Measure) => Promise<void>;
}

const plainColumns: ColDef[] = columnFields.map((field) => ({ field }));

const cells = () => Array.from(document.querySelectorAll<HTMLElement>('.ag-cell'));

const scenarios: Scenario[] = [
    {
        name: 'tooltips',
        options: () => ({
            columnDefs: columnFields.map((field) => ({ field, tooltip: true })),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        }),
        run: async (api, measure) => {
            // Synchronous, so the counts are the timers each hover schedules and not the test's own waits.
            await measure('hover 20 cells', () => {
                for (const cell of cells().slice(0, 20)) {
                    cell.dispatchEvent(new MouseEvent('mouseenter'));
                    cell.dispatchEvent(new MouseEvent('mouseleave'));
                }
            });
            await measure('show one tooltip', () => cells()[0].dispatchEvent(new MouseEvent('mouseenter')));
            await measure('data change under a shown tooltip', () => {
                api.applyTransaction({ update: [{ ...makeRows(0)[0], c0: -1 }] });
            });
        },
    },
    {
        name: 'column filter popup',
        options: () => ({
            columnDefs: plainColumns,
            defaultColDef: { filter: true },
            rowData: makeRows(0),
            getRowId: (p) => String(p.data.id),
        }),
        run: async (api, measure) => {
            await measure('show column filter', () => api.showColumnFilter('c0'));
            await measure('hide popup', () => api.hidePopupMenu());
        },
    },
    {
        name: 'column menu',
        enterpriseOnly: true,
        options: () => ({ columnDefs: plainColumns }),
        run: async (api, measure) => {
            await measure('show column menu', () => api.showColumnMenu('c0'));
            await measure('hide popup', () => api.hidePopupMenu());
            await measure('show column menu on another column', () => api.showColumnMenu('c1'));
            await measure('hide popup again', () => api.hidePopupMenu());
        },
    },
    {
        name: 'set filter',
        enterpriseOnly: true,
        options: () => ({
            columnDefs: columnFields.map((field) => ({ field, filter: 'agSetColumnFilter' })),
        }),
        run: async (api, measure) => {
            await measure('show set filter', () => api.showColumnFilter('c0'));
            await measure('set filter model', () =>
                api.setFilterModel({ c0: { filterType: 'set', values: ['0', '10', '20', '30'] } })
            );
            await measure('hide popup', () => api.hidePopupMenu());
            await measure('replace rowData with a set filter', () => api.setGridOption('rowData', makeRows(1000)));
            await measure('clear filter', () => api.setFilterModel(null));
        },
    },
];

describe.each([
    ['AllCommunityModule', [AllCommunityModule], false],
    ['AllEnterpriseModule', [AllEnterpriseModule], true],
])('timer counts, tooltips and popups: %s', (label, modules, enterprise) => {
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
                    await settleTimers(tracker, scenario.settleMs, phase);
                    measured.set(`${label}|${scenario.name}|${phase}`, tracker.read());
                };

                let api!: GridApi;
                await measure('setup', async () => {
                    api = await gridsManager.createGridAndWait('myGrid', {
                        getRowId: (p) => String(p.data.id),
                        rowData: makeRows(0),
                        ...scenario.options(),
                    });
                });
                await scenario.run(api, measure);

                checkTimerCounts(measured, CEILINGS, 'popups');
            } finally {
                tracker.stop();
            }
        }
    );
});
