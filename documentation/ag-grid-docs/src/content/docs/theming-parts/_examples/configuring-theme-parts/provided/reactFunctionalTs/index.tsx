import type { Dispatch, SetStateAction } from 'react';
import React, { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

import {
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
import { AgGridProvider, AgGridReact } from 'ag-grid-react';

const baseThemes = [
    { id: 'themeQuartzAA', value: themeQuartzAA },
    { id: 'themeQuartz', value: themeQuartz },
    { id: 'themeOpal', value: themeOpal },
    { id: 'themeMaterial', value: themeMaterial },
];

const colorSchemes = [
    { id: '(unchanged)', value: null },
    { id: 'colorSchemeLight', value: colorSchemeLight },
    { id: 'colorSchemeLightCold', value: colorSchemeLightCold },
    { id: 'colorSchemeLightWarm', value: colorSchemeLightWarm },
    { id: 'colorSchemeDark', value: colorSchemeDark },
    { id: 'colorSchemeDarkWarm', value: colorSchemeDarkWarm },
    { id: 'colorSchemeDarkBlue', value: colorSchemeDarkBlue },
    { id: 'colorSchemeVariable', value: colorSchemeVariable },
    { id: 'colorSchemeOpalLight', value: colorSchemeOpalLight },
    { id: 'colorSchemeOpalDark', value: colorSchemeOpalDark },
    { id: 'colorSchemeOpalDarkBlue', value: colorSchemeOpalDarkBlue },
    { id: 'colorSchemeOpalVariable', value: colorSchemeOpalVariable },
];

const iconSets = [
    { id: '(unchanged)', value: null },
    { id: 'iconSetQuartzLight', value: iconSetQuartzLight },
    { id: 'iconSetQuartzRegular', value: iconSetQuartzRegular },
    { id: 'iconSetQuartzBold', value: iconSetQuartzBold },
    { id: 'iconSetOpal', value: iconSetOpal },
    { id: 'iconSetMaterial', value: iconSetMaterial },
];

const GridExample = () => {
    const [baseTheme, setBaseTheme] = useState(baseThemes[0]);
    const [colorScheme, setColorScheme] = useState(colorSchemes[0]);
    const [iconSet, setIconSet] = useState(iconSets[0]);

    const theme = useMemo(() => {
        let theme = baseTheme.value;
        if (colorScheme.value) {
            theme = theme.withPart(colorScheme.value);
        }
        if (iconSet.value) {
            theme = theme.withPart(iconSet.value);
        }
        return theme;
    }, [baseTheme, colorScheme, iconSet]);

    return (
        <AgGridProvider modules={[AllEnterpriseModule]}>
            <div className="example-wrapper">
                <div className="example-controls">
                    <div className="controls-row">
                        Theme: <PartSelector options={baseThemes} value={baseTheme} setValue={setBaseTheme} />
                        Icons: <PartSelector options={iconSets} value={iconSet} setValue={setIconSet} />
                        Color scheme:{' '}
                        <PartSelector options={colorSchemes} value={colorScheme} setValue={setColorScheme} />
                    </div>
                </div>
                <div style={{ flex: 1 }}>
                    <AgGridReact
                        theme={theme}
                        loadThemeGoogleFonts
                        columnDefs={columnDefs}
                        rowData={rowData}
                        defaultColDef={defaultColDef}
                        sideBar
                    />
                </div>
            </div>
        </AgGridProvider>
    );
};

type PartSelectorProps<T extends { id: string } | null> = {
    options: T[];
    value: T;
    setValue: Dispatch<SetStateAction<T>>;
};

const PartSelector = <T extends { id: string }>({ options, value, setValue }: PartSelectorProps<T>) => (
    <select onChange={(e) => setValue(options.find((t) => t?.id === e.currentTarget.value)! || null)} value={value?.id}>
        {options.map((option, i) => (
            <option key={i}>{option.id}</option>
        ))}
    </select>
);

const rowData: any[] = (() => {
    const rowData: any[] = [];
    for (let i = 0; i < 10; i++) {
        rowData.push({ make: 'Toyota', model: 'Celica', price: 35000 + i * 1000 });
        rowData.push({ make: 'Ford', model: 'Mondeo', price: 32000 + i * 1000 });
        rowData.push({ make: 'Porsche', model: 'Boxster', price: 72000 + i * 1000 });
    }
    return rowData;
})();

const columnDefs = [{ field: 'make' }, { field: 'model' }, { field: 'price' }];

const defaultColDef = {
    editable: true,
    flex: 1,
    minWidth: 100,
    filter: true,
    enableRowGroup: true,
    enablePivot: true,
    enableValue: true,
};

const root = createRoot(document.getElementById('root')!);
root.render(
    <StrictMode>
        <GridExample />
    </StrictMode>
);
