import type { ColDef, DateFilterUserParams, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

import { getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, DateFilterModule]);

const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

const columnDefs: ColDef[] = [
    {
        field: 'startDate',
        filterParams: {
            minValidDate: '2000-01-01',
            maxValidDate: tomorrow,
        } as DateFilterUserParams,
    },
    {
        field: 'endDate',
        filterParams: {
            minValidYear: 2010,
            maxValidYear: 2030,
        } as DateFilterUserParams,
    },
];

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: columnDefs,
    defaultColDef: {
        flex: 1,
        minWidth: 150,
        filter: true,
    },
    rowData: getData(),
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
