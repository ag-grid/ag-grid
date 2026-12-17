import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions, TabToNextGridContainerParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, KeyCode, PaginationModule } from 'ag-grid-community';

import { dispatchKeyDown, getActiveCellColId, getFocusedColId, getFocusedRowIndex } from './navigation-test-utils';

interface RowData {
    a: string;
    b: string;
    c: string;
}

const rowData: RowData[] = [
    { a: 'a0', b: 'b0', c: 'c0' },
    { a: 'a1', b: 'b1', c: 'c1' },
];

describe('suppressNavigable Navigation', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, PaginationModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    describe('Tab into the grid body', () => {
        const options: GridOptions<RowData> = {
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
            defaultColDef: { suppressNavigable: ({ node }) => node.rowIndex !== 2 },
            rowData: [...rowData, { a: 'a2', b: 'b2', c: 'c2' }, ...rowData],
            pagination: true,
            paginationPageSizeSelector: false,
        };

        test.each([false, true])('Tab from the last header skips non-navigable rows (RTL: %s)', (enableRtl) => {
            const api = gridsManager.createGrid('myGrid', { ...options, enableRtl });
            api.setFocusedHeader('c');
            dispatchKeyDown(KeyCode.TAB);

            expect(getActiveCellColId()).toBe('a');
            expect(getFocusedRowIndex(api)).toBe(2);
        });

        test('Shift+Tab from pagination skips trailing rows and reports the same default target', () => {
            const tabToNextGridContainer = vi.fn((_params: TabToNextGridContainerParams<RowData>) => undefined);
            const api = gridsManager.createGrid('myGrid', { ...options, tabToNextGridContainer });
            api.setFocusedCell(2, 'c');
            const original = api.getFocusedCell();
            dispatchKeyDown(KeyCode.TAB);
            expect(document.activeElement?.classList.contains('ag-paging-button')).toBe(true);
            dispatchKeyDown(KeyCode.TAB, { shiftKey: true });

            expect(getActiveCellColId()).toBe('c');
            expect(getFocusedRowIndex(api)).toBe(2);
            const [params] = tabToNextGridContainer.mock.calls[1];
            expect(params.previousContainer).toBe('pagination');
            expect(params.nextContainer).toBe('gridBody');
            expect(params.defaultTarget).toEqual(original);
        });

        test('Tab skips a suppressed span even when the covered column is navigable', () => {
            const api = gridsManager.createGrid<RowData>('myGrid', {
                columnDefs: [{ field: 'a', colSpan: () => 2, suppressNavigable: true }, { field: 'b' }, { field: 'c' }],
                rowData,
            });
            api.setFocusedHeader('c');
            dispatchKeyDown(KeyCode.TAB);
            expect(getActiveCellColId()).toBe('c');
        });

        test.each([false, true])(
            'Shift+Tab checks the last span, not its covered column (suppressed: %s)',
            (suppressed) => {
                const tabToNextGridContainer = vi.fn((_params: TabToNextGridContainerParams<RowData>) => undefined);
                const api = gridsManager.createGrid('myGrid', {
                    ...options,
                    columnDefs: [
                        { field: 'a' },
                        { field: 'b', colSpan: () => 2, suppressNavigable: suppressed },
                        { field: 'c', suppressNavigable: !suppressed },
                    ],
                    rowData: [{ a: 'a', b: 'b', c: 'c' }],
                    defaultColDef: {},
                    tabToNextGridContainer,
                });
                const expected = suppressed ? 'a' : 'b';
                api.setFocusedCell(0, expected);
                dispatchKeyDown(KeyCode.TAB);
                expect(document.activeElement?.classList.contains('ag-paging-button')).toBe(true);
                dispatchKeyDown(KeyCode.TAB, { shiftKey: true });

                expect(getActiveCellColId()).toBe(expected);
                const [params] = tabToNextGridContainer.mock.calls[1];
                expect(params.defaultTarget).toEqual(api.getFocusedCell());
            }
        );

        test('navigateToNextCell can redirect Tab after skipping rows', () => {
            const api = gridsManager.createGrid('myGrid', {
                ...options,
                navigateToNextCell: ({ api, nextCellPosition }) =>
                    nextCellPosition && { ...nextCellPosition, column: api.getColumn('b')! },
            });
            api.setFocusedHeader('c');
            dispatchKeyDown(KeyCode.TAB);
            expect(getActiveCellColId()).toBe('b');
            expect(getFocusedRowIndex(api)).toBe(2);
        });

        test('Tab skips a page with no navigable cells without crossing the page boundary', () => {
            const api = gridsManager.createGrid('myGrid', { ...options, paginationPageSize: 2 });
            api.setFocusedHeader('c');
            dispatchKeyDown(KeyCode.TAB);

            expect(document.activeElement?.classList.contains('ag-paging-button')).toBe(true);
            expect(api.paginationGetCurrentPage()).toBe(0);
        });

        test('Shift+Tab from pagination reports and focuses the last header when all cells are suppressed', () => {
            const tabToNextGridContainer = vi.fn((_params: TabToNextGridContainerParams<RowData>) => undefined);
            const api = gridsManager.createGrid('myGrid', { ...options, rowData, tabToNextGridContainer });
            api.setFocusedHeader('c');
            dispatchKeyDown(KeyCode.TAB);
            expect(document.activeElement?.classList.contains('ag-paging-button')).toBe(true);
            dispatchKeyDown(KeyCode.TAB, { shiftKey: true });

            expect(document.activeElement?.closest('.ag-header-cell')?.getAttribute('col-id')).toBe('c');
            const [params] = tabToNextGridContainer.mock.calls[1];
            expect(params.defaultTarget).toEqual({ headerRowIndex: 0, column: api.getColumn('c') });
        });
    });

    describe('boolean suppressNavigable', () => {
        // columns: a | b (not navigable) | c
        let api: GridApi<RowData>;

        beforeEach(() => {
            const columnDefs: ColDef<RowData>[] = [
                { field: 'a', colId: 'a' },
                { field: 'b', colId: 'b', suppressNavigable: true },
                { field: 'c', colId: 'c' },
            ];
            api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
            } as GridOptions<RowData>);
        });

        test('right arrow skips non-navigable column', () => {
            api.setFocusedCell(0, 'a');
            dispatchKeyDown(KeyCode.RIGHT);
            expect(getFocusedColId(api)).toBe('c');
            expect(getFocusedRowIndex(api)).toBe(0);
        });

        test('left arrow skips non-navigable column', () => {
            api.setFocusedCell(0, 'c');
            dispatchKeyDown(KeyCode.LEFT);
            expect(getFocusedColId(api)).toBe('a');
            expect(getFocusedRowIndex(api)).toBe(0);
        });

        test('ctrl+right skips non-navigable column', () => {
            api.setFocusedCell(0, 'a');
            dispatchKeyDown(KeyCode.RIGHT, { ctrlKey: true });
            expect(getFocusedColId(api)).toBe('c');
        });

        test('ctrl+left skips non-navigable column', () => {
            api.setFocusedCell(0, 'c');
            dispatchKeyDown(KeyCode.LEFT, { ctrlKey: true });
            expect(getFocusedColId(api)).toBe('a');
        });

        test('Tab skips non-navigable column', () => {
            api.setFocusedCell(0, 'a');
            dispatchKeyDown(KeyCode.TAB);
            expect(getFocusedColId(api)).toBe('c');
            expect(getFocusedRowIndex(api)).toBe(0);
        });

        test('Shift+Tab skips non-navigable column', () => {
            api.setFocusedCell(0, 'c');
            dispatchKeyDown(KeyCode.TAB, { shiftKey: true });
            expect(getFocusedColId(api)).toBe('a');
            expect(getFocusedRowIndex(api)).toBe(0);
        });

        test('right arrow at last navigable column stays put', () => {
            api.setFocusedCell(0, 'c');
            dispatchKeyDown(KeyCode.RIGHT);
            expect(getFocusedColId(api)).toBe('c');
            expect(getFocusedRowIndex(api)).toBe(0);
        });

        test('left arrow at first navigable column stays put', () => {
            api.setFocusedCell(0, 'a');
            dispatchKeyDown(KeyCode.LEFT);
            expect(getFocusedColId(api)).toBe('a');
            expect(getFocusedRowIndex(api)).toBe(0);
        });
    });

    describe('function suppressNavigable', () => {
        // column b is non-navigable only on row 0
        let api: GridApi<RowData>;

        beforeEach(() => {
            const columnDefs: ColDef<RowData>[] = [
                { field: 'a', colId: 'a' },
                { field: 'b', colId: 'b', suppressNavigable: (params) => params.data?.a === 'a0' },
                { field: 'c', colId: 'c' },
            ];
            api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData,
            } as GridOptions<RowData>);
        });

        test('right arrow skips column on the row where it is suppressed', () => {
            api.setFocusedCell(0, 'a');
            dispatchKeyDown(KeyCode.RIGHT);
            expect(getFocusedColId(api)).toBe('c');
            expect(getFocusedRowIndex(api)).toBe(0);
        });

        test('right arrow does not skip column on row where it is not suppressed', () => {
            api.setFocusedCell(1, 'a');
            dispatchKeyDown(KeyCode.RIGHT);
            expect(getFocusedColId(api)).toBe('b');
            expect(getFocusedRowIndex(api)).toBe(1);
        });

        test('down arrow from a non-navigable cell moves to the same column on the next row', () => {
            // column b is non-navigable on row 0 but navigable on row 1
            api.setFocusedCell(0, 'b');
            dispatchKeyDown(KeyCode.DOWN);
            expect(getFocusedColId(api)).toBe('b');
            expect(getFocusedRowIndex(api)).toBe(1);
        });
    });
});
