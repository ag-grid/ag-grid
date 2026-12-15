import type { ColDef, GridApi, GridOptions, StaticCssThemeName, StaticCssThemeOptions } from 'ag-grid-community';
import {
    AllCommunityModule,
    ModuleRegistry,
    createGrid,
    enableDevValidations,
    staticCssTheme,
} from 'ag-grid-community';
import 'ag-grid-community/css/ag-grid.css';
import 'ag-grid-community/css/icon-set-alpine.css';
import 'ag-grid-community/css/icon-set-balham.css';
import 'ag-grid-community/css/icon-set-material.css';
import 'ag-grid-community/css/icon-set-opal.css';
import 'ag-grid-community/css/icon-set-quartz-bold.css';
import 'ag-grid-community/css/icon-set-quartz-light.css';
import { ColumnMenuModule, ColumnsToolPanelModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllCommunityModule, ColumnMenuModule, ColumnsToolPanelModule]);

const columnDefs: ColDef[] = [{ field: 'make' }, { field: 'model' }, { field: 'price' }];

const rowData: any[] = (() => {
    const rowData: any[] = [];
    for (let i = 0; i < 10; i++) {
        rowData.push({ make: 'Toyota', model: 'Celica', price: 35000 + i * 1000 });
        rowData.push({ make: 'Ford', model: 'Mondeo', price: 32000 + i * 1000 });
        rowData.push({ make: 'Porsche', model: 'Boxster', price: 72000 + i * 1000 });
    }
    return rowData;
})();

const defaultColDef: ColDef = {
    editable: true,
    flex: 1,
    minWidth: 100,
    filter: true,
};

const gridOptions: GridOptions = {
    theme: staticCssTheme(),
    columnDefs,
    rowData,
    defaultColDef,
    sideBar: 'columns',
};

const gridApi: GridApi = createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions);

// The theme mode the page started with, restored when the default option is chosen
let pageThemeMode: string | undefined | null = null;

function onThemeChanged() {
    const theme = document.querySelector<HTMLSelectElement>('#theme')!.value as StaticCssThemeName;
    const iconSet = document.querySelector<HTMLSelectElement>('#iconSet')!.value as StaticCssThemeOptions['iconSet'];
    gridApi.setGridOption('theme', staticCssTheme({ theme, iconSet: iconSet || undefined }));
}

function onThemeModeChanged() {
    const mode = document.querySelector<HTMLSelectElement>('#themeMode')!.value;
    const root = document.documentElement;
    if (pageThemeMode === null) {
        pageThemeMode = root.dataset.agThemeMode;
    }
    const newMode = mode || pageThemeMode;
    if (newMode) {
        root.dataset.agThemeMode = newMode;
    } else {
        delete root.dataset.agThemeMode;
    }
}
