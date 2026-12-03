import { act, cleanup, render, waitFor } from '@testing-library/react';
import { accessibleRowCells } from 'ag-test-utils';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import type { GridApi, GridReadyEvent } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('React header rows in the browser table model', () => {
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
            columns: accessibleRowCells(columnRow()).map((cell) => cell.getAttribute('col-id')),
            groups: accessibleRowCells(groupRow()).map((cell) => cell.textContent!.trim()),
        }).toEqual({
            columns: ['a', 'b', 'c', 'z'],
            groups: ['G', 'G', 'G', ''],
        });

        // each hidden cell sits at its own column, as a screen reader scrolls it into view
        const placement = (cell: HTMLElement) => ({ left: cell.style.left, right: cell.style.right });
        const placed = Array.from(groupRow().querySelectorAll<HTMLElement>('.ag-header-aria-cell'), (cell) => ({
            cell: placement(cell),
            column: placement(
                columnRow().querySelector<HTMLElement>(`[aria-colindex="${cell.getAttribute('aria-colindex')}"]`)!
            ),
        }));
        expect(placed).toHaveLength(3);
        expect(placed.map(({ cell }) => cell)).toEqual(placed.map(({ column }) => column));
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
            accessibleRowCells(document.querySelector('.ag-header-row-group')!).map((cell) => cell.textContent!.trim());
        await waitFor(() => expect(groupNames()).toEqual(['G', 'G']));

        act(() => apiRef.current!.setGridOption('columnDefs', columnDefs('Renamed')));
        await waitFor(() => expect(groupNames()).toEqual(['Renamed', 'Renamed']));
    });
});
