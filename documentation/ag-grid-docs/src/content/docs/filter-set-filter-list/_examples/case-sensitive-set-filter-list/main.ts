import type {
    FirstDataRenderedEvent,
    GridApi,
    GridOptions,
    ICellRendererParams,
    ISetFilterParams,
    SetFilterUi,
} from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import {
    ColumnMenuModule,
    ColumnsToolPanelModule,
    ContextMenuModule,
    FiltersToolPanelModule,
    SetFilterModule,
} from 'ag-grid-enterprise';

import { getData } from './data';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnsToolPanelModule,
    FiltersToolPanelModule,
    ColumnMenuModule,
    ContextMenuModule,
    SetFilterModule,
]);

let gridApi: GridApi;

const gridOptions: GridOptions = {
    columnDefs: [
        {
            colId: 'insensitive',
            headerName: 'Case-Insensitive (default)',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: false,
                cellRenderer: colourCellRenderer,
            } as ISetFilterParams,
        },
        {
            colId: 'sensitive',
            headerName: 'Case-Sensitive Values',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: true,
                cellRenderer: colourCellRenderer,
            } as ISetFilterParams,
        },
        {
            colId: 'sensitiveSearch',
            headerName: 'Case-Sensitive Values + Search',
            field: 'colour',
            filter: 'agSetColumnFilter',
            filterParams: {
                caseSensitive: true,
                miniFilterCaseSensitive: true,
                cellRenderer: colourCellRenderer,
            } as ISetFilterParams,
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

function colourCellRenderer(params: ICellRendererParams) {
    if (!params.value || params.value === '(Select All)') {
        return params.value;
    }

    return `<div style="background-color: ${params.value.toLowerCase()}; ${FIXED_STYLES}"></div>${params.value}`;
}

function setMiniFilters(value: string | null) {
    ['insensitive', 'sensitive', 'sensitiveSearch'].forEach((colId) => {
        gridApi!.getColumnFilterInstance<SetFilterUi>(colId).then((filter) => {
            filter!.setMiniFilter(value);
        });
    });
}

function searchFor(text: string) {
    gridApi!.openToolPanel('filters');
    gridApi!.getToolPanelInstance('filters')!.expandFilters();
    setMiniFilters(text);
}

function clearSearches() {
    setMiniFilters(null);
}

function onFirstDataRendered(params: FirstDataRenderedEvent) {
    params.api.getToolPanelInstance('filters')!.expandFilters();
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
