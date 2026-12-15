import { computed, createApp, defineComponent, ref } from 'vue';

import type { ColDef } from 'ag-grid-community';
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
import { AgGridVue } from 'ag-grid-vue3';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

const baseThemes = [
    { id: 'themeQuartzAA', theme: themeQuartzAA },
    { id: 'themeQuartz', theme: themeQuartz },
    { id: 'themeOpal', theme: themeOpal },
    { id: 'themeMaterial', theme: themeMaterial },
];

const colorSchemes = [
    { id: '(unchanged)', part: null },
    { id: 'colorSchemeLight', part: colorSchemeLight },
    { id: 'colorSchemeLightCold', part: colorSchemeLightCold },
    { id: 'colorSchemeLightWarm', part: colorSchemeLightWarm },
    { id: 'colorSchemeDark', part: colorSchemeDark },
    { id: 'colorSchemeDarkWarm', part: colorSchemeDarkWarm },
    { id: 'colorSchemeDarkBlue', part: colorSchemeDarkBlue },
    { id: 'colorSchemeVariable', part: colorSchemeVariable },
    { id: 'colorSchemeOpalLight', part: colorSchemeOpalLight },
    { id: 'colorSchemeOpalDark', part: colorSchemeOpalDark },
    { id: 'colorSchemeOpalDarkBlue', part: colorSchemeOpalDarkBlue },
    { id: 'colorSchemeOpalVariable', part: colorSchemeOpalVariable },
];

const iconSets = [
    { id: '(unchanged)', part: null },
    { id: 'iconSetQuartzLight', part: iconSetQuartzLight },
    { id: 'iconSetQuartzRegular', part: iconSetQuartzRegular },
    { id: 'iconSetQuartzBold', part: iconSetQuartzBold },
    { id: 'iconSetOpal', part: iconSetOpal },
    { id: 'iconSetMaterial', part: iconSetMaterial },
];

const VueExample = defineComponent({
    template: `
        <div class="example-wrapper">
            <div class="example-controls">
                <div class="controls-row">
                    Theme:
                    <select v-model="baseTheme">
                        <option v-for="t in baseThemes" :value="t">{{ t.id }}</option>
                    </select>
                    Icons:
                    <select v-model="iconSet">
                        <option v-for="iconSet in iconSets" :value="iconSet">{{ iconSet.id }}</option>
                    </select>
                    Color scheme:
                    <select v-model="colorScheme">
                        <option v-for="colorScheme in colorSchemes" :value="colorScheme">{{ colorScheme.id }}</option>
                    </select>
                </div>
            </div>
            <div style="flex: 1 1 0%">
                <ag-grid-vue
                    style="height: 100%;"
                    :theme="theme"
                    :loadThemeGoogleFonts="true"
                    :columnDefs="columnDefs"
                    :defaultColDef="defaultColDef"
                    :rowData="rowData"
                    :sideBar="true"
                ></ag-grid-vue>
            </div>
        </div>
    `,
    components: {
        'ag-grid-vue': AgGridVue,
    },
    setup(props) {
        const baseTheme = ref(baseThemes[0]);
        const iconSet = ref(iconSets[0]);
        const colorScheme = ref(colorSchemes[0]);
        return {
            baseTheme,
            baseThemes,

            iconSet,
            iconSets,

            colorSchemes,
            colorScheme,

            theme: computed(() => {
                let theme = baseTheme.value.theme;
                if (colorScheme.value.part) {
                    theme = theme.withPart(colorScheme.value.part);
                }
                if (iconSet.value.part) {
                    theme = theme.withPart(iconSet.value.part);
                }
                return theme;
            }),

            columnDefs: <ColDef[]>[{ field: 'make' }, { field: 'model' }, { field: 'price' }],
            defaultColDef: <ColDef>{
                editable: true,
                flex: 1,
                minWidth: 100,
                filter: true,
                enableRowGroup: true,
                enablePivot: true,
                enableValue: true,
            },
            rowData: (() => {
                const rowData = [];
                for (let i = 0; i < 10; i++) {
                    rowData.push({ make: 'Toyota', model: 'Celica', price: 35000 + i * 1000 });
                    rowData.push({ make: 'Ford', model: 'Mondeo', price: 32000 + i * 1000 });
                    rowData.push({ make: 'Porsche', model: 'Boxster', price: 72000 + i * 1000 });
                }
                return rowData;
            })(),
        };
    },
});

createApp(VueExample).mount('#app');
