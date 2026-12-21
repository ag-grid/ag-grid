import { setFontFamilyOptions } from '@ag-website-shared/components/theme-builder/FontFamilyValueEditor';
import { setImageValuesDocsUrl } from '@ag-website-shared/components/theme-builder/ImageValueEditor';
import { setThemeBuilderDocsUrl } from '@ag-website-shared/components/theme-builder/ThemeImportExportDialog';
import { setThemeCodeConfig } from '@ag-website-shared/components/theme-builder/themeImport';
import { setNonAdvancedParams } from '@ag-website-shared/theming/ParamModel';
import { FeatureModel, setFeatureModels } from '@ag-website-shared/theming/PartModel';
import { setBaseTheme, setRenderedBaseThemeAtom } from '@ag-website-shared/theming/base-theme';
import { setRenderedFeatures } from '@ag-website-shared/theming/rendered-theme';
import { setProductVersion } from '@ag-website-shared/theming/store';
import { agGridVersion } from '@constants';
import { urlWithBaseUrl } from '@utils/urlWithBaseUrl';

import {
    colorSchemeDark,
    colorSchemeDarkBlue,
    colorSchemeDarkWarm,
    colorSchemeLight,
    colorSchemeLightCold,
    colorSchemeLightWarm,
    colorSchemeVariable,
    iconSetAlpine,
    iconSetMaterial,
    iconSetOpal,
    iconSetQuartzBold,
    iconSetQuartzLight,
    iconSetQuartzRegular,
    inputStyleBordered,
    inputStyleUnderlined,
    tabStyleAlpine,
    tabStyleMaterial,
    tabStyleOpal,
    tabStyleQuartz,
    tabStyleRolodex,
    themeQuartz,
} from 'ag-grid-community';

import { renderedGridBaseThemeAtom } from './baseTheme';
import { GRID_FONT_FAMILY_OPTIONS } from './fonts';

// Param and part defaults come from Quartz; the preview renders on the preset's base theme.
setBaseTheme(themeQuartz);
setRenderedBaseThemeAtom(renderedGridBaseThemeAtom);

setThemeCodeConfig({ themeVariable: 'themeQuartz', importSource: 'ag-grid-community' });

setFeatureModels(() => [
    new FeatureModel('colorScheme', {
        lightCold: colorSchemeLightCold,
        light: colorSchemeLight,
        lightWarm: colorSchemeLightWarm,
        darkBlue: colorSchemeDarkBlue,
        dark: colorSchemeDark,
        darkWarm: colorSchemeDarkWarm,
        variable: colorSchemeVariable,
    }),
    new FeatureModel('iconSet', {
        alpine: iconSetAlpine,
        material: iconSetMaterial,
        opal: iconSetOpal,
        quartzLight: iconSetQuartzLight,
        quartzRegular: iconSetQuartzRegular,
        quartzBold: iconSetQuartzBold,
    }),
    new FeatureModel(
        'tabStyle',
        {
            quartz: tabStyleQuartz,
            alpine: tabStyleAlpine,
            material: tabStyleMaterial,
            rolodex: tabStyleRolodex,
            opal: tabStyleOpal,
        },
        'The appearance of tabs in chart settings and legacy column menu'
    ),
    new FeatureModel(
        'inputStyle',
        {
            bordered: inputStyleBordered,
            underlined: inputStyleUnderlined,
        },
        'The appearance of text input fields'
    ),
]);

// The other features are applied to the preview grid by the host, not the theme.
setRenderedFeatures(['iconSet']);

setNonAdvancedParams([
    'fontFamily',
    'fontSize',
    'backgroundColor',
    'foregroundColor',
    'accentColor',
    'borderColor',
    'borderWidth',
    'wrapperBorder',
    'rowBorder',
    'columnBorder',
    'headerRowBorder',
    'spacing',
    'wrapperBorderRadius',
    'borderRadius',
    'headerBackgroundColor',
    'headerTextColor',
    'headerFontFamily',
    'headerFontSize',
    'headerFontWeight',
    'headerVerticalPaddingScale',
    'cellTextColor',
    'dataBackgroundColor',
    'oddRowBackgroundColor',
    'rowVerticalPaddingScale',
    'cellHorizontalPaddingScale',
    'iconSize',
]);

setFontFamilyOptions(GRID_FONT_FAMILY_OPTIONS);

setImageValuesDocsUrl('/react-data-grid/theming-parameters/#image-values');

setThemeBuilderDocsUrl(urlWithBaseUrl('/data-grid/theming-theme-builder/'));

setProductVersion(agGridVersion);
