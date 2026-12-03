import type { ColDef, GridApi, GridOptions, ValueGetterParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule]);

interface IPerson {
    name: string;
    city: string;
    country: string;
    job: string;
    age: number;
}

const rowData: IPerson[] = [
    { name: 'Alice', city: 'London', country: 'UK', job: 'Engineer', age: 34 },
    { name: 'Bruno', city: 'Lisbon', country: 'Portugal', job: 'Designer', age: 29 },
    { name: 'Chen', city: 'Shanghai', country: 'China', job: 'Analyst', age: 41 },
    { name: 'Dara', city: 'Dublin', country: 'Ireland', job: 'Teacher', age: 37 },
    { name: 'Elif', city: 'Istanbul', country: 'Turkey', job: 'Chef', age: 45 },
    { name: 'Farid', city: 'Cairo', country: 'Egypt', job: 'Pilot', age: 31 },
];

const sameDefinitionColumn: ColDef<IPerson> = {
    headerName: 'Same Definition Object',
    valueGetter: (params: ValueGetterParams<IPerson>) => params.data?.name,
};

let newColIdCount = 0;

function getNewColIdColumn(): ColDef<IPerson> {
    return {
        colId: `job_${++newColIdCount}`,
        headerName: 'New colId Each Time',
        headerClass: 'resets-header',
        valueGetter: (params: ValueGetterParams<IPerson>) => params.data?.job,
    };
}

function getColDefs(includeExtraColumn: boolean): ColDef<IPerson>[] {
    const colDefs: ColDef<IPerson>[] = [
        sameDefinitionColumn,
        {
            colId: 'cityCol',
            headerName: 'Matched by colId',
            valueGetter: (params: ValueGetterParams<IPerson>) => params.data?.city,
        },
        { field: 'country', headerName: 'Matched by field' },
        getNewColIdColumn(),
    ];
    if (includeExtraColumn) {
        colDefs.push({ field: 'age', headerName: 'Extra Column' });
    }
    return colDefs;
}

let gridApi: GridApi<IPerson>;

const gridOptions: GridOptions<IPerson> = {
    defaultColDef: {
        initialWidth: 120,
        wrapHeaderText: true,
        autoHeaderHeight: true,
    },
    columnDefs: getColDefs(false),
    rowData,
};

function onBtAddExtraColumn() {
    gridApi!.setGridOption('columnDefs', getColDefs(true));
}

function onBtRemoveExtraColumn() {
    gridApi!.setGridOption('columnDefs', getColDefs(false));
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
