import { TestGridsManager, asyncSetTimeout, dispatchGridSizeChanged } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import { afterEach, describe, expect, test } from 'vitest';

import type { AgEvent, ColDef } from 'ag-grid-community';
import {
    CellSpanModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    GridStateModule,
    ScrollApiModule,
} from 'ag-grid-community';

const VIEWPORT_WIDTH = mockGridLayout.gridWidth;

const ROW_CONTAINER_SELECTORS = [
    '.ag-grid-scrolling-container',
    '.ag-grid-pinned-top-rows-container',
    '.ag-grid-pinned-bottom-rows-container',
    '.ag-grid-sticky-top-rows-container',
    '.ag-grid-sticky-bottom-rows-container',
];

const query = (selector: string): HTMLElement => {
    const element = document.querySelector<HTMLElement>(selector);
    expect(element, `Expected ${selector} to be rendered`).not.toBeNull();
    return element!;
};

/** Every element the grid body hands a width to, so a consumer that stops being pushed to shows up here. */
const pushedWidths = () => ({
    scrollableArea: query('.ag-grid-scrollable-area').style.width,
    rowContainers: ROW_CONTAINER_SELECTORS.map((selector) => query(selector).style.width),
    headerRows: Array.from(document.querySelectorAll<HTMLElement>('.ag-header-row'), (row) => row.style.width),
    horizontalScrollContainer: query('.ag-body-horizontal-scroll-container').style.width,
});

/** The containers stretch to the viewport when the columns do not fill it; the scrollbar tracks the columns. */
const expected = (containerWidth: number, columnsWidth: number, headerRowCount = 1) => ({
    scrollableArea: `${containerWidth}px`,
    rowContainers: ROW_CONTAINER_SELECTORS.map(() => `${containerWidth}px`),
    headerRows: new Array(headerRowCount).fill(`${containerWidth}px`),
    horizontalScrollContainer: `${columnsWidth}px`,
});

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

