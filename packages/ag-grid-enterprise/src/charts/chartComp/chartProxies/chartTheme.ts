import type {
    AgBaseHighlightStyleOptions,
    AgChartTheme,
    AgChartThemeName,
    AgChartThemeOverrides,
    AgChartThemePalette,
    AgMultiSeriesHighlightOptions,
} from 'ag-charts-types';

import type { BeanCollection } from 'ag-grid-community';
import { _warnForGrid } from 'ag-grid-community';

import { ALL_AXIS_TYPES } from '../utils/axisTypeMapper';
import { get } from '../utils/object';
import type { ChartSeriesType } from '../utils/seriesTypeMapper';
import { getSeriesType } from '../utils/seriesTypeMapper';
import type { ChartProxy, ChartProxyParams } from './chartProxy';

export function createAgChartTheme(
    chartProxyParams: ChartProxyParams,
    proxy: ChartProxy,
    isEnterprise: boolean,
    chartThemeDefaults?: AgChartThemeOverrides,
    updatedOverrides?: AgChartThemeOverrides
): AgChartTheme {
    const { chartOptionsToRestore, chartPaletteToRestore, chartThemeToRestore } = chartProxyParams;
    const themeName = chartProxyParams.getChartThemeName();
    const stockTheme = isStockTheme(themeName);

    const rootTheme = stockTheme
        ? { baseTheme: themeName }
        : (lookupCustomChartTheme(chartProxyParams, themeName) ?? {});

    const gridOptionsThemeOverrides = chartProxyParams.getGridOptionsChartThemeOverrides();
    const apiThemeOverrides = chartProxyParams.apiChartThemeOverrides;

    const standaloneChartType = getSeriesType(chartProxyParams.chartType);
    const crossFilteringOverrides = chartProxyParams.crossFiltering
        ? createCrossFilterThemeOverrides(proxy, chartProxyParams, standaloneChartType)
        : undefined;

    const isTitleEnabled = () => {
        const isTitleEnabled = (obj: any) => {
            if (!obj) {
                return false;
            }
            return Object.keys(obj).some((key) => get(obj[key], 'title.enabled', false));
        };
        return isTitleEnabled(gridOptionsThemeOverrides) || isTitleEnabled(apiThemeOverrides);
    };

    // Overrides in ascending precedence ordering.
    const overrides: (AgChartThemeOverrides | undefined)[] = [
        stockTheme ? inbuiltStockThemeOverrides(chartProxyParams, isEnterprise, isTitleEnabled()) : undefined,
        pieAndDonutOverrides(),
        chartThemeDefaults,
        crossFilteringOverrides,
        gridOptionsThemeOverrides,
        apiThemeOverrides,
        { ...chartOptionsToRestore },
        updatedOverrides,
    ];

    // Recursively nest theme overrides so they are applied with correct precedence in
    // Standalone Charts - this is an undocumented feature.
    // Outermost theme overrides will be the formatting panel configured values, so they are
    // differentiated from grid-config and inbuilt overrides.
    const theme = overrides
        .filter((v): v is AgChartThemeOverrides => !!v)
        .reduce(
            (r, n): AgChartTheme => ({
                baseTheme: r as any,
                overrides: n,
            }),
            rootTheme
        );

    // Avoid explicitly setting the `theme.palette` property unless we're using the restored theme
    // AND the palette is actually different.
    if (chartPaletteToRestore && themeName === chartThemeToRestore) {
        const rootThemePalette = chartProxyParams.agChartsExports._Theme.getChartTheme(rootTheme).palette;
        if (!isIdenticalPalette(chartPaletteToRestore, rootThemePalette)) {
            theme.palette = chartPaletteToRestore;
        }
    }

    return theme;
}

function isIdenticalPalette(paletteA: AgChartThemePalette, paletteB: AgChartThemePalette) {
    const arrayCompare = (arrA?: any[], arrB?: any[]) => {
        if (arrA === arrB) {
            return true;
        }
        if (arrA?.length !== arrB?.length) {
            return false;
        }

        return arrA?.every((v: any, i) => v === arrB?.[i]) ?? false;
    };

    return arrayCompare(paletteA.fills, paletteB.fills) && arrayCompare(paletteA.strokes, paletteB.strokes);
}

