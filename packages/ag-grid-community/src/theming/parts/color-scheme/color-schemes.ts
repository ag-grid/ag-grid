import {
    accentColor,
    accentMix,
    backgroundColor,
    createPart,
    defaultLightColorSchemeParams,
    foregroundBackgroundMix,
    foregroundColor,
    foregroundMix,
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

// Applies to borders and dividers, primary should be 7:1 on every neutral background in both modes
export const opalSeparatorColorPrimary = foregroundBackgroundMix(0.8);
const opalSeparatorColorSecondary = foregroundBackgroundMix(0.5);
export const opalSeparatorColorTertiary = foregroundBackgroundMix(0.2);

const opalColorParams = () =>
    ({
        borderColor: opalSeparatorColorSecondary,
        columnDropCellBackgroundColor: backgroundColor,
        columnDropHorizontalEmptyMessageTextColor: { ref: 'subtleTextColor' },
        columnDropVerticalEmptyMessageTextColor: { ref: 'subtleTextColor' },
        tabBarBackgroundColor: foregroundMix(0.025),
        menuBackgroundColor: { ref: 'chromeBackgroundColor' },
        chromeBackgroundColor: foregroundBackgroundMix(0.025),
        subtleTextColor: foregroundBackgroundMix(0.7),
        tabTextColor: { ref: 'subtleTextColor' },
        filterPanelCardSubtleColor: { ref: 'subtleTextColor' },
        menuTextColor: { ref: 'textColor' },
        notePopupTextColor: { ref: 'subtleTextColor' },
        calculatedColumnParentSuggestionColor: { ref: 'subtleTextColor' },
        dragHandleColor: { ref: 'textColor' },
        headerTextColor: { ref: 'subtleTextColor' },
        panelTitleBarIconColor: { ref: 'textColor' },
        statusBarLabelColor: { ref: 'subtleTextColor' },
        inputPlaceholderTextColor: { ref: 'subtleTextColor' },
        inputIconColor: { ref: 'subtleTextColor' },
        inputDisabledTextColor: { ref: 'textColor' },
        inputDisabledBackgroundColor: backgroundColor,
        headerColumnResizeHandleColor: { ref: 'textColor' },
        checkboxUncheckedBorderColor: opalSeparatorColorPrimary,
        // opaque so the border, drawn over the background, isn't darker than it
        checkboxIndeterminateBackgroundColor: foregroundBackgroundMix(0.69),
        checkboxIndeterminateBorderColor: { ref: 'checkboxIndeterminateBackgroundColor' },
        toggleButtonOffBackgroundColor: foregroundBackgroundMix(0.69),
        tabSelectedUnderlineColor: accentColor,
        sideButtonSelectedUnderlineColor: accentColor,
        sideButtonSelectedBackgroundColor: { ref: 'backgroundColor' },
        rowNumbersSelectedColor: { ref: 'accentColor', mix: 0.15 },
        calculatedColumnReferenceColor: { ref: 'formulaToken1Color' },
        calculatedColumnFunctionColor: { ref: 'formulaToken4Color' },
        iconColor: { ref: 'textColor' },
        buttonTextColor: { ref: 'foregroundColor' },
        buttonDisabledTextColor: foregroundBackgroundMix(0.5),
        rowHoverColor: accentMix(0.08),
        selectedRowBackgroundColor: accentMix(0.16),
        toolbarTextColor: { ref: 'textColor' },
        chartMenuPaletteDotColor: 'transparent',
        chartMenuPaletteDotHoverColor: foregroundMix(0.2),
        chartMenuThumbnailBackgroundColor: backgroundColor,
        chartMenuThumbnailBorderColor: opalSeparatorColorPrimary,
        sliderTrackColor: opalSeparatorColorPrimary,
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
        findMatchBackgroundColor: '#f17800',
        findActiveMatchBackgroundColor: '#874300',
        findActiveMatchColor: '#fff',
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
        accentColor: '#a5b4fc',
        invalidColor: '#ff8080',
        valueChangeDeltaUpColor: '#81c784',
        valueChangeDeltaDownColor: '#ff9c9c',
        findMatchBackgroundColor: '#ffff00',
        findActiveMatchBackgroundColor: '#f07800',
        rangeSelectionHighlightColor: { ref: 'accentColor', mix: 0.45 },
        findActiveMatchColor: '#000',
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

const makeColorSchemeOpalVariableTreeShakeable = () =>
    createPart({
        feature: 'colorScheme',
        params: opalLightParams(),
        modeParams: {
            light: opalLightParams(),
            dark: opalDarkParams(),
            'dark-blue': opalDarkParams(),
        },
    });

export const colorSchemeOpalVariable = /*#__PURE__*/ makeColorSchemeOpalVariableTreeShakeable();
