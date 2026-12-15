import {
    accentMix,
    backgroundColor,
    createPart,
    defaultLightColorSchemeParams,
    foregroundBackgroundMix,
    foregroundColor,
} from 'ag-stack';

const makeColorSchemeLightTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: defaultLightColorSchemeParams,
    });

export const colorSchemeLight = /*#__PURE__*/ makeColorSchemeLightTreeShakeable();

const makeColorSchemeLightWarmTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: {
            ...defaultLightColorSchemeParams,
            foregroundColor: '#000000de',
            borderColor: '#60300026',
            chromeBackgroundColor: '#60300005',
        },
    });

export const colorSchemeLightWarm = /*#__PURE__*/ makeColorSchemeLightWarmTreeShakeable();

const makeColorSchemeLightColdTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: {
            ...defaultLightColorSchemeParams,
            foregroundColor: '#000',
            chromeBackgroundColor: '#f3f8f8',
        },
    });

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
    createPart({
        feature: 'colorScheme',
        params: darkParams(),
    });

export const colorSchemeDark = /*#__PURE__*/ makeColorSchemeDarkTreeShakeable();

const makeColorSchemeDarkWarmTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: {
            backgroundColor: 'hsl(29, 10%, 17%)',
            foregroundColor: '#FFF',
            browserColorScheme: 'dark',
        },
    });

const darkBlueParams = () =>
    ({
        ...darkParams(),
        backgroundColor: '#1f2836',
    }) as const;

export const colorSchemeDarkWarm = /*#__PURE__*/ makeColorSchemeDarkWarmTreeShakeable();

const makeColorSchemeDarkBlueTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: darkBlueParams(),
    });

export const colorSchemeDarkBlue = /*#__PURE__*/ makeColorSchemeDarkBlueTreeShakeable();

const makeColorSchemeVariableTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: defaultLightColorSchemeParams,
        modeParams: {
            light: defaultLightColorSchemeParams,
            dark: darkParams(),
            'dark-blue': darkBlueParams(),
        },
    });

export const colorSchemeVariable = /*#__PURE__*/ makeColorSchemeVariableTreeShakeable();

// Quartz AA: the Quartz colour schemes with the smallest changes that meet WCAG 2.2 AA
// contrast, with a small margin: 4.6:1 for text and 3.1:1 for UI components
const quartzAALightParams = () =>
    ({
        ...defaultLightColorSchemeParams,
        // white text on the accent, e.g. the tool panel apply buttons
        accentColor: '#0b77cd',
        invalidColor: '#cf1d1d',
        valueChangeDeltaUpColor: '#327835',
        valueChangeDeltaDownColor: '#cf1f1b',
    }) as const;

const quartzAADarkParams = () =>
    ({
        ...darkParams(),
        // background-coloured text on the accent, e.g. the tool panel apply buttons
        accentColor: '#2598f3',
        filterPanelApplyButtonColor: backgroundColor,
        columnPanelApplyButtonColor: backgroundColor,
        invalidColor: '#f09595',
        valueChangeDeltaUpColor: '#6ac16e',
        valueChangeDeltaDownColor: '#f19593',
        formulaToken2Color: '#f88f97',
    }) as const;

const quartzAADarkBlueParams = () =>
    ({
        ...quartzAADarkParams(),
        backgroundColor: '#1f2836',
    }) as const;

const makeColorSchemeQuartzAAVariableTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: quartzAALightParams(),
        modeParams: {
            light: quartzAALightParams(),
            dark: quartzAADarkParams(),
            'dark-blue': quartzAADarkBlueParams(),
        },
    });

export const colorSchemeQuartzAAVariable = /*#__PURE__*/ makeColorSchemeQuartzAAVariableTreeShakeable();

// Applies to borders and dividers, primary should be 7:1 on every neutral background in both modes
export const opalSeparatorColorPrimary = foregroundBackgroundMix(0.8);
const opalSeparatorColorSecondary = foregroundBackgroundMix(0.5);
export const opalSeparatorColorTertiary = foregroundBackgroundMix(0.2);

// The standard colour schemes set these params, so Opal's schemes set Opal's values for them
const opalColorParams = () =>
    ({
        borderColor: opalSeparatorColorSecondary,
        chromeBackgroundColor: foregroundBackgroundMix(0.025),
        menuBackgroundColor: { ref: 'chromeBackgroundColor' },
        rowHoverColor: accentMix(0.08),
        selectedRowBackgroundColor: accentMix(0.16),
        checkboxUncheckedBorderColor: opalSeparatorColorPrimary,
        toggleButtonOffBackgroundColor: foregroundBackgroundMix(0.69),
        calculatedColumnReferenceColor: { ref: 'formulaToken1Color' },
        calculatedColumnFunctionColor: { ref: 'formulaToken4Color' },
    }) as const;

const opalLightParams = () =>
    ({
        ...defaultLightColorSchemeParams,
        ...opalColorParams(),
        foregroundColor: '#000',
        subtleTextColor: foregroundBackgroundMix(0.8),
        accentColor: '#3730a3',
        invalidColor: '#901d1d',
        valueChangeDeltaUpColor: '#104819',
        valueChangeDeltaDownColor: '#791818',
        formulaToken1Color: '#244c8f',
        formulaToken2Color: '#922830',
        formulaToken3Color: '#5f3b8c',
        formulaToken4Color: '#005d17',
        formulaToken5Color: '#812e61',
        formulaToken6Color: '#883600',
        formulaToken7Color: '#1a5469',
    }) as const;

const opalDarkParams = () =>
    ({
        ...darkParams(),
        ...opalColorParams(),
        backgroundColor: '#000',
        foregroundColor: '#fff',
        subtleTextColor: foregroundBackgroundMix(0.7),
        accentColor: '#a5b4fc',
        invalidColor: '#ff8080',
        valueChangeDeltaUpColor: '#81c784',
        valueChangeDeltaDownColor: '#ff9c9c',
        rangeSelectionHighlightColor: { ref: 'accentColor', mix: 0.45 },
        formulaToken1Color: '#6fb6ec',
        formulaToken2Color: '#ff7b84',
        formulaToken3Color: '#c39cf5',
        formulaToken5Color: '#f08ccb',
        columnPanelApplyButtonColor: backgroundColor,
        filterPanelApplyButtonColor: backgroundColor,
    }) as const;

const makeColorSchemeOpalLightTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: opalLightParams(),
    });

export const colorSchemeOpalLight = /*#__PURE__*/ makeColorSchemeOpalLightTreeShakeable();

const makeColorSchemeOpalDarkTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: opalDarkParams(),
    });

export const colorSchemeOpalDark = /*#__PURE__*/ makeColorSchemeOpalDarkTreeShakeable();

const opalDarkBlueParams = () =>
    ({
        ...opalDarkParams(),
        backgroundColor: '#0A1120',
    }) as const;

const makeColorSchemeOpalDarkBlueTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: opalDarkBlueParams(),
    });

export const colorSchemeOpalDarkBlue = /*#__PURE__*/ makeColorSchemeOpalDarkBlueTreeShakeable();

const makeColorSchemeOpalVariableTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: opalLightParams(),
        modeParams: {
            light: opalLightParams(),
            dark: opalDarkParams(),
            'dark-blue': opalDarkBlueParams(),
        },
    });

export const colorSchemeOpalVariable = /*#__PURE__*/ makeColorSchemeOpalVariableTreeShakeable();
