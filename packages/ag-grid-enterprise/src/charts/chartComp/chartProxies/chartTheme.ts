import type {
    AgBaseHighlightStyleOptions,
    AgChartTheme,
    AgChartThemeName,
    AgChartThemeOverrides,
    AgChartThemePalette,
    AgMultiSeriesHighlightOptions,
} from 'ag-charts-types';

import { _warnForGrid } from 'ag-grid-community';

import { ALL_AXIS_TYPES } from '../utils/axisTypeMapper';
import { get } from '../utils/object';
import type { ChartSeriesType } from '../utils/seriesTypeMapper';
import { getSeriesType } from '../utils/seriesTypeMapper';
import type { ChartProxy, ChartProxyParams } from './chartProxy';

/** A theme as `createAgChartTheme` builds it: each layer of overrides nests the layers below it as its `baseTheme`. */
export type NestedChartTheme = Omit<AgChartTheme, 'baseTheme'> & { baseTheme?: AgChartThemeName | NestedChartTheme };

export function createAgChartTheme(
    chartProxyParams: ChartProxyParams,
    proxy: ChartProxy,
    isEnterprise: boolean,
    chartThemeDefaults?: AgChartThemeOverrides,
    updatedOverrides?: AgChartThemeOverrides
): NestedChartTheme {
    const { chartOptionsToRestore, chartPaletteToRestore, chartThemeToRestore } = chartProxyParams;
    const themeName = getSelectedTheme(chartProxyParams);
    const stockTheme = isStockTheme(themeName);

    const rootTheme = withLabelDefaults(
        stockTheme ? { baseTheme: themeName } : (lookupCustomChartTheme(chartProxyParams, themeName) ?? {})
    );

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
        .reduce<NestedChartTheme>(
            (r, n) => ({
                baseTheme: r,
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

const UNFITTED_LABEL = { wrapping: 'never', truncate: false } as const;
const OVERLAP_CHART_LABELS = { axisLabels: true, crossLineLabels: true, regionLabels: true } as const;
const OVERLAP_CHART_LABELS_AND_SERIES_AREA = { ...OVERLAP_CHART_LABELS, seriesArea: true } as const;
const ALWAYS_SHOWN_LABEL = {
    ...UNFITTED_LABEL,
    collision: { alwaysShow: true, collideWith: OVERLAP_CHART_LABELS },
} as const;
const ALWAYS_SHOWN_MARKER_LABEL = {
    ...UNFITTED_LABEL,
    collision: { alwaysShow: true, collideWith: OVERLAP_CHART_LABELS_AND_SERIES_AREA },
} as const;
const SCATTER_LABEL = {
    ...UNFITTED_LABEL,
    enabled: false,
    placement: 'top',
    collision: { collideWith: OVERLAP_CHART_LABELS_AND_SERIES_AREA },
} as const;
const PIE_LABELS = { itemPadding: 0, sectorLabel: UNFITTED_LABEL, calloutLabel: UNFITTED_LABEL } as const;
const UNTRUNCATED_AXIS_LABEL = { label: { truncate: false } };

/** Label defaults Integrated Charts keeps in place of AG Charts' own, beneath every theme and override a user supplies. */
const LABEL_DEFAULT_OVERRIDES: AgChartThemeOverrides = {
    common: {
        axes: {
            category: UNTRUNCATED_AXIS_LABEL,
            'grouped-category': UNTRUNCATED_AXIS_LABEL,
            time: UNTRUNCATED_AXIS_LABEL,
        },
    },
    bar: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_LABEL, placement: 'inside-center' } } },
    histogram: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_LABEL, placement: 'inside-center' } } },
    waterfall: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_LABEL, placement: 'outside-end', padding: 6 } } },
    'range-bar': { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_LABEL, placement: 'inside', padding: 6 } } },
    'range-area': { series: { label: { ...ALWAYS_SHOWN_MARKER_LABEL, placement: 'outside', padding: 10 } } },
    line: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_MARKER_LABEL, placement: 'top' } } },
    area: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_MARKER_LABEL, placement: 'top' } } },
    scatter: { series: { itemPadding: 0, label: SCATTER_LABEL } },
    bubble: { series: { itemPadding: 0, label: SCATTER_LABEL } },
    funnel: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_LABEL, placement: 'inside-center' } } },
    pyramid: { series: { itemPadding: 0, label: { ...ALWAYS_SHOWN_LABEL, placement: 'inside-center' } } },
    'cone-funnel': { series: { label: ALWAYS_SHOWN_LABEL } },
    pie: { series: PIE_LABELS },
    donut: { series: PIE_LABELS },
    heatmap: {
        series: { itemPadding: 3, label: { truncate: true, collision: { collideWith: OVERLAP_CHART_LABELS } } },
    },
    sunburst: {
        series: { label: { wrapping: 'never' }, secondaryLabel: { wrapping: 'never', truncate: true } },
    },
    treemap: {
        series: {
            tile: { secondaryLabel: { wrapping: 'never', truncate: true } },
            group: { label: { ...UNFITTED_LABEL, collision: { alwaysShow: true } } },
        },
    },
};

/** Puts the label defaults directly above the stock theme `theme` is based on, so every layer of `theme` takes precedence. */
function withLabelDefaults({ baseTheme, ...theme }: AgChartTheme): NestedChartTheme {
    return { ...theme, baseTheme: { baseTheme, overrides: LABEL_DEFAULT_OVERRIDES } };
}

function getSelectedTheme(chartProxyParams: ChartProxyParams): string {
    let chartThemeName = chartProxyParams.getChartThemeName();
    const availableThemes = chartProxyParams.getChartThemes();

    if (!availableThemes.includes(chartThemeName)) {
        chartThemeName = availableThemes[0];
    }

    return chartThemeName;
}

export function lookupCustomChartTheme(chartProxyParams: ChartProxyParams, name: string): AgChartTheme {
    const { customChartThemes } = chartProxyParams;
    const customChartTheme = customChartThemes?.[name];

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