// `Record<string, true>` allows themes newer than the pinned AG Charts; a missing `AgChartThemeName` still fails.
const STOCK_THEMES: Record<AgChartThemeName, true> & Record<string, true> = {
    'ag-default': true,
    'ag-default-dark': true,
    'ag-sheets': true,
    'ag-sheets-dark': true,
    'ag-polychroma': true,
    'ag-polychroma-dark': true,
    'ag-vivid': true,
    'ag-vivid-dark': true,
    'ag-material': true,
    'ag-material-dark': true,
    'ag-financial': true,
    'ag-financial-dark': true,
    'ag-opal': true,
    'ag-opal-dark': true,
    'ag-opal-financial': true,
    'ag-opal-financial-dark': true,
};

export function isStockTheme(themeName: string): themeName is AgChartThemeName {
    return Object.prototype.hasOwnProperty.call(STOCK_THEMES, themeName);
}

/** Stock themes AG Charts renamed without keeping the old name as an alias. */
const RENAMED_STOCK_THEMES: Record<string, AgChartThemeName> = {
    'ag-accessible': 'ag-opal',
    'ag-accessible-dark': 'ag-opal-dark',
    'ag-accessible-financial': 'ag-opal-financial',
    'ag-accessible-financial-dark': 'ag-opal-financial-dark',
};

/**
 * Returns the current name of a stock theme AG Charts has renamed, or `themeName` unchanged otherwise.
 * A custom theme registered under an old stock theme name keeps that name.
 */
export function migrateThemeName(themeName: string, customChartThemes?: Record<string, unknown>): string {
    const hasOwn = (obj: object | undefined) => obj != null && Object.prototype.hasOwnProperty.call(obj, themeName);
    if (!hasOwn(RENAMED_STOCK_THEMES) || hasOwn(customChartThemes)) {
        return themeName;
    }
    return RENAMED_STOCK_THEMES[themeName];
}

function createCrossFilterThemeOverrides(
    proxy: ChartProxy,
    chartProxyParams: ChartProxyParams,
    seriesType: ChartSeriesType
): AgChartThemeOverrides {
    const legend = {
        listeners: {
            legendItemClick: (e: any) => {
                const chart = proxy.getChart();
                const eligibleSeriesIds = [e.seriesId, `${e.seriesId}-filtered-out`];
                for (const s of chart.series.filter((s) => eligibleSeriesIds.includes(s.id))) {
                    s.toggleSeriesItem(undefined, 'category', e.itemId, undefined);
                }
            },
        },
    };

    const common = {
        tooltip: {
            delay: 500,
        },
        legend,
        listeners: {
            click: (e: any) => chartProxyParams.crossFilterCallback(e, true),
        },
    };

    if (seriesType === 'pie' || seriesType === 'donut') {
        return {
            [seriesType]: {
                series: {
                    fills: {
                        $applyCycle: [
                            { $palette: 'fills' },
                            {
                                $if: [
                                    { $eq: [{ $value: '$parentIndex' }, 0] },
                                    { $mix: [{ $value: '$1' }, { $ref: 'backgroundColor' }, 0.7] },
                                    { $value: '$1' },
                                ],
                            },
                        ],
                    },
                    strokes: {
                        $applyCycle: [
                            { $palette: 'strokes' },
                            {
                                $if: [
                                    { $eq: [{ $value: '$parentIndex' }, 0] },
                                    { $mix: [{ $value: '$1' }, { $ref: 'backgroundColor' }, 0.7] },
                                    { $value: '$1' },
                                ],
                            },
                        ],
                    },
                },
                ...common,
            },
        };
    }

    const fill: { fill?: object } = {};
    if (seriesType !== 'line') {
        fill.fill = {
            $if: [
                { $isEven: [{ $value: '$index' }] },
                { $palette: 'fill' },
                {
                    $mix: [
                        {
                            $path: ['../$prevIndex/fill', { $palette: 'fill' }],
                        },
                        { $ref: 'backgroundColor' },
                        0.7,
                    ],
                },
            ],
        };
    }

    return {
        [seriesType]: {
            series: {
                stroke: {
                    $if: [
                        { $isEven: [{ $value: '$index' }] },
                        { $palette: 'stroke' },
                        {
                            $mix: [
                                {
                                    $path: ['../$prevIndex/fill', { $palette: 'stroke' }],
                                },
                                { $ref: 'backgroundColor' },
                                0.7,
                            ],
                        },
                    ],
                },
                ...fill,
            },
            ...common,
        },
    };
}

