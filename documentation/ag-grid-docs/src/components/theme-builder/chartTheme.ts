import {
    EMPTY_PALETTE,
    type Palette,
    type StrokeDirection,
    fromThemePalette,
    toThemePalette,
} from '@ag-website-shared/components/theme-builder/palette';
import { atomWithJSONStorage } from '@ag-website-shared/theming/JSONStorage';
import { RGBAColor } from '@ag-website-shared/theming/RGBAColor';
import { addChangedModelItem } from '@ag-website-shared/theming/changed-model-items';
import {
    type RenderedThemeInfo,
    useRenderedTheme,
    useRenderedThemeInfo,
} from '@ag-website-shared/theming/rendered-theme';
import type { Store } from '@ag-website-shared/theming/store';
import { getThemeDefaultParams, paramToVariableName, reinterpretCSSValue } from '@ag-website-shared/theming/utils';
import { _Theme } from 'ag-charts-community';
import type { AgChartTheme, AgChartThemeName, AgChartThemeOverrides, AgChartThemeParams } from 'ag-charts-community';
import { useAtom, useAtomValue, useStore } from 'jotai';
import { useCallback, useMemo } from 'react';

import { useGridBaseTheme } from './baseTheme';

export const CHART_THEME_NAME = 'myChartTheme';

/** The accessible chart themes put each series colour in a pattern's backgroundFill. */
const fillColor = (fill: unknown): unknown =>
    typeof fill === 'object' && fill != null && 'type' in fill && fill.type === 'pattern' && 'backgroundFill' in fill
        ? fill.backgroundFill
        : fill;

export const getChartThemePalette = (themeName: AgChartThemeName): Palette => {
    const { palette } = _Theme.getChartTheme(themeName);
    return fromThemePalette({ ...palette, fills: palette.fills.map(fillColor) }) ?? EMPTY_PALETTE;
};

/** No grid param holds a series palette, so it has its own atom. Unset means the base theme's palette shows through. */
const paletteAtom = atomWithJSONStorage<Palette | undefined>('grid-chart-palette', undefined);

export const useChartPalette = () => {
    const store = useStore();
    const [stored, setStored] = useAtom(paletteAtom);
    const { chartTheme } = useGridBaseTheme();
    const basePalette = useMemo(() => getChartThemePalette(chartTheme), [chartTheme]);
    // No ParamModel for the provider's listeners to watch, so an edit reports itself.
    const setPalette = useCallback(
        (palette: Palette) => {
            setStored(palette);
            addChangedModelItem(store, 'grid-chart-palette');
        },
        [store, setStored]
    );
    return [stored ?? basePalette, setPalette] as const;
};

/** Preview only: kept out of the stored palette and the exported theme. */
const previewStrokesAtom = atomWithJSONStorage<boolean>('grid-chart-preview-strokes', false);

export const usePreviewStrokes = () => useAtom(previewStrokesAtom);

export const setStoredChartPalette = (store: Store, palette: Palette | undefined) => store.set(paletteAtom, palette);

/** Resolved to literal values, as AG Charts reads a CSS variable once rather than following it. */
const resolveParam = (param: string, type: 'color' | 'fontFamily') =>
    reinterpretCSSValue(`var(${paramToVariableName(param)})`, type) || undefined;

const resolveRGBAColor = (param: string) => {
    const value = resolveParam(param, 'color');
    return value ? RGBAColor.reinterpretCss(value) : undefined;
};

const resolveColor = (param: string) => resolveRGBAColor(param)?.toCSSHex();

/** Linked strokes lighten their fill on a dark theme, as the stock dark themes' strokes do. */
const resolveStrokeDirection = (): StrokeDirection => {
    const foreground = resolveRGBAColor('foregroundColor');
    const background = resolveRGBAColor('backgroundColor');
    return foreground && background && foreground.grayscale() > background.grayscale() ? 'lighten' : 'darken';
};

export const useStrokeDirection = (): StrokeDirection => {
    // Subscribed for the re-render on a param edit; the colours are read from the CSS it installs.
    useRenderedTheme();
    return resolveStrokeDirection();
};

type ChartFontFamily = NonNullable<AgChartThemeParams['fontFamily']>;

const CSS_WIDE_KEYWORDS = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);

