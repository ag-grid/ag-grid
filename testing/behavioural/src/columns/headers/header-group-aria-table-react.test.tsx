import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import type { GridApi, GridReadyEvent } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

const CELL_ROLES = new Set(['columnheader', 'gridcell', 'rowheader']);

/**
 * The cells a browser places in `row`, in DOM order: owned by `row` and not hidden from assistive technology, by ARIA or
 * by the theme's `display: none` rules, which happy-dom does not apply.
 */
const accessibleCells = (row: Element): Element[] =>
    Array.from(row.querySelectorAll('[role]')).filter(
        (cell) =>
            CELL_ROLES.has(cell.getAttribute('role')!) &&
            cell.closest('[role="row"]') === row &&
            cell.closest('[aria-hidden="true"], .ag-hidden, .ag-header-group-cell-no-group.ag-header-span-height') ==
                null
    );

describe('React header rows in the browser table model (AG-19436)', () => {
    afterEach(() => cleanup());

    it('after a group expands, each header row has one cell per column, in column order', async () => {
        const apiRef: { current?: GridApi } = {};
        render(
            <AgGridReact
                rowData={[{ a: 1, b: 2, c: 3, z: 4 }]}
                columnDefs={[
                    {
                        groupId: 'g',
                        headerName: 'G',
                        children: [
                            { field: 'a' },
                            { field: 'b', columnGroupShow: 'open' },
                            { field: 'c', columnGroupShow: 'open' },
                        ],
                    },
                    { field: 'z' },
                ]}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        const columnRow = () => document.querySelector('.ag-header-row-column')!;
        const groupRow = () => document.querySelector('.ag-header-row-group')!;
        await waitFor(() => expect(columnRow().querySelector('[col-id="z"]')).not.toBeNull());

        act(() => apiRef.current!.setColumnGroupOpened('g', true));
        await waitFor(() => expect(columnRow().querySelector('[col-id="c"]')).not.toBeNull());

        expect({
            columns: accessibleCells(columnRow()).map((cell) => cell.getAttribute('col-id')),
            groups: accessibleCells(groupRow()).map((cell) => cell.textContent!.trim()),
        }).toEqual({
            columns: ['a', 'b', 'c', 'z'],
            groups: ['G', 'G', 'G', ''],
        });
    });
    it('after a column moves, the column header row keeps the same DOM order as the body row', async () => {
        const apiRef: { current?: GridApi } = {};
        render(
            <AgGridReact
                rowData={[{ a: 1, b: 2, c: 3, d: 4 }]}
                columnDefs={[{ field: 'a' }, { field: 'b' }, { field: 'c' }, { field: 'd' }]}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        const bodyRow = () => document.querySelector('.ag-row')!;
        const columnRow = () => document.querySelector('.ag-header-row-column')!;
        await waitFor(() => expect(accessibleCells(bodyRow())).toHaveLength(4));

        act(() => apiRef.current!.moveColumns(['a'], 3));
        await waitFor(() =>
            expect(apiRef.current!.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'c', 'd', 'a'])
        );

        // Body rows keep a moved cell where it was drawn, so the header must too, or each column gets another's header.
        const domOrder = (row: Element) => accessibleCells(row).map((cell) => cell.getAttribute('col-id'));
        await waitFor(() => expect(domOrder(columnRow())).toEqual(domOrder(bodyRow())));
    });
    it('renaming a group renames the hidden cells repeating its name', async () => {
        const apiRef: { current?: GridApi } = {};
        const columnDefs = (headerName: string) => [{ headerName, children: [{ field: 'a' }, { field: 'b' }] }];
        render(
            <AgGridReact
                rowData={[{ a: 1, b: 2 }]}
                columnDefs={columnDefs('G')}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        const groupNames = () =>
            accessibleCells(document.querySelector('.ag-header-row-group')!).map((cell) => cell.textContent!.trim());
        await waitFor(() => expect(groupNames()).toEqual(['G', 'G']));

        act(() => apiRef.current!.setGridOption('columnDefs', columnDefs('Renamed')));
        await waitFor(() => expect(groupNames()).toEqual(['Renamed', 'Renamed']));
    });
});
