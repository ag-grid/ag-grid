import type {
    ExcelExportParams,
    GridApi,
    GridOptions,
    ProcessCellForExportParams,
    ProcessRowGroupForExportParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    CsvExportModule,
    ModuleRegistry,
    NumberFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import {
    ColumnMenuModule,
    ContextMenuModule,
    ExcelExportModule,
    RowGroupingModule,
    SetFilterModule,
} from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    NumberFilterModule,
    ClientSideRowModelModule,
    CsvExportModule,
    ExcelExportModule,
    ColumnMenuModule,
    ContextMenuModule,
    RowGroupingModule,
    SetFilterModule,
]);

const getParams: () => ExcelExportParams = () => ({
    processCellCallback(params: ProcessCellForExportParams): string {
        const value = params.value;
        return value === undefined ? '' : `_${value}_`;
    },
    processRowGroupCallback(params: ProcessRowGroupForExportParams): string {
        return 'Country: ' + params.node.key;
    },
    shouldRowBeSkipped: ({ node }) => !!node.footer,
    getCustomContentBelowRow: ({ node }) => {
        if (node.group) {
            return [{ cells: [{ data: { type: 'String', value: 'Athletes: ' + node.allChildrenCount } }] }];
        }
    },
});

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs: [
        { field: 'athlete', minWidth: 200 },
        { field: 'country', minWidth: 200, rowGroup: true, hide: true },
        { field: 'sport', minWidth: 150 },
        { field: 'gold', aggFunc: 'sum' },
    ],

    defaultColDef: {
        filter: true,
        minWidth: 150,
        flex: 1,
    },

    groupTotalRow: 'bottom',
    grandTotalRow: 'bottom',

    popupParent: document.body,
    defaultExcelExportParams: getParams(),
};

function onBtExport() {
    gridApi!.exportDataAsExcel();
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/small-olympic-winners.json')
        .then((response) => response.json())
        .then((data) =>
            gridApi!.setGridOption(
                'rowData',
                data.filter((rec: any) => rec.country != null)
            )
        );
});
