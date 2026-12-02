import { act, cleanup, render, waitFor } from '@testing-library/react';
import React, { StrictMode } from 'react';

import type { ColDef, GridApi } from 'ag-grid-community';
import { AllCommunityModule, getGridElement } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('shared pinned row sections (React)', () => {
    afterEach(cleanup);

    test('keeps ownership and live cells through pinning, row replacement and StrictMode remounts', async () => {
        let api: GridApi | undefined;
        const columns: ColDef[] = [
            { field: 'left', pinned: 'left', spanRows: true },
            { field: 'centre', editable: true },
            { field: 'right', pinned: 'right', editable: true },
        ];
        const grid = (key: string, reversed: boolean) => (
            <StrictMode>
                <AgGridReact
                    key={key}
                    modules={[AllCommunityModule]}
                    columnDefs={columns}
                    enableCellSpan
                    animateRows={false}
                    ensureDomOrder
                    getRowId={({ data }) => data.id}
                    rowData={(reversed ? ['c', 'b', 'a'] : ['a', 'b', 'c']).map((id) => ({
                        id,
                        left: 'Span',
                        centre: id,
                        right: id,
                    }))}
                    onGridReady={(event) => {
                        api = event.api;
                    }}
                />
            </StrictMode>
        );
        const view = render(grid('first', false));
        await waitFor(() => expect(api?.getDisplayedRowCount()).toBe(3));

        const expectOwnership = () => {
            const root = getGridElement(api!)!;
            const rows = root.querySelectorAll<HTMLElement>('.ag-row[role="row"]');
            expect(rows).toHaveLength(3);
            for (const row of rows) {
                const ids = row.getAttribute('aria-owns')!.split(' ');
                expect(ids).toHaveLength(3);
                for (const id of ids) {
                    expect(root.querySelector(`[id="${id}"]`)).not.toBeNull();
                }
            }
            expect(
                root.querySelectorAll('.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row')
            ).toHaveLength(3);
            expect(root.querySelectorAll('.ag-spanned-cell[col-id="left"]')).toHaveLength(1);
        };
        await waitFor(expectOwnership);
        view.rerender(grid('first', true));
        await waitFor(() => expect(api!.getDisplayedRowAtIndex(0)!.id).toBe('c'));
        expectOwnership();
        expect(
            Array.from(
                getGridElement(api!)!.querySelectorAll(
                    '.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row'
                ),
                (row) => row.getAttribute('row-id')
            )
        ).toEqual(['c', 'b', 'a']);

        act(() => {
            api!.startEditingCell({ rowIndex: 0, colKey: 'right' });
        });
        await waitFor(() => expect(getGridElement(api!)!.querySelector('.ag-pinned-right-rows input')).not.toBeNull());
        act(() => api!.stopEditing());
        act(() => {
            api!.applyColumnState({ state: [{ colId: 'right', pinned: null }] });
        });
        await waitFor(() =>
            expect(
                getGridElement(api!)!.querySelectorAll('.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row')
            ).toHaveLength(0)
        );
        act(() => {
            api!.applyColumnState({ state: [{ colId: 'right', pinned: 'right' }] });
        });
        await waitFor(expectOwnership);

        const previous = api;
        view.rerender(grid('second', false));
        await waitFor(() => expect(api).not.toBe(previous));
        await waitFor(expectOwnership);
        view.unmount();
        expect(document.querySelector('.ag-pinned-left-rows')).toBeNull();
        expect(document.querySelector('.ag-pinned-right-rows')).toBeNull();
    });
});
