import type {
    ColDef,
    FilterChangedEvent,
    FilterOpenedEvent,
    FilterUiChangedEvent,
    GridApi,
    GridOptions,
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

const columnDefs: ColDef[] = [
    {
        field: 'athlete',
        filter: 'agTextColumnFilter',
        filterParams: {
            buttons: ['reset', 'apply'],
        } as TextFilterUserParams,
    },
    {
        field: 'age',
        maxWidth: 100,
        filter: 'agNumberColumnFilter',
        filterParams: {
            buttons: ['apply', 'reset'],
            closeOnApply: true,
        } as NumberFilterUserParams,
    },
    {
        field: 'country',
        filter: 'agTextColumnFilter',
        filterParams: {
            buttons: ['clear', 'apply'],
        } as TextFilterUserParams,
    },
    {
        field: 'year',
        filter: 'agNumberColumnFilter',
        filterParams: {
            buttons: ['apply', 'cancel'],
            closeOnApply: true,
        } as NumberFilterUserParams,
        maxWidth: 100,
    },
    { field: 'sport' },
    { field: 'gold', filter: 'agNumberColumnFilter' },
    { field: 'silver', filter: 'agNumberColumnFilter' },
    { field: 'bronze', filter: 'agNumberColumnFilter' },
    { field: 'total', filter: 'agNumberColumnFilter' },
];

let gridApi: GridApi<IOlympicData>;

const gridOptions: GridOptions<IOlympicData> = {
    enableFilterHandlers: true,
    columnDefs: columnDefs,
    defaultColDef: {
        flex: 1,
        minWidth: 150,
        filter: true,
    },
    onFilterOpened: onFilterOpened,
    onFilterChanged: onFilterChanged,
    onFilterUiChanged: onFilterUiChanged,
};

function onFilterOpened(e: FilterOpenedEvent) {
    console.log('onFilterOpened', e);
}

function onFilterChanged(e: FilterChangedEvent) {
    console.log('onFilterChanged', e);
    console.log('gridApi.getFilterModel() =>', e.api.getFilterModel());
}

function onFilterUiChanged(e: FilterUiChangedEvent) {
    console.log('onFilterUiChanged', e);
    console.log('applied model =>', e.api.getColumnFilterModel(e.column));
    console.log('unapplied model =>', e.api.getColumnFilterModel(e.column, true));
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
