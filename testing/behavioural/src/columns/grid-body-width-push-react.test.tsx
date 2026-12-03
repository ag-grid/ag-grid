import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout, nextAnimationFrame } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import React from 'react';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    ModuleRegistry,
    RenderApiModule,
    ScrollApiModule,
} from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

const VIEWPORT_WIDTH = mockGridLayout.gridWidth;

const ROW_CONTAINER_SELECTORS = [
    '.ag-grid-scrolling-container',
    '.ag-grid-pinned-top-rows-container',
    '.ag-grid-pinned-bottom-rows-container',
    '.ag-grid-sticky-top-rows-container',
    '.ag-grid-sticky-bottom-rows-container',
];

const containerWidths = (): string[] =>
    ROW_CONTAINER_SELECTORS.map((selector) => {
        const element = document.querySelector<HTMLElement>(selector);
        expect(element, `Expected ${selector} to be rendered`).not.toBeNull();
        return element!.style.width;
    });

const headerRowWidths = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('.ag-header-row'), (row) => row.style.width);

/** The first row's pinned-left, scrolling and pinned-right cell sections, `null` where the row leaves one out. */
const rowSections = () => {
    const sectionWidth = (section: string): string | null =>
        document.querySelector<HTMLElement>(`.ag-row[row-index="0"] > .ag-grid-${section}-cells`)?.style.width ?? null;
    return {
        left: sectionWidth('pinned-left'),
        center: sectionWidth('scrolling'),
        right: sectionWidth('pinned-right'),
    };
};

const buildCols = (count: number): ColDef[] => {
    const cols: ColDef[] = [];
    for (let i = 0; i < count; ++i) {
        cols.push({ colId: `c${i}`, field: `c${i}`, width: 100 });
    }
    return cols;
};

/**
 * React mounts the row containers asynchronously and through its own view layer, so the grid body has to
 * push the widths again once they have all registered rather than at its own construction.
 */
