import type { ColDef, FirstDataRenderedEvent, GridApi, GridOptions, Theme } from 'ag-grid-community';
import { ModuleRegistry, createGrid, enableDevValidations, themeOpal, themeQuartz } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

const themes: Record<string, Theme> = {
    opal: themeOpal,
    quartz: themeQuartz,
};

let gridApi: GridApi<IOlympicData>;

const columnDefs: ColDef[] = [
    { field: 'athlete', filter: 'agTextColumnFilter' },
    { field: 'country', filter: 'agTextColumnFilter' },
    { field: 'sport', filter: 'agSetColumnFilter' },
    { field: 'year', filter: 'agNumberColumnFilter' },
];

const gridOptions: GridOptions<IOlympicData> = {
    theme: themeOpal,
    loadThemeGoogleFonts: true,
    columnDefs,
    defaultColDef: {
        flex: 1,
        floatingFilter: true,
        enableRowGroup: true,
        enableValue: true,
        enablePivot: true,
    },
    rowNumbers: true,
    cellSelection: true,
    sideBar: true,
    onFirstDataRendered: (event: FirstDataRenderedEvent<IOlympicData>) => {
        event.api.addCellRange({ rowStartIndex: 1, rowEndIndex: 3, columnStart: 'country', columnEnd: 'sport' });
    },
};

function setBaseTheme(id: string) {
    gridApi!.setGridOption('theme', themes[id]);
}

// setup the grid after the page has finished loading
document.addEventListener('DOMContentLoaded', function () {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    gridApi = createGrid(gridDiv, gridOptions);

    fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
        .then((response) => response.json())
        .then((data: IOlympicData[]) => gridApi!.setGridOption('rowData', data));
});
