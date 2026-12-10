import { act, cleanup, render, waitFor } from '@testing-library/react';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';
import type { CustomFilterDisplayProps } from 'ag-grid-react';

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
 * Ceilings per `module|scenario|phase`, 1.5× the count at the 37.0.0 baseline. The 100 rows are updated, so a timer
 * per row is over every entry; React draws only the viewport's rows, so per-cell counts are smaller than vanilla's.
 */
const CEILINGS: TimerCeilings = {
    'AllCommunityModule|auto height|setup': { timeout: 111, interval: 5, raf: 20 },
    'AllCommunityModule|auto height|transaction update all rows': { timeout: 7, interval: 4, raf: 5 },
    'AllCommunityModule|auto size columns|autoSizeAllColumns': { timeout: 10, interval: 4, raf: 10 },
    'AllCommunityModule|auto size columns|setup': { timeout: 27, interval: 5, raf: 21 },
    'AllCommunityModule|auto size columns|transaction update then autoSizeAllColumns': {
        timeout: 10,
        interval: 4,
        raf: 5,
    },
    'AllCommunityModule|base|move column': { timeout: 10, interval: 4, raf: 5 },
    'AllCommunityModule|base|refreshCells force': { timeout: 4, interval: 4, raf: 4 },
    'AllCommunityModule|base|replace rowData': { timeout: 7, interval: 4, raf: 5 },
    'AllCommunityModule|base|resize columns': { timeout: 8, interval: 4, raf: 6 },
    'AllCommunityModule|base|setup': { timeout: 24, interval: 5, raf: 21 },
    'AllCommunityModule|base|sort': { timeout: 9, interval: 4, raf: 6 },
    'AllCommunityModule|base|transaction update all rows': { timeout: 7, interval: 4, raf: 5 },
    'AllCommunityModule|custom cell renderer on every column|refreshCells force': { timeout: 4, interval: 4, raf: 4 },
    'AllCommunityModule|custom cell renderer on every column|replace rowData': { timeout: 7, interval: 4, raf: 5 },
    'AllCommunityModule|custom cell renderer on every column|setup': { timeout: 26, interval: 5, raf: 20 },
    'AllCommunityModule|custom cell renderer on every column|transaction update all rows': {
        timeout: 7,
        interval: 4,
        raf: 5,
    },
    'AllCommunityModule|custom filter|clear filter model': { timeout: 10, interval: 4, raf: 6 },
    'AllCommunityModule|custom filter|hide popup': { timeout: 5, interval: 4, raf: 5 },
    'AllCommunityModule|custom filter|set filter model': { timeout: 10, interval: 4, raf: 7 },
    'AllCommunityModule|custom filter|setup': { timeout: 27, interval: 5, raf: 21 },
    'AllCommunityModule|custom filter|show column filter': { timeout: 14, interval: 5, raf: 7 },
    'AllCommunityModule|row selection|deselect all': { timeout: 8, interval: 4, raf: 5 },
    'AllCommunityModule|row selection|select all': { timeout: 8, interval: 4, raf: 5 },
    'AllCommunityModule|row selection|setup': { timeout: 27, interval: 5, raf: 21 },
    'AllEnterpriseModule|auto height|setup': { timeout: 114, interval: 5, raf: 20 },
    'AllEnterpriseModule|auto height|transaction update all rows': { timeout: 9, interval: 4, raf: 5 },
    'AllEnterpriseModule|auto size columns|autoSizeAllColumns': { timeout: 10, interval: 4, raf: 10 },
    'AllEnterpriseModule|auto size columns|setup': { timeout: 29, interval: 5, raf: 21 },
    'AllEnterpriseModule|auto size columns|transaction update then autoSizeAllColumns': {
        timeout: 12,
        interval: 4,
        raf: 5,
    },
    'AllEnterpriseModule|base|move column': { timeout: 10, interval: 4, raf: 5 },
    'AllEnterpriseModule|base|refreshCells force': { timeout: 4, interval: 4, raf: 116 },
    'AllEnterpriseModule|base|replace rowData': { timeout: 9, interval: 4, raf: 117 },
    'AllEnterpriseModule|base|resize columns': { timeout: 8, interval: 4, raf: 6 },
    'AllEnterpriseModule|base|setup': { timeout: 29, interval: 5, raf: 23 },
    'AllEnterpriseModule|base|sort': { timeout: 10, interval: 4, raf: 6 },
    'AllEnterpriseModule|base|transaction update all rows': { timeout: 9, interval: 4, raf: 117 },
    'AllEnterpriseModule|custom cell renderer on every column|refreshCells force': { timeout: 4, interval: 4, raf: 4 },
    'AllEnterpriseModule|custom cell renderer on every column|replace rowData': { timeout: 9, interval: 4, raf: 5 },
    'AllEnterpriseModule|custom cell renderer on every column|setup': { timeout: 29, interval: 5, raf: 21 },
    'AllEnterpriseModule|custom cell renderer on every column|transaction update all rows': {
        timeout: 9,
        interval: 4,
        raf: 5,
    },
    'AllEnterpriseModule|custom filter|clear filter model': { timeout: 11, interval: 4, raf: 6 },
    'AllEnterpriseModule|custom filter|hide popup': { timeout: 4, interval: 4, raf: 4 },
    'AllEnterpriseModule|custom filter|set filter model': { timeout: 11, interval: 4, raf: 7 },
    'AllEnterpriseModule|custom filter|setup': { timeout: 29, interval: 5, raf: 21 },
    'AllEnterpriseModule|custom filter|show column filter': { timeout: 14, interval: 5, raf: 7 },
    'AllEnterpriseModule|master detail|collapse detail rows': { timeout: 14, interval: 4, raf: 8 },
    'AllEnterpriseModule|master detail|expand 5 detail rows': { timeout: 62, interval: 4, raf: 39 },
    'AllEnterpriseModule|master detail|setup': { timeout: 29, interval: 5, raf: 23 },
    'AllEnterpriseModule|row grouping|collapse all': { timeout: 10, interval: 4, raf: 6 },
    'AllEnterpriseModule|row grouping|expand all': { timeout: 10, interval: 4, raf: 6 },
    'AllEnterpriseModule|row grouping|setup': { timeout: 29, interval: 5, raf: 21 },
    'AllEnterpriseModule|row grouping|transaction update all rows': { timeout: 9, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|deselect all': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|select all': { timeout: 8, interval: 4, raf: 5 },
    'AllEnterpriseModule|row selection|setup': { timeout: 29, interval: 5, raf: 21 },
};

type Measure = (phase: string, action: () => unknown) => Promise<void>;

interface Scenario {
    name: string;
    enterpriseOnly?: boolean;
    options: (enterprise: boolean) => GridOptions;
    run: (api: GridApi, measure: Measure) => Promise<void>;
}

const plainColumns: ColDef[] = columnFields.map((field) => ({ field }));

const updateAllRows = (api: GridApi) => api.applyTransaction({ update: updateAllRowsData(api) });

const CustomCell = (props: { value: number }) => <span>{props.value}</span>;

const MinimumFilter = ({ model, onModelChange }: CustomFilterDisplayProps<any, any, number>) => {
    return <input type="number" value={model ?? ''} onChange={(e) => onModelChange(Number(e.target.value))} />;
};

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
        name: 'custom cell renderer on every column',
        options: () => ({ columnDefs: columnFields.map((field) => ({ field, cellRenderer: CustomCell })) }),
        run: async (api, measure) => {
            await measure('transaction update all rows', () => updateAllRows(api));
            await measure('refreshCells force', () => api.refreshCells({ force: true }));
            await measure('replace rowData', () => api.setGridOption('rowData', makeRows(REPLACED_ROWS_OFFSET)));
        },
    },
    {
        name: 'row selection',
        options: () => ({ columnDefs: plainColumns, rowSelection: { mode: 'multiRow' } }),
        run: async (api, measure) => {
            await measure('select all', () => api.selectAll());
            await measure('deselect all', () => api.deselectAll());
        },
    },
    {
        name: 'auto height',
        options: () => ({
            columnDefs: columnFields.map((field, i) => ({ field, autoHeight: i < 2, wrapText: i < 2 })),
        }),
        run: async (api, measure) => {
            await measure('transaction update all rows', () => updateAllRows(api));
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
    {
        name: 'custom filter',
        options: () => ({
            enableFilterHandlers: true,
            columnDefs: columnFields.map((field) => ({
                field,
                filter: { component: MinimumFilter, doesFilterPass: ({ data, model }: any) => data.c0 > model },
            })),
        }),
        run: async (api, measure) => {
            await measure('set filter model', () => api.setFilterModel({ c0: 100 }));
            await measure('clear filter model', () => api.setFilterModel(null));
            await measure('show column filter', () => api.showColumnFilter('c0'));
            await measure('hide popup', () => api.hidePopupMenu());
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
            rowData: makeRows(0).slice(0, 10),
        }),
        run: async (api, measure) => {
            // Taken first: expanding a row inserts its detail row, which shifts every index after it.
            const masters = [0, 1, 2, 3, 4].map((i) => api.getDisplayedRowAtIndex(i)!);
            await measure('expand 5 detail rows', () => {
                masters.forEach((node) => node.setExpanded(true));
            });
            expect(masters.every((node) => node.expanded)).toBe(true);
            await measure('collapse detail rows', () => {
                masters.forEach((node) => node.setExpanded(false));
            });
        },
    },
];

