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
    { field: 'athlete', minWidth: 170 },
    { field: 'country', minWidth: 150 },
    { field: 'sport', minWidth: 150 },
    { field: 'year' },
    { field: 'gold' },
    { field: 'silver' },
    { field: 'bronze' },
];

const gridOptions: GridOptions<IOlympicData> = {
    theme: themeOpal,
    loadThemeGoogleFonts: true,
    columnDefs,
    defaultColDef: {
        flex: 1,
        minWidth: 100,
        editable: true,
    },
    toolbar: {
        items: ['agFindToolbarItem'],
    },
    findSearchValue: 'Swim',
    onFirstDataRendered: (params: FirstDataRenderedEvent<IOlympicData>) => {
        params.api.findNext();
        params.api.startBatchEdit();
        const rowNode = params.api.getDisplayedRowAtIndex(2);
        rowNode?.setDataValue('athlete', 'Edited Athlete', 'batch');
        rowNode?.setDataValue('country', 'Edited Country', 'batch');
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
