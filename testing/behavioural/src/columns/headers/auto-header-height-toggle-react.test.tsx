import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout, nextAnimationFrame } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';

import type { GridApi, GridReadyEvent } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

const rowData = [{ auto: 1, normal: 2 }];

describe('React autoHeaderHeight toggle', () => {
    afterEach(() => cleanup());

    it('clears the measured header height when autoHeaderHeight is toggled off', async () => {
        const apiRef: { current?: GridApi } = {};
        render(
            <AgGridReact
                rowData={rowData}
                columnDefs={[{ colId: 'auto', autoHeaderHeight: true, headerName: 'Auto' }, { colId: 'normal' }]}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );

        await waitFor(() => expect(apiRef.current).toBeDefined());
        const api = apiRef.current!;
        const autoCol = () => api.getColumn('auto')!;

        await waitFor(() => expect(autoCol().getAutoHeaderHeight()).not.toBeNull());

        act(() => {
            api.setGridOption('columnDefs', [{ colId: 'auto', headerName: 'Auto' }, { colId: 'normal' }]);
        });

        await waitFor(() => {
            expect(autoCol().isAutoHeaderHeight()).toBe(false);
            expect(autoCol().getAutoHeaderHeight()).toBeNull();
        });
    });

    it.skip('keeps a group header row at its measured auto height when the header is refreshed', async () => {
        // the outer group's header wraps to 90px; every other header keeps its default height
        mockGridLayout.init();
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper') &&
            el.closest('.ag-header-group-cell')?.getAttribute('col-id')?.startsWith('tall')
                ? 90
                : undefined;
        onTestFinished(() => {
            mockGridLayout.useRealOffsetDimensions = false;
            mockGridLayout.elementHeightOverride = undefined;
        });
        const apiRef: { current?: GridApi } = {};
        const { container } = render(
            <AgGridReact
                rowData={rowData}
                columnDefs={[
                    {
                        groupId: 'tall',
                        headerName: 'Tall',
                        autoHeaderHeight: true,
                        children: [{ groupId: 'inner', headerName: 'Inner', children: [{ colId: 'auto' }] }],
                    },
                    { colId: 'normal' },
                ]}
                headerHeight={30}
                groupHeaderHeight={40}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        const rows = () => Array.from(container.querySelectorAll<HTMLElement>('.ag-header-row'));
        const placed = () =>
            rows().map((row) => `${row.getAttribute('aria-rowindex')}:${row.style.top}/${row.style.height}`);
        const measured = ['1:0px/90px', '2:90px/40px', '3:130px/30px'];
        await waitFor(() => expect(placed()).toEqual(measured));
        const rowsBefore = rows();

        act(() => {
            apiRef.current!.refreshHeader();
        });

        // every row is drawn anew
        expect(rows().map((row) => rowsBefore.includes(row))).toEqual([false, false, false]);
        expect(placed()).toEqual(measured);
    });

    it('measures an auto-height header again after a sort that only pads its cell', async () => {
        // application CSS pads a sorted header cell: its wrapper keeps its size, so no resize is reported
        mockGridLayout.init();
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper') ? 40 : undefined;
        const style = document.createElement('style');
        style.textContent = '.ag-header-cell[aria-sort="ascending"] { padding-top: 30px; }';
        document.head.appendChild(style);
        onTestFinished(() => {
            style.remove();
            mockGridLayout.useRealOffsetDimensions = false;
            mockGridLayout.elementHeightOverride = undefined;
        });
        const apiRef: { current?: GridApi } = {};
        render(
            <AgGridReact
                rowData={rowData}
                columnDefs={[{ colId: 'auto', autoHeaderHeight: true, wrapHeaderText: true }]}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        await waitFor(() => expect(apiRef.current?.getColumn('auto')!.getAutoHeaderHeight()).toBe(40));
        const api = apiRef.current!;
        // the cell's first measure, made before it was in the document, is tried again a frame later
        await act(async () => {
            await nextAnimationFrame();
            await asyncSetTimeout(0);
        });

        act(() => {
            api.applyColumnState({ state: [{ colId: 'auto', sort: 'asc' }] });
        });

        await waitFor(() => expect(api.getColumn('auto')!.getAutoHeaderHeight()).toBe(70));
    });
});
