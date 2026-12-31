import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ContextMenuModule, ExcelExportModule, PivotModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, ContextMenuModule, ExcelExportModule, PivotModule]);

let gridApi: GridApi;

const gridOptions: GridOptions = {
    pivotMode: true,
    columnDefs: [
        { field: 'sport' },
        { field: 'country', rowGroup: true },
        { field: 'year', pivot: true },
        { field: 'gold', aggFunc: 'sum' },
    ],
    defaultColDef: { flex: 1, minWidth: 100 },
    defaultExcelExportParams: {
        sheetName: 'Medals',
        exportAsExcelPivotTable: true,
        columnKeys: ['sport', 'country', 'year', 'gold'],
    },
    rowData: [
        { sport: 'Swimming', country: 'Australia', year: 2024, gold: 3 },
        { sport: 'Cycling', country: 'Australia', year: 2024, gold: 1 },
        { sport: 'Judo', country: 'Brazil', year: 2024, gold: 2 },
        { sport: 'Swimming', country: 'Canada', year: 2024, gold: 2 },
    ],
};

function exportPivot() {
    gridApi!.exportDataAsExcel();
}

document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
