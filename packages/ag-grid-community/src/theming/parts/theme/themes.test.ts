import type { Part } from 'ag-stack';
import { PartImpl, _asThemeImpl } from 'ag-stack';
import { describe, expect, it } from 'vitest';

import { buttonStyleOpal } from '../button-style/button-styles';
import { colorSchemeOpalVariable } from '../color-scheme/color-schemes';
import { tabStyleOpal } from '../tab-style/tab-styles';
import { themeOpal } from './themes';

describe('themeOpal', () => {
    const opalParts: [string, Part][] = [
        ['colour scheme', colorSchemeOpalVariable],
        ['tab style', tabStyleOpal],
        ['button style', buttonStyleOpal],
    ];

    it.each(['$default', 'light', 'dark', 'dark-blue'])('uses the values of its Opal parts in %s mode', (mode) => {
        const themeModeParams = _asThemeImpl(themeOpal)._getModeParams();
        const themeParams = { ...themeModeParams.$default, ...themeModeParams[mode] };
        for (const [partName, part] of opalParts) {
            if (!(part instanceof PartImpl)) {
                throw new Error(`${partName} is not a PartImpl`);
            }
            const partModeParams = part.modeParams;
            const partParams = { ...partModeParams.$default, ...partModeParams[mode] };
            for (const param of Object.keys(partParams)) {
                expect(themeParams[param], `${partName} ${param}`).toEqual(partParams[param]);
            }
        }
    });
});
