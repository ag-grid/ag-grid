import { act, cleanup, render, waitFor } from '@testing-library/react';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnAutoSizeModule,
    ModuleRegistry,
    RowApiModule,
} from 'ag-grid-community';
import { ServerSideRowModelApiModule, ServerSideRowModelModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

/** React draws cells after a data change returns, so an auto-size asked for right after it waits for them. */
describe('column auto-size after a data change (React)', () => {
    function renderGrid(options: GridOptions): Promise<GridApi> {
        return new Promise<GridApi>((resolve) => {
            render(<AgGridReact {...options} onGridReady={(e) => resolve(e.api)} />);
        });
    }

    beforeAll(() => {
        ModuleRegistry.registerModules([
            ClientSideRowModelModule,
            ColumnApiModule,
            ColumnAutoSizeModule,
            RowApiModule,
            ServerSideRowModelModule,
            ServerSideRowModelApiModule,
        ]);
        mockGridLayout.init();
        mockGridLayout.useRealOffsetDimensions = true;
    });

    afterAll(() => {
        mockGridLayout.useRealOffsetDimensions = false;
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    function measureFormsAt50(): void {
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.tagName === 'FORM' ? 50 : 0;
        });
    }

    test('an auto-size asked for right after a server-side transaction sizes the column once its cells are drawn', async () => {
        const api = await renderGrid({
            columnDefs: [{ field: 'a', width: 100 }],
            rowModelType: 'serverSide',
            getRowId: (params) => params.data.id,
            serverSideDatasource: {
                getRows: (params) => params.success({ rowData: [{ id: '1', a: 'x' }], rowCount: 1 }),
            },
            autoSizePadding: 0,
        });
        await waitFor(() => expect(api.getRowNode('1')?.data?.a).toBe('x'));
        measureFormsAt50();

        let widthAsCalled = 0;
        act(() => {
            api.applyServerSideTransaction({ update: [{ id: '1', a: 'y' }] });
            api.autoSizeColumns(['a']);
            widthAsCalled = api.getColumn('a')!.getActualWidth();
        });

        expect(widthAsCalled).toBe(100);
        await waitFor(() => expect(api.getColumn('a')!.getActualWidth()).toBe(50));
    });
});
