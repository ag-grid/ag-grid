import type { ExcelExportParams, ExcelRow, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    NumberFilterModule,
    TextFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { ColumnMenuModule, ContextMenuModule, ExcelExportModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    TextFilterModule,
    NumberFilterModule,
    ClientSideRowModelModule,
    ExcelExportModule,
    ColumnMenuModule,
    ContextMenuModule,
]);

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs: [
        { field: 'athlete', minWidth: 200 },
        { field: 'country', minWidth: 200 },
        { field: 'sport', minWidth: 150 },
        { field: 'gold' },
        { field: 'silver' },
        { field: 'bronze' },
        { field: 'total' },
    ],

    defaultColDef: {
        filter: true,
        minWidth: 100,
        flex: 1,
    },

    excelStyles: [{ id: 'wrapped', alignment: { wrapText: true } }],
    popupParent: document.body,
};

const getRows: () => ExcelRow[] = () => [
    {
        height: 40,
        cells: [
            {
                styleId: 'wrapped',
                data: { type: 'String', value: 'Olympic results\nMedals by athlete' },
            },
            { data: { type: 'String', value: 'Commas, and "quotes"' } },
        ],
    },
    {
        cells: [{ data: { type: 'String', value: 'Gold medals' } }, { data: { type: 'Formula', value: '=SUM(D:D)' } }],
    },
];

const getBoolean = (inputSelector: string) => !!(document.querySelector(inputSelector) as HTMLInputElement).checked;

const getParams: () => ExcelExportParams = () => ({
    prependContent: getBoolean('#prependContent') ? getRows() : undefined,
    appendContent: getBoolean('#appendContent') ? getRows() : undefined,
});

function onBtExport() {
    gridApi!.exportDataAsExcel(getParams());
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
