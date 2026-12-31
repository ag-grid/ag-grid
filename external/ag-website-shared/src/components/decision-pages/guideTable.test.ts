import { describe, expect, test } from 'vitest';

import { groupGuideTableRows } from './guideTable';

describe('groupGuideTableRows', () => {
    const row = (cell: string) => ({ cells: [cell] });

    test('starts a group at each group row', () => {
        expect(groupGuideTableRows([{ group: 'A' }, row('a1'), row('a2'), { group: 'B' }, row('b1')])).toEqual([
            { name: 'A', rows: [row('a1'), row('a2')] },
            { name: 'B', rows: [row('b1')] },
        ]);
    });

    test('keeps rows before the first group row in an unnamed group', () => {
        expect(groupGuideTableRows([row('x'), { group: 'A' }, row('a1')])).toEqual([
            { rows: [row('x')] },
            { name: 'A', rows: [row('a1')] },
        ]);
    });
});
