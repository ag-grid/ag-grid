import type { ColDef, GridApi, GridOptions, NumberFilterUserParams, ValueGetterParams } from 'ag-grid-community';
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

ModuleRegistry.registerModules([TextFilterModule, ClientSideRowModelModule, NumberFilterModule]);

const originalColumnDefs: ColDef[] = [
    { field: 'athlete' },
    {
        field: 'age',
        maxWidth: 120,
        filter: 'agNumberColumnFilter',
        filterParams: {
            includeBlanksInEquals: false,
            includeBlanksInNotEqual: false,
            includeBlanksInLessThan: false,
            includeBlanksInGreaterThan: false,
            includeBlanksInRange: false,
        } as NumberFilterUserParams,
    },
    {
        headerName: 'Description',
        valueGetter: (params: ValueGetterParams) => `Age is ${params.data.age}`,
        minWidth: 340,
    },
];

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: originalColumnDefs,
    defaultColDef: {
        flex: 1,
        minWidth: 100,
    },
    rowData: [
        {
            athlete: 'Alberto Gutierrez',
            age: 36,
        },
        {
            athlete: 'Niall Crosby',
            age: 40,
        },
        {
            athlete: 'Sean Landsman',
            age: null,
        },
        {
            athlete: 'Robert Clarke',
            age: undefined,
        },
        {
            athlete: 'Kirsten Flipkens',
            age: '',
        },
    ],
};

function updateParams(toChange: string) {
    const value: boolean = (document.getElementById(`checkbox${toChange}`) as HTMLInputElement).checked;
    originalColumnDefs[1].filterParams[`includeBlanksIn${toChange}`] = value;

    gridApi!.setGridOption('columnDefs', originalColumnDefs);
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
