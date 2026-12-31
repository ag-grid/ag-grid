import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ExcelExportModule, PivotModule, ShowValuesAsModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, ExcelExportModule, PivotModule, ShowValuesAsModule]);

let gridApi: GridApi;

function getColumnDefs(showValuesAs: string): ColDef[] {
    return [
        { field: 'region', rowGroup: true },
        { field: 'country', rowGroup: true },
        { field: 'year', pivot: true },
        { field: 'quarter', pivot: true },
        { field: 'sales', aggFunc: 'sum', showValuesAs },
    ];
}

const gridOptions: GridOptions = {
    pivotMode: true,
    columnDefs: getColumnDefs('percentOfGrandTotal'),
    defaultColDef: { flex: 1, minWidth: 100 },
    autoGroupColumnDef: { minWidth: 180 },
    groupDefaultExpanded: -1,
    pivotDefaultExpanded: -1,
    defaultExcelExportParams: {
        sheetName: 'Sales',
        exportAsExcelPivotTable: true,
    },
    rowData: [
        { region: 'Americas', country: 'Brazil', year: 2024, quarter: 'Q1', sales: 10 },
        { region: 'Americas', country: 'Brazil', year: 2024, quarter: 'Q2', sales: 10 },
        { region: 'Americas', country: 'Brazil', year: 2025, quarter: 'Q1', sales: 12 },
        { region: 'Americas', country: 'Brazil', year: 2025, quarter: 'Q2', sales: 8 },
        { region: 'Americas', country: 'Canada', year: 2024, quarter: 'Q1', sales: 15 },
        { region: 'Americas', country: 'Canada', year: 2024, quarter: 'Q2', sales: 5 },
        { region: 'Americas', country: 'Canada', year: 2025, quarter: 'Q1', sales: 5 },
        { region: 'Americas', country: 'Canada', year: 2025, quarter: 'Q2', sales: 5 },
        { region: 'Europe', country: 'France', year: 2024, quarter: 'Q1', sales: 5 },
        { region: 'Europe', country: 'France', year: 2024, quarter: 'Q2', sales: 10 },
        { region: 'Europe', country: 'France', year: 2025, quarter: 'Q1', sales: 10 },
        { region: 'Europe', country: 'France', year: 2025, quarter: 'Q2', sales: 5 },
    ],
};

function onModeChange() {
    const showValuesAs = document.querySelector<HTMLSelectElement>('#show-values-as')!.value;
    gridApi.setGridOption('columnDefs', getColumnDefs(showValuesAs));
}

function exportPivot() {
    gridApi.exportDataAsExcel();
}

document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
