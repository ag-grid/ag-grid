import { waitFor } from '@testing-library/dom';
import {
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    mockGridLayout,
    nextAnimationFrame,
    triggerResizeObservers,
} from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { CellSpanModule, ClientSideRowModelModule, PinnedRowModule, RowApiModule } from 'ag-grid-community';

/**
 * AG-17868 regression repro: after a full `rowData` replacement via
 * `api.setGridOption('rowData', ...)`, spanned cells must re-derive their row coverage from the new
 * data rather than keeping the stale pre-update span. Coverage is asserted two ways: the GridRows
 * span marker (aria-rowspan) AND the rendered `style.height`, since the reported bug was a stale
 * height even while aria-rowspan looked correct.
 */

const settle = async (): Promise<void> => {
    await asyncSetTimeout(0);
    await nextAnimationFrame();
    await nextAnimationFrame();
};

/** Rendered height (px) of the spanned `group` cell whose value is `value`. A row is 42px tall and
 *  the span height drops one border pixel, so 2 rows = 83px and 3 rows = 125px. */
function spannedGroupHeightPx(api: GridApi, value: string): number | null {
    const root = TestGridsManager.getHTMLElement(api);
    const cells = Array.from(
        root?.querySelectorAll<HTMLElement>('.ag-spanned-row .ag-spanned-cell[col-id="group"]') ?? []
    );
    const cell = cells.find((c) => c.textContent?.trim() === value);
    return cell ? parseInt(cell.style.height, 10) : null;
}

describe('row spanning - rowData replacement', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellSpanModule, PinnedRowModule, RowApiModule],
    });

    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    function createGrid(options: GridOptions): GridApi {
        return gridsManager.createGrid('myGrid', { enableCellSpan: true, ...options });
    }

    test.each(['top', 'bottom'] as const)('span height follows the final %s-pinned row', async (rowPinned) => {
        const option = rowPinned === 'top' ? 'pinnedTopRowData' : 'pinnedBottomRowData';
        const rows = [
            { id: 'a0', group: 'A' },
            { id: 'a1', group: 'A' },
        ];
        const trailingRow = { id: 'b0', group: 'B' };
        const api = createGrid({
            columnDefs: [{ field: 'group', spanRows: true }],
            getRowId: (p) => p.data.id,
            rowData: [{ id: 'body', group: 'Body' }],
            [option]: [...rows, trailingRow],
        });
        const getPinnedRow = (index: number) =>
            rowPinned === 'top' ? api.getPinnedTopRow(index) : api.getPinnedBottomRow(index);
        await waitFor(() => expect(spannedGroupHeightPx(api, 'A')).not.toBeNull());
        const borderedHeight = spannedGroupHeightPx(api, 'A')!;
        const rowsHeight = getPinnedRow(0)!.rowHeight! + getPinnedRow(1)!.rowHeight!;
        expect(borderedHeight).toBeLessThan(rowsHeight);

        // Removing the trailing row also removes the border at the end of the span.
        api.setGridOption(option, rows);
        await waitFor(() => expect(spannedGroupHeightPx(api, 'A')).toBe(rowsHeight));

        api.setGridOption(option, [...rows, trailingRow]);
        await waitFor(() => expect(spannedGroupHeightPx(api, 'A')).toBe(borderedHeight));
    });

    test('span height follows the body border when the gap above pinned rows changes', async () => {
        const originalHeight = mockGridLayout.gridHeight;
        const originalUseRealOffsetDimensions = mockGridLayout.useRealOffsetDimensions;
        onTestFinished(() => {
            mockGridLayout.gridHeight = originalHeight;
            mockGridLayout.useRealOffsetDimensions = originalUseRealOffsetDimensions;
        });
        mockGridLayout.useRealOffsetDimensions = true;
        const api = createGrid({
            columnDefs: [{ field: 'group', spanRows: true }],
            rowData: [{ group: 'A' }, { group: 'A' }],
            pinnedBottomRowData: [{ group: 'Bottom' }],
        });
        await waitFor(() => expect(spannedGroupHeightPx(api, 'A')).not.toBeNull());
        const borderedHeight = spannedGroupHeightPx(api, 'A')!;
        const rowsHeight = api.getDisplayedRowAtIndex(0)!.rowHeight! + api.getDisplayedRowAtIndex(1)!.rowHeight!;
        expect(borderedHeight).toBeLessThan(rowsHeight);

        mockGridLayout.gridHeight = mockGridLayout.headerHeight * 2 + rowsHeight;
        triggerResizeObservers();
        await waitFor(() => expect(spannedGroupHeightPx(api, 'A')).toBe(rowsHeight));

        mockGridLayout.gridHeight = originalHeight;
        triggerResizeObservers();
        await waitFor(() => expect(spannedGroupHeightPx(api, 'A')).toBe(borderedHeight));
    });

    test('setGridOption("rowData") re-spans spanned cells to match the new data', async () => {
        const api = createGrid({
            columnDefs: [
                { field: 'group', spanRows: true },
                { field: 'label', headerName: 'Row' },
            ],
            getRowId: (p) => p.data.id,
            rowData: [
                { id: 'a0', group: 'A', label: 'r0' },
                { id: 'a1', group: 'A', label: 'r1' },
                { id: 'a2', group: 'A', label: 'r2' },
                { id: 'b0', group: 'B', label: 'r3' },
                { id: 'b1', group: 'B', label: 'r4' },
            ],
        });
        await settle();
        // BEFORE: group A spans 3 rows, group B spans 2 rows.
        await new GridRows(api, 'before rowData update').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:a0 group:"A"↧3 label:"r0"
            ├── LEAF id:a1 group:"A"↥ label:"r1"
            ├── LEAF id:a2 group:"A"↥ label:"r2"
            ├── LEAF id:b0 group:"B"↧2 label:"r3"
            └── LEAF id:b1 group:"B"↥ label:"r4"
        `);
        expect(spannedGroupHeightPx(api, 'A')).toBe(125); // 3 rows
        expect(spannedGroupHeightPx(api, 'B')).toBe(83); // 2 rows

        api.setGridOption('rowData', [
            { id: 'a0', group: 'A', label: 'r0' },
            { id: 'a1', group: 'A', label: 'r1' },
            { id: 'a2', group: 'A2', label: 'r2' },
            { id: 'b0', group: 'B', label: 'r3' },
            { id: 'b1', group: 'B', label: 'r4' },
            { id: 'b2', group: 'B', label: 'r5' },
        ]);
        await settle();
        // AFTER (expected): group A spans 2, A2 spans 1 (no marker), group B spans 3.
        await new GridRows(api, 'after rowData update').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:a0 group:"A"↧2 label:"r0"
            ├── LEAF id:a1 group:"A"↥ label:"r1"
            ├── LEAF id:a2 group:"A2" label:"r2"
            ├── LEAF id:b0 group:"B"↧3 label:"r3"
            ├── LEAF id:b1 group:"B"↥ label:"r4"
            └── LEAF id:b2 group:"B"↥ label:"r5"
        `);
        // The reported regression: the spanned cell kept its stale height. A shrank 3→2, B grew 2→3.
        expect(spannedGroupHeightPx(api, 'A')).toBe(83); // 2 rows
        expect(spannedGroupHeightPx(api, 'B')).toBe(125); // 3 rows
    });
});