const isFontName = (value: unknown) =>
    (typeof value === 'string' && !CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase())) ||
    (typeof value === 'object' && value != null && 'googleFont' in value && typeof value.googleFont === 'string');

const isChartFontFamily = (value: unknown): value is ChartFontFamily =>
    isFontName(value) || (Array.isArray(value) && value.every(isFontName));

/** The grid's own font value, which charts share the shape of, so the export reads as the user wrote it. */
const resolveFontFamily = (theme: RenderedThemeInfo['theme']): ChartFontFamily | undefined => {
    const { fontFamily } = getThemeDefaultParams(theme);
    // A reference to another param or a CSS keyword falls back to the value it resolves to.
    return isChartFontFamily(fontFamily) ? fontFamily : resolveParam('fontFamily', 'fontFamily');
};

/** The editor hides the semantic colours, so any already stored stay out of the theme. */
const withoutSemanticColors = ({ fills, strokes, strokesDerived }: Palette): Palette => ({
    fills,
    strokes,
    strokesDerived,
});

const buildChartTheme = (
    theme: RenderedThemeInfo['theme'],
    baseTheme: AgChartThemeName,
    palette: Palette | undefined
): AgChartTheme => {
    const params: AgChartThemeParams = {
        backgroundColor: resolveColor('backgroundColor'),
        foregroundColor: resolveColor('foregroundColor'),
        accentColor: resolveColor('accentColor'),
        fontFamily: resolveFontFamily(theme),
    };
    return {
        baseTheme,
        ...(palette ? { palette: toThemePalette(withoutSemanticColors(palette), resolveStrokeDirection()) } : {}),
        params: Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined)),
    };
};

/** Stable while its content is, since most param edits leave the chart theme unchanged. */
export const useChartTheme = (): AgChartTheme => {
    const { theme } = useRenderedThemeInfo();
    const { chartTheme } = useGridBaseTheme();
    const json = JSON.stringify(buildChartTheme(theme, chartTheme, useAtomValue(paletteAtom)));
    return useMemo<AgChartTheme>(() => JSON.parse(json), [json]);
};

/**
 * AG Charts draws most series' strokes at zero width unless a stroke is set, so these are its widths once one is.
 * Series that already outline themselves are left out, as is waterfall, which colours its bars from the base theme rather than the series palette.
 */
const PREVIEW_STROKE_OVERRIDES = {
    bar: { series: { strokeWidth: 2 } },
    area: { series: { strokeWidth: 2 } },
    'range-bar': { series: { strokeWidth: 2 } },
    pie: { series: { strokeWidth: 2 } },
    donut: { series: { strokeWidth: 2 } },
    sunburst: { series: { strokeWidth: 2 } },
    heatmap: { series: { strokeWidth: 2 } },
    funnel: { series: { strokeWidth: 2 } },
    'cone-funnel': { series: { strokeWidth: 2 } },
    pyramid: { series: { strokeWidth: 2 } },
    'radial-column': { series: { strokeWidth: 1 } },
    'radial-bar': { series: { strokeWidth: 1 } },
    // A line draws in its fill colour, leaving only the markers to show the strokes.
    line: { series: { marker: { strokeWidth: 1 } } },
    'radar-line': { series: { marker: { strokeWidth: 1 } } },
} satisfies AgChartThemeOverrides;

/** The exported theme, plus the stroke widths while the palette editor previews strokes. */
export const usePreviewChartTheme = (): AgChartTheme => {
    const chartTheme = useChartTheme();
    const previewStrokes = useAtomValue(previewStrokesAtom);
    return useMemo(
        () => (previewStrokes ? { ...chartTheme, overrides: PREVIEW_STROKE_OVERRIDES } : chartTheme),
        [chartTheme, previewStrokes]
    );
};

export const CHART_THEMES = [CHART_THEME_NAME];

export const renderChartThemeCode = (chartTheme: AgChartTheme): string => {
    const options = { customChartThemes: { [CHART_THEME_NAME]: chartTheme }, chartThemes: CHART_THEMES };
    const optionsJS = JSON.stringify(options, null, 4).replaceAll(/^(\s+)"([^"]+)":/gm, '$1$2:');
    return `// to style integrated charts to match, add these to your grid options\nexport const myChartThemeOptions = ${optionsJS};\n`;
};
