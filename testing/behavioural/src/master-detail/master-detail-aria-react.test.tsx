import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { GetDetailRowDataParams, GridApi, GridReadyEvent } from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, RowApiModule, ValidationModule } from 'ag-grid-community';
import { MasterDetailModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

describe('master/detail grid ARIA roles (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, MasterDetailModule, RowApiModule, ValidationModule]);
    });

    afterEach(() => cleanup());

    test.each([false, true])(
        'the detail row owns a cell containing the detail grid (embedFullWidthRows=%s)',
        async (embedFullWidthRows) => {
            let api: GridApi | undefined;
            const { container } = render(
                <React.StrictMode>
                    <AgGridReact
                        columnDefs={[
                            { field: 'id', cellRenderer: 'agGroupCellRenderer', pinned: 'left' },
                            { field: 'name' },
                            { field: 'value', pinned: 'right' },
                        ]}
                        rowData={[{ id: 'master', name: 'Master', value: 1 }]}
                        getRowId={({ data }) => data.id}
                        masterDetail
                        embedFullWidthRows={embedFullWidthRows}
                        animateRows={false}
                        detailCellRendererParams={{
                            detailGridOptions: { columnDefs: [{ field: 'value' }] },
                            getDetailRowData: (params: GetDetailRowDataParams) => {
                                params.successCallback([{ value: 'Detail' }]);
                            },
                        }}
                        onGridReady={(event) => {
                            api = event.api;
                        }}
                    />
                </React.StrictMode>
            );
            await waitFor(() => expect(api).toBeDefined());

            for (let expansion = 0; expansion < 2; ++expansion) {
                act(() => api!.getRowNode('master')!.setExpanded(true, undefined, true));
                await waitFor(() => {
                    expect(container.querySelector('[row-id="detail_master"] [role="grid"]')).not.toBeNull();
                });

                const detailRow = container.querySelector('[row-id="detail_master"]')!;
                const detailGrid = detailRow.querySelector('[role="grid"]')!;
                const detailCell = detailGrid.closest('.ag-details-row')!;
                expect(detailRow.getAttribute('role')).toBe('row');
                expect(detailCell.getAttribute('role')).toBe('gridcell');
                expect(detailCell.closest('[role="row"]')).toBe(detailRow);

                const renderers = Array.from(detailRow.querySelectorAll('.ag-details-row'));
                expect(renderers).toHaveLength(embedFullWidthRows ? 3 : 1);
                for (const renderer of renderers) {
                    if (renderer !== detailCell) {
                        expect(renderer.childNodes).toHaveLength(0);
                        expect(renderer.hasAttribute('role')).toBe(false);
                    }
                }

                act(() => api!.getRowNode('master')!.setExpanded(false, undefined, true));
                expect(container.querySelector('[row-id="detail_master"]')).toBeNull();
            }
        }
    );

    test('the detail row owns a cell while data is pending and after an empty response', async () => {
        let detailApi: GridApi | undefined;
        let detailParams: GetDetailRowDataParams | undefined;
        const { container } = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'id', cellRenderer: 'agGroupCellRenderer' }]}
                    rowData={[{ id: 'master' }]}
                    getRowId={({ data }) => data.id}
                    masterDetail
                    groupDefaultExpanded={1}
                    detailCellRendererParams={{
                        detailGridOptions: {
                            columnDefs: [{ field: 'value' }],
                            onGridReady: (event: GridReadyEvent) => {
                                detailApi = event.api;
                            },
                        },
                        getDetailRowData: (params: GetDetailRowDataParams) => {
                            detailParams = params;
                        },
                    }}
                />
            </React.StrictMode>
        );
        await waitFor(() => {
            expect(detailParams).toBeDefined();
            expect(detailApi).toBeDefined();
            expect(container.querySelector('[row-id="detail_master"] [role="grid"]')).not.toBeNull();
        });

        const detailRow = container.querySelector('[row-id="detail_master"]')!;
        const detailGrid = detailRow.querySelector('[role="grid"]')!;
        const detailCell = detailGrid.closest('.ag-details-row')!;
        expect(detailCell.getAttribute('role')).toBe('gridcell');
        expect(detailCell.closest('[role="row"]')).toBe(detailRow);
        expect(detailApi!.getGridOption('rowData')).toBeUndefined();

        await act(async () => detailParams!.successCallback([]));

        expect(detailApi!.getGridOption('rowData')).toEqual([]);
        expect(container.contains(detailCell)).toBe(true);
        expect(detailCell.getAttribute('role')).toBe('gridcell');
        expect(container.contains(detailGrid)).toBe(true);
        expect(detailGrid.querySelector('.ag-row')).toBeNull();
    });
});