const STATIC_INBUILT_STOCK_THEME_AXES_OVERRIDES = ALL_AXIS_TYPES.reduce(
    (r, n) => ({ ...r, [n]: { title: { _enabledFromTheme: true } } }),
    {}
);

function inbuiltStockThemeOverrides(params: ChartProxyParams, isEnterprise: boolean, titleEnabled: boolean) {
    const extraPadding = params.getExtraPaddingDirections();
    return {
        common: {
            ...(isEnterprise ? { animation: { duration: 500 } } : undefined),
            axes: STATIC_INBUILT_STOCK_THEME_AXES_OVERRIDES,
            padding: {
                // don't add extra padding when a title is present!
                top: !titleEnabled && extraPadding.includes('top') ? 40 : 20,
                right: extraPadding.includes('right') ? 30 : 20,
                bottom: extraPadding.includes('bottom') ? 40 : 20,
                left: extraPadding.includes('left') ? 30 : 20,
            },
        },
    };
}

function pieAndDonutOverrides() {
    return {
        pie: {
            series: {
                title: { _enabledFromTheme: true },
                calloutLabel: { _enabledFromTheme: true },
                sectorLabel: {
                    enabled: false,
                    _enabledFromTheme: true,
                },
            } as any,
        },
        donut: {
            series: {
                title: { _enabledFromTheme: true },
                calloutLabel: { _enabledFromTheme: true },
                sectorLabel: {
                    enabled: false,
                    _enabledFromTheme: true,
                },
            } as any,
        },
    };
}

export function lookupCustomChartTheme(chartProxyParams: ChartProxyParams, name: string): AgChartTheme {
    const { customChartThemes } = chartProxyParams;
    const customChartTheme =
        name === GRID_THEME_CHART_THEME_NAME ? chartProxyParams.getGridThemeChartTheme() : customChartThemes?.[name];

    if (!customChartTheme) {
        _warnForGrid(chartProxyParams.gridId, 140, { name });
    }

    return customChartTheme as AgChartTheme;
}

export function getSeriesHighlight(
    crossFiltering: boolean,
    isSingleSeries?: boolean
): AgMultiSeriesHighlightOptions<AgBaseHighlightStyleOptions> {
    const highlight: AgMultiSeriesHighlightOptions<AgBaseHighlightStyleOptions> = {
        highlightedItem: {
            strokeWidth: 2,
        },
    };
    if (!isSingleSeries) {
        highlight.unhighlightedSeries = {
            opacity: 1,
        };
    }
    if (!crossFiltering) {
        highlight.unhighlightedItem = {
            opacity: 1,
        };
    }
    return highlight;
}

const DEFAULT_THEMES = ['ag-default', 'ag-material', 'ag-sheets', 'ag-polychroma', 'ag-vivid'];

/** The name the chart model records for a chart theme object set as the grid theme's default. */
const GRID_THEME_CHART_THEME_NAME = 'ag-grid-theme-chart-theme';

const ACCESSIBLE_THEMES = new Set(['ag-opal', 'ag-opal-dark']);
const DARK_SUFFIX = '-dark';
const IMPLICIT_BASE_THEME: AgChartThemeName = 'ag-default';

type GridThemeChartTheme = string | AgChartTheme;

/** The default chart theme set by the grid theme for its active mode, or undefined when it sets none. */
export function getGridThemeChartTheme(beans: BeanCollection): GridThemeChartTheme | undefined {
    const resolution = beans.environment.getThemeChartTheme();
    if (!resolution) {
        return undefined;
    }
    const { explicit, explicitAllModes, scheme } = resolution;
    if (explicit === undefined) {
        return scheme;
    }
    // A chart theme set for every mode follows the colour scheme into dark mode
    return explicitAllModes && typeof scheme === 'string' && isDarkThemeName(scheme) ? toDarkTheme(explicit) : explicit;
}

