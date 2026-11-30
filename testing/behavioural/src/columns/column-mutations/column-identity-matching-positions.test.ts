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
    /** Each column after setting `after` on a grid of `before`, as the index it had there, -1 for a new one. */
    const rematch = (before: ColDef[], after: ColDef[]): number[] => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: before });
        const cols = api.getColumns()!.slice();
        api.setGridOption('columnDefs', after);
        const kept = keptFrom(api, cols);
        api.destroy();
        return kept;
    };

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

        test('definitions with other values in two groups each keep the column of their own group', () => {
            const groups = (...values: string[]): ColGroupDef[] => [
                { headerName: 'G', children: [price('X', values[0])] },
                { headerName: 'H', children: [price('X', values[1])] },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: groups('p', 'q') });
            const before = api.getColumns()!.slice();

            api.setGridOption('columnDefs', groups('q', 'r'));

            expect(keptFrom(api, before)).toEqual([0, 1]);
        });

        test('definitions equal to each other keep the columns left in order, whatever columns sit between them', () => {
            const a: ColDef = { field: 'a' };
            const b: ColDef = { field: 'b' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [a, price('X'), b, price('X')],
            });
            const before = api.getColumns()!.slice();

            api.setGridOption('columnDefs', [price('X'), price('X'), a, b]);

            expect(keptFrom(api, before)).toEqual([1, 3, 0, 2]);
        });

        const a: ColDef = { field: 'a' };
        const b: ColDef = { field: 'b' };

        test('renamed definitions left after one takes the column beside it take as many columns left in the previous order', () => {
            expect([
                rematch([a, price('A'), b, price('B')], [a, price('X'), price('Y'), b]),
                rematch([a, price('A'), b, price('B'), price('C')], [a, price('X'), price('Y'), price('Z'), b]),
            ]).toEqual([
                [0, 1, 3, 2],
                [0, 1, 3, 4, 2],
            ]);
        });

        test('a definition after a new column takes the column right after the column of the definition before it', () => {
            expect(rematch([a, price('X'), price('X'), price('X')], [{ field: 'z' }, a, price('X')])).toEqual([
                -1, 0, 1,
            ]);
        });

        test('a definition keeps the equal column right after the column of the definition before it, also when that definition changed', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, price('X'), price('X')],
            });
            const before = api.getColumns()!.slice();

            api.setGridOption('columnDefs', [{ field: 'a', headerName: 'A' }, price('X')]);

            expect(keptFrom(api, before)).toEqual([0, 1]);
        });

        test('a function a definition of another field holds counts only as set for the columns of this field', () => {
            const total = (): number => 1;
            const qty = (extra: ColDef = {}): ColDef => ({ field: 'qty', headerName: 'Q', ...extra });
            const cost = (extra: ColDef = {}): ColDef => ({ field: 'cost', headerName: 'P', ...extra });

            expect(
                rematch(
                    [qty({ valueGetter: total }), qty(), cost({ valueGetter: total }), cost()],
                    [cost({ valueGetter: total }), qty({ valueGetter: (): number => 2 })]
                )
            ).toEqual([2, 0]);
        });
    });

    describe('keyless definitions', () => {
        const a: ColDef = { field: 'a' };
        const b: ColDef = { field: 'b' };
        const price = (headerName: string): ColDef => ({ field: 'price', headerName });

        test('renamed keyless definitions each take the keyless column beside the column of the definition before them, before a new column and definitions sharing a field', () => {
            expect(
                rematch(
                    [a, { headerName: 'X1' }, b, { headerName: 'X2' }, price('P'), price('Q')],
                    [a, { headerName: 'Y1' }, b, { headerName: 'Y2' }, { field: 'z' }, price('P'), price('Q')]
                )
            ).toEqual([0, 1, 2, 3, -1, 4, 5]);
        });
    });
});
