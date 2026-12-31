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
        { field: 'country', rowGroup: true },
        { field: 'year', pivot: true },
        { field: 'gold', aggFunc: 'sum' },
    ],
    defaultColDef: { flex: 1, minWidth: 100 },
    pivotRowTotals: 'after',
    grandTotalRow: 'bottom',
    defaultExcelExportParams: {
        sheetName: 'Medals',
        exportAsExcelPivotTable: true,
    },
    rowData: [
        { country: 'Australia', year: 2020, gold: 2 },
        { country: 'Australia', year: 2024, gold: 3 },
        { country: 'Australia', year: 2024, gold: 1 },
        { country: 'Brazil', year: 2020, gold: 1 },
        { country: 'Brazil', year: 2024, gold: 2 },
        { country: 'Canada', year: 2020, gold: 3 },
        { country: 'Canada', year: 2024, gold: 2 },
    ],
};

function exportPivot() {
    gridApi!.exportDataAsExcel();
}

function exportSnapshot() {
    gridApi!.exportDataAsExcel({ exportAsExcelPivotTable: false });
}

document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
