import type { AgSparklineOptions } from 'ag-charts-community';
import { AgChartsCommunityModule } from 'ag-charts-community';

import type { GridApi, GridOptions, SparklineCellRendererUserParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ClipboardModule, ContextMenuModule, SparklinesModule } from 'ag-grid-enterprise';

function escapeHtml(value: unknown): string {
    return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    SparklinesModule.with(AgChartsCommunityModule),
    ClipboardModule,
    ContextMenuModule,
]);

const body = document.body;

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [
        { field: 'symbol', maxWidth: 100 },
        { field: 'name', minWidth: 250 },
        {
            field: 'change',
            cellRenderer: 'agSparklineCellRenderer',
            cellRendererParams: {
                sparklineOptions: {
                    type: 'line',
                    stroke: 'rgb(94,94,224)',
                    tooltip: {
                        renderer: tooltipRenderer,
                    },
                } as AgSparklineOptions,
            } as SparklineCellRendererUserParams,
        },
        {
            field: 'volume',

            minWidth: 160,
            maxWidth: 160,
        },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 100,
    },
    rowHeight: 50,
};

function tooltipRenderer(params: any) {
    const { yValue, context } = params;
    return `<div class='my-custom-tooltip my-custom-tooltip-arrow'>
              <div class='tooltip-title'>${escapeHtml(context.data.symbol)}</div>
              <div class='tooltip-content'>
                <div>Change: ${escapeHtml(yValue)}</div>
                <div>Volume: ${escapeHtml(context.data.volume)}</div>
              </div>
          </div>`;
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/sparklines-tooltips-data.json')
        .then((response) => response.json())
        .then((data: any[]) => gridApi.setGridOption('rowData', data));
});
