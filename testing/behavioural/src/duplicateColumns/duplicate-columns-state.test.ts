import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, GridColumns, TestGridsManager } from 'ag-test-utils';
import { onTestFinished, vi } from 'vitest';

import type { ColDef, DuplicateUserColumnState, GridApi, GridOptions, UserColumnState } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    NumberEditorModule,
    RowDragModule,
    TextEditorModule,
    ValidationModule,
    enableDevValidations,
} from 'ag-grid-community';
import {
    CalculatedColumnsModule,
    DuplicateColumnsModule,
    FormulaModule,
    PivotModule,
    RowGroupingModule,
} from 'ag-grid-enterprise';

const gridsManager = new TestGridsManager({
    modules: [
        ClientSideRowModelModule,
        GridStateModule,
        NumberEditorModule,
        RowDragModule,
        TextEditorModule,
        CalculatedColumnsModule,
        DuplicateColumnsModule,
        FormulaModule,
        PivotModule,
        RowGroupingModule,
        ValidationModule,
    ],
});

const duplicate = (
    colId: string,
    sourceColId: string,
    parentGroupId: string | null = null
): DuplicateUserColumnState => ({
    colId,
    type: 'duplicate',
    created: true,
    sourceColId,
    parentGroupId,
});

const order = (api: GridApi): string[] => api.getAllGridColumns().map((col) => col.getColId());

const cellValue = (api: GridApi, colKey: string): unknown =>
    api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey });

const createGrid = (id: string, opts: Partial<GridOptions>): GridApi =>
    gridsManager.createGrid(id, {
        getRowId: (params) => params.data.id,
        rowData: [{ id: 'r1', a: 1, b: 2, c: 3 }],
        ...opts,
    });

