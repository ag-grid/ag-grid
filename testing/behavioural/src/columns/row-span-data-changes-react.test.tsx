import { act, cleanup, render, waitFor } from '@testing-library/react';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';

import type { GridApi } from 'ag-grid-community';
import {
    CellSpanModule,
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    HighlightChangesModule,
    RowApiModule,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('row spans follow the data that changes them (React)', () => {
    beforeAll(() => {
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    test.skip.each([
        [
            'a transaction',
            (api: GridApi, updates: { id: string; a: string }[]) => api.applyTransaction({ update: updates }),
        ],
        [
            'setDataValue',
            (api: GridApi, updates: { id: string; a: string }[]) =>
                updates.forEach((update) => api.getRowNode(update.id)!.setDataValue('a', update.a)),
        ],
    ] as const)(
        'an update by %s that a span survives flashes the cell a split row now shows only when its value differs',
        async (_name, update) => {
            let api: GridApi | undefined;
            const { container } = render(
                <React.StrictMode>
                    <AgGridReact
                        enableCellSpan
                        getRowId={(p) => p.data.id}
                        cellFlashDuration={60000}
                        columnDefs={[{ field: 'a', spanRows: true, enableCellChangeFlash: true }]}
                        rowData={[
                            { id: 'p1', a: 'X' },
                            { id: 'p2', a: 'X' },
                            { id: 'p3', a: 'X' },
                            { id: 'q1', a: 'W' },
                            { id: 'q2', a: 'W' },
                            { id: 'q3', a: 'W' },
                        ]}
                        modules={[
                            ClientSideRowModelModule,
                            ClientSideRowModelApiModule,
                            RowApiModule,
                            CellSpanModule,
                            HighlightChangesModule,
                        ]}
                        onGridReady={(e) => (api = e.api)}
                    />
                </React.StrictMode>
            );
            const shownSpans = () =>
                Array.from(
                    container.querySelectorAll('.ag-spanned-cell'),
                    (cell) => `${cell.textContent!.trim()}:${cell.getAttribute('aria-rowspan')}`
                );
            const flashed = () =>
                Array.from(container.querySelectorAll('.ag-cell-data-changed'), (cell) =>
                    cell.closest('[row-id]')!.getAttribute('row-id')
                ).sort();
            const ownCell = (id: string) =>
                container.querySelector(`.ag-row:not(.ag-spanned-row)[row-id="${id}"] [col-id="a"]`);
            await waitFor(() => expect(shownSpans()).toEqual(['X:3', 'W:3']));

            // the span keeps its first rows with the new value; the row split off still shows what the span did
            act(() => {
                update(api!, [
                    { id: 'p1', a: 'V' },
                    { id: 'p2', a: 'V' },
                ]);
            });
            await waitFor(() => expect(shownSpans()).toEqual(['V:2', 'W:3']));
            await waitFor(() => expect(ownCell('p3')).not.toBeNull());
            await waitFor(() => expect(flashed()).toEqual(['p1']));

            // the last row of another span is split off with a value of its own
            act(() => {
                update(api!, [{ id: 'q3', a: 'Z' }]);
            });
            await waitFor(() => expect(shownSpans()).toEqual(['V:2', 'W:2']));
            await waitFor(() => expect(ownCell('q3')).not.toBeNull());
            await waitFor(() => expect(flashed()).toEqual(['p1', 'q3']));
        }
    );
});
