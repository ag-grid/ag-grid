import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { afterEach, describe, expect, test } from 'vitest';

import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

/** The range outline pieces in the first row, as `colIds covered:side edges`. */
const rangeOverlays = (api: GridApi): string[] => {
    const columns = api.getAllDisplayedColumns();
    const overlays = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-row[row-index="0"] .ag-range-overlay');
    return Array.from(overlays, (overlay) => {
        const start = parseFloat(overlay.style.insetInlineStart);
        const end = start + parseFloat(overlay.style.width);
        const covered = columns.filter(
            (col) => col.getLeft()! >= start && col.getLeft()! + col.getActualWidth() <= end
        );
        const edges = ['start', 'end'].filter((edge) => overlay.classList.contains(`ag-range-overlay-${edge}`));
        return `${covered.map((col) => col.getColId()).join(',')}:${edges.join(',')}`;
    });
};

describe('cell selection borders', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, CellSelectionModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const createGrid = async (columnDefs: (ColDef | ColGroupDef)[]) => {
        const api = gridsManager.createGrid('myGrid', { columnDefs, rowData: [{}, {}], cellSelection: true });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['b', 'c'] });
        return api;
    };

    test('a range keeps its side borders at its edges as columns move and hide', async () => {
        const api = await createGrid([{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }]);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.moveColumns(['d'], 2);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end', 'c:start,end']));

        api.moveColumns(['d'], 3);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.setColumnsVisible(['c'], false);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end']));
    });

    test('opening a group that shows a column inside a range splits its borders', async () => {
        const api = await createGrid([
            { colId: 'a' },
            {
                groupId: 'g',
                children: [{ colId: 'b' }, { colId: 'x', columnGroupShow: 'open' }, { colId: 'c' }],
            },
            { colId: 'd' },
        ]);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.setColumnGroupOpened('g', true);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end', 'c:start,end']));

        api.setColumnGroupOpened('g', false);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));
    });

    test('in RTL, a range keeps its side borders at its edges as columns move', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }],
            rowData: [{}, {}],
            cellSelection: true,
            enableRtl: true,
        });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['b', 'c'] });
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.moveColumns(['d'], 2);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end', 'c:start,end']));

        api.moveColumns(['d'], 3);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));
    });

    test('a row animating out of the grid drops its range outline', async () => {
        const rowData = [{ id: 'r0' }, { id: 'r1' }, { id: 'r2' }, { id: 'r3' }];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            rowData,
            getRowId: (params) => params.data.id,
            cellSelection: true,
            animateRows: true,
            // rows only animate when the DOM order is free to differ from the row order
            ensureDomOrder: false,
        });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['a', 'b'] });
        const overlayIn = (rowId: string) =>
            getGridElement(api)!.querySelector(`.ag-row[row-id="${rowId}"] .ag-range-overlay`);
        await waitFor(() => expect(overlayIn('r0')).not.toBeNull());

        api.setGridOption('rowData', rowData.slice(2));

        expect(getGridElement(api)!.querySelector('.ag-row[row-id="r0"]')).not.toBeNull();
        expect(overlayIn('r0')).toBeNull();
    });
});
