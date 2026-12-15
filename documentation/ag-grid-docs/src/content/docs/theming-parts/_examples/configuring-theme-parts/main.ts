import type { ColDef, GridOptions, Part, Theme } from 'ag-grid-community';
import {
    ModuleRegistry,
    colorSchemeDark,
    colorSchemeDarkBlue,
    colorSchemeDarkWarm,
    colorSchemeLight,
    colorSchemeLightCold,
    colorSchemeLightWarm,
    colorSchemeOpalDark,
    colorSchemeOpalDarkBlue,
    colorSchemeOpalLight,
    colorSchemeOpalVariable,
    colorSchemeVariable,
    createGrid,
    enableDevValidations,
    iconSetMaterial,
    iconSetOpal,
    iconSetQuartzBold,
    iconSetQuartzLight,
    iconSetQuartzRegular,
    themeMaterial,
    themeOpal,
    themeQuartz,
    themeQuartzAA,
} from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

const baseThemes: Record<string, Theme> = {
    quartzAA: themeQuartzAA,
    quartz: themeQuartz,
    opal: themeOpal,
    material: themeMaterial,
};
let baseTheme = themeQuartzAA;

const colorSchemes: Record<string, Part> = {
    light: colorSchemeLight,
    lightCold: colorSchemeLightCold,
    lightWarm: colorSchemeLightWarm,
    dark: colorSchemeDark,
    darkWarm: colorSchemeDarkWarm,
    darkBlue: colorSchemeDarkBlue,
    variable: colorSchemeVariable,
    opalLight: colorSchemeOpalLight,
    opalDark: colorSchemeOpalDark,
    opalDarkBlue: colorSchemeOpalDarkBlue,
    opalVariable: colorSchemeOpalVariable,
};
let colorScheme: Part | null = null;

const iconSets: Record<string, Part> = {
    quartzLight: iconSetQuartzLight,
    quartzRegular: iconSetQuartzRegular,
    quartzBold: iconSetQuartzBold,
    opal: iconSetOpal,
    material: iconSetMaterial,
};
let iconSet: Part | null = null;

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

const defaultColDef = {
    editable: true,
    flex: 1,
    minWidth: 100,
    filter: true,
    enableRowGroup: true,
    enablePivot: true,
    enableValue: true,
};

const gridOptions: GridOptions<IOlympicData> = {
    theme: buildTheme(),
    loadThemeGoogleFonts: true,
    columnDefs,
    rowData,
    defaultColDef,
    sideBar: true,
};

const gridApi = createGrid(document.querySelector<HTMLElement>('#myGrid')!, gridOptions);

function setBaseTheme(id: string) {
    baseTheme = baseThemes[id];
    gridApi.setGridOption('theme', buildTheme());
}

function setIconSet(id: string) {
    iconSet = iconSets[id] || null;
    gridApi.setGridOption('theme', buildTheme());
}

function setColorScheme(id: string) {
    colorScheme = colorSchemes[id] || null;
    gridApi.setGridOption('theme', buildTheme());
}

function buildTheme() {
    let theme = baseTheme;
    if (iconSet) {
        theme = theme.withPart(iconSet);
    }
    if (colorScheme) {
        theme = theme.withPart(colorScheme);
    }
    return theme;
}