describe('Grid body width push (React)', () => {
    const renderGrid = (options: GridOptions): Promise<GridApi> =>
        new Promise<GridApi>((resolve) => {
            render(<AgGridReact {...options} onGridReady={(e) => resolve(e.api)} />);
        });

    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, ColumnApiModule, RenderApiModule, ScrollApiModule]);
        // No TestGridsManager here, so the layout mock that gives the viewport a width has to be installed.
        mockGridLayout.init();
    });

    afterEach(() => {
        cleanup();
    });

    // On mount, on a remount, and in both branches of the stretch-or-follow-the-columns rule.
    test('sizes every row container and header row on mount and on a remount', async () => {
        await renderGrid({ columnDefs: buildCols(15), rowData: [{ c0: 1 }] });

        await waitFor(() =>
            expect(containerWidths()).toEqual(new Array(ROW_CONTAINER_SELECTORS.length).fill('1500px'))
        );
        expect(headerRowWidths()).toEqual(['1500px']);

        // Remounted with columns narrower than the viewport, so the containers stretch to it instead.
        cleanup();
        await renderGrid({ columnDefs: buildCols(3), rowData: [{ c0: 1 }] });

        const stretched = `${VIEWPORT_WIDTH}px`;
        await waitFor(() =>
            expect(containerWidths()).toEqual(new Array(ROW_CONTAINER_SELECTORS.length).fill(stretched))
        );
        expect(headerRowWidths()).toEqual([stretched]);
    });

    test('re-sizes every row container when the columns change', async () => {
        const api = await renderGrid({ columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await waitFor(() => expect(containerWidths()[0]).toBe('1500px'));

        act(() => {
            api.setColumnWidths([{ key: 'c0', newWidth: 400 }]);
        });

        await waitFor(() =>
            expect(containerWidths()).toEqual(new Array(ROW_CONTAINER_SELECTORS.length).fill('1800px'))
        );
        expect(headerRowWidths()).toEqual(['1800px']);
    });

    // StrictMode double-fires the ref callbacks, so the row containers are destroyed and re-created after
    // the column events that would otherwise have sized them.
    test('sizes the row containers re-created by a StrictMode double mount', async () => {
        await new Promise<GridApi>((resolve) => {
            render(
                <React.StrictMode>
                    <AgGridReact columnDefs={buildCols(15)} rowData={[{ c0: 1 }]} onGridReady={(e) => resolve(e.api)} />
                </React.StrictMode>
            );
        });

        await waitFor(() =>
            expect(containerWidths()).toEqual(new Array(ROW_CONTAINER_SELECTORS.length).fill('1500px'))
        );
        expect(headerRowWidths()).toEqual(['1500px']);
    });

    // A header row mounts a frame after the ctrl that owns it is created, so a width can arrive while it has
    // no component to write to. The width it is handed on arrival must still reach the DOM.
    test('sizes a header row added after the first push', async () => {
        const api = await renderGrid({ columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await waitFor(() => expect(headerRowWidths()).toEqual(['1500px']));

        act(() => {
            api.setGridOption('columnDefs', [{ headerName: 'Group', children: buildCols(15) }]);
        });

        await waitFor(() => expect(headerRowWidths()).toHaveLength(2));
        expect(headerRowWidths()).toEqual(['1500px', '1500px']);
    });

    // `refreshHeader` destroys and re-creates every header row ctrl, so all of them re-mount into the window
    // above at once.
    test('sizes every header row re-created by refreshHeader', async () => {
        const api = await renderGrid({ columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await waitFor(() => expect(headerRowWidths()).toEqual(['1500px']));
        const before = Array.from(document.querySelectorAll('.ag-header-row'));

        act(() => {
            api.refreshHeader();
        });

        // Not `waitFor`: the width is already correct before the refresh, so a poll would pass without
        // ever seeing the re-created rows. Flush the remount, then assert.
        await act(async () => {
            await asyncSetTimeout(0);
        });
        // The identity check is what makes the width assertion load-bearing: without it the test passes
        // against the old rows.
        expect(Array.from(document.querySelectorAll('.ag-header-row'))).not.toEqual(before);
        expect(headerRowWidths()).toEqual(['1500px']);
    });

    test('a row sizes its sections, and adds and removes the pinned ones, as the columns change', async () => {
        const api = await renderGrid({
            columnDefs: [
                { field: 'p', width: 100, pinned: 'left' },
                { field: 'a', width: 100 },
                { field: 'b', width: 100 },
                { field: 'r', width: 50, pinned: 'right' },
            ],
            rowData: [{ p: 1, a: 2, b: 3, r: 4 }],
        });
        await waitFor(() => expect(rowSections()).toEqual({ left: '100px', center: '200px', right: '50px' }));

        act(() => api.setColumnWidths([{ key: 'p', newWidth: 150 }]));
        await waitFor(() => expect(rowSections()).toEqual({ left: '150px', center: '200px', right: '50px' }));

        act(() => api.setColumnWidths([{ key: 'a', newWidth: 300 }]));
        await waitFor(() => expect(rowSections()).toEqual({ left: '150px', center: '400px', right: '50px' }));

        act(() => api.setColumnsPinned(['r'], null));
        await waitFor(() => expect(rowSections()).toEqual({ left: '150px', center: '450px', right: null }));

        act(() => api.setColumnsPinned(['b'], 'right'));
        await waitFor(() => expect(rowSections()).toEqual({ left: '150px', center: '350px', right: '100px' }));
    });

    test("a centre group's label is sticky while the group is scrolled part out, as it scrolls and as it resizes", async () => {
        let ready!: Promise<GridApi>;
        // the grid body finds the horizontal scrollbar a frame after mounting, before the grid is ready
        await act(async () => {
            ready = renderGrid({
                columnDefs: [
                    { colId: 'a', width: 200 },
                    { headerName: 'G', children: [{ colId: 'g1' }, { colId: 'g2' }] },
                    { colId: 'z' },
                ],
                defaultColDef: { width: 500 },
                rowData: [{}],
            });
            await asyncSetTimeout(0);
        });
        const api = await ready;
        const sticky = () =>
            Array.from(document.querySelectorAll('.ag-header-group-text'))
                .find((text) => text.textContent === 'G')
                ?.closest('.ag-header-group-cell-label')
                ?.classList.contains('ag-sticky-label');
        await waitFor(() => expect(sticky()).toBe(false));

        act(() => api.ensureColumnVisible('z'));
        await waitFor(() => expect(sticky()).toBe(true));

        act(() => api.setColumnWidths([{ key: 'a', newWidth: 900 }]));
        await waitFor(() => expect(sticky()).toBe(false));

        act(() => api.setColumnWidths([{ key: 'a', newWidth: 200 }]));
        await waitFor(() => expect(sticky()).toBe(true));

        act(() => api.ensureColumnVisible('a'));
        await waitFor(() => expect(sticky()).toBe(false));
    });

    test('pushes the pinned widths the sticky group labels are offset by, and again on a resize', async () => {
        let ready!: Promise<GridApi>;
        // the pinned columns lay the grid body out again before the grid is ready
        await act(async () => {
            ready = renderGrid({
                columnDefs: [
                    { colId: 'left', width: 120, pinned: 'left' },
                    { headerName: 'Group', children: [{ colId: 'a' }, { colId: 'b' }] },
                    { colId: 'right', width: 150, pinned: 'right' },
                ],
                rowData: [{}],
            });
            await asyncSetTimeout(0);
        });
        const api = await ready;
        const pinnedWidths = () => {
            const style = document.querySelector<HTMLElement>('.ag-grid-viewport')!.style;
            return [
                style.getPropertyValue('--ag-internal-pinned-left-width'),
                style.getPropertyValue('--ag-internal-pinned-right-width'),
            ];
        };
        await waitFor(() => expect(pinnedWidths()).toEqual(['120px', '150px']));

        act(() => api.setColumnWidths([{ key: 'right', newWidth: 210 }]));
        await waitFor(() => expect(pinnedWidths()).toEqual(['120px', '210px']));
    });

    test('keeps the pinned lane classes through a layout change that keeps the pinned lane', async () => {
        const api = await renderGrid({
            columnDefs: [{ colId: 'left', width: 120, pinned: 'left' }, { colId: 'a' }],
            rowData: [{}],
        });
        const rootClasses = () => {
            const classList = document.querySelector('.ag-root')!.classList;
            return {
                hasLeftClass: classList.contains('ag-has-left-pinned-cols'),
                autoHeight: classList.contains('ag-layout-auto-height'),
            };
        };
        await waitFor(() => expect(rootClasses()).toEqual({ hasLeftClass: true, autoHeight: false }));

        act(() => api.setGridOption('domLayout', 'autoHeight'));

        await waitFor(() => expect(rootClasses().autoHeight).toBe(true));
        await act(async () => {
            await nextAnimationFrame();
            await asyncSetTimeout(0);
        });
        expect(rootClasses()).toEqual({ hasLeftClass: true, autoHeight: true });
    });

    test.skip('lays out no pinned lane in print layout, and restores it when the layout returns to normal', async () => {
        const api = await renderGrid({
            columnDefs: [{ colId: 'left', width: 120, pinned: 'left' }, { colId: 'a' }],
            rowData: [{}],
        });
        const pinnedLane = () => ({
            left: document
                .querySelector<HTMLElement>('.ag-grid-viewport')!
                .style.getPropertyValue('--ag-internal-pinned-left-width'),
            hasLeftClass: document.querySelector('.ag-root')!.classList.contains('ag-has-left-pinned-cols'),
        });
        await waitFor(() => expect(pinnedLane()).toEqual({ left: '120px', hasLeftClass: true }));

        act(() => api.setGridOption('domLayout', 'print'));
        await waitFor(() => expect(pinnedLane()).toEqual({ left: '0px', hasLeftClass: false }));

        act(() => api.setGridOption('domLayout', 'normal'));
        await waitFor(() => expect(pinnedLane()).toEqual({ left: '120px', hasLeftClass: true }));
    });
});
