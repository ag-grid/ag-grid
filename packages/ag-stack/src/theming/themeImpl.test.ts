import { describe, expect, it } from 'vitest';

import { _withPartChartThemes, createPart } from './partImpl';
import { ThemeImpl } from './themeImpl';
import type { ThemeLogger } from './themeLogger';

const theme = new ThemeImpl({ themeLogger: {} as ThemeLogger });
const schemePart = (chartThemes: Record<string, string>) =>
    _withPartChartThemes(createPart({ feature: 'colorScheme' }), chartThemes);
const variableScheme = schemePart({ $default: 'ag-default', dark: 'ag-default-dark' });

describe('ThemeImpl chart theme', () => {
    it('resolves the colour scheme chart theme for the mode, falling back to the default mode', () => {
        const withScheme = theme.withPart(variableScheme);
        expect(withScheme._getChartTheme(['dark']).scheme).toBe('ag-default-dark');
        expect(withScheme._getChartTheme(['unknown']).scheme).toBe('ag-default');
    });

    it('replaces the scheme chart theme when the colour scheme part is replaced or removed', () => {
        const withScheme = theme.withPart(variableScheme);
        expect(withScheme.withPart(schemePart({ $default: 'ag-sheets' }))._getChartTheme(['dark']).scheme).toBe(
            'ag-sheets'
        );
        expect(withScheme.withoutPart('colorScheme')._getChartTheme(['dark']).scheme).toBeUndefined();
    });

    it('keeps withChartTheme separate from the colour scheme, whatever the part order', () => {
        const resolution = theme.withChartTheme('ag-accessible').withPart(variableScheme)._getChartTheme(['dark']);
        expect(resolution).toEqual({ explicit: 'ag-accessible', explicitAllModes: true, scheme: 'ag-default-dark' });
    });

    it('uses a mode-specific withChartTheme value for its mode only', () => {
        const modal = theme.withChartTheme('ag-vivid').withChartTheme('ag-material', 'dark').withParams({});
        expect(modal._getChartTheme(['dark'])).toMatchObject({ explicit: 'ag-material', explicitAllModes: false });
        expect(modal._getChartTheme(['light'])).toMatchObject({ explicit: 'ag-vivid', explicitAllModes: true });
    });

    it('treats a mode-less withChartTheme value as all-modes when no theme mode is active', () => {
        const resolution = theme.withChartTheme('ag-vivid').withPart(variableScheme)._getChartTheme([]);
        expect(resolution).toMatchObject({ explicit: 'ag-vivid', explicitAllModes: true });
    });

    it('clears mode-specific values when a later withChartTheme call has no mode', () => {
        const resolution = theme
            .withChartTheme('ag-material', 'dark')
            .withChartTheme('ag-vivid')
            ._getChartTheme(['dark']);
        expect(resolution).toMatchObject({ explicit: 'ag-vivid', explicitAllModes: true });
    });
});
