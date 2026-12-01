import {
    _withPartChartThemes,
    accentMix,
    backgroundColor,
    createPart,
    defaultLightColorSchemeParams,
    foregroundBackgroundMix,
    foregroundColor,
} from 'ag-stack';

const lightChartThemes = { $default: 'ag-default' };
const darkChartThemes = { $default: 'ag-default-dark' };

const makeColorSchemeLightTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: defaultLightColorSchemeParams,
        }),
        lightChartThemes
    );

export const colorSchemeLight = /*#__PURE__*/ makeColorSchemeLightTreeShakeable();

const makeColorSchemeLightWarmTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: {
                ...defaultLightColorSchemeParams,
                foregroundColor: '#000000de',
                borderColor: '#60300026',
                chromeBackgroundColor: '#60300005',
            },
        }),
        lightChartThemes
    );

export const colorSchemeLightWarm = /*#__PURE__*/ makeColorSchemeLightWarmTreeShakeable();

const makeColorSchemeLightColdTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: {
                ...defaultLightColorSchemeParams,
                foregroundColor: '#000',
                chromeBackgroundColor: '#f3f8f8',
            },
        }),
        lightChartThemes
    );

export const colorSchemeLightCold = /*#__PURE__*/ makeColorSchemeLightColdTreeShakeable();

const darkParams = () =>
    ({
        ...defaultLightColorSchemeParams,
        cellBatchEditTextColor: '#f3d0b3',
        backgroundColor: 'hsl(217, 0%, 17%)',
        foregroundColor: '#FFF',
        chromeBackgroundColor: foregroundBackgroundMix(0.05),
        rowHoverColor: accentMix(0.15),
        selectedRowBackgroundColor: accentMix(0.2),
        menuBackgroundColor: foregroundBackgroundMix(0.1),
        browserColorScheme: 'dark',
        popupShadow: '0 0px 20px #000A',
        cardShadow: '0 1px 4px 1px #000A',
        advancedFilterBuilderJoinPillColor: '#7a3a37',
        advancedFilterBuilderColumnPillColor: '#355f2d',
        advancedFilterBuilderOptionPillColor: '#5a3168',
        advancedFilterBuilderValuePillColor: '#374c86',
        filterPanelApplyButtonColor: foregroundColor,
        columnPanelApplyButtonColor: foregroundColor,
        findMatchColor: backgroundColor,
        findActiveMatchColor: backgroundColor,
        checkboxUncheckedBorderColor: foregroundBackgroundMix(0.4),
        toggleButtonOffBackgroundColor: foregroundBackgroundMix(0.4),
        rowBatchEditBackgroundColor: foregroundBackgroundMix(0.1),
        formulaToken1Color: '#4da3e5',
        formulaToken2Color: '#f55864',
        formulaToken3Color: '#b688f2',
        formulaToken4Color: '#24bb4a',
        formulaToken5Color: '#e772ba',
        formulaToken6Color: '#f69b5f',
        formulaToken7Color: '#a3e6ff',
        calculatedColumnReferenceColor: '#4da3e5',
        calculatedColumnFunctionColor: '#24bb4a',
    }) as const;

const makeColorSchemeDarkTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: darkParams(),
        }),
        darkChartThemes
    );

export const colorSchemeDark = /*#__PURE__*/ makeColorSchemeDarkTreeShakeable();

const makeColorSchemeDarkWarmTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: {
                backgroundColor: 'hsl(29, 10%, 17%)',
                foregroundColor: '#FFF',
                browserColorScheme: 'dark',
            },
        }),
        darkChartThemes
    );

const darkBlueParams = () =>
    ({
        ...darkParams(),
        backgroundColor: '#1f2836',
    }) as const;

export const colorSchemeDarkWarm = /*#__PURE__*/ makeColorSchemeDarkWarmTreeShakeable();

const makeColorSchemeDarkBlueTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: darkBlueParams(),
        }),
        darkChartThemes
    );

export const colorSchemeDarkBlue = /*#__PURE__*/ makeColorSchemeDarkBlueTreeShakeable();

const makeColorSchemeVariableTreeShakeable = () =>
    _withPartChartThemes(
        createPart({
            feature: 'colorScheme',
            params: defaultLightColorSchemeParams,
            modeParams: {
                light: defaultLightColorSchemeParams,
                dark: darkParams(),
                'dark-blue': darkBlueParams(),
            },
        }),
        { $default: 'ag-default', light: 'ag-default', dark: 'ag-default-dark', 'dark-blue': 'ag-default-dark' }
    );

export const colorSchemeVariable = /*#__PURE__*/ makeColorSchemeVariableTreeShakeable();
