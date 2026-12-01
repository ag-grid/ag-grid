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
            columns: accessibleCells(columnRow()).map((cell) => cell.getAttribute('col-id')),
            groups: accessibleCells(groupRow()).map((cell) => cell.textContent!.trim()),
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
            accessibleCells(document.querySelector('.ag-header-row-group')!).map((cell) => cell.textContent!.trim());
        await waitFor(() => expect(groupNames()).toEqual(['G', 'G']));

        act(() => apiRef.current!.setGridOption('columnDefs', columnDefs('Renamed')));
        await waitFor(() => expect(groupNames()).toEqual(['Renamed', 'Renamed']));
    });
});
