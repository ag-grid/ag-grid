import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ModuleRegistry,
    ScrollApiModule,
    getGridElement,
} from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

import { rangeOverlays } from './range-overlay-utils';

describe('cell selection borders (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([
            ClientSideRowModelModule,
            ColumnApiModule,
            ScrollApiModule,
            CellSelectionModule,
        ]);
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
            expect(getGridElement(api!)?.querySelector('.ag-row[row-index="0"] .ag-cell[col-id="c"]')).toBeTruthy()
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
            expect(getGridElement(api!)?.querySelector('.ag-row[row-id="r1"] .ag-cell[col-id="b"]')).toBeTruthy()
        );

        act(() => api!.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['a', 'b'] }));
        await waitFor(() => expect(overlayIn('r0')).not.toBeNull());

        act(() => api!.setGridOption('rowData', rowData.slice(2)));
        await waitFor(() => expect(overlayIn('r2')).not.toBeNull());

        expect(getGridElement(api!)!.querySelector('.ag-row[row-id="r0"]')).not.toBeNull();
        expect(overlayIn('r0')).toBeNull();
    });

    test('clearing an off-screen range removes its outline after a StrictMode remount', async () => {
        let api: GridApi | undefined;
        const renderGrid = () =>
            render(
                <React.StrictMode>
                    <AgGridReact
                        columnDefs={Array.from({ length: 20 }, (_, i) => ({ colId: `c${i}`, width: 200 }))}
                        rowData={[{}, {}, {}]}
                        cellSelection
                        suppressColumnVirtualisation={false}
                        onGridReady={(e) => {
                            api = e.api;
                        }}
                    />
                </React.StrictMode>
            );
        const first = renderGrid();
        await waitFor(() => expect(getGridElement(api!)?.querySelector('.ag-cell[col-id="c0"]')).toBeTruthy());
        first.unmount();
        api = undefined;
        renderGrid();
        await waitFor(() => expect(getGridElement(api!)?.querySelector('.ag-cell[col-id="c0"]')).toBeTruthy());
        act(() => api!.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['c0', 'c1'] }));
        await waitFor(() => expect(rangeOverlays(api!)).toEqual(['c0,c1:start,end']));

        act(() => api!.ensureColumnVisible('c19'));
        const root = getGridElement(api!)!;
        await waitFor(() => expect(root.querySelector('.ag-cell[col-id="c0"]')).toBeNull());
        act(() => api!.clearCellSelection());
        await waitFor(() => expect(root.querySelector('.ag-range-overlay')).toBeNull());

        act(() => api!.ensureColumnVisible('c0'));
        await waitFor(() => expect(root.querySelector('.ag-cell[col-id="c0"]')).not.toBeNull());
        expect(root.querySelector('.ag-range-overlay')).toBeNull();
    });
});
