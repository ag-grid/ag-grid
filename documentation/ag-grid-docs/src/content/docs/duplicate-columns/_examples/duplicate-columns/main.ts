import type { ColDef, GridApi, GridOptions, GridState } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    ModuleRegistry,
    NumberFilterModule,
    createGrid,
    enableDevValidations,
} from 'ag-grid-community';
import { ColumnHeaderEditModule, ColumnMenuModule, DuplicateColumnsModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([
    ClientSideRowModelModule,
    ColumnHeaderEditModule,
    ColumnMenuModule,
    DuplicateColumnsModule,
    GridStateModule,
    NumberFilterModule,
]);

type SalesRow = {
    product: string;
    region: string;
    revenue: number;
    cost: number;
};

const columnDefs: ColDef<SalesRow>[] = [
    { field: 'product', minWidth: 180 },
    { field: 'region' },
    { field: 'revenue', filter: 'agNumberColumnFilter' },
    { field: 'cost', filter: 'agNumberColumnFilter' },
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
    initialState: {
        userColumns: [{ colId: 'revenueCopy', type: 'duplicate', created: true, sourceColId: 'revenue' }],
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

document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);
});
