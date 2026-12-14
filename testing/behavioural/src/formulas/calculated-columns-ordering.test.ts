import { waitFor } from '@testing-library/dom';
import {
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    clickMenuOption,
    nextAnimationFrame,
} from 'ag-test-utils';
import { vi } from 'vitest';

import type {
    CalculatedColumnChanges,
    CalculatedColumnProcessColDefParams,
    ColDef,
    ColGroupDef,
    GridApi,
    GridOptions,
    Module,
} from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    NumberEditorModule,
    TextEditorModule,
    ValidationModule,
} from 'ag-grid-community';
import {
    CalculatedColumnsModule,
    ColumnMenuModule,
    ContextMenuModule,
    FormulaModule,
    PivotModule,
    RowGroupingModule,
    RowNumbersModule,
} from 'ag-grid-enterprise';

import {
    addViaDialog,
    clickDialogButton,
    getCalculatedColumnDialog,
    order,
    removeViaMenu,
    setExpression,
    setTitle,
} from './calculatedColumnsStateHarness';

// Behavioural spec for calculated-column DISPLAY ORDERING. The expectations encode the intended
// behaviour of this branch's column model. Rules 3 and 4 intentionally diverge from the stale
// `index.mdoc` wording ("falls back to the end"); the canonical docs rewrite will reconcile them.
//
// Ordering rules:
//   1. `api.addCalculatedColumn` appends to the end of the column tree (no position argument).
//   2. A column added from the header menu is placed AFTER the leaf column it was created from.
//   3. When that anchor is a generated visible column, e.g. the auto-group column, the calc col is
//      placed after that visible column.
//   4. When the anchor column is later removed, the dependent calc col keeps its displayed position
//      (order maintained) — only the removed column goes.
//   5. `setColumnDefs` / `updateGridOptions({ columnDefs })` is a full reset: dynamic calc cols are
//      cleared.
//   6. Static calc cols declared in `columnDefs` keep their declared position (incl. chains/groups).
//   7. `getColumnDefs()` includes dynamic calc cols so they survive a round-trip.

