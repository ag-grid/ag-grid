import type { ColDef, GridApi, GridOptions, TextFilterUserParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    TextFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, TextFilterModule]);

const columnDefs: ColDef[] = [
    {
        field: 'athlete',
        filterParams: {
            filterOptions: ['contains', 'notContains'],
            maxNumConditions: 1,
        } as TextFilterUserParams,
    },
    {
        field: 'country',
        filterParams: {
            filterOptions: ['contains'],
        } as TextFilterUserParams,
    },
    {
        field: 'sport',
        filterParams: {
            defaultOption: 'startsWith',
        } as TextFilterUserParams,
    },
];

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    defaultColDef: {
        flex: 1,
        filter: true,
    },
    columnDefs,
    rowData: null,
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
