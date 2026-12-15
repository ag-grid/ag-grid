import { type Palette, fromThemePalette } from '@ag-website-shared/components/theme-builder/palette';
import { type ThemeCodeExtension, validateThemeCode } from '@ag-website-shared/components/theme-builder/themeImport';

import type { GridBaseThemeId } from './baseTheme';
import { applyGridPreset } from './presets';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value != null && !Array.isArray(value);

export const readBaseTheme = (code: string): GridBaseThemeId => {
    if (!/\bthemeOpal\b/.test(code)) {
        return 'quartz';
    }
    return /\bcolorSchemeOpalDark\b/.test(code) ? 'accessibleDark' : 'accessibleLight';
};

const chartThemeOptions = (baseTheme: GridBaseThemeId): ThemeCodeExtension<Palette> => ({
    key: 'customChartThemes',
    read: (customChartThemes) =>
        isPlainObject(customChartThemes)
            ? fromThemePalette(Object.values(customChartThemes).find(isPlainObject)?.palette)
            : undefined,
    apply: (store, preset, chartPalette) => applyGridPreset(store, { ...preset, baseTheme, chartPalette }),
    describe: () => 'a chart palette',
});

/** Grid theme code, optionally followed by the exported chart theme options. */
export const validateGridThemeCode = (code: string) => validateThemeCode(code, chartThemeOptions(readBaseTheme(code)));
