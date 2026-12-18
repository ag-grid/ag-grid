import type {
    ColDef,
    GridApi,
    GridOptions,
    IFilterPlaceholderFunctionParams,
    NumberFilterUserParams,
    TextFilterUserParams,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    NumberFilterModule,
    TextFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, TextFilterModule, NumberFilterModule]);

const columnDefs: ColDef<IOlympicData>[] = [
    {
        field: 'athlete',
    },
    {
        field: 'country',
        filter: 'agTextColumnFilter',
        filterParams: {
            filterPlaceholder: 'Country...',
        } as TextFilterUserParams,
    },
    {
        field: 'sport',
        filter: 'agTextColumnFilter',
        filterParams: {
            filterPlaceholder: (params: IFilterPlaceholderFunctionParams) => {
                const { filterOptionKey, placeholder } = params;
                return `${filterOptionKey} - ${placeholder}`;
            },
        } as TextFilterUserParams,
    },
    {
        field: 'total',
        filter: 'agNumberColumnFilter',
        filterParams: {
            filterPlaceholder: (params: IFilterPlaceholderFunctionParams) => {
                const { filterOption } = params;
                return `${filterOption} total`;
            },
        } as NumberFilterUserParams,
    },
];

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    defaultColDef: {
        flex: 1,
        filter: true,
    },
    columnDefs: columnDefs,
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data) => gridApi!.setGridOption('rowData', data));
});
