import { TestGridsManager, getRowHtmlElement } from 'ag-test-utils';

import { ClientSideRowModelModule, PinnedRowModule, RenderApiModule, TextEditorModule } from 'ag-grid-community';
import type { GridApi, GridOptions } from 'ag-grid-community';

const ROW_EDIT_CLASSES = [
    'ag-row-editing',
    'ag-row-batch-edit',
    'ag-row-inline-editing',
    'ag-row-not-inline-editing',
    'ag-row-editing-invalid',
];

/** The row edit classes on the element of the displayed row at `rowIndex`, or of the pinned top row there. */
function rowEditClasses(api: GridApi, rowIndex: number, lane: 'body' | 'top' = 'body'): string[] {
    const rowNode = lane === 'top' ? api.getPinnedTopRow(rowIndex) : api.getDisplayedRowAtIndex(rowIndex);
    const row = getRowHtmlElement(api, rowNode!.id!);
    expect(row).not.toBeNull();
    return ROW_EDIT_CLASSES.filter((name) => row!.classList.contains(name));
}

describe('Cell editing: row edit classes', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextEditorModule, PinnedRowModule, RenderApiModule],
    });

    afterEach(() => gridMgr.reset());

    const gridOptions = (extra: GridOptions = {}): GridOptions => ({
        columnDefs: [{ field: 'a' }, { field: 'b' }],
        defaultColDef: { editable: true },
        rowData: [
            { a: 'a0', b: 'b0' },
            { a: 'a1', b: 'b1' },
        ],
        ...extra,
    });

    test.each([
        { editType: undefined, editing: ['ag-row-inline-editing'] },
        { editType: 'fullRow' as const, editing: ['ag-row-editing', 'ag-row-inline-editing'] },
    ])('editType $editType: classes follow the edit on, off and on again', async ({ editType, editing }) => {
        const api = await gridMgr.createGridAndWait('rowEditClasses', gridOptions({ editType }));
        const idle = ['ag-row-not-inline-editing'];

        expect(rowEditClasses(api, 0)).toEqual(idle);
        expect(rowEditClasses(api, 1)).toEqual(idle);

        for (let round = 0; round < 2; ++round) {
            api.startEditingCell({ rowIndex: 0, colKey: 'a' });
            expect(rowEditClasses(api, 0)).toEqual(editing);
            expect(rowEditClasses(api, 1)).toEqual(idle);

            api.stopEditing(true);
            expect(rowEditClasses(api, 0)).toEqual(idle);
            expect(rowEditClasses(api, 1)).toEqual(idle);
        }
    });

    test('a source row refreshed while its pinned copy edits shows the edit', async () => {
        const api = await gridMgr.createGridAndWait(
            'rowEditClassesPinned',
            gridOptions({ enableRowPinning: true, isRowPinned: (node) => (node.data?.a === 'a0' ? 'top' : null) })
        );
        const idle = ['ag-row-not-inline-editing'];

        expect(rowEditClasses(api, 0, 'top')).toEqual(idle);
        expect(rowEditClasses(api, 0)).toEqual(idle);

        api.startEditingCell({ rowIndex: 0, colKey: 'a', rowPinned: 'top' });
        expect(rowEditClasses(api, 0, 'top')).toEqual(['ag-row-inline-editing']);
        expect(rowEditClasses(api, 0)).toEqual(idle);

        // the source row reads its pinned copy's edit as it refreshes
        api.refreshCells({ rowNodes: [api.getDisplayedRowAtIndex(0)!], force: true });
        expect(rowEditClasses(api, 0)).toEqual(['ag-row-inline-editing']);

        api.stopEditing(true);
        expect(rowEditClasses(api, 0, 'top')).toEqual(idle);
        api.refreshCells({ rowNodes: [api.getDisplayedRowAtIndex(0)!], force: true });
        expect(rowEditClasses(api, 0)).toEqual(idle);
    });
});
