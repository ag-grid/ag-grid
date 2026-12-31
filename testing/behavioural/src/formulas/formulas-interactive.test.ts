import { getByTestId, waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import {
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    clipboardUtils,
    initPointerEventPolyfill,
    mockGridLayout,
    waitForEvent,
} from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type { CellRangeParams, GridApi, GridOptions, Module } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    NumberFilterModule,
    PinnedRowModule,
    TextEditorModule,
    UndoRedoEditModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { BatchEditModule, CellSelectionModule, ClipboardModule, FormulaModule } from 'ag-grid-enterprise';

describe('ag-grid formulas interactive workflows', () => {
    const gridRowsOpts = { useFormatter: false } as const;

    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            FormulaModule,
            NumberFilterModule,
            PinnedRowModule,
            TextEditorModule,
            UndoRedoEditModule,
            CellSelectionModule,
            ClipboardModule,
            BatchEditModule,
        ] as Module[],
    });

    beforeAll(() => {
        initPointerEventPolyfill();
        setupAgTestIds();
        clipboardUtils.init();
    });

    beforeEach(() => {
        clipboardUtils.init();
    });

    afterEach(() => {
        gridsManager.reset();
        clipboardUtils.reset();
    });

    function createGrid(id: string, opts: Partial<GridOptions>) {
        const options: GridOptions = {
            defaultColDef: { allowFormula: true, editable: true },
            getRowId: (params) => params.data?.id,
            ...opts,
        };
        return gridsManager.createGridAndWait(id, options);
    }

    test('pasting a raw formula string evaluates in the destination row', async () => {
        const api = await createGrid('fx-clipboard-paste', {
            cellSelection: true,
            rowData: [
                { id: 'r1', a: 2, b: 3, out: null },
                { id: 'r2', a: 5, b: 7, out: null },
            ],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'out' }],
        });

        await new GridRows(api, 'before paste', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:2 b:3 out:null
            └── LEAF id:r2 row-number:"2" a:5 b:7 out:null
        `);

        clipboardUtils.setText('=REF(COLUMN("a"),ROW("r2"))+REF(COLUMN("b"),ROW("r2"))');
        api.setFocusedCell(1, 'out');
        const pasteEnd = waitForEvent('pasteEnd', api);
        api.pasteFromClipboard();
        await pasteEnd;

        const r2 = api.getRowNode('r2')!;
        await waitFor(() => expect(api.getCellValue({ rowNode: r2, colKey: 'out', useFormatter: false })).toBe(12));

        const r1 = api.getRowNode('r1')!;
        expect(api.getCellValue({ rowNode: r1, colKey: 'out', useFormatter: false })).toBeNull();
    });

    test('fill handle drag down replicates a formula with row-shifted refs', async () => {
        const api = await createGrid('fx-fill-handle', {
            cellSelection: { handle: { mode: 'fill' } },
            rowData: [
                { id: 'r1', a: 1, b: 10, total: '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))' },
                { id: 'r2', a: 2, b: 20, total: null },
                { id: 'r3', a: 3, b: 30, total: null },
                { id: 'r4', a: 4, b: 40, total: null },
            ],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'total' }],
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        await new GridRows(api, 'before fill', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:null
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:null
            └── LEAF id:r4 row-number:"4" a:4 b:40 total:null
        `);

        api.setFocusedCell(0, 'total');
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columns: ['total'] });

        const fillHandle = await waitFor(() => {
            const element = getByTestId(gridDiv, agTestIdFor.fillHandle());
            expect(element).toBeTruthy();
            return element;
        });
        const fillEnd = waitForEvent('fillEnd', api);
        await userEvent.dblClick(fillHandle);
        await fillEnd;

        await new GridRows(api, 'after fill down', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:22
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:33
            └── LEAF id:r4 row-number:"4" a:4 b:40 total:44
        `);
    });

    test('fill handle shifts formulas in a date column rather than continuing them as dates', async () => {
        const api = await createGrid('fx-fill-handle-date', {
            cellSelection: { handle: { mode: 'fill' } },
            rowData: ['r1', 'r2', 'r3', 'r4'].map((id, i) => ({
                id,
                day: new Date(2020, 9, 10 + i),
                copy: i < 2 ? `=REF(COLUMN("day"),ROW("${id}"))` : null,
            })),
            columnDefs: [
                { field: 'day', cellDataType: 'date' },
                { field: 'copy', cellDataType: 'date' },
            ],
        });

        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['copy'] });
        const fillHandle = await waitFor(() =>
            getByTestId(getGridElement(api) as HTMLElement, agTestIdFor.fillHandle())
        );
        const fillEnd = waitForEvent('fillEnd', api);
        await userEvent.dblClick(fillHandle);
        await fillEnd;

        const formulas: string[] = [];
        api.forEachNode((node) => formulas.push(node.data.copy));
        expect(formulas).toEqual(['r1', 'r2', 'r3', 'r4'].map((id) => `=REF(COLUMN("day"),ROW("${id}"))`));
    });

    // AG-18276: the fill walks displayed rows while formula refs shift in formula-row space, so a
    // filter makes the two diverge unless the offset is measured between the target rows.
    test('fill handle drag down offsets formula refs by the target row when a filter is active', async () => {
        const api = await createGrid('fx-fill-handle-filtered', {
            cellSelection: { handle: { mode: 'fill' } },
            rowData: [
                {
                    id: 'r1',
                    a: 1,
                    b: 10,
                    // The third term is an absolute ref, which must stay pinned to row 1 (adding 100)
                    // in every filled cell however the relative terms move.
                    total: '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))+REF(COLUMN("b",true),ROW("1",true))*10',
                },
                { id: 'r2', a: 2, b: 20, total: null },
                { id: 'r3', a: 3, b: 30, total: null },
                { id: 'r4', a: 4, b: 40, total: null },
                { id: 'r5', a: 5, b: 50, total: null },
                { id: 'r6', a: 6, b: 60, total: null },
            ],
            columnDefs: [{ field: 'a', filter: 'agNumberColumnFilter' }, { field: 'b' }, { field: 'total' }],
        });

        // Hide r2 and r4 so the visible rows are non-consecutive in formulaRows space.
        const filterChanged = waitForEvent('filterChanged', api);
        api.setFilterModel({
            a: {
                filterType: 'number',
                operator: 'OR',
                conditions: [
                    { filterType: 'number', type: 'equals', filter: 1 },
                    { filterType: 'number', type: 'equals', filter: 3 },
                    { filterType: 'number', type: 'equals', filter: 5 },
                    { filterType: 'number', type: 'equals', filter: 6 },
                ],
            },
        });
        await filterChanged;

        // row-number reflects formulaRowIndex + 1, so the gaps at 2 and 4 are visible here.
        await new GridRows(api, 'before fill (filtered)', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:111
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:null
            ├── LEAF id:r5 row-number:"5" a:5 b:50 total:null
            └── LEAF id:r6 row-number:"6" a:6 b:60 total:null
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;

        api.setFocusedCell(0, 'total');
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columns: ['total'] });

        const fillHandle = await waitFor(() => {
            const element = getByTestId(gridDiv, agTestIdFor.fillHandle());
            expect(element).toBeTruthy();
            return element;
        });
        const fillEnd = waitForEvent('fillEnd', api);
        await userEvent.dblClick(fillHandle);
        await fillEnd;

        // Each filled cell references its own row, plus the unshifted absolute term.
        await new GridRows(api, 'after fill down (filtered)', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:111
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:133
            ├── LEAF id:r5 row-number:"5" a:5 b:50 total:155
            └── LEAF id:r6 row-number:"6" a:6 b:60 total:166
        `);

        // The hidden rows must not be written to by the fill.
        for (const id of ['r2', 'r4']) {
            const node = api.getRowNode(id)!;
            expect(api.getCellValue({ rowNode: node, colKey: 'total', useFormatter: false })).toBeNull();
        }
    });

    test('batch-edit commit persists formula edits and their computed values', async () => {
        const api = await createGrid('fx-batch-commit', {
            cellSelection: true,
            rowData: [
                { id: 'r1', a: 2, b: 3, out: '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))' },
                { id: 'r2', a: 5, b: 7, out: '=REF(COLUMN("a"),ROW("r2"))+REF(COLUMN("b"),ROW("r2"))' },
            ],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'out' }],
        });

        await new GridRows(api, 'initial', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:2 b:3 out:5
            └── LEAF id:r2 row-number:"2" a:5 b:7 out:12
        `);

        api.startBatchEdit();
        expect(api.isBatchEditing()).toBe(true);

        api.getRowNode('r1')!.setDataValue('out', '=REF(COLUMN("a"),ROW("r1"))*REF(COLUMN("b"),ROW("r1"))');
        api.getRowNode('r2')!.setDataValue('a', 10);

        api.commitBatchEdit();
        expect(api.isBatchEditing()).toBe(false);

        await new GridRows(api, 'after commit', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:2 b:3 out:6
            └── LEAF id:r2 row-number:"2" a:10 b:7 out:17
        `);
    });

    test('batch-edit cancel rolls back pending formula edits', async () => {
        const api = await createGrid('fx-batch-cancel', {
            cellSelection: true,
            rowData: [{ id: 'r1', a: 2, b: 3, out: '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))' }],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'out' }],
        });

        await new GridRows(api, 'initial', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 row-number:"1" a:2 b:3 out:5
        `);

        api.startBatchEdit();
        api.getRowNode('r1')!.setDataValue('out', '=REF(COLUMN("a"),ROW("r1"))*REF(COLUMN("b"),ROW("r1"))*100');
        api.getRowNode('r1')!.setDataValue('a', 99);

        api.cancelBatchEdit();

        await new GridRows(api, 'after cancel', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 row-number:"1" a:2 b:3 out:5
        `);
    });

    test('tabbing forward from an editing formula cell commits it and moves focus right', async () => {
        const api = await createGrid('fx-tab-forward', {
            cellSelection: true,
            rowData: [{ id: 'r1', a: 5, b: 0, c: 0 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
        });
        await new GridColumns(
            api,
            `tabbing forward from an editing formula cell commits it and moves focus right setup`
        ).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── a "A" width:200 editable
            ├── b "B" width:200 editable
            └── c "C" width:200 editable
        `);
        await new GridRows(api, `tabbing forward from an editing formula cell commits it and moves focus right setup`)
            .check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:r1 row-number:"1" a:5 b:0 c:0
            `);

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;

        const [editor] = api.getCellEditorInstances() as unknown as [
            { agSetEditValue?: (v: unknown) => void; getValidationElement?: () => HTMLElement },
        ];
        editor?.agSetEditValue?.('=REF(COLUMN("a"),ROW("r1"))*2');

        const contentEl = editor?.getValidationElement?.();
        contentEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

        const rowNode = api.getRowNode('r1')!;
        await waitFor(() => expect(api.getCellValue({ rowNode, colKey: 'b', useFormatter: false })).toBe(10));
        expect(api.getFocusedCell()?.column.getColId()).toBe('c');
        await new GridRows(
            api,
            `tabbing forward from an editing formula cell commits it and moves focus right final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF 🖍️ id:r1 row-number:"1" a:5 b:10 c:0
        `);
    });

    test('tabbing backward via Shift+Tab from an editing formula cell commits and moves left', async () => {
        const api = await createGrid('fx-tab-backward', {
            cellSelection: true,
            rowData: [{ id: 'r1', a: 0, b: 0, c: 5 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
        });
        await new GridColumns(
            api,
            `tabbing backward via Shift+Tab from an editing formula cell commits and moves le setup`
        ).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── a "A" width:200 editable
            ├── b "B" width:200 editable
            └── c "C" width:200 editable
        `);
        await new GridRows(
            api,
            `tabbing backward via Shift+Tab from an editing formula cell commits and moves le setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 row-number:"1" a:0 b:0 c:5
        `);

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;

        const [editor] = api.getCellEditorInstances() as unknown as [
            { agSetEditValue?: (v: unknown) => void; getValidationElement?: () => HTMLElement },
        ];
        editor?.agSetEditValue?.('=REF(COLUMN("c"),ROW("r1"))+1');

        const contentEl = editor?.getValidationElement?.();
        contentEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));

        const rowNode = api.getRowNode('r1')!;
        await waitFor(() => expect(api.getCellValue({ rowNode, colKey: 'b', useFormatter: false })).toBe(6));
        expect(api.getFocusedCell()?.column.getColId()).toBe('a');
        await new GridRows(
            api,
            `tabbing backward via Shift+Tab from an editing formula cell commits and moves le final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF 🖍️ id:r1 row-number:"1" a:0 b:6 c:5
        `);
    });

    test('closing one formula editor and opening another does not leak active-editor state', async () => {
        const api = await createGrid('fx-editor-handoff', {
            cellSelection: true,
            rowData: [
                { id: 'r1', a: 2, b: 0 },
                { id: 'r2', a: 3, b: 0 },
            ],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        let started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;

        let [editor] = api.getCellEditorInstances() as unknown as [{ agSetEditValue?: (v: unknown) => void }];
        editor?.agSetEditValue?.('=REF(COLUMN("a"),ROW("r1"))*10');

        let stopped = waitForEvent('cellEditingStopped', api);
        api.stopEditing(false);
        await stopped;

        started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 1, colKey: 'b' });
        await started;

        [editor] = api.getCellEditorInstances() as unknown as [{ agSetEditValue?: (v: unknown) => void }];
        editor?.agSetEditValue?.('=REF(COLUMN("a"),ROW("r2"))*100');

        stopped = waitForEvent('cellEditingStopped', api);
        api.stopEditing(false);
        await stopped;

        await new GridRows(api, 'both cells edited', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:2 b:20
            └── LEAF id:r2 row-number:"2" a:3 b:300
        `);
    });
    // AG-18276: bulk edit (Ctrl+Enter) of a formula across a cell range - `applyBulkEdit` is reachable
    // only from the cell's Enter handler. The value is set through the editor instance, as the other
    // formula tests here do, the formula editor being no plain input.
    async function bulkEditFormula(api: GridApi, rowIndex: number, formula: string, ranges: CellRangeParams[]) {
        const started = waitForEvent('cellEditingStarted', api);
        api.setFocusedCell(rowIndex, 'total');
        api.startEditingCell({ rowIndex, colKey: 'total' });
        await started;

        // The ranges must be added before the value: an open formula editor treats a new cell range
        // as a reference to insert, which would prefix the typed formula. `addCellRange` appends, so
        // clear first or the cell that started editing stays in the set as its own range.
        api.clearCellSelection();
        for (const range of ranges) {
            api.addCellRange(range);
        }

        const [editor] = api.getCellEditorInstances() as unknown as [
            { agSetEditValue?: (v: unknown) => void; getValidationElement?: () => HTMLElement },
        ];
        editor?.agSetEditValue?.(formula);

        const contentEl = editor?.getValidationElement?.();
        contentEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
        await asyncSetTimeout(0);
    }

    // `a_i + b_j = i + 10j` is injective over these rows, so any wrong row reference produces a value
    // distinct from every correct one.
    const bulkEditRowData = (count: number) =>
        Array.from({ length: count }, (_, i) => ({ id: `r${i + 1}`, a: i + 1, b: (i + 1) * 10, total: null }));

    const bulkEditColumnDefs = [{ field: 'a', filter: 'agNumberColumnFilter' }, { field: 'b' }, { field: 'total' }];

    test('bulk edit offsets formula refs by the target row when a filter is active', async () => {
        const api = await createGrid('fx-bulk-edit-filtered', {
            cellSelection: true,
            rowData: bulkEditRowData(6),
            columnDefs: bulkEditColumnDefs,
        });

        // Hide r2 and r4 so the visible rows are non-consecutive in formulaRows space.
        const filterChanged = waitForEvent('filterChanged', api);
        api.setFilterModel({
            a: {
                filterType: 'number',
                operator: 'OR',
                conditions: [
                    { filterType: 'number', type: 'equals', filter: 1 },
                    { filterType: 'number', type: 'equals', filter: 3 },
                    { filterType: 'number', type: 'equals', filter: 5 },
                    { filterType: 'number', type: 'equals', filter: 6 },
                ],
            },
        });
        await filterChanged;

        await new GridRows(api, 'before bulk edit (filtered)', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:null
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:null
            ├── LEAF id:r5 row-number:"5" a:5 b:50 total:null
            └── LEAF id:r6 row-number:"6" a:6 b:60 total:null
        `);

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
            { rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] },
        ]);

        // Each row's formula references its own row, not one step per visited row (which would give
        // r3:22, r5:33, r6:44).
        await new GridRows(api, 'after bulk edit (filtered)', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:33
            ├── LEAF id:r5 row-number:"5" a:5 b:50 total:55
            └── LEAF id:r6 row-number:"6" a:6 b:60 total:66
        `);

        // The filtered-out rows are not in the range, so they are never written to.
        for (const id of ['r2', 'r4']) {
            const node = api.getRowNode(id)!;
            expect(api.getCellValue({ rowNode: node, colKey: 'total', useFormatter: false })).toBeNull();
        }
    });

    test('bulk edit with no filter offsets formula refs by one row per row in the range', async () => {
        const api = await createGrid('fx-bulk-edit-unfiltered', {
            cellSelection: true,
            rowData: bulkEditRowData(4),
            columnDefs: bulkEditColumnDefs,
        });

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
            { rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] },
        ]);

        // Consecutive displayed rows are consecutive in formula-row space, so this is unchanged.
        await new GridRows(api, 'after bulk edit (unfiltered)', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:22
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:33
            └── LEAF id:r4 row-number:"4" a:4 b:40 total:44
        `);
    });

    test.each([
        {
            name: 'single reference',
            formula: '=REF(COLUMN("a"),ROW("r3"))',
            expectedFormulas: [3, 4, 4, 4].map((row) => `=REF(COLUMN("a"),ROW("r${row}"))`),
            expectedValues: [3, 4, 4, 4],
        },
        {
            name: 'independent relative and absolute references',
            formula: '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r3"))+REF(COLUMN("B",true),ROW("1",true))',
            expectedFormulas: [1, 2, 3, 4].map(
                (row) =>
                    `=REF(COLUMN("a"),ROW("r${row}"))+REF(COLUMN("b"),ROW("r${row === 1 ? 3 : 4}"))+REF(COLUMN("B",true),ROW("1",true))`
            ),
            expectedValues: [41, 52, 53, 54],
        },
        {
            name: 'range endpoints',
            formula: '=SUM(REF(COLUMN("a"),ROW("r2"),COLUMN("a"),ROW("r3")))',
            expectedFormulas: [
                '=SUM(REF(COLUMN("a"),ROW("r2"),COLUMN("a"),ROW("r3")))',
                '=SUM(REF(COLUMN("a"),ROW("r3"),COLUMN("a"),ROW("r4")))',
                '=SUM(REF(COLUMN("a"),ROW("r4"),COLUMN("a"),ROW("r4")))',
                '=SUM(REF(COLUMN("a"),ROW("r4"),COLUMN("a"),ROW("r4")))',
            ],
            expectedValues: [5, 7, 4, 4],
        },
    ])('bulk edit retains last valid row references: $name', async ({ formula, expectedFormulas, expectedValues }) => {
        const api = await createGrid('fx-bulk-edit-row-boundary', {
            cellSelection: true,
            rowData: bulkEditRowData(4),
            columnDefs: bulkEditColumnDefs,
        });

        await bulkEditFormula(api, 0, formula, [{ rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] }]);

        const nodes = [1, 2, 3, 4].map((row) => api.getRowNode(`r${row}`)!);
        expect(nodes.map((node) => node.data.total)).toEqual(expectedFormulas);
        expect(nodes.map((rowNode) => api.getCellValue({ rowNode, colKey: 'total', useFormatter: false }))).toEqual(
            expectedValues
        );
    });

    const boundaryLayouts: {
        name: string;
        ranges: { rowStartIndex: number; rowEndIndex: number; columns: ('total' | 'total2' | 'text')[] }[];
        batch?: boolean;
        readOnlyRow?: number;
    }[] = [
        { name: 'single', ranges: [{ rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] }] },
        {
            name: 'adjacent',
            ranges: [
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
                { rowStartIndex: 2, rowEndIndex: 3, columns: ['total'] },
            ],
        },
        {
            name: 'disjoint',
            ranges: [
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
                { rowStartIndex: 3, rowEndIndex: 3, columns: ['total'] },
            ],
        },
        {
            name: 'reverse order',
            ranges: [
                { rowStartIndex: 3, rowEndIndex: 3, columns: ['total'] },
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
            ],
        },
        {
            name: 'overlapping',
            ranges: [
                { rowStartIndex: 0, rowEndIndex: 2, columns: ['total'] },
                { rowStartIndex: 1, rowEndIndex: 3, columns: ['total'] },
            ],
        },
        { name: 'reversed endpoints', ranges: [{ rowStartIndex: 3, rowEndIndex: 0, columns: ['total'] }] },
        {
            name: 'leading text',
            ranges: [
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['text'] },
                { rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] },
            ],
        },
        {
            name: 'intervening text',
            ranges: [
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
                { rowStartIndex: 2, rowEndIndex: 3, columns: ['text'] },
                { rowStartIndex: 2, rowEndIndex: 3, columns: ['total'] },
            ],
        },
        {
            name: 'trailing text',
            ranges: [
                { rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] },
                { rowStartIndex: 0, rowEndIndex: 3, columns: ['text'] },
            ],
        },
        { name: 'multiple columns', ranges: [{ rowStartIndex: 0, rowEndIndex: 3, columns: ['total', 'total2'] }] },
        { name: 'read-only row', ranges: [{ rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] }], readOnlyRow: 2 },
        { name: 'batch', ranges: [{ rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] }], batch: true },
    ];

    test.each(boundaryLayouts.flatMap((layout) => [1, 2, 3, 4].map((reference) => ({ ...layout, reference }))))(
        'bulk edit boundary compatibility: $name, reference r$reference',
        async ({ ranges, reference, readOnlyRow, batch }) => {
            const api = await createGrid('fx-bulk-edit-boundary-compatibility', {
                cellSelection: true,
                defaultColDef: { allowFormula: true, editable: ({ node }) => node.rowIndex !== readOnlyRow },
                rowData: bulkEditRowData(4).map((row) => ({ ...row, total2: null, text: null })),
                columnDefs: [
                    ...bulkEditColumnDefs,
                    { field: 'total2' },
                    { field: 'text', allowFormula: false, cellDataType: 'text' },
                ],
            });
            const initialFormula = `=REF(COLUMN("a"),ROW("r${reference}"))`;
            const expected: Record<'total' | 'total2' | 'text', string | null>[] = Array.from(
                { length: 4 },
                (_, i) => ({
                    total: i === 0 ? initialFormula : null,
                    total2: null,
                    text: null,
                })
            );
            let nextReference = reference;
            for (const range of ranges) {
                const start = Math.min(range.rowStartIndex, range.rowEndIndex);
                const end = Math.max(range.rowStartIndex, range.rowEndIndex);
                for (let row = start; row <= end; row++) {
                    for (const [index, column] of range.columns.entries()) {
                        if (row !== readOnlyRow) {
                            expected[row][column] =
                                `=REF(COLUMN("${index === 0 ? 'a' : 'b'}"),ROW("r${nextReference}"))`;
                        }
                    }
                    if (range.columns.some((column) => column !== 'text')) {
                        nextReference = Math.min(nextReference + 1, 4);
                    }
                }
            }

            if (batch) {
                api.startBatchEdit();
            }
            await bulkEditFormula(api, 0, initialFormula, ranges);
            if (batch) {
                api.commitBatchEdit();
            }

            for (let row = 0; row < 4; row++) {
                expect(api.getRowNode(`r${row + 1}`)!.data).toEqual({
                    id: `r${row + 1}`,
                    a: row + 1,
                    b: (row + 1) * 10,
                    ...expected[row],
                });
            }
        }
    );

    test.each([false, true])(
        'bulk edit retains valid refs across filtered and pinned boundaries (split=%s)',
        async (split) => {
            const api = await createGrid('fx-bulk-edit-filtered-pinned-limit', {
                cellSelection: true,
                rowData: bulkEditRowData(6),
                columnDefs: bulkEditColumnDefs,
                pinnedTopRowData: [
                    { id: 'pt1', total: null },
                    { id: 'pt2', total: null },
                ],
                pinnedBottomRowData: [
                    { id: 'pb1', total: null },
                    { id: 'pb2', total: null },
                ],
            });
            const filterChanged = waitForEvent('filterChanged', api);
            api.setFilterModel({
                a: {
                    filterType: 'number',
                    operator: 'OR',
                    conditions: [1, 3, 4].map((filter) => ({ filterType: 'number', type: 'equals', filter })),
                },
            });
            await filterChanged;

            const ranges: CellRangeParams[] = split
                ? [
                      {
                          rowStartIndex: 0,
                          rowStartPinned: 'top',
                          rowEndIndex: 1,
                          rowEndPinned: 'top',
                          columns: ['total'],
                      },
                      { rowStartIndex: 0, rowEndIndex: 0, columns: ['total'] },
                      { rowStartIndex: 1, rowEndIndex: 2, columns: ['total'] },
                      {
                          rowStartIndex: 0,
                          rowStartPinned: 'bottom',
                          rowEndIndex: 1,
                          rowEndPinned: 'bottom',
                          columns: ['total'],
                      },
                  ]
                : [
                      {
                          rowStartIndex: 0,
                          rowStartPinned: 'top',
                          rowEndIndex: 1,
                          rowEndPinned: 'bottom',
                          columns: ['total'],
                      },
                  ];
            await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r3"))', ranges);

            const nodes = [
                api.getPinnedTopRow(0)!,
                api.getPinnedTopRow(1)!,
                api.getRowNode('r1')!,
                api.getRowNode('r3')!,
                api.getRowNode('r4')!,
                api.getPinnedBottomRow(0)!,
                api.getPinnedBottomRow(1)!,
            ];
            // A two-row jump from r5 cannot resolve r7; the following one-row step can still reach r6.
            const expectedRefs = [3, 4, 5, 5, 6, 6, 6];
            expect(nodes.map((node) => node.data.total)).toEqual(
                expectedRefs.map((row) => `=REF(COLUMN("a"),ROW("r${row}"))`)
            );
            expect(nodes.map((rowNode) => api.getCellValue({ rowNode, colKey: 'total', useFormatter: false }))).toEqual(
                expectedRefs
            );
            for (const id of ['r2', 'r5', 'r6']) {
                expect(api.getRowNode(id)!.data.total).toBeNull();
            }
        }
    );

    test('bulk edit at a row boundary remains one undoable operation across ranges', async () => {
        const events: string[] = [];
        const api = await createGrid('fx-bulk-edit-boundary-undo', {
            cellSelection: true,
            undoRedoCellEditing: true,
            rowData: bulkEditRowData(4),
            columnDefs: bulkEditColumnDefs,
            onBulkEditingStarted: () => events.push('start'),
            onBulkEditingStopped: () => events.push('stop'),
        });

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r3"))', [
            { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
            { rowStartIndex: 2, rowEndIndex: 3, columns: ['total'] },
        ]);

        const nodes = [1, 2, 3, 4].map((row) => api.getRowNode(`r${row}`)!);
        const formulas = [3, 4, 4, 4].map((row) => `=REF(COLUMN("a"),ROW("r${row}"))`);
        expect(nodes.map((node) => node.data.total)).toEqual(formulas);
        expect(events).toEqual(['start', 'stop']);
        expect(api.getCurrentUndoSize()).toBe(1);

        api.undoCellEditing();
        expect(nodes.map((node) => node.data.total)).toEqual([null, null, null, null]);
        api.redoCellEditing();
        expect(nodes.map((node) => node.data.total)).toEqual(formulas);
    });

    test('bulk edit across two ranges continues the formula offset from one range into the next', async () => {
        const api = await createGrid('fx-bulk-edit-multi-range', {
            cellSelection: true,
            rowData: bulkEditRowData(4),
            columnDefs: bulkEditColumnDefs,
        });

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
            { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
            { rowStartIndex: 3, rowEndIndex: 3, columns: ['total'] },
        ]);

        // The ranges shift as one run: the second range carries the two rows the first shifted by, so
        // r4 references r3 (33) rather than restarting at the typed formula (11). The rows skipped
        // between the ranges do not count - only the rows actually written to advance the offset.
        await new GridRows(api, 'after bulk edit across two ranges', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:22
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:null
            └── LEAF id:r4 row-number:"4" a:4 b:40 total:33
        `);
    });

    test('bulk edit across two adjacent ranges shifts every row as if the ranges were one', async () => {
        const api = await createGrid('fx-bulk-edit-adjacent-ranges', {
            cellSelection: true,
            rowData: bulkEditRowData(4),
            columnDefs: bulkEditColumnDefs,
        });

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
            { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
            { rowStartIndex: 2, rowEndIndex: 3, columns: ['total'] },
        ]);

        await new GridRows(api, 'after bulk edit across two adjacent ranges', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:22
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:33
            └── LEAF id:r4 row-number:"4" a:4 b:40 total:44
        `);
    });

    test.each([
        {
            name: 'gap at the first boundary',
            ranges: [
                [0, 0],
                [1, 3],
            ],
        },
        {
            name: 'gap at the second boundary',
            ranges: [
                [0, 1],
                [2, 3],
            ],
        },
        {
            name: 'gaps at multiple boundaries',
            ranges: [
                [0, 0],
                [1, 1],
                [2, 3],
            ],
        },
    ])('bulk edit across filtered adjacent ranges: $name', async ({ ranges }) => {
        const api = await createGrid('fx-bulk-edit-filtered-adjacent', {
            cellSelection: true,
            rowData: bulkEditRowData(6),
            columnDefs: bulkEditColumnDefs,
        });

        const filterChanged = waitForEvent('filterChanged', api);
        api.setFilterModel({
            a: {
                filterType: 'number',
                operator: 'AND',
                conditions: [
                    { filterType: 'number', type: 'notEqual', filter: 2 },
                    { filterType: 'number', type: 'notEqual', filter: 4 },
                ],
            },
        });
        await filterChanged;

        await bulkEditFormula(
            api,
            0,
            '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))',
            ranges.map(([rowStartIndex, rowEndIndex]) => ({ rowStartIndex, rowEndIndex, columns: ['total'] }))
        );

        await new GridRows(api, 'after bulk edit across filtered adjacent ranges', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:11
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:33
            ├── LEAF id:r5 row-number:"5" a:5 b:50 total:55
            └── LEAF id:r6 row-number:"6" a:6 b:60 total:66
        `);
        for (const id of ['r1', 'r3', 'r5', 'r6']) {
            expect(api.getRowNode(id)!.data.total).toBe(`=REF(COLUMN("a"),ROW("${id}"))+REF(COLUMN("b"),ROW("${id}"))`);
        }
        for (const id of ['r2', 'r4']) {
            expect(api.getRowNode(id)!.data.total).toBeNull();
        }
    });

    test.each([
        { name: 'body to bottom pinned', top: false, split: false, visibleRows: [1, 3, 5], batch: false },
        { name: 'split body and bottom pinned ranges', top: false, split: true, visibleRows: [1, 3, 5], batch: false },
        {
            name: 'top pinned through body to bottom pinned',
            top: true,
            split: false,
            visibleRows: [1, 3, 5],
            batch: false,
        },
        {
            name: 'split top, body and bottom pinned ranges',
            top: true,
            split: true,
            visibleRows: [1, 3, 5],
            batch: false,
        },
        {
            name: 'consecutive body rows to bottom pinned',
            top: false,
            split: false,
            visibleRows: [1, 2, 3],
            batch: false,
        },
        { name: 'batch edit body to bottom pinned', top: false, split: false, visibleRows: [1, 3, 5], batch: true },
    ])(
        'bulk edit preserves formula progression across pinned rows: $name',
        async ({ top, split, visibleRows, batch }) => {
            const api = await createGrid('fx-bulk-edit-pinned-boundary', {
                cellSelection: true,
                rowData: bulkEditRowData(9),
                columnDefs: bulkEditColumnDefs,
                pinnedTopRowData: top
                    ? [
                          { id: 'pt1', total: null },
                          { id: 'pt2', total: null },
                      ]
                    : [],
                pinnedBottomRowData: [
                    { id: 'pb1', total: null },
                    { id: 'pb2', total: null },
                ],
            });

            const filterChanged = waitForEvent('filterChanged', api);
            api.setFilterModel({
                a: {
                    filterType: 'number',
                    operator: 'OR',
                    conditions: visibleRows.map((filter) => ({ filterType: 'number', type: 'equals', filter })),
                },
            });
            await filterChanged;
            expect(
                Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i)!.id)
            ).toEqual(visibleRows.map((row) => `r${row}`));

            const ranges: CellRangeParams[] = [];
            if (split) {
                if (top) {
                    ranges.push({
                        rowStartIndex: 0,
                        rowStartPinned: 'top',
                        rowEndIndex: 1,
                        rowEndPinned: 'top',
                        columns: ['total'],
                    });
                }
                ranges.push(
                    { rowStartIndex: 0, rowEndIndex: 2, columns: ['total'] },
                    {
                        rowStartIndex: 0,
                        rowStartPinned: 'bottom',
                        rowEndIndex: 1,
                        rowEndPinned: 'bottom',
                        columns: ['total'],
                    }
                );
            } else {
                ranges.push({
                    rowStartIndex: 0,
                    rowStartPinned: top ? 'top' : null,
                    rowEndIndex: 1,
                    rowEndPinned: 'bottom',
                    columns: ['total'],
                });
            }

            if (batch) {
                api.startBatchEdit();
            }
            await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', ranges);
            if (batch) {
                api.commitBatchEdit();
            }

            const topRowCount = top ? 2 : 0;
            const nodes = [
                ...Array.from({ length: topRowCount }, (_, i) => api.getPinnedTopRow(i)!),
                ...visibleRows.map((row) => api.getRowNode(`r${row}`)!),
                api.getPinnedBottomRow(0)!,
                api.getPinnedBottomRow(1)!,
            ];
            const lastBodyRef = visibleRows[2] + topRowCount;
            const expectedRefs = [
                ...Array.from({ length: topRowCount }, (_, i) => i + 1),
                ...visibleRows.map((row) => row + topRowCount),
                lastBodyRef + 1,
                lastBodyRef + 2,
            ];
            expect(nodes.map((node) => node.data.total)).toEqual(
                expectedRefs.map((row) => `=REF(COLUMN("a"),ROW("r${row}"))+REF(COLUMN("b"),ROW("r${row}"))`)
            );
            expect(nodes.map((rowNode) => api.getCellValue({ rowNode, colKey: 'total', useFormatter: false }))).toEqual(
                expectedRefs.map((row) => row * 11)
            );
            for (let row = 1; row <= 9; row++) {
                if (!visibleRows.includes(row)) {
                    expect(api.getRowNode(`r${row}`)!.data.total).toBeNull();
                }
            }
        }
    );

    test.each([false, true])(
        'bulk edit retains the carried formula in text-only ranges without advancing it (batch=%s)',
        async (batch) => {
            const api = await createGrid('fx-bulk-edit-text-range', {
                cellSelection: true,
                rowData: bulkEditRowData(6).map((row) => ({ ...row, text: null })),
                columnDefs: [...bulkEditColumnDefs, { field: 'text', allowFormula: false, cellDataType: 'text' }],
            });

            if (batch) {
                api.startBatchEdit();
            }
            await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
                { rowStartIndex: 2, rowEndIndex: 3, columns: ['text'] },
                { rowStartIndex: 4, rowEndIndex: 5, columns: ['total'] },
            ]);
            if (batch) {
                api.commitBatchEdit();
            }

            const carriedFormula = '=REF(COLUMN("a"),ROW("r3"))+REF(COLUMN("b"),ROW("r3"))';
            for (const id of ['r3', 'r4']) {
                const rowNode = api.getRowNode(id)!;
                expect(api.getCellValue({ rowNode, colKey: 'text', useFormatter: false })).toBe(carriedFormula);
                expect(rowNode.data.total).toBeNull();
            }
            expect(api.getRowNode('r5')!.data.total).toBe(carriedFormula);
            expect(api.getCellValue({ rowNode: api.getRowNode('r5')!, colKey: 'total', useFormatter: false })).toBe(33);
            expect(api.getCellValue({ rowNode: api.getRowNode('r6')!, colKey: 'total', useFormatter: false })).toBe(44);
        }
    );

    test('bulk edit preserves filtered adjacency across an intervening text-only range', async () => {
        const api = await createGrid('fx-bulk-edit-filtered-text-range', {
            cellSelection: true,
            rowData: bulkEditRowData(4).map((row) => ({ ...row, text: null })),
            columnDefs: [...bulkEditColumnDefs, { field: 'text', allowFormula: false, cellDataType: 'text' }],
        });

        const filterChanged = waitForEvent('filterChanged', api);
        api.setFilterModel({ a: { filterType: 'number', type: 'notEqual', filter: 2 } });
        await filterChanged;

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
            { rowStartIndex: 0, rowEndIndex: 0, columns: ['total'] },
            { rowStartIndex: 0, rowEndIndex: 0, columns: ['text'] },
            { rowStartIndex: 1, rowEndIndex: 2, columns: ['total'] },
        ]);

        expect(api.getRowNode('r1')!.data.text).toBe('=REF(COLUMN("a"),ROW("r2"))+REF(COLUMN("b"),ROW("r2"))');
        for (const id of ['r1', 'r3', 'r4']) {
            expect(api.getRowNode(id)!.data.total).toBe(`=REF(COLUMN("a"),ROW("${id}"))+REF(COLUMN("b"),ROW("${id}"))`);
        }
        expect(api.getRowNode('r2')!.data.total).toBeNull();
    });

    test('bulk edit preserves progression when ranges are created from bottom to top', async () => {
        const api = await createGrid('fx-bulk-edit-reverse-ranges', {
            cellSelection: true,
            rowData: bulkEditRowData(4),
            columnDefs: bulkEditColumnDefs,
        });

        await bulkEditFormula(api, 0, '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))', [
            { rowStartIndex: 3, rowEndIndex: 3, columns: ['total'] },
            { rowStartIndex: 0, rowEndIndex: 1, columns: ['total'] },
        ]);

        await new GridRows(api, 'after bulk edit across reversed ranges', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:22
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:33
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:null
            └── LEAF id:r4 row-number:"4" a:4 b:40 total:11
        `);
    });

    test('bulk edit measures the formula offset from the top of the range, not the edited cell', async () => {
        const api = await createGrid('fx-bulk-edit-anchor-mid-range', {
            cellSelection: true,
            rowData: bulkEditRowData(6),
            columnDefs: bulkEditColumnDefs,
        });

        // The edited cell is the third row of a range that starts at r1.
        await bulkEditFormula(api, 2, '=REF(COLUMN("a"),ROW("r3"))+REF(COLUMN("b"),ROW("r3"))', [
            { rowStartIndex: 0, rowEndIndex: 3, columns: ['total'] },
        ]);

        // Pre-existing behaviour, preserved deliberately: the range's start row keeps the typed
        // formula and every row below it - including the edited cell itself - is shifted by its
        // offset from the range top, so r3 ends up referencing r5.
        await new GridRows(api, 'after bulk edit (anchor mid-range)', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" a:1 b:10 total:33
            ├── LEAF id:r2 row-number:"2" a:2 b:20 total:44
            ├── LEAF id:r3 row-number:"3" a:3 b:30 total:55
            ├── LEAF id:r4 row-number:"4" a:4 b:40 total:66
            ├── LEAF id:r5 row-number:"5" a:5 b:50 total:null
            └── LEAF id:r6 row-number:"6" a:6 b:60 total:null
        `);
    });

    // A normalising parser is the discriminating input: without one the value round-trips unchanged
    // and an untouched commit looks correct whether or not it is guarded.
    test('opening and closing a formula cell without typing does not run the value parser', async () => {
        const api = await createGrid('untouched-commit', {
            columnDefs: [{ field: 'a', valueParser: (p) => String(p.newValue).toUpperCase() }],
            rowData: [{ id: 'r0', a: 'abc' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await started;

        const stopped = waitForEvent('cellEditingStopped', api);
        api.stopEditing();
        await stopped;

        await new GridRows(api, 'untouched formula cell keeps its value', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r0 row-number:"1" a:"abc"
        `);
    });

    // `agSetEditValue` is the `setDataValue(..., 'edit')` path, so it is handed a model value that
    // has already been parsed; running the column parser over it again would parse it twice.
    test('a value pushed into an open formula editor commits without re-parsing', async () => {
        const api = await createGrid('typed-commit', {
            columnDefs: [{ field: 'a', valueParser: (p) => String(p.newValue).toUpperCase() }],
            rowData: [{ id: 'r0', a: 'abc' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await started;

        const [editor] = api.getCellEditorInstances() as unknown as [{ agSetEditValue?: (v: unknown) => void }];
        editor?.agSetEditValue?.('xyz');

        const stopped = waitForEvent('cellEditingStopped', api);
        api.stopEditing();
        await stopped;

        await new GridRows(api, 'pushed formula cell value is not re-parsed', gridRowsOpts).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r0 row-number:"1" a:"xyz"
        `);
    });

    test('column headers show their formula reference only while a cell of a formula column is being edited', async () => {
        const api = await createGrid('header-references', {
            columnDefs: [{ field: 'a' }, { field: 'b', allowFormula: false }, { field: 'c' }],
            rowData: [{ id: 'r0', a: 'x', b: 'y', c: 'z' }],
        });
        const shownReferences = () =>
            Array.from(
                getGridElement(api)!.querySelectorAll('.ag-header-cell[col-id] .ag-header-col-ref:not(.ag-hidden)'),
                (ref) => ref.closest('.ag-header-cell')!.getAttribute('col-id')
            );
        const flush = async () => {
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
        };

        expect(shownReferences()).toEqual([]);

        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await waitFor(() => expect(shownReferences()).toEqual(['a', 'b', 'c']), { timeout: 1000 });

        api.stopEditing();
        await waitFor(() => expect(shownReferences()).toEqual([]), { timeout: 1000 });

        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await waitFor(() => expect(api.getEditingCells().map((cell) => cell.colId)).toEqual(['b']), {
            timeout: 1000,
        });
        await flush();
        expect(shownReferences()).toEqual([]);
        api.stopEditing();
    });

    test('column headers appearing while a formula cell is being edited show their reference at once, and hide it when editing stops', async () => {
        const api = await createGrid('header-references-appearing', {
            columnDefs: [{ field: 'a' }, { field: 'h', hide: true }, { field: 'b' }, { field: 'c' }],
            rowData: [{ id: 'r0', a: 'x', h: 'w', b: 'y', c: 'z' }],
        });
        const shownReferences = () =>
            Array.from(
                getGridElement(api)!.querySelectorAll('.ag-header-cell[col-id] .ag-header-col-ref:not(.ag-hidden)'),
                (ref) => ref.closest('.ag-header-cell')!.getAttribute('col-id')
            );
        const editingColIds = () => api.getEditingCells().map((cell) => cell.colId);

        api.startEditingCell({ rowIndex: 0, colKey: 'a' });
        await waitFor(() => expect(shownReferences()).toEqual(['a', 'b', 'c']), { timeout: 1000 });

        api.setColumnsVisible(['h'], true);
        await waitFor(() => expect(shownReferences()).toEqual(['a', 'h', 'b', 'c']), { timeout: 1000 });
        expect(editingColIds()).toEqual(['a']);

        api.setGridOption('columnDefs', [
            { field: 'a' },
            { field: 'h', hide: false },
            { field: 'b' },
            { field: 'c' },
            { field: 'd' },
        ]);
        await waitFor(() => expect(shownReferences()).toEqual(['a', 'h', 'b', 'c', 'd']), { timeout: 1000 });
        expect(editingColIds()).toEqual(['a']);

        api.stopEditing();
        await waitFor(() => expect(shownReferences()).toEqual([]), { timeout: 1000 });
        const headerColIds = Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell[col-id]'), (header) =>
            header.getAttribute('col-id')
        );
        expect(headerColIds).toEqual(['ag-Grid-RowNumbersColumn', 'a', 'h', 'b', 'c', 'd']);
    });

    // Inside a shadow root the page's focused element is the host, never the editor, so focus is read through the grid's root.
    test('typing a function name in a formula cell of a grid inside a shadow root suggests the matching functions', async () => {
        const host = document.body.appendChild(document.createElement('div'));
        onTestFinished(() => host.remove());
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const api = await gridsManager.createGridAndWait(shadowRoot.appendChild(document.createElement('div')), {
            defaultColDef: { allowFormula: true, editable: true },
            rowData: [{ id: 'r1', a: 2, b: null }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;
        const editor = shadowRoot.querySelector<HTMLTextAreaElement>('.ag-formula-input-field textarea')!;
        await userEvent.type(editor, '=SU');

        await waitFor(() =>
            expect(
                Array.from(shadowRoot.querySelectorAll('.ag-autocomplete-row-label'), (label) => label.textContent)
            ).toContain('SUM')
        );
        await waitFor(() =>
            expect(
                shadowRoot.getElementById(editor.getAttribute('aria-activedescendant') ?? '')?.textContent?.trim()
            ).toBe('SUM')
        );
        await userEvent.keyboard('{Enter}');
        expect(editor.value).toBe('=SUM(');
    });

    test('the outline of a range referenced by the formula being edited takes its reference colour', async () => {
        const api = await createGrid('fx-editor-range-outline-colour', {
            cellSelection: true,
            rowData: [
                { id: 'r1', a: 1, b: 2, out: '=SUM(A1:B2)' },
                { id: 'r2', a: 3, b: 4, out: null },
            ],
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'out' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'out' });
        await started;

        await waitFor(() =>
            expect(
                getGridElement(api)!.querySelectorAll('.ag-row .ag-range-overlay.ag-formula-range-color-1')
            ).toHaveLength(2)
        );
    });

    test('the formula editor is a named combobox that is collapsed when no suggestions show', async () => {
        const api = await createGrid('fx-editor-aria-name', {
            rowData: [{ id: 'r1', a: 2, b: '=A1' }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;
        const editor = document.querySelector<HTMLTextAreaElement>('.ag-formula-input-field textarea')!;

        expect(editor.value).toBe('=A1');
        expect(editor.getAttribute('aria-label')).toBe('B');
        expect(editor.getAttribute('role')).toBe('combobox');
        expect(editor.getAttribute('aria-autocomplete')).toBe('list');
        expect(editor.getAttribute('aria-haspopup')).toBe('listbox');
        expect(editor.getAttribute('aria-expanded')).toBe('false');
        expect(editor.hasAttribute('aria-controls')).toBe(false);
        expect(editor.hasAttribute('aria-activedescendant')).toBe(false);
    });

    test('the formula editor exposes the function suggestions and the highlighted one while they show', async () => {
        const api = await createGrid('fx-editor-aria-suggestions', {
            rowData: [{ id: 'r1', a: 2, b: null }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;
        const editor = document.querySelector<HTMLTextAreaElement>('.ag-formula-input-field textarea')!;
        const activeOption = () => document.getElementById(editor.getAttribute('aria-activedescendant') ?? '');
        const activeOptionLabel = () => activeOption()?.textContent?.trim();

        await userEvent.type(editor, '=SU');

        await waitFor(() => expect(activeOptionLabel()).toBe('SUM'));
        expect(editor.getAttribute('aria-expanded')).toBe('true');
        expect(document.getElementById(editor.getAttribute('aria-controls')!)?.getAttribute('role')).toBe('listbox');
        expect(activeOption()?.getAttribute('role')).toBe('option');
        expect(activeOption()?.getAttribute('aria-selected')).toBe('true');

        const firstOption = activeOption()!;
        await userEvent.keyboard('{ArrowDown}');
        await waitFor(() => expect(activeOption()?.getAttribute('aria-posinset')).toBe('2'));
        expect(activeOption()).not.toBe(firstOption);
        expect(activeOption()?.getAttribute('aria-selected')).toBe('true');

        await userEvent.keyboard('{Escape}');
        expect(editor.getAttribute('aria-expanded')).toBe('false');
        expect(editor.hasAttribute('aria-controls')).toBe(false);
        expect(editor.hasAttribute('aria-activedescendant')).toBe(false);

        await userEvent.type(editor, 'M');
        await waitFor(() => expect(editor.getAttribute('aria-expanded')).toBe('true'));
        await userEvent.keyboard('{Tab}');
        expect(editor.value).toBe('=SUM(');
        expect(editor.getAttribute('aria-expanded')).toBe('false');
        expect(editor.hasAttribute('aria-activedescendant')).toBe(false);
    });

    test('the formula editor falls back to the localised "Input Editor" name when the column has no display name', async () => {
        const api = await createGrid('fx-editor-aria-name-fallback', {
            rowData: [{ id: 'r1', a: 2, b: '=A1' }],
            columnDefs: [{ field: 'a' }, { field: 'b', headerName: '' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;
        const editor = document.querySelector<HTMLTextAreaElement>('.ag-formula-input-field textarea')!;

        expect(editor.getAttribute('aria-label')).toBe('Input Editor');
    });

    test('the formula editor references a function suggestion that only renders once scrolled into view', async () => {
        onTestFinished(() => mockGridLayout.resetOptions());
        mockGridLayout.asyncScrollEvents = true;

        const formulaFuncs: GridOptions['formulaFuncs'] = {};
        for (let i = 0; i < 30; ++i) {
            formulaFuncs[`ZTEST${String(i).padStart(2, '0')}`] = { func: () => i };
        }
        const api = await createGrid('fx-editor-aria-scrolled-suggestion', {
            rowData: [{ id: 'r1', a: 2, b: null }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            formulaFuncs,
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;
        const editor = document.querySelector<HTMLTextAreaElement>('.ag-formula-input-field textarea')!;
        const activeOptionLabel = () =>
            document.getElementById(editor.getAttribute('aria-activedescendant') ?? '')?.textContent?.trim();

        await userEvent.type(editor, '=ZTEST');
        await waitFor(() => expect(activeOptionLabel()).toBe('ZTEST00'));
        expect(document.querySelector('[aria-posinset="12"]')).toBeNull();

        // Held down, the key outpaces the scrolls it causes, so the target row renders only afterwards.
        await userEvent.setup({ delay: null }).keyboard('{ArrowDown>11/}');

        await waitFor(() => expect(activeOptionLabel()).toBe('ZTEST11'));
    });

    test('returning to a formula editor in a grid inside a shadow root after picking a reference puts the caret at the end', async () => {
        const host = document.body.appendChild(document.createElement('div'));
        const outside = document.body.appendChild(document.createElement('button'));
        onTestFinished(() => {
            host.remove();
            outside.remove();
        });
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const api = await gridsManager.createGridAndWait(shadowRoot.appendChild(document.createElement('div')), {
            defaultColDef: { allowFormula: true, editable: true },
            cellSelection: true,
            rowData: [{ id: 'r1', a: 2, b: null }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
        });

        const started = waitForEvent('cellEditingStarted', api);
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        await started;
        const editor = shadowRoot.querySelector<HTMLTextAreaElement>('.ag-formula-input-field textarea')!;
        await userEvent.type(editor, '=1+*2');
        await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');

        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columns: ['a'] });
        await waitFor(() => expect(editor.value).toBe('=1+A1*2'));
        await waitFor(() => expect(editor.selectionStart).toBe('=1+A1'.length));
        await asyncSetTimeout(0);

        outside.focus();
        editor.focus();
        expect(editor.selectionStart).toBe('=1+A1*2'.length);
    });
});
