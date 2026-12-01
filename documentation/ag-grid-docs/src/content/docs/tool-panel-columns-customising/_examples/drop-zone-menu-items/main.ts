import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ColumnsToolPanelModule, RowGroupingModule, ShowValuesAsModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnsToolPanelModule,
    RowGroupingModule,
    ShowValuesAsModule,
]);

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs: [
        { field: 'country', rowGroup: true, hide: true },
        { field: 'sport', enableRowGroup: true },
        { field: 'gold', aggFunc: 'sum', enableValue: true, enableShowValuesAs: true },
        { field: 'silver', aggFunc: 'sum', enableValue: true, enableShowValuesAs: true },
        { field: 'bronze', enableValue: true, enableShowValuesAs: true },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 120,
    },
    autoGroupColumnDef: {
        minWidth: 200,
    },
    sideBar: {
        toolPanels: ['columns'],
        defaultToolPanel: 'columns',
    },
    getColumnDropZoneMenuItems: (params) =>
        params.source === 'aggregation'
            ? [
                  ...params.defaultItems,
                  'separator',
                  {
                      name: 'Show details',
                      action: () => {
                          document.querySelector<HTMLElement>('#status')!.textContent =
                              `Details for ${params.column.getColId()}`;
                      },
                  },
              ]
            : params.defaultItems,
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
