import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, TestGridsManager } from 'ag-test-utils';

import type { ColDef, ColSpanParams, GridApi, GridOptions, NavigateToNextCellParams } from 'ag-grid-community';
import {
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    GridStateModule,
    KeyCode,
    PinnedRowModule,
    RenderApiModule,
    ScrollApiModule,
    TextEditorModule,
    UndoRedoEditModule,
    getGridElement,
} from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

import {
    dispatchKeyDown,
    getActiveCellColId,
    getFocusedColId,
    getFocusedRowIndex,
    getFocusedRowPinned,
} from '../navigation/navigation-test-utils';

interface RowData {
    a: string;
    b: string;
    c: string;
}

/**
 * Column spanning setup: column 'a' spans over 'b' on odd rows.
 * Row 0: a(1), b(1), c(1)  — no spanning
 * Row 1: a(2), b hidden,   c(1)  — a spans over b
 * Row 2: a(1), b(1), c(1)  — no spanning
 * Row 3: a(2), b hidden,   c(1)  — a spans over b
 */
function makeColumnDefs(): ColDef<RowData>[] {
    return [
        {
            field: 'a',
            colId: 'a',
            colSpan: (params) => (params.node!.rowIndex! % 2 === 1 ? 2 : 1),
        },
        { field: 'b', colId: 'b' },
        { field: 'c', colId: 'c' },
    ];
}

