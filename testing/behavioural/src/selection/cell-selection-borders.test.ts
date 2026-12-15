import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { afterEach, describe, expect, test } from 'vitest';

import type { ColDef, ColGroupDef, ColumnPinnedType } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, ScrollApiModule, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

import { rangeOverlays } from './range-overlay-utils';

describe('cell selection borders', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, ScrollApiModule, CellSelectionModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const createGrid = async (columnDefs: (ColDef | ColGroupDef)[]) => {
        const api = gridsManager.createGrid('myGrid', { columnDefs, rowData: [{}, {}], cellSelection: true });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['b', 'c'] });
        return api;
    };

    test('a range keeps its side borders at its edges as columns move and hide', async () => {
        const api = await createGrid([{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }]);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.moveColumns(['d'], 2);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end', 'c:start,end']));

        api.moveColumns(['d'], 3);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.setColumnsVisible(['c'], false);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end']));
    });

    test('opening a group that shows a column inside a range splits its borders', async () => {
        const api = await createGrid([
            { colId: 'a' },
            {
                groupId: 'g',
                children: [{ colId: 'b' }, { colId: 'x', columnGroupShow: 'open' }, { colId: 'c' }],
            },
            { colId: 'd' },
        ]);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.setColumnGroupOpened('g', true);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end', 'c:start,end']));

        api.setColumnGroupOpened('g', false);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));
    });

    test('in RTL, a range keeps its side borders at its edges as columns move', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }],
            rowData: [{}, {}],
            cellSelection: true,
            enableRtl: true,
        });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['b', 'c'] });
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));

        api.moveColumns(['d'], 2);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b:start,end', 'c:start,end']));

        api.moveColumns(['d'], 3);
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['b,c:start,end']));
    });

    test('a row animating out of the grid drops its range outline', async () => {
        const rowData = [{ id: 'r0' }, { id: 'r1' }, { id: 'r2' }, { id: 'r3' }];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a' }, { colId: 'b' }],
            rowData,
            getRowId: (params) => params.data.id,
            cellSelection: true,
            animateRows: true,
            // rows only animate when the DOM order is free to differ from the row order
            ensureDomOrder: false,
        });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['a', 'b'] });
        const overlayIn = (rowId: string) =>
            getGridElement(api)!.querySelector(`.ag-row[row-id="${rowId}"] .ag-range-overlay`);
        await waitFor(() => expect(overlayIn('r0')).not.toBeNull());

        api.setGridOption('rowData', rowData.slice(2));

        expect(getGridElement(api)!.querySelector('.ag-row[row-id="r0"]')).not.toBeNull();
        expect(overlayIn('r0')).toBeNull();
    });

    test('replacing a range clears its outline after its cells have scrolled out of view', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: Array.from({ length: 20 }, (_, i) => ({ colId: `c${i}`, width: 200 })),
            rowData: [{}, {}, {}],
            cellSelection: true,
            suppressColumnVirtualisation: false,
        });
        await asyncSetTimeout(0);
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['c0', 'c1'] });
        await waitFor(() => expect(rangeOverlays(api)).toEqual(['c0,c1:start,end']));

        api.ensureColumnVisible('c19');
        const root = getGridElement(api)!;
        await waitFor(() => expect(root.querySelector('.ag-cell[col-id="c0"]')).toBeNull());
        api.clearCellSelection();
        api.addCellRange({ rowStartIndex: 2, rowEndIndex: 2, columns: ['c19'] });
        await waitFor(() => expect(root.querySelector('.ag-range-overlay')).toBeNull());

        api.ensureColumnVisible('c0');
        await waitFor(() => expect(root.querySelector('.ag-cell[col-id="c0"]')).not.toBeNull());
        expect(root.querySelector('.ag-range-overlay')).toBeNull();
    });

    test.each([
        { domLayout: 'normal', enableRtl: false },
        { domLayout: 'normal', enableRtl: true },
        { domLayout: 'print', enableRtl: false },
        { domLayout: 'print', enableRtl: true },
    ] as const)(
        'a range outline starts at the column position the grid reports, through resize, hide, show and move ($domLayout, RTL: $enableRtl)',
        async ({ domLayout, enableRtl }) => {
            const columnDefs: ColDef[] = [
                { colId: 'a', pinned: 'left', width: 100 },
                { colId: 'b', width: 150 },
                { colId: 'c', width: 200 },
                { colId: 'e', width: 120 },
                { colId: 'd', pinned: 'right', width: 250 },
                { colId: 'f', pinned: 'right', width: 80 },
            ];
            // one range per row, so every start is checked in one pass over the grid
            const ranges = [
                ['a'],
                ['b'],
                ['c'],
                ['e'],
                ['d'],
                ['f'],
                ['c', 'e'],
                ['b', 'c', 'e'],
                ['a', 'b', 'c', 'e', 'd', 'f'],
            ];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs,
                rowData: ranges.map(() => ({})),
                cellSelection: true,
                domLayout,
                enableRtl,
            });
            await asyncSetTimeout(0);
            const selectRanges = () => {
                api.clearCellSelection();
                ranges.forEach((columns, row) => api.addCellRange({ rowStartIndex: row, rowEndIndex: row, columns }));
            };
            selectRanges();
            const root = getGridElement(api)!;

            // print layout lays the sections out in inline order;
            // a pinned edge facing the centre may sit one border width inside
            const sectionOrder: ColumnPinnedType[] = enableRtl ? ['right', null, 'left'] : ['left', null, 'right'];
            const expectedStarts = (columns: string[]) => {
                const displayed = api.getAllDisplayedColumns();
                const sectionWidth = (pinned: ColumnPinnedType) =>
                    displayed.filter((c) => c.getPinned() === pinned).reduce((sum, c) => sum + c.getActualWidth(), 0);
                const starts: { start: number; innerEdge: boolean }[] = [];
                let previous: (typeof displayed)[number] | null = null;
                for (const col of displayed) {
                    const pinned = col.getPinned();
                    if (!columns.includes(col.getColId())) {
                        previous = null;
                        continue;
                    }
                    if (previous === null || (domLayout === 'normal' && previous.getPinned() !== pinned)) {
                        const before = sectionOrder.slice(0, sectionOrder.indexOf(pinned));
                        const sectionStart =
                            domLayout === 'print' ? before.reduce((sum, p) => sum + sectionWidth(p), 0) : 0;
                        const first = displayed.find((c) => c.getPinned() === pinned) === col;
                        starts.push({
                            start: sectionStart + col.getLeft()!,
                            innerEdge: first && pinned === (enableRtl ? 'left' : 'right'),
                        });
                    }
                    previous = col;
                }
                return starts.sort((x, y) => x.start - y.start);
            };
            const actualStarts = (row: number) =>
                Array.from(
                    root.querySelectorAll<HTMLElement>(`.ag-row[row-index="${row}"] .ag-range-overlay`),
                    (overlay) => parseFloat(overlay.style.insetInlineStart)
                ).sort((x, y) => x - y);
            const startsByRow = () => {
                const expected = ranges.map(expectedStarts);
                const actual = ranges.map((_, row) => actualStarts(row));
                return {
                    expected: expected.map((row) => row.map((s) => s.start)),
                    actual: actual.map((row, r) =>
                        row.map((s, i) => (expected[r][i]?.innerEdge && s === expected[r][i].start + 1 ? s - 1 : s))
                    ),
                };
            };

            const states: [string, () => void][] = [
                ['initial', () => {}],
                ['b resized', () => api.setColumnWidths([{ key: 'b', newWidth: 300 }])],
                ['c hidden', () => api.setColumnsVisible(['c'], false)],
                // hiding a column dropped it from its ranges, so they are selected again
                [
                    'c shown',
                    () => {
                        api.setColumnsVisible(['c'], true);
                        selectRanges();
                    },
                ],
                ['e moved before b', () => api.moveColumns(['e'], 1)],
            ];
            for (const [state, act] of states) {
                act();
                await waitFor(() => {
                    const { expected, actual } = startsByRow();
                    expect({ state, starts: actual }).toEqual({ state, starts: expected });
                });
                // the outlines exist, so equal empty lists cannot pass
                expect({ state, outlined: startsByRow().expected.flat().length > 0 }).toEqual({
                    state,
                    outlined: true,
                });
            }
        }
    );

    test.each([false, true])('print outlines align with cells across pinned sections (RTL: %s)', async (enableRtl) => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', pinned: 'left', width: 100 },
                { colId: 'b', width: 150 },
                { colId: 'c', width: 200 },
                { colId: 'd', pinned: 'right', width: 250 },
            ],
            rowData: [{}, {}],
            cellSelection: true,
            domLayout: 'print',
            enableRtl,
        });
        await asyncSetTimeout(0);
        const root = getGridElement(api)!;
        const totalWidth = api.getAllDisplayedColumns().reduce((sum, col) => sum + col.getActualWidth(), 0);
        const displayedIds = api.getAllDisplayedColumns().map((col) => col.getColId());
        for (const columns of [['b', 'c'], displayedIds, displayedIds.slice(0, 2), displayedIds.slice(2)]) {
            api.clearCellSelection();
            api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns });
            await waitFor(() => {
                const overlays = root.querySelectorAll<HTMLElement>('.ag-row[row-index="0"] .ag-range-overlay');
                expect(overlays).toHaveLength(1);
                const overlay = overlays[0];
                const start = parseFloat(overlay.style.insetInlineStart);
                const width = parseFloat(overlay.style.width);
                const left = enableRtl ? totalWidth - start - width : start;
                const cells = columns.map((id) =>
                    root.querySelector<HTMLElement>(`.ag-row[row-index="0"] .ag-cell[col-id="${id}"]`)!
                );
                expect(left).toBe(Math.min(...cells.map((cell) => parseFloat(cell.style.left))));
                expect(left + width).toBe(
                    Math.max(...cells.map((cell) => parseFloat(cell.style.left) + parseFloat(cell.style.width)))
                );
            });
        }
    });

    test.each([false, true])(
        'in the normal layout, a range outline starts at its first cell in each pinned section (RTL: %s)',
        async (enableRtl) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', pinned: 'left', width: 100 },
                    { colId: 'b', width: 150 },
                    { colId: 'c', width: 200 },
                    { colId: 'd', pinned: 'right', width: 250 },
                ],
                rowData: [{}, {}],
                cellSelection: true,
                enableRtl,
            });
            await asyncSetTimeout(0);
            const row = getGridElement(api)!.querySelector<HTMLElement>('.ag-row[row-index="0"]')!;
            const lanes = ['.ag-grid-pinned-left-cells', '.ag-grid-scrolling-cells', '.ag-grid-pinned-right-cells'];
            // a cell's offset from the section's start edge, which is the overlay's inset-inline-start
            const startOf = (el: HTMLElement) => parseFloat(el.style.left || el.style.right);

            for (const columns of [['a'], ['b'], ['c'], ['d'], ['c', 'd'], ['a', 'b', 'c', 'd']]) {
                api.clearCellSelection();
                api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns });
                await waitFor(() => {
                    // at a section's inner edge the outline may sit one border width inside its first cell
                    const offBy: Record<string, number[]> = {};
                    const expectedCount: Record<string, number> = {};
                    const actualCount: Record<string, number> = {};
                    for (const lane of lanes) {
                        const laneEl = row.querySelector<HTMLElement>(lane)!;
                        const cellStarts = columns
                            .map((id) => laneEl.querySelector<HTMLElement>(`.ag-cell[col-id="${id}"]`))
                            .filter((cell) => cell !== null)
                            .map(startOf);
                        const overlays = Array.from(laneEl.querySelectorAll<HTMLElement>('.ag-range-overlay'));
                        expectedCount[lane] = cellStarts.length ? 1 : 0;
                        actualCount[lane] = overlays.length;
                        offBy[lane] = overlays.map((overlay) =>
                            Math.abs(parseFloat(overlay.style.insetInlineStart) - Math.min(...cellStarts))
                        );
                    }
                    expect({ columns, outlines: actualCount }).toEqual({ columns, outlines: expectedCount });
                    for (const lane of lanes) {
                        for (const distance of offBy[lane]) {
                            expect({ columns, lane, withinBorder: distance <= 1 }).toEqual({
                                columns,
                                lane,
                                withinBorder: true,
                            });
                        }
                    }
                });
            }
        }
    );
});
