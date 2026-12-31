import type { ThemeCodeBase } from '@ag-website-shared/components/theme-builder/themeImport';
import { atomWithJSONStorage } from '@ag-website-shared/theming/JSONStorage';
import type { Store } from '@ag-website-shared/theming/store';
import type { AgChartThemeName } from 'ag-charts-community';
import { atom, useAtomValue } from 'jotai';

import { type Theme, colorSchemeOpalDark, themeOpal, themeQuartz } from 'ag-grid-community';

export type GridBaseThemeId = 'quartz' | 'accessibleLight' | 'accessibleDark';

type GridBaseTheme = {
    theme: Theme;
    code: ThemeCodeBase;
    chartTheme: AgChartThemeName;
};

export const GRID_BASE_THEMES: Record<GridBaseThemeId, GridBaseTheme> = {
    quartz: {
        theme: themeQuartz,
        code: { themeVariable: 'themeQuartz' },
        chartTheme: 'ag-default',
    },
    accessibleLight: {
        theme: themeOpal,
        code: { themeVariable: 'themeOpal' },
        chartTheme: 'ag-opal',
    },
    accessibleDark: {
        theme: themeOpal.withPart(colorSchemeOpalDark),
        code: { themeVariable: 'themeOpal', parts: ['colorSchemeOpalDark'] },
        chartTheme: 'ag-opal-dark',
    },
};

const baseThemeIdAtom = atomWithJSONStorage<GridBaseThemeId | undefined>('grid-base-theme', undefined);

const resolvedBaseThemeAtom = atom(
    (get) => GRID_BASE_THEMES[get(baseThemeIdAtom) ?? 'quartz'] ?? GRID_BASE_THEMES.quartz
);

export const renderedGridBaseThemeAtom = atom((get) => get(resolvedBaseThemeAtom).theme);

export const useGridBaseTheme = () => useAtomValue(resolvedBaseThemeAtom);

export const setGridBaseTheme = (store: Store, id: GridBaseThemeId) =>
    store.set(baseThemeIdAtom, id === 'quartz' ? undefined : id);
