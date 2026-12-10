import { ThemeImpl, _themePartFeatures } from 'ag-stack';
import { describe, expect, it } from 'vitest';

import * as themesModule from './themes';

const themes = Object.entries(themesModule).filter(
    (entry): entry is [string, ThemeImpl] => entry[1] instanceof ThemeImpl
);

describe('built-in themes', () => {
    it('are discovered from the module exports', () => {
        expect(themes.length).toBeGreaterThan(0);
    });

    it.each(themes)('%s puts its colour scheme after its other swappable parts', (_name, theme) => {
        const swappableFeatures = theme.parts
            .map((part) => part.feature)
            .filter((feature) => (_themePartFeatures as readonly unknown[]).includes(feature));
        expect(swappableFeatures.at(-1)).toBe('colorScheme');
    });

    it.each(themes)('%s uses the cell horizontal padding for the panel title bar', (_name, theme) => {
        expect(theme._getParamsCss()).toContain(
            '--ag-panel-title-bar-horizontal-padding: var(--ag-inherited-panel-title-bar-horizontal-padding, var(--ag-cell-horizontal-padding));'
        );
    });
});
