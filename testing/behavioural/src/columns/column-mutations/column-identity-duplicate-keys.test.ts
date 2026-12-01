import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import type { ColDef, ColGroupDef, GridApi, GridOptions } from 'ag-grid-community';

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

        test('a groupId after a field with its name takes the id, as before it', () => {
            const warn = vi.spyOn(console, 'warn');
            const ids = (columnDefs: (ColDef | ColGroupDef)[]) => {
                const api = gridsManager.createGrid('myGrid', { columnDefs });
                const result = { cols: colIds(api), group: api.getColumn('x')!.getOriginalParent()!.getGroupId() };
                api.destroy();
                return result;
            };
            const group: ColGroupDef = { groupId: 'g', children: [{ field: 'x' }] };

            expect([ids([{ field: 'g' }, group]), ids([group, { field: 'g' }])]).toEqual([
                { cols: ['g_1', 'x'], group: 'g' },
                { cols: ['x', 'g_1'], group: 'g' },
            ]);
            expect(warn).not.toHaveBeenCalled();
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

        test('a field column whose id a colId takes does not take the id of another def’s field', () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'price' }, { field: 'price_1' }, { colId: 'price', headerName: 'Price' }],
            });

            expect(colIds(api)).toEqual(['price_2', 'price_1', 'price']);
            expect(api.getColumn('price_1')!.getColDef().field).toBe('price_1');
            expect(warn).not.toHaveBeenCalled();
        });

        test('a duplicate groupId does not take the id of a later def’s field', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected groupId collision
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { groupId: 'g', children: [{ field: 'a' }] },
                    { groupId: 'g', children: [{ field: 'b' }] },
                    { field: 'g_1' },
                ],
            });

            expect(colIds(api)).toEqual(['a', 'b', 'g_1']);
            expect(api.getColumn('b')!.getOriginalParent()!.getGroupId()).toBe('g_2');
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a new def whose field is a duplicate column’s suffixed id gets that id, as in a new grid, without that column’s state', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'a' }, { field: 'a' }] });
            api.applyColumnState({ state: [{ colId: 'a_1', width: 111, sort: 'asc' }] });

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'a_1' }]);

            const column = api.getColumn('a_1')!;
            expect(colIds(api)).toEqual(['a', 'a_1']);
            expect([column.getColDef().field, column.getActualWidth(), column.getSort()]).toEqual(['a_1', 200, null]);
        });

        test('a duplicate field gets the suffixed id of a removed column, as in a new grid', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'a_1', headerName: 'X' }] });

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'a' }]);

            expect(colIds(api)).toEqual(['a', 'a_1']);
        });

        test('a column matched by field is recreated at a suffixed id when a new group with that id comes before it', () => {
            const warn = vi.spyOn(console, 'warn');
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'g' }] });
            const column = api.getColumn('g');
            api.applyColumnState({ state: [{ colId: 'g', width: 333 }] });

            api.setGridOption('columnDefs', [{ groupId: 'g', children: [{ field: 'x' }] }, { field: 'g' }]);

            expect({
                ids: colIds(api),
                group: api.getColumn('x')!.getOriginalParent()!.getGroupId(),
                width: api.getColumn('g_1')!.getActualWidth(),
                same: api.getColumn('g_1') === column,
            }).toEqual({ ids: ['x', 'g_1'], group: 'g', width: 200, same: false });
            expect(warn).not.toHaveBeenCalled();
        });

        test('a repeated field takes the next duplicate column and its state when a new group declares the first one’s id', () => {
            const warn = vi.spyOn(console, 'warn');
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'g' }, { field: 'g' }] });
            const second = api.getColumn('g_1');
            api.applyColumnState({ state: [{ colId: 'g_1', width: 333 }] });

            api.setGridOption('columnDefs', [{ groupId: 'g', children: [{ field: 'x' }] }, { field: 'g' }]);

            expect({
                ids: colIds(api),
                group: api.getColumn('x')!.getOriginalParent()!.getGroupId(),
                width: api.getColumn('g_1')!.getActualWidth(),
                same: api.getColumn('g_1') === second,
            }).toEqual({ ids: ['x', 'g_1'], group: 'g', width: 333, same: true });
            expect(warn).not.toHaveBeenCalled();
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

        test('a column whose field was a removed group’s groupId keeps its column and state on every later update', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ groupId: 'x', children: [{ field: 'a' }] }, { field: 'x' }],
            });
            api.applyColumnState({ state: [{ colId: 'x_1', width: 333 }] });
            const column = api.getColumn('x_1');

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'x' }]);
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'x' }]);

            expect(api.getColumns()![1]).toBe(column);
            expect(column!.getActualWidth()).toBe(333);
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

        test('a def with a field keeps the column of its own field, not that of a def whose colId equals the field', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'a' }, { colId: 'a' }] });
            api.applyColumnState({
                state: [
                    { colId: 'a_1', width: 111 },
                    { colId: 'a', width: 333 },
                ],
            });
            const fieldCol = api.getColumn('a_1');

            api.setGridOption('columnDefs', [{ field: 'a' }]);

            expect(api.getColumns()).toEqual([fieldCol]);
            expect(api.getColumnState().map(({ colId, width }) => `${colId}:${width}`)).toEqual(['a_1:111']);
        });

        test('a def equal to a column def takes that column, the other def the column left', () => {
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

            expect(api.getColumnState().map(({ colId, width }) => `${colId}:${width}`)).toEqual(['a_1:150', 'a:111']);
        });

        test('columns sharing a field and a headerName pair in order when an outer group is added and their values change', () => {
            const priceIn = (headerName: string, context?: string): ColGroupDef => ({
                headerName,
                children: [{ field: 'price', headerName: 'Price', context }],
            });
            const api = gridsManager.createGrid('myGrid', { columnDefs: [priceIn('A/B'), priceIn('C/B')] });
            api.applyColumnState({
                state: [
                    { colId: 'price', width: 101 },
                    { colId: 'price_1', width: 102 },
                ],
            });

            api.setGridOption('columnDefs', [
                { headerName: 'Outer', children: [priceIn('C/B', 'changed'), priceIn('A/B', 'changed')] },
            ]);

            expect(api.getColumns()!.map((col) => `${col.getColId()}:${col.getActualWidth()}`)).toEqual([
                'price:101',
                'price_1:102',
            ]);
        });

        test('columns sharing a field keep theirs, in order, past a column whose suffixed id a new definition takes as its field', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'a' }, { field: 'a' }],
            });
            api.applyColumnState({
                state: [
                    { colId: 'a', width: 101 },
                    { colId: 'a_1', width: 102 },
                    { colId: 'a_2', width: 103 },
                ],
            });

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'a' }, { field: 'a' }, { field: 'a_1' }]);

            // the second takes a_2, the identical column left: a_1 goes to the new field
            expect(api.getColumnState().map(({ colId, width }) => `${colId}:${width}`)).toEqual([
                'a:101',
                'a_2:103',
                'a_3:200',
                'a_1:200',
            ]);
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

        test('duplicate fields take the first free suffixes in order, past the ids a colId, a field and a groupId declare', () => {
            const warn = vi.spyOn(console, 'warn');
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'price' },
                    { field: 'price' },
                    { colId: 'price_1', headerName: 'P' },
                    { field: 'qty' },
                    { field: 'price' },
                    { field: 'price_3' },
                    { groupId: 'price_4', children: [{ field: 'x' }] },
                    { field: 'qty' },
                    { field: 'price' },
                    { field: 'price' },
                ],
            });

            expect(colIds(api)).toEqual([
                'price',
                'price_2',
                'price_1',
                'qty',
                'price_5',
                'price_3',
                'x',
                'qty_1',
                'price_6',
                'price_7',
            ]);
            expect(warn).not.toHaveBeenCalled();
        });

        test('a field definition takes the column built from its field at a suffixed id past ids no column holds', () => {
            const third: ColDef = { field: 'a', headerName: 'third' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'a', headerName: 'second' }, third],
            });
            expect(colIds(api)).toEqual(['a', 'a_1', 'a_2']);
            const column = api.getColumn('a_2')!;
            api.setColumnWidths([{ key: 'a_2', newWidth: 321 }]);
            api.applyColumnState({ state: [{ colId: 'a_2', sort: 'asc' }] });

            api.setGridOption('columnDefs', [third]);
            expect(api.getColumns()!.map((c) => c === column)).toEqual([true]);
            expect(colIds(api)).toEqual(['a_2']);

            api.setGridOption('columnDefs', [{ field: 'a', headerName: 'third' }]);
            expect(api.getColumns()!.map((c) => c === column)).toEqual([true]);
            expect(api.getColumns()!.map((c) => `${c.getColId()} ${c.getActualWidth()} ${c.getSort()}`)).toEqual([
                'a_2 321 asc',
            ]);
        });

        test.each<[string, GridOptions, ColDef]>([
            ['its own', {}, { field: 'a' }],
            ['defaultColDef', { defaultColDef: { field: 'a' } }, {}],
        ])(
            'a column at a suffixed id of a field, then kept by a def with that id as its colId and the field from %s, is kept by a def with that field',
            (_source, options, extra) => {
                const api = gridsManager.createGrid('myGrid', {
                    ...options,
                    columnDefs: [
                        { field: 'a', headerName: 'A' },
                        { field: 'a', headerName: 'B' },
                    ],
                });
                const column = api.getColumn('a_1')!;
                api.applyColumnState({ state: [{ colId: 'a_1', width: 160, sort: 'desc' }] });

                api.setGridOption('columnDefs', [
                    { field: 'a', headerName: 'A' },
                    { colId: 'a_1', headerName: 'B', ...extra },
                ]);
                expect(api.getColumn('a_1')).toBe(column);
                api.setGridOption('columnDefs', [
                    { field: 'a', headerName: 'A' },
                    { field: 'a', headerName: 'C' },
                ]);

                expect(api.getColumns()![1]).toBe(column);
                expect(
                    api.getColumns()!.map((col) => `${col.getColId()} ${col.getActualWidth()} ${col.getSort() ?? '-'}`)
                ).toEqual(['a 200 -', 'a_1 160 desc']);
            }
        );

        test('a column at a number id, then kept by a def with that id as its colId, is kept by a def without colId or field', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ headerName: 'A' }, { headerName: 'B' }] });
            const [columnA, columnB] = api.getColumns()!;
            api.applyColumnState({ state: [{ colId: '0', width: 160, sort: 'desc' }] });

            api.setGridOption('columnDefs', [{ colId: '0', headerName: 'A' }, { headerName: 'B' }]);
            expect(api.getColumns()).toEqual([columnA, columnB]);
            api.setGridOption('columnDefs', [{ headerName: 'B' }, { headerName: 'A' }]);

            expect(api.getColumns()).toEqual([columnB, columnA]);
            expect(columnA.getActualWidth()).toBe(160);
            expect(columnA.getSort()).toBe('desc');
        });

        test('a field definition takes the free column built from its field at the highest suffix, past a missing and a taken one', () => {
            const third: ColDef = { field: 'a', headerName: 'third' };
            const fourth: ColDef = { field: 'a', headerName: 'fourth' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'a', headerName: 'second' }, third, fourth],
            });
            const column = api.getColumn('a_3')!;
            api.setColumnWidths([{ key: 'a_3', newWidth: 321 }]);

            api.setGridOption('columnDefs', [third, fourth]);
            api.setGridOption('columnDefs', [third, { field: 'a', headerName: 'fourth' }]);

            expect(colIds(api)).toEqual(['a_2', 'a_3']);
            expect(api.getColumns()![1] === column).toBe(true);
            expect(column.getActualWidth()).toBe(321);
        });

        test('duplicate colIds and a field with that name keep every column when the same defs are set again', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const defs: ColDef[] = [{ field: 'g' }, { colId: 'g' }, { colId: 'g' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs });
            const columns = api.getColumns()!.slice();

            api.setGridOption('columnDefs', [...defs]);
            const afterSame = api.getColumns()!.map((c, i) => c === columns[i]);
            api.setGridOption('columnDefs', [{ field: 'g' }, { colId: 'g' }, { colId: 'g' }]);

            expect(columns.map((c) => c.getColId())).toEqual(['g_1', 'g', 'g_2']);
            expect(afterSame).toEqual([true, true, true]);
            expect(api.getColumns()!.map((c, i) => c === columns[i])).toEqual([true, true, true]);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test('a duplicate colId keeps its suffixed column when a field definition with that name is added before it', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'a', field: 'a' },
                ],
            });
            const suffixed = api.getColumn('a_1');

            api.setGridOption('columnDefs', [{ field: 'a' }, { colId: 'a', field: 'a' }, { colId: 'a', field: 'a' }]);
            expect(api.getColumns()![2]).toBe(suffixed);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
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

        test('a duplicate colId whose first suffix a later groupId declares keeps its column when the same defs are set again', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const defs = (): (ColDef | ColGroupDef)[] => [
                { colId: 'a' },
                { colId: 'a' },
                { groupId: 'a_1', children: [{ field: 'x' }] },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const columns = api.getColumns()!.slice();

            api.setGridOption('columnDefs', defs());

            expect(columns.map((c) => c.getColId())).toEqual(['a', 'a_2', 'x']);
            expect(api.getColumns()!.map((c, i) => c === columns[i])).toEqual([true, true, true]);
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

        test('a duplicate colId gets a "_1" suffix, both columns keep their instances across a rebuild, and the suffixed one stays with a def then declaring that id', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: expected colId collision
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'x' }, { colId: 'x' }],
            });
            expect(colIds(api)).toEqual(['x', 'x_1']);
            const first = api.getColumn('x')!;
            const second = api.getColumn('x_1')!;

            api.setGridOption('columnDefs', [
                { colId: 'x', headerName: 'X1' },
                { colId: 'x', headerName: 'X2' },
            ]);

            expect(colIds(api)).toEqual(['x', 'x_1']);
            expect(api.getColumn('x')).toBe(first);
            expect(api.getColumn('x_1')).toBe(second);

            api.setGridOption('columnDefs', [
                { colId: 'x', headerName: 'X1' },
                { colId: 'x', headerName: 'X2' },
                { colId: 'x_1' },
            ]);

            expect(colIds(api)).toEqual(['x', 'x_2', 'x_1']);
            expect(api.getColumn('x_1')).toBe(second);
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        });

        test.each<[string, GridOptions, ColDef]>([
            ['defaultColDef', { defaultColDef: { field: 'x' } }, {}],
            ['a column type', { columnTypes: { t: { field: 'x' } } }, { type: 't' }],
        ])(
            'duplicate colIds keep their columns and state when the same defs are set again, with a field equal to the colId from %s',
            (_source, options, extra) => {
                const warned = expectWarning273();
                const columnDefs = (): ColDef[] => [
                    { colId: 'x', headerName: 'A', ...extra },
                    { colId: 'x', headerName: 'B', ...extra },
                ];
                const api = gridsManager.createGrid('myGrid', {
                    ...options,
                    columnDefs: columnDefs(),
                    rowData: [{ x: 1 }],
                });
                const columns = api.getColumns()!.slice();
                api.applyColumnState({ state: [{ colId: 'x_1', width: 111, sort: 'desc' }] });

                api.setGridOption('columnDefs', columnDefs());

                expect(
                    api.getColumns()!.map((col) => `${col.getColId()} ${col.getActualWidth()} ${col.getSort() ?? '-'}`)
                ).toEqual(['x 200 -', 'x_1 111 desc']);
                expect(api.getColumns()!.map((col, i) => col === columns[i])).toEqual([true, true]);
                warned();
            }
        );

        test('a duplicate colId column keeps its state for copies of its defs when its colDef object dropped its field in place', () => {
            const warned = expectWarning273();
            const second: ColDef = { colId: 'x', field: 'x', headerName: 'B' };
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'x', field: 'x', headerName: 'A' }, second],
            });
            const columns = api.getColumns()!.slice();
            api.applyColumnState({ state: [{ colId: 'x_1', width: 111, sort: 'desc' }] });

            delete second.field;
            api.setGridOption('columnDefs', [
                { colId: 'x', field: 'x', headerName: 'A' },
                { colId: 'x', field: 'x', headerName: 'B' },
            ]);

            expect(
                api.getColumns()!.map((col) => `${col.getColId()} ${col.getActualWidth()} ${col.getSort() ?? '-'}`)
            ).toEqual(['x 200 -', 'x_1 111 desc']);
            expect(api.getColumns()!.map((col, i) => col === columns[i])).toEqual([true, true]);
            warned();
        });

        test('a duplicate colId column set again from its colDef object without its own field keeps its state for a copy without a field, with a field from defaultColDef', () => {
            const warned = expectWarning273();
            const first: ColDef = { colId: 'x', headerName: 'A' };
            const second: ColDef = { colId: 'x', field: 'x', headerName: 'B' };
            const api = gridsManager.createGrid('myGrid', {
                defaultColDef: { field: 'x' },
                columnDefs: [first, second],
            });
            const columns = api.getColumns()!.slice();
            api.applyColumnState({ state: [{ colId: 'x_1', width: 111, sort: 'desc' }] });
            delete second.field;
            api.setGridOption('columnDefs', [first, second]);

            api.setGridOption('columnDefs', [
                { colId: 'x', headerName: 'A' },
                { colId: 'x', headerName: 'B' },
            ]);

            expect(
                api.getColumns()!.map((col) => `${col.getColId()} ${col.getActualWidth()} ${col.getSort() ?? '-'}`)
            ).toEqual(['x 200 -', 'x_1 111 desc']);
            expect(api.getColumns()!.map((col, i) => col === columns[i])).toEqual([true, true]);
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

        test('a def with a colId placed after a colDef object using that id as its field takes the column', () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const x: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [x] });
            const old = api.getColumn('a')!;
            api.applyColumnState({ state: [{ colId: 'a', width: 111 }] });

            api.setGridOption('columnDefs', [x, { colId: 'a', headerName: 'New' }]);

            const [xCol, newCol] = api.getColumns()!;
            expect(newCol).toBe(old);
            expect([newCol.getColId(), newCol.getColDef().headerName, newCol.getActualWidth()]).toEqual([
                'a',
                'New',
                111,
            ]);
            expect([xCol.getColId(), xCol.getActualWidth()]).toEqual(['a_1', 200]);
            expect(warn).not.toHaveBeenCalled();
        });

        test('a def with a colId takes the column of a colDef object without colId or field kept at that id', () => {
            const a: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a] });
            const old = api.getColumn('0')!;
            api.applyColumnState({ state: [{ colId: '0', width: 111 }] });

            api.setGridOption('columnDefs', [a, { colId: '0', headerName: 'Z' }]);

            const [aCol, zCol] = api.getColumns()!;
            expect(zCol).toBe(old);
            expect([zCol.getColId(), zCol.getColDef().headerName, zCol.getActualWidth()]).toEqual(['0', 'Z', 111]);
            expect([aCol.getColId(), aCol.getColDef().headerName, aCol.getActualWidth()]).toEqual(['1', 'A', 200]);
        });

        test('a colDef object whose column a colId takes is matched by its field', () => {
            const x: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [x, { field: 'a' }] });
            const second = api.getColumn('a_1')!;
            api.applyColumnState({ state: [{ colId: 'a_1', width: 111 }] });

            api.setGridOption('columnDefs', [x, { colId: 'a', headerName: 'New' }]);

            const [xCol] = api.getColumns()!;
            expect([xCol === second, xCol.getColId(), xCol.getActualWidth()]).toEqual([true, 'a_1', 111]);
        });

        test('a new grid gives a colId its id before a field equal to it, without a warning', () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'price' }, { colId: 'price', headerName: 'Price' }],
            });

            expect(colIds(api)).toEqual(['price_1', 'price']);
            expect(api.getColumn('price')!.getColDef().headerName).toBe('Price');
            expect(warn).not.toHaveBeenCalled();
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

        test('a duplicate-field col kept as the same colDef object keeps its state when a new def with that field comes first', () => {
            const defA: ColDef = { field: 'a', headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [defA, { field: 'a', headerName: 'B' }] });

            const colA = api.getColumn('a')!;
            api.applyColumnState({ state: [{ colId: 'a', width: 111 }] });

            api.setGridOption('columnDefs', [{ field: 'a', headerName: 'New' }, defA]);

            const [newCol, colAAfter] = api.getColumns()!;
            expect(colAAfter).toBe(colA);
            expect(colAAfter.getActualWidth()).toBe(111);
            expect(newCol.getColDef().headerName).toBe('New');
            expect(colIds(api)).toEqual(['a_1', 'a']);
        });

        test('a colDef object edited in place keeps its column, and a new def using its old field gets a suffixed id', () => {
            const def: ColDef = { field: 'a' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [def] });

            const col = api.getColumn('a')!;
            api.applyColumnState({ state: [{ colId: 'a', width: 111 }] });

            def.field = 'b';
            api.setGridOption('columnDefs', [{ field: 'a', headerName: 'New' }, def]);

            const [newCol, edited] = api.getColumns()!;
            expect(edited).toBe(col);
            expect([edited.getColId(), edited.getColDef().field, edited.getActualWidth()]).toEqual(['a', 'b', 111]);
            expect([newCol.getColId(), newCol.getColDef().headerName]).toEqual(['a_1', 'New']);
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

        test('a def with a colId keeps its column when a def whose field equals that colId moves before it', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', field: 'x' }, { field: 'a' }],
            });
            const byColId = api.getColumn('a')!;
            const byField = api.getColumn('a_1')!;
            api.applyColumnState({
                state: [
                    { colId: 'a', width: 111 },
                    { colId: 'a_1', width: 222 },
                ],
            });
            const warn = vi.spyOn(console, 'warn');

            api.setGridOption('columnDefs', [{ field: 'a' }, { colId: 'a', field: 'x' }]);

            const [fieldCol, colIdCol] = api.getColumns()!;
            expect([colIdCol, fieldCol]).toEqual([byColId, byField]);
            expect([colIdCol.getColId(), colIdCol.getActualWidth()]).toEqual(['a', 111]);
            expect([fieldCol.getColId(), fieldCol.getActualWidth()]).toEqual(['a_1', 222]);
            expect(warn).not.toHaveBeenCalled();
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

        test('equal definitions take equal columns in order', () => {
            const price = (): ColDef => ({ field: 'price' });
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [price(), { field: 'a' }, price(), { field: 'b' }, price()],
            });
            api.applyColumnState({
                state: [
                    { colId: 'price', width: 101 },
                    { colId: 'price_1', width: 102 },
                    { colId: 'price_2', width: 103 },
                ],
            });

            api.setGridOption('columnDefs', [price(), { field: 'a' }, { field: 'b' }, price(), price()]);

            expect(widths(api)).toEqual(['price 101', 'a 200', 'b 200', 'price_1 102', 'price_2 103']);
        });
    });
});
