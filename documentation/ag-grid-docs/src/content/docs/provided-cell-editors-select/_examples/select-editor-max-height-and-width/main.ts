import type { ColDef, GridApi, GridOptions, SelectCellEditorUserParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ModuleRegistry,
    SelectEditorModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';

import { colors } from './colors';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, SelectEditorModule]);

const columnDefs: ColDef[] = [
    {
        headerName: 'Select Editor Without Max Height and Max Width',
        field: 'color',
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: {
            values: colors,
        } as SelectCellEditorUserParams,
    },
    {
        headerName: 'Select Editor With Max Height and Max Width',
        field: 'color',
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: {
            values: colors,
            valueListMaxHeight: 200,
            valueListMaxWidth: 150,
        } as SelectCellEditorUserParams,
    },
];

function getRandomNumber(min: number, max: number) {
    // min and max included
    return Math.floor(Math.random() * (max - min + 1) + min);
}

const data = Array.from(Array(20).keys()).map(() => {
    const color = colors[getRandomNumber(0, colors.length - 1)];
    return { color };
});

let gridApi: GridApi;

const gridOptions: GridOptions = {
    defaultColDef: {
        flex: 1,
        editable: true,
    },
    columnDefs: columnDefs,
    rowData: data,
};

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