describe('Grid body width push', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, GridStateModule, ScrollApiModule],
    });
    const spanGridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, CellSpanModule],
    });

    afterEach(() => {
        mockGridLayout.gridWidth = VIEWPORT_WIDTH;
        gridsManager.reset();
        spanGridsManager.reset();
    });

    // The fake horizontal scrollbar is handed the content width net of the vertical scrollbar that the
    // end spacer already reserves in the viewport; the row containers are handed the gross width. With
    // no scrollbar the two coincide, so only a grid that has one can tell the arithmetic is there.
    test('takes the vertical scrollbar width off the fake horizontal scrollbar only', async () => {
        gridsManager.createGrid('myGrid', {
            columnDefs: buildCols(15),
            rowData: [{ c0: 1 }],
            alwaysShowVerticalScroll: true,
            scrollbarWidth: 16,
        });
        await asyncSetTimeout(0);

        expect(pushedWidths()).toEqual(expected(1516, 1500));
    });

    // Both branches of the one `Math.max`: the containers stretch to the viewport while the columns are
    // narrower than it, and follow the columns once they overflow it.
    test('stretches every container to the viewport, then to the columns once they overflow it', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(3), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(VIEWPORT_WIDTH, 300));

        api.setGridOption('columnDefs', buildCols(15));
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(1500, 1500));
    });

    // `columnResized` is deliberately not a trigger, because the resize path reports the width change first.
    // Dropping the trigger that does cover it leaves every consumer on the pre-resize width.
    test('a column resize updates every container', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(1500, 1500));

        api.setColumnWidths([{ key: 'c0', newWidth: 400 }]);
        await asyncSetTimeout(0);

        expect(pushedWidths()).toEqual(expected(1800, 1800));

        // The case the dropped `columnResized` trigger actually rests on: width moves between two columns
        // in one section, so `layoutBodyWidths` early-returns and no grid width event is dispatched at all.
        // Every container has to stay on the width it already holds.
        api.setColumnWidths([
            { key: 'c0', newWidth: 200 },
            { key: 'c1', newWidth: 300 },
        ]);
        await asyncSetTimeout(0);

        // Without this the assertion below passes just as well if the resize did nothing at all.
        expect([api.getColumn('c0')?.getActualWidth(), api.getColumn('c1')?.getActualWidth()]).toEqual([200, 300]);
        expect(pushedWidths()).toEqual(expected(1800, 1800));
    });

    // The header row's pinned sections are sized from the column widths, not from the row width the grid
    // body pushes, so a resize that leaves the pushed width alone still has to reach them.
    test('resizes the header pinned sections when the columns change inside an unchanged container', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'p0', field: 'p0', width: 100, pinned: 'left' }, ...buildCols(3)],
            rowData: [{ c0: 1 }],
        });
        await asyncSetTimeout(0);

        const headerSections = () => ({
            pinnedLeft: query('.ag-header-row .ag-grid-pinned-left-cells').style.width,
            scrolling: query('.ag-header-row .ag-grid-scrolling-cells').style.width,
        });
        expect(headerSections()).toEqual({ pinnedLeft: '100px', scrolling: '300px' });

        // 500px of columns is still under the viewport, so the pushed container width does not move and
        // the push early-returns.
        api.setColumnWidths([{ key: 'c0', newWidth: 300 }]);
        await asyncSetTimeout(0);

        expect(query('.ag-grid-scrolling-container').style.width).toBe(`${VIEWPORT_WIDTH}px`);
        expect(headerSections()).toEqual({ pinnedLeft: '100px', scrolling: '500px' });
    });

    // A grid hidden by an ancestor measures 0. That is not a width: taken as one, every pinned column reads
    // as overflowing and the position is discarded. Losing the layout also clears the reported width, so
    // every later push re-measures the same 0 — the guard has to sit on the width, not on one path to it.
    test('keeps the scroll position when the grid loses its layout, and when the columns then change', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'p0', field: 'p0', width: 100, pinned: 'left' }, ...buildCols(15)],
            rowData: [{ c0: 1 }],
        });
        await asyncSetTimeout(0);
        api.ensureColumnVisible('c14');
        await asyncSetTimeout(0);

        const scrollLeft = query('.ag-grid-viewport').scrollLeft;
        expect(scrollLeft, 'the grid must be scrolled before it can lose the position').toBeGreaterThan(0);

        dispatchGridSizeChanged(api, 0);
        await asyncSetTimeout(0);
        expect(query('.ag-grid-viewport').scrollLeft, 'after losing the layout').toBe(scrollLeft);

        api.setColumnWidths([{ key: 'c0', newWidth: 300 }]);
        await asyncSetTimeout(0);
        expect(query('.ag-grid-viewport').scrollLeft, 'after a column change while still hidden').toBe(scrollLeft);
    });

    test('hiding and showing columns moves every container between the two widths', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);

        const hidden = buildCols(15)
            .slice(2)
            .map((col) => col.colId!);
        api.setColumnsVisible(hidden, false);
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(VIEWPORT_WIDTH, 200));

        api.setColumnsVisible(hidden, true);
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(1500, 1500));
    });

    test('a viewport resize updates every container', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(3), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(VIEWPORT_WIDTH, 300));

        dispatchGridSizeChanged(api, 1600);
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(1600, 300));

        dispatchGridSizeChanged(api, 200);
        await asyncSetTimeout(0);
        expect(pushedWidths()).toEqual(expected(300, 300));
    });

    // The grid body is constructed before it is laid out, so the first measurement of the viewport is 0.
    // Treating that as a real width reports every pinned column as overflowing and collapses the
    // scrollable area to a single pixel until something forces a re-measure.
    test('a pre-layout measurement is not reused once the grid has a width', async () => {
        const columnDefs = buildCols(15);
        columnDefs[0].pinned = 'left';
        columnDefs[1].pinned = 'left';
        columnDefs[2].pinned = 'left';

        mockGridLayout.gridWidth = 0;
        const api = gridsManager.createGrid('myGrid', { columnDefs, rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);

        // A column change, deliberately not a resize: nothing here announces that the width is now known.
        mockGridLayout.gridWidth = VIEWPORT_WIDTH;
        api.moveColumnByIndex(5, 6);
        await asyncSetTimeout(0);

        expect(query('.ag-grid-scrollable-area').style.width).toBe('1500px');
        expect(query('.ag-grid-viewport').classList.contains('ag-pinned-columns-overflow')).toBe(false);
    });

    // Right-to-left reverses how scroll offsets are read and written, but the widths are direction-free,
    // so the same numbers must reach the same elements.
    test('pushes the same widths with enableRtl', async () => {
        gridsManager.createGrid('myGrid', { columnDefs: buildCols(15), rowData: [{ c0: 1 }], enableRtl: true });
        await asyncSetTimeout(0);

        expect(pushedWidths()).toEqual(expected(1500, 1500));
    });

    test('sets the pinned row border width variable on every row container, and again on stylesChanged', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(3), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);

        const borderWidths = () =>
            ROW_CONTAINER_SELECTORS.map((selector) =>
                query(selector).style.getPropertyValue('--ag-pinned-row-border-width')
            );
        expect(borderWidths()).toEqual(ROW_CONTAINER_SELECTORS.map(() => '1px'));

        // Cleared behind the grid's back, so only a re-push can restore it.
        for (const selector of ROW_CONTAINER_SELECTORS) {
            query(selector).style.removeProperty('--ag-pinned-row-border-width');
        }
        expect(borderWidths()).toEqual(ROW_CONTAINER_SELECTORS.map(() => ''));

        api.dispatchEvent({ type: 'stylesChanged' } as AgEvent);
        await asyncSetTimeout(0);

        expect(borderWidths()).toEqual(ROW_CONTAINER_SELECTORS.map(() => '1px'));
    });

    // The spanned-cell container sits beside the row container and is sized by the same push, so a width
    // that reaches one but not the other leaves spanned cells clipped.
    test('sizes the spanned cell containers alongside the row containers', async () => {
        spanGridsManager.createGrid('myGrid', {
            columnDefs: buildCols(15),
            rowData: [{ c0: 1 }],
            enableCellSpan: true,
        });
        await asyncSetTimeout(0);

        const spanned = Array.from(
            document.querySelectorAll<HTMLElement>('[class*="-spanned-cells-container"]'),
            (el) => el.style.width
        );
        // The count is pinned too: comparing the array against one derived from itself would pass if the
        // spanned containers dropped to one. Three of the five row containers have one.
        expect(spanned).toEqual(['1500px', '1500px', '1500px']);
    });

    // The scrollable range is worked out from the column widths and the viewport width rather than read
    // back as `scrollWidth`, so a viewport width that never arrived leaves the whole content scrollable.
    test('clamps a restored scroll position to the columns that overflow the viewport', async () => {
        gridsManager.createGrid('myGrid', {
            columnDefs: buildCols(15),
            rowData: [{ c0: 1 }],
            initialState: { scroll: { left: 5000, top: 0 } },
        });
        await asyncSetTimeout(0);

        expect(query('.ag-grid-viewport').scrollLeft).toBe(1500 - VIEWPORT_WIDTH);
    });

    // A resize reaches the grid asynchronously, so an api call can land while the last width the grid was
    // told is the pre-resize one. Answering from it scrolls to the wrong place, or nowhere: a column that
    // is off-screen at 200px is comfortably inside a viewport believed to be 1000px wide.
    test('ensureColumnVisible measures a viewport that has resized without reporting it', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);
        expect(query('.ag-grid-viewport').scrollLeft).toBe(0);

        mockGridLayout.gridWidth = 200;
        api.ensureColumnVisible('c5');

        // c5 spans 500 to 600, so the 200px viewport has to start at 400 to bring its end into view.
        expect(query('.ag-grid-viewport').scrollLeft).toBe(400);
    });

    // The same timing window in the other direction: after a grow, the requested column can already fit in
    // the measured viewport, so no scroll event arrives to refresh the virtual columns. The synchronous
    // refresh inside ensureColumnVisible must therefore use that measurement rather than the last report.
    test('ensureColumnVisible renders a column exposed by an unreported viewport grow', async () => {
        mockGridLayout.gridWidth = 200;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: buildCols(15),
            rowData: [{ c0: 1 }],
            suppressColumnVirtualisation: false,
        });
        await asyncSetTimeout(0);

        // Establish the initial 200px virtual window through the public path used by the assertion below.
        dispatchGridSizeChanged(api, 200);
        api.ensureColumnVisible('c0');
        const virtualColumnIds = () => api.getAllDisplayedVirtualColumns().map((col) => col.getColId());
        expect(virtualColumnIds()).not.toContain('c9');

        mockGridLayout.gridWidth = 1000;
        api.ensureColumnVisible('c9');

        // c9 spans 900 to 1000, so it needs no scroll but must be rendered before the API returns.
        expect(query('.ag-grid-viewport').scrollLeft).toBe(0);
        expect(virtualColumnIds()).toContain('c9');
    });

    // Container widths sized from the last reported width are re-pushed when the next report arrives, so
    // they can lag it harmlessly. Discarding the scroll position cannot be taken back that way, so the
    // pinned overflow that discards it is decided on the layout as it is.
    test('does not drop the scroll position for an overflow only the last reported width shows', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(30), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);

        query('.ag-grid-viewport').scrollLeft = 500;
        await asyncSetTimeout(0);

        // Twice the width it last reported, so 10 pinned columns overflow that and not the viewport.
        mockGridLayout.gridWidth = 2 * VIEWPORT_WIDTH;
        api.setColumnsPinned(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9'], 'left');
        await asyncSetTimeout(0);

        // The width, not the position: a container narrower than the viewport is what makes the browser
        // clamp, and jsdom stores `scrollLeft` unclamped, so only the width tells the two apart here.
        expect(query('.ag-grid-scrollable-area').style.width).toBe('3000px');
        expect(query('.ag-grid-viewport').scrollLeft).toBe(500);
    });

    // Group and floating-filter rows are created with the column set rather than with the grid body, so
    // they are sized from the last pushed width instead of measuring the viewport for themselves.
    test('a header group row created later is sized', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: buildCols(15), rowData: [{ c0: 1 }] });
        await asyncSetTimeout(0);
        expect(pushedWidths().headerRows).toEqual(['1500px']);

        api.setGridOption('columnDefs', [{ headerName: 'Group', children: buildCols(15) }]);
        await asyncSetTimeout(0);

        expect(pushedWidths()).toEqual(expected(1500, 1500, 2));
    });

    test('a row sizes its sections, and adds and removes the pinned ones, as the columns change', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'p', width: 100, pinned: 'left' },
                { field: 'a', width: 100 },
                { field: 'b', width: 100 },
                { field: 'r', width: 50, pinned: 'right' },
            ],
            rowData: [{ p: 1, a: 2, b: 3, r: 4 }],
        });
        await asyncSetTimeout(0);
        expect(rowSections()).toEqual({ left: '100px', center: '200px', right: '50px' });

        api.setColumnWidths([{ key: 'p', newWidth: 150 }]);
        await asyncSetTimeout(0);
        expect(rowSections()).toEqual({ left: '150px', center: '200px', right: '50px' });

        api.setColumnWidths([{ key: 'a', newWidth: 300 }]);
        await asyncSetTimeout(0);
        expect(rowSections()).toEqual({ left: '150px', center: '400px', right: '50px' });

        api.setColumnsPinned(['r'], null);
        await asyncSetTimeout(0);
        expect(rowSections()).toEqual({ left: '150px', center: '450px', right: null });

        api.setColumnsPinned(['b'], 'right');
        await asyncSetTimeout(0);
        expect(rowSections()).toEqual({ left: '150px', center: '350px', right: '100px' });
    });

    test('an update replacing the rows and the columns sizes the sections of each row it keeps once, of none it removes', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: buildCols(2),
            rowData: [{ id: 'r0' }, { id: 'r1' }, { id: 'r2' }],
            getRowId: (params) => params.data.id,
        });
        await asyncSetTimeout(0);
        const sectionWrites: (string | null | undefined)[] = [];
        const recordWrites = (records: MutationRecord[]) => {
            for (const record of records) {
                sectionWrites.push(record.target.parentElement?.getAttribute('row-id'));
            }
        };
        const observer = new MutationObserver(recordWrites);
        for (const section of document.querySelectorAll('.ag-row > .ag-grid-scrolling-cells')) {
            observer.observe(section, { attributes: true, attributeFilter: ['style'] });
        }

        api.updateGridOptions({ rowData: [{ id: 'r0' }, { id: 'r2' }], columnDefs: buildCols(3) });
        await asyncSetTimeout(0);
        recordWrites(observer.takeRecords());
        observer.disconnect();

        expect({ sectionWrites: sectionWrites.sort(), center: rowSections().center }).toEqual({
            sectionWrites: ['r0', 'r2'],
            center: '300px',
        });
    });

    test('pushes the pinned widths the sticky group labels are offset by, as a pinned column resizes and unpins', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'left', width: 120, pinned: 'left' },
                { headerName: 'Group', children: [{ colId: 'a' }, { colId: 'b' }] },
                { colId: 'right', width: 150, pinned: 'right' },
            ],
            rowData: [{}],
        });
        await asyncSetTimeout(0);

        const viewport = query('.ag-grid-viewport');
        const pinnedWidths = () => [
            viewport.style.getPropertyValue('--ag-internal-pinned-left-width'),
            viewport.style.getPropertyValue('--ag-internal-pinned-right-width'),
        ];
        expect(pinnedWidths()).toEqual(['120px', '150px']);

        api.setColumnWidths([{ key: 'right', newWidth: 210 }]);
        await asyncSetTimeout(0);
        expect(pinnedWidths()).toEqual(['120px', '210px']);

        api.setColumnsPinned(['right'], null);
        await asyncSetTimeout(0);
        expect(pinnedWidths()).toEqual(['120px', '0px']);
    });

    const pinnedLanes = () => {
        const viewport = query('.ag-grid-viewport');
        const root = query('.ag-root');
        return {
            left: viewport.style.getPropertyValue('--ag-internal-pinned-left-width'),
            right: viewport.style.getPropertyValue('--ag-internal-pinned-right-width'),
            hasLeftClass: root.classList.contains('ag-has-left-pinned-cols'),
            hasRightClass: root.classList.contains('ag-has-right-pinned-cols'),
        };
    };
    // Printing lays out no pinned lane (printing docs: "When in print layout, the column is not pinned").
    const PINNED = { left: '120px', right: '150px', hasLeftClass: true, hasRightClass: true };
    const NOT_PINNED = { left: '0px', right: '0px', hasLeftClass: false, hasRightClass: false };

    test.skip('lays out no pinned lane in print layout, and restores it when the layout returns to normal', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'left', width: 120, pinned: 'left' },
                { colId: 'a', width: 100 },
                { colId: 'b', width: 100 },
                { colId: 'right', width: 150, pinned: 'right' },
            ],
            rowData: [{}],
        });
        await asyncSetTimeout(0);
        expect(pinnedLanes()).toEqual(PINNED);

        api.setGridOption('domLayout', 'print');
        await asyncSetTimeout(0);
        expect(pinnedLanes()).toEqual(NOT_PINNED);

        api.setGridOption('domLayout', 'normal');
        await asyncSetTimeout(0);
        expect(pinnedLanes()).toEqual(PINNED);
    });

    test.skip('a grid created in print layout has no pinned lane', async () => {
        gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'left', width: 120, pinned: 'left' },
                { colId: 'a', width: 100 },
                { colId: 'b', width: 100 },
                { colId: 'right', width: 150, pinned: 'right' },
            ],
            rowData: [{}],
            domLayout: 'print',
        });
        await asyncSetTimeout(0);
        expect(pinnedLanes()).toEqual(NOT_PINNED);
    });

    test('print layout sizes the scrollable area to the columns, not the container, with or without rows', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'left', width: 120, pinned: 'left' },
                { colId: 'a', width: 100 },
                { colId: 'b', width: 100 },
                { colId: 'right', width: 150, pinned: 'right' },
            ],
            rowData: [],
            domLayout: 'print',
        });
        await asyncSetTimeout(0);
        expect(query('.ag-grid-scrollable-area').style.width).toBe('470px');

        api.setGridOption('rowData', [{}]);
        await asyncSetTimeout(0);
        expect(query('.ag-grid-scrollable-area').style.width).toBe('470px');

        api.setGridOption('domLayout', 'normal');
        await asyncSetTimeout(0);
        expect(query('.ag-grid-scrollable-area').style.width).toBe(`${VIEWPORT_WIDTH}px`);
    });

    test('offsets the pinned lanes by the vertical scrollbar while it shows: the right lane, or the left one with enableRtl', async () => {
        const stickyOffsets = () => {
            const style = query('.ag-root').style;
            return [
                style.getPropertyValue('--ag-internal-pinned-left-sticky-offset'),
                style.getPropertyValue('--ag-internal-pinned-right-sticky-offset'),
            ];
        };
        const offsetsOf = async (enableRtl: boolean, scrollbar: boolean) => {
            gridsManager.reset();
            gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', pinned: 'left' }, { colId: 'b' }, { colId: 'c', pinned: 'right' }],
                rowData: [{}],
                // an auto-height grid grows with its rows, so it never shows the vertical scrollbar
                ...(scrollbar ? { alwaysShowVerticalScroll: true } : { domLayout: 'autoHeight' as const }),
                scrollbarWidth: 16,
                enableRtl,
            });
            await asyncSetTimeout(0);
            return stickyOffsets();
        };

        expect({
            ltr: await offsetsOf(false, true),
            rtl: await offsetsOf(true, true),
            ltrNoScrollbar: await offsetsOf(false, false),
            rtlNoScrollbar: await offsetsOf(true, false),
        }).toEqual({
            ltr: ['0px', '16px'],
            rtl: ['16px', '0px'],
            ltrNoScrollbar: ['0px', '0px'],
            rtlNoScrollbar: ['0px', '0px'],
        });
    });

    test('pushes zero pinned widths for a grid with none, so a grid nested inside another does not inherit its widths', async () => {
        gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'a' }], rowData: [{}] });
        await asyncSetTimeout(0);

        const style = query('.ag-grid-viewport').style;
        expect([
            style.getPropertyValue('--ag-internal-pinned-left-width'),
            style.getPropertyValue('--ag-internal-pinned-right-width'),
        ]).toEqual(['0px', '0px']);
    });

    test('a grid created with no columns has no pinned lane, and gains the left one when a pinned column is added', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: [], rowData: [{}] });
        await asyncSetTimeout(0);
        expect({ step: 'no columns', ...pinnedLanes() }).toEqual({ step: 'no columns', ...NOT_PINNED });

        api.setGridOption('columnDefs', [
            { colId: 'left', width: 120, pinned: 'left' },
            { colId: 'a', width: 100 },
        ]);
        await asyncSetTimeout(0);
        expect({ step: 'left column added', ...pinnedLanes() }).toEqual({
            step: 'left column added',
            left: '120px',
            right: '0px',
            hasLeftClass: true,
            hasRightClass: false,
        });
    });

    test('a pinned lane one pixel wide is a lane', async () => {
        gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'left', width: 1, minWidth: 1, pinned: 'left' },
                { colId: 'a', width: 100 },
                { colId: 'right', width: 1, minWidth: 1, pinned: 'right' },
            ],
            rowData: [{}],
        });
        await asyncSetTimeout(0);

        expect({ step: 'one pixel lanes', ...pinnedLanes() }).toEqual({
            step: 'one pixel lanes',
            left: '1px',
            right: '1px',
            hasLeftClass: true,
            hasRightClass: true,
        });
    });

    test('restores the pinned lanes when the layout returns from print to normal', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'left', width: 120, pinned: 'left' },
                { colId: 'a', width: 100 },
                { colId: 'b', width: 100 },
                { colId: 'right', width: 150, pinned: 'right' },
            ],
            rowData: [{}],
        });
        await asyncSetTimeout(0);
        expect(pinnedLanes()).toEqual(PINNED);

        api.setGridOption('domLayout', 'print');
        await asyncSetTimeout(0);

        api.setGridOption('domLayout', 'normal');
        await asyncSetTimeout(0);
        expect(pinnedLanes()).toEqual(PINNED);
    });
});
