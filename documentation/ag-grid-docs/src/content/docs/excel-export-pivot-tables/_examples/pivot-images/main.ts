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
        { field: 'gold', aggFunc: 'sum' },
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
    excelStyles: [{ id: 'countryFlag', alignment: { indent: 3, vertical: 'Center' } }],
    defaultExcelExportParams: {
        sheetName: 'Medals',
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
        { country: 'France', year: 2020, gold: 2 },
        { country: 'France', year: 2024, gold: 3 },
        { country: 'Germany', year: 2020, gold: 1 },
        { country: 'Germany', year: 2024, gold: 2 },
        { country: 'Italy', year: 2020, gold: 3 },
        { country: 'Italy', year: 2024, gold: 2 },
    ],
};

function exportPivot() {
    gridApi!.exportDataAsExcel();
}

document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
