import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import type { ColDef, ColGroupDef, ColumnState, GridApi } from 'ag-grid-community';

describe('Column identity & id allocation', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    const colIds = (api: GridApi): string[] => (api.getColumns() ?? []).map((c) => c.getColId());
    /** Warning 273, the expected colId collision: returns the check that it was given. */
    const expectWarning273 = () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        return () => expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    };
    describe('recreated columns without colId or field', () => {
        // Each column as header, width and sort.
        const shown = (api: GridApi): string[] =>
            api.getColumns()!.map((c) => `${c.getColDef().headerName} ${c.getActualWidth()} ${c.getSort() ?? '-'}`);
        const recreated = (...headers: string[]): ColDef[] => headers.map((headerName) => ({ headerName }));
        const sorted = (colId: string): ColumnState[] => [{ colId, width: 111, sort: 'asc' }];
        const totalGetter = () => 1;
        // Each case: definitions, state applied (ids by position, groups too), new definitions, columns as `shown`;
        // then, for the shared-field copy, its title and columns where they differ, or null. Rules: columnMatcher.md.
        const cases: [
            string,
            (ColDef | ColGroupDef)[],
            ColumnState[],
            (ColDef | ColGroupDef)[],
            string[],
            ([string, string[]] | null)?,
        ][] = [
            [
                'equal definitions set again keep every column state',
                recreated('A', 'B'),
                sorted('1'),
                recreated('A', 'B'),
                ['A 200 -', 'B 111 asc'],
            ],
            [
                'columns keep their state by values when a column is added before them',
                recreated('A', 'B'),
                sorted('0'),
                recreated('X', 'A', 'B'),
                ['X 200 -', 'A 111 asc', 'B 200 -'],
            ],
            [
                'columns sharing a headerName keep their state by their other values when swapped',
                [
                    { headerName: 'X', context: 'p' },
                    { headerName: 'X', context: 'q' },
                ],
                sorted('1'),
                [
                    { headerName: 'X', context: 'q' },
                    { headerName: 'X', context: 'p' },
                ],
                ['X 111 asc', 'X 200 -'],
            ],
            [
                'a function or object counts only as set: a new inline valueGetter keeps the state',
                [{ headerName: 'T', valueGetter: totalGetter }],
                sorted('0'),
                [{ headerName: 'T', valueGetter: () => 3 }],
                ['T 111 asc'],
            ],
            [
                'an edited column keeps its state by its headerName when another is removed',
                [{ headerName: 'A', context: 'p' }, ...recreated('B', 'C')],
                sorted('0'),
                [{ headerName: 'A', context: 'q' }, ...recreated('C')],
                ['A 111 asc', 'C 200 -'],
            ],
            [
                'a renamed column keeps its state in place',
                recreated('A', 'B', 'C'),
                sorted('1'),
                recreated('A', 'B2', 'C'),
                ['A 200 -', 'B2 111 asc', 'C 200 -'],
            ],
            [
                'every column renamed keeps its state in order',
                recreated('A', 'B'),
                sorted('1'),
                recreated('A2', 'B2'),
                ['A2 200 -', 'B2 111 asc'],
            ],
            [
                'a column of another headerName and other values in place of a removed one is new',
                [{ headerName: 'Total', context: 'total' }],
                sorted('0'),
                [{ headerName: 'Actions', context: 'actions' }],
                ['Actions 200 -'],
                ['a field keeps its column whatever its headerName and other values', ['Actions 111 asc']],
            ],
            [
                'a column added where another was removed takes its state, as one left for one',
                recreated('A', 'B', 'C'),
                sorted('0'),
                recreated('B', 'C', 'N'),
                ['B 200 -', 'C 200 -', 'N 111 asc'],
            ],
            [
                'equal columns keep their states in order',
                recreated('X', 'X', 'X'),
                sorted('1'),
                recreated('X', 'X'),
                ['X 200 -', 'X 111 asc'],
            ],
            [
                'equal columns pair in order before a changed one, which takes the column left',
                recreated('X', 'X', 'X'),
                sorted('2'),
                recreated('X', 'Y', 'X'),
                ['X 200 -', 'Y 111 asc', 'X 200 -'],
            ],
            [
                'equal columns keep the state of their group when the groups swap',
                [
                    { headerName: 'G', children: recreated('X') },
                    { headerName: 'H', children: recreated('X') },
                ],
                sorted('1'),
                [
                    { headerName: 'H', children: recreated('X') },
                    { headerName: 'G', children: recreated('X') },
                ],
                ['X 200 -', 'X 111 asc'],
            ],
            [
                'a column moved to another group keeps its state by its values',
                [
                    { headerName: 'G', children: recreated('A') },
                    { headerName: 'H', children: recreated('B') },
                ],
                sorted('1'),
                [
                    { headerName: 'G', children: recreated('B') },
                    { headerName: 'H', children: recreated('A') },
                ],
                ['B 200 -', 'A 111 asc'],
            ],
            [
                'edited columns sharing a headerName keep the state of their group',
                [
                    { headerName: 'G', children: [{ headerName: 'A', context: 'p' }] },
                    { headerName: 'H', children: [{ headerName: 'A', context: 'q' }] },
                ],
                sorted('1'),
                [
                    { headerName: 'H', children: [{ headerName: 'A', context: 'r' }] },
                    { headerName: 'G', children: [{ headerName: 'A', context: 's' }] },
                ],
                ['A 200 -', 'A 111 asc'],
            ],
        ];
        // One grid for every case, emptied first so each case starts as a new grid would.
        const reusedGrids = new TestGridsManager({ modules: [ClientSideRowModelModule] });
        let reusedApi: GridApi;
        beforeAll(() => {
            reusedApi = reusedGrids.createGrid('reused', { columnDefs: [] });
        });
        afterAll(() => reusedGrids.reset());
        for (const [title, before, state, after, expected] of cases) {
            test(title, () => {
                const api = reusedApi;
                api.setGridOption('columnDefs', []);
                api.setGridOption('columnDefs', before);
                api.applyColumnState({ state });

                api.setGridOption('columnDefs', after);

                expect(shown(api)).toEqual(expected);
            });
        }

        describe('each column without colId or field given one shared field', () => {
            // The same definition objects give the same copies, so a definition kept as the same object stays one.
            const withField = (
                defs: (ColDef | ColGroupDef)[],
                copies: Map<ColDef | ColGroupDef, ColDef | ColGroupDef>
            ): (ColDef | ColGroupDef)[] =>
                defs.map((def) => {
                    let copy = copies.get(def);
                    if (!copy) {
                        if ('children' in def) {
                            copy = { ...def, children: withField(def.children, copies) };
                        } else {
                            copy = def.colId || def.field ? def : { ...def, field: 'v' };
                        }
                        copies.set(def, copy);
                    }
                    return copy;
                });
            for (const [title, before, state, after, expected, fieldOnly] of cases) {
                if (fieldOnly === null) {
                    continue;
                }
                const [fieldTitle, fieldExpected] = fieldOnly ?? [title, expected];
                test(fieldTitle, () => {
                    const api = reusedApi;
                    api.setGridOption('columnDefs', []);
                    api.setGridOption('columnDefs', before);
                    const generatedIds = api.getColumns()!.map((col) => col.getColId());
                    const copies = new Map<ColDef | ColGroupDef, ColDef | ColGroupDef>();
                    api.setGridOption('columnDefs', []);
                    api.setGridOption('columnDefs', withField(before, copies));
                    const fieldIds = api.getColumns()!.map((col) => col.getColId());
                    // The state goes to the column at the place of the one the case names.
                    const fieldState = state.map((item) => ({
                        ...item,
                        colId: fieldIds[generatedIds.indexOf(item.colId)],
                    }));
                    api.applyColumnState({ state: fieldState });

                    api.setGridOption('columnDefs', withField(after, copies));

                    expect({
                        generated: fieldIds.map((id) => /^\d+$/.test(id)),
                        placed: fieldState.map((item) => item.colId !== undefined),
                    }).toEqual({ generated: fieldIds.map(() => false), placed: fieldState.map(() => true) });
                    expect(shown(api)).toEqual(fieldExpected);
                });
            }
        });

        test('a changed column keeps its state by its headerName and all its groups when one in the same inner group of another outer group is removed', () => {
            const quarter = (year: string, cellClass?: string): ColGroupDef => ({
                headerName: year,
                children: [{ headerName: 'Q1', children: [{ field: 'total', headerName: 'Total', cellClass }] }],
            });
            const api = gridsManager.createGrid('myGrid', { columnDefs: [quarter('Y2023'), quarter('Y2024')] });
            api.applyColumnState({ state: [{ colId: 'total_1', width: 111 }] });

            api.setGridOption('columnDefs', [quarter('Y2024', 'changed')]);

            expect(api.getColumns()!.map((col) => [col.getColId(), col.getActualWidth()])).toEqual([['total_1', 111]]);
        });

        test('columns moved out of their group to a grid without groups keep their width and sort by headerName when a column is added', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'G', children: recreated('A', 'B') }],
            });
            const [aId, bId] = colIds(api);
            api.applyColumnState({
                state: [
                    { colId: aId, width: 150 },
                    { colId: bId, width: 111, sort: 'asc' },
                ],
            });

            api.setGridOption('columnDefs', recreated('A', 'B', 'C'));

            expect(shown(api)).toEqual(['A 150 -', 'B 111 asc', 'C 200 -']);
        });

        test('a repeat of a colId is recreated at another suffixed id when a group now declares its suffixed id', () => {
            const warned = expectWarning273();
            const defs = (): ColDef[] => [
                { colId: 'p', headerName: 'A' },
                { colId: 'p', headerName: 'B' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            api.applyColumnState({
                state: [
                    { colId: 'p', width: 111 },
                    { colId: 'p_1', width: 222 },
                ],
            });

            api.setGridOption('columnDefs', [
                ...defs(),
                { groupId: 'p_1', children: [{ field: 'x', headerName: 'X' }] },
            ]);

            expect({
                ids: colIds(api),
                group: api.getColumn('x')!.getOriginalParent()!.getGroupId(),
                shown: shown(api),
            }).toEqual({ ids: ['p', 'p_2', 'x'], group: 'p_1', shown: ['A 111 -', 'B 200 -', 'X 200 -'] });
            warned();
        });

        test('a column matched by headerName is recreated when a numeric groupId now declares its positional id', () => {
            const warn = vi.spyOn(console, 'warn');
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, { field: 'x', headerName: 'X' }],
            });
            const column = api.getColumn('0');
            api.applyColumnState({ state: [{ colId: '0', width: 111 }] });

            api.setGridOption('columnDefs', [
                { headerName: 'A' },
                { groupId: '0', children: [{ field: 'x', headerName: 'X' }] },
            ]);

            expect({
                ids: colIds(api),
                group: api.getColumn('x')!.getOriginalParent()!.getGroupId(),
                same: api.getColumn('1') === column,
                shown: shown(api),
            }).toEqual({ ids: ['1', 'x'], group: '0', same: false, shown: ['A 200 -', 'X 200 -'] });
            expect(warn).not.toHaveBeenCalled();
        });

        test('columns after one whose positional id a groupId now declares take the states they take when a field declares it', () => {
            const after = (declaring: ColDef | ColGroupDef) => {
                const api = gridsManager.createGrid('myGrid', { columnDefs: recreated('A', 'B', 'C') });
                api.applyColumnState({
                    state: [{ colId: '0', width: 101 }, ...sorted('1'), { colId: '2', width: 103 }],
                });
                api.setGridOption('columnDefs', [declaring, ...recreated('A', 'B2', 'C2')]);
                const result = shown(api).filter((s) => !s.startsWith('X'));
                gridsManager.reset();
                return result;
            };

            const byGroup = after({ groupId: '0', children: [{ field: 'x', headerName: 'X' }] });

            expect(byGroup).toEqual(after({ field: '0', headerName: 'X' }));
            expect(byGroup).toEqual(['A 200 -', 'B2 200 -', 'C2 200 -']);
        });

        test('renamed columns after a colDef object whose column a colId takes take the states they take outside a group', () => {
            const after = (grouped: boolean) => {
                const a: ColDef = { headerName: 'A' };
                const before = [a, ...recreated('B', 'C')];
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: grouped ? [{ headerName: 'G', children: before.slice(0, 2) }, before[2]] : before,
                });
                const [aId, bId, cId] = colIds(api);
                api.applyColumnState({
                    state: [{ colId: aId, width: 101 }, ...sorted(bId), { colId: cId, width: 103 }],
                });
                const next = [a, ...recreated('B2', 'C2')];
                api.setGridOption('columnDefs', [
                    { colId: aId, headerName: 'K' },
                    ...(grouped ? [{ headerName: 'G2', children: next.slice(0, 2) }, next[2]] : next),
                ]);
                const result = shown(api);
                gridsManager.reset();
                return result;
            };

            const grouped = after(true);

            expect(grouped).toEqual(after(false));
            expect(grouped).toEqual(['K 101 -', 'A 200 -', 'B2 200 -', 'C2 200 -']);
        });

        test('renamed columns moved out of a removed group take the states at their positions', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'G', children: recreated('A', 'B') }],
            });
            api.applyColumnState({ state: sorted(colIds(api)[1]) });

            api.setGridOption('columnDefs', recreated('A2', 'B2'));

            expect(shown(api)).toEqual(['A2 200 -', 'B2 111 asc']);
        });

        test('renamed columns take the states at their positions past a column recreated because a groupId now takes its field’s id', () => {
            const warn = vi.spyOn(console, 'warn');
            const x: ColDef = { field: 'g', headerName: 'X' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, x, { headerName: 'C' }],
            });
            api.applyColumnState({
                state: [
                    { colId: '0', width: 101 },
                    { colId: 'g', width: 102 },
                    { colId: '1', width: 103 },
                ],
            });

            api.setGridOption('columnDefs', [
                { headerName: 'A2' },
                { groupId: 'g', children: [{ field: 'z', headerName: 'Z' }] },
                x,
                { headerName: 'C2' },
            ]);

            expect({
                ids: colIds(api),
                group: api.getColumn('z')!.getOriginalParent()!.getGroupId(),
                shown: shown(api),
            }).toEqual({
                ids: ['0', 'z', 'g_1', '1'],
                group: 'g',
                shown: ['A2 101 -', 'Z 200 -', 'X 200 -', 'C2 103 -'],
            });
            expect(warn).not.toHaveBeenCalled();
        });

        test('a column keeps its colId when a group declaring it is added before it, the group taking a suffix', () => {
            const warned = expectWarning273();
            const x: ColDef = { colId: 'p', headerName: 'X' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [x] });
            api.applyColumnState({ state: [{ colId: 'p', width: 101 }] });

            api.setGridOption('columnDefs', [{ groupId: 'p', children: [{ field: 'k', headerName: 'K' }] }, x]);

            expect({
                ids: colIds(api),
                group: api.getColumn('k')!.getOriginalParent()!.getGroupId(),
                shown: shown(api),
            }).toEqual({ ids: ['k', 'p'], group: 'p_1', shown: ['K 200 -', 'X 101 -'] });
            warned();
        });

        test('a colId a group declares, then a field, keeps each column its state when the definitions are set again', () => {
            const warned = expectWarning273();
            const defs = (): (ColDef | ColGroupDef)[] => [
                { groupId: 'g', headerName: 'G', children: [{ field: 'x', headerName: 'X' }] },
                { field: 'g', headerName: 'F' },
                { colId: 'g', headerName: 'C' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const before = api.getColumns()!.map((col) => col.getColId());
            api.applyColumnState({ state: before.map((colId, i) => ({ colId, width: 101 + i })) });

            api.setGridOption('columnDefs', defs());

            expect({ before, after: shown(api) }).toEqual({ before, after: ['X 101 -', 'F 102 -', 'C 103 -'] });
            warned();
        });

        test('a renamed column after one matched by its headerName in a renamed group takes the state at its position', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'G', children: recreated('A') }, ...recreated('B')],
            });
            api.applyColumnState({ state: sorted(api.getColumns()![1].getColId()) });

            api.setGridOption('columnDefs', [{ headerName: 'H', children: recreated('A') }, ...recreated('C')]);

            expect(shown(api)).toEqual(['A 200 -', 'C 111 asc']);
        });

        test('a colDef object used once more than before takes, for the extra use, the width and sort of the removed column at its position', () => {
            const a: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a, ...recreated('B')] });
            api.applyColumnState({ state: sorted('1') });

            api.setGridOption('columnDefs', [a, a]);

            expect(shown(api)).toEqual(['A 200 -', 'A 111 asc']);
        });

        test('a column keeps its width and sort by headerName in its group when defaultColGroupDef sets a groupId', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'G1', children: recreated('A') },
                    { headerName: 'G2', children: recreated('A') },
                ],
                defaultColGroupDef: { groupId: 'x' },
            });
            api.applyColumnState({ state: sorted(api.getColumns()![1].getColId()) });

            api.setGridOption('columnDefs', [
                { headerName: 'G2', children: recreated('X', 'A') },
                { headerName: 'G1', children: recreated('A') },
            ]);

            expect(shown(api)).toEqual(['X 200 -', 'A 111 asc', 'A 200 -']);
        });

        test('a column whose field comes from a column type keeps its width and sort when recreated, but not when a def sets that field', () => {
            const typed = (): ColDef[] => [{ headerName: 'A', type: 't' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: typed(), columnTypes: { t: { field: 'x' } } });
            api.applyColumnState({ state: sorted(api.getColumns()![0].getColId()) });

            api.setGridOption('columnDefs', typed());

            expect(shown(api)).toEqual(['A 111 asc']);

            api.setGridOption('columnDefs', [{ headerName: 'A', field: 'x' }]);

            expect(shown(api)).toEqual(['A 200 -']);
        });

        test('columns keep their width and sort by headerName in a group whose headerName comes from defaultColGroupDef', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ children: recreated('A', 'B') }],
                defaultColGroupDef: { headerName: 'G' },
            });
            api.applyColumnState({ state: sorted(api.getColumns()![0].getColId()) });

            api.setGridOption('columnDefs', [{ children: recreated('X', 'A', 'B') }]);

            expect(shown(api)).toEqual(['X 200 -', 'A 111 asc', 'B 200 -']);
        });

        test('columns keep their width and sort by headerName in a group that sets its headerName undefined over defaultColGroupDef', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: undefined, children: recreated('A', 'B') }],
                defaultColGroupDef: { headerName: 'G' },
            });
            api.applyColumnState({ state: sorted(api.getColumns()![0].getColId()) });

            api.setGridOption('columnDefs', [{ headerName: undefined, children: recreated('X', 'A', 'B') }]);

            expect(shown(api)).toEqual(['X 200 -', 'A 111 asc', 'B 200 -']);
        });

        test('a column with a headerName does not take the column whose headerName comes from a column type, which keeps its state', () => {
            const typed: ColDef = { type: 't' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ ...typed }],
                columnTypes: { t: { headerName: 'A' } },
            });
            api.applyColumnState({ state: sorted(api.getColumns()![0].getColId()) });

            api.setGridOption('columnDefs', [{ headerName: 'A' }, { ...typed }]);

            expect(shown(api)).toEqual(['A 200 -', 'A 111 asc']);
        });

        test('a column keeps its width and sort when recreated after a column kept as the same colDef object moved before it and back', () => {
            const a: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a, { headerName: 'B' }] });
            api.applyColumnState({ state: sorted('0') });
            api.setGridOption('columnDefs', [{ headerName: 'B' }, a]);

            api.setGridOption('columnDefs', recreated('B', 'A'));

            expect(shown(api)).toEqual(['B 200 -', 'A 111 asc']);
        });

        test('a column added before a column kept by headerName does not take its id', () => {
            const q: ColDef = { headerName: 'Q' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [q, { headerName: 'P' }] });
            api.setGridOption('columnDefs', [{ headerName: 'P' }, q]);
            api.applyColumnState({ state: sorted('0') });

            api.setGridOption('columnDefs', recreated('X', 'Q', 'R'));

            expect(shown(api)).toEqual(['X 200 -', 'Q 111 asc', 'R 200 -']);
            expect(colIds(api)).toEqual(['1', '0', '2']);
        });

        test('a column kept by headerName keeps its listeners', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: recreated('A') });
            const listener = vi.fn();
            api.getColumn('0')!.addEventListener('sortChanged', listener);

            api.setGridOption('columnDefs', recreated('A'));
            api.applyColumnState({ state: sorted('0') });

            expect(listener).toHaveBeenCalledTimes(1);
        });

        test('a column added before columns kept as the same colDef objects gets a new id; they keep theirs', () => {
            const a: ColDef = { headerName: 'A' };
            const b: ColDef = { headerName: 'B' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a, b] });

            api.setGridOption('columnDefs', [{ headerName: 'N' }, a, b]);

            expect(colIds(api)).toEqual(['2', '0', '1']);
        });

        test('a column without colId or field keeps its width by a header of ten or more characters when a group is added around it and a column is added', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ headerName: 'Population' }] });
            api.applyColumnState({ state: [{ colId: '0', width: 111 }] });

            api.setGridOption('columnDefs', [
                { groupId: 'g', children: [{ headerName: 'Population' }] },
                { headerName: 'Other' },
            ]);

            const headerWidths = api.getColumns()!.map((c) => `${c.getColDef().headerName} ${c.getActualWidth()}`);
            expect(headerWidths).toEqual(['Population 111', 'Other 200']);
        });
    });
});
