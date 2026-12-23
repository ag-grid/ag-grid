import { createPart, createSharedTheme } from 'ag-stack';
import { describe, expect, it } from 'vitest';

import { getEffectiveParts } from './base-theme';

const ignore = () => {};
const emptyTheme = createSharedTheme({ themeLogger: { error: ignore, warn: ignore, preInitErr: ignore } });

describe('getEffectiveParts', () => {
    it('keeps the last part of each feature and every part without one, as the theme renders them', () => {
        const lightIcons = createPart({ feature: 'iconSet' });
        const darkIcons = createPart({ feature: 'iconSet' });
        const tabs = createPart({ feature: 'tabStyle' });
        const accent = createPart({ modeParams: { $default: { accentColor: 'red' } } });
        const spacing = createPart({ modeParams: { $default: { spacing: 4 } } });

        const theme = emptyTheme
            .withPart(lightIcons)
            .withPart(accent)
            .withPart(tabs)
            .withPart(darkIcons)
            .withPart(spacing);

        expect(getEffectiveParts(theme)).toEqual(new Set([accent, tabs, darkIcons, spacing]));
    });
});
