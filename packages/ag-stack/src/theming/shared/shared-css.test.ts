import { describe, expect, it } from 'vitest';

import { defaultModeName } from '../partImpl';
import { _asThemeImpl, createSharedTheme } from '../themeImpl';
import type { ThemeLogger } from '../themeLogger';
import { accentMix, backgroundColor, foregroundMix } from '../themeUtils';

describe('shared theme defaults', () => {
    it('define the panel, list and wrapper params that the shared widget styles use', () => {
        const noop = () => {};
        const themeLogger: ThemeLogger = { error: noop, warn: noop, preInitErr: noop };
        const params = _asThemeImpl(createSharedTheme({ themeLogger }))._getModeParams()[defaultModeName];

        expect(params.panelTitleBarHorizontalPadding).toEqual({ calc: 'spacing * 2' });
        expect(params.selectedRowBackgroundColor).toEqual(accentMix(0.12));
        expect(params.listItemSelectedIconColor).toBe('inherit');
        expect(params.listDragIndicatorWidth).toBe(1);
        expect(params.wrapperBackgroundColor).toEqual(backgroundColor);
        expect(params.selectCellBackgroundColor).toEqual(foregroundMix(0.07));
        expect(params.selectCellBorder).toEqual({ color: foregroundMix(0.13) });
    });
});
