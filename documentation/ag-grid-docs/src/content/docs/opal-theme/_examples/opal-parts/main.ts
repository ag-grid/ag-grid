import type { ColDef, GridApi, GridOptions, Theme } from 'ag-grid-community';
import {
    ModuleRegistry,
    colorSchemeOpalVariable,
    createGrid,
    enableDevValidations,
    iconSetOpal,
    themeMaterial,
    themeQuartz,
} from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

function buildTheme(baseThemeId: string, opalIcons: boolean, opalColorScheme: boolean): Theme {
    // Fix each theme's default row and header heights so the larger Opal icons don't resize the grid
    let theme: Theme =
        baseThemeId === 'material'
            ? themeMaterial.withParams({ rowHeight: 48, headerHeight: 56 })
            : themeQuartz.withParams({ rowHeight: 42, headerHeight: 48 });
    if (opalIcons) {
        theme = theme.withPart(iconSetOpal).withParams({ iconSize: 18 });
    }
    if (opalColorScheme) {
        theme = theme.withPart(colorSchemeOpalVariable);
    }
    return theme;
}

let gridApi: GridApi<IOlympicData>;

const columnDefs: ColDef[] = [
    { field: 'athlete', filter: 'agTextColumnFilter' },
    { field: 'country', filter: 'agTextColumnFilter' },
    { field: 'sport', filter: 'agSetColumnFilter' },
    { field: 'year', filter: 'agNumberColumnFilter' },
];

const gridOptions: GridOptions<IOlympicData> = {
    theme: buildTheme('quartz', true, true),
    loadThemeGoogleFonts: true,
    columnDefs,
    defaultColDef: {
        flex: 1,
        floatingFilter: true,
        enableRowGroup: true,
        enableValue: true,
        enablePivot: true,
    },
    rowSelection: { mode: 'multiRow' },
    sideBar: true,
};

function updateTheme() {
    const isChecked = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!.checked;
    const baseThemeId = isChecked('theme-material') ? 'material' : 'quartz';
    gridApi!.setGridOption('theme', buildTheme(baseThemeId, isChecked('opal-icons'), isChecked('opal-color-scheme')));
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