describe.each([
    ['AllCommunityModule', [AllCommunityModule], false],
    ['AllEnterpriseModule', [AllEnterpriseModule], true],
])('timer counts (React): %s', (label, modules, enterprise) => {
    beforeAll(() => {
        mockGridLayout.init();
    });

    afterEach(() => cleanup());

    it.each(scenarios.filter((s) => enterprise || !s.enterpriseOnly))(
        'schedules a bounded number of timers: $name',
        async (scenario) => {
            const restoreLayout = scenario.name === 'auto height' ? mockCellWrapperHeights() : undefined;
            const tracker = trackTimers();
            try {
                const measured = new Map<string, TimerCounts>();
                const measure: Measure = async (phase, action) => {
                    tracker.reset();
                    await act(async () => {
                        await action();
                    });
                    await settleTimers(tracker, 0, phase, (tick) => act(tick));
                    measured.set(`${label}|${scenario.name}|${phase}`, tracker.read());
                };

                let api: GridApi | undefined;
                await measure('setup', () => {
                    render(
                        <AgGridReact
                            modules={modules}
                            getRowId={(p) => String(p.data.id)}
                            rowData={makeRows(0)}
                            {...scenario.options(enterprise)}
                            onGridReady={(e) => {
                                api = e.api;
                            }}
                        />
                    );
                });
                // Polled outside any measured window: testing-library's own timers would count.
                await waitFor(() => expect(api).toBeDefined());
                await waitFor(() => expect(document.querySelector('.ag-row .ag-cell')).not.toBeNull());
                await scenario.run(api!, measure);

                checkTimerCounts(measured, CEILINGS, 'react');
            } finally {
                tracker.stop();
                restoreLayout?.();
            }
        }
    );
});
