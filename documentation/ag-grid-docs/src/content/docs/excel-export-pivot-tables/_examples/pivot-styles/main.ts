import type { GridApi, GridOptions } from 'ag-grid-community';
import {
    CellStyleModule,
    ClientSideRowModelModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { ContextMenuModule, ExcelExportModule, PivotModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    enableDevValidations();
}

ModuleRegistry.registerModules([
    CellStyleModule,
    ClientSideRowModelModule,
    ContextMenuModule,
    ExcelExportModule,
    PivotModule,
]);

let gridApi: GridApi;

const gridOptions: GridOptions = {
    pivotMode: true,
    columnDefs: [
        { field: 'country', rowGroup: true },
        { field: 'year', pivot: true },
        {
            field: 'amount',
            aggFunc: 'sum',
            cellClass: 'currency',
            cellClassRules: { low: ({ value }) => typeof value === 'number' && value < 50 },
        },
    ],
    excelStyles: [
        { id: 'currency', numberFormat: { format: '[$$-409]#,##0' } },
        { id: 'low', interior: { pattern: 'Solid', color: '#FFC7CE' } },
    ],
    defaultColDef: { flex: 1, minWidth: 100 },
    defaultExcelExportParams: {
        sheetName: 'Sales',
        exportAsExcelPivotTable: true,
    },
    rowData: [
        { country: 'Australia', year: 2024, amount: 40 },
        { country: 'Australia', year: 2024, amount: 35 },
        { country: 'Brazil', year: 2024, amount: 25 },
    ],
};

function exportPivot() {
    gridApi!.exportDataAsExcel();
}

document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
