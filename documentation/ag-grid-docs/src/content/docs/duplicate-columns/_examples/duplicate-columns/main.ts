import type { ColDef, GridApi, GridOptions, GridState } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    ModuleRegistry,
    NumberFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { ColumnMenuModule, DuplicateColumnsModule, RowGroupingModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnMenuModule,
    DuplicateColumnsModule,
    GridStateModule,
    NumberFilterModule,
    RowGroupingModule,
]);

type SalesRow = {
    product: string;
    region: string;
    revenue: number;
    cost: number;
};

const columnDefs: ColDef<SalesRow>[] = [
    { field: 'product', minWidth: 180 },
    { field: 'region', rowGroup: true, hide: true },
    { field: 'revenue', filter: 'agNumberColumnFilter', aggFunc: 'sum' },
    { field: 'cost', filter: 'agNumberColumnFilter', aggFunc: 'sum' },
];

const rowData: SalesRow[] = [
    { product: 'Solar panel kit', region: 'North', revenue: 142000, cost: 96000 },
    { product: 'Smart thermostat', region: 'South', revenue: 78000, cost: 52000 },
    { product: 'Battery pack', region: 'East', revenue: 126000, cost: 101000 },
    { product: 'EV charger', region: 'West', revenue: 92000, cost: 61000 },
    { product: 'Heat pump', region: 'North', revenue: 168000, cost: 119000 },
    { product: 'Inverter unit', region: 'South', revenue: 88000, cost: 57000 },
    { product: 'Wind turbine kit', region: 'East', revenue: 232000, cost: 171000 },
    { product: 'Solar tile roof', region: 'West', revenue: 198000, cost: 144000 },
];

let gridApi: GridApi<SalesRow>;
let savedState: GridState | undefined;

const gridOptions: GridOptions<SalesRow> = {
    columnDefs,
    rowData,
    defaultColDef: {
        flex: 1,
        minWidth: 120,
        enableDuplicate: true,
    },
    autoGroupColumnDef: {
        minWidth: 160,
    },
    groupDefaultExpanded: -1,
    initialState: {
        rowGroup: { groupColIds: ['region'] },
        columnVisibility: { hiddenColIds: ['region'] },
        userColumns: [{ colId: 'revenueCopy', type: 'duplicate', created: true, sourceColId: 'revenue' }],
        aggregation: {
            aggregationModel: [
                { colId: 'revenue', aggFunc: 'sum' },
                { colId: 'revenueCopy', aggFunc: 'avg' },
                { colId: 'cost', aggFunc: 'sum' },
            ],
        },
    },
};

function saveState() {
    savedState = gridApi.getState();
}

function restoreState() {
    if (!savedState) {
        return;
    }
    gridApi.setState(savedState);
}

function addCostCopy() {
    const state = gridApi.getState();
    const userColumns = (state.userColumns ?? []).filter((userColumn) => userColumn.colId !== 'costCopy');
    userColumns.push({ colId: 'costCopy', type: 'duplicate', created: true, sourceColId: 'cost' });
    gridApi.setState({ ...state, userColumns });
}

function removeCopies() {
    gridApi.setState({ ...gridApi.getState(), userColumns: [] });
}

document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
