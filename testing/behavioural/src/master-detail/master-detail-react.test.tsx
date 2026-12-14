import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { GetDetailRowDataParams, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, RowApiModule, ValidationModule } from 'ag-grid-community';
import { MasterDetailModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

describe('master/detail grid lifecycle (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, MasterDetailModule, RowApiModule, ValidationModule]);
    });

    afterEach(() => cleanup());

    test('parent re-renders preserve nested detail grids', async () => {
        let api: GridApi | undefined;
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'id', cellRenderer: 'agGroupCellRenderer' }],
            rowData: [{ id: 'master' }],
            getRowId: ({ data }) => data.id,
            masterDetail: true,
            animateRows: false,
            detailCellRendererParams: {
                detailGridOptions: {
                    columnDefs: [{ field: 'id', cellRenderer: 'agGroupCellRenderer' }],
                    getRowId: ({ data }) => data.id,
                    masterDetail: true,
                    detailCellRendererParams: {
                        detailGridOptions: { columnDefs: [{ field: 'value' }] },
                        getDetailRowData: (params: GetDetailRowDataParams) => {
                            params.successCallback([{ value: 'Grandchild' }]);
                        },
                    },
                } satisfies GridOptions,
                getDetailRowData: (params: GetDetailRowDataParams) => {
                    params.successCallback([{ id: 'child' }]);
                },
            },
            onGridReady: (event) => {
                api = event.api;
            },
        };
        const { container, rerender } = render(
            <React.StrictMode>
                <AgGridReact gridOptions={gridOptions} className="before" />
            </React.StrictMode>
        );
        await waitFor(() => expect(api).toBeDefined());
        const masterApi = api!;

        act(() => masterApi.getRowNode('master')!.setExpanded(true, undefined, true));
        await waitFor(() => expect(masterApi.getDetailGridInfo('detail_master')?.api).toBeDefined());
        const detailApi = masterApi.getDetailGridInfo('detail_master')!.api!;
        await waitFor(() => expect(detailApi.getRowNode('child')).toBeDefined());

        act(() => detailApi.getRowNode('child')!.setExpanded(true, undefined, true));
        await waitFor(() => expect(detailApi.getDetailGridInfo('detail_child')?.api).toBeDefined());
        const nestedDetailApi = detailApi.getDetailGridInfo('detail_child')!.api!;
        await waitFor(() => {
            expect(container.querySelector('[row-id="detail_child"] .ag-cell-value')?.textContent).toBe('Grandchild');
        });
        const nestedDetailRow = container.querySelector('[row-id="detail_child"]');

        rerender(
            <React.StrictMode>
                <AgGridReact gridOptions={gridOptions} className="after" />
            </React.StrictMode>
        );

        expect(container.querySelector('.after')).not.toBeNull();
        expect(api).toBe(masterApi);
        expect(masterApi.getDetailGridInfo('detail_master')?.api).toBe(detailApi);
        expect(detailApi.getDetailGridInfo('detail_child')?.api).toBe(nestedDetailApi);
        expect(container.querySelector('[row-id="detail_child"]')).toBe(nestedDetailRow);
        expect(nestedDetailApi.isDestroyed()).toBe(false);
    });
});
