import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { GridApi } from 'ag-grid-community';
import { CellStyleModule, ClientSideRowModelModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('Numeric cell class (react)', () => {
    afterEach(() => {
        cleanup();
    });

    test('is applied to number columns, not to right-aligned text columns, and follows column updates', async () => {
        let api: GridApi | undefined;
        const { container } = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'num' }, { field: 'text', type: 'rightAligned' }]}
                    rowData={[{ num: 1, text: 'abc' }]}
                    modules={[ClientSideRowModelModule, CellStyleModule]}
                    onGridReady={(e) => (api = e.api)}
                />
            </React.StrictMode>
        );
        const cell = (colId: string) => container.querySelector(`.ag-row[row-index="0"] .ag-cell[col-id="${colId}"]`);

        // Synchronisation, not an assertion: StrictMode destroys its first mount, so wait for the live api.
        await waitFor(() => expect(api?.isDestroyed()).toBe(false));
        await waitFor(() => expect(cell('num')).toHaveClass('ag-numeric-cell'));
        expect(cell('text')).toHaveClass('ag-right-aligned-cell');
        expect(cell('text')).not.toHaveClass('ag-numeric-cell');

        act(() => {
            api!.setGridOption('columnDefs', [{ field: 'num' }, { field: 'text', type: 'numericColumn' }]);
        });
        await waitFor(() => expect(cell('text')).toHaveClass('ag-numeric-cell'));
    });
});
