import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, RowSelectionModule, enableDevValidations } from 'ag-grid-community';
import type { ColDef, ColGroupDef, GridApi, ProvidedColumnGroup } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

describe('Column identity & id allocation', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    const colIds = (api: GridApi): string[] => (api.getColumns() ?? []).map((c) => c.getColId());
    const widths = (api: GridApi): string[] =>
        api.getColumns()!.map((col) => `${col.getColId()} ${col.getActualWidth()}`);
    /** Warning 273, the expected colId collision: returns the check that it was given. */
    const expectWarning273 = () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        return () => expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    };

    describe('instance reuse across colDef-object change', () => {
        test('field-keyed col is reused when the colDef object changes but field is stable', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'a', width: 100 },
                    { field: 'b', width: 100 },
                ],
            });

            const colA1 = api.getColumn('a')!;
            const colB1 = api.getColumn('b')!;
            expect(colA1).toBeTruthy();
            expect(colB1).toBeTruthy();

            // Brand-new colDef objects, same `field`, changed headerName + width.
            api.setGridOption('columnDefs', [
                { field: 'a', width: 222, headerName: 'A!' },
                { field: 'b', width: 333, headerName: 'B!' },
            ]);

            // Same instances reused (field is the reuse key), defs updated, order preserved.
            expect(api.getColumn('a')).toBe(colA1);
            expect(api.getColumn('b')).toBe(colB1);
            expect(api.getColumn('a')!.getColDef().headerName).toBe('A!');
            expect(api.getColumn('a')!.getActualWidth()).toBe(222);
            expect(colIds(api)).toEqual(['a', 'b']);
        });

        test('a column without colId or field keeps its column and id when its colDef object is passed again, then recreated', () => {
            const def0: ColDef = { headerName: 'X', width: 100 };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [def0, { field: 'b' }] });
            const anon1 = api.getColumns()![0];
            expect(colIds(api)).toEqual(['0', 'b']);

            api.setGridOption('columnDefs', [def0, { field: 'b' }]);

            expect(api.getColumns()![0]).toBe(anon1);
            expect(colIds(api)).toEqual(['0', 'b']);

            api.setGridOption('columnDefs', [{ headerName: 'X', width: 100 }, { field: 'b' }]);

            expect(colIds(api)).toEqual(['0', 'b']);
            expect(api.getColumns()![0]).toBe(anon1);
            expect(api.getColumn('0')!.getColDef().headerName).toBe('X');
        });

        test.each([
            [
                'a field',
                { headerName: 'A' },
                { headerName: 'A' },
                '1',
                { field: '0', headerName: 'Z' },
                ['0 200', '1 111'],
            ],
            [
                'a colId',
                { field: 'a', headerName: 'X' },
                { field: 'a', headerName: 'Y' },
                'a_1',
                { colId: 'a', headerName: 'K' },
                ['a 200', 'a_1 111'],
            ],
        ])(
            'a colDef object passed again whose id %s now takes keeps the other column of its headerName or field',
            (_name, x: ColDef, sibling: ColDef, siblingId: string, taker: ColDef, expected: string[]) => {
                const api = gridsManager.createGrid('myGrid', { columnDefs: [x, sibling] });
                const other = api.getColumns()![1];
                api.applyColumnState({ state: [{ colId: siblingId, width: 111 }] });

                api.setGridOption('columnDefs', [taker, x]);

                expect(widths(api)).toEqual(expected);
                expect(api.getColumns()!.map((col) => col === other)).toEqual([false, true]);
            }
        );

        test('a column kept as the same colDef object keeps its state when a recreated column without colId or field moves before it', () => {
            const athlete: ColDef = { headerName: 'Athlete' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [athlete, { headerName: 'Country' }] });

            const athleteCol = api.getColumns()![0];
            api.applyColumnState({ state: [{ colId: athleteCol.getColId(), width: 111, sort: 'asc' }] });

            api.setGridOption('columnDefs', [{ headerName: 'Country' }, athlete]);

            const [country, athleteAfter] = api.getColumns()!;
            const [countryState, athleteState] = api.getColumnState();
            expect(athleteAfter).toBe(athleteCol);
            expect([athleteState.width, athleteState.sort]).toEqual([111, 'asc']);
            expect(country.getColDef().headerName).toBe('Country');
            expect(countryState.sort).toBeNull();
        });

        test('a column keeps its state for a new def of its field when its colDef object was edited in place to another field before the row data typed its columns', () => {
            const edited: ColDef = { field: 'x' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [edited, { field: 'y' }] });
            const column = api.getColumn('x')!;
            api.applyColumnState({ state: [{ colId: 'x', width: 177, sort: 'desc' }] });

            edited.field = 'z';
            api.setGridOption('rowData', [{ x: 1, y: 2, z: 3 }]);
            api.setGridOption('columnDefs', [{ field: 'x' }, { field: 'y' }]);

            expect(api.getColumns()![0]).toBe(column);
            expect([column.getActualWidth(), column.getSort()]).toEqual([177, 'desc']);
        });

        test('a column whose definition lost its field in place is not shared by two new definitions', () => {
            const def: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [def] });
            delete def.field;

            api.setGridOption('columnDefs', [{ headerName: 'X' }, { field: 'a' }]);

            const columns = api.getColumns()!;
            expect(columns.length).toBe(2);
            expect(columns[0]).not.toBe(columns[1]);
            expect(new Set(colIds(api)).size).toBe(2);
        });

        test('a definition with a field gets that id when it is a column’s generated id, also after the column’s dropped definition was edited in place to it', () => {
            const edited: ColDef = { field: 'g' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'g' }, edited] });
            expect(colIds(api)).toEqual(['g', 'g_1']);
            const colG1 = api.getColumn('g_1')!;
            api.applyColumnState({ state: [{ colId: 'g_1', width: 333 }] });

            edited.field = 'g_1';
            api.setGridOption('columnDefs', [{ field: 'g_1' }, { field: 'g' }]);

            expect(widths(api)).toEqual(['g_1 200', 'g 200']);
            expect(api.getColumns()).not.toContain(colG1);
        });

        test('a column made from a colId keeps it when its object was edited in place to another field and a new definition makes that id from its field', () => {
            const edited: ColDef = { colId: 'x' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [edited] });
            const colX = api.getColumn('x')!;
            api.applyColumnState({ state: [{ colId: 'x', width: 123 }] });

            delete edited.colId;
            edited.field = 'q';
            api.setGridOption('columnDefs', [edited, { field: 'x' }]);

            expect(widths(api)).toEqual(['x 123', 'x_1 200']);
            expect(api.getColumn('x')).toBe(colX);
        });

        test('a column whose field changes gets a new column, not the old field’s', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'a' }] });
            const colA = api.getColumn('a')!;
            api.applyColumnState({ state: [{ colId: 'a', width: 333 }] });

            api.setGridOption('columnDefs', [{ field: 'b' }]);

            expect(colIds(api)).toEqual(['b']);
            expect(api.getColumn('b')).not.toBe(colA);
            expect(api.getColumn('b')!.getActualWidth()).toBe(200);
        });
    });

    test('anonymous cols get sequential ids from "0" in def order in each grid; field-keyed cols keep their field', () => {
        const single = gridsManager.createGrid('single', { columnDefs: [{ headerName: 'only' }] });
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ headerName: 'p' }, { field: 'name' }, { headerName: 'q' }, { headerName: 'r' }],
        });
        expect(colIds(single)).toEqual(['0']);
        expect(colIds(api)).toEqual(['0', 'name', '1', '2']);
    });

    describe('explicit colId wins over anonymous integer ids (order-independent)', () => {
        test('an explicit colId "0" is honoured before or after an anonymous col, which skips to "1"', () => {
            const headerById = (api: GridApi) =>
                Object.fromEntries(api.getColumns()!.map((c) => [c.getColId(), c.getColDef().headerName]));
            const anonymousFirst = gridsManager.createGrid('anonymousFirst', {
                columnDefs: [{ headerName: 'anon' }, { colId: '0', headerName: 'explicit' }],
            });
            const explicitFirst = gridsManager.createGrid('explicitFirst', {
                columnDefs: [{ colId: '0', headerName: 'explicit' }, { headerName: 'anon' }],
            });

            expect(colIds(anonymousFirst)).toEqual(['1', '0']);
            expect(headerById(anonymousFirst)).toEqual({ '1': 'anon', '0': 'explicit' });
            expect(colIds(explicitFirst)).toEqual(['0', '1']);
            expect(headerById(explicitFirst)).toEqual({ '0': 'explicit', '1': 'anon' });
        });

        test('grouped: explicit numeric colId is not stolen by generated anonymous or padding-group ids', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { groupId: 'g', children: [{ headerName: 'anon' }, { colId: '0', field: 'a' }] },
                    { field: 'b' }, // top-level leaf next to a group → wrapped in a generated padding group
                ],
            });
            expect(api.getColumn('0')?.getColDef().field).toBe('a');
            expect(colIds(api)).toEqual(['1', '0', 'b']);
        });

        test('a colId given twice, numeric as JSON definitions give it or empty, keeps both columns and their state when set again', () => {
            const check = expectWarning273();
            const reSet = (json: string) => {
                const api = gridsManager.createGrid('myGrid', { columnDefs: JSON.parse(json) });
                const before = api.getColumns()!.slice();
                api.setColumnWidths([{ key: before[1], newWidth: 333 }]);
                api.setGridOption('columnDefs', JSON.parse(json));
                const result = { kept: api.getColumns()!.map((col, i) => col === before[i]), widths: widths(api) };
                api.destroy();
                return result;
            };

            expect([
                reSet('[{"colId":1,"headerName":"A"},{"colId":1,"headerName":"B"}]'),
                reSet('[{"colId":"","headerName":"A"},{"colId":"","headerName":"B"}]'),
            ]).toEqual([
                { kept: [true, true], widths: ['1 200', '1_1 333'] },
                { kept: [true, true], widths: [' 200', '_1 333'] },
            ]);
            check();
        });

        test('a numeric colId, as JSON definitions give it, takes the column a definition without colId built at that id', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: JSON.parse('[{"colId":1,"headerName":"A"},{"headerName":"B"}]'),
            });
            const before = api.getColumns()!.slice();

            api.setGridOption('columnDefs', JSON.parse('[{"colId":0,"headerName":"B"}]'));

            expect(api.getColumns()!.map((col) => [String(col.getColId()), before.indexOf(col)])).toEqual([['0', 1]]);
        });

        test('numeric colIds and a groupId, as JSON definitions give them, get their string form, and switched to it keep their columns and state', () => {
            const check = expectWarning273();
            const defs = (q: string): (ColDef | ColGroupDef)[] =>
                JSON.parse(
                    `[{"groupId":${q}7${q},"children":[{"field":"a"},{"field":"b","columnGroupShow":"open"}]},` +
                        `{"colId":${q}2${q},"headerName":"A"},{"colId":${q}2${q},"headerName":"B"}]`
                );
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs('') });
            const before = api.getColumns()!.slice();
            const groupBefore = before[0].getOriginalParent()!;
            expect([...colIds(api), groupBefore.getGroupId()]).toEqual(['a', 'b', '2', '2_1', '7']);
            api.setColumnGroupOpened(groupBefore, true);
            api.setColumnWidths([{ key: before[3], newWidth: 333 }]);

            api.setGridOption('columnDefs', defs('"'));

            expect({
                kept: [
                    ...api.getColumns()!.map((col, i) => col === before[i]),
                    api.getColumn('a')!.getOriginalParent() === groupBefore,
                ],
                open: api.getColumn('a')!.getOriginalParent()!.isExpanded(),
                widths: widths(api),
            }).toEqual({
                kept: [true, true, true, true, true],
                open: true,
                widths: ['a 200', 'b 200', '2 200', '2_1 333'],
            });
            check();
        });

        test('a column without colId or field follows its numeric groupId switched to its string form', () => {
            const group = (q: string, id: number): string =>
                `{"groupId":${q}${id}${q},"children":[{"headerName":"C"}]}`;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: JSON.parse(`[${group('', 7)},${group('', 8)}]`),
            });
            const [under7, under8] = api.getColumns()!;

            api.setGridOption('columnDefs', JSON.parse(`[${group('"', 8)},${group('"', 7)}]`));

            expect(api.getColumns()).toEqual([under8, under7]);
        });

        test('a numeric colId equal to its field keeps its column when the colId is dropped', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: JSON.parse('[{"colId":3,"field":"3"}]') });
            const before = api.getColumns()![0];

            api.setGridOption('columnDefs', [{ field: '3' }]);

            expect(api.getColumns()![0]).toBe(before);
        });

        test.each(['"7"', '7'])(
            'a groupId %s given twice, as JSON definitions give it, keeps one group when set again',
            (groupId) => {
                const check = expectWarning273();
                const defs = (): ColGroupDef[] =>
                    JSON.parse(
                        `[{"groupId":${groupId},"children":[{"field":"a"}]},{"groupId":${groupId},"children":[{"field":"b"}]}]`
                    );
                const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
                const before = [api.getColumn('a')!.getOriginalParent(), api.getColumn('b')!.getOriginalParent()];

                api.setGridOption('columnDefs', defs());

                const groups = [api.getColumn('a')!.getOriginalParent(), api.getColumn('b')!.getOriginalParent()];
                expect({
                    ids: groups.map((g) => String(g!.getGroupId())),
                    kept: groups.map((g, i) => g === before[i]),
                }).toEqual({
                    ids: ['7', '7_1'],
                    kept: [true, false],
                });
                check();
            }
        );

        test('grouped: an explicit numeric groupId is not taken by a padding group', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { groupId: '0', children: [{ field: 'b' }] }],
            });
            expect(api.getColumn('b')!.getOriginalParent()!.getGroupId()).toBe('0');
        });

        test('grouped: columns without colId or field skip a numeric colId, share no id with a group, and keep their state when it moves after them', () => {
            const group: ColGroupDef = { groupId: 'g', children: [{ field: 'x' }] };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [group, { colId: '1' }, { headerName: 'A' }, { headerName: 'B' }],
            });
            const ids = [...colIds(api), ...api.getColumnGroupState().map((s) => s.groupId)];
            expect(colIds(api)).toEqual(['x', '1', '0', '4']);
            expect(ids).toEqual([...new Set(ids)]);
            api.applyColumnState({ state: [{ colId: '4', width: 111 }] });

            api.setGridOption('columnDefs', [group, { headerName: 'A' }, { headerName: 'B' }, { colId: '1' }]);

            expect(api.getColumns()![2].getActualWidth()).toBe(111);
        });

        test('a column without colId or field skips a numeric groupId, which keeps its id, with no warning', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, { groupId: '0', children: [{ field: 'b' }] }],
            });

            expect(colIds(api)).toEqual(['1', 'b']);
            expect(api.getColumn('b')!.getOriginalParent()!.getGroupId()).toBe('0');
            expect(warn).not.toHaveBeenCalled();
        });

        test('grouped: a group without groupId gets its id by position after a column wrapped in a padding group', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'b' }, { children: [{ field: 'x' }] }],
            });
            expect(api.getColumn('x')!.getOriginalParent()!.getGroupId()).toBe('0');
        });

        test('a numeric groupId added in an update keeps its id when only a removed column without colId or field had it', () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ headerName: 'A' }, { field: 'x' }] });

            api.setGridOption('columnDefs', [{ headerName: 'A' }, { groupId: '0', children: [{ field: 'x' }] }]);

            expect(api.getColumn('x')!.getOriginalParent()!.getGroupId()).toBe('0');
            expect(warn).not.toHaveBeenCalled();
        });

        test('a numeric groupId added in an update takes its id from a column kept by its Column Definition instance, as in a new grid', () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const anonymous: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [anonymous, { field: 'x' }] });
            const column = api.getColumn('0');

            api.setGridOption('columnDefs', [anonymous, { groupId: '0', children: [{ field: 'x' }] }]);

            expect(api.getColumn('x')!.getOriginalParent()!.getGroupId()).toBe('0');
            expect(colIds(api)).toEqual(['1', 'x']);
            expect(api.getColumn('1')).not.toBe(column);
            expect(warn).not.toHaveBeenCalled();
        });

        test('a field added in an update takes the generated id of a column whose column type gives that field, as in a new grid', () => {
            const anonymous: ColDef = { type: 't', headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', {
                columnTypes: { t: { field: '0' } },
                columnDefs: [anonymous],
            });
            const column = api.getColumn('0');

            api.setGridOption('columnDefs', [anonymous, { field: '0' }]);

            expect(colIds(api)).toEqual(['1', '0']);
            expect(api.getColumn('1')).not.toBe(column);
        });

        test('a field added in an update takes its id from a column kept by its Column Definition instance, and the same defs as copies keep every column', () => {
            const anonymous: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [anonymous] });

            api.setGridOption('columnDefs', [{ field: '0' }, anonymous, { headerName: 'A' }]);
            const columns = api.getColumns()!.slice();
            api.setGridOption('columnDefs', [{ field: '0' }, { headerName: 'A' }, { headerName: 'A' }]);

            expect(columns.map((c) => c.getColId())).toEqual(['0', '1', '2']);
            expect(api.getColumns()!.map((c, i) => c === columns[i])).toEqual([true, true, true]);
        });

        test('a new column whose field is a removed column’s generated id gets that id', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ headerName: 'A' }] });

            api.setGridOption('columnDefs', [{ headerName: 'A' }, { field: '0' }]);

            expect(colIds(api)).toEqual(['1', '0']);
        });
    });

    describe('padding groups after a rebuild', () => {
        const groupIds = (api: GridApi): string[] => api.getColumnGroupState().map((s) => s.groupId);
        const duplicates = (ids: string[]): string[] => ids.filter((id, i) => ids.indexOf(id) !== i);
        // Column ids and the ids of groups other than padding: those the user's state is keyed by.
        const ids = (api: GridApi) => ({
            cols: colIds(api),
            groups: groupIds(api).filter((id) => api.getProvidedColumnGroup(id)?.isPadding() === false),
        });
        const group = (): ColGroupDef => ({ groupId: 'g', children: [{ field: 'x' }] });
        const nested = (): ColGroupDef => ({ groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'a' }] }] });

        test('a recreated column without colId or field keeps its state and the group ids stay unique when a column is added before it', () => {
            const group = { groupId: 'g', children: [{ field: 'x' }] };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [group, { headerName: 'N' }] });
            api.applyColumnState({ state: [{ colId: '0', width: 111 }] });

            api.setGridOption('columnDefs', [group, { field: 'c' }, { headerName: 'N' }]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(api.getColumn('0')!.getActualWidth()).toBe(111);
        });

        test('recreated duplicate-field columns keep the group ids unique when a column is added before them', () => {
            const group = { groupId: 'g', children: [{ field: 'x' }] };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [group, { field: 'a' }, { field: 'a' }] });

            api.setGridOption('columnDefs', [group, { field: 'c' }, { field: 'a' }, { field: 'a' }]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(colIds(api)).toEqual(['x', 'c', 'a', 'a_1']);
        });

        test('a duplicate-field column kept as the same colDef object keeps the group ids unique when a recreated one and a new column come before it', () => {
            const kept: ColDef = { field: 'a' };
            const group = { groupId: 'g', children: [{ field: 'x' }] };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [kept, { field: 'a' }, group] });
            const keptCol = api.getColumn('a')!;

            api.setGridOption('columnDefs', [{ field: 'f' }, { field: 'a' }, kept, group]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(api.getColumns()![2]).toBe(keptCol);
        });

        test('a colDef object edited in place keeps the group ids unique when a column is added before it', () => {
            const edited: ColDef = { field: 'a' };
            const group = { groupId: 'g', children: [{ field: 'x' }] };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [group, edited] });
            const editedCol = api.getColumn('a')!;

            edited.field = 'b';
            api.setGridOption('columnDefs', [group, { field: 'c' }, edited]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(api.getColumns()![2]).toBe(editedCol);
        });

        test('a recreated column without colId or field keeps its state when the one after it gets a field', () => {
            const group = { groupId: 'g', children: [{ field: 'x' }] };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [group, { headerName: 'N1' }, { headerName: 'N2' }],
            });
            const n1Id = api.getColumns()![1].getColId();
            api.applyColumnState({ state: [{ colId: n1Id, width: 111 }] });

            api.setGridOption('columnDefs', [group, { headerName: 'N1' }, { field: 'c' }]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(colIds(api)).toEqual(['x', n1Id, 'c']);
            expect(api.getColumn(n1Id)!.getActualWidth()).toBe(111);
        });

        test('a column without colId or field keeps its column and id when a group without groupId moves before it; the group gets the next id', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'A' }, { children: [{ field: 'x' }] }],
            });
            api.applyColumnState({ state: [{ colId: '0', width: 111 }] });

            api.setGridOption('columnDefs', [{ children: [{ field: 'x' }] }, { headerName: 'A' }]);

            expect(ids(api)).toEqual({ cols: ['x', '0'], groups: ['1'] });
            expect(api.getColumn('0')!.getActualWidth()).toBe(111);
        });

        test('columns keep their padding groups when a column added before them needs new ones', () => {
            const kept = (): ColDef[] => [{ headerName: 'N1' }, { field: 'b' }, { field: 'd' }, { headerName: 'N2' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: [nested(), ...kept()] });
            const anonymousParent = api.getColumn('0')!.getOriginalParent();
            const fieldParent = api.getColumn('b')!.getOriginalParent();

            api.setGridOption('columnDefs', [nested(), { field: 'c' }, ...kept()]);

            expect(api.getColumn('0')!.getOriginalParent()).toBe(anonymousParent);
            expect(api.getColumn('b')!.getOriginalParent()).toBe(fieldParent);
        });

        test('a column added with a numeric colId keeps it after a column in a group', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [group(), { field: 'a' }] });

            api.setGridOption('columnDefs', [group(), { field: 'a' }, { colId: '0' }]);

            expect(colIds(api)).toEqual(['x', 'a', '0']);
        });

        test('a group added with a numeric groupId keeps it after a column in a group', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [group(), { field: 'a' }] });

            api.setGridOption('columnDefs', [group(), { field: 'a' }, { groupId: '0', children: [{ field: 'b' }] }]);

            expect(api.getColumn('b')!.getOriginalParent()!.getGroupId()).toBe('0');
        });

        test('recreated duplicate-field columns keep their padding groups across a rebuild with the same defs', () => {
            const defs = (): (ColDef | ColGroupDef)[] => [
                { groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'x' }] }] },
                { field: 'a' },
                { field: 'a' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const padding = () => api.getColumn('a_1')!.getOriginalParent();
            const before = padding();

            api.setGridOption('columnDefs', defs());

            expect(padding()).toBe(before);
        });

        test('columns two padding levels deep keep the group state, in its order, across a rebuild with the same defs', () => {
            const defs = (): (ColDef | ColGroupDef)[] => [nested(), { field: 'b' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const before = groupIds(api);
            const outer = api.getColumn('b')!.getOriginalParent()!.getOriginalParent();

            api.setGridOption('columnDefs', defs());

            expect(groupIds(api)).toEqual(before);
            expect(api.getColumn('b')!.getOriginalParent()!.getOriginalParent()).toBe(outer);
        });

        test('columns sharing padding groups keep them, holding only the columns left, when one is removed', () => {
            const first = { groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'x' }] }] };
            const shared = (fields: string[]) => ({ groupId: 'k', children: fields.map((field) => ({ field })) });
            const api = gridsManager.createGrid('myGrid', { columnDefs: [first, shared(['a', 'b', 'c'])] });
            const padding = api.getColumn('a')!.getOriginalParent();

            api.setGridOption('columnDefs', [first, shared(['a', 'b'])]);

            expect(api.getColumn('a')!.getOriginalParent()).toBe(padding);
            expect(padding!.getLeafColumns().map((col) => col.getColId())).toEqual(['a', 'b']);
        });

        test('columns sharing padding groups keep the group ids unique when a group goes between them', () => {
            const first = { groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'x' }] }] };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [first, { groupId: 'k', children: [{ field: 'a' }, { field: 'b' }] }],
            });

            const between: ColGroupDef = { groupId: 'm', children: [{ field: 'z' }] };
            api.setGridOption('columnDefs', [
                first,
                { groupId: 'k', children: [{ field: 'a' }, between, { field: 'b' }] },
            ]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(colIds(api)).toEqual(['x', 'a', 'z', 'b']);
            const a = api.getColumn('a')!;
            const b = api.getColumn('b')!;
            expect(a.getOriginalParent()!.getLeafColumns()).toEqual([a]);
            expect(b.getOriginalParent()!.getLeafColumns()).toEqual([b]);
        });

        test('a column moved out of its group to a shallower level keeps the group ids unique', () => {
            const x: ColDef = { field: 'x' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'a' }] }, x] }],
            });

            api.setGridOption('columnDefs', [
                x,
                { groupId: 'g', children: [{ groupId: 'h', children: [{ field: 'a' }] }] },
            ]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(colIds(api)).toEqual(['x', 'a']);
        });

        test('a column moved out of a group without groupId to the top level is no longer shown under that group', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ children: [{ groupId: 'h', children: [{ field: 'a' }] }, { field: 'x' }] }],
            });

            api.setGridOption('columnDefs', [
                { field: 'x' },
                { groupId: 'k', children: [{ groupId: 'h', children: [{ field: 'a' }] }] },
            ]);

            const ancestors: boolean[] = [];
            for (
                let parent = api.getColumn('x')!.getOriginalParent();
                parent !== null;
                parent = parent.getOriginalParent()
            ) {
                ancestors.push(parent.isPadding());
            }
            expect(ancestors).toEqual([true, true]);
            expect(duplicates(groupIds(api))).toEqual([]);
        });

        test('a column keeps its padding group when an earlier column’s padding group id becomes a positional id', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [group(), { field: 'a' }, { field: 'b' }] });
            const bPadding = api.getColumn('b')!.getOriginalParent();

            api.setGridOption('columnDefs', [
                group(),
                { headerName: 'N' },
                { field: 'a' },
                { field: 'c' },
                { field: 'b' },
            ]);

            expect(api.getColumn('b')!.getOriginalParent()).toBe(bPadding);
            expect(duplicates(groupIds(api))).toEqual([]);
        });

        const deepGroup = (): ColGroupDef => ({
            groupId: 'g',
            children: [{ groupId: 'h', children: [{ field: 'x' }] }],
        });

        test('a column moved into a group keeps its inner padding group, and group ids stay unique, when the outer one’s id becomes a positional id', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'a' }, deepGroup()] });
            const innerPadding = api.getColumn('a')!.getOriginalParent();

            api.setGridOption('columnDefs', [
                { groupId: 'k', children: [{ field: 'a' }] },
                deepGroup(),
                { headerName: 'N' },
            ]);

            const a = api.getColumn('a')!;
            expect(a.getOriginalParent()).toBe(innerPadding);
            expect(a.getOriginalParent()!.getOriginalParent()!.getGroupId()).toBe('k');
            expect(duplicates(groupIds(api))).toEqual([]);
        });

        test('a column moved into a group gets new padding groups with unique ids when a column before it took its old padding group id', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'a' }, deepGroup()] });

            api.setGridOption('columnDefs', [
                { headerName: 'N' },
                { groupId: 'k', children: [{ field: 'a' }] },
                deepGroup(),
            ]);

            expect(duplicates(groupIds(api))).toEqual([]);
            expect(api.getColumn('a')!.getOriginalParent()!.getOriginalParent()!.getGroupId()).toBe('k');
        });

        test('a column whose object was edited in place to a field keeps its padding group, and ids stay unique, when it moves into a group without groupId', () => {
            const edited: ColDef = { headerName: 'E' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'j', children: [edited] }, deepGroup()],
            });
            const editedCol = api.getColumn('0')!;
            const padding = editedCol.getOriginalParent();

            edited.field = 'f';
            api.setGridOption('columnDefs', [{ children: [edited] }, deepGroup()]);

            const groups = new Set<ProvidedColumnGroup>();
            for (const col of api.getColumns()!) {
                for (let parent = col.getOriginalParent(); parent !== null; parent = parent.getOriginalParent()) {
                    groups.add(parent);
                }
            }
            expect(duplicates([...colIds(api), ...[...groups].map((g) => g.getGroupId())])).toEqual([]);
            expect(duplicates([...colIds(api), ...groupIds(api)])).toEqual([]);
            expect(api.getColumn('0')).toBe(editedCol);
            expect(editedCol.getOriginalParent()).toBe(padding);
        });
    });

    describe('ids the grid itself generates, declared by the user', () => {
        test.each([
            ['before', 0],
            ['after', 1],
        ])(
            'a column whose colId is an auto column id the grid does not create keeps its colId, column and sort across columnDefs updates, declared %s a field column, with no warning 273',
            (_order, userIndex) => {
                enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
                const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
                const userDef: ColDef = { colId: 'ag-Grid-AutoColumn-country', headerName: 'User' };
                const fieldDef: ColDef = { field: 'country' };
                const defs = userIndex === 0 ? [userDef, fieldDef] : [fieldDef, userDef];
                const api = gridsManager.createGrid('myGrid', { columnDefs: defs });
                const before = api.getColumns()!.slice();
                expect(before[userIndex].getColDef().headerName).toBe('User');
                expect(before.map((c) => c.getColId())).toEqual(
                    userIndex === 0
                        ? ['ag-Grid-AutoColumn-country', 'country']
                        : ['country', 'ag-Grid-AutoColumn-country']
                );
                api.applyColumnState({ state: [{ colId: before[userIndex].getColId(), sort: 'desc' }] });

                const afterUpdates: {
                    same: boolean[];
                    headerNames: (string | undefined)[];
                    sort: (string | null | undefined)[];
                }[] = [];
                const readAfterUpdate = () => {
                    const columns = api.getColumns()!;
                    afterUpdates.push({
                        same: columns.map((c, i) => c === before[i]),
                        headerNames: columns.map((c) => c.getColDef().headerName),
                        sort: columns.map((c) => c.getSort()),
                    });
                };
                api.setGridOption('columnDefs', defs);
                readAfterUpdate();
                api.setGridOption(
                    'columnDefs',
                    defs.map((d) => ({ ...d }))
                );
                readAfterUpdate();

                const expected = {
                    same: [true, true],
                    headerNames: userIndex === 0 ? ['User', undefined] : [undefined, 'User'],
                    sort: userIndex === 0 ? ['desc', null] : [null, 'desc'],
                };
                expect(afterUpdates).toEqual([expected, expected]);
                expect(colIds(api)).toEqual(before.map((c) => c.getColId()));
                expect(warn.mock.calls.flat().join(' ')).not.toContain('warning #273');
            }
        );

        test('a grid group column given the id of its row group column takes the first free suffix with warning 273, a user column with that colId keeping it, no id twice', () => {
            const check273 = expectWarning273();
            const userDef: ColDef = { colId: 'ag-Grid-AutoColumn-0' };
            const api = gridsManager.createGrid(
                'myGrid',
                {
                    groupDisplayType: 'multipleColumns',
                    columnDefs: [{ valueGetter: () => 1, rowGroup: true }, userDef],
                },
                { modules: [RowGroupingModule] }
            );

            const userColumn = api.getColumn('ag-Grid-AutoColumn-0')!;
            const groupColumn = api.getColumn('ag-Grid-AutoColumn-0_1')!;
            expect({
                ids: api.getColumnState().map((s) => s.colId),
                groupColumnIsUsers: groupColumn?.getUserProvidedColDef() === userDef,
                userColumnIsUsers: userColumn?.getUserProvidedColDef() === userDef,
            }).toEqual({
                ids: ['ag-Grid-AutoColumn-0_1', '0', 'ag-Grid-AutoColumn-0'],
                groupColumnIsUsers: false,
                userColumnIsUsers: true,
            });
            const ids = api.getAllGridColumns().map((c) => c.getColId());
            expect(ids).toEqual([...new Set(ids)]);
            check273();
        });

        test('a column group whose groupId is the selection column id keeps its id and group across a columnDefs update, with no warning 273, the selection column on or off', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const defs: ColGroupDef[] = [{ groupId: 'ag-Grid-SelectionColumn', children: [{ field: 'a' }] }];
            for (const rowSelection of [undefined, { mode: 'multiRow' as const }]) {
                const api = gridsManager.createGrid(
                    'myGrid',
                    { columnDefs: defs, rowSelection },
                    { modules: [RowSelectionModule] }
                );
                const column = api.getColumn('a')!;
                const group = column.getOriginalParent()!;
                expect(group.getGroupId()).toBe('ag-Grid-SelectionColumn');

                api.setGridOption('columnDefs', defs);

                const groupAfter = api.getColumn('a')!.getOriginalParent()!;
                expect({
                    column: api.getColumn('a') === column,
                    group: groupAfter === group,
                    groupId: groupAfter.getGroupId(),
                    selectionColumnPresent: !!api.getColumn('ag-Grid-SelectionColumn'),
                }).toEqual({
                    column: true,
                    group: true,
                    groupId: 'ag-Grid-SelectionColumn',
                    selectionColumnPresent: rowSelection !== undefined,
                });
                gridsManager.reset();
            }
            expect(warn.mock.calls.flat().join(' ')).not.toContain('warning #273');
        });
    });
    describe('matching keys read from the definitions as written', () => {
        test('keyless definitions holding a bigint keep their columns when set again', () => {
            const defs = (): ColDef[] => [
                { headerName: 'Total', context: 1n },
                { headerName: 'Total', context: 2n },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const before = api.getColumns()!;
            api.applyColumnState({ state: [{ colId: before[1].getColId(), sort: 'asc' }] });

            api.setGridOption('columnDefs', defs());

            const after = api.getColumns()!;
            expect({
                kept: after.map((col, i) => col === before[i]),
                sorts: after.map((col) => col.getSort() ?? null),
            }).toEqual({ kept: [true, true], sorts: [null, 'asc'] });
        });

        test.each([
            ['defaultColDef', { defaultColDef: { colId: 'inherited' } }, { field: 'price' }],
            ['a column type', { columnTypes: { t: { colId: 'inherited' } } }, { field: 'price', type: 't' }],
        ])(
            'a field column whose colId comes from %s keeps its column and sort when set again',
            (_from, options, def) => {
                const api = gridsManager.createGrid('myGrid', {
                    ...options,
                    columnDefs: [{ ...def }, { field: 'qty' }],
                });
                const before = api.getColumns()!;
                api.applyColumnState({ state: [{ colId: before[0].getColId(), sort: 'desc' }] });

                api.setGridOption('columnDefs', [{ ...def }, { field: 'qty' }]);

                const after = api.getColumns()!;
                expect({
                    ids: colIds(api),
                    kept: after.map((col, i) => col === before[i]),
                    sort: after[0].getSort(),
                }).toEqual({ ids: before.map((col) => col.getColId()), kept: [true, true], sort: 'desc' });
            }
        );
    });
});
