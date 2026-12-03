import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React, { StrictMode } from 'react';
import { flushSync } from 'react-dom';

import type { ColDef, GridApi, ICellRendererParams, RowStyle } from 'ag-grid-community';
import { AllCommunityModule, getGridElement } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('shared pinned row sections (React)', () => {
    afterEach(cleanup);

    test.each(['rowStyle', 'getRowStyle'] as const)(
        'keeps existing pinned sections consistent with React style updates from %s',
        async (option) => {
            let api: GridApi | undefined;
            const styles = (value: RowStyle) =>
                option === 'rowStyle' ? { rowStyle: value } : { getRowStyle: () => value };
            render(
                <StrictMode>
                    <AgGridReact
                        modules={[AllCommunityModule]}
                        columnDefs={[
                            { field: 'left', pinned: 'left' },
                            { field: 'centre' },
                            { field: 'right', pinned: 'right' },
                        ]}
                        rowData={[{ left: 'Left', centre: 'Centre', right: 'Right' }]}
                        rowClass="initial-row first-class"
                        {...styles({ fontSize: 14, opacity: 0.5, fontWeight: 'bold', '--row-accent': 'red' })}
                        onGridReady={(event) => (api = event.api)}
                    />
                </StrictMode>
            );
            await waitFor(() => expect(api?.getDisplayedRowCount()).toBe(1));
            const root = getGridElement(api!)!;
            const centre = root.querySelector<HTMLElement>('.ag-row[role="row"]')!;
            const fragments = Array.from(root.querySelectorAll<HTMLElement>('.ag-row-pinned-section'));
            expect(fragments).toHaveLength(2);
            for (const row of [centre, ...fragments]) {
                expect(row.classList.contains('initial-row')).toBe(true);
                expect(row.classList.contains('first-class')).toBe(true);
                expect(row.style.fontSize).toBe('14px');
                expect(row.style.fontWeight).toBe('bold');
                expect(row.style.getPropertyValue('--row-accent')).toBe('red');
            }

            act(() => api!.updateGridOptions(styles({ fontSize: 20, opacity: 0.75 })));
            await waitFor(() => {
                for (const row of [centre, ...fragments]) {
                    expect(row.isConnected).toBe(true);
                    expect(row.style.fontSize).toBe('20px');
                    expect(row.style.opacity).toBe('0.75');
                    expect(row.style.fontWeight).toBe('');
                    expect(row.style.getPropertyValue('--row-accent')).toBe('');
                }
            });

            act(() => api!.updateGridOptions(styles({})));
            await waitFor(() => {
                for (const row of [centre, ...fragments]) {
                    expect(row.style.fontSize).toBe('');
                    expect(row.style.opacity).toBe('');
                    expect(row.style.top).toBe(centre.style.top);
                    expect(row.style.transform).toBe(centre.style.transform);
                }
            });
        }
    );

    test.each([false, true])(
        'initialises newly pinned sides from the committed row in a batch (suppressRowTransform=%s)',
        async (suppressRowTransform) => {
            let api: GridApi | undefined;
            const rowData = ['a', 'b', 'c'].map((id) => ({ id, left: id, centre: id, right: id }));
            render(
                <StrictMode>
                    <AgGridReact
                        modules={[AllCommunityModule]}
                        columnDefs={[{ field: 'left' }, { field: 'centre' }, { field: 'right' }]}
                        rowData={rowData}
                        getRowId={({ data }) => data.id}
                        animateRows={false}
                        suppressRowTransform={suppressRowTransform}
                        rowStyle={{ backgroundColor: 'red' }}
                        onGridReady={(event) => (api = event.api)}
                    />
                </StrictMode>
            );
            await waitFor(() => expect(api?.getDisplayedRowCount()).toBe(3));
            const root = getGridElement(api!)!;
            expect(root.querySelector('.ag-row-pinned-section')).toBeNull();
            const firstRow = root.querySelector<HTMLElement>('.ag-row[role="row"][row-id="a"]')!;
            const initialPosition = suppressRowTransform ? firstRow.style.top : firstRow.style.transform;

            act(() => {
                flushSync(() => {
                    api!.updateGridOptions({
                        rowData: [...rowData].reverse(),
                        rowStyle: { backgroundColor: 'blue' },
                    });
                    api!.applyColumnState({
                        state: [
                            { colId: 'left', pinned: 'left' },
                            { colId: 'right', pinned: 'right' },
                        ],
                    });
                });
            });

            await waitFor(() => {
                expect(firstRow.getAttribute('row-index')).toBe('2');
                expect(suppressRowTransform ? firstRow.style.top : firstRow.style.transform).not.toBe(initialPosition);
                expect(firstRow.style.backgroundColor).toBe('blue');
                for (const id of ['a', 'b', 'c']) {
                    const centre = root.querySelector<HTMLElement>(`.ag-row[role="row"][row-id="${id}"]`)!;
                    const fragments = root.querySelectorAll<HTMLElement>(`.ag-row-pinned-section[row-id="${id}"]`);
                    expect(fragments).toHaveLength(2);
                    for (const fragment of fragments) {
                        expect(fragment.getAttribute('row-index')).toBe(centre.getAttribute('row-index'));
                        expect(fragment.style.top).toBe(centre.style.top);
                        expect(fragment.style.transform).toBe(centre.style.transform);
                        expect(fragment.style.backgroundColor).toBe(centre.style.backgroundColor);
                        expect(fragment.classList.contains('ag-row-first')).toBe(
                            centre.classList.contains('ag-row-first')
                        );
                        expect(fragment.classList.contains('ag-row-last')).toBe(
                            centre.classList.contains('ag-row-last')
                        );
                    }
                }
            });
        }
    );

    test('keeps ownership and live cells through pinning, row replacement and StrictMode remounts', async () => {
        let api: GridApi | undefined;
        const rendererClick = vi.fn();
        const rowClick = vi.fn();
        const columns: ColDef[] = [
            { field: 'left', pinned: 'left', spanRows: true },
            { field: 'centre', editable: true },
            {
                field: 'right',
                pinned: 'right',
                editable: true,
                cellRenderer: (params: ICellRendererParams) => (
                    <button onClick={() => rendererClick(params.value)}>{params.value}</button>
                ),
            },
        ];
        const grid = (key: string, reversed: boolean) => (
            <StrictMode>
                <AgGridReact
                    key={key}
                    modules={[AllCommunityModule]}
                    columnDefs={columns}
                    enableCellSpan
                    animateRows={false}
                    ensureDomOrder
                    onRowClicked={rowClick}
                    getRowId={({ data }) => data.id}
                    rowData={(reversed ? ['c', 'b', 'a'] : ['a', 'b', 'c']).map((id) => ({
                        id,
                        left: 'Span',
                        centre: id,
                        right: id,
                    }))}
                    onGridReady={(event) => {
                        api = event.api;
                    }}
                />
            </StrictMode>
        );
        const view = render(grid('first', false));
        await waitFor(() => expect(api?.getDisplayedRowCount()).toBe(3));

        const expectOwnership = () => {
            const root = getGridElement(api!)!;
            const rows = root.querySelectorAll<HTMLElement>('.ag-row[role="row"]');
            expect(rows).toHaveLength(3);
            for (const row of rows) {
                const ids = row.getAttribute('aria-owns')!.split(' ');
                expect(ids).toHaveLength(3);
                for (const id of ids) {
                    expect(root.querySelector(`[id="${id}"]`)).not.toBeNull();
                }
            }
            expect(
                root.querySelectorAll('.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row')
            ).toHaveLength(3);
            expect(root.querySelectorAll('.ag-spanned-cell[col-id="left"]')).toHaveLength(1);
        };
        await waitFor(expectOwnership);
        const expectRightClick = async () => {
            const before = rowClick.mock.calls.length;
            const id = api!.getDisplayedRowAtIndex(0)!.id!;
            fireEvent.click(getGridElement(api!)!.querySelector(`.ag-row[row-id="${id}"] [col-id="right"] button`)!);
            expect(rendererClick).toHaveBeenLastCalledWith(id);
            expect(rendererClick).toHaveBeenCalledTimes(before + 1);
            await waitFor(() => expect(rowClick).toHaveBeenCalledTimes(before + 1));
            expect(rowClick).toHaveBeenLastCalledWith(
                expect.objectContaining({ data: expect.objectContaining({ id }) })
            );
        };
        await expectRightClick();
        view.rerender(grid('first', true));
        await waitFor(() => expect(api!.getDisplayedRowAtIndex(0)!.id).toBe('c'));
        expectOwnership();
        expect(
            Array.from(
                getGridElement(api!)!.querySelectorAll(
                    '.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row'
                ),
                (row) => row.getAttribute('row-id')
            )
        ).toEqual(['c', 'b', 'a']);

        act(() => {
            api!.startEditingCell({ rowIndex: 0, colKey: 'right' });
        });
        await waitFor(() => expect(getGridElement(api!)!.querySelector('.ag-pinned-right-rows input')).not.toBeNull());
        act(() => api!.stopEditing());
        act(() => {
            api!.applyColumnState({ state: [{ colId: 'right', pinned: null }] });
        });
        await waitFor(() =>
            expect(
                getGridElement(api!)!.querySelectorAll('.ag-grid-scrolling-container > .ag-pinned-right-rows > .ag-row')
            ).toHaveLength(0)
        );
        act(() => {
            api!.applyColumnState({ state: [{ colId: 'right', pinned: 'right' }] });
        });
        await waitFor(expectOwnership);
        await expectRightClick();

        const previous = api;
        view.rerender(grid('second', false));
        await waitFor(() => expect(api).not.toBe(previous));
        await waitFor(expectOwnership);
        await expectRightClick();
        view.unmount();
        expect(document.querySelector('.ag-pinned-left-rows')).toBeNull();
        expect(document.querySelector('.ag-pinned-right-rows')).toBeNull();
    });
});
