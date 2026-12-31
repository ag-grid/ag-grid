import { type Palette, fromThemePalette } from '@ag-website-shared/components/theme-builder/palette';
import {
    type ThemeCodeExtension,
    type ValidationResult,
    noParamsError,
    validateThemeCode,
} from '@ag-website-shared/components/theme-builder/themeImport';

import type { GridBaseThemeId } from './baseTheme';
import { allPresets, applyGridPreset } from './presets';

const CHART_PALETTE_FOUND = 'a chart palette';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value != null && !Array.isArray(value);

const withoutImportsOrComments = (code: string) =>
    code.replace(/\/\*[\s\S]*?\*\/|\/\/.*|^\s*import\b[^;]*?\bfrom\s*['"][^'"]*['"]/gm, '');

/** The theme the code builds on: a theme only imported or named in a comment does not count. */
export const readBaseTheme = (code: string): GridBaseThemeId => {
    const source = withoutImportsOrComments(code);
    if (/\btheme(?:Quartz|Opal)\b/.exec(source)?.[0] !== 'themeOpal') {
        return 'quartz';
    }
    return /\.withPart\(\s*colorSchemeOpalDark\s*\)/.test(source) ? 'accessibleDark' : 'accessibleLight';
};

const chartThemeOptions = (baseTheme: GridBaseThemeId): ThemeCodeExtension<Palette> => ({
    key: 'customChartThemes',
    read: (customChartThemes) =>
        isPlainObject(customChartThemes)
            ? fromThemePalette(Object.values(customChartThemes).find(isPlainObject)?.palette)
            : undefined,
    apply: (store, preset, chartPalette) => applyGridPreset(store, { ...preset, baseTheme, chartPalette }),
    describe: () => CHART_PALETTE_FOUND,
});

/** Grid theme code, optionally followed by the exported chart theme options. */
export const validateGridThemeCode = (code: string): ValidationResult => {
    const baseTheme = readBaseTheme(code);
    const chartOptions = chartThemeOptions(baseTheme);
    let chartPalette: Palette | undefined;
    const result = validateThemeCode(code, {
        ...chartOptions,
        read: (value) => (chartPalette = chartOptions.read(value)),
    });
    if (baseTheme === 'quartz' || result.status !== 'error' || result.error !== noParamsError()) {
        return result;
    }

    // An untouched accessible theme exports no params, so the theme itself is what was found.
    const found = `Found the accessible ${baseTheme === 'accessibleDark' ? 'dark' : 'light'} theme`;
    const preset = allPresets.find((candidate) => candidate.baseTheme === baseTheme)!;
    return {
        status: 'success',
        validParamCount: 0,
        summary: chartPalette ? `${found} and ${CHART_PALETTE_FOUND}` : found,
        apply: (store) => chartOptions.apply(store, preset, chartPalette),
    };
};
