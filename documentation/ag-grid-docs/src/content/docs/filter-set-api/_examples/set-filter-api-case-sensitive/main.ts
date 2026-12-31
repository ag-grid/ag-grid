import type {
    FirstDataRenderedEvent,
    GridApi,
    GridOptions,
    ICellRendererParams,
    SetFilterHandler,
    SetFilterUserParams,
} from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ColumnMenuModule, ContextMenuModule, FiltersToolPanelModule, SetFilterModule } from 'ag-grid-enterprise';

import { getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    FiltersToolPanelModule,
    ColumnMenuModule,
    ContextMenuModule,
    SetFilterModule,
]);

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [
        {
            headerName: 'Case-Insensitive (default)',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: false,
                cellRenderer: colourCellRenderer,
            } as SetFilterUserParams,
        },
        {
            headerName: 'Case-Sensitive Values',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: true,
                cellRenderer: colourCellRenderer,
            } as SetFilterUserParams,
        },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 225,
        cellRenderer: colourCellRenderer,
        floatingFilter: true,
    },
    sideBar: 'filters',
    onFirstDataRendered: onFirstDataRendered,
    rowData: getData(),
};

const FIXED_STYLES =
    'vertical-align: middle; border: 1px solid black; margin: 3px; display: inline-block; width: 10px; height: 10px';

const FILTER_TYPES: Record<string, string> = {
    insensitive: 'colour',
    sensitive: 'colour_1',
};

function colourCellRenderer(params: ICellRendererParams) {
    if (!params.value || params.value === '(Select All)') {
        return params.value;
    }

    const eSwatch = document.createElement('div');
    eSwatch.style.cssText = FIXED_STYLES;
    eSwatch.style.backgroundColor = params.value.toLowerCase();
    const eGui = document.createElement('span');
    eGui.append(eSwatch, params.value);
    return eGui;
}

function setModel(type: string) {
    gridApi!.setColumnFilterModel(FILTER_TYPES[type], { values: MANGLED_COLOURS }).then(() => {
        gridApi!.onFilterChanged();
    });
}

function getModel(type: string) {
    console.log(JSON.stringify(gridApi!.getColumnFilterModel(FILTER_TYPES[type]), null, 2));
}

function setFilterValues(type: string) {
    const handler = gridApi!.getColumnFilterHandler<SetFilterHandler>(FILTER_TYPES[type]);
    handler!.setFilterValues(MANGLED_COLOURS);
}

function getValues(type: string) {
    const handler = gridApi!.getColumnFilterHandler<SetFilterHandler>(FILTER_TYPES[type]);
    console.log(JSON.stringify(handler!.getFilterValues(), null, 2));
}

function reset(type: string) {
    const handler = gridApi!.getColumnFilterHandler<SetFilterHandler>(FILTER_TYPES[type]);
    handler!.resetFilterValues();
    gridApi!.setColumnFilterModel(FILTER_TYPES[type], null).then(() => {
        gridApi!.onFilterChanged();
    });
}

var MANGLED_COLOURS = ['ReD', 'OrAnGe', 'WhItE', 'YeLlOw'];

function onFirstDataRendered(params: FirstDataRenderedEvent) {
    params.api.getToolPanelInstance('filters')!.expandFilters();
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
