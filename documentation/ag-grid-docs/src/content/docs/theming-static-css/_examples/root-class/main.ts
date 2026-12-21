import type { ColDef, FirstDataRenderedEvent, GridOptions } from 'ag-grid-community';
import {
    AllCommunityModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
    staticCssTheme,
} from 'ag-grid-community';
import 'ag-grid-community/css/ag-grid.css';
import { ColumnMenuModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllCommunityModule, ColumnMenuModule]);

const columnDefs: ColDef[] = [{ field: 'make' }, { field: 'model' }, { field: 'price' }];

const rowData: any[] = [
    { make: 'Toyota', model: 'Celica', price: 35000 },
    { make: 'Ford', model: 'Mondeo', price: 32000 },
    { make: 'Porsche', model: 'Boxster', price: 72000 },
    { make: 'BMW', model: 'M50', price: 60000 },
    { make: 'Aston Martin', model: 'DBX', price: 190000 },
    { make: 'Volvo', model: 'XC90', price: 55000 },
];

const gridOptions: GridOptions = {
    theme: staticCssTheme({ rootClass: 'my-theme' }),
    columnDefs,
    rowData,
    defaultColDef: {
        flex: 1,
        filter: true,
    },
    rowSelection: { mode: 'multiRow' },
    popupParent: document.body,
    onFirstDataRendered: (params: FirstDataRenderedEvent) => {
        params.api.forEachNode((node) => {
            if (node.rowIndex != null && node.rowIndex >= 1 && node.rowIndex <= 3) {
                node.setSelected(true);
            }
        });
    },
};

createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions);
