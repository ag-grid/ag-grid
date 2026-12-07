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
    it('removes the retained column and its group when focus returns to the body', async () => {
        const apiRef: { current?: GridApi } = {};
        render(
            <React.StrictMode>
                <AgGridReact
                    rowData={[{}]}
                    columnDefs={Array.from({ length: 10 }, (_, i) => ({
                        headerName: `G${i}`,
                        children: [{ colId: `c${i}`, headerName: `C${i}`, width: 200 }],
                    }))}
                    suppressColumnVirtualisation={false}
                    ensureDomOrder={false}
                    modules={[AllCommunityModule]}
                    onGridReady={(e: GridReadyEvent) => {
                        apiRef.current = e.api;
                    }}
                />
            </React.StrictMode>
        );
        await waitFor(() => expect(document.querySelector('.ag-header-cell[col-id="c0"]')).not.toBeNull());
        act(() => apiRef.current!.setFocusedHeader('c0'));
        act(() => apiRef.current!.ensureColumnVisible('c7', 'start'));
        await waitFor(() => expect(document.querySelector('.ag-row [col-id="c7"]')).not.toBeNull());
        expect(document.activeElement?.getAttribute('col-id')).toBe('c0');

        const bodyCell = document.querySelector<HTMLElement>('.ag-row [col-id="c7"]')!;
        act(() => bodyCell.focus());
        await waitFor(() => {
            expect(document.activeElement).toBe(bodyCell);
            const colIds = accessibleRowCells(document.querySelector('.ag-row')!).map((cell) =>
                cell.getAttribute('col-id')!
            );
            expect(
                accessibleRowCells(document.querySelector('.ag-header-row-group')!).map((cell) =>
                    cell.textContent!.trim()
                )
            ).toEqual(colIds.map((colId) => `G${colId.slice(1)}`));
            expect(document.querySelector('.ag-header-cell[col-id="c0"]')).toBeNull();
        });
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

    it.each([false, true])('a moved group remains associated with its columns (expanded: %s)', async (expanded) => {
        const apiRef: { current?: GridApi } = {};
        render(
            <React.StrictMode>
                <AgGridReact
                    rowData={[{ athlete: 'A', country: 'C', total: 6, gold: 1, silver: 2, bronze: 3 }]}
                    columnDefs={[
                        {
                            groupId: 'nc',
                            headerName: 'Name & Country',
                            children: [{ field: 'athlete' }, { field: 'country' }],
                        },
                        {
                            groupId: 'sr',
                            headerName: 'Sports Results',
                            children: [
                                { field: 'total', columnGroupShow: 'closed' },
                                { field: 'gold', columnGroupShow: 'open' },
                                { field: 'silver', columnGroupShow: 'open' },
                                { field: 'bronze', columnGroupShow: 'open' },
                            ],
                        },
                    ]}
                    modules={[AllCommunityModule]}
                    onGridReady={(e: GridReadyEvent) => {
                        apiRef.current = e.api;
                    }}
                />
            </React.StrictMode>
        );
        const colIds = (row: Element) => accessibleRowCells(row).map((cell) => cell.getAttribute('col-id'));
        const rows = () => ({
            groups: accessibleRowCells(document.querySelector('.ag-header-row-group')!).map((cell) =>
                cell.textContent!.trim()
            ),
            columns: colIds(document.querySelector('.ag-header-row-column')!),
            body: colIds(document.querySelector('.ag-row')!),
        });
        await waitFor(() => expect(rows().columns).toEqual(['athlete', 'country', 'total']));
        act(() => apiRef.current!.moveColumns(['total', 'gold', 'silver', 'bronze'], 0));
        if (expanded) {
            act(() => apiRef.current!.setColumnGroupOpened('sr', true));
        }
        const expectedColumns = expanded
            ? ['gold', 'silver', 'bronze', 'athlete', 'country']
            : ['athlete', 'country', 'total'];
        await waitFor(() =>
            expect(rows()).toEqual({
                groups: expectedColumns.map((col) =>
                    ['athlete', 'country'].includes(col) ? 'Name & Country' : 'Sports Results'
                ),
                columns: expectedColumns,
                body: expectedColumns,
            })
        );
    });
});
