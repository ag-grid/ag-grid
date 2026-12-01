/**
 * Split from column-mutations.test.ts — see sibling files for related coverage.
 * Tests instantiate the full grid via TestGridsManager and exercise public APIs.
 */
import { ALL_SEVERITIES, GridColumns, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { vi } from 'vitest';

import type { ColDef, ColGroupDef, Column, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, RowSelectionModule, enableDevValidations } from 'ag-grid-community';
import { PivotModule, RowGroupingModule, RowNumbersModule, TreeDataModule } from 'ag-grid-enterprise';

describe('Column Mutations - order restoration', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            RowGroupingModule,
            PivotModule,
            RowSelectionModule,
            RowNumbersModule,
            TreeDataModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    describe('column order preservation across mutations', () => {
        test('maintainColumnOrder preserves user reordering across setColumnDefs', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });

            // User reorders: move c to first position
            api.moveColumns(['c'], 0);

            await new GridColumns(api, 'user reordered').checkColumns(`
                CENTER
                ├── c width:200
                ├── a width:200
                └── b width:200
            `);

            // Update colDefs (but same columns) — order should be preserved
            api.setGridOption('columnDefs', [
                { colId: 'a', headerName: 'A2' },
                { colId: 'b', headerName: 'B2' },
                { colId: 'c', headerName: 'C2' },
            ]);

            await new GridColumns(api, 'order preserved').checkColumns(`
                CENTER
                ├── c "C2" width:200
                ├── a "A2" width:200
                └── b "B2" width:200
            `);
        });

        test('maintainColumnOrder keeps the column a renamed definition takes, as the one left, where it was', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, { headerName: 'B' }, { headerName: 'C' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 1);

            api.setGridOption('columnDefs', [{ headerName: 'B' }, { headerName: 'C' }, { headerName: 'N' }]);

            expect(api.getColumn('0')!.getColDef().headerName).toBe('N');
            expect(api.getAllDisplayedColumns().map((col) => col.getColDef().headerName)).toEqual(['B', 'N', 'C']);
        });

        test('maintainColumnOrder places a field column given the id of a removed column with another colId as a new column after columnDefs []', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a_1', field: 'a' }, { field: 'b' }, { field: 'a' }],
                maintainColumnOrder: true,
            });
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['a_1', 'b', 'a']);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'a' }, { field: 'a' }]);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'a', 'a_1']);
        });

        test('maintainColumnOrder places a column without colId or field given the id of a removed column with that colId as a new column after columnDefs []', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: '0', headerName: 'H' }, { field: 'b' }, { field: 'c' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 1);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ headerName: 'H' }, { field: 'b' }, { field: 'c' }]);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'c', '0']);
        });

        test('maintainColumnOrder places a repeat of a colId given the id of a removed field column as a new column after columnDefs []', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId repeats
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'b' }, { field: 'a' }, { colId: 'a' }],
                maintainColumnOrder: true,
            });
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'a_1', 'a']);
            api.moveColumns(['a_1'], 0);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ field: 'b' }, { colId: 'a' }, { colId: 'a', headerName: 'R' }]);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'a', 'a_1']);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('maintainColumnOrder keeps the place of a column without colId or field loaded with headerName null and set again without one after columnDefs []', () => {
            const loadedFromJson: ColDef = JSON.parse('{ "headerName": null }');
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'b' }, { field: 'c' }, loadedFromJson],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 0);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'c' }, {}]);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['0', 'b', 'c']);
        });

        test('maintainColumnOrder keeps the places of renamed columns matched by position', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, { headerName: 'B' }, { headerName: 'C' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 2);

            api.setGridOption('columnDefs', [{ headerName: 'A2' }, { headerName: 'B2' }, { headerName: 'C2' }]);

            expect(api.getAllGridColumns().map((col) => col.getColDef().headerName)).toEqual(['B2', 'C2', 'A2']);
        });

        test('maintainColumnOrder gives a colId the place of the column it takes from a colDef object, whose new column is placed as new', () => {
            const a: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [a, { field: 'b' }, { field: 'c' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 2);

            api.setGridOption('columnDefs', [{ colId: '0', headerName: 'K' }, a, { field: 'b' }, { field: 'c' }]);

            expect(api.getAllGridColumns().map((col) => col.getColDef().headerName ?? col.getColId())).toEqual([
                'b',
                'c',
                'K',
                'A',
            ]);
        });

        test('maintainColumnOrder keeps the places of a colId’s repeats and places a new repeat as new', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: the colId repeats
            const defs = (): ColDef[] => [
                { colId: 'p', headerName: 'A' },
                { colId: 'p', headerName: 'B' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs(), maintainColumnOrder: true });
            api.moveColumns(['p_1'], 0);

            api.setGridOption('columnDefs', [...defs(), { colId: 'p', headerName: 'N' }]);

            expect(api.getAllGridColumns().map((col) => col.getColDef().headerName)).toEqual(['B', 'A', 'N']);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('maintainColumnOrder places a column given the id of a removed hierarchy column as a new column after columnDefs []', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y', valueGetter: () => 'Q' }] },
                    { field: 'b' },
                    { field: 'c' },
                ],
                maintainColumnOrder: true,
                rowData: [{ date: 1, b: 2, c: 3 }],
            });
            api.moveColumns(['y'], 0);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'c' }, { colId: 'y', headerName: 'Y' }]);

            expect(api.getAllGridColumns().map((col) => col.getColId())).toEqual(['b', 'c', 'y']);
        });

        test('maintainColumnOrder places a hierarchy column given the id of a removed column as a new column after columnDefs []', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'b' }, { colId: 'y', headerName: 'Y' }, { field: 'c' }],
                maintainColumnOrder: true,
                rowData: [{ date: 1, b: 2, c: 3 }],
            });
            api.moveColumns(['y'], 0);

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [
                { field: 'b' },
                { field: 'c' },
                { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y', valueGetter: () => 'Q' }] },
            ]);

            expect(api.getAllGridColumns().map((col) => col.getColId())).toEqual([
                'ag-Grid-AutoColumn',
                'b',
                'c',
                'y',
                'date',
            ]);
        });

        test('maintainColumnOrder places a new column given a removed column’s generated id as a new column when the defs change in pivot mode', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'A' },
                    { headerName: 'B' },
                    { headerName: 'C' },
                    { headerName: 'Country', field: 'country', pivot: true },
                    { headerName: 'Gold', field: 'gold', aggFunc: 'sum' },
                    { headerName: 'Gone' },
                ],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 2);
            api.setGridOption('pivotMode', true);

            api.setGridOption('columnDefs', [
                { headerName: 'B' },
                { headerName: 'C' },
                { headerName: 'N' },
                { headerName: 'Country', field: 'country', pivot: true },
                { headerName: 'Gold', field: 'gold', aggFunc: 'sum' },
            ]);
            api.setGridOption('pivotMode', false);

            expect(api.getColumn('0')!.getColDef().headerName).toBe('N');
            expect(api.getAllDisplayedColumns().map((col) => col.getColDef().headerName)).toEqual([
                'B',
                'C',
                'Country',
                'Gold',
                'N',
            ]);
        });

        test('maintainColumnOrder places a new column without colId or field given a removed column’s field as its id as a new column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, { field: '0' }, { field: 'c' }, { field: 'd' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 2);

            api.setGridOption('columnDefs', [{ headerName: 'N' }, { headerName: 'A' }, { field: 'c' }, { field: 'd' }]);

            expect(api.getColumn('0')!.getColDef().headerName).toBe('N');
            expect(api.getAllDisplayedColumns().map((col) => col.getColDef().headerName ?? col.getColId())).toEqual([
                'A',
                'c',
                'd',
                'N',
            ]);
        });

        test('maintainColumnOrder keeps a column’s moved place when it is removed and added back in pivot mode', () => {
            const pivotDefs = [
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }, ...pivotDefs],
                maintainColumnOrder: true,
            });
            api.moveColumns(['a'], 2);
            api.setGridOption('pivotMode', true);

            api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'c' }, ...pivotDefs]);
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'c' }, ...pivotDefs]);
            api.setGridOption('pivotMode', false);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual([
                'b',
                'c',
                'a',
                'country',
                'gold',
            ]);
        });

        test('maintainColumnOrder keeps the group column’s moved place when grouping is removed and added back in pivot mode', () => {
            const columnDefs = (rowGroup: boolean) => [
                { field: 'sport', rowGroup, hide: true },
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'a' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs(true),
                rowData: [{ sport: 'Rowing', country: 'Italy', gold: 1, a: 1 }],
                maintainColumnOrder: true,
            });
            const displayedIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());
            api.moveColumns(['ag-Grid-AutoColumn'], 3);
            const moved = displayedIds();
            api.setGridOption('pivotMode', true);

            api.setGridOption('columnDefs', columnDefs(false));
            api.setGridOption('columnDefs', columnDefs(true));
            api.setGridOption('pivotMode', false);

            expect(moved).toEqual(['country', 'gold', 'ag-Grid-AutoColumn', 'a']);
            expect(displayedIds()).toEqual(moved);
        });

        test('maintainColumnOrder keeps the order of recreated columns without colId or field, and adds a new one last', () => {
            const headers = (api: GridApi) => api.getAllDisplayedColumns().map((col) => col.getColDef().headerName);
            const swapped = gridsManager.createGrid('swapped', {
                columnDefs: [{ headerName: 'A' }, { headerName: 'B' }],
                maintainColumnOrder: true,
            });
            swapped.setGridOption('columnDefs', [{ headerName: 'B' }, { headerName: 'A' }]);

            const added = gridsManager.createGrid('added', {
                columnDefs: [{ headerName: 'A' }, { headerName: 'B' }],
                maintainColumnOrder: true,
            });
            added.setGridOption('columnDefs', [{ headerName: 'X' }, { headerName: 'A' }, { headerName: 'B' }]);

            expect({ swapped: headers(swapped), added: headers(added) }).toEqual({
                swapped: ['A', 'B'],
                added: ['A', 'B', 'X'],
            });
        });

        test('maintainColumnOrder keeps the moved place of columns without colId or field when the defs are set again, directly and after emptying them', () => {
            const columnDefs = () => [{ headerName: 'A' }, { headerName: 'B' }, { field: 'c' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: columnDefs(), maintainColumnOrder: true });
            const displayed = () =>
                api.getAllDisplayedColumns().map((col) => col.getColDef().headerName ?? col.getColId());
            api.moveColumns(['1'], 0);
            const moved = displayed();

            api.setGridOption('columnDefs', columnDefs());
            const setAgain = displayed();
            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', columnDefs());

            expect(moved).toEqual(['B', 'A', 'c']);
            expect({ setAgain, emptiedAndSet: displayed() }).toEqual({ setAgain: moved, emptiedAndSet: moved });
        });

        test('maintainColumnOrder keeps a pivot result column’s moved place when the defs are emptied and set again', () => {
            const columnDefs = () => [
                { field: 'sport', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
                { field: 'silver', aggFunc: 'sum' },
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs(),
                rowData: [
                    { sport: 'S1', gold: 1, silver: 2 },
                    { sport: 'S2', gold: 3, silver: 4 },
                ],
                pivotMode: true,
                maintainColumnOrder: true,
            });
            const displayedIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());
            api.moveColumns(['pivot_sport_S2_gold'], 0);
            const moved = displayedIds();

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', columnDefs());

            expect(moved).toEqual([
                'pivot_sport_S2_gold',
                'pivot_sport_S1_gold',
                'pivot_sport_S1_silver',
                'pivot_sport_S2_silver',
            ]);
            expect(displayedIds()).toEqual(moved);
        });

        test('maintainColumnOrder places a pivot total column as a new column when another column replaces its value column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', pivot: true },
                    { field: 'year', pivot: true },
                    { colId: 'a', field: 'gold', aggFunc: 'sum' },
                    { colId: 'b', field: 'silver' },
                ],
                rowData: [
                    { country: 'C1', year: 2000, gold: 1, silver: 2 },
                    { country: 'C1', year: 2001, gold: 3, silver: 4 },
                    { country: 'C2', year: 2000, gold: 5, silver: 6 },
                    { country: 'C2', year: 2001, gold: 7, silver: 8 },
                ],
                pivotMode: true,
                pivotColumnGroupTotals: 'after',
                maintainColumnOrder: true,
            });
            const displayed = () =>
                api.getAllDisplayedColumns().map((col) => `${col.getColId()} ${col.getActualWidth()}`);
            api.moveColumns(['pivot_country-year_C2_'], 0);
            api.setColumnWidths([{ key: 'pivot_country-year_C2_', newWidth: 111 }]);
            const moved = displayed();

            api.setGridOption('columnDefs', [
                { field: 'country', pivot: true },
                { field: 'year', pivot: true },
                { colId: 'b', field: 'silver', aggFunc: 'sum' },
            ]);

            expect(moved).toEqual(['pivot_country-year_C2_ 111', 'pivot_country-year_C1_ 200']);
            expect(displayed()).toEqual(['pivot_country-year_C1_ 200', 'pivot_country-year_C2_ 200']);
        });

        test('maintainColumnOrder keeps a pivot total column’s moved place and width when setValueColumns swaps value columns', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', pivot: true },
                    { field: 'year', pivot: true },
                    { field: 'gold', aggFunc: 'sum', enableValue: true },
                    { field: 'silver', enableValue: true },
                ],
                rowData: [
                    { country: 'C1', year: 2000, gold: 1, silver: 2 },
                    { country: 'C1', year: 2001, gold: 3, silver: 4 },
                    { country: 'C2', year: 2000, gold: 5, silver: 6 },
                    { country: 'C2', year: 2001, gold: 7, silver: 8 },
                ],
                pivotMode: true,
                pivotColumnGroupTotals: 'after',
                maintainColumnOrder: true,
            });
            const displayed = () =>
                api.getAllDisplayedColumns().map((col) => `${col.getColId()} ${col.getActualWidth()}`);
            api.moveColumns(['pivot_country-year_C2_'], 0);
            api.setColumnWidths([{ key: 'pivot_country-year_C2_', newWidth: 111 }]);

            api.setValueColumns(['silver']);
            const swapped = displayed();
            api.setValueColumns(['gold']);

            const kept = ['pivot_country-year_C2_ 111', 'pivot_country-year_C1_ 200'];
            expect({ swapped, back: displayed() }).toEqual({ swapped: kept, back: kept });
        });

        test('maintainColumnOrder places a new column with a headerName given the id of a removed column without one as a new column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{}, { field: 'x' }, { field: 'y' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['0'], 1);

            api.setGridOption('columnDefs', [{ headerName: 'N' }, { headerName: 'M' }, { field: 'x' }, { field: 'y' }]);

            expect(api.getColumn('0')!.getColDef().headerName).toBe('N');
            expect(api.getAllDisplayedColumns().map((col) => col.getColDef().headerName ?? col.getColId())).toEqual([
                'x',
                'y',
                'N',
                'M',
            ]);
        });

        test('maintainColumnOrder keeps the moved place of a recreated column without colId or field when its group moves under another', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        groupId: 'P1',
                        headerName: 'P1',
                        children: [
                            { groupId: 'G', headerName: 'G', children: [{ headerName: 'X' }, { headerName: 'Y' }] },
                        ],
                    },
                    { groupId: 'P2', headerName: 'P2', children: [{ field: 'b' }, { field: 'c' }] },
                ],
                maintainColumnOrder: true,
            });
            const displayed = () =>
                api.getAllDisplayedColumns().map((col) => col.getColDef().headerName ?? col.getColId());
            api.moveColumns([api.getAllDisplayedColumns()[0]], 2);
            const moved = displayed();

            api.setGridOption('columnDefs', [
                {
                    groupId: 'P2',
                    headerName: 'P2',
                    children: [
                        { groupId: 'G', headerName: 'G', children: [{ headerName: 'X' }] },
                        { field: 'b' },
                        { field: 'c' },
                    ],
                },
            ]);

            expect(moved).toEqual(['Y', 'b', 'X', 'c']);
            expect(displayed()).toEqual(['b', 'X', 'c']);
        });

        test('maintainColumnOrder places a column with a field given the id of a removed column whose colId it was as a new column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', field: 'x' }, { field: 'y' }, { field: 'z' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['a'], 1);

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'y' }, { field: 'z' }]);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['y', 'z', 'a']);
        });

        test('maintainColumnOrder keeps the moved place of a column matched by colId, headerName or position when the defs are emptied and set again', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const kept: [string, (ColDef | ColGroupDef)[], string, number, (ColDef | ColGroupDef)[], string[]][] = [
                [
                    'its id as colId',
                    [{ headerName: 'A' }, { field: 'y' }, { field: 'z' }],
                    '0',
                    1,
                    [{ colId: '0', headerName: 'Z' }, { field: 'y' }, { field: 'z' }],
                    ['y', '0', 'z'],
                ],
                [
                    'a duplicate colId',
                    [{ colId: 'a' }, { colId: 'a' }, { field: 'y' }],
                    'a_1',
                    0,
                    [{ colId: 'a' }, { colId: 'a' }, { field: 'y' }],
                    ['a_1', 'a', 'y'],
                ],
                [
                    'a duplicate numeric colId, as JSON definitions give it',
                    JSON.parse('[{"colId":2},{"colId":2},{"field":"y"}]'),
                    '2_1',
                    0,
                    JSON.parse('[{"colId":2},{"colId":2},{"field":"y"}]'),
                    ['2_1', '2', 'y'],
                ],
                [
                    'no colId, field or headerName',
                    [{}, { field: 'y' }, { field: 'z' }],
                    '0',
                    1,
                    [{}, { field: 'y' }, { field: 'z' }],
                    ['y', '0', 'z'],
                ],
                [
                    'in a renamed group',
                    [{ headerName: 'G1', children: [{}] }, { field: 'y' }, { field: 'z' }],
                    '1',
                    1,
                    [{ headerName: 'G2', children: [{}] }, { field: 'y' }, { field: 'z' }],
                    ['y', '1', 'z'],
                ],
            ];
            for (const [name, initial, moved, toIndex, again, expected] of kept) {
                warn.mockClear();
                const api = gridsManager.createGrid('myGrid', { columnDefs: initial, maintainColumnOrder: true });
                const displayed = () => api.getAllDisplayedColumns().map((col) => col.getColId());
                api.moveColumns([moved], toIndex);
                const afterMove = displayed();

                api.setGridOption('columnDefs', []);
                api.setGridOption('columnDefs', again);

                expect({ name, afterMove, displayed: displayed() }).toEqual({
                    name,
                    afterMove: expected,
                    displayed: expected,
                });
                expect({ name, warned: warn.mock.calls.flat().join(' ').includes('warning #273') }).toEqual({
                    name,
                    warned: name.startsWith('a duplicate'),
                });
                gridsManager.reset();
            }
        });

        test('maintainColumnOrder places a column given a removed column’s id by another rule as a new column when the defs are emptied and set again', () => {
            const created: [string, ColDef[], ColDef[], string[]][] = [
                [
                    'a field at a removed colId',
                    [{ colId: 'a', field: 'x' }, { field: 'y' }, { field: 'z' }],
                    [{ field: 'a' }, { field: 'y' }, { field: 'z' }],
                    ['y', 'z', 'a'],
                ],
                [
                    'another headerName at its id',
                    [{ headerName: 'A' }, { field: 'y' }, { field: 'z' }],
                    [{ headerName: 'B' }, { field: 'y' }, { field: 'z' }],
                    ['y', 'z', '0'],
                ],
                [
                    'no keys at a removed field',
                    [{ field: '0' }, { field: 'y' }, { field: 'z' }],
                    [{}, { field: 'y' }, { field: 'z' }],
                    ['y', 'z', '0'],
                ],
                [
                    'another shape without a headerName at its id',
                    [{ valueGetter: () => 1 }, { field: 'y' }, { field: 'z' }],
                    [{ cellRenderer: () => 'x' }, { field: 'y' }, { field: 'z' }],
                    ['y', 'z', '0'],
                ],
            ];
            for (const [name, initial, again, expected] of created) {
                const api = gridsManager.createGrid('myGrid', { columnDefs: initial, maintainColumnOrder: true });
                api.moveColumns([api.getColumns()![0]], 1);

                api.setGridOption('columnDefs', []);
                api.setGridOption('columnDefs', again);

                const displayed = api.getAllDisplayedColumns().map((col) => col.getColId());
                expect({ name, displayed }).toEqual({ name, displayed: expected });
                gridsManager.reset();
            }
        });

        test('maintainColumnOrder keeps the moved order when the defs are emptied and set again with a selection and a row number column', () => {
            const columnDefs = () => [{ field: 'a' }, { field: 'b' }, { field: 'c' }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs(),
                rowSelection: { mode: 'multiRow' },
                rowNumbers: true,
                maintainColumnOrder: true,
            });
            const userCols = () =>
                api
                    .getAllDisplayedColumns()
                    .map((col) => col.getColId())
                    .filter((colId) => colId !== 'ag-Grid-SelectionColumn' && colId !== 'ag-Grid-RowNumbersColumn');
            api.moveColumns(['a'], 3);
            const moved = userCols();

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', columnDefs());

            expect(moved).toEqual(['b', 'a', 'c']);
            expect(userCols()).toEqual(moved);
        });

        test('maintainColumnOrder keeps the moved order when the defs are emptied and set again in tree data', () => {
            const columnDefs = () => [{ field: 'a' }, { field: 'b' }, { field: 'c' }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs(),
                treeData: true,
                getDataPath: (data) => data.path,
                rowData: [{ path: ['x'] }],
                maintainColumnOrder: true,
            });
            const userCols = () =>
                api
                    .getAllDisplayedColumns()
                    .map((col) => col.getColId())
                    .filter((colId) => colId !== 'ag-Grid-AutoColumn');
            api.moveColumns(['a'], 2);
            const moved = userCols();

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', columnDefs());

            expect(moved).toEqual(['b', 'a', 'c']);
            expect(userCols()).toEqual(moved);
        });

        test('maintainColumnOrder places a column removed and added back after the one column left, as a new column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['b'], 0);

            api.setGridOption('columnDefs', [{ field: 'a' }]);
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['a', 'b']);
        });

        test('maintainColumnOrder places a column with a field given the id of a removed column whose colId it was as a new column when the defs change twice in pivot mode', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', field: 'x' },
                    { field: 'y' },
                    { field: 'z' },
                    { field: 'country', pivot: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                maintainColumnOrder: true,
            });
            api.moveColumns(['a'], 1);
            api.setGridOption('pivotMode', true);

            const defs = [
                { field: 'a' },
                { field: 'y' },
                { field: 'z' },
                { field: 'country', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ];
            api.setGridOption('columnDefs', defs);
            api.setGridOption('columnDefs', [{ ...defs[0], headerName: 'A2' }, ...defs.slice(1)]);
            api.setGridOption('pivotMode', false);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual([
                'y',
                'z',
                'country',
                'gold',
                'a',
            ]);
        });

        test('maintainColumnOrder keeps the moved place of a recreated column without colId or field when its group has another headerName', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'x' }, { headerName: 'G1', children: [{ headerName: 'Gold' }] }],
                maintainColumnOrder: true,
            });
            const displayed = () =>
                api.getAllDisplayedColumns().map((col) => col.getColDef().headerName ?? col.getColId());
            api.moveColumns([api.getColumns()![1]], 0);
            const moved = displayed();

            api.setGridOption('columnDefs', [
                { field: 'x' },
                { headerName: 'G2', children: [{ headerName: 'Gold' }] },
                { headerName: 'Silver' },
            ]);

            expect(moved).toEqual(['Gold', 'x']);
            expect(displayed()).toEqual(['Gold', 'x', 'Silver']);
        });

        test('maintainColumnOrder keeps the moved place of a group column whose grouped column is recreated by field', () => {
            const columnDefs = () => [{ field: 'a' }, { field: 'g', rowGroup: true, hide: true }, { field: 'b' }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs(),
                rowData: [{ a: 1, g: 'x', b: 2 }],
                groupDisplayType: 'multipleColumns',
                maintainColumnOrder: true,
            });
            const displayedIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());
            api.moveColumns(['ag-Grid-AutoColumn-g'], 1);
            const moved = displayedIds();

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', columnDefs());

            expect(moved).toEqual(['a', 'ag-Grid-AutoColumn-g', 'b']);
            expect(displayedIds()).toEqual(moved);
        });

        test('new columns are inserted after siblings when maintainColumnOrder=true', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'G', children: [{ colId: 'a' }, { colId: 'b' }] }, { colId: 'c' }],
                maintainColumnOrder: true,
            });

            // Add column d as sibling of a and b (in same group)
            api.setGridOption('columnDefs', [
                { headerName: 'G', children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'd' }] },
                { colId: 'c' },
            ]);

            await new GridColumns(api, 'new sibling d').checkColumns(`
                CENTER
                ├─┬ "G" GROUP
                │ ├── a width:200
                │ ├── b width:200
                │ └── d width:200
                └── c width:200
            `);
        });

        test('deep nesting: new column finds sibling by walking up parent chain', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        headerName: 'Outer',
                        children: [
                            {
                                headerName: 'Inner',
                                children: [{ colId: 'a' }, { colId: 'b' }],
                            },
                        ],
                    },
                    { colId: 'c' },
                ],
                maintainColumnOrder: true,
            });

            await new GridColumns(api, 'initial deep').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ └─┬ "Inner" GROUP
                │   ├── a width:200
                │   └── b width:200
                └── c width:200
            `);

            // Add d in a new nested sub-group alongside Inner
            api.setGridOption('columnDefs', [
                {
                    headerName: 'Outer',
                    children: [
                        { headerName: 'Inner', children: [{ colId: 'a' }, { colId: 'b' }] },
                        { headerName: 'Inner2', children: [{ colId: 'd' }] },
                    ],
                },
                { colId: 'c' },
            ]);

            // d should be inserted near siblings a/b (its parent's siblings in Outer)
            await new GridColumns(api, 'deep sibling found').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ ├─┬ "Inner" GROUP
                │ │ ├── a width:200
                │ │ └── b width:200
                │ └─┬ "Inner2" GROUP
                │   └── d width:200
                └── c width:200
            `);
        });

        test('new columns in multiple different groups simultaneously', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'G1', children: [{ colId: 'a' }] },
                    { headerName: 'G2', children: [{ colId: 'b' }] },
                    { colId: 'c' },
                ],
                maintainColumnOrder: true,
            });

            await new GridColumns(api, 'initial two groups').checkColumns(`
                CENTER
                ├─┬ "G1" GROUP
                │ └── a width:200
                ├─┬ "G2" GROUP
                │ └── b width:200
                └── c width:200
            `);

            // Add new columns to both groups at once
            api.setGridOption('columnDefs', [
                { headerName: 'G1', children: [{ colId: 'a' }, { colId: 'x' }] },
                { headerName: 'G2', children: [{ colId: 'b' }, { colId: 'y' }] },
                { colId: 'c' },
            ]);

            // x should be near a, y should be near b
            await new GridColumns(api, 'both groups got new cols').checkColumns(`
                CENTER
                ├─┬ "G1" GROUP
                │ ├── a width:200
                │ └── x width:200
                ├─┬ "G2" GROUP
                │ ├── b width:200
                │ └── y width:200
                └── c width:200
            `);
        });

        test('user reorder + group insertion: new column placed near reordered siblings', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { headerName: 'G', children: [{ colId: 'a' }, { colId: 'b' }] },
                    { colId: 'c' },
                    { colId: 'd' },
                ],
                maintainColumnOrder: true,
            });

            // User moves d before the group
            api.moveColumns(['d'], 0);

            const order = api.getAllDisplayedColumns().map((c: Column) => c.getColId());
            expect(order).toEqual(['d', 'a', 'b', 'c']);

            // Add new column e in group G alongside a and b
            api.setGridOption('columnDefs', [
                { headerName: 'G', children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'e' }] },
                { colId: 'c' },
                { colId: 'd' },
            ]);

            // d should stay first (user reorder preserved), e near a/b
            await new GridColumns(api, 'reorder + group insert').checkColumns(`
                CENTER
                ├── d width:200
                ├─┬ "G" GROUP
                │ ├── a width:200
                │ ├── b width:200
                │ └── e width:200
                └── c width:200
            `);
        });

        test('new column with no relatives in list appends at end', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                maintainColumnOrder: true,
            });

            // Add new column c with no group relationship to a or b
            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }]);

            await new GridColumns(api, 'no sibling appended').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);

            // Add another ungrouped column d
            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }]);

            await new GridColumns(api, 'another no sibling appended').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                ├── c width:200
                └── d width:200
            `);
        });

        test('new column in group where all siblings were removed finds grandparent', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        headerName: 'Outer',
                        children: [{ headerName: 'Inner', children: [{ colId: 'a' }, { colId: 'b' }] }, { colId: 'c' }],
                    },
                    { colId: 'd' },
                ],
                maintainColumnOrder: true,
            });

            await new GridColumns(api, 'initial nested').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ ├─┬ "Inner" GROUP
                │ │ ├── a width:200
                │ │ └── b width:200
                │ └── c width:200
                └── d width:200
            `);

            // Replace Inner's children entirely — x and y are new, a and b removed.
            // x/y have no direct siblings in the list, but their grandparent Outer has c.
            api.setGridOption('columnDefs', [
                {
                    headerName: 'Outer',
                    children: [{ headerName: 'Inner', children: [{ colId: 'x' }, { colId: 'y' }] }, { colId: 'c' }],
                },
                { colId: 'd' },
            ]);

            // x and y are inserted after c (the rightmost grandparent sibling),
            // so c appears before the Inner group in display order
            await new GridColumns(api, 'grandparent sibling found').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ ├── c width:200
                │ └─┬ "Inner" GROUP
                │   ├── x width:200
                │   └── y width:200
                └── d width:200
            `);
        });
    });

    describe('order restoration — colsApplyPrevOrder edge cases', () => {
        test('rowNumbers toggled on between refreshes — appears at head', async () => {
            const api = gridsManager.createGrid('rowNumToggle', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });

            await new GridColumns(api, 'before rowNumbers').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);

            api.setGridOption('rowNumbers', true);
            await asyncSetTimeout(0);

            // Newly-added service col not in prevOrder; `colsApplyPrevOrder` routes it via
            // `servicePrepend` so it lands at the head, never at the tail.
            const ids = api.getAllGridColumns().map((c: Column) => c.getColId());
            expect(ids[0]).toBe('ag-Grid-RowNumbersColumn');
            expect(ids.slice(1)).toEqual(['a', 'b', 'c']);
        });

        test('selection col toggled on between refreshes — at head', async () => {
            const api = gridsManager.createGrid('selToggle', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                maintainColumnOrder: true,
            });
            await new GridColumns(api, `selection col toggled on between refreshes — at head setup`).checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(api, `selection col toggled on between refreshes — at head setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            api.setGridOption('rowSelection', { mode: 'multiRow', checkboxes: true });
            await new GridColumns(
                api,
                `selection col toggled on between refreshes — at head after setGridOption rowSelection`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(
                api,
                `selection col toggled on between refreshes — at head after setGridOption rowSelection`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const ids = api.getAllGridColumns().map((c: Column) => c.getColId());
            expect(ids[0]).toBe('ag-Grid-SelectionColumn');
        });

        test('multiple new cols in same group anchor to the same sibling (followers map)', async () => {
            const api = gridsManager.createGrid('multiFollowers', {
                columnDefs: [{ headerName: 'G', children: [{ colId: 'a' }] }, { colId: 'c' }],
                maintainColumnOrder: true,
            });

            // Add b, d, e to group G — all three new cols anchor to `a` and become followers
            api.setGridOption('columnDefs', [
                { headerName: 'G', children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'd' }, { colId: 'e' }] },
                { colId: 'c' },
            ]);

            await new GridColumns(api, 'three followers anchored to a').checkColumns(`
                CENTER
                ├─┬ "G" GROUP
                │ ├── a width:200
                │ ├── b width:200
                │ ├── d width:200
                │ └── e width:200
                └── c width:200
            `);
        });

        test('deep nesting + groupHighestLeaf — new col in deeply nested sibling group anchors via outermost-common-parent', async () => {
            const api = gridsManager.createGrid('groupHighest', {
                columnDefs: [
                    {
                        headerName: 'Outer',
                        children: [
                            {
                                headerName: 'L1',
                                children: [
                                    { headerName: 'L2a', children: [{ colId: 'a' }, { colId: 'b' }] },
                                    { headerName: 'L2b', children: [{ colId: 'c' }] },
                                ],
                            },
                        ],
                    },
                    { colId: 'tail' },
                ],
                maintainColumnOrder: true,
            });

            // Add a new sub-tree alongside L1 inside Outer — the new col anchors to the last
            // preserved leaf in Outer's subtree (`c`), via groupHighestLeaf precomputed map.
            api.setGridOption('columnDefs', [
                {
                    headerName: 'Outer',
                    children: [
                        {
                            headerName: 'L1',
                            children: [
                                { headerName: 'L2a', children: [{ colId: 'a' }, { colId: 'b' }] },
                                { headerName: 'L2b', children: [{ colId: 'c' }] },
                            ],
                        },
                        { headerName: 'L1b', children: [{ colId: 'd' }] },
                    ],
                },
                { colId: 'tail' },
            ]);

            await new GridColumns(api, 'd inserted in new L1b after preserved leaves').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ ├─┬ "L1" GROUP
                │ │ ├─┬ "L2a" GROUP
                │ │ │ ├── a width:200
                │ │ │ └── b width:200
                │ │ └─┬ "L2b" GROUP
                │ │   └── c width:200
                │ └─┬ "L1b" GROUP
                │   └── d width:200
                └── tail width:200
            `);
        });

        test('partial preservation — some cols destroyed, some preserved, some new', async () => {
            const api = gridsManager.createGrid('partial', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }, { colId: 'e' }],
                maintainColumnOrder: true,
            });

            // User reorders to [c, a, e, b, d]
            api.applyColumnState({
                state: [{ colId: 'c' }, { colId: 'a' }, { colId: 'e' }, { colId: 'b' }, { colId: 'd' }],
                applyOrder: true,
            });

            // Drop b, d; add x, y, z — preservedOrder = [c, a, e]; additionalCols = [x, y, z]
            api.setGridOption('columnDefs', [
                { colId: 'a' },
                { colId: 'c' },
                { colId: 'e' },
                { colId: 'x' },
                { colId: 'y' },
                { colId: 'z' },
            ]);

            // c, a, e stay in user-set order; x, y, z appended in their colDef order
            await new GridColumns(api, 'partial preservation').checkColumns(`
                CENTER
                ├── c width:200
                ├── a width:200
                ├── e width:200
                ├── x width:200
                ├── y width:200
                └── z width:200
            `);
        });

        test('multiple pivot toggle cycles preserve independent orders in each mode', async () => {
            const api = gridsManager.createGrid('pivotCycle', {
                columnDefs: [
                    { colId: 'country', rowGroup: true },
                    { colId: 'sport', enablePivot: true },
                    { colId: 'gold', aggFunc: 'sum' },
                    { colId: 'silver', aggFunc: 'sum' },
                ],
                rowData: [{ country: 'UK', sport: 'Swim', gold: 1, silver: 2 }],
                maintainColumnOrder: true,
            });
            await new GridColumns(api, `multiple pivot toggle cycles preserve independent orders in each mode setup`)
                .checkColumns(`
                    CENTER
                    ├── ag-Grid-AutoColumn "Group" width:200
                    ├── country width:200 rowGroup
                    ├── sport width:200
                    ├── gold width:200 aggFunc:sum
                    └── silver width:200 aggFunc:sum
                `);
            await new GridRows(api, `multiple pivot toggle cycles preserve independent orders in each mode setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" gold:null silver:null
                    · └── LEAF hidden id:0
                `);
            await asyncSetTimeout(0);

            // Reorder in primary mode: silver before gold
            api.applyColumnState({
                state: [{ colId: 'silver' }, { colId: 'gold' }],
                applyOrder: true,
            });
            await new GridColumns(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after applyColumnState`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── silver width:200 aggFunc:sum
                ├── gold width:200 aggFunc:sum
                ├── country width:200 rowGroup
                └── sport width:200
            `);
            await new GridRows(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after applyColumnState`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" silver:null gold:null
                · └── LEAF hidden id:0
            `);
            await asyncSetTimeout(0);

            const primaryOrderBefore = api
                .getAllDisplayedColumns()
                .map((c) => c.getColId())
                .filter((id) => !id.startsWith('ag-Grid'));

            // Round 1: pivot on, pivot off
            api.setGridOption('pivotMode', true);
            await new GridColumns(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── silver width:200 aggFunc:sum
                └── gold width:200 aggFunc:sum
            `);
            await new GridRows(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode`
            ).check(`
                ROOT id:ROOT_NODE_ID silver:null gold:null
                └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" silver:null gold:null
                · └── LEAF hidden id:0
            `);
            await asyncSetTimeout(0);
            api.setGridOption('pivotMode', false);
            await new GridColumns(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode #2`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── silver width:200 aggFunc:sum
                ├── gold width:200 aggFunc:sum
                ├── country width:200 rowGroup
                └── sport width:200
            `);
            await new GridRows(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" silver:null gold:null
                · └── LEAF hidden id:0
            `);
            await asyncSetTimeout(0);

            // Round 2: pivot on, pivot off
            api.setGridOption('pivotMode', true);
            await new GridColumns(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode #3`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── silver width:200 aggFunc:sum
                └── gold width:200 aggFunc:sum
            `);
            await new GridRows(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode #3`
            ).check(`
                ROOT id:ROOT_NODE_ID silver:null gold:null
                └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" silver:null gold:null
                · └── LEAF hidden id:0
            `);
            await asyncSetTimeout(0);
            api.setGridOption('pivotMode', false);
            await new GridColumns(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode #4`
            ).checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── silver width:200 aggFunc:sum
                ├── gold width:200 aggFunc:sum
                ├── country width:200 rowGroup
                └── sport width:200
            `);
            await new GridRows(
                api,
                `multiple pivot toggle cycles preserve independent orders in each mode after setGridOption pivotMode #4`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" silver:null gold:null
                · └── LEAF hidden id:0
            `);
            await asyncSetTimeout(0);

            const primaryOrderAfter = api
                .getAllDisplayedColumns()
                .map((c) => c.getColId())
                .filter((id) => !id.startsWith('ag-Grid'));

            expect(primaryOrderAfter).toEqual(primaryOrderBefore);
        });

        test('lockPosition enforced after order restoration', async () => {
            const api = gridsManager.createGrid('lockOrder', {
                columnDefs: [
                    { colId: 'a' },
                    { colId: 'b', lockPosition: 'right' },
                    { colId: 'c' },
                    { colId: 'locked-left', lockPosition: 'left' },
                    { colId: 'd' },
                ],
                maintainColumnOrder: true,
            });
            await new GridColumns(api, `lockPosition enforced after order restoration setup`).checkColumns(`
                CENTER
                ├── locked-left width:200 lockPosition:left
                ├── a width:200
                ├── c width:200
                ├── d width:200
                └── b width:200 lockPosition:right
            `);
            await new GridRows(api, `lockPosition enforced after order restoration setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            // Even when defined out of order, placeLockedColumns runs after applyPrevOrder
            // and partitions [...locked-left..., ...mid..., ...locked-right...]
            const ids = api.getAllGridColumns().map((c: Column) => c.getColId());
            expect(ids[0]).toBe('locked-left');
            expect(ids[ids.length - 1]).toBe('b');
            await new GridRows(api, `lockPosition enforced after order restoration final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('maintainColumnOrder=false puts the columns, new ones too, in colDef order on setColumnDefs, dropping the move', async () => {
            const api = gridsManager.createGrid('noMaintain', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: false,
            });
            await new GridColumns(api, `maintainColumnOrder=false reverts to colDef order on setColumnDefs setup`)
                .checkColumns(`
                    CENTER
                    ├── a width:200
                    ├── b width:200
                    └── c width:200
                `);
            await new GridRows(api, `maintainColumnOrder=false reverts to colDef order on setColumnDefs setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );

            // User moves c first
            api.moveColumns(['c'], 0);
            await new GridColumns(
                api,
                `maintainColumnOrder=false reverts to colDef order on setColumnDefs after moveColumns`
            ).checkColumns(`
                CENTER
                ├── c width:200
                ├── a width:200
                └── b width:200
            `);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['c', 'a', 'b']);

            // New colDefs without maintain → revert to colDef order
            api.setGridOption('columnDefs', [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }]);
            await new GridColumns(
                api,
                `maintainColumnOrder=false reverts to colDef order on setColumnDefs after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
            await new GridRows(
                api,
                `maintainColumnOrder=false reverts to colDef order on setColumnDefs after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'b', 'c']);

            api.moveColumns(['c'], 0);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['c', 'a', 'b']);

            api.setGridOption('columnDefs', [
                { colId: 'a' },
                { colId: 'x' },
                { colId: 'b' },
                { colId: 'c' },
                { colId: 'd' },
            ]);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'x', 'b', 'c', 'd']);
        });

        test('maintainColumnOrder=false: removed + new col within a group follow colDef order', async () => {
            // Verified branch≡latest. A group whose membership changes (b removed, d added) under
            // maintain=false: the surviving + new cols take their declared group order, the prior
            // move of 'c' to the front is discarded.
            const api = gridsManager.createGrid('noMaintainGroup', {
                columnDefs: [{ children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }] } as ColGroupDef],
                maintainColumnOrder: false,
            });
            api.moveColumns(['c'], 0);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['c', 'a', 'b']);

            api.setGridOption('columnDefs', [
                { children: [{ colId: 'a' }, { colId: 'c' }, { colId: 'd' }] } as ColGroupDef,
            ]);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'c', 'd']);
        });

        test('maintainColumnOrder=true: multiple new flat cols scattered through defs anchor to preserved neighbours', async () => {
            // Verified branch≡latest. Several new cols (x,y,z) introduced at scattered def positions
            // after a user move: preserved cols keep the moved order (b before a), and each new col
            // anchors after its nearest preserved predecessor in colDef order.
            const api = gridsManager.createGrid('multiNew', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                maintainColumnOrder: true,
            });
            api.moveColumns(['b'], 0);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['b', 'a']);

            api.setGridOption('columnDefs', [
                { colId: 'x' },
                { colId: 'a' },
                { colId: 'y' },
                { colId: 'b' },
                { colId: 'z' },
            ]);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['b', 'a', 'x', 'y', 'z']);
        });

        test('maintainColumnOrder=true: new in-group col anchors after the highest-positioned sibling, not its tree predecessor', async () => {
            // Verified branch≡latest. Pins the exact anchor rule: a group displayed [a, c, b] (after
            // moving c left) that gains a new col z (declared last, [a,b,c,z]) places z after b — the
            // sibling with the HIGHEST preserved display position — NOT after its colDef tree
            // predecessor c (which would give a,c,z,b). Guards against a tree-predecessor-anchor
            // simplification of colsApplyPrevOrder that would silently change this.
            const api = gridsManager.createGrid('anchorRule', {
                columnDefs: [{ children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }] } as ColGroupDef],
                maintainColumnOrder: true,
            });
            api.moveColumns(['c'], 1);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'c', 'b']);

            api.setGridOption('columnDefs', [
                { children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'z' }] } as ColGroupDef,
            ]);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'c', 'b', 'z']);
        });

        test('first refresh (no prior order) — cols appear in colDef order', async () => {
            const api = gridsManager.createGrid('firstRefresh', {
                columnDefs: [{ colId: 'z' }, { colId: 'y' }, { colId: 'x' }],
            });
            await new GridColumns(api, `first refresh (no prior order) — cols appear in colDef order setup`)
                .checkColumns(`
                    CENTER
                    ├── z width:200
                    ├── y width:200
                    └── x width:200
                `);
            await new GridRows(api, `first refresh (no prior order) — cols appear in colDef order setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            // No `lastOrder` on first build → applyPrevOrder receives null → returns colsList as-is
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['z', 'y', 'x']);
            await new GridRows(api, `first refresh (no prior order) — cols appear in colDef order final state`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );
        });

        test('refresh with unchanged order takes the fast path (no allocation, same instances)', async () => {
            const api = gridsManager.createGrid('fastPath', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });
            await new GridColumns(
                api,
                `refresh with unchanged order takes the fast path (no allocation, same instances) setup`
            ).checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
            await new GridRows(
                api,
                `refresh with unchanged order takes the fast path (no allocation, same instances) setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const before = api.getAllGridColumns();

            // Trigger a refresh with no changes — fast-path: same length + same id order → returns input ref
            api.applyColumnState({ state: [{ colId: 'a', width: 200 }] });
            await new GridColumns(
                api,
                `refresh with unchanged order takes the fast path (no allocation, same instances) after applyColumnState`
            ).checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
            await new GridRows(
                api,
                `refresh with unchanged order takes the fast path (no allocation, same instances) after applyColumnState`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const after = api.getAllGridColumns();
            // Instances must be the same (no rebuild) and order preserved
            for (let i = 0; i < before.length; ++i) {
                expect(after[i]).toBe(before[i]);
            }
        });

        test('group hasSiblings walks up multiple levels (outer group has multiple inner singletons)', async () => {
            const api = gridsManager.createGrid('walkUp', {
                columnDefs: [
                    {
                        headerName: 'Outer',
                        children: [
                            { headerName: 'L2a', children: [{ colId: 'a' }] },
                            { headerName: 'L2b', children: [{ colId: 'b' }] },
                        ],
                    },
                    { colId: 'tail' },
                ],
                maintainColumnOrder: true,
            });

            // 'a' has no direct siblings (L2a is single-child), but L2a has a sibling L2b.
            // `hasSiblings` must walk up to Outer's children to detect this — verifying the
            // iterative walk is correct. Insert a new col into L2a → should anchor to a.
            api.setGridOption('columnDefs', [
                {
                    headerName: 'Outer',
                    children: [
                        { headerName: 'L2a', children: [{ colId: 'a' }, { colId: 'a2' }] },
                        { headerName: 'L2b', children: [{ colId: 'b' }] },
                    ],
                },
                { colId: 'tail' },
            ]);

            await new GridColumns(api, 'a2 anchored to a inside L2a').checkColumns(`
                CENTER
                ├─┬ "Outer" GROUP
                │ ├─┬ "L2a" GROUP
                │ │ ├── a width:200
                │ │ └── a2 width:200
                │ └─┬ "L2b" GROUP
                │   └── b width:200
                └── tail width:200
            `);
        });

        test('service col removed then re-added — re-add lands at head (not where it was)', async () => {
            const api = gridsManager.createGrid('serviceReadd', {
                rowNumbers: true,
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                maintainColumnOrder: true,
            });
            await new GridColumns(
                api,
                `service col removed then re-added — re-add lands at head (not where it was) setup`
            ).checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(api, `service col removed then re-added — re-add lands at head (not where it was) setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);

            await asyncSetTimeout(0);
            expect(api.getAllGridColumns()[0].getColId()).toBe('ag-Grid-RowNumbersColumn');

            // Remove the service col entirely
            api.setGridOption('rowNumbers', false);
            await new GridColumns(
                api,
                `service col removed then re-added — re-add lands at head (not where it was) after setGridOption rowNumbers`
            ).checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(
                api,
                `service col removed then re-added — re-add lands at head (not where it was) after setGridOption rowNumbers`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);
            expect(api.getAllGridColumns().map((c: Column) => c.getColId())).toEqual(['a', 'b']);

            // Re-add — it's not in prevOrder, so applyPrevOrder routes it via servicePrepend
            api.setGridOption('rowNumbers', true);
            await new GridColumns(
                api,
                `service col removed then re-added — re-add lands at head (not where it was) after setGridOption rowNumbers #2`
            ).checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(
                api,
                `service col removed then re-added — re-add lands at head (not where it was) after setGridOption rowNumbers #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);
            expect(api.getAllGridColumns()[0].getColId()).toBe('ag-Grid-RowNumbersColumn');
        });

        test('a column given a new colDef under the same colId keeps its instance, listed once with the new header', async () => {
            const api = gridsManager.createGrid('staleCheck', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                maintainColumnOrder: true,
            });
            await new GridColumns(api, 'a column given a new colDef under the same colId setup').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
            await new GridRows(api, 'a column given a new colDef under the same colId setup').check(`
                ROOT id:ROOT_NODE_ID
            `);
            const before = api.getColumn('a')!;

            api.setGridOption('columnDefs', [{ colId: 'a', headerName: 'A!' }, { colId: 'b' }]);

            await new GridColumns(api, 'a column given a new colDef under the same colId').checkColumns(`
                CENTER
                ├── a "A!" width:200
                └── b width:200
            `);
            await new GridRows(api, 'a column given a new colDef under the same colId').check(`
                ROOT id:ROOT_NODE_ID
            `);
            expect({
                kept: api.getColumn('a') === before,
                listed: api
                    .getAllGridColumns()
                    .filter((col) => col.getColId() === 'a')
                    .map((col) => col === before),
                headerName: before.getColDef().headerName,
            }).toEqual({ kept: true, listed: [true], headerName: 'A!' });
        });

        test('a restored order holds the columns a rebuild recreated, not the destroyed ones', async () => {
            const api = gridsManager.createGrid('staleCheck', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }],
                maintainColumnOrder: true,
            });
            await new GridRows(api, 'a restored order holds the columns a rebuild recreated setup').check(`
                ROOT id:ROOT_NODE_ID
            `);
            api.moveColumns(['b'], 0);
            const before = api.getColumn('a')!;

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ colId: 'a', headerName: 'A!' }, { colId: 'b' }]);
            await new GridColumns(api, 'a restored order holds the columns a rebuild recreated').checkColumns(`
                CENTER
                ├── b width:200
                └── a "A!" width:200
            `);
            await new GridRows(api, 'a restored order holds the columns a rebuild recreated').check(`
                ROOT id:ROOT_NODE_ID
            `);

            const after = api.getColumn('a')!;
            const allCols = api.getAllGridColumns();
            expect(after).not.toBe(before);
            expect(allCols[1]).toBe(after);
            expect(allCols[0]).toBe(api.getColumn('b'));
            expect(allCols).not.toContain(before);
        });

        test('a restored order lists the columns a rebuild recreated, without a removed one and with an added one last', async () => {
            const api = gridsManager.createGrid('staleCheck', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });
            await new GridRows(api, 'a restored order lists the columns a rebuild recreated setup').check(`
                ROOT id:ROOT_NODE_ID
            `);
            api.moveColumns(['c'], 0);
            const destroyed = api.getAllGridColumns();

            api.setGridOption('columnDefs', []);
            api.setGridOption('columnDefs', [{ colId: 'a', headerName: 'A!' }, { colId: 'c' }, { colId: 'd' }]);

            await new GridColumns(api, 'a restored order lists the columns a rebuild recreated').checkColumns(`
                CENTER
                ├── c width:200
                ├── a "A!" width:200
                └── d width:200
            `);
            await new GridRows(api, 'a restored order lists the columns a rebuild recreated').check(`
                ROOT id:ROOT_NODE_ID
            `);
            const columns = api.getAllGridColumns();
            expect({
                ids: columns.map((col) => col.getColId()),
                current: columns.map((col) => col === api.getColumn(col.getColId())),
                recreated: columns.map((col) => !destroyed.includes(col)),
            }).toEqual({ ids: ['c', 'a', 'd'], current: [true, true, true], recreated: [true, true, true] });
        });
    });

    describe('lastOrder per pivot mode (maintainColumnOrder)', () => {
        test('user reorder in primary mode is preserved after pivot toggle round-trip', async () => {
            const api = gridsManager.createGrid('lastOrder', {
                columnDefs: [
                    { colId: 'country', rowGroup: true },
                    { colId: 'sport', enablePivot: true },
                    { colId: 'gold', aggFunc: 'sum' },
                    { colId: 'silver', aggFunc: 'sum' },
                    { colId: 'bronze', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'USA', sport: 'Swim', gold: 1, silver: 2, bronze: 3 },
                    { country: 'UK', sport: 'Run', gold: 4, silver: 5, bronze: 6 },
                ],
                maintainColumnOrder: true,
            });
            await new GridColumns(api, `user reorder in primary mode is preserved after pivot toggle round-trip setup`)
                .checkColumns(`
                    CENTER
                    ├── ag-Grid-AutoColumn "Group" width:200
                    ├── country width:200 rowGroup
                    ├── sport width:200
                    ├── gold width:200 aggFunc:sum
                    ├── silver width:200 aggFunc:sum
                    └── bronze width:200 aggFunc:sum
                `);
            await new GridRows(api, `user reorder in primary mode is preserved after pivot toggle round-trip setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └─┬ LEAF_GROUP collapsed id:row-group-country- ag-Grid-AutoColumn:"(Blanks)" gold:null silver:null bronze:null
                    · ├── LEAF hidden id:0
                    · └── LEAF hidden id:1
                `);
            await asyncSetTimeout(0);

            api.moveColumns(['bronze'], 0);
            await new GridColumns(
                api,
                `user reorder in primary mode is preserved after pivot toggle round-trip after moveColumns`
            ).checkColumns(`
                CENTER
                ├── bronze width:200 aggFunc:sum
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country width:200 rowGroup
                ├── sport width:200
                ├── gold width:200 aggFunc:sum
                └── silver width:200 aggFunc:sum
            `);
            await asyncSetTimeout(0);
            const primaryOrderBefore = api
                .getAllDisplayedColumns()
                .map((c) => c.getColId())
                .filter((id) => !id.startsWith('ag-Grid'));
            expect(primaryOrderBefore[0]).toBe('bronze');

            api.setGridOption('pivotMode', true);
            await new GridColumns(
                api,
                `user reorder in primary mode is preserved after pivot toggle round-trip after setGridOption pivotMode`
            ).checkColumns(`
                CENTER
                ├── bronze width:200 aggFunc:sum
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── gold width:200 aggFunc:sum
                └── silver width:200 aggFunc:sum
            `);
            await new GridRows(
                api,
                `user reorder in primary mode is preserved after pivot toggle round-trip after setGridOption pivotMode`
            ).check(`
                ROOT id:ROOT_NODE_ID bronze:null gold:null silver:null
                └─┬ LEAF_GROUP collapsed id:row-group-country- bronze:null ag-Grid-AutoColumn:"(Blanks)" gold:null silver:null
                · ├── LEAF hidden id:0
                · └── LEAF hidden id:1
            `);
            await asyncSetTimeout(0);
            api.setGridOption('pivotMode', false);
            await new GridColumns(
                api,
                `user reorder in primary mode is preserved after pivot toggle round-trip after setGridOption pivotMode #2`
            ).checkColumns(`
                CENTER
                ├── bronze width:200 aggFunc:sum
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── country width:200 rowGroup
                ├── sport width:200
                ├── gold width:200 aggFunc:sum
                └── silver width:200 aggFunc:sum
            `);
            await new GridRows(
                api,
                `user reorder in primary mode is preserved after pivot toggle round-trip after setGridOption pivotMode #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country- bronze:null ag-Grid-AutoColumn:"(Blanks)" gold:null silver:null
                · ├── LEAF hidden id:0
                · └── LEAF hidden id:1
            `);
            await asyncSetTimeout(0);

            const primaryOrderAfter = api
                .getAllDisplayedColumns()
                .map((c) => c.getColId())
                .filter((id) => !id.startsWith('ag-Grid'));

            expect(primaryOrderAfter).toEqual(primaryOrderBefore);
        });
    });

    describe('locked columns + maintainColumnOrder + new cols', () => {
        test('lockPosition cols stay locked when new cols added via setGridOption', async () => {
            const api = gridsManager.createGrid('lockedMaintain', {
                columnDefs: [
                    { colId: 'leftLock', lockPosition: 'left' },
                    { colId: 'a' },
                    { colId: 'b' },
                    { colId: 'rightLock', lockPosition: 'right' },
                ],
                maintainColumnOrder: true,
            });
            await new GridColumns(api, `lockPosition cols stay locked when new cols added via setGridOption setup`)
                .checkColumns(`
                    CENTER
                    ├── leftLock width:200 lockPosition:left
                    ├── a width:200
                    ├── b width:200
                    └── rightLock width:200 lockPosition:right
                `);
            await new GridRows(api, `lockPosition cols stay locked when new cols added via setGridOption setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );
            await asyncSetTimeout(0);

            api.moveColumns(['b'], 1);
            await new GridColumns(
                api,
                `lockPosition cols stay locked when new cols added via setGridOption after moveColumns`
            ).checkColumns(`
                CENTER
                ├── leftLock width:200 lockPosition:left
                ├── b width:200
                ├── a width:200
                └── rightLock width:200 lockPosition:right
            `);
            await asyncSetTimeout(0);

            const orderBefore = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(orderBefore[0]).toBe('leftLock');
            expect(orderBefore[orderBefore.length - 1]).toBe('rightLock');

            api.setGridOption('columnDefs', [
                { colId: 'leftLock', lockPosition: 'left' },
                { colId: 'a' },
                { colId: 'b' },
                { colId: 'c' },
                { colId: 'rightLock', lockPosition: 'right' },
            ]);
            await new GridColumns(
                api,
                `lockPosition cols stay locked when new cols added via setGridOption after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                ├── leftLock width:200 lockPosition:left
                ├── b width:200
                ├── a width:200
                ├── c width:200
                └── rightLock width:200 lockPosition:right
            `);
            await new GridRows(
                api,
                `lockPosition cols stay locked when new cols added via setGridOption after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            await asyncSetTimeout(0);

            const orderAfter = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(orderAfter[0]).toBe('leftLock');
            expect(orderAfter[orderAfter.length - 1]).toBe('rightLock');
            expect(orderAfter).toContain('c');
        });
    });

    describe('applyPrevOrder edge cases (maintainColumnOrder)', () => {
        test('all cols replaced (no preserved anchors) keeps freshly-emitted order', async () => {
            const api = gridsManager.createGrid('allReplaced', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
                maintainColumnOrder: true,
            });
            await asyncSetTimeout(0);

            api.moveColumns(['c'], 0);
            await asyncSetTimeout(0);

            api.setGridOption('columnDefs', [{ colId: 'x' }, { colId: 'y' }, { colId: 'z' }]);
            await asyncSetTimeout(0);

            const order = api.getAllDisplayedColumns().map((c) => c.getColId());
            expect(order).toEqual(['x', 'y', 'z']);

            await new GridColumns(api, 'all replaced — fresh order kept').checkColumns(`
                CENTER
                ├── x width:200
                ├── y width:200
                └── z width:200
            `);
        });

        test('new sibling col joins the group via the multi-level ancestor walk', async () => {
            const api = gridsManager.createGrid('multiLevelAnchor', {
                columnDefs: [
                    {
                        headerName: 'Outer',
                        children: [{ headerName: 'Inner', children: [{ colId: 'a' }, { colId: 'b' }] }, { colId: 'c' }],
                    },
                    { colId: 'd' },
                ],
                maintainColumnOrder: true,
            });
            await asyncSetTimeout(0);

            api.moveColumns(['d'], 0);
            await asyncSetTimeout(0);

            api.setGridOption('columnDefs', [
                {
                    headerName: 'Outer',
                    children: [
                        { headerName: 'Inner', children: [{ colId: 'a' }, { colId: 'b' }, { colId: 'b2' }] },
                        { colId: 'c' },
                    ],
                },
                { colId: 'd' },
            ]);
            await asyncSetTimeout(0);

            const order = api.getAllDisplayedColumns().map((c) => c.getColId());
            const b = order.indexOf('b');
            const b2 = order.indexOf('b2');
            const c = order.indexOf('c');
            expect(b).toBeGreaterThanOrEqual(0);
            expect(b2).toBeGreaterThanOrEqual(0);
            expect(c).toBeGreaterThanOrEqual(0);
            expect(b2).toBeGreaterThan(b);
            expect(b2).toBeLessThan(c);

            await new GridColumns(api, 'new sibling placed via ancestor walk').checkColumns(`
                CENTER
                ├── d width:200
                └─┬ "Outer" GROUP
                  ├─┬ "Inner" GROUP
                  │ ├── a width:200
                  │ ├── b width:200
                  │ └── b2 width:200
                  └── c width:200
            `);
        });
    });

    describe('column order across option updates without maintainColumnOrder', () => {
        const displayedIds = (api: GridApi) => api.getAllDisplayedColumns().map((c) => c.getColId());

        const buildColumnDefs = (): (ColDef | ColGroupDef)[] => [
            {
                headerName: 'G',
                groupId: 'g',
                children: [
                    { colId: 'a', field: 'a', cellDataType: 'tagged' },
                    { colId: 'b', type: 't' },
                ],
            },
            { colId: 'c' },
            { colId: 'd', field: 'x.y' },
        ];

        const createMovedGrid = (id: string) => {
            const api = gridsManager.createGrid(id, {
                columnDefs: buildColumnDefs(),
                columnTypes: { t: {} },
                dataTypeDefinitions: {
                    tagged: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        valueFormatter: (params) => `old:${params.value}`,
                    },
                },
                rowData: [{ a: 'v', x: { y: 'nested' }, 'x.y': 'flat' }],
            });
            expect(displayedIds(api)).toEqual(['a', 'b', 'c', 'd']);
            api.moveColumns(['c'], 0);
            expect(displayedIds(api)).toEqual(['c', 'a', 'b', 'd']);
            return api;
        };

        test.each([
            {
                option: 'defaultColDef',
                update: (api: GridApi) => api.setGridOption('defaultColDef', { width: 120 }),
                applied: async (api: GridApi) => {
                    expect(['a', 'c', 'd'].map((id) => api.getColumn(id)!.getActualWidth())).toEqual([120, 120, 120]);
                },
            },
            {
                option: 'columnTypes',
                update: (api: GridApi) => api.setGridOption('columnTypes', { t: { width: 90 } }),
                applied: async (api: GridApi) => {
                    expect(['a', 'b', 'c', 'd'].map((id) => api.getColumn(id)!.getActualWidth())).toEqual([
                        200, 90, 200, 200,
                    ]);
                },
            },
            {
                option: 'dataTypeDefinitions',
                update: (api: GridApi) =>
                    api.setGridOption('dataTypeDefinitions', {
                        tagged: {
                            baseDataType: 'text',
                            extendsDataType: 'text',
                            valueFormatter: (params) => `new:${params.value}`,
                        },
                    }),
                applied: async (api: GridApi) => {
                    expect(
                        api.getCellValue({
                            rowNode: api.getDisplayedRowAtIndex(0)!,
                            colKey: 'a',
                            useFormatter: true,
                        })
                    ).toBe('new:v');
                },
            },
            {
                option: 'suppressFieldDotNotation',
                update: (api: GridApi) => api.setGridOption('suppressFieldDotNotation', true),
                applied: async (api: GridApi) => {
                    expect(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'd' })).toBe('flat');
                },
            },
        ])("$option update keeps the user's order and applies its change", async ({ update, applied }) => {
            const api = createMovedGrid('optionUpdate');
            update(api);

            expect(displayedIds(api)).toEqual(['c', 'a', 'b', 'd']);
            await applied(api);
        });

        test('setting new columnDefs resets the user order to the definitions order', () => {
            const api = createMovedGrid('columnDefsReset');

            api.setGridOption('columnDefs', buildColumnDefs());

            expect(displayedIds(api)).toEqual(['a', 'b', 'c', 'd']);
        });

        test('a defaults change keeps the user order and applies the new widths', () => {
            const api = createMovedGrid('defaultsReset');

            api.setGridOption('defaultColDef', { width: 120 });

            expect({
                order: displayedIds(api),
                widths: displayedIds(api).map((id) => api.getColumn(id)!.getActualWidth()),
            }).toEqual({ order: ['c', 'a', 'b', 'd'], widths: [120, 120, 120, 120] });
        });

        test('a defaults change resets a strict pivot column order the user changed', () => {
            const api = gridsManager.createGrid('strictPivot', {
                columnDefs: [
                    { field: 'a', rowGroup: true },
                    { field: 'b', pivot: true },
                    { field: 'c', aggFunc: 'sum' },
                ],
                rowData: [
                    { a: '1', b: '1', c: 3 },
                    { a: '1', b: '2', c: 3 },
                    { a: '2', b: '3', c: 3 },
                ],
                pivotMode: true,
                enableStrictPivotColumnOrder: true,
            });
            const auto = 'ag-Grid-AutoColumn';

            expect(displayedIds(api)).toEqual([auto, 'pivot_b_1_c', 'pivot_b_2_c', 'pivot_b_3_c']);

            api.moveColumns(['pivot_b_1_c'], 2);
            expect(displayedIds(api)).toEqual([auto, 'pivot_b_2_c', 'pivot_b_1_c', 'pivot_b_3_c']);

            api.setGridOption('defaultColDef', { width: 120 });

            // Pivot result widths left out: a defaults change does not reach existing pivot result columns.
            expect({ order: displayedIds(api), c: api.getColumn('c')!.getActualWidth() }).toEqual({
                order: [auto, 'pivot_b_1_c', 'pivot_b_2_c', 'pivot_b_3_c'],
                c: 120,
            });
        });
    });
});
