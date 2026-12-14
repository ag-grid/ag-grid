import type { GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    RenderApiModule,
    RowAutoHeightModule,
    RowSelectionModule,
    TextFilterModule,
    TooltipModule,
    createGrid,
    enableDevValidations,
    themeOpal,
} from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    RenderApiModule,
    RowAutoHeightModule,
    RowSelectionModule,
    TextFilterModule,
    TooltipModule,
]);

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    theme: themeOpal,
    loadThemeGoogleFonts: true,
    columnDefs: [
        { field: 'athlete', filter: true },
        { field: 'country', filter: true },
        { field: 'sport', filter: true },
        { field: 'year' },
        {
            field: 'total',
            headerName: 'Total Medals',
            headerTooltip: 'Gold, silver and bronze medals combined',
            tooltip: (params) =>
                params.data
                    ? `Gold ${params.data.gold}, silver ${params.data.silver}, bronze ${params.data.bronze}`
                    : undefined,
        },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 140,
        wrapText: true,
        autoHeight: true,
        wrapHeaderText: true,
        autoHeaderHeight: true,
    },
    rowSelection: { mode: 'multiRow' },
    ensureDomOrder: true,
    tooltipTrigger: 'hoverOrFocus',
    suppressColumnMoveAnimation: reduceMotion,
    onGridReady: (params) => params.api.setGridAriaProperty('label', 'Olympic medal winners'),
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
