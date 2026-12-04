import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React, { forwardRef, useImperativeHandle, useState } from 'react';

import type { ColDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelApiModule, ClientSideRowModelModule, ColumnApiModule } from 'ag-grid-community';
import { FormulaModule } from 'ag-grid-enterprise';
import type { CustomCellRendererProps } from 'ag-grid-react';
import { AgGridReact } from 'ag-grid-react';

describe('ag-grid formulas cache behaviour (React)', () => {
    beforeAll(() => {
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    test('rowData replaced through the prop, and a transaction, each read every drawn cell once', async () => {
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
                    modules={[ClientSideRowModelModule, ClientSideRowModelApiModule, ColumnApiModule, FormulaModule]}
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
                    { id: 'x', product: 'A2', price: 5 },
                    { id: 'y', product: 'B', price: 2 },
                ])
            );
        });
        await waitFor(() => expect(products()).toEqual(['A2', 'B']));
        await settle();
        readsBy.rowData = [...reads].sort();

        reads.length = 0;
        await act(async () => {
            api!.applyTransaction({ update: [{ id: 'x', product: 'A3', price: 7 }] });
        });
        await waitFor(() => expect(products()).toEqual(['A3', 'B']));
        await settle();
        readsBy.transaction = [...reads].sort();

        expect(readsBy).toEqual({ rowData: ['x', 'y'], transaction: ['x', 'y'] });
    });

    test('rowData replaced through the prop, and a transaction, each refresh a changed cell once, formula cells too, and a sort refreshes none', async () => {
        const refreshes: string[] = [];
        const ProductRenderer = forwardRef<
            { refresh(params: CustomCellRendererProps): boolean },
            CustomCellRendererProps
        >((props, ref) => {
            const [value, setValue] = useState(props.value);
            useImperativeHandle(ref, () => ({
                refresh(params: CustomCellRendererProps) {
                    refreshes.push(`${params.node.id}.${params.colDef?.colId ?? params.colDef?.field}`);
                    setValue(params.value);
                    return true;
                },
            }));
            return <span>{value}</span>;
        });
        const columnDefs: ColDef[] = [
            { field: 'product', cellRenderer: ProductRenderer },
            { field: 'price', allowFormula: true, cellRenderer: ProductRenderer },
            { colId: 'total', allowFormula: true, valueGetter: () => '=SUM(B1:B2)', cellRenderer: ProductRenderer },
        ];
        const getRowId = (params: { data: { id: string } }) => params.data.id;
        const grid = (rowData: object[]) => (
            <React.StrictMode>
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={rowData}
                    getRowId={getRowId}
                    modules={[ClientSideRowModelModule, ClientSideRowModelApiModule, ColumnApiModule, FormulaModule]}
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
        const texts = (colId: string) =>
            Array.from(container.querySelectorAll('.ag-row[row-id]'), (row) => ({
                index: Number(row.getAttribute('row-index')),
                text: row.querySelector(`.ag-cell[col-id="${colId}"]`)?.textContent,
            }))
                .sort((x, y) => x.index - y.index)
                .map((row) => row.text);
        const products = () => texts('product');
        const settle = () =>
            act(async () => {
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
            });

        await waitFor(() => expect(products()).toEqual(['A', 'B']));
        await settle();

        const repeated = (list: string[]) => list.filter((cell, i) => list.indexOf(cell) !== i);
        const refreshesBy: Record<string, string[]> = {};
        refreshes.length = 0;
        await act(async () => {
            rerender(
                grid([
                    { id: 'x', product: 'A2', price: 5 },
                    { id: 'y', product: 'B', price: 2 },
                ])
            );
        });
        await waitFor(() => expect(products()).toEqual(['A2', 'B']));
        await settle();
        refreshesBy.rowData = [...refreshes];
        const totalsBy: Record<string, (string | null | undefined)[]> = { rowData: texts('total') };

        refreshes.length = 0;
        await act(async () => {
            api!.applyTransaction({ update: [{ id: 'x', product: 'A3', price: 7 }] });
        });
        await waitFor(() => expect(products()).toEqual(['A3', 'B']));
        await settle();
        refreshesBy.transaction = [...refreshes];
        totalsBy.transaction = texts('total');

        refreshes.length = 0;
        await act(async () => {
            api!.applyColumnState({ state: [{ colId: 'price', sort: 'asc' }] });
        });
        await waitFor(() => expect(products()).toEqual(['B', 'A3']));
        await settle();
        refreshesBy.sort = [...refreshes];

        expect({
            totalsBy,
            repeated: { rowData: repeated(refreshesBy.rowData), transaction: repeated(refreshesBy.transaction) },
            sort: refreshesBy.sort,
        }).toEqual({
            totalsBy: { rowData: ['7', '7'], transaction: ['9', '9'] },
            repeated: { rowData: [], transaction: [] },
            sort: [],
        });
        expect(refreshesBy.rowData).toEqual(expect.arrayContaining(['x.product', 'x.price', 'x.total', 'y.total']));
        expect(refreshesBy.transaction).toEqual(expect.arrayContaining(['x.product', 'x.price', 'x.total', 'y.total']));
    });
});
