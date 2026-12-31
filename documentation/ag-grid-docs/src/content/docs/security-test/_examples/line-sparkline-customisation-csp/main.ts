import type { AgSparklineOptions } from 'ag-charts-community';
import { AgChartsCommunityModule } from 'ag-charts-community';

import type { GridApi, GridOptions, SparklineCellRendererUserParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ClipboardModule, ContextMenuModule, SparklinesModule } from 'ag-grid-enterprise';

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

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [
        { field: 'symbol', maxWidth: 120 },
        { field: 'name', minWidth: 250 },
        {
            field: 'change',
            cellRenderer: 'agSparklineCellRenderer',
            cellRendererParams: {
                sparklineOptions: {
                    type: 'line',
                    stroke: 'rgb(124, 255, 178)',
                    strokeWidth: 2,
                    marker: {
                        enabled: true,
                        size: 0,
                        itemStyler: (params: any) => {
                            if (params.highlightState === 'highlighted-item') {
                                return {
                                    size: 7,
                                };
                            }
                        },
                    },
                    highlight: {
                        highlightedItem: {
                            fill: 'rgb(124, 255, 178)',
                            strokeWidth: 0,
                        },
                    },
                    padding: {
                        top: 5,
                        bottom: 5,
                    },
                } as AgSparklineOptions,
            } as SparklineCellRendererUserParams,
        },
        {
            field: 'volume',

            maxWidth: 140,
        },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 100,
    },
    rowHeight: 50,
    styleNonce: 'ABCDEF',
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/sparklines-data.json')
        .then((response) => response.json())
        .then((data: any[]) => gridApi.setGridOption('rowData', data.slice(0, 1)));
});
