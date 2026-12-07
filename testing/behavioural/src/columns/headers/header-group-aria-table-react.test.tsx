import { act, cleanup, render, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { accessibleRowCells, asyncSetTimeout } from 'ag-test-utils';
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

    it('after a moved group expands, the header and body rows are in column order, with each group over its columns', async () => {
        const apiRef: { current?: GridApi } = {};
        render(
            <AgGridReact
                rowData={[{ a: 1, b: 2, t: 3, x: 4, y: 5 }]}
                columnDefs={[
                    { groupId: 'g1', headerName: 'G1', children: [{ field: 'a' }, { field: 'b' }] },
                    {
                        groupId: 'g2',
                        headerName: 'G2',
                        children: [
                            { field: 't', columnGroupShow: 'closed' },
                            { field: 'x', columnGroupShow: 'open' },
                            { field: 'y', columnGroupShow: 'open' },
                        ],
                    },
                ]}
                modules={[AllCommunityModule]}
                onGridReady={(e: GridReadyEvent) => {
                    apiRef.current = e.api;
                }}
            />
        );
        const colIds = (row: Element) => accessibleRowCells(row).map((cell) => cell.getAttribute('col-id'));
        const rows = () => ({
            groups: accessibleRowCells(document.querySelector('.ag-header-row-group')!).map((cell) =>
                cell.textContent!.trim()
            ),
            columns: colIds(document.querySelector('.ag-header-row-column')!),
            body: colIds(document.querySelector('.ag-row')!),
        });
        await waitFor(() => expect(rows().body).toEqual(['a', 'b', 't']));

        act(() => apiRef.current!.moveColumns(['t', 'x', 'y'], 0));
        act(() => apiRef.current!.setColumnGroupOpened('g2', true));

        await waitFor(() =>
            expect(rows()).toEqual({
                groups: ['G2', 'G2', 'G1', 'G1'],
                columns: ['x', 'y', 'a', 'b'],
                body: ['x', 'y', 'a', 'b'],
            })
        );
    });

    describe('focus as a row is put in column order', () => {
        const renderThreeColumns = () => {
            const apiRef: { current?: GridApi } = {};
            render(
                <AgGridReact
                    rowData={[{ a: 1, b: 2, c: 3 }]}
                    columnDefs={[{ field: 'a', editable: true }, { field: 'b' }, { field: 'c' }]}
                    modules={[AllCommunityModule]}
                    onGridReady={(e: GridReadyEvent) => {
                        apiRef.current = e.api;
                    }}
                />
            );
            return apiRef;
        };
        const colIds = (selector: string) =>
            Array.from(document.querySelectorAll(`${selector} [col-id]`), (cell) => cell.getAttribute('col-id'));
        const rowsInOrder = async (columnOrder: string[]) => {
            await waitFor(() => expect(colIds('.ag-header-row-column')).toEqual(columnOrder));
            await waitFor(() => expect(colIds('.ag-row')).toEqual(columnOrder));
        };
        /** The grid applies the state it starts from without animation until the next turn. */
        const startAnimating = async () => {
            await act(async () => {
                await asyncSetTimeout(0);
            });
        };

        it('a header moved right by keyboard keeps focus', async () => {
            renderThreeColumns();
            await waitFor(() => expect(colIds('.ag-row')).toEqual(['a', 'b', 'c']));
            await startAnimating();

            const moved = document.querySelector<HTMLElement>('.ag-header-cell[col-id="a"]')!;
            act(() => moved.focus());
            await userEvent.setup().keyboard('{Shift>}{ArrowRight}{/Shift}');

            await rowsInOrder(['b', 'a', 'c']);
            expect(document.activeElement).toBe(moved);
        });

        it('a cell editor keeps focus when its column moves', async () => {
            const apiRef = renderThreeColumns();
            await waitFor(() => expect(colIds('.ag-row')).toEqual(['a', 'b', 'c']));
            await startAnimating();

            act(() => apiRef.current!.startEditingCell({ rowIndex: 0, colKey: 'a' }));
            const eEditor = await waitFor(() => {
                const eInput = document.querySelector<HTMLElement>('.ag-row [col-id="a"] input')!;
                expect(document.activeElement).toBe(eInput);
                return eInput;
            });
            act(() => apiRef.current!.moveColumns(['a'], 1));

            await rowsInOrder(['b', 'a', 'c']);
            expect({ focused: document.activeElement, editing: apiRef.current!.getEditingCells().length }).toEqual({
                focused: eEditor,
                editing: 1,
            });
        });
    });
});
