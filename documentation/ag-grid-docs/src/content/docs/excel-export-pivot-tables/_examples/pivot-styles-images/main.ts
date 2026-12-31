import type { GridApi, GridOptions } from 'ag-grid-community';
import {
    CellStyleModule,
    ClientSideRowModelModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { ContextMenuModule, ExcelExportModule, PivotModule } from 'ag-grid-enterprise';

import { flags } from './flags';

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
        { field: 'country', rowGroup: true, cellClass: 'countryFlag' },
        { field: 'year', pivot: true },
        {
            field: 'sales',
            aggFunc: 'sum',
            cellClass: 'currency',
            cellClassRules: { low: ({ value }) => typeof value === 'number' && value < 50 },
        },
    ],
    defaultColDef: { flex: 1, minWidth: 100 },
    autoGroupColumnDef: {
        minWidth: 160,
        cellStyle: ({ value }) => ({
            backgroundImage: `url("${flags.get(value)}")`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: '20px 12px',
            backgroundPosition: '12px center',
            paddingLeft: '40px',
        }),
    },
    excelStyles: [
        { id: 'countryFlag', alignment: { indent: 3, vertical: 'Center' } },
        { id: 'currency', numberFormat: { format: '[$$-409]#,##0' } },
        { id: 'low', interior: { pattern: 'Solid', color: '#FFC7CE' } },
    ],
    defaultExcelExportParams: {
        sheetName: 'Sales',
        exportAsExcelPivotTable: true,
        rowHeight: 30,
        addImageToCell: (rowIndex, column, value) => {
            const base64 = column.getColId() === 'country' && flags.get(value);
            if (base64) {
                return {
                    image: {
                        id: value,
                        base64,
                        imageType: 'png',
                        width: 20,
                        height: 12,
                        position: { offsetX: 4, offsetY: 9 },
                    },
                };
            }
        },
    },
    rowData: [
        { country: 'France', year: 2023, sales: 40 },
        { country: 'France', year: 2023, sales: 35 },
        { country: 'France', year: 2024, sales: 120 },
        { country: 'Germany', year: 2023, sales: 25 },
        { country: 'Germany', year: 2024, sales: 60 },
        { country: 'Italy', year: 2023, sales: 45 },
        { country: 'Italy', year: 2024, sales: 30 },
    ],
};

function exportPivot() {
    gridApi!.exportDataAsExcel();
}

document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
