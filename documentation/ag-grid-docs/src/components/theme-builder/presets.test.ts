import { renderThemeCodeSample } from '@ag-website-shared/components/theme-builder/themeImport';
import { allParamModels } from '@ag-website-shared/theming/ParamModel';
import { FeatureModel } from '@ag-website-shared/theming/PartModel';
import { getEffectiveParts } from '@ag-website-shared/theming/base-theme';
import { createStore } from 'jotai';
import { assert, describe, expect, it } from 'vitest';

import * as gridCommunity from 'ag-grid-community';
import {
    type Theme,
    colorSchemeOpalDark,
    iconSetOpal,
    iconSetQuartzRegular,
    themeOpal,
    themeQuartz,
} from 'ag-grid-community';

import { GRID_BASE_THEMES, type GridBaseThemeId, renderedGridBaseThemeAtom } from './baseTheme';
import { readBaseTheme, validateGridThemeCode } from './gridThemeImport';
import { allPresets, applyGridPreset, darkModePreset, lightModePreset } from './presets';
import './registerThemeBuilderConfig';

const ACCESSIBLE: GridBaseThemeId[] = ['accessibleLight', 'accessibleDark'];

const presetOn = (baseTheme: GridBaseThemeId) => allPresets.find((preset) => preset.baseTheme === baseTheme)!;

const iconSetIn = (store: ReturnType<typeof createStore>) =>
    store.get(FeatureModel.for('iconSet').selectedPartAtom).part;

const evaluateExport = (code: string): Theme => {
    const body = code
        .replace(/^import \{ ([^}]+) \} from 'ag-grid-community';$/m, 'const { $1 } = lib;')
        .replace('export const myTheme =', 'return');
    return new Function('lib', body)(gridCommunity);
};

// Drops the empty part the export's withParams({}) adds, which renders nothing.
const renderedParts = (theme: Theme) =>
    [...getEffectiveParts(theme)].filter(
        (part) => part.feature || Object.values(part.modeParams).some((params) => Object.keys(params ?? {}).length)
    );

describe('accessible theme presets', () => {
    it('are offered as shipped, with no params of their own', () => {
        expect(allPresets.filter((preset) => preset.baseTheme).map((preset) => preset.baseTheme)).toEqual(ACCESSIBLE);
        for (const baseTheme of ACCESSIBLE) {
            expect(presetOn(baseTheme).params).toBeUndefined();
            expect(presetOn(baseTheme).parts).toBeUndefined();
            expect(presetOn(baseTheme).chartPalette).toBeUndefined();
        }
    });

    it.each(ACCESSIBLE)('switch the base theme to %s, and any other preset switches it back', (baseTheme) => {
        const store = createStore();

        applyGridPreset(store, presetOn(baseTheme));
        expect(store.get(renderedGridBaseThemeAtom)).toBe(GRID_BASE_THEMES[baseTheme].theme);
        expect(iconSetIn(store)).toBe(iconSetOpal);

        applyGridPreset(store, lightModePreset);
        expect(store.get(renderedGridBaseThemeAtom)).toBe(themeQuartz);
        expect(iconSetIn(store)).toBe(iconSetQuartzRegular);
    });

    it.each(ACCESSIBLE)('leave every %s param to inherit from the accessible theme', (baseTheme) => {
        const store = createStore();
        applyGridPreset(
            store,
            allPresets.find((preset) => preset.params?.accentColor)!
        );
        applyGridPreset(store, presetOn(baseTheme));

        const setParams = allParamModels().filter((param) => store.get(param.valueAtom) !== undefined);
        expect(setParams.map((param) => param.property)).toEqual([]);
    });

    it.each(ACCESSIBLE)('export an untouched %s preset as code that renders as the stock theme', (baseTheme) => {
        const store = createStore();
        applyGridPreset(store, presetOn(baseTheme));
        const theme = store.get(renderedGridBaseThemeAtom);
        expect(getEffectiveParts(theme).has(iconSetIn(store))).toBe(true);

        const code = renderThemeCodeSample(
            { theme, overriddenParams: {}, usedParts: [] },
            GRID_BASE_THEMES[baseTheme].code
        );
        const stock = baseTheme === 'accessibleDark' ? themeOpal.withPart(colorSchemeOpalDark) : themeOpal;

        expect(renderedParts(evaluateExport(code))).toEqual(renderedParts(stock));
        expect(readBaseTheme(code)).toBe(baseTheme);
    });

    it.each(ACCESSIBLE)('import an untouched %s export back onto the accessible theme', (baseTheme) => {
        const code = renderThemeCodeSample(
            { theme: GRID_BASE_THEMES[baseTheme].theme, overriddenParams: {}, usedParts: [] },
            GRID_BASE_THEMES[baseTheme].code
        );
        const result = validateGridThemeCode(code);
        assert(result.status === 'success');

        const store = createStore();
        applyGridPreset(store, darkModePreset);
        result.apply(store);

        expect(store.get(renderedGridBaseThemeAtom)).toBe(GRID_BASE_THEMES[baseTheme].theme);
        expect(iconSetIn(store)).toBe(iconSetOpal);
        expect(allParamModels().filter((param) => store.get(param.valueAtom) !== undefined)).toEqual([]);
    });

    it('still reports values it cannot read in accessible theme code', () => {
        const result = validateGridThemeCode('export const myTheme = themeOpal.withParams({ accentColor: brand });');
        expect(result.status).toBe('error');
    });

    it.each([
        [
            'Quartz code',
            "import { themeQuartz } from 'ag-grid-community';\nexport const myTheme = themeQuartz;",
            'quartz',
        ],
        [
            'code importing both themes',
            "import { themeOpal, themeQuartz } from 'ag-grid-community';\nexport const myTheme = themeQuartz.withParams({});",
            'quartz',
        ],
        [
            'a comment naming themeOpal',
            '// based on themeOpal\nexport const myTheme = themeQuartz.withParams({});',
            'quartz',
        ],
        [
            'code importing an unused dark colour scheme',
            "import { colorSchemeOpalDark, themeOpal } from 'ag-grid-community';\nexport const myTheme = themeOpal;",
            'accessibleLight',
        ],
    ])('reads the base theme from %s', (_, code, baseTheme) => {
        expect(readBaseTheme(code)).toBe(baseTheme);
    });
});
