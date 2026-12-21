import { TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';
import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';

describe('Column ids by position and definitions matched by their place', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    const colIds = (api: GridApi): string[] => api.getColumns()!.map((col) => col.getColId());
    const parentIds = (api: GridApi): (string | undefined)[] =>
        api.getColumns()!.map((col) => col.getOriginalParent()?.getGroupId());
    /** Each column of `api` as the index it had in `before`, -1 for a new one. */
    const keptFrom = (api: GridApi, before: readonly unknown[]): number[] =>
        api.getColumns()!.map((col) => before.indexOf(col));

    test('padding groups take ids after the ones definitions take by position, each its own', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { headerName: 'P' },
                { field: 'a' },
                { field: 'b' },
                { groupId: 'g', children: [{ field: 'c' }] },
                { headerName: 'Q' },
            ],
        });

        expect({ colIds: colIds(api), parentIds: parentIds(api) }).toEqual({
            colIds: ['0', 'a', 'b', 'c', '1'],
            parentIds: ['2', '3', '4', 'g', '5'],
        });
    });

    test('a padding group takes the first id when no definition takes one by position', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { groupId: 'g', children: [{ field: 'b' }] }],
        });

        expect(parentIds(api)).toEqual(['0', 'g']);
    });

    test('padding groups of columns shallower than a nested group take each their own number, from the first when no definition takes one by position', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'a' },
                { groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'b' }] }] },
                { field: 'c' },
            ],
        });
        const chain = (colId: string): (string | undefined)[] => {
            const inner = api.getColumn(colId)!.getOriginalParent();
            return [inner?.getGroupId(), inner?.getOriginalParent()?.getGroupId()];
        };

        // the outer padding group takes its number first, as the tree is built from the top
        expect({ a: chain('a'), c: chain('c'), parentOfB: chain('b') }).toEqual({
            a: ['1', '0'],
            c: ['3', '2'],
            parentOfB: ['h', 'g'],
        });
    });

    test('columns without colId or field take the next free number, skipping the numeric colIds declared', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{}, { colId: '1' }, { colId: '3' }, {}, {}, {}, { colId: '6' }, {}],
        });

        expect(colIds(api)).toEqual(['0', '1', '3', '2', '4', '5', '6', '7']);
    });

    describe('definitions sharing a field, as the examples of Updating Column Definitions: Matching Columns', () => {
        const price = (headerName: string, context?: string): ColDef => ({ field: 'price', headerName, context });
        const a: ColDef = { field: 'a' };
        const b: ColDef = { field: 'b' };
        const group = (headerName: string, ...children: (ColDef | ColGroupDef)[]): ColGroupDef => ({
            headerName,
            children,
        });
        // Each row: definitions before and after, then each column after as the index it had before (-1: new).
        test.each<[string, (ColDef | ColGroupDef)[], (ColDef | ColGroupDef)[], number[]]>([
            ['reordered: each keeps its column', [price('Bid'), price('Ask')], [price('Ask'), price('Bid')], [1, 0]],
            ['one removed: the other keeps its column', [price('Bid'), price('Ask')], [price('Ask')], [1]],
            ['one added before: the other keeps its column', [price('Ask')], [price('Bid'), price('Ask')], [-1, 0]],
            [
                'a moved one keeps its column while others are replaced',
                [price('Bid'), price('Ask'), price('Mid')],
                [price('Mid'), price('Quote')],
                [2, -1],
            ],
            [
                'equal headerNames swapped: each by its other values',
                [price('X', 'p'), price('X', 'q')],
                [price('X', 'q'), price('X', 'p')],
                [1, 0],
            ],
            ['equal ones: in order', [price('X'), price('X'), price('X')], [price('X'), price('X')], [0, 1]],
            [
                'equal ones pair in order before a changed one, which takes the column left',
                [price('X'), price('X'), price('X')],
                [price('X'), price('Y'), price('X')],
                [0, 2, 1],
            ],
            [
                'equal ones moved before other columns: in order',
                [a, price('X'), b, price('X')],
                [price('X'), price('X'), a, b],
                [1, 3, 0, 2],
            ],
            [
                'one of three equal ones: the first',
                [a, price('X'), b, price('X'), price('X')],
                [price('X'), a, b],
                [1, 0, 2],
            ],
            [
                'by values, then by headerName',
                [group('G', price('X', 'p')), group('H', price('X', 'q'))],
                [group('G', price('X', 'q')), group('H', price('X', 'r'))],
                [1, 0],
            ],
            [
                'out of its group: by values',
                [group('G', price('X', 'p')), group('H', price('X', 'q'))],
                [group('G', price('X', 'p')), price('X', 'q')],
                [0, 1],
            ],
            [
                'wrapped in a new group: by values',
                [group('G', price('X', 'p')), price('X', 'q')],
                [group('G', group('H', price('X', 'p'))), price('X', 'q')],
                [0, 1],
            ],
            [
                'equal ones keep their group when the groups swap',
                [group('Y', price('X')), group('Z', price('X'))],
                [group('Z', price('X')), group('Y', price('X'))],
                [1, 0],
            ],
        ])('%s', (_title, before, after, expected) => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: before });
            const cols = api.getColumns()!.slice();

            api.setGridOption('columnDefs', after);

            expect(keptFrom(api, cols)).toEqual(expected);
        });
    });
});
