/**
 * Issue: `api.resetRowHeights()` does not call `getRowHeight` again for rows pinned with `enableRowPinning`. The
 * source rows in the body are recalculated, but their pinned copies keep the heights they had before, and so do the
 * pinned sections.
 *
 * Setup: `enableRowPinning` with `isRowPinned` pinning two rows to the top and two to the bottom, and a `getRowHeight`
 * reading a per-row height. The first row of each section is made taller and `api.resetRowHeights()` is called.
 *
 * Expected: the Row Height docs say of `resetRowHeights`: "Call this API to have the grid clear all the row heights
 * and work them all out again from scratch - if you provide a `getRowHeight(params)` callback, it will be called
 * again for each row." They also say `getRowHeight` "is also called for Total Rows and Pinned Rows, separately from
 * the row they duplicate", and that the height of rows pinned with `enableRowPinning` "can be changed as described
 * above". The only documented exception is for `pinnedTopRowData` / `pinnedBottomRowData`. So each pinned row takes
 * its new height, the row below it moves down, and each pinned section grows to fit.
 *
 * Actual: the pinned rows keep their old heights and positions, and so do both pinned sections, while the same rows
 * in the body take their new heights.
 *
 * The other ways of changing row heights (`rowHeight`, `setRowHeight` then `onRowHeightChanged`) are pinned here too.
 *
 * Reported on: not reported; found by area review.
 *
 * Source: found by an area review of "Pinned rows and body height" for AG-18665.
 */
import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { GridApi, IRowNode } from 'ag-grid-community';
import { ClientSideRowModelModule, PinnedRowModule } from 'ag-grid-community';

describe('row heights of manually pinned rows', () => {
    const gridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, PinnedRowModule] });

    afterEach(() => gridMgr.reset());

    // two rows a section, so a height change in the first row has to move the second
    const rowData = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    const isRowPinned = (node: IRowNode) => (node.data.id === 'a' || node.data.id === 'b' ? 'top' : 'bottom');

    const pinnedSection = (api: GridApi, floating: 'top' | 'bottom') => {
        const rows: { id: string; rowTop: number | null; rowHeight: number | null | undefined }[] = [];
        api.forEachPinnedRow(floating, (node) =>
            rows.push({ id: node.data.id, rowTop: node.rowTop, rowHeight: node.rowHeight })
        );
        const container = TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>(
            `.ag-grid-pinned-${floating}-rows-container`
        )!;
        return { rows, height: container.style.height };
    };

    const layout = (api: GridApi) => ({
        body: rowData.map((row) => api.getRowNode(row.id)!.rowHeight),
        top: pinnedSection(api, 'top'),
        bottom: pinnedSection(api, 'bottom'),
    });

    // a section is its rows' height plus its 1px border
    const evenLayout = (height: number) => ({
        body: [height, height, height, height],
        top: {
            rows: [
                { id: 'a', rowTop: 0, rowHeight: height },
                { id: 'b', rowTop: height, rowHeight: height },
            ],
            height: `${2 * height + 1}px`,
        },
        bottom: {
            rows: [
                { id: 'c', rowTop: 0, rowHeight: height },
                { id: 'd', rowTop: height, rowHeight: height },
            ],
            height: `${2 * height + 1}px`,
        },
    });

    test.skip('resetRowHeights works the pinned rows out again and re-stacks both sections, reporting no pin change', async () => {
        const heights: Record<string, number> = { a: 30, b: 30, c: 30, d: 30 };
        const pinChanges: string[] = [];
        let paginationChanges = 0;
        const api = await gridMgr.createGridAndWait('grid', {
            columnDefs: [{ field: 'id' }],
            rowData,
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            isRowPinned,
            getRowHeight: (params) => heights[params.data.id],
            onPinnedRowsChanged: (event) => pinChanges.push(event.type),
            onPaginationChanged: () => ++paginationChanges,
        });
        await waitFor(() => expect(layout(api)).toEqual(evenLayout(30)));
        // control: the observer sees the pins the grid made as it started
        await waitFor(() => expect(pinChanges).toEqual(['pinnedRowsChanged']));
        pinChanges.length = 0;
        paginationChanges = 0;

        heights.a = 60;
        heights.c = 70;
        api.resetRowHeights();

        await waitFor(() =>
            expect(layout(api)).toEqual({
                body: [60, 30, 70, 30],
                top: {
                    rows: [
                        { id: 'a', rowTop: 0, rowHeight: 60 },
                        { id: 'b', rowTop: 60, rowHeight: 30 },
                    ],
                    height: '91px',
                },
                bottom: {
                    rows: [
                        { id: 'c', rowTop: 0, rowHeight: 70 },
                        { id: 'd', rowTop: 70, rowHeight: 30 },
                    ],
                    height: '101px',
                },
            })
        );
        // the call's paginationChanged follows any pinnedRowsChanged it raises
        await waitFor(() => expect(paginationChanges).toBeGreaterThan(0));
        expect(pinChanges).toEqual([]);
    });

    test('a rowHeight change resizes the pinned rows and both sections', async () => {
        const api = await gridMgr.createGridAndWait('grid', {
            columnDefs: [{ field: 'id' }],
            rowData,
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            isRowPinned,
            rowHeight: 30,
        });
        await waitFor(() => expect(layout(api)).toEqual(evenLayout(30)));

        api.setGridOption('rowHeight', 45);

        await waitFor(() => expect(layout(api)).toEqual(evenLayout(45)));
    });

    test('onRowHeightChanged after setRowHeight on a pinned row moves the rows below it', async () => {
        const api = await gridMgr.createGridAndWait('grid', {
            columnDefs: [{ field: 'id' }],
            rowData,
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            isRowPinned,
            rowHeight: 30,
        });
        await waitFor(() => expect(layout(api)).toEqual(evenLayout(30)));

        api.getPinnedTopRow(0)!.setRowHeight(70);
        api.getPinnedBottomRow(0)!.setRowHeight(80);
        api.onRowHeightChanged();

        await waitFor(() =>
            expect(layout(api)).toEqual({
                body: [30, 30, 30, 30],
                top: {
                    rows: [
                        { id: 'a', rowTop: 0, rowHeight: 70 },
                        { id: 'b', rowTop: 70, rowHeight: 30 },
                    ],
                    height: '101px',
                },
                bottom: {
                    rows: [
                        { id: 'c', rowTop: 0, rowHeight: 80 },
                        { id: 'd', rowTop: 80, rowHeight: 30 },
                    ],
                    height: '111px',
                },
            })
        );
    });
});
