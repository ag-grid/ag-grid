import { TestGridsManager } from 'ag-test-utils';

import type { FullWidthNotesDataSource, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, RenderApiModule, TextEditorModule, getGridElement } from 'ag-grid-community';
import { BatchEditModule, CellSelectionModule, FormulaModule, NotesModule } from 'ag-grid-enterprise';

describe('Cell decorations', () => {
    const gridMgr = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            RenderApiModule,
            CellSelectionModule,
            FormulaModule,
            BatchEditModule,
            TextEditorModule,
            NotesModule,
        ],
    });

    afterEach(() => {
        gridMgr.reset();
    });

    const createGrid = () =>
        gridMgr.createGridAndWait('decorationsGrid', {
            columnDefs: [{ field: 'value', allowFormula: true, editable: true }],
            rowData: [{ value: '=1 / 0' }],
        });

    const valueCell = (api: GridApi) =>
        getGridElement(api)!.querySelector<HTMLElement>('.ag-row[row-index="0"] .ag-cell[col-id="value"]')!;

    const startPendingEdit = (api: GridApi, value: string) => {
        api.startBatchEdit();
        api.getDisplayedRowAtIndex(0)!.setDataValue('value', value);
        // a value set through the API is styled as a pending edit only once the cell refreshes
        api.refreshCells({ force: true });
    };

    test('a formula error with a pending batch edit shows both markers', async () => {
        const api = await createGrid();
        startPendingEdit(api, '=2 / 0');

        expect(valueCell(api).querySelector('.ag-cell-batch-edit-marker')).not.toBeNull();
        expect(valueCell(api).querySelector('.formula-error-marker')).not.toBeNull();
    });

    test('a decoration on a cell without a wrapper stays through a value change and an inline edit', async () => {
        const api = await createGrid();
        startPendingEdit(api, '=2 / 0');
        const border = valueCell(api).querySelector('.ag-cell-batch-edit-marker')!;
        expect(border).not.toBeNull();

        api.getDisplayedRowAtIndex(0)!.setDataValue('value', '=3 / 0');
        expect(valueCell(api).textContent).toBe('#DIV/0!');
        expect(valueCell(api).contains(border)).toBe(true);

        api.startEditingCell({ rowIndex: 0, colKey: 'value' });
        await vi.waitFor(() => expect(valueCell(api).classList.contains('ag-cell-inline-editing')).toBe(true));
        expect(valueCell(api).contains(border)).toBe(true);

        api.stopEditing(true);
        expect(valueCell(api).classList.contains('ag-cell-inline-editing')).toBe(false);
        expect(valueCell(api).contains(border)).toBe(true);
    });

    test.each([false, true])(
        'a full-width row draws its note marker beside its content, with embedFullWidthRows %s',
        async (embedFullWidthRows) => {
            const notesDataSource: FullWidthNotesDataSource = {
                supportsFullWidthRows: true,
                getNote: (params) => (params.location === 'fullWidthRow' ? { text: 'note' } : undefined),
                setNote: () => {},
            };
            const api = await gridMgr.createGridAndWait('decorationsGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 1 }],
                getRowId: (params) => String(params.data.value),
                isFullWidthRow: () => true,
                fullWidthCellRenderer: () => 'full width',
                embedFullWidthRows,
                notesDataSource,
            });
            const parent = embedFullWidthRows ? '.ag-full-width-row > .ag-grid-scrolling-cells' : '.ag-full-width-row';
            const eParent = getGridElement(api)!.querySelector(parent)!;
            await vi.waitFor(() => expect(eParent.textContent).toBe('full width'));
            expect(eParent.querySelector(':scope.ag-has-cell-notes > .ag-has-cell-notes-marker')).not.toBeNull();
        }
    );
});