describe('calculated columns - display ordering', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            GridStateModule,
            CalculatedColumnsModule,
            FormulaModule,
            ColumnMenuModule,
            ContextMenuModule,
            PivotModule,
            RowGroupingModule,
            RowNumbersModule,
            TextEditorModule,
            NumberEditorModule,
            ValidationModule,
        ] as Module[],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    function createGrid(id: string, opts: Partial<GridOptions>): GridApi {
        return gridsManager.createGrid(id, {
            getRowId: (params) => params.data?.id,
            calculatedColumns: true,
            ...opts,
        });
    }

    function addCalculatedColumnDef(api: GridApi, colDef: ColDef): void {
        api.setGridOption('columnDefs', [...(api.getColumnDefs() ?? []), colDef]);
    }

    function removeColumnDef(api: GridApi, colId: string): void {
        api.setGridOption('columnDefs', removeColumnDefFromDefs(api.getColumnDefs() ?? [], colId));
    }

    function removeColumnDefFromDefs(columnDefs: (ColDef | ColGroupDef)[], colId: string): (ColDef | ColGroupDef)[] {
        const nextColumnDefs: (ColDef | ColGroupDef)[] = [];
        for (let i = 0, len = columnDefs.length; i < len; ++i) {
            const colDef = columnDefs[i];
            if ('children' in colDef) {
                nextColumnDefs.push({ ...colDef, children: removeColumnDefFromDefs(colDef.children, colId) });
            } else if ((colDef.colId ?? colDef.field) !== colId) {
                nextColumnDefs.push(colDef);
            }
        }
        return nextColumnDefs;
    }

    function getExpressionInput(): HTMLTextAreaElement {
        const input = getCalculatedColumnDialog().querySelector<HTMLTextAreaElement>('textarea');
        expect(input).toBeTruthy();
        return input!;
    }

    // === Rule 6: static calc cols keep their declared columnDefs position ========================

    test('static calc col keeps its declared position among regular columns', async () => {
        const api = createGrid('static-position', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue' },
                { colId: 'profit', calculatedExpression: '[revenue] - [cost]', cellDataType: 'number' },
                { field: 'cost' },
            ],
        });
        expect(order(api)).toEqual(['revenue', 'profit', 'cost']);
        await new GridColumns(api, 'static calc col keeps its declared position among regular columns').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── profit width:200 ƒ
            └── cost "Cost" width:200
        `);
    });

    test('static calc col chain keeps declared order', async () => {
        const api = createGrid('static-chain', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue' },
                { field: 'cost' },
                { colId: 'profit', calculatedExpression: '[revenue] - [cost]', cellDataType: 'number' },
                { colId: 'margin', calculatedExpression: '[profit] / [revenue]', cellDataType: 'number' },
                { colId: 'status', calculatedExpression: 'IF([margin] >= 0.25, "Healthy", "Review")' },
            ],
        });
        expect(order(api)).toEqual(['revenue', 'cost', 'profit', 'margin', 'status']);
        await new GridColumns(api, 'static calc col chain keeps declared order').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── cost "Cost" width:200
            ├── profit width:200 ƒ
            ├── margin width:200 ƒ
            └── status width:200 ƒ
        `);
    });

    test('static calc col inside a column group keeps its position within the group', async () => {
        const api = createGrid('static-in-group', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                {
                    groupId: 'money',
                    children: [
                        { field: 'revenue' },
                        { colId: 'profit', calculatedExpression: '[revenue] - [cost]', cellDataType: 'number' },
                        { field: 'cost' },
                    ],
                } as ColGroupDef,
            ],
        });
        expect(order(api)).toEqual(['revenue', 'profit', 'cost']);
        // colId tree exposes the group membership at the declared position.
        const group = api
            .getColumnDefs()!
            .find((def): def is ColGroupDef => 'groupId' in def && def.groupId === 'money')!;
        expect(group.children.map((c) => ('children' in c ? c.groupId : c.colId))).toEqual([
            'revenue',
            'profit',
            'cost',
        ]);
        await new GridColumns(api, 'static calc col inside a column group keeps its position within the group')
            .checkColumns(`
                CENTER
                └─┬ GROUP
                  ├── revenue "Revenue" width:200
                  ├── profit width:200 ƒ
                  └── cost "Cost" width:200
            `);
    });

    test('removing a group’s sole static calc child prunes the now-empty group', async () => {
        const api = createGrid('sole-child-group', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue' },
                {
                    groupId: 'derived',
                    headerName: 'Derived',
                    children: [{ colId: 'profit', calculatedExpression: '[revenue] - [cost]', cellDataType: 'number' }],
                } as ColGroupDef,
                { field: 'cost' },
            ],
        });
        expect(order(api)).toEqual(['revenue', 'profit', 'cost']);

        removeColumnDef(api, 'profit');

        // The group's only child is gone — the group must be pruned, not left empty in the colId tree.
        await waitFor(() => {
            expect(order(api)).toEqual(['revenue', 'cost']);
            expect(api.getColumnDefs()!.some((d) => 'groupId' in d && d.groupId === 'derived')).toBe(false);
        });
        await new GridColumns(api, 'group pruned after its sole static calc child is removed').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            └── cost "Cost" width:200
        `);
        await new GridRows(api, 'rows after pruning the derived group').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 revenue:10 cost:3
        `);
    });

    // === Rule 1: api.addCalculatedColumn appends to the end ======================================

    test('addCalculatedColumn appends to the end of the tree', async () => {
        const api = createGrid('api-append', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [{ field: 'revenue' }, { field: 'cost' }],
        });
        addCalculatedColumnDef(api, {
            colId: 'profit',
            calculatedExpression: '[revenue] - [cost]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'profit']));
        await new GridColumns(api, 'addCalculatedColumn appends to the end of the tree').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── cost "Cost" width:200
            └── profit width:200 ƒ
        `);
    });

    test('two addCalculatedColumn calls append in call order', async () => {
        const api = createGrid('api-append-two', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [{ field: 'revenue' }, { field: 'cost' }],
        });
        addCalculatedColumnDef(api, {
            colId: 'profit',
            calculatedExpression: '[revenue] - [cost]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toContain('profit'));
        addCalculatedColumnDef(api, {
            colId: 'margin',
            calculatedExpression: '[profit] / [revenue]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'profit', 'margin']));
        await new GridColumns(api, 'two addCalculatedColumn calls append in call order').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── cost "Cost" width:200
            ├── profit width:200 ƒ
            └── margin width:200 ƒ
        `);
    });

    test('a calc col whose calc-col anchor is removed stays in the group it was added to', async () => {
        const api = createGrid('calc-anchor-calc-removed', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ groupId: 'G', headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }],
        });
        // c1 anchored to 'b' (sits inside group G); c2 and c3 anchored to c1.
        const c1 = await addViaDialog(api, 'b', '[a]');
        const c2 = await addViaDialog(api, c1, '[a]');
        const c3 = await addViaDialog(api, c1, '[a]');

        // Their saved entries name group 'G', so they stay there, in place, after c1 goes.
        await removeViaMenu(api, c1);
        await waitFor(() => expect(order(api)).not.toContain(c1));

        expect([c2, c3]).toEqual(['calculated_2', 'calculated_3']);
        await new GridColumns(api, 'calc cols stay in their group when their anchor is removed').checkColumns(`
            CENTER
            └─┬ "G" GROUP
              ├── a "A" width:200
              ├── b "B" width:200
              ├── calculated_3 "Untitled" width:200 ƒ
              └── calculated_2 "Untitled" width:200 ƒ
        `);

        // Brought back without a place, they follow the group's last column in the order they were added.
        api.resetColumnState();
        api.applyColumnState({ state: [{ colId: c3 }, { colId: c2 }] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', c2, c3]));
        expect(api.getColumn(c3)!.getParent()!.getGroupId()).toBe('G');
    });

    test('a calc col whose calc-col anchor is removed goes after the column added from its group’s last column', async () => {
        const api = createGrid('calc-anchor-removed-after-follower', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ groupId: 'G', headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }],
        });
        const anchor = await addViaDialog(api, 'b', '[a]');
        const follower = await addViaDialog(api, 'b', '[a]');
        const orphan = await addViaDialog(api, anchor, '[a]');

        await removeViaMenu(api, anchor);
        await waitFor(() => expect(order(api)).not.toContain(anchor));

        const groupColIds = api
            .getProvidedColumnGroup('G')!
            .getLeafColumns()
            .map((col) => col.getColId());
        expect(groupColIds).toEqual(['a', 'b', follower, orphan]);
    });

    test('a calc col whose declared calc-col anchor is removed stays in the group it was added to', async () => {
        const api = createGrid('calc-anchor-declared-removed', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [
                {
                    groupId: 'G',
                    headerName: 'G',
                    children: [{ field: 'a' }, { colId: 'declared', calculatedExpression: '[a]' }, { field: 'b' }],
                },
            ],
        });
        const added = await addViaDialog(api, 'declared', '[a] + 1');
        await removeViaMenu(api, 'declared');
        await waitFor(() => expect(order(api)).toEqual(['a', added, 'b']));
        expect(api.getColumn(added)!.getParent()!.getGroupId()).toBe('G');
    });

    test.each([
        {
            name: 'at the top level',
            columnDefs: [
                { field: 'a' },
                { groupId: 'G', headerName: 'G', children: [{ colId: 'declared', calculatedExpression: '[a]' }] },
                { field: 'b' },
                { colId: 'c', field: 'b' },
            ],
        },
        {
            name: 'nested in another group',
            columnDefs: [
                { field: 'a' },
                {
                    groupId: 'P',
                    headerName: 'P',
                    children: [
                        {
                            groupId: 'G',
                            headerName: 'G',
                            children: [{ colId: 'declared', calculatedExpression: '[a]' }],
                        },
                    ],
                },
                { field: 'b' },
                { colId: 'c', field: 'b' },
            ],
        },
        {
            name: 'beside a deeper group',
            columnDefs: [
                { field: 'a' },
                { groupId: 'G', headerName: 'G', children: [{ colId: 'declared', calculatedExpression: '[a]' }] },
                {
                    groupId: 'P',
                    headerName: 'P',
                    children: [{ groupId: 'Q', headerName: 'Q', children: [{ field: 'b' }] }],
                },
                { colId: 'c', field: 'b' },
            ],
        },
    ])(
        'a calc col whose declared calc-col anchor was the only column of its group stays in that group, at its place: group $name',
        async (row) => {
            const groupOf = (grid: GridApi, colId: string) => {
                let group = grid.getColumn(colId)!.getOriginalParent();
                while (group?.isPadding()) {
                    group = group.getOriginalParent();
                }
                return group?.getGroupId();
            };
            const leafLevel = (colId: string) => api.getColumn(colId)!.getOriginalParent()?.getLevel();
            const api = createGrid('calc-anchor-sole-declared-removed', {
                rowData: [{ id: 'r1', a: 1, b: 2 }],
                columnDefs: row.columnDefs,
            });
            const added = await addViaDialog(api, 'declared', '[a] + 1');
            await removeViaMenu(api, 'declared');
            await waitFor(() => expect(order(api)).not.toContain('declared'));

            expect(order(api)).toEqual(['a', added, 'b', 'c']);
            expect(groupOf(api, added)).toBe('G');
            expect(
                api
                    .getProvidedColumnGroup('G')!
                    .getLeafColumns()
                    .map((col) => col.getColId())
            ).toEqual([added]);
            expect(api.getColumns()!.map((col) => col.getColId())).toEqual(['a', added, 'b', 'c']);
            expect(leafLevel(added)).toBe(leafLevel('a'));
        }
    );

    test('a calc col added from a column in a group sits right after that column among the group’s columns', async () => {
        const api = createGrid('calc-anchor-tree-slot', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ groupId: 'G', headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }],
        });
        const added = await addViaDialog(api, 'a', '[a] + 1');

        const leaves = api.getProvidedColumnGroup('G')!.getLeafColumns();
        expect(leaves.map((col) => col.getColId())).toEqual(['a', added, 'b']);
    });

    test('a column added from a calculated column without a source and moved stays where it was moved when another column is added', async () => {
        const api = createGrid('calc-chain-without-source-moved', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const c1 = await addViaDialog(api, 'b', '[a]');
        const c2 = await addViaDialog(api, c1, '[a]');
        // removing c1 leaves c2 with no source, so c3 added from c2 starts a chain with no column under it
        await removeViaMenu(api, c1);
        const c3 = await addViaDialog(api, c2, '[a] + 1');
        expect(order(api)).toEqual(['a', 'b', c2, c3]);

        api.moveColumns([c3], 0);
        expect(order(api)).toEqual([c3, 'a', 'b', c2]);

        const c4 = await addViaDialog(api, 'a', '[a] + 2');
        expect(order(api)).toEqual([c3, 'a', c4, 'b', c2]);
    });

    test('a column restored after its source was restored follows that source, in a chain with no column under it', async () => {
        const api = createGrid('calc-chain-without-source-restored', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        const c1 = await addViaDialog(api, 'b', '[a]');
        const c2 = await addViaDialog(api, c1, '[a]');
        // removing c1 leaves c2 with no source: the chain c5 -> c4 -> c3 -> c2 has no column under it
        await removeViaMenu(api, c1);
        const c3 = await addViaDialog(api, c2, '[a] + 1');
        const c4 = await addViaDialog(api, c3, '[a] + 2');
        const c5 = await addViaDialog(api, c4, '[a] + 3');
        expect(order(api)).toEqual(['a', 'b', c2, c3, c4, c5]);

        api.resetColumnState();
        expect(order(api)).toEqual(['a', 'b']);
        api.applyColumnState({ state: [{ colId: c2 }, { colId: c3 }, { colId: c5 }] });
        expect(order(api)).toEqual(['a', 'b', c2, c3, c5]);
        api.moveColumns([c3], 0);
        expect(order(api)).toEqual([c3, 'a', 'b', c2, c5]);

        api.applyColumnState({ state: [{ colId: c4 }] });
        expect(order(api)).toEqual([c3, c4, c5, 'a', 'b', c2]);
    });

    test('calculated columns whose saved groups make each the source of the other stay in the grid: in place when another column is added, last when the order is reset', async () => {
        const columnDefs: ColGroupDef[] = [
            { groupId: 'g1', headerName: 'G1', children: [{ field: 'a' }] },
            { groupId: 'g2', headerName: 'G2', children: [{ field: 'c' }, { field: 'd' }] },
        ];
        const api = createGrid('calc-source-cycle', {
            rowData: [{ id: 'r1', a: 1, c: 2, d: 3, e: 4 }],
            columnDefs: [...columnDefs, { field: 'e' }],
        });
        const x1 = await addViaDialog(api, 'a', '[a] + 1');
        const x2 = await addViaDialog(api, x1, '[a] + 2');
        const x3 = await addViaDialog(api, 'e', '[a] + 3');
        const saved = (colId: string, parentGroupId: string | null, value: string) => ({
            colId,
            created: true,
            parentGroupId,
            properties: [{ property: 'calculatedExpression' as const, value }],
        });
        // x2 joins g2 after d; then x1 joins g2, whose last column is x2, while x2 joins g1, whose last is x1
        api.setState({
            userColumns: [saved(x1, 'g1', '[a] + 1'), saved(x2, 'g2', '[a] + 2'), saved(x3, null, '[a] + 3')],
        });
        await waitFor(() => expect(api.getColumn(x2)!.getParent()!.getGroupId()).toBe('g2'));
        api.setState({
            userColumns: [saved(x1, 'g2', '[a] + 1'), saved(x2, 'g1', '[a] + 2'), saved(x3, null, '[a] + 3')],
        });
        await waitFor(() => expect(api.getColumn(x2)!.getParent()!.getGroupId()).not.toBe('g2'));
        const placed = ['a', x1, x2, 'c', 'd', 'e', x3];
        expect(order(api)).toEqual(placed);

        const x4 = await addViaDialog(api, 'c', '[a] + 4');
        expect(order(api)).toEqual(['a', x1, x2, 'c', x4, 'd', 'e', x3]);

        api.setPivotResultColumns([{ colId: 'pivotResult', field: 'a' }]);
        expect(order(api)).toEqual(['a', 'c', x4, 'd', 'e', x3, x1, x2]);
    });

    test('with processColDef set, calculated columns whose saved groups make each the source of the other stay in the grid, and another column is still added in place', async () => {
        const processColDef = vi.fn<(params: CalculatedColumnProcessColDefParams) => undefined>(() => undefined);
        const api = createGrid('calc-source-cycle-process-col-def', {
            calculatedColumns: { processColDef },
            rowData: [{ id: 'r1', a: 1, c: 2, d: 3, e: 4 }],
            columnDefs: [
                { groupId: 'g1', headerName: 'G1', children: [{ field: 'a' }] },
                { groupId: 'g2', headerName: 'G2', children: [{ field: 'c' }, { field: 'd' }] },
                { field: 'e' },
            ],
        });
        const x1 = await addViaDialog(api, 'a', '[a] + 1');
        const x2 = await addViaDialog(api, x1, '[a] + 2');
        const x3 = await addViaDialog(api, 'e', '[a] + 3');
        const saved = (colId: string, parentGroupId: string | null, value: string) => ({
            colId,
            created: true,
            parentGroupId,
            properties: [{ property: 'calculatedExpression' as const, value }],
        });
        // Each call as [column built, id of its sourceColumn], and the sources that are not the grid's column now.
        const built = () =>
            processColDef.mock.calls.map(([params]) => [params.colDef.colId, params.sourceColumn?.getColId() ?? null]);
        const staleSources = () =>
            processColDef.mock.calls.flatMap(([params]) =>
                params.sourceColumn && params.sourceColumn !== api.getColumn(params.sourceColumn.getColId())
                    ? [params.colDef.colId]
                    : []
            );

        processColDef.mockClear();
        api.setState({
            userColumns: [saved(x1, 'g1', '[a] + 1'), saved(x2, 'g2', '[a] + 2'), saved(x3, null, '[a] + 3')],
        });
        await waitFor(() => expect(api.getColumn(x2)!.getParent()!.getGroupId()).toBe('g2'));
        expect({ step: 'x2 into g2', built: built(), stale: staleSources() }).toEqual({
            step: 'x2 into g2',
            built: [
                [x1, 'a'],
                [x2, 'd'],
                [x3, 'e'],
            ],
            stale: [],
        });

        processColDef.mockClear();
        api.setState({
            userColumns: [saved(x1, 'g2', '[a] + 1'), saved(x2, 'g1', '[a] + 2'), saved(x3, null, '[a] + 3')],
        });
        await waitFor(() => expect(api.getColumn(x2)!.getParent()!.getGroupId()).not.toBe('g2'));
        expect(order(api)).toEqual(['a', x1, x2, 'c', 'd', 'e', x3]);
        // each is the source of the other, so the one built first is the source of the one built second
        expect({ step: 'each the source of the other', built: built(), stale: staleSources() }).toEqual({
            step: 'each the source of the other',
            built: [
                [x2, x1],
                [x1, x2],
                [x3, 'e'],
            ],
            stale: [],
        });

        processColDef.mockClear();
        const x4 = await addViaDialog(api, 'c', '[a] + 4');
        expect(staleSources()).toEqual([]);
        // every build after the mockClear gives each column its source, however many builds the dialog's commits make
        const addBuild = [
            [x2, x1],
            [x1, x2],
            [x3, 'e'],
            [x4, 'c'],
        ];
        const calls = built();
        const builds = Math.max(1, calls.length / addBuild.length);
        expect(calls).toEqual(Array.from({ length: builds }, () => addBuild).flat());
        expect(order(api)).toEqual(['a', x1, x2, 'c', x4, 'd', 'e', x3]);
    });

    test('addCalculatedColumn appends after a manual reorder, preserving the reorder', async () => {
        const api = createGrid('api-append-after-move', {
            rowData: [{ id: 'r1', a: 1, b: 2, c: 3 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
        });
        api.moveColumns(['c'], 0);
        expect(order(api)).toEqual(['c', 'a', 'b']);
        addCalculatedColumnDef(api, { colId: 'sum', calculatedExpression: '[a] + [b]', cellDataType: 'number' });
        await waitFor(() => expect(order(api)).toEqual(['c', 'a', 'b', 'sum']));
        await new GridColumns(api, 'addCalculatedColumn appends after a manual reorder, preserving the reorder')
            .checkColumns(`
                CENTER
                ├── c "C" width:200
                ├── a "A" width:200
                ├── b "B" width:200
                └── sum width:200 ƒ
            `);
    });

    // === Rule 2: dialog add lands immediately after the anchor leaf ==============================

    test('live apply mode (default) adds immediately and updates expression and title live', async () => {
        const events: { type: string; expression?: string; changes?: CalculatedColumnChanges }[] = [];
        const api = createGrid('calculated-live-preview-add', {
            rowData: [{ id: 'r1', age: 23 }],
            columnDefs: [{ field: 'age' }],
            onCalculatedColumnCreated: (event) => events.push({ type: event.type, expression: event.expression }),
            onCalculatedColumnChanged: (event) =>
                events.push({
                    type: event.type,
                    changes: event.changes,
                }),
        });
        const before = new Set(order(api));

        api.showColumnMenu('age');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());

        const added = order(api).filter((id) => !before.has(id));
        expect(added).toEqual(['calculated_1']);
        const visibleButtonLabels = Array.from(getCalculatedColumnDialog().querySelectorAll('button'))
            .filter(
                (button) =>
                    button.closest<HTMLElement>('.ag-calculated-column-actions')?.classList.contains('ag-hidden') !==
                    true
            )
            .map((button) => button.textContent?.trim());
        expect(visibleButtonLabels).toEqual(['Columns', 'Functions', 'Operators']);
        expect(api.getColumn('calculated_1')!.getColDef().calculatedExpression).toBe('');
        expect(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'calculated_1' })).toBe('');
        // `onCalculatedColumnCreated` is a public gridOptions callback, dispatched through the grid's
        // async global-listener queue (batched via a single `setTimeout(0)`, not delivered inline).
        await waitFor(() => expect(events).toEqual([{ type: 'calculatedColumnCreated', expression: '' }]));

        setTitle('Double Age');
        setExpression('[Age] * 2');
        await waitFor(() => expect(api.getColumn('calculated_1')!.getColDef().calculatedExpression).toBe('[age] * 2'));

        expect(api.getColumn('calculated_1')!.getColDef().headerName).toBe('Double Age');
        expect(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'calculated_1' })).toBe(46);
        await waitFor(() => expect(events).toHaveLength(2));
        // a duplicate from a later live-apply frame would land within this window
        await nextAnimationFrame();
        await asyncSetTimeout(0);
        expect(events).toEqual([
            { type: 'calculatedColumnCreated', expression: '' },
            {
                type: 'calculatedColumnChanged',
                changes: {
                    headerName: { oldValue: 'Untitled', newValue: 'Double Age' },
                    calculatedExpression: { oldValue: '', newValue: '[age] * 2' },
                },
            },
        ]);
    });

    test('live apply mode commits invalid expressions while showing built-in validation feedback', async () => {
        const api = createGrid('calculated-live-preview-invalid-expression', {
            rowData: [{ id: 'r1', age: 23 }],
            columnDefs: [{ field: 'age' }],
        });

        api.showColumnMenu('age');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());

        setExpression('[Age] +');
        await waitFor(() => expect(api.getColumn('calculated_1')!.getColDef().calculatedExpression).toBe('[age] +'));

        const input = getExpressionInput();
        expect(input.classList.contains('invalid')).toBe(true);
        expect(input.getAttribute('aria-invalid')).toBe('true');
        expect(input.validationMessage).toContain("Missing operand for '+'");
        expect(api.getCellValue({ rowNode: api.getDisplayedRowAtIndex(0)!, colKey: 'calculated_1' })).toBe('#PARSE!');
    });

    test('dialog add lands immediately after the anchor leaf column', async () => {
        const api = createGrid('dialog-after-anchor', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const id = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', id, 'cost']);
        await new GridColumns(api, 'dialog add lands immediately after the anchor leaf column').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── calculated_1 "Untitled" width:200 ƒ
            └── cost "Cost" width:200
        `);
    });

    test('dialog add preserves runtime unpinned state from an initially pinned colDef', async () => {
        const api = createGrid('calculated-dialog-preserves-unpinned-state', {
            rowData: [{ id: 'r1', athlete: 'Michael Phelps', age: 23 }],
            columnDefs: [{ field: 'athlete', pinned: 'left' }, { field: 'age' }],
        });

        await new GridColumns(api, 'dialog add preserves unpinned state setup').checkColumns(`
            LEFT
            └── athlete "Athlete" width:200
            CENTER
            └── age "Age" width:200
        `);

        api.setColumnsPinned(['athlete'], null);
        await asyncSetTimeout(0);

        await new GridColumns(api, 'dialog add preserves unpinned state after unpin').checkColumns(`
            CENTER
            ├── athlete "Athlete" width:200
            └── age "Age" width:200
        `);

        api.showColumnMenu('age');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());

        setExpression('[Age] * 2');
        clickDialogButton('Apply');
        await nextAnimationFrame();
        await nextAnimationFrame();

        await new GridColumns(api, 'dialog add preserves unpinned state after calculated column add').checkColumns(`
            CENTER
            ├── athlete "Athlete" width:200
            ├── age "Age" width:200
            └── calculated_1 "Untitled" width:200 ƒ
        `);
        await new GridRows(api, 'dialog add preserves unpinned state - rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 athlete:"Michael Phelps" age:23 calculated_1:46
        `);
    });

    test('dialog add preserves a runtime sort that diverged from the colDef sort', async () => {
        const api = createGrid('calculated-dialog-preserves-sort', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a', sort: 'asc' }, { field: 'b' }],
        });

        api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
        await asyncSetTimeout(0);
        expect(api.getColumn('a')!.getSort()).toBe('desc');

        const calc = await addViaDialog(api, 'b', '[a] + [b]');

        // Adding a calc col must not reset 'a' back to its colDef sort ('asc').
        expect(api.getColumn('a')!.getSort()).toBe('desc');
        expect(order(api)).toEqual(['a', 'b', calc]);
        await new GridColumns(api, 'preserved runtime sort after calc add').checkColumns(`
            CENTER
            ├── a "A" width:200 sort:desc
            ├── b "B" width:200
            └── calculated_1 "Untitled" width:200 ƒ
        `);
        await new GridRows(api, 'preserved runtime sort after calc add - rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 a:1 b:2 calculated_1:3
        `);
    });

    test('dialog add preserves a runtime column width that diverged from the colDef width', async () => {
        const api = createGrid('calculated-dialog-preserves-width', {
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a', width: 150 }, { field: 'b' }],
        });

        api.applyColumnState({ state: [{ colId: 'a', width: 250 }] });
        await asyncSetTimeout(0);
        expect(api.getColumn('a')!.getActualWidth()).toBe(250);

        const calc = await addViaDialog(api, 'b', '[a] + [b]');

        expect(api.getColumn('a')!.getActualWidth()).toBe(250);
        expect(order(api)).toEqual(['a', 'b', calc]);
        await new GridColumns(api, 'preserved runtime width after calc add').checkColumns(`
            CENTER
            ├── a "A" width:250
            ├── b "B" width:200
            └── calculated_1 "Untitled" width:200 ƒ
        `);
        await new GridRows(api, 'preserved runtime width after calc add - rows').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 a:1 b:2 calculated_1:3
        `);
    });

    test('two calc cols from the same anchor stack newest-first (tree + display agree)', async () => {
        const api = createGrid('dialog-same-anchor', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const first = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        const second = await addViaDialog(api, 'revenue', '[Revenue] * [Cost]');

        // Each insert lands immediately after the anchor, so the newest sits closest to it.
        expect(order(api)).toEqual(['revenue', second, first, 'cost']);
    });

    test('dialog add lands after the anchor leaf column when maintainColumnOrder is enabled', async () => {
        const api = createGrid('dialog-after-anchor-maintain-order', {
            maintainColumnOrder: true,
            rowData: [{ id: 'r1', athlete: 'A', age: 23, country: 'US', total: 3 }],
            columnDefs: [
                { field: 'athlete', colId: 'athlete', headerName: 'Athlete' },
                { field: 'age', colId: 'age', headerName: 'Age' },
                { field: 'country', colId: 'country', headerName: 'Country' },
                { field: 'total', colId: 'total', headerName: 'Total' },
            ],
        });

        const id = await addViaDialog(api, 'athlete', '[Age] + [Total]');
        expect(order(api)).toEqual(['athlete', id, 'age', 'country', 'total']);
    });

    test('dialog add lands inside the group, after a grouped anchor leaf', async () => {
        const api = createGrid('dialog-after-anchor-group', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                {
                    groupId: 'money',
                    children: [
                        { field: 'revenue', headerName: 'Revenue' },
                        { field: 'cost', headerName: 'Cost' },
                    ],
                } as ColGroupDef,
            ],
        });
        const id = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', id, 'cost']);
        const group = api
            .getColumnDefs()!
            .find((def): def is ColGroupDef => 'groupId' in def && def.groupId === 'money')!;
        expect(group.children.map((c) => ('children' in c ? c.groupId : c.colId))).toEqual(['revenue', id, 'cost']);
        await new GridColumns(api, 'dialog add lands inside the group, after a grouped anchor leaf').checkColumns(`
            CENTER
            └─┬ GROUP
              ├── revenue "Revenue" width:200
              ├── calculated_1 "Untitled" width:200 ƒ
              └── cost "Cost" width:200
        `);
    });

    test('dialog add inherits open columnGroupShow from the anchor leaf column', async () => {
        const api = createGrid('dialog-after-anchor-group-show-open', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3, forecast: 4 }],
            columnDefs: [
                {
                    groupId: 'money',
                    openByDefault: true,
                    children: [
                        { field: 'revenue', headerName: 'Revenue', columnGroupShow: 'open' },
                        { field: 'forecast', headerName: 'Forecast', columnGroupShow: 'closed' },
                        { field: 'cost', headerName: 'Cost' },
                    ],
                } as ColGroupDef,
            ],
        });
        const openId = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        const group = api
            .getColumnDefs()!
            .find((def): def is ColGroupDef => 'groupId' in def && def.groupId === 'money')!;
        const openCalculatedColDef = group.children.find(
            (def): def is ColDef => !('children' in def) && def.colId === openId
        );

        expect(openCalculatedColDef?.columnGroupShow).toBe('open');
    });

    test('dialog add preserves expanded state for generated-id column groups', async () => {
        const api = createGrid('dialog-after-open-anchor-preserves-generated-group-expanded-state', {
            rowData: [{ id: 'r1', product: 'Panel', revenue: 10, cost: 3, forecast: 4 }],
            columnDefs: [
                {
                    headerName: 'Money',
                    children: [
                        { field: 'product', headerName: 'Product' },
                        { field: 'revenue', headerName: 'Revenue', columnGroupShow: 'open' },
                        { field: 'forecast', headerName: 'Forecast', columnGroupShow: 'closed' },
                        { field: 'cost', headerName: 'Cost' },
                    ],
                } as ColGroupDef,
            ],
        });
        const groupId = api.getColumnGroupState()[0].groupId;

        expect(api.getAllDisplayedColumns().map((column) => column.getColId())).toEqual([
            'product',
            'forecast',
            'cost',
        ]);

        api.setColumnGroupState([{ groupId, open: true }]);
        expect(api.getColumnGroupState()[0].open).toBe(true);
        expect(api.getAllDisplayedColumns().map((column) => column.getColId())).toEqual(['product', 'revenue', 'cost']);

        const openId = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');

        expect(api.getColumnGroupState()[0].open).toBe(true);
        expect(api.getAllDisplayedColumns().map((column) => column.getColId())).toEqual([
            'product',
            'revenue',
            openId,
            'cost',
        ]);
    });

    test('dialog add inherits closed columnGroupShow from the anchor leaf column', async () => {
        const api = createGrid('dialog-after-anchor-group-show-closed', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3, forecast: 4 }],
            columnDefs: [
                {
                    groupId: 'money',
                    children: [
                        { field: 'revenue', headerName: 'Revenue', columnGroupShow: 'open' },
                        { field: 'forecast', headerName: 'Forecast', columnGroupShow: 'closed' },
                        { field: 'cost', headerName: 'Cost' },
                    ],
                } as ColGroupDef,
            ],
        });
        const closedId = await addViaDialog(api, 'forecast', '[Forecast] - [Cost]');
        const group = api
            .getColumnDefs()!
            .find((def): def is ColGroupDef => 'groupId' in def && def.groupId === 'money')!;
        const closedCalculatedColDef = group.children.find(
            (def): def is ColDef => !('children' in def) && def.colId === closedId
        );

        expect(closedCalculatedColDef?.columnGroupShow).toBe('closed');
    });

    test('removing an anchor preserves the user reorder and keeps the dependent in place', async () => {
        const api = createGrid('reorder-then-remove-anchor', {
            rowData: [{ id: 'r1', a: 1, b: 2, c: 3 }],
            columnDefs: [
                { field: 'a', headerName: 'A' },
                { field: 'b', headerName: 'B' },
                { field: 'c', headerName: 'C' },
            ],
        });
        const first = await addViaDialog(api, 'a', '[A] + [B]');
        const second = await addViaDialog(api, first, '[A] + [B]');
        expect(order(api)).toEqual(['a', first, second, 'b', 'c']);

        api.moveColumns(['c'], 0);
        expect(order(api)).toEqual(['c', 'a', first, second, 'b']);

        await removeViaMenu(api, first);
        await waitFor(() => expect(order(api)).toEqual(['c', 'a', second, 'b']));
        await new GridColumns(api, 'removing an anchor preserves the user reorder and keeps the dependent in place')
            .checkColumns(`
                CENTER
                ├── c "C" width:200
                ├── a "A" width:200
                ├── calculated_2 "Untitled" width:200 ƒ
                └── b "B" width:200
            `);
    });

    test('dialog add anchored on another calculated column chains after it', async () => {
        const api = createGrid('dialog-chain', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const first = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', first, 'cost']);
        const second = await addViaDialog(api, first, '[Revenue] - [Cost]');
        // second is anchored on the first calc col, so it sits between first and cost.
        expect(order(api)).toEqual(['revenue', first, second, 'cost']);
        await new GridColumns(api, 'dialog add anchored on another calculated column chains after it').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── calculated_1 "Untitled" width:200 ƒ
            ├── calculated_2 "Untitled" width:200 ƒ
            └── cost "Cost" width:200
        `);
    });

    test('dialog add anchored on a moved calculated column keeps the calculated column chain in place', async () => {
        const api = createGrid('dialog-chain-after-anchor-move', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const first = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', first, 'cost']);

        api.moveColumns(['revenue'], 1);
        await waitFor(() => expect(order(api)).toEqual([first, 'revenue', 'cost']));

        const second = await addViaDialog(api, first, '[Revenue] - [Cost]');
        // `second` chains after `first` (its anchor), and the user's move of `revenue` is preserved.
        expect(order(api)).toEqual([first, second, 'revenue', 'cost']);
        await new GridColumns(api, 'chain after anchor move').checkColumns(`
            CENTER
            ├── calculated_1 "Untitled" width:200 ƒ
            ├── calculated_2 "Untitled" width:200 ƒ
            ├── revenue "Revenue" width:200
            └── cost "Cost" width:200
        `);
    });

    test('two dialog adds on the same anchor: later add sits between the anchor and the earlier add', async () => {
        const api = createGrid('dialog-same-anchor', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const first = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', first, 'cost']);
        const second = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        // Both anchored on `revenue`; each new add seats immediately after the anchor, so same-anchor
        // adds stack newest-first — the later add sits between the anchor and the earlier add.
        expect(order(api)).toEqual(['revenue', second, first, 'cost']);
        await new GridColumns(
            api,
            'two dialog adds on the same anchor: later add sits between the anchor and the earlier add'
        ).checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── calculated_2 "Untitled" width:200 ƒ
            ├── calculated_1 "Untitled" width:200 ƒ
            └── cost "Cost" width:200
        `);
    });

    // === Rule 3: generated visible column anchors use visible order =============================

    test('dialog add anchored on the auto-group column lands after the visible anchor', async () => {
        const api = createGrid('dialog-autogroup-anchor', {
            rowData: [
                { id: 'r1', region: 'EMEA', revenue: 10, cost: 3 },
                { id: 'r2', region: 'APAC', revenue: 20, cost: 8 },
            ],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        // `getAllGridColumns` includes the hidden rowGroup `region` col.
        await waitFor(() => expect(order(api)).toEqual(['ag-Grid-AutoColumn', 'region', 'revenue', 'cost']));
        const id = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        // The auto-group col isn't a leaf in the column tree, so the calc col is re-seated after it
        // in display order (via the anchor pass) rather than falling to the end.
        expect(order(api)).toEqual(['ag-Grid-AutoColumn', id, 'region', 'revenue', 'cost']);
        await new GridColumns(api, 'calc after auto-group anchor').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── calculated_1 "Untitled" width:200 ƒ
            ├── revenue "Revenue" width:200 aggFunc:sum
            └── cost "Cost" width:200 aggFunc:sum
        `);
    });

    test('repeated dialog adds from the auto-group column stay next to the visible anchor', async () => {
        const api = createGrid('dialog-autogroup-anchor-repeat', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));

        const first = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const second = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        // Same anchor → newest-first: each new add seats immediately after the auto-group col.
        expect(order(api)).toEqual(['ag-Grid-AutoColumn', second, first, 'region', 'revenue', 'cost']);
        await new GridColumns(api, 'repeated calc adds from auto-group anchor').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── calculated_2 "Untitled" width:200 ƒ
            ├── calculated_1 "Untitled" width:200 ƒ
            ├── revenue "Revenue" width:200 aggFunc:sum
            └── cost "Cost" width:200 aggFunc:sum
        `);
    });

    test('a column added from the auto group column stays next to it after a columnTypes change', async () => {
        const api = createGrid('dialog-autogroup-anchor-column-types', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const first = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const second = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const expected = ['ag-Grid-AutoColumn', second, first, 'region', 'revenue', 'cost'];
        expect(order(api)).toEqual(expected);

        api.setGridOption('columnTypes', { someType: { width: 99 } });

        await waitFor(() => expect(order(api)).toEqual(expected));
    });

    test('a column added from a column added from the auto group column stays next to it after a columnTypes change, whatever order a column state restore stored them in', async () => {
        const api = createGrid('dialog-autogroup-anchor-chain-column-types', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const a = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const b = await addViaDialog(api, a, '[Revenue] - [Cost]');
        const expected = order(api);
        expect(expected.indexOf(a)).toBe(expected.indexOf('ag-Grid-AutoColumn') + 1);
        expect(expected.indexOf(b)).toBe(expected.indexOf(a) + 1);

        api.setGridOption('columnTypes', { someType: { width: 99 } });
        await nextAnimationFrame();

        expect(order(api)).toEqual(expected);

        // A column state restore stores the calculated columns in the state's order.
        const storedOrders = [
            { stored: 'b, a', state: [{ colId: b }, { colId: a }], width: 100 },
            { stored: 'a, b', state: [{ colId: a }, { colId: b }], width: 101 },
        ];
        for (const { stored, state, width } of storedOrders) {
            api.resetColumnState();
            api.applyColumnState({ state });
            api.setGridOption('columnTypes', { someType: { width } });
            await nextAnimationFrame();

            expect({ stored, order: order(api) }).toEqual({ stored, order: expected });
        }
    });

    test('columns added from the auto group column are put back next to it by a column state restore after a reset', async () => {
        const api = createGrid('dialog-autogroup-anchor-restore-after-reset', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const x1 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const x2 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const x3 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const expected = ['ag-Grid-AutoColumn', x3, x2, x1, 'region', 'revenue', 'cost'];
        expect(order(api)).toEqual(expected);

        const storedOrders = [
            { stored: 'x3, x2, x1', state: [x3, x2, x1].map((colId) => ({ colId })), width: 99 },
            { stored: 'x1, x2, x3', state: [x1, x2, x3].map((colId) => ({ colId })), width: 100 },
        ];
        for (const { stored, state, width } of storedOrders) {
            api.resetColumnState();
            api.applyColumnState({ state });
            api.setGridOption('columnTypes', { someType: { width } });
            await nextAnimationFrame();

            expect({ stored, order: order(api) }).toEqual({ stored, order: expected });
        }
    });

    test('a chain of calculated columns put back together by a column state restore stays together with maintainColumnOrder', async () => {
        const api = createGrid('dialog-autogroup-chain-restore-maintain-order', {
            maintainColumnOrder: true,
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const x1 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const x2 = await addViaDialog(api, x1, '[Revenue] - [Cost]');
        const expected = ['ag-Grid-AutoColumn', x1, x2, 'region', 'revenue', 'cost'];
        expect(order(api)).toEqual(expected);

        api.resetColumnState();
        api.applyColumnState({ state: [{ colId: x1 }, { colId: x2 }] });
        api.setGridOption('columnTypes', { someType: { width: 99 } });
        await nextAnimationFrame();

        expect(order(api)).toEqual(expected);
    });

    test('a column put back by a column state restore before its source follows that source when a later restore puts the source back, though the source of that source is gone', async () => {
        const api = createGrid('restore-source-after-dependent', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region' },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        api.setRowGroupColumns(['region']);
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const source = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const sibling = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] + [Cost]');
        const dependent = await addViaDialog(api, source, '[Revenue] * [Cost]');

        // the reset ungroups too, so the auto group column all three started from is gone
        api.resetColumnState();
        expect({ step: 'reset', order: order(api) }).toEqual({ step: 'reset', order: ['region', 'revenue', 'cost'] });
        api.applyColumnState({ state: [{ colId: dependent }] });
        expect({ step: 'dependent back', order: order(api) }).toEqual({
            step: 'dependent back',
            order: ['region', 'revenue', 'cost', dependent],
        });
        api.applyColumnState({ state: [{ colId: source }, { colId: sibling }] });

        expect({ step: 'source back', order: order(api) }).toEqual({
            step: 'source back',
            order: ['region', 'revenue', 'cost', source, dependent, sibling],
        });
    });

    test('a column added in pivot mode sits nearer the auto group column than an older column added from it, once a column state restore has put the older one back last and pivot mode is left', async () => {
        const api = createGrid('pivot-added-nearest-after-restore', {
            calculatedColumns: { applyMode: 'deferred' },
            rowData: [{ id: 'r1', region: 'EMEA', country: 'UK', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'country', pivot: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const older = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        // opened before pivot mode, which offers no add, and applied in it
        api.showColumnMenu('ag-Grid-AutoColumn');
        await clickMenuOption('Create Calculated Column');
        await waitFor(() => getCalculatedColumnDialog());
        setExpression('[Revenue] + [Cost]');
        // ungrouped, so the order kept for leaving pivot mode has no auto group column
        api.setRowGroupColumns([]);
        api.applyColumnState({ state: [{ colId: 'revenue', sort: 'asc' }] });
        api.setGridOption('pivotMode', true);
        api.setRowGroupColumns(['region']);
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(2));
        clickDialogButton('Apply');
        const newer = await waitFor(() => {
            const added = api
                .getColumnState()
                .map((state) => state.colId)
                .filter((colId) => colId.startsWith('calculated_') && colId !== older);
            expect(added).toHaveLength(1);
            return added[0];
        });

        api.resetColumnState();
        api.applyColumnState({ state: [{ colId: newer }] });
        api.applyColumnState({ state: [{ colId: older }] });
        api.setGridOption('pivotMode', false);

        await waitFor(() =>
            expect(order(api)).toEqual(['ag-Grid-AutoColumn', newer, older, 'region', 'country', 'revenue', 'cost'])
        );
    });

    test('columns added from an auto group column keep their places when row grouping is cleared and set again', async () => {
        for (const maintainColumnOrder of [false, true]) {
            gridsManager.reset();
            const api = createGrid(`dialog-multi-autogroup-regroup-${maintainColumnOrder}`, {
                groupDisplayType: 'multipleColumns',
                maintainColumnOrder,
                rowData: [{ id: 'r1', region: 'EMEA', country: 'UK', revenue: 10, cost: 3 }],
                columnDefs: [
                    { field: 'region', rowGroup: true, hide: true },
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                    { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
                ],
            });
            const regionAuto = 'ag-Grid-AutoColumn-region';
            const countryAuto = 'ag-Grid-AutoColumn-country';
            await waitFor(() => expect(order(api)).toEqual(expect.arrayContaining([regionAuto, countryAuto])));

            const x1 = await addViaDialog(api, regionAuto, '[Revenue] - [Cost]');
            const x2 = await addViaDialog(api, x1, '[Revenue] - [Cost]');
            const expected = [regionAuto, x1, x2, countryAuto, 'region', 'country', 'revenue', 'cost'];
            expect({ maintainColumnOrder, order: order(api) }).toEqual({ maintainColumnOrder, order: expected });

            api.setRowGroupColumns([]);
            await waitFor(() => expect(order(api).some((id) => id.startsWith('ag-Grid-AutoColumn'))).toBe(false));
            api.setRowGroupColumns(['region', 'country']);
            await waitFor(() => expect(order(api)).toEqual(expect.arrayContaining([regionAuto, countryAuto])));

            expect({ maintainColumnOrder, order: order(api) }).toEqual({ maintainColumnOrder, order: expected });
        }
    });

    test('a column the user moved to the end stays last when row grouping is cleared and set again', async () => {
        for (const groupDisplayType of ['singleColumn', 'multipleColumns'] as const) {
            gridsManager.reset();
            const multiple = groupDisplayType === 'multipleColumns';
            const countryDefs: ColDef[] = multiple ? [{ field: 'country', rowGroup: true, hide: true }] : [];
            const api = createGrid(`dialog-autogroup-moved-last-regroup-${groupDisplayType}`, {
                groupDisplayType,
                rowData: [{ id: 'r1', region: 'EMEA', country: 'UK', revenue: 10, cost: 3 }],
                columnDefs: [
                    { field: 'region', rowGroup: true, hide: true },
                    ...countryDefs,
                    { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                    { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
                ],
            });
            const anchor = multiple ? 'ag-Grid-AutoColumn-region' : 'ag-Grid-AutoColumn';
            await waitFor(() => expect(order(api)).toContain(anchor));

            const x1 = await addViaDialog(api, anchor, '[Revenue] - [Cost]');
            api.moveColumns([x1], order(api).length - 1);
            expect({ groupDisplayType, last: order(api).at(-1) }).toEqual({ groupDisplayType, last: x1 });

            api.setRowGroupColumns([]);
            await waitFor(() => expect(order(api).some((id) => id.startsWith('ag-Grid-AutoColumn'))).toBe(false));
            api.setRowGroupColumns(multiple ? ['region', 'country'] : ['region']);
            await waitFor(() => expect(order(api)).toContain(anchor));

            expect({ groupDisplayType, last: order(api).at(-1) }).toEqual({ groupDisplayType, last: x1 });
        }
    });

    test('a chain of columns keeps its first link next to the auto group column and its moved last link at the end when row grouping is cleared and set again', async () => {
        const api = createGrid('dialog-autogroup-chain-moved-last-regroup', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const x1 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const x2 = await addViaDialog(api, x1, '[Revenue] - [Cost]');
        api.moveColumns([x2], order(api).length - 1);
        expect(order(api).at(-1)).toBe(x2);

        api.setRowGroupColumns([]);
        await waitFor(() => expect(order(api)).not.toContain('ag-Grid-AutoColumn'));
        api.setRowGroupColumns(['region']);
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));

        const regrouped = order(api);
        expect({ x1Index: regrouped.indexOf(x1), last: regrouped.at(-1) }).toEqual({
            x1Index: regrouped.indexOf('ag-Grid-AutoColumn') + 1,
            last: x2,
        });
    });

    test('a column placed last by a column state with applyOrder stays last when row grouping is cleared and set again', async () => {
        const api = createGrid('dialog-autogroup-apply-order-last-regroup', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const x1 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        const others = order(api).filter((id) => id !== x1);
        api.applyColumnState({ state: [...others, x1].map((colId) => ({ colId })), applyOrder: true });
        expect(order(api).at(-1)).toBe(x1);

        api.setRowGroupColumns([]);
        await waitFor(() => expect(order(api)).not.toContain('ag-Grid-AutoColumn'));
        api.setRowGroupColumns(['region']);
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));

        expect(order(api).at(-1)).toBe(x1);
    });

    test('a columnTypes change without maintainColumnOrder keeps a calculated column where the user moved it', async () => {
        const api = createGrid('dialog-autogroup-moved-last-column-types', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnTypes: { someType: {} },
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum', type: 'someType' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const x1 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        api.moveColumns([x1], order(api).indexOf('revenue'));
        const moved = order(api);
        expect(moved).toEqual(['ag-Grid-AutoColumn', 'region', 'revenue', x1, 'cost']);

        api.setGridOption('columnTypes', { someType: { width: 99 } });
        await nextAnimationFrame();

        expect({ order: order(api), costWidth: api.getColumn('cost')!.getActualWidth() }).toEqual({
            order: moved,
            costWidth: 99,
        });
    });

    test('a column the user moved is put back next to its source by a column state restore after resetColumnState, and a column added from a neighbour lands beside it', async () => {
        const api = createGrid('moved-column-state-restore-after-reset', {
            rowData: [{ id: 'r1', a: 1, b: 2, c: 3 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
        });
        const x1 = await addViaDialog(api, 'a', '[a] + 1');
        api.moveColumns([x1], 3);
        expect(order(api)).toEqual(['a', 'b', 'c', x1]);
        const saved = api.getColumnState();

        api.resetColumnState();
        api.applyColumnState({ state: saved });
        expect(order(api)).toEqual(['a', x1, 'b', 'c']);

        const x2 = await addViaDialog(api, 'b', '[a] + 2');
        expect(order(api)).toEqual(['a', x1, 'b', x2, 'c']);
    });

    test('a column added from one of several auto group columns stays next to it after a columnTypes change', async () => {
        const api = createGrid('dialog-multi-autogroup-anchor-column-types', {
            groupDisplayType: 'multipleColumns',
            rowData: [{ id: 'r1', region: 'EMEA', country: 'UK', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'country', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        const firstAuto = 'ag-Grid-AutoColumn-region';
        const secondAuto = 'ag-Grid-AutoColumn-country';
        await waitFor(() => expect(order(api)).toEqual(expect.arrayContaining([firstAuto, secondAuto])));

        const added = await addViaDialog(api, firstAuto, '[Revenue] - [Cost]');
        const expected = order(api);
        expect(expected.indexOf(added)).toBe(expected.indexOf(firstAuto) + 1);
        expect(expected.indexOf(secondAuto)).toBeGreaterThan(expected.indexOf(added));

        api.setGridOption('columnTypes', { someType: { width: 99 } });
        await nextAnimationFrame();

        expect(order(api)).toEqual(expected);
    });

    test('a column added from the auto group column keeps its place across rebuilds while the auto group column is gone', async () => {
        const api = createGrid('dialog-autogroup-anchor-group-column-gone', {
            rowData: [{ id: 'r1', g: 'EMEA', revenue: 10, cost: 3 }],
            columnTypes: { t: { rowGroup: true } },
            columnDefs: [
                { field: 'g', type: 't', hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const added = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');

        api.setGridOption('columnTypes', { t: { rowGroup: false } });
        await waitFor(() => expect(order(api)).not.toContain('ag-Grid-AutoColumn'));
        const goneOrder = order(api);
        expect(goneOrder).toContain(added);

        api.setGridOption('columnTypes', { t: { rowGroup: false, width: 98 } });
        await nextAnimationFrame();
        expect(order(api)).toEqual(goneOrder);

        api.setGridOption('columnTypes', { t: { rowGroup: true } });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const regrouped = order(api);
        expect(regrouped.indexOf(added)).toBe(regrouped.indexOf('ag-Grid-AutoColumn') + 1);
    });

    const createUngroupedByTypesGrid = (id: string, maintainColumnOrder: boolean) =>
        createGrid(id, {
            maintainColumnOrder,
            rowData: [{ id: 'r1', g: 'EMEA', revenue: 10, cost: 3, z: 1 }],
            columnTypes: { t: { rowGroup: true } },
            columnDefs: [
                { field: 'g', type: 't', hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
                { field: 'z' },
            ],
        });

    test.each([false, true])(
        'a columnTypes change ungrouping and regrouping the source keeps a calculated column where the user moved it, maintainColumnOrder %s',
        async (maintainColumnOrder) => {
            const api = createUngroupedByTypesGrid(
                `dialog-autogroup-moved-middle-ungrouped-types-${maintainColumnOrder}`,
                maintainColumnOrder
            );
            await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
            const added = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
            const moved = ['ag-Grid-AutoColumn', 'g', 'revenue', added, 'cost', 'z'];
            api.moveColumns([added], moved.indexOf(added));
            expect(order(api)).toEqual(moved);

            api.setGridOption('columnTypes', { t: { rowGroup: false } });
            await waitFor(() => expect(order(api)).not.toContain('ag-Grid-AutoColumn'));
            api.setRowGroupColumns(['g']);
            await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));

            expect(order(api)).toEqual(moved);
        }
    );

    test('a columnTypes change ungrouping the source without maintainColumnOrder keeps a calculated column the user moved last where it was when grouping is set again', async () => {
        const api = createUngroupedByTypesGrid('dialog-autogroup-moved-last-ungrouped-types', false);
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const added = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        api.moveColumns([added], 5);
        expect(order(api)).toEqual(['ag-Grid-AutoColumn', 'g', 'revenue', 'cost', 'z', added]);

        api.setGridOption('columnTypes', { t: { rowGroup: false } });
        await waitFor(() => expect(order(api)).not.toContain('ag-Grid-AutoColumn'));
        api.setRowGroupColumns(['g']);
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));

        expect(order(api)).toEqual(['ag-Grid-AutoColumn', 'g', 'revenue', 'cost', 'z', added]);
    });

    test('a column the user moved to the end stays last through pivot mode on and off, and when row grouping is then cleared and set again', async () => {
        const api = createGrid('dialog-autogroup-moved-last-pivot-mode', {
            rowData: [{ id: 'r1', region: 'EMEA', country: 'UK', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'country', pivot: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const x1 = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        api.moveColumns([x1], order(api).length - 1);
        expect({ step: 'moved', last: order(api).at(-1) }).toEqual({ step: 'moved', last: x1 });

        api.setGridOption('pivotMode', true);
        await waitFor(() => {
            expect({
                pivotMode: api.isPivotMode(),
                hasPivotResult: (api.getPivotResultColumns()?.length ?? 0) > 0,
            }).toEqual({
                pivotMode: true,
                hasPivotResult: true,
            });
        });
        api.setGridOption('pivotMode', false);
        await waitFor(() => expect(order(api)).toContain(x1));
        expect({ step: 'pivot mode off', last: order(api).at(-1) }).toEqual({ step: 'pivot mode off', last: x1 });

        api.setRowGroupColumns([]);
        await waitFor(() => expect(order(api)).not.toContain('ag-Grid-AutoColumn'));
        api.setRowGroupColumns(['region']);
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        expect({ step: 'regrouped', last: order(api).at(-1) }).toEqual({ step: 'regrouped', last: x1 });
    });

    test('columns added from a leaf, from no column and from the auto group column keep their places after a columnTypes change', async () => {
        const api = createGrid('dialog-mixed-anchors-column-types', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
            initialState: {
                userColumns: [
                    {
                        colId: 'unanchored',
                        created: true,
                        parentGroupId: null,
                        properties: [{ property: 'calculatedExpression', value: '[revenue] + [cost]' }],
                    },
                ],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(expect.arrayContaining(['ag-Grid-AutoColumn', 'unanchored'])));

        const fromLeaf = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        const fromAuto = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] * [Cost]');
        const placed = order(api);
        expect(placed.indexOf(fromAuto)).toBe(placed.indexOf('ag-Grid-AutoColumn') + 1);
        expect(placed.indexOf(fromLeaf)).toBe(placed.indexOf('revenue') + 1);

        api.setGridOption('columnTypes', { someType: { width: 99 } });
        await nextAnimationFrame();

        expect(order(api)).toEqual(placed);
    });

    test('a column added from the auto group column leaves the pivot result columns as they are after a columnTypes change', async () => {
        const api = createGrid('dialog-autogroup-anchor-pivot-column-types', {
            enableStrictPivotColumnOrder: true,
            columnTypes: { someType: {} },
            rowData: [
                { id: 'r1', country: 'US', year: 2020, revenue: 10, cost: 3 },
                { id: 'r2', country: 'UK', year: 2020, revenue: 20, cost: 5 },
                { id: 'r3', country: 'US', year: 2021, revenue: 15, cost: 4 },
            ],
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true },
                { field: 'revenue', aggFunc: 'sum' },
                { field: 'cost', aggFunc: 'sum', type: 'someType' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));
        const added = await addViaDialog(api, 'ag-Grid-AutoColumn', '[revenue] - [cost]');

        api.setGridOption('pivotMode', true);
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBeGreaterThan(0));
        const pivoted = api.getAllDisplayedColumns().map((col) => col.getColId());
        expect(pivoted).not.toContain(added);
        const pivotResultColumns = [...api.getPivotResultColumns()!];

        api.setGridOption('columnTypes', { someType: { width: 99 } });
        await nextAnimationFrame();

        expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(pivoted);
        const after = api.getPivotResultColumns()!;
        expect({
            costWidth: api.getColumn('cost')!.getActualWidth(),
            kept: after.map((col, i) => col === pivotResultColumns[i]),
        }).toEqual({ costWidth: 99, kept: pivotResultColumns.map(() => true) });
    });

    test('adding from a moved auto-group column preserves the moved auto-group position', async () => {
        const api = createGrid('dialog-autogroup-anchor-moved', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region', rowGroup: true, hide: true },
                { field: 'revenue', headerName: 'Revenue', aggFunc: 'sum' },
                { field: 'cost', headerName: 'Cost', aggFunc: 'sum' },
            ],
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-AutoColumn'));

        const first = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['ag-Grid-AutoColumn', first, 'region', 'revenue', 'cost']);

        api.moveColumns(['ag-Grid-AutoColumn'], 1);
        await waitFor(() => expect(order(api)).toEqual([first, 'ag-Grid-AutoColumn', 'region', 'revenue', 'cost']));

        const second = await addViaDialog(api, 'ag-Grid-AutoColumn', '[Revenue] - [Cost]');
        // `first` stays at its moved position (preserved); `second` seats after the moved auto col.
        expect(order(api)).toEqual([first, 'ag-Grid-AutoColumn', second, 'region', 'revenue', 'cost']);
        await new GridColumns(api, 'add from moved auto-group anchor').checkColumns(`
            CENTER
            ├── calculated_1 "Untitled" width:200 ƒ
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── calculated_2 "Untitled" width:200 ƒ
            ├── revenue "Revenue" width:200 aggFunc:sum
            └── cost "Cost" width:200 aggFunc:sum
        `);
    });

    test('a moved calc column survives a structural change (grouping) and a reorder of other columns', async () => {
        const api = createGrid('move-calc-then-structural-change', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3, qty: 2 }],
            columnDefs: [
                { field: 'region' },
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
                { field: 'qty' },
            ],
        });
        const calc = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['region', 'revenue', calc, 'cost', 'qty']);

        // User reorders: move the calc col to the end, and a normal col to the front.
        api.moveColumns([calc], 4);
        await waitFor(() => expect(order(api)).toEqual(['region', 'revenue', 'cost', 'qty', calc]));
        api.moveColumns(['qty'], 0);
        await waitFor(() => expect(order(api)).toEqual(['qty', 'region', 'revenue', 'cost', calc]));

        // Structural change: activate row grouping (auto-group col appears, region hides). The user's
        // reorder — calc col last, qty first — is preserved; the new auto col slots in at the head.
        api.applyColumnState({ state: [{ colId: 'region', rowGroup: true, hide: true }] });
        await waitFor(() =>
            expect(order(api)).toEqual(['ag-Grid-AutoColumn', 'qty', 'region', 'revenue', 'cost', calc])
        );
        await new GridColumns(api, 'moved calc col survives grouping + reorder').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── qty "Qty" width:200
            ├── revenue "Revenue" width:200
            ├── cost "Cost" width:200
            └── calculated_1 "Untitled" width:200 ƒ
        `);
    });

    test('a moved calc column with maintainColumnOrder survives a column definitions rebuild', async () => {
        const api = createGrid('move-calc-maintain-order', {
            maintainColumnOrder: true,
            rowData: [{ id: 'r1', revenue: 10, cost: 3, qty: 2 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
                { field: 'qty' },
            ],
        });
        const calc = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        api.moveColumns([calc], 3);
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'qty', calc]));

        // A rebuild from a defaultColDef change. With maintainColumnOrder the moved
        // calc col is preserved exactly like a normal column.
        api.setGridOption('defaultColDef', { resizable: false });
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'qty', calc]));
        await new GridColumns(api, 'moved calc col preserved with maintainColumnOrder').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200 !resizable
            ├── cost "Cost" width:200 !resizable
            ├── qty "Qty" width:200 !resizable
            └── calculated_1 "Untitled" width:200 ƒ !resizable
        `);
    });

    // === mid-list calc cols stay put (not at the end, never user-moved) ==========================

    test('a mid-list calc column stays in place across dynamic refreshes without being moved', async () => {
        const api = createGrid('mid-calc-dynamic-refresh', {
            rowData: [{ id: 'r1', a: 1, revenue: 10, cost: 3, b: 4 }],
            columnDefs: [
                { field: 'a' },
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
                { field: 'b' },
            ],
        });
        const calc = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['a', 'revenue', calc, 'cost', 'b']);

        // Dynamic refreshes that don't touch the calc col: sort one column, hide+show another.
        api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
        await waitFor(() => expect(api.getColumn('a')!.getSort()).toBe('asc'));
        api.setColumnsVisible(['b'], false);
        await waitFor(() => expect(api.getColumn('b')!.isVisible()).toBe(false));
        api.setColumnsVisible(['b'], true);
        // Gate on the re-show landing — the order below is unchanged throughout, so polling it would
        // resolve immediately and prove nothing about the refresh having run.
        await waitFor(() => expect(api.getColumn('b')!.isVisible()).toBe(true));
        // Stays exactly where its anchor placed it — mid-list, never at the end.
        expect(order(api)).toEqual(['a', 'revenue', calc, 'cost', 'b']);
        await new GridColumns(api, 'mid-list calc stays across dynamic refreshes').checkColumns(`
            CENTER
            ├── a "A" width:200 sort:asc
            ├── revenue "Revenue" width:200
            ├── calculated_1 "Untitled" width:200 ƒ
            ├── cost "Cost" width:200
            └── b "B" width:200
        `);
    });

    test('a mid-list calc column with maintainColumnOrder stays in place across a column definitions rebuild', async () => {
        const api = createGrid('mid-calc-maintain-order', {
            maintainColumnOrder: true,
            rowData: [{ id: 'r1', revenue: 10, cost: 3, qty: 2 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
                { field: 'qty' },
            ],
        });
        const calc = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', calc, 'cost', 'qty']);

        // A rebuild from a defaultColDef change; calc not moved → stays mid-list.
        api.setGridOption('defaultColDef', { resizable: false });
        // Gate on the defaultColDef change taking effect — the order is unchanged by it, so polling the
        // order would resolve before the columns were recreated.
        await waitFor(() => expect(api.getColumn('revenue')!.isResizable()).toBe(false));
        expect(order(api)).toEqual(['revenue', calc, 'cost', 'qty']);
        await new GridColumns(api, 'mid-list calc preserved with maintainColumnOrder').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200 !resizable
            ├── calculated_1 "Untitled" width:200 ƒ !resizable
            ├── cost "Cost" width:200 !resizable
            └── qty "Qty" width:200 !resizable
        `);
    });

    test('a mid-list calc column stays after its anchor when grouping is activated', async () => {
        const api = createGrid('mid-calc-grouping', {
            rowData: [{ id: 'r1', region: 'EMEA', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'region' },
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const calc = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['region', 'revenue', calc, 'cost']);

        // Activate grouping on region (auto col appears, region hides). The calc col is not moved and
        // stays right after its `revenue` anchor.
        api.applyColumnState({ state: [{ colId: 'region', rowGroup: true, hide: true }] });
        await waitFor(() => expect(order(api)).toEqual(['ag-Grid-AutoColumn', 'region', 'revenue', calc, 'cost']));
        await new GridColumns(api, 'mid-list calc stays after anchor on grouping').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── revenue "Revenue" width:200
            ├── calculated_1 "Untitled" width:200 ƒ
            └── cost "Cost" width:200
        `);
    });

    // === Rule 4: anchor removed — orphaned dependent keeps its displayed position ================

    test('removing the anchor calc col keeps its orphaned dependent in place', async () => {
        const api = createGrid('dialog-anchor-removed', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const first = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        const second = await addViaDialog(api, first, '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', first, second, 'cost']);

        await removeViaMenu(api, first);
        // Only `first` is removed; `second` lost its anchor but keeps its displayed slot (order
        // maintained) rather than jumping to the end.
        await waitFor(() => expect(order(api)).toEqual(['revenue', second, 'cost']));
        await new GridColumns(api, 'removing the anchor calc col keeps its orphaned dependent in place').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── calculated_2 "Untitled" width:200 ƒ
            └── cost "Cost" width:200
        `);
    });

    test('removing the anchor calc col keeps a mid-list dependent between its neighbours', async () => {
        const api = createGrid('dialog-anchor-removed-mid', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3, tax: 1 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { field: 'cost', headerName: 'Cost' },
                { field: 'tax', headerName: 'Tax' },
            ],
        });
        const first = await addViaDialog(api, 'revenue', '[Revenue] - [Cost]');
        const second = await addViaDialog(api, first, '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', first, second, 'cost', 'tax']);

        await removeViaMenu(api, first);
        // `second` is in the MIDDLE (cost + tax follow it) — it stays between revenue and cost, and the
        // trailing columns are untouched.
        await waitFor(() => expect(order(api)).toEqual(['revenue', second, 'cost', 'tax']));
        await new GridColumns(api, 'removing the anchor calc col keeps a mid-list dependent between its neighbours')
            .checkColumns(`
                CENTER
                ├── revenue "Revenue" width:200
                ├── calculated_2 "Untitled" width:200 ƒ
                ├── cost "Cost" width:200
                └── tax "Tax" width:200
            `);
    });

    test('removing a declared calc col keeps the column added from it in place, also when another column is added', async () => {
        const api = createGrid('dialog-anchor-static-removed', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue', headerName: 'Revenue' },
                { colId: 'profit', calculatedExpression: '[revenue] - [cost]', cellDataType: 'number' },
                { field: 'cost', headerName: 'Cost' },
            ],
        });
        const added = await addViaDialog(api, 'profit', '[Revenue] - [Cost]');
        expect(order(api)).toEqual(['revenue', 'profit', added, 'cost']);

        await removeViaMenu(api, 'profit');
        await waitFor(() => expect(order(api)).toEqual(['revenue', added, 'cost']));

        const next = await addViaDialog(api, 'revenue', '[Revenue] + 1');
        expect(order(api)).toEqual(['revenue', next, added, 'cost']);
    });

    // === removal preserves the order of the remaining columns ====================================

    test('removing a dynamic calc col leaves the remaining order intact', async () => {
        const api = createGrid('remove-dynamic', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [{ field: 'revenue' }, { field: 'cost' }],
        });
        addCalculatedColumnDef(api, {
            colId: 'profit',
            calculatedExpression: '[revenue] - [cost]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toContain('profit'));
        addCalculatedColumnDef(api, {
            colId: 'margin',
            calculatedExpression: '[profit] / [revenue]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'profit', 'margin']));

        removeColumnDef(api, 'profit');
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'margin']));
        await new GridColumns(api, 'removing a dynamic calc col leaves the remaining order intact').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            ├── cost "Cost" width:200
            └── margin width:200 ƒ
        `);
    });

    test('removing a static calc col (suppression) leaves the remaining order intact', async () => {
        const api = createGrid('remove-static', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [
                { field: 'revenue' },
                { colId: 'profit', calculatedExpression: '[revenue] - [cost]', cellDataType: 'number' },
                { field: 'cost' },
            ],
        });
        expect(order(api)).toEqual(['revenue', 'profit', 'cost']);
        removeColumnDef(api, 'profit');
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost']));
        await new GridColumns(api, 'removing a static calc col (suppression) leaves the remaining order intact')
            .checkColumns(`
                CENTER
                ├── revenue "Revenue" width:200
                └── cost "Cost" width:200
            `);
    });

    // === Rule 5 + 7: reset on setColumnDefs, persistence via getColumnDefs =======================

    test('updateGridOptions({ columnDefs }) clears dynamic calc cols', async () => {
        const baseDefs: ColDef[] = [{ field: 'revenue' }, { field: 'cost' }];
        const api = createGrid('reset-clears', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: baseDefs,
        });
        addCalculatedColumnDef(api, {
            colId: 'profit',
            calculatedExpression: '[revenue] - [cost]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'profit']));

        api.setGridOption('columnDefs', baseDefs.slice());
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost']));
        await new GridColumns(api, 'updateGridOptions({ columnDefs }) clears dynamic calc cols').checkColumns(`
            CENTER
            ├── revenue "Revenue" width:200
            └── cost "Cost" width:200
        `);
    });

    test('getColumnDefs persists a dynamic calc col at its position into a fresh grid', async () => {
        const api = createGrid('roundtrip', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [{ field: 'revenue' }, { field: 'cost' }],
        });
        addCalculatedColumnDef(api, {
            colId: 'profit',
            calculatedExpression: '[revenue] - [cost]',
            cellDataType: 'number',
        });
        await waitFor(() => expect(order(api)).toEqual(['revenue', 'cost', 'profit']));

        // Documented persistence pattern: read getColumnDefs() and seed a fresh grid with them.
        const persisted = api.getColumnDefs()!;
        const api2 = createGrid('roundtrip-restored', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: persisted,
        });
        await waitFor(() => expect(order(api2)).toEqual(['revenue', 'cost', 'profit']));
        await new GridColumns(api, 'getColumnDefs persists a dynamic calc col at its position into a fresh grid')
            .checkColumns(`
                CENTER
                ├── revenue "Revenue" width:200
                ├── cost "Cost" width:200
                └── profit width:200 ƒ
            `);
    });

    // === service columns stay leftmost regardless of calc-col adds ===============================

    test('rowNumbers column stays first when a calc col is appended', async () => {
        const api = createGrid('rownumbers-first', {
            rowData: [{ id: 'r1', revenue: 10, cost: 3 }],
            columnDefs: [{ field: 'revenue' }, { field: 'cost' }],
            rowNumbers: true,
        });
        await waitFor(() => expect(order(api)).toContain('ag-Grid-RowNumbersColumn'));
        addCalculatedColumnDef(api, {
            colId: 'profit',
            calculatedExpression: '[revenue] - [cost]',
            cellDataType: 'number',
        });
        await waitFor(() => {
            const cols = order(api);
            expect(cols[0]).toBe('ag-Grid-RowNumbersColumn');
            expect(cols[cols.length - 1]).toBe('profit');
        });
        await new GridColumns(api, 'rowNumbers column stays first when a calc col is appended').checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── revenue "Revenue" width:200
            ├── cost "Cost" width:200
            └── profit width:200 ƒ
        `);
    });
});