/** The base theme of the grid theme's chart theme for its active modes, which tells its light and dark variants apart. */
export function getGridThemeChartThemeBase(beans: BeanCollection): string | undefined {
    return getBaseThemeName(getGridThemeChartTheme(beans));
}

/** The chart themes the user can pick from, the first being the default. */
export function getAvailableChartThemes(beans: BeanCollection): string[] {
    const { gos } = beans;
    const chartThemes = gos.get('chartThemes');
    if (chartThemes) {
        const customChartThemes = gos.get('customChartThemes');
        return chartThemes.map((themeName) => migrateThemeName(themeName, customChartThemes));
    }
    const gridThemeChartTheme = getGridThemeChartTheme(beans);
    if (gridThemeChartTheme === undefined) {
        return DEFAULT_THEMES;
    }
    const name = getChartThemeName(gridThemeChartTheme);
    if (isAccessibleTheme(gridThemeChartTheme)) {
        return [name];
    }
    const defaultThemes = isDarkTheme(gridThemeChartTheme)
        ? DEFAULT_THEMES.map((themeName) => toDarkThemeName(themeName))
        : DEFAULT_THEMES;
    return [name, ...defaultThemes.filter((themeName) => themeName !== name)];
}

/** The available theme to use for a requested one, matching a stock theme to its light or dark variant. */
export function resolveChartThemeName(requested: string | undefined, available: string[]): string {
    if (requested === undefined) {
        return available[0];
    }
    if (available.includes(requested)) {
        return requested;
    }
    const otherVariant = requested.endsWith(DARK_SUFFIX)
        ? requested.slice(0, -DARK_SUFFIX.length)
        : toDarkThemeName(requested);
    return isStockTheme(otherVariant) && available.includes(otherVariant) ? otherVariant : available[0];
}

function getChartThemeName(chartTheme: GridThemeChartTheme): string {
    if (typeof chartTheme === 'string') {
        return chartTheme;
    }
    const { baseTheme } = chartTheme;
    const isBaseThemeOnly = typeof baseTheme === 'string' && Object.keys(chartTheme).length === 1;
    return isBaseThemeOnly ? baseTheme : GRID_THEME_CHART_THEME_NAME;
}

function getBaseThemeName(chartTheme: GridThemeChartTheme | undefined): string | undefined {
    return typeof chartTheme === 'object' ? getBaseTheme(chartTheme) : chartTheme;
}

// AG Charts builds a theme object that omits its base on the light default theme
function getBaseTheme(chartTheme: AgChartTheme): AgChartThemeName {
    return chartTheme.baseTheme ?? IMPLICIT_BASE_THEME;
}

function isAccessibleTheme(chartTheme: GridThemeChartTheme): boolean {
    const themeName = getBaseThemeName(chartTheme);
    return themeName != null && ACCESSIBLE_THEMES.has(themeName);
}

function isDarkTheme(chartTheme: GridThemeChartTheme): boolean {
    return isDarkThemeName(getBaseThemeName(chartTheme));
}

function isDarkThemeName(themeName: string | undefined): boolean {
    return !!themeName?.endsWith(DARK_SUFFIX);
}

function toDarkThemeName(themeName: string): string {
    const darkThemeName = themeName + DARK_SUFFIX;
    return !isDarkThemeName(themeName) && isStockTheme(darkThemeName) ? darkThemeName : themeName;
}

function toDarkTheme(chartTheme: GridThemeChartTheme): GridThemeChartTheme {
    if (typeof chartTheme === 'string') {
        return toDarkThemeName(chartTheme);
    }
    const baseTheme = getBaseTheme(chartTheme);
    const darkBaseTheme = toDarkThemeName(baseTheme);
    return isStockTheme(darkBaseTheme) && darkBaseTheme !== baseTheme
        ? { ...chartTheme, baseTheme: darkBaseTheme }
        : chartTheme;
}
