import type { GridApi, GridOptions, GridState } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    GridStateModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import {
    ColumnMenuModule,
    ColumnsToolPanelModule,
    ContextMenuModule,
    DuplicateColumnsModule,
    RowGroupingModule,
} from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnMenuModule,
    ColumnsToolPanelModule,
    ContextMenuModule,
    DuplicateColumnsModule,
    GridStateModule,
    RowGroupingModule,
]);

let gridApi: GridApi<IOlympicData>;

const initialState: GridState = {
    rowGroup: { groupColIds: ['country'] },
    columnVisibility: { hiddenColIds: ['country'] },
    userColumns: [{ colId: 'goldCopy', type: 'duplicate', created: true, sourceColId: 'gold' }],
    aggregation: {
        aggregationModel: [
            { colId: 'gold', aggFunc: 'max' },
            { colId: 'goldCopy', aggFunc: 'min' },
        ],
    },
};

const gridOptions: GridOptions<IOlympicData> = {
    columnDefs: [
        { field: 'country', rowGroup: true, enableRowGroup: true, hide: true },
        { field: 'gold', enableValue: true, enableDuplicate: true },
        { field: 'silver', enableValue: true, enableDuplicate: true },
        { field: 'bronze', enableValue: true, enableDuplicate: true },
    ],
    defaultColDef: {
        flex: 1,
        minWidth: 180,
    },
    autoGroupColumnDef: {
        minWidth: 200,
    },
    sideBar: 'columns',
    initialState,
};

function resetToInitialState() {
    gridApi.setState(gridApi.getGridOption('initialState')!);
}

function clearAggregationsAndDuplicates() {
    gridApi.resetColumnState();
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
