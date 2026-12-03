import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React, { StrictMode } from 'react';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    ModuleRegistry,
    PaginationModule,
    RowApiModule,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

const rowData = Array.from({ length: 30 }, (_, i) => ({ id: 'r' + i, sport: 'S' + (i % 4), gold: i }));

const flush = async () => {
    await act(async () => {
        await asyncSetTimeout(0);
    });
};

const shownSports = (container: HTMLElement): string[] =>
    [...container.querySelectorAll('.ag-row[row-id]')]
        .sort((a, b) => Number(a.getAttribute('row-index')) - Number(b.getAttribute('row-index')))
        .map((row) => row.getAttribute('row-id') + ':' + row.querySelector('[col-id="sport"]')?.textContent);

describe('rows show their new data once the rows refresh, in React', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([
            ClientSideRowModelModule,
            ClientSideRowModelApiModule,
            PaginationModule,
            RowApiModule,
        ]);
        // There is no TestGridsManager to install the layout mock the grid needs to become ready.
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    test('new rowData with pagination turned on, a transaction and a row written outside both show the new data', async () => {
        let api: GridApi | undefined;
        const container = render(
            <StrictMode>
                <div style={{ height: 400, width: 600 }}>
                    <AgGridReact
                        columnDefs={[{ field: 'sport' }, { field: 'gold', sort: 'desc' }]}
                        rowData={rowData}
                        getRowId={(p) => p.data.id}
                        paginationPageSize={10}
                        paginationPageSizeSelector={false}
                        suppressRowVirtualisation
                        onGridReady={(event) => (api = event.api)}
                    />
                </div>
            </StrictMode>
        ).container;
        await waitFor(() => expect(api?.getDisplayedRowCount()).toBe(30));
        await waitFor(() => expect(shownSports(container).length).toBe(30));
        const firstPage = (suffix: string) =>
            rowData
                .slice(20)
                .reverse()
                .map((r) => r.id + ':' + r.sport + suffix);

        act(() =>
            api!.updateGridOptions({ pagination: true, rowData: rowData.map((r) => ({ ...r, sport: r.sport + '!' })) })
        );
        await flush();
        await waitFor(() => expect(shownSports(container)).toEqual(firstPage('!')));

        act(() => {
            api!.applyTransaction({ update: rowData.map((r) => ({ ...r, sport: r.sport + '?' })) });
        });
        await flush();
        await waitFor(() => expect(shownSports(container)).toEqual(firstPage('?')));

        act(() => api!.getRowNode('r29')!.setData({ id: 'r29', sport: 'set', gold: 29 }));
        await flush();
        await waitFor(() => expect(shownSports(container)).toEqual(['r29:set', ...firstPage('?').slice(1)]));
    });
});
