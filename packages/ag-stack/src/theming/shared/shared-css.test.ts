import { describe, expect, it } from 'vitest';

import { defaultModeName } from '../partImpl';
import { _asThemeImpl, createSharedTheme } from '../themeImpl';
import type { ThemeLogger } from '../themeLogger';
import { accentMix, backgroundColor } from '../themeUtils';

describe('shared theme defaults', () => {
    it('define the params used by the agStack and agWidgets styles without the grid theme', () => {
        const noop = () => {};
        const themeLogger: ThemeLogger = { error: noop, warn: noop, preInitErr: noop };
        const params = _asThemeImpl(createSharedTheme(themeLogger))._getModeParams()[defaultModeName];

        expect(params.panelTitleBarHorizontalPadding).toEqual({ calc: 'spacing * 2' });
        expect(params.listItemSelectedBackgroundColor).toEqual(accentMix(0.12));
        expect(params.listItemSelectedIconColor).toBe('inherit');
        expect(params.listDragIndicatorWidth).toBe(1);
        expect(params.wrapperBackgroundColor).toEqual(backgroundColor);
    });
});
