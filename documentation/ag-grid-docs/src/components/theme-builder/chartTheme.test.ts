import { _Theme } from 'ag-charts-community';
import { describe, expect, it } from 'vitest';

import { getChartThemePalette } from './chartTheme';

describe('getChartThemePalette', () => {
    it.each(['ag-opal', 'ag-opal-dark'] as const)(
        'reads each of the %s patterns as its tint, under its own stroke',
        (themeName) => {
            const { fills, strokes } = _Theme.getChartTheme(themeName).palette;
            const tints = fills.map((fill) =>
                typeof fill === 'object' && 'backgroundFill' in fill ? fill.backgroundFill : undefined
            );
            const palette = getChartThemePalette(themeName);

            expect(palette.fills).toEqual(tints);
            expect(palette.strokes).toEqual(strokes);
        }
    );
});
