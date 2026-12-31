import { act, cleanup, waitFor } from '@testing-library/react';

import type { ColDef } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    KeyCode,
    ModuleRegistry,
    TextEditorModule,
    ValidationModule,
} from 'ag-grid-community';

import { renderNavGrid } from './navigation-react-test-utils';
import { dispatchKeyDown, getFocusedColId, getFocusedRowIndex } from './navigation-test-utils';

interface RowData {
    a: string;
    b: string;
    c: string;
}

const columnDefs: ColDef<RowData>[] = [
    { field: 'a', colId: 'a' },
    { field: 'b', colId: 'b' },
    { field: 'c', colId: 'c' },
];

const rowData: RowData[] = [
    { a: 'a0', b: 'b0', c: 'c0' },
    { a: 'a1', b: 'b1', c: 'c1' },
    { a: 'a2', b: 'b2', c: 'c2' },
];

describe('Tab Cell Navigation (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, ColumnApiModule, TextEditorModule, ValidationModule]);
    });

    afterEach(() => {
        cleanup();
    });

    test('Tab moves focus to next column in same row', async () => {
        const api = await renderNavGrid({ rowData, columnDefs });
        api.setFocusedCell(0, 'a');
        dispatchKeyDown(KeyCode.TAB);
        expect(getFocusedColId(api)).toBe('b');
        expect(getFocusedRowIndex(api)).toBe(0);
    });

    test('Tab at last column wraps to first column of next row', async () => {
        const api = await renderNavGrid({ rowData, columnDefs });
        api.setFocusedCell(0, 'c');
        dispatchKeyDown(KeyCode.TAB);
        expect(getFocusedRowIndex(api)).toBe(1);
        expect(getFocusedColId(api)).toBe('a');
    });

    test('Shift+Tab moves focus to previous column', async () => {
        const api = await renderNavGrid({ rowData, columnDefs });
        api.setFocusedCell(0, 'b');
        dispatchKeyDown(KeyCode.TAB, { shiftKey: true });
        expect(getFocusedColId(api)).toBe('a');
        expect(getFocusedRowIndex(api)).toBe(0);
    });

    test('Shift+Tab at first column wraps to last column of previous row', async () => {
        const api = await renderNavGrid({ rowData, columnDefs });
        api.setFocusedCell(1, 'a');
        dispatchKeyDown(KeyCode.TAB, { shiftKey: true });
        expect(getFocusedRowIndex(api)).toBe(0);
        expect(getFocusedColId(api)).toBe('c');
    });

    test.each([false, true])(
        'Shift+Tab honours a custom header target before React mounts it (full-row editing: %s)',
        async (editing) => {
            const api = await renderNavGrid({
                rowData,
                columnDefs: [{ field: 'a', editable: true }, { field: 'b', hide: true }, { field: 'c' }],
            });
            api.setGridOption('tabToNextCell', () => ({ rowIndex: -1, rowPinned: null, column: api.getColumn('b')! }));
            api.setFocusedCell(1, 'a');
            if (editing) {
                act(() => {
                    api.setGridOption('editType', 'fullRow');
                    api.startEditingCell({ rowIndex: 1, colKey: 'a' });
                });
                await waitFor(() => expect(document.activeElement).toBeInstanceOf(HTMLInputElement));
            }

            act(() => {
                api.setColumnsVisible(['b'], true);
                dispatchKeyDown(KeyCode.TAB, { shiftKey: true });
            });

            expect(api.getEditingCells()).toHaveLength(0);
            await waitFor(() =>
                expect(document.activeElement?.closest('.ag-header-cell')?.getAttribute('col-id')).toBe('b')
            );
        }
    );

    test('Tab at last cell of last row does not move focus off grid', async () => {
        const api = await renderNavGrid({ rowData, columnDefs });
        api.setFocusedCell(2, 'c');
        dispatchKeyDown(KeyCode.TAB);
        expect(getFocusedRowIndex(api)).toBe(2);
        expect(getFocusedColId(api)).toBe('c');
    });

    test('Shift+Tab at first cell of first row does not move focus off grid', async () => {
        const api = await renderNavGrid({ rowData, columnDefs });
        api.setFocusedCell(0, 'a');
        dispatchKeyDown(KeyCode.TAB, { shiftKey: true });
        expect(getFocusedRowIndex(api)).toBe(0);
        expect(getFocusedColId(api)).toBe('a');
    });
});