describe('duplicate columns - restored from grid state', () => {
    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a duplicate restores right of its source, in its group, with its header and an editable name, whatever the source opt-in', async () => {
        const api = createGrid('dup-restore-group', {
            columnDefs: [{ groupId: 'g', headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'c' }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a', 'g')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b', 'c']));
        await new GridColumns(api, 'duplicate after its source in the group').checkColumns(`
            CENTER
            ├─┬ "G" GROUP
            │ ├── a "A" width:200
            │ ├── duplicate_1 "A" width:200
            │ └── b "B" width:200
            └── c "C" width:200
        `);
        expect(api.getColumn('duplicate_1')!.getColDef().headerNameEditable).toBe(true);
        expect(api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'duplicate_1' })).toBe(1);
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'a', 'g')]);
    });

    test('a duplicate starts without its source sort, grouping, pivot and row drag', async () => {
        // initialState, as setState would also clear the sort and grouping sections it is not given
        const api = createGrid('dup-restore-dropped', {
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
            columnDefs: [
                {
                    field: 'a',
                    sort: 'asc',
                    rowGroup: true,
                    enableRowGroup: true,
                    pivot: true,
                    enablePivot: true,
                    rowDrag: true,
                },
                { field: 'b', aggFunc: 'sum', valueIndex: 1 },
                { field: 'c', aggFunc: 'sum', valueIndex: 0 },
            ],
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        const copy = api.getColumn('duplicate_1')!;
        const colDef = copy.getColDef();
        expect({
            sort: copy.getSort() ?? null,
            rowGroup: copy.isRowGroupActive(),
            pivot: copy.isPivotActive(),
            sortable: copy.isSortable(),
            rowDrag: colDef.rowDrag ?? null,
        }).toEqual({ sort: null, rowGroup: false, pivot: false, sortable: true, rowDrag: null });
    });

    test('a copy of a value column starts without its Values order', async () => {
        const api = createGrid('dup-restore-value-index', {
            initialState: { userColumns: [duplicate('duplicate_1', 'b')] },
            columnDefs: [
                { field: 'a', aggFunc: 'sum', valueIndex: 1 },
                { field: 'b', aggFunc: 'sum', valueIndex: 0 },
                { field: 'c', aggFunc: 'sum', valueIndex: 2 },
            ],
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['b', 'a', 'c', 'duplicate_1']);
    });

    test('a copy keeps the aggregation and Values place the user gives it through a columnDefs update', async () => {
        const columnDefs = () => [{ field: 'a' }, { field: 'b', aggFunc: 'sum' }];
        const api = createGrid('dup-defs-keep-aggregation', {
            columnDefs: columnDefs(),
            initialState: { userColumns: [duplicate('duplicate_1', 'b')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        const aggregation = () => {
            const copy = api.getColumn('duplicate_1')!;
            return {
                copy: copy.isValueActive() ? copy.getAggFunc() : null,
                values: api.getValueColumns().map((col) => col.getColId()),
            };
        };
        const made = aggregation();
        api.setColumnAggFunc('duplicate_1', 'max');
        api.setGridOption('columnDefs', columnDefs());
        const changed = aggregation();
        api.removeValueColumns(['duplicate_1']);
        api.setGridOption('columnDefs', columnDefs());
        expect({ made, changed, removed: aggregation() }).toEqual({
            made: { copy: 'sum', values: ['b', 'duplicate_1'] },
            changed: { copy: 'max', values: ['b', 'duplicate_1'] },
            removed: { copy: null, values: ['b'] },
        });
    });

    test('a copy made before the rows arrive has no sort or aggregation in its definition once they arrive', async () => {
        // the rows infer the copy's data type, which merges its definition again
        const api = createGrid('dup-late-rows-definition', {
            rowData: undefined,
            defaultColDef: { sort: 'asc' },
            columnDefs: [{ field: 'a' }, { field: 'b', aggFunc: 'sum' }],
            initialState: { userColumns: [duplicate('duplicate_1', 'b')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        api.setGridOption('rowData', [{ id: 'r1', a: 1, b: 2 }]);
        await waitFor(() => expect(api.getColumn('duplicate_1')!.getColDef().cellDataType).toBe('number'));
        const { sort, aggFunc } = api.getColumn('duplicate_1')!.getColDef();
        expect({ sort, aggFunc }).toEqual({ sort: undefined, aggFunc: undefined });
    });

    test('resetColumnState removes duplicates, and applyColumnState naming one brings it back with its saved entry unchanged', async () => {
        const api = createGrid('dup-reset', {
            columnDefs: [{ groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        api.resetColumnState();
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1' }] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'a')]);
    });

    test.each([
        {
            name: 'another duplicate',
            source: 'duplicate_1',
            options: { columnDefs: [{ field: 'a' }, { field: 'b' }] },
            entries: [duplicate('duplicate_1', 'a'), duplicate('duplicate_2', 'duplicate_1')],
            order: ['a', 'duplicate_1', 'b', 'duplicate_2'],
        },
        {
            name: 'a declared calculated column',
            source: 'calc',
            options: {
                calculatedColumns: true,
                columnDefs: [{ field: 'a' }, { colId: 'calc', calculatedExpression: '[a] * 2' }, { field: 'b' }],
            },
            entries: [duplicate('duplicate_2', 'calc')],
            order: ['a', 'calc', 'duplicate_2', 'b'],
        },
        {
            name: 'a calculated column by its column type',
            source: 'calc',
            options: {
                calculatedColumns: true,
                columnTypes: { doubled: { calculatedExpression: '[a] * 2' } },
                columnDefs: [{ field: 'a' }, { colId: 'calc', type: 'doubled' }, { field: 'b' }],
            },
            entries: [duplicate('duplicate_2', 'calc')],
            order: ['a', 'calc', 'duplicate_2', 'b'],
        },
        {
            name: 'a created calculated column',
            source: 'calculated_1',
            options: { calculatedColumns: true, columnDefs: [{ field: 'a' }] },
            entries: [
                duplicate('duplicate_2', 'calculated_1'),
                {
                    colId: 'calculated_1',
                    type: 'calculated',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
                },
            ],
            order: ['a', 'duplicate_2', 'calculated_1'],
        },
        {
            name: 'a null calculatedExpression, calculated columns off',
            source: 'calc',
            options: {
                columnDefs: [
                    { field: 'a' },
                    // a plain JavaScript definition: the type forbids null
                    JSON.parse('{ "colId": "calc", "field": "c", "calculatedExpression": null }'),
                    { field: 'b' },
                ],
            },
            entries: [duplicate('duplicate_2', 'calc')],
            order: ['a', 'calc', 'duplicate_2', 'b'],
        },
        {
            name: 'a null calculatedExpression, calculated columns on',
            source: 'calc',
            options: {
                calculatedColumns: true,
                columnDefs: [
                    { field: 'a' },
                    JSON.parse('{ "colId": "calc", "calculatedExpression": null }'),
                    { field: 'b' },
                ],
            },
            entries: [duplicate('duplicate_2', 'calc')],
            order: ['a', 'calc', 'duplicate_2', 'b'],
        },
        {
            name: 'a group display column',
            source: 'grp',
            options: {
                groupDisplayType: 'custom',
                columnDefs: [
                    { field: 'a', rowGroup: true, hide: true },
                    { colId: 'grp', showRowGroup: 'a', cellRenderer: 'agGroupCellRenderer' },
                    { field: 'b' },
                ],
            },
            entries: [duplicate('duplicate_2', 'grp')],
            order: ['a', 'grp', 'duplicate_2', 'b'],
        },
        {
            name: 'the auto group column',
            source: 'ag-Grid-AutoColumn',
            options: { columnDefs: [{ field: 'a', rowGroup: true, hide: true }, { field: 'b' }] },
            entries: [duplicate('duplicate_2', 'ag-Grid-AutoColumn')],
            order: ['a', 'b', 'duplicate_2'],
        },
        {
            name: 'a field another colId declares',
            source: 'a',
            options: { columnDefs: [{ colId: 'x', field: 'a' }, { field: 'b' }] },
            entries: [duplicate('duplicate_2', 'a')],
            order: ['x', 'b', 'duplicate_2'],
        },
        {
            name: 'a missing column, in its saved group',
            source: 'gone',
            options: { columnDefs: [{ groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'c' }] },
            entries: [duplicate('duplicate_2', 'gone', 'g')],
            order: ['a', 'b', 'duplicate_2', 'c'],
        },
    ] satisfies {
        name: string;
        options: Partial<GridOptions>;
        entries: UserColumnState[];
        source: string;
        order: string[];
    }[])('a duplicate whose source is $name shows #REF! under the source id, and the state keeps it', async (row) => {
        const api = createGrid('dup-ref-source', row.options);
        api.setState({ userColumns: row.entries });
        await waitFor(() => expect(order(api)).toEqual(row.order));
        const copy = api.getColumn('duplicate_2')!;
        expect({
            value: cellValue(api, 'duplicate_2'),
            header: api.getDisplayNameForColumn(copy, 'header'),
            state: api.getState().userColumns,
        }).toEqual({ value: '#REF!', header: row.source, state: row.entries });
    });

    test.each([
        {
            name: 'a suffixed id',
            columnDefs: [
                { field: 'a', headerName: 'A1' },
                { field: 'a', headerName: 'A2' },
            ],
            source: 'a_1',
            order: ['a', 'a_1', 'duplicate_1'],
            copy: { header: 'A2', value: 1 },
        },
        {
            name: 'a colId another column has as field',
            columnDefs: [
                { field: 'a', headerName: 'F' },
                { colId: 'a', field: 'b', headerName: 'C' },
            ],
            source: 'a',
            order: ['a_1', 'a', 'duplicate_1'],
            copy: { header: 'C', value: 2 },
        },
    ] satisfies {
        name: string;
        columnDefs: GridOptions['columnDefs'];
        source: string;
        order: string[];
        copy: object;
    }[])('a source with $name is the column the grid built with that id', async (row) => {
        const api = createGrid('dup-built-id-source', { columnDefs: row.columnDefs });
        api.setState({ userColumns: [duplicate('duplicate_1', row.source)] });
        await waitFor(() => expect(order(api)).toEqual(row.order));
        expect({
            header: api.getDisplayNameForColumn(api.getColumn('duplicate_1')!, 'header'),
            value: cellValue(api, 'duplicate_1'),
        }).toEqual(row.copy);
    });

    test('a restored copy starts as its source is defined, whatever the source shows before the state', async () => {
        const copyOf = async (id: string, showSource: boolean) => {
            const api = createGrid(id, {
                columnDefs: [
                    { field: 'a', headerName: 'A', hide: false, initialHide: true, width: 100, enableValue: true },
                    { field: 'b' },
                ],
            });
            if (showSource) {
                api.applyColumnState({
                    state: [
                        { colId: 'a', width: 150, pinned: 'right', hide: true, aggFunc: 'sum', headerName: 'Shown' },
                    ],
                });
            }
            api.setState({ userColumns: [duplicate('duplicate_1', 'a')] }, [
                'columnVisibility',
                'columnPinning',
                'columnSizing',
                'aggregation',
                'columnHeaderName',
            ]);
            await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
            const copy = api.getColumn('duplicate_1')!;
            return {
                header: api.getDisplayNameForColumn(copy, 'header'),
                visible: copy.isVisible(),
                pinned: copy.getPinned(),
                width: copy.getActualWidth(),
                isValue: api.getValueColumns().includes(copy),
            };
        };
        const declared = { header: 'A', visible: true, pinned: null, width: 100, isValue: false };
        expect({
            fresh: await copyOf('dup-source-fresh', false),
            shown: await copyOf('dup-source-shown', true),
        }).toEqual({
            fresh: declared,
            shown: declared,
        });
    });

    test('callbacks the copy takes from its source see the copy colId', async () => {
        const api = createGrid('dup-callback-col-id', {
            columnDefs: [
                { colId: 'a', field: 'a', valueFormatter: (params) => String(params.colDef.colId) },
                { field: 'b' },
            ],
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        const formatted = (colKey: string) =>
            api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey, useFormatter: true });
        expect({ source: formatted('a'), copy: formatted('duplicate_1') }).toEqual({
            source: 'a',
            copy: 'duplicate_1',
        });
    });

    test('a source declared with neither colId nor field is found by its generated colId', async () => {
        const api = createGrid('dup-positional-source', {
            columnDefs: [{ headerName: 'P', valueGetter: () => 5 }, { field: 'b' }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', '0')] });
        await waitFor(() => expect(order(api)).toEqual(['0', 'duplicate_1', 'b']));
        expect(cellValue(api, 'duplicate_1')).toBe(5);
    });

    test('a copy of a removed source shows #REF!, and a copy takes an override of its source', async () => {
        const api = createGrid('dup-source-removed-overridden', {
            calculatedColumns: true,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        api.setState({
            userColumns: [
                { colId: 'a', removed: true },
                { colId: 'b', properties: [{ property: 'headerName', value: 'Renamed' }] },
                duplicate('duplicate_1', 'a'),
                duplicate('duplicate_2', 'b'),
            ],
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        expect({
            removedSource: order(api).includes('a'),
            copyOfRemoved: cellValue(api, 'duplicate_1'),
            renamedSource: api.getDisplayNameForColumn(api.getColumn('b')!, 'header'),
            copyOfRenamed: api.getDisplayNameForColumn(api.getColumn('duplicate_2')!, 'header'),
        }).toEqual({
            removedSource: false,
            copyOfRemoved: '#REF!',
            renamedSource: 'Renamed',
            copyOfRenamed: 'Renamed',
        });
    });

    test('a copy starts hidden, pinned and sized as its source declares, with defaults applied as to its source', async () => {
        const api = createGrid('dup-initial-state', {
            defaultColDef: { width: 150 },
            columnTypes: { narrow: { width: 80 } },
            columnDefs: [
                { field: 'a', hide: true, pinned: 'left', width: 123 },
                { field: 'b', type: 'narrow' },
            ],
            initialState: { userColumns: [duplicate('duplicate_1', 'a'), duplicate('duplicate_2', 'b')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_2')).not.toBeNull());
        const readout = (colId: string) => {
            const col = api.getColumn(colId)!;
            return { visible: col.isVisible(), pinned: col.getPinned(), width: col.getActualWidth() };
        };
        expect({ copyOfA: readout('duplicate_1'), copyOfB: readout('duplicate_2') }).toEqual({
            copyOfA: { visible: false, pinned: 'left', width: 123 },
            copyOfB: { visible: true, pinned: null, width: 80 },
        });
    });

    test('a #REF! copy cannot be edited, whatever the defaults say', async () => {
        const api = createGrid('dup-ref-not-editable', {
            defaultColDef: { editable: true },
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns: [duplicate('duplicate_1', 'gone')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        const row = api.getDisplayedRowAtIndex(0)!;
        expect({
            copy: api.getColumn('duplicate_1')!.isCellEditable(row),
            control: api.getColumn('a')!.isCellEditable(row),
        }).toEqual({ copy: false, control: true });
    });

    test('a copy whose source the first build lacks shows #REF! until a build has its source, then starts as it declares', async () => {
        const api = createGrid('dup-late-defs', {
            columnDefs: [],
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
        });
        await waitFor(() => expect(order(api)).toEqual(['duplicate_1']));
        const before = cellValue(api, 'duplicate_1');
        api.setGridOption('columnDefs', [
            { field: 'a', headerName: 'A', width: 123, pinned: 'left', aggFunc: 'sum' },
            { field: 'b' },
        ]);
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        const copy = api.getColumn('duplicate_1')!;
        expect({
            before,
            after: cellValue(api, 'duplicate_1'),
            header: api.getDisplayNameForColumn(copy, 'header'),
            width: copy.getActualWidth(),
            pinned: copy.getPinned(),
            aggFunc: copy.getAggFunc() ?? null,
        }).toEqual({ before: '#REF!', after: 1, header: 'A', width: 123, pinned: 'left', aggFunc: 'sum' });
    });

    test('a columnDefs update keeps the state a user gave a copy, as its definition is not the update', async () => {
        const columnDefs = () => [{ field: 'a', pinned: 'left' as const }, { field: 'b' }];
        const api = createGrid('dup-defs-keep-state', {
            columnDefs: columnDefs(),
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')?.getPinned()).toBe('left'));
        api.applyColumnState({ state: [{ colId: 'duplicate_1', pinned: null }] });
        api.setGridOption('columnDefs', columnDefs());
        await waitFor(() => expect(api.getColumn('b')?.getColDef()).not.toBeUndefined());
        expect({ source: api.getColumn('a')!.getPinned(), copy: api.getColumn('duplicate_1')!.getPinned() }).toEqual({
            source: 'left',
            copy: null,
        });
    });

    test('a live copy keeps its column, group and declaration through later states that change only its source', async () => {
        const api = createGrid('dup-entry-changes', {
            calculatedColumns: true,
            columnDefs: [{ groupId: 'g', headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'c' }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a', 'g')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b', 'c']));
        const copy = api.getColumn('duplicate_1');
        const read = () => ({
            order: order(api),
            sameColumn: api.getColumn('duplicate_1') === copy,
            group: api.getColumn('duplicate_1')?.getParent()?.getGroupId() ?? null,
            header: api.getDisplayNameForColumn(api.getColumn('duplicate_1')!, 'header'),
        });

        const states: { name: string; userColumns: UserColumnState[] }[] = [
            { name: 'same state again', userColumns: [duplicate('duplicate_1', 'a', 'g')] },
            { name: 'entry naming another group', userColumns: [duplicate('duplicate_1', 'a', null)] },
            {
                name: 'source renamed',
                userColumns: [
                    { colId: 'a', type: 'calculated', properties: [{ property: 'headerName', value: 'Renamed' }] },
                    duplicate('duplicate_1', 'a', null),
                ],
            },
        ];
        const seen = [];
        for (const state of states) {
            api.setState({ userColumns: state.userColumns });
            await waitFor(() => expect(api.getState().userColumns).toEqual(state.userColumns));
            seen.push({ name: state.name, ...read() });
        }
        const kept = { order: ['a', 'duplicate_1', 'b', 'c'], sameColumn: true, group: 'g', header: 'A' };
        expect(seen).toEqual(states.map((state) => ({ name: state.name, ...kept })));
    });

    test('turning calculated columns off removes the calculated column and keeps the duplicate', async () => {
        const api = createGrid('dup-calc-off', {
            calculatedColumns: true,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        api.setState({
            userColumns: [
                {
                    colId: 'calculated_1',
                    type: 'calculated',
                    created: true,
                    parentGroupId: null,
                    properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
                },
                duplicate('duplicate_1', 'b'),
            ],
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1', 'calculated_1']));
        const copy = api.getColumn('duplicate_1');

        api.setGridOption('calculatedColumns', false);
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1']));
        expect({ sameColumn: api.getColumn('duplicate_1') === copy, value: cellValue(api, 'duplicate_1') }).toEqual({
            sameColumn: true,
            value: 2,
        });

        api.setGridOption('calculatedColumns', true);
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1', 'calculated_1']));
    });

    test('a columnDefs update keeps each copy as it was made, even with its source gone, and drops calculated columns', async () => {
        const api = createGrid('dup-column-defs-update', {
            calculatedColumns: true,
            columnDefs: [{ field: 'a', headerName: 'A' }, { field: 'b' }],
        });
        const calculated: UserColumnState = {
            colId: 'calculated_1',
            type: 'calculated',
            created: true,
            parentGroupId: null,
            properties: [{ property: 'calculatedExpression', value: '[a] * 2' }],
        };
        api.setState({ userColumns: [calculated, duplicate('duplicate_1', 'a'), duplicate('duplicate_2', 'b')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b', 'duplicate_2', 'calculated_1']));
        const copies = [api.getColumn('duplicate_1'), api.getColumn('duplicate_2')];

        api.setGridOption('columnDefs', [{ field: 'a', headerName: 'Changed' }, { field: 'c' }]);
        // A copy whose source is gone has no seat, so it goes last, as any column without a live anchor.
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'c', 'duplicate_2']));
        const read = () => ({
            sameColumns: [api.getColumn('duplicate_1'), api.getColumn('duplicate_2')].map(
                (col, i) => col === copies[i]
            ),
            headers: ['a', 'duplicate_1', 'duplicate_2'].map((id) =>
                api.getDisplayNameForColumn(api.getColumn(id)!, 'header')
            ),
            sourceGoneValue: cellValue(api, 'duplicate_2'),
            state: api.getState().userColumns,
        });
        const kept = {
            sameColumns: [true, true],
            headers: ['Changed', 'A', 'B'],
            sourceGoneValue: 2,
            state: [duplicate('duplicate_1', 'a'), duplicate('duplicate_2', 'b')],
        };
        expect(read()).toEqual(kept);

        // Re-applying the saved state keeps the copies made in this session rather than rebuilding them.
        api.setState({ userColumns: [duplicate('duplicate_1', 'a'), duplicate('duplicate_2', 'b')] });
        await waitFor(() => expect(api.getState().userColumns).toEqual(kept.state));
        expect(read()).toEqual(kept);
    });

    test('a copy whose source a columnDefs update removes stays at the end of its group', async () => {
        const api = createGrid('dup-defs-source-gone-group', {
            columnDefs: [{ groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'c' }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a', 'g')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b', 'c']));
        api.setGridOption('columnDefs', [{ groupId: 'g', children: [{ field: 'b' }] }, { field: 'c' }]);
        await waitFor(() => expect(order(api)).toEqual(['b', 'duplicate_1', 'c']));
        expect(api.getColumn('duplicate_1')!.getParent()?.getGroupId() ?? null).toBe('g');
    });

    test('a copy without its source moves to the group its entry names, and keeps that group when parked', async () => {
        const api = createGrid('dup-ref-group-change', {
            columnDefs: [
                { groupId: 'g', children: [{ field: 'a' }] },
                { groupId: 'h', children: [{ field: 'b' }] },
            ],
        });
        const groupOf = () => api.getColumn('duplicate_1')?.getParent()?.getGroupId() ?? null;
        api.setState({ userColumns: [duplicate('duplicate_1', 'gone', 'g')] });
        await waitFor(() => expect(groupOf()).toBe('g'));
        api.setState({ userColumns: [duplicate('duplicate_1', 'gone', 'h')] });
        await waitFor(() => expect(groupOf()).toBe('h'));
        const moved = { group: groupOf(), state: api.getState().userColumns };

        api.resetColumnState();
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));
        api.applyColumnState({ state: [{ colId: 'duplicate_1' }] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1']));
        expect({ moved, restored: { group: groupOf(), state: api.getState().userColumns } }).toEqual({
            moved: { group: 'h', state: [duplicate('duplicate_1', 'gone', 'h')] },
            restored: { group: 'h', state: [duplicate('duplicate_1', 'gone', 'h')] },
        });
    });

    test('copies without a source in one group keep the order of their entries', async () => {
        const api = createGrid('dup-ref-group-order', {
            columnDefs: [{ groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'c' }],
            initialState: {
                userColumns: [duplicate('duplicate_1', 'gone', 'g'), duplicate('duplicate_2', 'gone', 'g')],
            },
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1', 'duplicate_2', 'c']));
    });

    test('a copy whose colId the definitions declare appears once a columnDefs update stops declaring it, kept through updates still declaring it', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => {
            vi.restoreAllMocks();
        });
        const api = createGrid('dup-defs-undeclare-copy-id', {
            columnDefs: [{ field: 'a' }, { colId: 'duplicate_1', field: 'b' }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a')] });
        await waitFor(() => expect(warn).toHaveBeenCalled());
        api.setGridOption('columnDefs', [{ field: 'a' }, { colId: 'duplicate_1', field: 'b' }]);
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'a')]);
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        expect({ value: cellValue(api, 'duplicate_1'), state: api.getState().userColumns }).toEqual({
            value: 1,
            state: [duplicate('duplicate_1', 'a')],
        });
    });

    test('ids, sources and groups saved as numbers restore as their strings', async () => {
        const api = createGrid('dup-numeric-ids', {
            columnDefs: [{ groupId: '7', children: [{ colId: '0', field: 'a' }, { field: 'b' }] }, { field: 'c' }],
        });
        const entries: UserColumnState[] = JSON.parse(
            '[{"colId":5,"type":"duplicate","created":true,"sourceColId":0,"parentGroupId":7},' +
                '{"colId":6,"type":"duplicate","created":true,"sourceColId":99,"parentGroupId":7}]'
        );
        api.setState({ userColumns: entries });
        await waitFor(() => expect(order(api)).toEqual(['0', '5', 'b', '6', 'c']));
        expect({
            groups: ['5', '6'].map((id) => api.getColumn(id)!.getParent()?.getGroupId() ?? null),
            state: api.getState().userColumns,
        }).toEqual({ groups: ['7', '7'], state: [duplicate('5', '0', '7'), duplicate('6', '99', '7')] });
    });

    test('a copy of a source removed in the same state goes to its saved group', async () => {
        const api = createGrid('dup-tombstone-same-state', {
            calculatedColumns: true,
            columnDefs: [{ groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] }, { field: 'c' }],
        });
        api.setState({ userColumns: [{ colId: 'a', removed: true }, duplicate('duplicate_1', 'a', 'g')] });
        await waitFor(() => expect(order(api)).toEqual(['b', 'duplicate_1', 'c']));
        expect(api.getColumn('duplicate_1')!.getParent()?.getGroupId() ?? null).toBe('g');
    });

    test('a columnDefs update declaring a copy colId gives it to the declared column, as a restore does, until an update stops declaring it', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => {
            vi.restoreAllMocks();
        });
        const api = createGrid('dup-defs-declare-copy-id', { columnDefs: [{ field: 'a' }, { field: 'b' }] });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        api.setGridOption('columnDefs', [{ field: 'a' }, { colId: 'duplicate_1', field: 'b', headerName: 'Dev' }]);
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1']));
        expect({
            header: api.getDisplayNameForColumn(api.getColumn('duplicate_1')!, 'header'),
            value: cellValue(api, 'duplicate_1'),
            state: api.getState().userColumns ?? [],
        }).toEqual({ header: 'Dev', value: 2, state: [duplicate('duplicate_1', 'a')] });
        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining(`userColumns: colId 'duplicate_1' is declared in columnDefs; skipping.`)
        );

        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        const widthChanged = vi.fn();
        api.getColumn('duplicate_1')!.addEventListener('widthChanged', widthChanged);
        api.setColumnWidths([{ key: 'duplicate_1', newWidth: 333 }]);
        expect({ value: cellValue(api, 'duplicate_1'), widthChanged: widthChanged.mock.calls.length }).toEqual({
            value: 1,
            widthChanged: 1,
        });
    });

    test('a duplicate whose saved source changes is rebuilt from the new source, after it', async () => {
        const api = createGrid('dup-source-changed', { columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }] });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b', 'c']));

        api.setState({ userColumns: [duplicate('duplicate_1', 'b')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1', 'c']));
        expect(cellValue(api, 'duplicate_1')).toBe(2);
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'b')]);
    });

    test('a duplicate entry that is not created, names no source or is also removed is dropped', async () => {
        const api = createGrid('dup-malformed', { columnDefs: [{ field: 'a' }] });
        const entries: UserColumnState[] = JSON.parse(
            JSON.stringify([
                { colId: 'd1', type: 'duplicate', sourceColId: 'a' },
                { colId: 'd2', type: 'duplicate', created: true },
                { colId: 'd3', type: 'duplicate', created: true, sourceColId: 'a', removed: true },
                { colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'a', removed: false },
            ])
        );
        api.setState({ userColumns: entries });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1']));
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'a')]);
    });

    test('a parked copy whose saved entry names another source comes back as the entry describes', async () => {
        const api = createGrid('dup-parked-source', { columnDefs: [{ field: 'a' }, { field: 'b' }] });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        api.resetColumnState();
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));

        api.setState({ userColumns: [duplicate('duplicate_1', 'gone')] });
        api.applyColumnState({ state: [{ colId: 'duplicate_1' }] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b', 'duplicate_1']));
        expect({ value: cellValue(api, 'duplicate_1'), state: api.getState().userColumns }).toEqual({
            value: '#REF!',
            state: [duplicate('duplicate_1', 'gone')],
        });
    });

    test('a duplicate restores right of its source when the grid keeps its column order', async () => {
        const api = createGrid('dup-maintain-order', {
            maintainColumnOrder: true,
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });
        api.setState({ userColumns: [duplicate('duplicate_1', 'a')] });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
    });

    test.each([true, false])(
        'copies restored by setState in reversed section order are seated after their source newest nearest after a columnDefs update, maintainColumnOrder %s',
        async (maintainColumnOrder) => {
            const api = createGrid(`dup-reversed-section-${maintainColumnOrder}`, {
                maintainColumnOrder,
                columnDefs: [{ field: 'a' }, { field: 'b' }],
            });
            api.setState({ userColumns: [duplicate('duplicate_1', 'a'), duplicate('duplicate_2', 'a')] });
            await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_2', 'duplicate_1', 'b']));
            const reversed = [duplicate('duplicate_2', 'a'), duplicate('duplicate_1', 'a')];
            api.setState({ userColumns: reversed });
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
            await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_2', 'duplicate_1', 'b']));
            expect(api.getState().userColumns).toEqual(reversed);
        }
    );

    test('a copy of a groupHierarchy column groups by its own levels, kept through a rebuild, as its source does', async () => {
        const levels = (colId: string) => ['year', 'month'].map((part) => `ag-Grid-HierarchyColumn-${colId}-${part}`);
        const api = createGrid('dup-hierarchy', {
            rowData: [
                { id: 'r1', date: new Date(2000, 1, 2) },
                { id: 'r2', date: new Date(2001, 3, 4) },
            ],
            columnDefs: [{ field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] }],
            initialState: { userColumns: [duplicate('duplicate_1', 'date')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        api.applyColumnState({ state: [{ colId: 'duplicate_1', rowGroup: true }] });
        const yearLevel = api.getColumn(levels('duplicate_1')[0]);
        const grouped = () => api.getRowGroupColumns().map((col) => col.getColId());
        const groupKeys = () => {
            const keys: string[] = [];
            api.forEachNode((node) => node.group && node.level === 0 && keys.push(String(node.key)));
            return keys;
        };
        const before = { grouped: grouped(), keys: groupKeys() };

        api.setGridOption('defaultColDef', { width: 150 });

        expect({ before, after: grouped(), kept: api.getColumn(levels('duplicate_1')[0]) === yearLevel }).toEqual({
            before: { grouped: [...levels('duplicate_1'), 'duplicate_1'], keys: ['2000', '2001'] },
            after: [...levels('duplicate_1'), 'duplicate_1'],
            kept: true,
        });
    });

    test('a copy of a column with an inline hierarchy part groups by its own level through a columnDefs update, with no warning about ids the application gave', async () => {
        const columnDefs: ColDef[] = [
            {
                field: 'date',
                enableRowGroup: true,
                groupHierarchy: [{ colId: 'yr', valueGetter: (params) => params.data?.date.getFullYear() }],
            },
        ];
        const api = createGrid('dup-hierarchy-inline-part', {
            rowData: [
                { id: 'r1', date: new Date(2000, 1, 2) },
                { id: 'r2', date: new Date(2001, 3, 4) },
            ],
            columnDefs,
            initialState: { userColumns: [duplicate('duplicate_1', 'date')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        api.applyColumnState({
            state: [
                { colId: 'date', rowGroup: true },
                { colId: 'duplicate_1', rowGroup: true },
            ],
        });

        const grouped = () => api.getRowGroupColumns().map((col) => col.getColId());
        const before = grouped();

        api.setGridOption('columnDefs', columnDefs);

        // a warning throws in these tests
        expect({ before, after: grouped() }).toEqual({
            before: ['yr', 'date', 'yr_1', 'duplicate_1'],
            after: ['yr', 'date', 'yr_1', 'duplicate_1'],
        });
    });

    test.each([
        {
            role: 'source rowGroup',
            source: { rowGroup: true },
            copy: {},
            grouped: ['yr', 'date', 'yr_1', 'duplicate_1'],
        },
        {
            role: 'source rowGroupIndex',
            source: { rowGroupIndex: 0 },
            copy: {},
            grouped: ['yr', 'date', 'yr_1', 'duplicate_1'],
        },
        { role: 'source pivot', source: { pivot: true }, copy: {}, grouped: ['yr_1', 'duplicate_1'] },
        { role: 'copy enableRowGroup', source: {}, copy: { enableRowGroup: true }, grouped: ['yr', 'duplicate_1'] },
        { role: 'neither', source: {}, copy: {}, grouped: ['duplicate_1'] },
    ] satisfies { role: string; source: ColDef; copy: ColDef; grouped: string[] }[])(
        'a copy of a hierarchy column groups by its own level when it or its source takes part in grouping: $role',
        async ({ source, copy, grouped }) => {
            const api = createGrid('dup-hierarchy-role-only', {
                rowData: [{ id: 'r1', date: new Date(2000, 1, 2) }],
                columnDefs: [
                    {
                        field: 'date',
                        ...source,
                        groupHierarchy: [{ colId: 'yr', valueGetter: (params) => params.data?.date.getFullYear() }],
                    },
                ],
                processDuplicateColDef: (params) => ({ ...params.colDef, ...copy }),
                initialState: { userColumns: [duplicate('duplicate_1', 'date')] },
            });
            await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());

            api.applyColumnState({ state: [{ colId: 'duplicate_1', rowGroup: true }] });

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(grouped);
        }
    );

    test('a #REF! copy given a groupHierarchy by processDuplicateColDef makes no levels', async () => {
        const api = createGrid('dup-hierarchy-ref', {
            rowData: [{ id: 'r1', date: new Date(2000, 1, 2) }],
            columnDefs: [{ field: 'date' }],
            processDuplicateColDef: (params) => ({
                ...params.colDef,
                enableRowGroup: false,
                groupHierarchy: [{ colId: 'yr', valueGetter: (params) => params.data?.date.getFullYear() }],
            }),
            initialState: { userColumns: [duplicate('duplicate_1', 'missing')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());

        expect(order(api)).toEqual(['date', 'duplicate_1']);
    });

    test.each([
        { update: 'removes the source', next: [{ field: 'a' }] },
        {
            update: 'ungroups the source',
            next: [
                {
                    field: 'date',
                    rowGroup: false,
                    groupHierarchy: [{ colId: 'yr', valueGetter: (params) => params.data?.date.getFullYear() }],
                },
            ],
        },
    ] satisfies { update: string; next: ColDef[] }[])(
        'a grouped copy keeps the levels it was made with when a columnDefs update $update',
        async (row) => {
            const api = createGrid('dup-hierarchy-source-gone', {
                rowData: [{ id: 'r1', a: 1, date: new Date(2000, 1, 2) }],
                columnDefs: [
                    {
                        field: 'date',
                        rowGroup: true,
                        groupHierarchy: [{ colId: 'yr', valueGetter: (params) => params.data?.date.getFullYear() }],
                    },
                ],
                initialState: { userColumns: [duplicate('duplicate_1', 'date')] },
            });
            await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
            api.applyColumnState({ state: [{ colId: 'duplicate_1', rowGroup: true }] });

            api.setGridOption('columnDefs', row.next);

            expect(api.getRowGroupColumns().map((col) => col.getColId())).toEqual(['yr_1', 'duplicate_1']);
        }
    );

    test("a columnDefs update keeps the width and pinning the user gave a copy's hierarchy level, as the copy keeps its own", async () => {
        const levelId = 'ag-Grid-HierarchyColumn-duplicate_1-year';
        const columnDefs = [{ field: 'date', enableRowGroup: true, groupHierarchy: ['year'] }];
        const api = createGrid('dup-hierarchy-level-state', {
            rowData: [{ id: 'r1', date: new Date(2000, 1, 2) }],
            columnDefs,
            groupHierarchyConfig: {
                year: { width: 120, pinned: 'left', valueGetter: (params) => params.data?.date.getFullYear() },
            },
            initialState: { userColumns: [duplicate('duplicate_1', 'date')] },
        });
        await waitFor(() => expect(api.getColumn(levelId)).not.toBeNull());
        api.applyColumnState({ state: [{ colId: levelId, width: 222, pinned: null }] });

        api.setGridOption('columnDefs', columnDefs);

        const level = api.getColumn(levelId)!;
        expect({ width: level.getActualWidth(), pinned: level.getPinned() }).toEqual({ width: 222, pinned: null });
    });

    test('in pivot mode a copy of a value column is a value column too', async () => {
        const api = createGrid('dup-pivot-value', {
            pivotMode: true,
            columnDefs: [
                { field: 'c', rowGroup: true },
                { field: 'a', aggFunc: 'sum' },
                { field: 'b', aggFunc: 'sum' },
            ],
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
        });
        await waitFor(() => expect(api.getColumn('duplicate_1')).not.toBeNull());
        expect(api.getValueColumns().map((col) => col.getColId())).toEqual(['a', 'b', 'duplicate_1']);
    });

    test('a pivot result column cannot take the id of a duplicate, as it cannot take a declared column id', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        const wantedIds = ['b', 'duplicate_1'];
        const api = createGrid('dup-pivot-result-id', {
            pivotMode: true,
            columnDefs: [{ field: 'c', pivot: true }, { field: 'a', aggFunc: 'sum' }, { field: 'b' }],
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
            processPivotResultColDef: (colDef) => {
                colDef.colId = wantedIds.shift() ?? colDef.colId;
            },
        });
        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(2));
        expect(['b', 'duplicate_1'].map((colId) => ({ colId, primary: api.getColumn(colId)?.isPrimary() }))).toEqual([
            { colId: 'b', primary: true },
            { colId: 'duplicate_1', primary: true },
        ]);
        const idsInUse = warnSpy.mock.calls
            .map((args) => /Provided column id `(\w+)` was already in use/.exec(args.join(' '))?.[1])
            .filter((colId) => colId !== undefined);
        expect(idsInUse).toEqual(['b', 'duplicate_1']);
    });
});

describe('duplicate columns - without their module', () => {
    const calculatedOnly = new TestGridsManager({
        modules: [ClientSideRowModelModule, GridStateModule, CalculatedColumnsModule, FormulaModule, ValidationModule],
    });

    afterEach(() => {
        calculatedOnly.reset();
    });

    test('duplicate entries are re-saved unchanged, and go on a columnDefs update as other unowned entries do', async () => {
        const userColumns = [duplicate('duplicate_1', 'a')];
        const api = calculatedOnly.createGrid('calc-only-dup-entries', {
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns },
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'b']));
        expect(api.getState().userColumns).toEqual(userColumns);

        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        expect(api.getState().userColumns).toBeUndefined();
    });
});

describe('duplicate columns - without calculated columns', () => {
    const duplicatesOnly = new TestGridsManager({
        modules: [ClientSideRowModelModule, GridStateModule, DuplicateColumnsModule, ValidationModule],
    });

    afterEach(() => {
        duplicatesOnly.reset();
    });

    test('duplicates restore and outlive a columnDefs update with only their own module', async () => {
        const api = duplicatesOnly.createGrid('dup-only-module', {
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'c' }]);
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'c']));
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'a')]);
    });

    test('a duplicate keeps its definition object across equal columnDefs updates and shows a defaultColDef changed in place', async () => {
        const defaultColDef: ColDef = { minWidth: 51 };
        const api = duplicatesOnly.createGrid('dup-keep', {
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            defaultColDef,
            initialState: { userColumns: [duplicate('duplicate_1', 'a')] },
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        const before = api.getColumn('duplicate_1')!.getColDef();
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        const kept = api.getColumn('duplicate_1')!.getColDef() === before;

        defaultColDef.minWidth = 52;
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);

        expect({
            kept,
            minWidths: ['a', 'duplicate_1'].map((id) => api.getColumn(id)!.getColDef().minWidth),
        }).toEqual({
            kept: true,
            minWidths: [52, 52],
        });
    });

    test('calculated entries are re-saved unchanged, and go on a columnDefs update', async () => {
        const calculated: UserColumnState[] = [
            {
                colId: 'calc_1',
                type: 'calculated',
                created: true,
                parentGroupId: null,
                properties: [{ property: 'calculatedExpression', value: '[a]' }],
            },
            { colId: 'a', type: 'calculated', properties: [{ property: 'headerName', value: 'X' }] },
            { colId: 'b', type: 'calculated', removed: true },
        ];
        const userColumns = [calculated[0], duplicate('duplicate_1', 'a'), calculated[1], calculated[2]];
        const api = duplicatesOnly.createGrid('dup-only-calc-entries', {
            getRowId: (params) => params.data.id,
            rowData: [{ id: 'r1', a: 1, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns },
        });
        await waitFor(() => expect(order(api)).toEqual(['a', 'duplicate_1', 'b']));
        expect(api.getColumn('a')!.getColDef().headerName).toBeUndefined();
        expect(api.getState().userColumns).toEqual(userColumns);

        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        expect(api.getState().userColumns).toEqual([duplicate('duplicate_1', 'a')]);
    });
});
