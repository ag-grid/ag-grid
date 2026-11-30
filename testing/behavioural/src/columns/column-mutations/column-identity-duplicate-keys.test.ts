import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';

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
    describe('duplicate keys', () => {
        test('columns given generated ids are not pinned edges', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'p', pinned: 'left' }, { field: 'a' }, { field: 'a' }, { headerName: 'N' }],
            });

            expect(['p', 'a', 'a_1', '0'].map((colId) => api.getColumn(colId)!.isLastLeftPinned())).toEqual([
                true,
                false,
                false,
                false,
            ]);
        });

        test('two groups with one groupId stay two groups with their own children when the same definitions are set again, as the same array and as a copy, the first keeping its instance', () => {
            const warned = expectWarning273();
            const columnDefs: ColGroupDef[] = [
                { groupId: 'g', children: [{ field: 'a' }] },
                { groupId: 'g', children: [{ field: 'b' }] },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs });
            const groups = () => ['a', 'b'].map((colId) => api.getColumn(colId)!.getOriginalParent()!);
            const state = () =>
                groups().map((group) => ({
                    id: group.getGroupId(),
                    leaves: group.getLeafColumns().map((col) => col.getColId()),
                }));
            const [groupA, groupB] = groups();

            expect(state()).toEqual([
                { id: 'g', leaves: ['a'] },
                { id: 'g_1', leaves: ['b'] },
            ]);
            expect(groupA === groupB).toBe(false);

            api.setGridOption('columnDefs', columnDefs);
            expect(state()).toEqual([
                { id: 'g', leaves: ['a'] },
                { id: 'g_1', leaves: ['b'] },
            ]);
            expect(groups()[0] === groupA).toBe(true);
            expect(groups()[0] === groups()[1]).toBe(false);

            api.setGridOption(
                'columnDefs',
                columnDefs.map((def) => ({ ...def, children: [...def.children] }))
            );
            expect(state()).toEqual([
                { id: 'g', leaves: ['a'] },
                { id: 'g_1', leaves: ['b'] },
            ]);
            expect(groups()[0] === groupA).toBe(true);
            expect(groups()[0] === groups()[1]).toBe(false);
            warned();
        });

        test('a group given a suffixed id keeps its open state when its definition declares that id', () => {
            const warned = expectWarning273();
            const children = (field: string): ColDef[] => [{ field }, { field: field + '2', columnGroupShow: 'open' }];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { groupId: 'g', children: children('a') },
                    { groupId: 'g', children: children('b') },
                ],
            });
            api.setColumnGroupOpened('g_1', true);
            const opened = () => ['g', 'g_1'].map((groupId) => api.getProvidedColumnGroup(groupId)!.isExpanded());
            expect(opened()).toEqual([false, true]);

            api.setGridOption('columnDefs', [
                { groupId: 'g', children: children('a') },
                { groupId: 'g_1', children: children('b') },
            ]);
            expect(opened()).toEqual([false, true]);
            warned();
        });

        test('a column whose field or colId is a group’s groupId keeps its column and state when the same defs are set again', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const defs = (): (ColDef | ColGroupDef)[] => [
                { groupId: 'price', children: [{ field: 'price' }] },
                { groupId: 'x', children: [{ field: 'a' }] },
                { colId: 'x' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            api.applyColumnState({
                state: [
                    { colId: 'price_1', width: 111, sort: 'asc' },
                    { colId: 'x_1', width: 333 },
                ],
            });
            const columns = [api.getColumn('price_1'), api.getColumn('x_1')];

            api.setGridOption('columnDefs', defs());

            expect([api.getColumn('price_1'), api.getColumn('x_1')]).toEqual(columns);
            expect(api.getColumnState().map(({ colId, width, sort }) => `${colId}:${width}:${sort}`)).toEqual([
                'price_1:111:asc',
                'a:200:null',
                'x_1:333:null',
            ]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a column given a suffixed id because a group held its colId gets its colId once the group is removed', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'x', children: [{ field: 'a' }] }, { colId: 'x' }],
            });
            expect(colIds(api)).toEqual(['a', 'x_1']);
            const suffixed = api.getColumn('x_1');
            api.applyColumnState({ state: [{ colId: 'x_1', width: 333 }] });
            warn.mockClear();

            api.setGridOption('columnDefs', [{ field: 'a' }, { colId: 'x' }]);

            expect(colIds(api)).toEqual(['a', 'x']);
            expect([api.getColumn('x') === suffixed, api.getColumn('x')!.getActualWidth()]).toEqual([false, 200]);
            expect(warn).not.toHaveBeenCalled();
        });

        test('defs with a field keep, in order, the columns of a def with that colId and field and of a def with that field', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', field: 'a' }, { field: 'a' }],
            });
            api.applyColumnState({
                state: [
                    { colId: 'a', width: 111 },
                    { colId: 'a_1', width: 150 },
                ],
            });

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'a' }]);

            expect(api.getColumnState().map(({ colId, width }) => `${colId}:${width}`)).toEqual(['a:111', 'a_1:150']);
        });

        test('a column keeps its state when the colId equal to its field is removed from its def', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'a', field: 'a' }] });
            api.applyColumnState({ state: [{ colId: 'a', width: 111, sort: 'asc' }] });
            const old = api.getColumn('a');

            api.setGridOption('columnDefs', [{ field: 'a' }]);

            expect(api.getColumns()).toEqual([old]);
            expect([old!.getActualWidth(), old!.getSort()]).toEqual([111, 'asc']);
        });

        test('a new def with a field keeps the column of a colDef object that was edited in place and not set again', () => {
            const def: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [def] });
            api.applyColumnState({ state: [{ colId: 'a', width: 111, sort: 'asc' }] });
            const old = api.getColumn('a');

            def.field = 'b';
            api.setGridOption('columnDefs', [{ field: 'a' }]);

            expect(api.getColumns()).toEqual([old]);
            expect([old!.getColId(), old!.getActualWidth(), old!.getSort()]).toEqual(['a', 111, 'asc']);
        });

        test('duplicate fields get "_1", "_2" suffixes, and keep their instances (and state) in order across a rebuild', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'a', width: 100 },
                    { field: 'a', width: 100 },
                    { field: 'a', width: 100 },
                ],
            });
            expect(colIds(api)).toEqual(['a', 'a_1', 'a_2']);
            const columns = ['a', 'a_1', 'a_2'].map((id) => api.getColumn(id)!);

            api.applyColumnState({
                state: [
                    { colId: 'a_1', width: 222 },
                    { colId: 'a_2', width: 333 },
                ],
            });
            api.setGridOption('columnDefs', [
                { field: 'a', headerName: 'A1' },
                { field: 'a', headerName: 'A2' },
                { field: 'a', headerName: 'A3' },
            ]);

            expect(api.getColumns()).toEqual(columns);
            expect(columns.map((col) => `${col.getColDef().headerName} ${col.getActualWidth()}`)).toEqual([
                'A1 100',
                'A2 222',
                'A3 333',
            ]);
        });

        test('a colDef object edited in place to a field equal to its column’s suffixed id keeps its column', () => {
            const first: ColDef = { field: 'x' };
            const second: ColDef = { field: 'x' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [first, second] });
            const column = api.getColumn('x_1');

            second.field = 'x_1';
            api.setGridOption('columnDefs', [first, second]);

            expect(colIds(api)).toEqual(['x', 'x_1']);
            expect(api.getColumn('x_1')).toBe(column);
        });

        test.each([
            ['its colId', { colId: 'c', field: 'x' }],
            ['its field', { field: 'c', headerName: 'C' }],
        ])(
            'a colDef object edited in place to drop %s keeps its column when a new def sets that id as its field',
            (_name, initial: ColDef) => {
                const def: ColDef = { ...initial };
                const api = gridsManager.createGrid('myGrid', { columnDefs: [def] });
                api.applyColumnState({ state: [{ colId: 'c', width: 111 }] });
                const column = api.getColumn('c');

                if (def.colId === undefined) {
                    delete def.field;
                } else {
                    delete def.colId;
                }
                api.setGridOption('columnDefs', [def, { field: 'c' }]);

                expect(api.getColumns()!.map((col) => `${col.getColId()} ${col.getActualWidth()}`)).toEqual([
                    'c 111',
                    'c_1 200',
                ]);
                expect(api.getColumn('c')).toBe(column);
            }
        );

        test('a repeated colId keeps the column built at its suffixed id once the group that held its id is removed', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'c', children: [{ field: 'z' }] }, { colId: 'c' }],
            });
            const suffixed = api.getColumn('c_1');

            api.setGridOption('columnDefs', [{ colId: 'c' }, { colId: 'c' }]);

            expect(colIds(api)).toEqual(['c', 'c_1']);
            expect(api.getColumn('c_1')).toBe(suffixed);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a repeated colId whose suffix a group took keeps its column when the same definitions are set again', () => {
            const warned = expectWarning273();
            const columnDefs: (ColDef | ColGroupDef)[] = [
                { colId: '0', field: 'x' },
                { groupId: '0', children: [{ field: 'y' }] },
                { colId: '0', field: 'z' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs });
            const columns = api.getColumns()!.slice();

            expect(columns.map((c) => c.getColId())).toEqual(['0', 'y', '0_2']);
            expect(api.getColumn('y')!.getOriginalParent()!.getGroupId()).toBe('0_1');

            api.setGridOption('columnDefs', [...columnDefs]);
            expect(colIds(api)).toEqual(['0', 'y', '0_2']);
            expect(api.getColumns()!.map((c, i) => c === columns[i])).toEqual([true, true, true]);

            api.setGridOption('columnDefs', [...columnDefs]);
            expect(colIds(api)).toEqual(['0', 'y', '0_2']);
            expect(api.getColumns()!.map((c, i) => c === columns[i])).toEqual([true, true, true]);
            warned();
        });

        test('a colDef object with a colId used three times yields three columns, each kept when set again', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const shared: ColDef = { colId: 'p' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [shared, shared, shared] });
            const columns = api.getColumns()!.slice();
            expect(colIds(api)).toEqual(['p', 'p_1', 'p_2']);

            api.setGridOption('columnDefs', [shared, shared, shared]);

            expect(api.getColumns()!.map((col) => col.getColId())).toEqual(['p', 'p_1', 'p_2']);
            expect(api.getColumns()!.map((col, i) => col === columns[i])).toEqual([true, true, true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a colDef instance used for two columns yields two columns, kept when set again and when used once more, which gets a new one', () => {
            const shared: ColDef = { field: 'a', width: 100 };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [shared, shared],
            });

            const first = api.getColumn('a')!;
            const second = api.getColumn('a_1')!;
            expect(first).toBeTruthy();
            expect(second).toBeTruthy();
            expect(first).not.toBe(second);
            expect(colIds(api)).toEqual(['a', 'a_1']);

            api.setGridOption('columnDefs', [shared, shared]);

            expect(api.getColumns()!.length).toBe(2);
            expect(colIds(api)).toEqual(['a', 'a_1']);
            expect(api.getColumn('a')).toBe(first);
            expect(api.getColumn('a_1')).toBe(second);

            api.setGridOption('columnDefs', [shared, shared, shared]);

            expect(api.getColumns()!.slice(0, 2)).toEqual([first, second]);
            expect(colIds(api)).toEqual(['a', 'a_1', 'a_2']);
        });

        test('a def with a colId placed before a colDef object using that id as its field takes the column', () => {
            const x: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [x] });
            const old = api.getColumn('a')!;

            api.setGridOption('columnDefs', [{ colId: 'a', headerName: 'New' }, x]);

            expect(colIds(api)).toEqual(['a', 'a_1']);
            expect(api.getColumn('a')).toBe(old);
            expect(old.getColDef().headerName).toBe('New');
        });

        test('a def with a colId does not take the column of a def whose field equals that colId', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'x', field: 'a' }] });
            const old = api.getColumn('x')!;

            api.setGridOption('columnDefs', [{ colId: 'a' }]);

            expect(colIds(api)).toEqual(['a']);
            expect(api.getColumn('a')).not.toBe(old);
        });

        test('duplicate-field cols with stable refs follow their ref (not position) when reordered', () => {
            const defA: ColDef = { field: 'a' };
            const defB: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [defA, defB] });

            const first = api.getColumn('a')!; // built from defA
            const second = api.getColumn('a_1')!; // built from defB
            api.applyColumnState({
                state: [
                    { colId: 'a', width: 111 },
                    { colId: 'a_1', width: 222 },
                ],
            });

            api.setGridOption('columnDefs', [defB, defA]);

            expect(api.getColumns()![0]).toBe(second);
            expect(api.getColumns()![1]).toBe(first);
            expect(api.getColumn('a_1')!.getActualWidth()).toBe(222);
            expect(api.getColumn('a')!.getActualWidth()).toBe(111);
        });

        test('swapping the colId of two stable colDef refs keeps each col with its colId (not its ref)', () => {
            const defA: ColDef = { colId: 'x' };
            const defB: ColDef = { colId: 'y' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [defA, defB] });

            const colX = api.getColumn('x')!;
            const colY = api.getColumn('y')!;
            api.applyColumnState({
                state: [
                    { colId: 'x', width: 111 },
                    { colId: 'y', width: 222 },
                ],
            });

            defA.colId = 'y';
            defB.colId = 'x';
            api.setGridOption('columnDefs', [defA, defB]);

            expect(api.getColumn('x')).toBe(colX);
            expect(api.getColumn('y')).toBe(colY);
            expect(api.getColumn('x')!.getActualWidth()).toBe(111);
            expect(api.getColumn('y')!.getActualWidth()).toBe(222);
            expect(colIds(api)).toEqual(['y', 'x']); // defA (now 'y') first, defB (now 'x') second
        });

        test('columns with a duplicate colId keep their columns when a column with a field is added', () => {
            const assertWarned = expectWarning273();
            const defs = (): ColDef[] => [{ colId: 'undefinedTotal' }, { colId: 'undefinedTotal' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const columns = api.getColumns();
            expect(colIds(api)).toEqual(['undefinedTotal', 'undefinedTotal_1']);

            api.setGridOption('columnDefs', [...defs(), { field: 'b' }]);

            expect(api.getColumns()!.slice(0, 2)).toEqual(columns);
            expect(colIds(api)).toEqual(['undefinedTotal', 'undefinedTotal_1', 'b']);
            assertWarned();
        });

        test('a colId repeated for the first time keeps the duplicates of another colId and gets a suffixed id', () => {
            const assertWarned = expectWarning273();
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'p' }, { colId: 'p' }] });
            api.applyColumnState({ state: [{ colId: 'p_1', width: 222 }] });

            api.setGridOption('columnDefs', [{ colId: 'p' }, { colId: 'p' }, { colId: 'q' }, { colId: 'q' }]);

            expect(widths(api)).toEqual(['p 200', 'p_1 222', 'q 200', 'q_1 200']);
            assertWarned();
        });

        test('a duplicate colId kept by its object keeps its own column when a later duplicate with its header is removed', () => {
            const assertWarned = expectWarning273();
            const a: ColDef = { colId: 'p' };
            const b: ColDef = { colId: 'p', headerName: 'X' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a, b, { colId: 'p', headerName: 'X' }] });
            api.applyColumnState({
                state: [
                    { colId: 'p', width: 111 },
                    { colId: 'p_1', width: 222 },
                    { colId: 'p_2', width: 333 },
                ],
            });

            api.setGridOption('columnDefs', [a, b]);

            expect(widths(api)).toEqual(['p 111', 'p_1 222']);
            assertWarned();
        });

        test('renamed duplicate colIds after one kept by its object take the removed ones’ columns by position', () => {
            const assertWarned = expectWarning273();
            const a: ColDef = { colId: 'p' };
            const b: ColDef = { colId: 'p', headerName: 'B' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [a, b, { colId: 'p', headerName: 'C' }, { colId: 'p', headerName: 'D' }],
            });
            api.applyColumnState({
                state: [
                    { colId: 'p', width: 111 },
                    { colId: 'p_1', width: 222 },
                    { colId: 'p_2', width: 333 },
                    { colId: 'p_3', width: 444 },
                ],
            });

            api.setGridOption('columnDefs', [a, b, { colId: 'p', headerName: 'X' }, { colId: 'p', headerName: 'Y' }]);

            expect(widths(api)).toEqual(['p 111', 'p_1 222', 'p_2 333', 'p_3 444']);
            assertWarned();
        });

        test('renamed duplicate colIds beside one with a field take theirs by position among those without', () => {
            const assertWarned = expectWarning273();
            const first: ColDef = { colId: 'p', headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [first, { colId: 'p', field: 'f' }, { colId: 'p', headerName: 'B' }],
            });
            api.applyColumnState({
                state: [
                    { colId: 'p', width: 111 },
                    { colId: 'p_1', width: 222 },
                    { colId: 'p_2', width: 333 },
                ],
            });

            api.setGridOption('columnDefs', [first, { colId: 'p', field: 'f' }, { colId: 'p', headerName: 'X' }]);

            expect(widths(api)).toEqual(['p 111', 'p_1 222', 'p_2 333']);
            assertWarned();
        });

        test('a duplicate colId copy does not take the column its object keeps after its colId was removed in place', () => {
            const assertWarned = expectWarning273();
            const a: ColDef = { colId: 'p' };
            const b: ColDef = { colId: 'p', headerName: 'B' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a, b] });
            api.applyColumnState({
                state: [
                    { colId: 'p', width: 111 },
                    { colId: 'p_1', width: 222 },
                ],
            });
            delete b.colId;

            api.setGridOption('columnDefs', [a, { colId: 'p', headerName: 'B' }, b]);

            expect(widths(api)).toEqual(['p 111', 'p_2 200', 'p_1 222']);
            assertWarned();
        });
    });
});