describe('Column Spanning Keyboard Navigation', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelApiModule,
            ClientSideRowModelModule,
            GridStateModule,
            PinnedRowModule,
            RenderApiModule,
            ScrollApiModule,
            TextEditorModule,
            UndoRedoEditModule,
            CellSelectionModule,
        ],
    });

    const createNavigationGrid = (gridOptions: GridOptions<RowData> = {}) =>
        gridsManager.createGrid<RowData>('myGrid', {
            columnDefs: makeColumnDefs(),
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
                { a: 'a2', b: 'b2', c: 'c2' },
            ],
            ...gridOptions,
        });

    afterEach(() => {
        gridsManager.reset();
    });

    test('Page Down normalises focus onto spanning cell (TC1)', async () => {
        // Row 0 has no spanning; row 1 has column 'a' spanning over 'b'.
        // Starting on col 'b' at row 0, Page Down should land on col 'a' at row 1
        // rather than the covered col 'b' that has no cell ctrl at row 1.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: makeColumnDefs(),
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
            ],
        } as GridOptions<RowData>);
        await new GridColumns(api, `Page Down normalises focus onto spanning cell (TC1) setup`).checkColumns(`
            CENTER
            ├── a "A" width:200
            ├── b "B" width:200
            └── c "C" width:200
        `);
        await new GridRows(api, `Page Down normalises focus onto spanning cell (TC1) setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);

        api.setFocusedCell(0, 'b');
        expect(getFocusedColId(api)).toBe('b');

        dispatchKeyDown(KeyCode.PAGE_DOWN);

        // Page Down moves one row down without layout (viewport height ≈ 0 → diff of +1).
        // Row 1 has col 'a' spanning over 'b' — focus must be normalised to 'a'.
        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');
        await new GridRows(api, `Page Down normalises focus onto spanning cell (TC1) final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);
    });

    test('Ctrl+Down normalises focus onto spanning cell on last row (TC2)', async () => {
        // 4-row grid where row 3 (last) is odd — 'a' spans over 'b' there.
        // Starting on col 'b' at row 0, Ctrl+Down should land on col 'a' at row 3.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: makeColumnDefs(),
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
                { a: 'a2', b: 'b2', c: 'c2' },
                { a: 'a3', b: 'b3', c: 'c3' },
            ],
        } as GridOptions<RowData>);
        await new GridColumns(api, `Ctrl+Down normalises focus onto spanning cell on last row (TC2) setup`)
            .checkColumns(`
                CENTER
                ├── a "A" width:200
                ├── b "B" width:200
                └── c "C" width:200
            `);
        await new GridRows(api, `Ctrl+Down normalises focus onto spanning cell on last row (TC2) setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            ├── LEAF id:1 a:"a1" b:"b1" c:"c1"
            ├── LEAF id:2 a:"a2" b:"b2" c:"c2"
            └── LEAF id:3 a:"a3" b:"b3" c:"c3"
        `);

        api.setFocusedCell(0, 'b');
        expect(getFocusedColId(api)).toBe('b');

        dispatchKeyDown(KeyCode.DOWN, { ctrlKey: true });

        expect(getFocusedRowIndex(api)).toBe(3);
        expect(getFocusedColId(api)).toBe('a');
        await new GridRows(api, `Ctrl+Down normalises focus onto spanning cell on last row (TC2) final state`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
                ├── LEAF id:1 a:"a1" b:"b1" c:"c1"
                ├── LEAF id:2 a:"a2" b:"b2" c:"c2"
                └── LEAF id:3 a:"a3" b:"b3" c:"c3"
            `
        );
    });

    test('Arrow Right from spanning cell skips covered columns (TC4)', async () => {
        // Row 1 has col 'a' spanning over 'b'. Pressing Right from 'a' at row 1
        // should skip the covered 'b' (no CellCtrl there) and land on 'c'.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: makeColumnDefs(),
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
            ],
        } as GridOptions<RowData>);
        await new GridColumns(api, `Arrow Right from spanning cell skips covered columns (TC4) setup`).checkColumns(`
            CENTER
            ├── a "A" width:200
            ├── b "B" width:200
            └── c "C" width:200
        `);
        await new GridRows(api, `Arrow Right from spanning cell skips covered columns (TC4) setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);

        api.setFocusedCell(1, 'a');
        expect(getFocusedColId(api)).toBe('a');

        dispatchKeyDown(KeyCode.RIGHT);

        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('c');
        await new GridRows(api, `Arrow Right from spanning cell skips covered columns (TC4) final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);
    });

    test('Arrow Left into spanning cell from column after the span (TC5)', async () => {
        // Row 1 has 'a' spanning over 'b'. Pressing Left from 'c' should skip the
        // non-existent 'b' cell and land on the spanning 'a'.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: makeColumnDefs(),
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
            ],
        } as GridOptions<RowData>);
        await new GridColumns(api, `Arrow Left into spanning cell from column after the span (TC5) setup`).checkColumns(
            `
                CENTER
                ├── a "A" width:200
                ├── b "B" width:200
                └── c "C" width:200
            `
        );
        await new GridRows(api, `Arrow Left into spanning cell from column after the span (TC5) setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);

        api.setFocusedCell(1, 'c');
        expect(getFocusedColId(api)).toBe('c');

        dispatchKeyDown(KeyCode.LEFT);

        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');
        await new GridRows(api, `Arrow Left into spanning cell from column after the span (TC5) final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);
    });

    test('Arrow Down onto spanning row stays on correct column (TC6)', async () => {
        // Starting on 'a' at row 0 (non-spanning), Down should land on row 1, col 'a'
        // which is the spanning cell itself — no normalisation needed, just verify
        // navigation is not broken by the colSpan definition on that row.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: makeColumnDefs(),
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
            ],
        } as GridOptions<RowData>);
        await new GridColumns(api, `Arrow Down onto spanning row stays on correct column (TC6) setup`).checkColumns(`
            CENTER
            ├── a "A" width:200
            ├── b "B" width:200
            └── c "C" width:200
        `);
        await new GridRows(api, `Arrow Down onto spanning row stays on correct column (TC6) setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);

        api.setFocusedCell(0, 'a');
        expect(getFocusedColId(api)).toBe('a');

        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');
        await new GridRows(api, `Arrow Down onto spanning row stays on correct column (TC6) final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);
    });

    test('Arrow Down preserves the column covered by a spanning cell', () => {
        const api = createNavigationGrid();

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');

        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('b');
    });

    test('Arrow Down onto a span in a pinned lane focuses the spanning cell', () => {
        const spanOddRows: ColDef<RowData>['colSpan'] = (params) => (params.node!.rowIndex! % 2 === 1 ? 2 : 1);
        const api = createNavigationGrid({
            columnDefs: [
                { field: 'a', colId: 'a', pinned: 'left', colSpan: spanOddRows },
                { field: 'b', colId: 'b', pinned: 'left' },
                { field: 'c', colId: 'c' },
                { colId: 'd', valueGetter: () => 'd', pinned: 'right', colSpan: spanOddRows },
                { colId: 'e', valueGetter: () => 'e', pinned: 'right' },
            ],
        });

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);
        expect(getFocusedColId(api)).toBe('a');

        api.setFocusedCell(0, 'e');
        dispatchKeyDown(KeyCode.DOWN);
        expect(getFocusedColId(api)).toBe('d');
    });

    test('Arrow Up preserves the column covered by a spanning cell', () => {
        const api = createNavigationGrid();

        api.setFocusedCell(2, 'b');
        dispatchKeyDown(KeyCode.UP);

        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');

        dispatchKeyDown(KeyCode.UP);

        expect(getFocusedRowIndex(api)).toBe(0);
        expect(getFocusedColId(api)).toBe('b');
    });

    test('Arrow Down preserves the covered column across consecutive spanning rows', () => {
        const columnDefs = makeColumnDefs();
        columnDefs[0].colSpan = (params) => (params.node!.rowIndex! === 0 || params.node!.rowIndex! === 3 ? 1 : 2);

        const api = createNavigationGrid({
            columnDefs,
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
                { a: 'a2', b: 'b2', c: 'c2' },
                { a: 'a3', b: 'b3', c: 'c3' },
            ],
        });

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);
        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('a');

        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(3);
        expect(getFocusedColId(api)).toBe('b');
    });

    test('navigateToNextCell receives the preserved column after entering a spanning cell', () => {
        const navigateToNextCell = vi.fn((params: NavigateToNextCellParams<RowData>) => params.nextCellPosition);
        const api = createNavigationGrid({ navigateToNextCell });

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);
        dispatchKeyDown(KeyCode.DOWN);

        const secondCall = navigateToNextCell.mock.calls[1][0];
        expect(secondCall.previousCellPosition.column.getColId()).toBe('a');
        expect(secondCall.nextCellPosition?.column.getColId()).toBe('b');
        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('b');
    });

    test('external focus changes clear the column covered by a spanning cell', () => {
        const api = createNavigationGrid();

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);
        api.setFocusedCell(1, 'a');
        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('a');
    });

    test('setFocusedCell on a column a span covers focuses the spanning cell and keeps the column for vertical moves', () => {
        const api = createNavigationGrid();
        const drawnColIds = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-row[row-index="1"] .ag-cell'), (cell) =>
                cell.getAttribute('col-id')
            );

        api.setFocusedCell(1, 'b');
        expect(getFocusedColId(api)).toBe('a');
        expect(getActiveCellColId()).toBe('a');

        api.redrawRows();
        expect(drawnColIds()).toEqual(['a', 'c']);

        dispatchKeyDown(KeyCode.DOWN);
        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('b');
    });

    test('redo restoring focus onto a column its value makes a span cover, from another cell, focuses the spanning cell', () => {
        const api = gridsManager.createGrid<RowData>('myGrid', {
            columnDefs: [
                { field: 'a', colSpan: (params) => (params.data!.b == null ? 2 : 1) },
                { field: 'b', editable: true },
                { field: 'c' },
            ],
            rowData: [{ a: 'a0', b: 'b0', c: 'c0' }],
            undoRedoCellEditing: true,
            cellSelection: true,
        });

        api.setFocusedCell(0, 'b');
        api.startEditingCell({ rowIndex: 0, colKey: 'b' });
        const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!;
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        api.stopEditing();
        api.undoCellEditing();
        api.setFocusedCell(0, 'c');

        api.redoCellEditing();

        expect(getFocusedColId(api)).toBe('a');
        expect(getActiveCellColId()).toBe('a');
        expect(api.getCellRanges()!.map((range) => range.columns.map((col) => col.getColId()))).toEqual([['a']]);
    });

    test('redo of a range delete whose start a span then covers focuses the spanning cell and restores the range', () => {
        const api = gridsManager.createGrid<RowData>('myGrid', {
            columnDefs: [
                { field: 'a', colSpan: (params) => (params.data!.b == null ? 2 : 1) },
                { field: 'b', editable: true },
                { field: 'c', editable: true },
            ],
            rowData: [{ a: 'a0', b: 'b0', c: 'c0' }],
            undoRedoCellEditing: true,
            cellSelection: true,
        });

        api.setFocusedCell(0, 'b');
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columnStart: 'b', columnEnd: 'c' });
        dispatchKeyDown(KeyCode.DELETE);
        api.undoCellEditing();
        api.setFocusedCell(0, 'c');

        api.redoCellEditing();

        expect(getFocusedColId(api)).toBe('a');
        expect(getActiveCellColId()).toBe('a');
        expect(api.getCellRanges()!.map((range) => range.columns.map((col) => col.getColId()))).toEqual([['b', 'c']]);
    });

    test('removing the focused row moves focus to the cell spanning its column in the row above', () => {
        const api = gridsManager.createGrid<RowData>('myGrid', {
            columnDefs: [{ field: 'a', colSpan: (params) => (params.data!.b == null ? 2 : 1) }, { field: 'b' }],
            rowData: [
                { a: 'a0', b: null!, c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
            ],
            getRowId: (params) => params.data.a,
        });

        api.setFocusedCell(1, 'b');
        api.applyTransaction({ remove: [{ a: 'a1' } as RowData] });

        expect(getFocusedRowIndex(api)).toBe(0);
        expect(getFocusedColId(api)).toBe('a');
        expect(getActiveCellColId()).toBe('a');
    });

    test('setState restoring focus onto a column a span covers focuses the spanning cell', async () => {
        const api = createNavigationGrid();

        api.setState({ focusedCell: { colId: 'b', rowIndex: 1, rowPinned: null } });
        await waitFor(() => expect(api.getFocusedCell()).toBeTruthy());

        expect(getFocusedColId(api)).toBe('a');
        expect(getActiveCellColId()).toBe('a');
        dispatchKeyDown(KeyCode.DOWN);
        expect(getFocusedColId(api)).toBe('b');
    });

    test('setFocusedCell on a column covered by a span that was shown over the focused cell focuses the spanning cell', () => {
        const api = createNavigationGrid({
            columnDefs: [
                { field: 'a', colId: 'a', hide: true, colSpan: () => 3 },
                { field: 'b', colId: 'b' },
                { field: 'c', colId: 'c' },
            ],
        });

        api.setFocusedCell(0, 'b');
        api.setColumnsVisible(['a'], true);
        api.setFocusedCell(0, 'c');

        expect(getFocusedColId(api)).toBe('a');
    });

    describe('straight after a data change moves the span', () => {
        interface SpanRow {
            id: string;
            span: number;
            b: string;
            c: string;
        }

        const createSpanGrid = (span: number) => {
            const api = gridsManager.createGrid<SpanRow>('myGrid', {
                columnDefs: [
                    {
                        field: 'span',
                        editable: true,
                        valueParser: (params) => Number(params.newValue),
                        colSpan: (params) => params.data!.span,
                    },
                    { field: 'b', editable: true },
                    { field: 'c', editable: true },
                ],
                rowData: [{ id: 'r0', span, b: 'b0', c: 'c0' }],
                getRowId: (params) => params.data.id,
            });
            api.flushAllAnimationFrames();
            api.setFocusedCell(0, 'span');
            return api;
        };

        const setSpan = (api: GridApi<SpanRow>, span: number) => {
            api.setFocusedCell(0, 'span');
            api.getRowNode('r0')!.setDataValue('span', span);
        };

        const editSpanThenTab = (api: GridApi<SpanRow>, span: number) => {
            api.setFocusedCell(0, 'span');
            api.startEditingCell({ rowIndex: 0, colKey: 'span' });
            const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!;
            input.focus();
            input.value = String(span);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            dispatchKeyDown(KeyCode.TAB);
            const editing = api.getEditingCells().map((cell) => cell.colId);
            api.stopEditing(true);
            return { focused: getFocusedColId(api), editing };
        };

        test('Tab and Arrow Right go past a span that grew and onto the column one that shrank uncovered', () => {
            const api = createSpanGrid(1);

            setSpan(api, 2);
            api.tabToNextCell();
            expect(getFocusedColId(api)).toBe('c');

            setSpan(api, 1);
            api.tabToNextCell();
            expect(getFocusedColId(api)).toBe('b');

            setSpan(api, 2);
            dispatchKeyDown(KeyCode.RIGHT);
            expect(getFocusedColId(api)).toBe('c');
        });

        test('Tab out of an edit that grows or shrinks the span edits the column after it', () => {
            const api = createSpanGrid(1);

            expect(editSpanThenTab(api, 2)).toEqual({ focused: 'c', editing: ['c'] });
            expect(editSpanThenTab(api, 1)).toEqual({ focused: 'b', editing: ['b'] });
        });

        test('setFocusedCell on the column a grown span covers focuses the spanning cell', () => {
            const api = createSpanGrid(1);
            api.getRowNode('r0')!.setDataValue('span', 2);

            api.setFocusedCell(0, 'b');

            expect(getFocusedColId(api)).toBe('span');
        });
    });

    test('setFocusedCell on a column a span covers in a pinned row focuses the spanning cell', () => {
        const api = createNavigationGrid({
            columnDefs: [
                { field: 'a', colId: 'a', colSpan: (params) => (params.node!.rowPinned ? 2 : 1) },
                { field: 'b', colId: 'b' },
                { field: 'c', colId: 'c' },
            ],
            pinnedTopRowData: [{ a: 'tp', b: 'tpb', c: 'tpc' }],
        });

        api.setFocusedCell(0, 'b', 'top');

        expect({ col: getFocusedColId(api), pinned: getFocusedRowPinned(api) }).toEqual({ col: 'a', pinned: 'top' });
    });

    test('setFocusedCell on a hidden column, with a span in the row, focuses that column', () => {
        const api = createNavigationGrid({
            columnDefs: [makeColumnDefs()[0], { field: 'b', colId: 'b', hide: true }, { field: 'c', colId: 'c' }],
        });

        api.setFocusedCell(1, 'b');

        expect(getFocusedColId(api)).toBe('b');
    });

    test('setFocusedCell on a covered column whose span is scrolled out of view to the left focuses the spanning column', () => {
        const api = createNavigationGrid({
            columnDefs: Array.from({ length: 40 }, (_, i) => ({
                colId: `c${i}`,
                width: 200,
                colSpan: i % 2 === 0 ? () => 2 : undefined,
            })),
            suppressColumnVirtualisation: false,
        });
        api.ensureColumnVisible('c38');
        expect(getGridElement(api)!.querySelector('.ag-row[row-index="0"] .ag-cell[col-id="c0"]')).toBeNull();

        api.setFocusedCell(0, 'c1');

        expect(getFocusedColId(api)).toBe('c0');
    });

    test('setFocusedCell resolves a covered column in each pinned section, a span stopping at the section edge', () => {
        const api = createNavigationGrid({
            columnDefs: [
                { colId: 'left', pinned: 'left', colSpan: () => 2 },
                { colId: 'c0' },
                { colId: 'c1', colSpan: () => 2 },
                { colId: 'c2' },
                { colId: 'r0', pinned: 'right', colSpan: () => 2 },
                { colId: 'r1', pinned: 'right' },
            ],
            pinnedTopRowData: [{ a: 'p', b: 'p', c: 'p' }],
        });

        api.setFocusedCell(0, 'c2', 'top');
        expect(getFocusedColId(api)).toBe('c1');
        expect(getFocusedRowPinned(api)).toBe('top');

        api.setFocusedCell(0, 'c0');
        expect(getFocusedColId(api)).toBe('c0');

        api.setFocusedCell(0, 'c2');
        expect(getFocusedColId(api)).toBe('c1');

        api.setFocusedCell(0, 'r1');
        expect(getFocusedColId(api)).toBe('r0');
    });

    test('setFocusedCell on a full-width row keeps the column asked for and asks no colSpan, rendered or not', () => {
        const colSpan = vi.fn((_params: ColSpanParams) => 2);
        const fullWidthIds = new Set(['a1', 'a99']);
        const api = createNavigationGrid({
            columnDefs: [
                { colId: 'a', field: 'a', colSpan },
                { colId: 'b', field: 'b' },
                { colId: 'c', field: 'c' },
            ],
            rowData: Array.from({ length: 100 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}` })),
            isFullWidthRow: ({ rowNode }) => !!rowNode.data && fullWidthIds.has(rowNode.data.a),
            fullWidthCellRenderer: () => 'full width',
            suppressRowVirtualisation: false,
        });
        const gridDiv = getGridElement(api)!;
        expect(gridDiv.querySelector('.ag-row[row-index="1"]')).not.toBeNull();
        expect(gridDiv.querySelector('.ag-row[row-index="99"]')).toBeNull();
        colSpan.mockClear();

        api.setFocusedCell(2, 'b');
        expect(getFocusedColId(api)).toBe('a');

        api.setFocusedCell(1, 'b');
        expect(getFocusedColId(api)).toBe('b');

        api.setFocusedCell(99, 'b');
        expect(getFocusedColId(api)).toBe('b');

        expect(gridDiv.querySelector('.ag-row[row-index="98"]')).toBeNull();
        api.setFocusedCell(98, 'b');
        expect(getFocusedColId(api)).toBe('a');

        expect(colSpan.mock.calls.filter(([p]) => fullWidthIds.has(p.data?.a))).toEqual([]);
    });

    test('restoring focusedCell state on a covered column of a row not rendered focuses the spanning column', async () => {
        const api = createNavigationGrid({
            columnDefs: [
                { colId: 'a', field: 'a', colSpan: () => 2 },
                { colId: 'b', field: 'b' },
                { colId: 'c', field: 'c' },
            ],
            rowData: Array.from({ length: 100 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}` })),
            suppressRowVirtualisation: false,
            initialState: { focusedCell: { colId: 'b', rowIndex: 99, rowPinned: null } },
        });

        await waitFor(() => expect(getFocusedRowIndex(api)).toBe(99));
        expect(getFocusedColId(api)).toBe('a');
    });

    test('horizontal navigation clears the column covered by a spanning cell', () => {
        const api = createNavigationGrid();

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);
        dispatchKeyDown(KeyCode.RIGHT);
        dispatchKeyDown(KeyCode.DOWN);

        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('c');
    });

    /** Where DOM focus is: a header and its column, a full-width row, a cell and the focused cell's row and column. */
    const focusState = (api: GridApi) => {
        const el = document.activeElement;
        const colId = el?.getAttribute('col-id');
        if (el?.classList.contains('ag-header-cell')) {
            return `header ${colId}`;
        }
        if (el?.classList.contains('ag-full-width-row')) {
            return `full width row ${el.getAttribute('row-index')}`;
        }
        return !el?.classList.contains('ag-cell')
            ? 'no cell'
            : `cell ${colId}, focused cell ${api.getFocusedCell()?.rowIndex} ${getFocusedColId(api)}`;
    };

    test('a covered column that is not navigable is not kept for Page or Ctrl+Up/Down, which do not judge navigability', () => {
        const fromLeftIntoSpan = (key: string, ctrlKey = false) => {
            // on row 0 'a' spans over 'b', which is never navigable
            const columnDefs = makeColumnDefs();
            columnDefs[0].colSpan = (params) => (params.node!.rowIndex === 0 ? 2 : 1);
            columnDefs[1].suppressNavigable = true;
            const rowData = Array.from({ length: 4 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}` }));
            const api = createNavigationGrid({ columnDefs, rowData });
            api.setFocusedCell(0, 'c');
            dispatchKeyDown(KeyCode.LEFT);
            dispatchKeyDown(key, { ctrlKey });
            const result = focusState(api);
            gridsManager.reset();
            return result;
        };

        expect({
            pageDown: fromLeftIntoSpan(KeyCode.PAGE_DOWN),
            ctrlDown: fromLeftIntoSpan(KeyCode.DOWN, true),
        }).toEqual({
            pageDown: 'cell a, focused cell 1 a',
            ctrlDown: 'cell a, focused cell 3 a',
        });
    });

    describe('editing across a column span', () => {
        const columnDefs: ColDef[] = [
            { field: 'athlete', editable: true },
            { field: 'country', colSpan: ({ data }) => (data.country === 'US' ? 2 : 1) },
            { field: 'sport', editable: true },
            { field: 'year', editable: true },
        ];

        test.each([
            ['US', 'athlete'],
            ['Jamaica', 'sport'],
        ])('Shift+Tab from year edits the previous editable cell for %s', (country, expected) => {
            const api = gridsManager.createGrid('myGrid', { columnDefs, rowData: [{ country }] });
            api.startEditingCell({ rowIndex: 0, colKey: 'year' });
            dispatchKeyDown(KeyCode.TAB, { shiftKey: true });

            expect(getActiveCellColId()).toBe(expected);
            expect(api.getEditingCells().map((cell) => cell.colId)).toEqual([expected]);
        });

        test('full-row editing cannot modify a read-only span through a covered editable column', () => {
            const row = { athlete: 'Phelps', country: 'US', sport: 'Swimming', year: '2012' };
            const api = gridsManager.createGrid('myGrid', { columnDefs, rowData: [row], editType: 'fullRow' });
            api.startEditingCell({ rowIndex: 0, colKey: 'athlete' });
            const inputs = getGridElement(api)!.querySelectorAll<HTMLInputElement>('.ag-cell-inline-editing input');
            const editing = api.getEditingCells().map((cell) => cell.colId);
            for (const input of inputs) {
                input.value = 'Changed';
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            dispatchKeyDown(KeyCode.ENTER);

            expect(row).toEqual({ athlete: 'Changed', country: 'US', sport: 'Swimming', year: 'Changed' });
            expect(editing).toEqual(['athlete', 'year']);
        });
    });

    test('Tab from the header onto a column that is not navigable steps on, unless navigateToNextCell returns null to stay', () => {
        const tabFromLastHeader = (navigateToNextCell?: () => null) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a', suppressNavigable: true }, { field: 'b', colSpan: () => 2 }, { field: 'c' }],
                rowData: [{ a: 'a0', b: 'b0', c: 'c0' }],
                navigateToNextCell,
            });
            api.setFocusedHeader('c');
            dispatchKeyDown(KeyCode.TAB);
            const active = document.activeElement;
            const focused = active?.classList.contains('ag-header-cell')
                ? `header ${active.getAttribute('col-id')}`
                : `cell ${getFocusedRowIndex(api)} ${getFocusedColId(api)}`;
            gridsManager.reset();
            return focused;
        };

        expect({ default: tabFromLastHeader(), vetoed: tabFromLastHeader(() => null) }).toEqual({
            default: 'cell 0 b',
            vetoed: 'header c',
        });
    });

    test('Ctrl+Left and Ctrl+Right go to the row edge on that side, in LTR and RTL', () => {
        const ctrlFromB = (key: string, enableRtl: boolean) => {
            const api = createNavigationGrid({ enableRtl });
            api.setFocusedCell(0, 'b');
            dispatchKeyDown(key, { ctrlKey: true });
            const result = focusState(api);
            gridsManager.reset();
            return result;
        };

        expect({
            ltrLeft: ctrlFromB(KeyCode.LEFT, false),
            ltrRight: ctrlFromB(KeyCode.RIGHT, false),
            rtlLeft: ctrlFromB(KeyCode.LEFT, true),
            rtlRight: ctrlFromB(KeyCode.RIGHT, true),
        }).toEqual({
            ltrLeft: 'cell a, focused cell 0 a',
            ltrRight: 'cell c, focused cell 0 c',
            rtlLeft: 'cell c, focused cell 0 c',
            rtlRight: 'cell a, focused cell 0 a',
        });
    });

    test('Ctrl+Right in a pinned row ignores the spans of the body row with the same index', () => {
        const columnDefs = makeColumnDefs();
        columnDefs[0].colSpan = (params) => (!params.node!.rowPinned && params.node!.rowIndex === 0 ? 3 : 1);
        columnDefs[0].suppressNavigable = true;
        const api = createNavigationGrid({ columnDefs, pinnedTopRowData: [{ a: 'tp', b: 'tpb', c: 'tpc' }] });

        api.setFocusedCell(0, 'b', 'top');
        dispatchKeyDown(KeyCode.RIGHT, { ctrlKey: true });

        expect({ focus: focusState(api), pinned: getFocusedRowPinned(api) }).toEqual({
            focus: 'cell c, focused cell 0 c',
            pinned: 'top',
        });
    });

    test('Ctrl+Down from a full-width row onto a spanning cell preserves the covered column', () => {
        const api = createNavigationGrid({
            columnDefs: [
                { colId: 'a', field: 'a', colSpan: (params) => (params.data?.a === 'a2' ? 2 : 1) },
                { colId: 'b', field: 'b' },
            ],
            isFullWidthRow: ({ rowNode }) => rowNode.data?.a === 'a1',
            fullWidthCellRenderer: () => 'full width',
        });

        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.DOWN);
        expect(focusState(api)).toBe('full width row 1');

        dispatchKeyDown(KeyCode.DOWN, { ctrlKey: true });
        expect(focusState(api)).toBe('cell a, focused cell 2 a');

        dispatchKeyDown(KeyCode.UP);
        dispatchKeyDown(KeyCode.UP);
        expect(focusState(api)).toBe('cell b, focused cell 0 b');
    });

    test('Arrow Down between rendered rows, or onto a full-width row, runs no colSpan callback', () => {
        const colSpanRows: number[] = [];
        const columnDefs = makeColumnDefs();
        columnDefs[0].colSpan = (params) => {
            colSpanRows.push(params.node!.rowIndex!);
            return 1;
        };
        const rowData = Array.from({ length: 40 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}` }));

        const renderedApi = createNavigationGrid({ columnDefs, rowData });
        renderedApi.setFocusedCell(0, 'b');
        colSpanRows.length = 0;
        dispatchKeyDown(KeyCode.DOWN);
        dispatchKeyDown(KeyCode.DOWN);
        const callsBetweenRenderedRows = colSpanRows.length;
        const focusBetweenRenderedRows = focusState(renderedApi);
        gridsManager.reset();

        const api = createNavigationGrid({
            columnDefs,
            rowData,
            suppressRowVirtualisation: false,
            rowBuffer: 0,
            isFullWidthRow: (params) => params.rowNode.rowIndex === 30,
            fullWidthCellRenderer: class {
                private readonly eGui = document.createElement('div');
                public getGui() {
                    return this.eGui;
                }
            },
        });
        api.setFocusedCell(29, 'b');
        const fullWidthRowRendered = !!getGridElement(api)!.querySelector('[row-index="30"]');
        colSpanRows.length = 0;
        dispatchKeyDown(KeyCode.DOWN);

        expect({
            callsBetweenRenderedRows,
            focusBetweenRenderedRows,
            fullWidthRowRendered,
            fullWidthRowCalls: colSpanRows.filter((r) => r === 30).length,
            fullWidthRowFocus: focusState(api),
        }).toEqual({
            callsBetweenRenderedRows: 0,
            focusBetweenRenderedRows: 'cell b, focused cell 2 b',
            fullWidthRowRendered: false,
            fullWidthRowCalls: 0,
            fullWidthRowFocus: 'full width row 30',
        });
    });

    test('Arrow Down with no navigable cell below neither moves nor renders the rows it judged', () => {
        const columnDefs = makeColumnDefs();
        columnDefs[0].colSpan = () => 1;
        columnDefs[1].suppressNavigable = (params) => params.node.rowIndex! >= 30;
        const rowData = Array.from({ length: 40 }, (_, i) => ({ a: `a${i}`, b: `b${i}`, c: `c${i}` }));
        const api = createNavigationGrid({ columnDefs, rowData, suppressRowVirtualisation: false, rowBuffer: 0 });

        api.setFocusedCell(29, 'b');
        dispatchKeyDown(KeyCode.DOWN);

        expect({
            focus: focusState(api),
            lastRowRendered: !!getGridElement(api)!.querySelector('[row-index="39"]'),
        }).toEqual({ focus: 'cell b, focused cell 29 b', lastRowRendered: false });
    });

    test('End on a rendered row judges the columns scrolled out of view from the spans the row drew', async () => {
        let colSpanCalls = 0;
        const columnDefs: ColDef<RowData>[] = [
            {
                field: 'a',
                width: 120,
                colSpan: () => {
                    ++colSpanCalls;
                    return 2;
                },
            },
        ];
        for (let i = 1; i < 60; ++i) {
            columnDefs.push({ colId: `c${i}`, valueGetter: () => i, width: 120 });
        }
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData: [{ a: 'a0', b: 'b0', c: 'c0' }],
            suppressColumnVirtualisation: false,
        });
        const cell = (colId: string) =>
            getGridElement(api)!.querySelector<HTMLElement>(`[row-index="0"] [col-id="${colId}"]`);
        await waitFor(() => expect(cell('a')?.style.width).toBe('240px'));
        const lastColumnRendered = !!cell('c59');

        api.setFocusedCell(0, 'a');
        colSpanCalls = 0;
        dispatchKeyDown(KeyCode.PAGE_END);

        expect({ lastColumnRendered, focused: getFocusedColId(api), colSpanCalls }).toEqual({
            lastColumnRendered: false,
            focused: 'c59',
            colSpanCalls: 0,
        });
    });

    test('Page Down from pinned top row lands on body row and normalises spanning cell', async () => {
        // Page Down's focusIndex is computed from the body rowModel/pageBounds, so even when
        // the starting cell is a pinned top row, the target must be a body row with rowPinned:null.
        // Body row 1 has col 'a' spanning over 'b', so focus must normalise to 'a'.
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: makeColumnDefs(),
            pinnedTopRowData: [{ a: 'tp0', b: 'tp0b', c: 'tp0c' }],
            rowData: [
                { a: 'a0', b: 'b0', c: 'c0' },
                { a: 'a1', b: 'b1', c: 'c1' },
            ],
        } as GridOptions<RowData>);
        await new GridColumns(api, `Page Down from pinned top row lands on body row and normalises spanning cell setup`)
            .checkColumns(`
                CENTER
                ├── a "A" width:200
                ├── b "B" width:200
                └── c "C" width:200
            `);
        await new GridRows(api, `Page Down from pinned top row lands on body row and normalises spanning cell setup`)
            .check(`
                PINNED_TOP id:t-0 a:"tp0" b:"tp0b" c:"tp0c"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
                └── LEAF id:1 a:"a1" b:"b1" c:"c1"
            `);

        api.setFocusedCell(0, 'b', 'top');
        expect(getFocusedColId(api)).toBe('b');
        expect(getFocusedRowPinned(api)).toBe('top');

        dispatchKeyDown(KeyCode.PAGE_DOWN);

        expect(getFocusedRowPinned(api)).toBeNull();
        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');
        await new GridRows(
            api,
            `Page Down from pinned top row lands on body row and normalises spanning cell final state`
        ).check(`
            PINNED_TOP id:t-0 a:"tp0" b:"tp0b" c:"tp0c"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 a:"a0" b:"b0" c:"c0"
            └── LEAF id:1 a:"a1" b:"b1" c:"c1"
        `);
    });
});
