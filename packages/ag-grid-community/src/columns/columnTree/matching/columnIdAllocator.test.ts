import { ColumnIdAllocator } from './columnIdAllocator';

describe('ColumnIdAllocator', () => {
    test('a suffix skips the ids this build gave and those a definition declares or makes from its field', () => {
        const ids = new ColumnIdAllocator({}, undefined, 1);
        ids.learn(new Set(['x_2']), new Set(['x_3']), 0);

        expect([ids.allocate('x_4', false), ids.allocate('x', true), ids.allocate('x', true)]).toEqual([
            'x_4',
            'x',
            'x_1',
        ]);
        expect(ids.allocate('x', true)).toBe('x_5');
    });

    test('a generated id yields to a declared one, a declared id only to an id already taken', () => {
        const ids = new ColumnIdAllocator({}, undefined, 1);
        ids.learn(new Set(['y']), new Set(), 0);

        expect([ids.allocate('y', true), ids.allocate('y', false), ids.allocate('y', false)]).toEqual([
            'y_1',
            'y',
            'y_2',
        ]);
    });

    test('a claimed id is skipped by later suffixes; a sibling id only by the column given it', () => {
        const ids = new ColumnIdAllocator({}, undefined, 1);
        ids.claim('z');
        ids.claim('z_1');

        expect([ids.allocate('z', true, ['z_2']), ids.allocate('z', true)]).toEqual(['z_3', 'z_2']);
    });
});
