import type { ColumnsToolPanelUserParams, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ColumnMenuModule, ColumnsToolPanelModule, ContextMenuModule, PivotModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnsToolPanelModule,
    ColumnMenuModule,
    ContextMenuModule,
    PivotModule,
]);

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs: [
        { headerName: 'Name', field: 'athlete', minWidth: 200 },
        { field: 'age', enableRowGroup: true },
        { field: 'country', minWidth: 200 },
        { field: 'year' },
        { field: 'date', suppressColumnsToolPanel: true, minWidth: 180 },
        { field: 'sport', minWidth: 200 },
        { field: 'gold', aggFunc: 'sum' },
        { field: 'silver', aggFunc: 'sum' },
        { field: 'bronze', aggFunc: 'sum' },
        { field: 'total', aggFunc: 'sum' },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 100,
        enablePivot: true,
    },
    autoGroupColumnDef: {
        minWidth: 200,
    },
    sideBar: {
        toolPanels: [
            {
                id: 'columns',
                labelDefault: 'Columns',
                labelKey: 'columns',
                iconKey: 'columns',
                toolPanel: 'agColumnsToolPanel',
                toolPanelParams: {
                    suppressRowGroups: true,
                    suppressValues: true,
                    suppressPivots: true,
                    suppressPivotMode: true,
                    suppressColumnFilter: true,
                    suppressColumnSelectAll: true,
                    suppressColumnExpandAll: true,
                } as ColumnsToolPanelUserParams,
            },
        ],
        defaultToolPanel: 'columns',
    },
};

function togglePivotModeSection() {
    const columnsToolPanel = gridApi!.getToolPanelInstance('columns')!;
    columnsToolPanel.setPivotModeSectionVisible(document.querySelector<HTMLInputElement>('#pivotModeSection')!.checked);
}

function toggleRowGroupsSection() {
    const columnsToolPanel = gridApi!.getToolPanelInstance('columns')!;
    columnsToolPanel.setRowGroupsSectionVisible(document.querySelector<HTMLInputElement>('#rowGroupsSection')!.checked);
}

function toggleValuesSection() {
    const columnsToolPanel = gridApi!.getToolPanelInstance('columns')!;
    columnsToolPanel.setValuesSectionVisible(document.querySelector<HTMLInputElement>('#valuesSection')!.checked);
}

function togglePivotSection() {
    const columnsToolPanel = gridApi!.getToolPanelInstance('columns')!;
    columnsToolPanel.setPivotSectionVisible(document.querySelector<HTMLInputElement>('#pivotSection')!.checked);
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
