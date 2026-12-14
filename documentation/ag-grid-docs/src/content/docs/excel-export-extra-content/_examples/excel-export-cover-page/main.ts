import type { GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    CsvExportModule,
    ModuleRegistry,
    NumberFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { ColumnMenuModule, ContextMenuModule, ExcelExportModule, SetFilterModule } from 'ag-grid-enterprise';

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
    SetFilterModule,
]);

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    defaultColDef: {
        filter: true,
        minWidth: 100,
        flex: 1,
    },

    columnDefs: [
        { field: 'athlete', minWidth: 200 },
        { field: 'country', minWidth: 200 },
        { field: 'sport', minWidth: 150 },
        { field: 'gold', hide: true },
        { field: 'silver', hide: true },
        { field: 'bronze', hide: true },
        { field: 'total', hide: true },
    ],

    excelStyles: [
        {
            id: 'coverHeading',
            font: {
                size: 26,
                bold: true,
            },
        },
        {
            id: 'coverText',
            font: {
                size: 14,
            },
        },
    ],
};

function onBtExport() {
    const cover = gridApi!.getSheetDataForExcel({
        sheetName: 'Cover',
        tabColor: '#166534',
        skipColumnHeaders: true,
        shouldRowBeSkipped: () => true,
        prependContent: [
            {
                height: 40,
                cells: [
                    {
                        styleId: 'coverHeading',
                        mergeAcross: 2,
                        data: { type: 'String', value: 'Olympic medal winners' },
                    },
                ],
            },
            {
                height: 30,
                cells: [
                    {
                        styleId: 'coverText',
                        mergeAcross: 2,
                        data: { type: 'String', value: 'Results from 2000 to 2012' },
                    },
                ],
            },
        ],
    })!;

    const results = gridApi!.getSheetDataForExcel({
        sheetName: 'Results',
        tabColor: '#2563EB',
        prependContent: [{ cells: [{ data: { type: 'String', value: 'Athletes by event' } }] }],
        appendContent: [{ cells: [{ data: { type: 'String', value: 'End of results' } }] }],
    })!;

    gridApi!.exportMultipleSheetsAsExcel({ data: [cover, results], fileName: 'ag-grid.xlsx' });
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
