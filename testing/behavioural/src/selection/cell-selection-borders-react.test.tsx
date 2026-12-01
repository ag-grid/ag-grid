import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, ModuleRegistry, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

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

describe('cell selection borders (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, ColumnApiModule, CellSelectionModule]);
    });

    afterEach(() => {
        cleanup();
    });

    test('opening a group that shows a column inside a range splits its borders', async () => {
        let api: GridApi | undefined;
        render(
            <AgGridReact
                columnDefs={[
                    { colId: 'a' },
                    {
                        groupId: 'g',
                        children: [{ colId: 'b' }, { colId: 'x', columnGroupShow: 'open' }, { colId: 'c' }],
                    },
                    { colId: 'd' },
                ]}
                rowData={[{}, {}]}
                cellSelection
                onGridReady={(e) => {
                    api = e.api;
                }}
            />
        );
        await waitFor(() =>
            expect(getGridElement(api!)?.querySelector('.ag-row[row-index="0"] .ag-cell[col-id="c"]')).not.toBeNull()
        );

        act(() => api!.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['b', 'c'] }));
        await waitFor(() => expect(rangeOverlays(api!)).toEqual(['b,c:start,end']));

        act(() => api!.setColumnGroupOpened('g', true));
        await waitFor(() => expect(rangeOverlays(api!)).toEqual(['b:start,end', 'c:start,end']));

        act(() => api!.setColumnGroupOpened('g', false));
        await waitFor(() => expect(rangeOverlays(api!)).toEqual(['b,c:start,end']));
    });

    test('a row animating out of the grid drops its range outline', async () => {
        const rowData = [{ id: 'r0' }, { id: 'r1' }, { id: 'r2' }, { id: 'r3' }];
        let api: GridApi | undefined;
        render(
            <AgGridReact
                columnDefs={[{ colId: 'a' }, { colId: 'b' }]}
                rowData={rowData}
                getRowId={(params) => params.data.id}
                cellSelection
                animateRows
                onGridReady={(e) => {
                    api = e.api;
                }}
            />
        );
        const overlayIn = (rowId: string) =>
            getGridElement(api!)?.querySelector(`.ag-row[row-id="${rowId}"] .ag-range-overlay`) ?? null;
        await waitFor(() =>
            expect(getGridElement(api!)?.querySelector('.ag-row[row-id="r1"] .ag-cell[col-id="b"]')).not.toBeNull()
        );

        act(() => api!.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['a', 'b'] }));
        await waitFor(() => expect(overlayIn('r0')).not.toBeNull());

        act(() => api!.setGridOption('rowData', rowData.slice(2)));
        await waitFor(() => expect(overlayIn('r2')).not.toBeNull());

        expect(getGridElement(api!)!.querySelector('.ag-row[row-id="r0"]')).not.toBeNull();
        expect(overlayIn('r0')).toBeNull();
    });
});
