import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelApiModule, ClientSideRowModelModule } from 'ag-grid-community';
import { FormulaModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

describe('ag-grid formulas cache behaviour (React)', () => {
    beforeAll(() => {
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    test.skip('rowData replaced through the prop, and a transaction, each read every drawn cell once', async () => {
        const reads: string[] = [];
        // a formula can read any row, so the update checks every drawn row, the unchanged one too
        const columnDefs: ColDef[] = [
            {
                colId: 'product',
                valueGetter: (params) => {
                    const data = params.data;
                    if (!data) {
                        return undefined;
                    }
                    reads.push(data.id);
                    return data.product;
                },
            },
            { field: 'price', allowFormula: true },
        ];
        const getRowId = (params: { data: { id: string } }) => params.data.id;
        const grid = (rowData: object[]) => (
            <React.StrictMode>
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={rowData}
                    getRowId={getRowId}
                    modules={[ClientSideRowModelModule, ClientSideRowModelApiModule, FormulaModule]}
                    onGridReady={(e) => (api = e.api)}
                />
            </React.StrictMode>
        );
        let api: GridApi | undefined;
        const { container, rerender } = render(
            grid([
                { id: 'x', product: 'A', price: 1 },
                { id: 'y', product: 'B', price: 2 },
            ])
        );
        const products = () =>
            Array.from(container.querySelectorAll('.ag-cell[col-id="product"]'), (cell) => cell.textContent);
        const settle = () =>
            act(async () => {
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
            });

        await waitFor(() => expect(products()).toEqual(['A', 'B']));
        await settle();

        const readsBy: Record<string, string[]> = {};
        reads.length = 0;
        await act(async () => {
            rerender(
                grid([
                    { id: 'x', product: 'A2', price: 1 },
                    { id: 'y', product: 'B', price: 2 },
                ])
            );
        });
        await waitFor(() => expect(products()).toEqual(['A2', 'B']));
        await settle();
        readsBy.rowData = [...reads].sort();

        reads.length = 0;
        await act(async () => {
            api!.applyTransaction({ update: [{ id: 'x', product: 'A3', price: 1 }] });
        });
        await waitFor(() => expect(products()).toEqual(['A3', 'B']));
        await settle();
        readsBy.transaction = [...reads].sort();

        expect(readsBy).toEqual({ rowData: ['x', 'y'], transaction: ['x', 'y'] });
    });
});
