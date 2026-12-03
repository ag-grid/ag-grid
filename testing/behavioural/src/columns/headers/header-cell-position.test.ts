import { waitFor } from '@testing-library/dom';
import {
    TestGridsManager,
    asyncSetTimeout,
    getRevealedElements,
    installFocusScroll,
    nextAnimationFrame,
} from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import { triggerResizeObservers } from 'ag-test-utils/polyfills/mockResizeObserver';
import { onTestFinished } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ColumnApiModule,
    RenderApiModule,
    ScrollApiModule,
    TextFilterModule,
    getGridElement,
} from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

/** The `left` and `width` of every header cell of `colId`, one per header row it is drawn in. */
const headerPositions = (api: GridApi, colId: string) => {
    const header = getGridElement(api)!.querySelector('.ag-header')!;
    const position = (cell: HTMLElement | null) => cell && `${cell.style.left}/${cell.style.width}`;
    const groupCell = Array.from(header.querySelectorAll<HTMLElement>('.ag-header-group-cell')).find((cell) =>
        cell.getAttribute('col-id')!.startsWith(colId)
    );
    return {
        group: position(groupCell ?? null),
        column: position(header.querySelector(`.ag-header-row-column .ag-header-cell[col-id="${colId}"]`)),
        filter: position(header.querySelector(`.ag-header-row-filter .ag-header-cell[col-id="${colId}"]`)),
    };
};

/** How long a column move slides. */
const COLUMN_SLIDE_MS = 200;

/** Runs the column slide on a fake clock for the rest of the test. */
const useFakeClock = () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    onTestFinished(() => {
        vi.useRealTimers();
    });
};

describe('header cell positions', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, RenderApiModule, ScrollApiModule, TextFilterModule],
    });

    afterEach(() => {
        gridsManager.reset();
        mockGridLayout.useRealOffsetDimensions = false;
        mockGridLayout.elementHeightOverride = undefined;
    });

    test('group, column and floating filter cells follow a column resize', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] },
                { groupId: 'h', children: [{ field: 'c' }] },
            ],
            defaultColDef: { width: 100, filter: true, floatingFilter: true },
            rowData: [{ a: 'x', b: 'y', c: 'z' }],
        });
        await waitFor(() => expect(headerPositions(api, 'c').filter).toBe('200px/100px'));
        expect(headerPositions(api, 'g').group).toBe('0px/200px');

        api.setColumnWidths([{ key: 'a', newWidth: 150 }]);

        expect(headerPositions(api, 'g').group).toBe('0px/250px');
        expect(headerPositions(api, 'a')).toMatchObject({ column: '0px/150px', filter: '0px/150px' });
        expect(headerPositions(api, 'b')).toMatchObject({ column: '150px/100px', filter: '150px/100px' });
        expect(headerPositions(api, 'h').group).toBe('250px/100px');
        expect(headerPositions(api, 'c')).toMatchObject({ column: '250px/100px', filter: '250px/100px' });

        api.setColumnsVisible(['b'], false);
        expect(headerPositions(api, 'g').group).toBe('0px/150px');
        expect(headerPositions(api, 'h').group).toBe('150px/100px');

        api.setColumnsVisible(['b'], true);
        expect(headerPositions(api, 'g').group).toBe('0px/250px');
        expect(headerPositions(api, 'h').group).toBe('250px/100px');
    });

    test('a group header is hidden while its columns have no width, including one created so', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { groupId: 'g', children: [{ field: 'a', width: 50, minWidth: 0 }] },
                { groupId: 'z', children: [{ field: 'b', width: 0, minWidth: 0 }] },
            ],
            rowData: [{ a: 1, b: 2 }],
        });
        const hidden = (groupId: string) =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-group-cell'))
                .find((cell) => cell.getAttribute('col-id')!.startsWith(groupId))!
                .classList.contains('ag-hidden');
        await waitFor(() => expect(headerPositions(api, 'z').group).not.toBeNull());
        expect([hidden('g'), hidden('z')]).toEqual([false, true]);

        api.setColumnWidths([{ key: 'a', newWidth: 0 }]);
        expect(hidden('g')).toBe(true);

        api.setColumnWidths([
            { key: 'a', newWidth: 50 },
            { key: 'b', newWidth: 50 },
        ]);
        expect([hidden('g'), hidden('z')]).toEqual([false, false]);
    });

    test('header, group and floating filter cells move between the print and normal layouts, a right-pinned one anchored to the left in print', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'p', pinned: 'left', width: 100 },
                { field: 'a', width: 120 },
                { groupId: 'bGroup', children: [{ field: 'b', filter: 'agTextColumnFilter', floatingFilter: true }] },
                { field: 'r', pinned: 'right', width: 100 },
            ],
            rowData: [{ p: 0, a: 1, b: 2, r: 3 }],
        });
        const anchoring = () => {
            const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="r"]')!;
            return `left:${cell.style.left} right:${cell.style.right}`;
        };
        const positions = () => ({ ...headerPositions(api, 'b'), group: headerPositions(api, 'bGroup').group });
        await waitFor(() => expect(headerPositions(api, 'b').column).toBe('120px/200px'));
        expect(positions()).toEqual({ group: '120px/200px', column: '120px/200px', filter: '120px/200px' });
        expect(anchoring()).toBe('left: right:0px');

        // print layout draws every lane in one container, so a cell sits after the lanes before it
        api.setGridOption('domLayout', 'print');
        await waitFor(() => expect(headerPositions(api, 'b').column).toBe('220px/200px'));
        expect(positions()).toEqual({ group: '220px/200px', column: '220px/200px', filter: '220px/200px' });
        expect(anchoring()).toBe('left:420px right:');

        api.setGridOption('domLayout', 'normal');
        await waitFor(() => expect(headerPositions(api, 'b').column).toBe('120px/200px'));
        expect(positions()).toEqual({ group: '120px/200px', column: '120px/200px', filter: '120px/200px' });
        expect(anchoring()).toBe('left: right:0px');
    });

    test('a header drawn by an animated move starts where its column was and moves into place, unless a later move placed it', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: Array.from({ length: 30 }, (_, i) => ({ colId: `c${i}`, width: 100 })),
            rowData: [{}],
            suppressColumnVirtualisation: false,
        });
        await waitFor(() => expect(headerPositions(api, 'c1').column).toBe('100px/100px'));
        expect(headerPositions(api, 'c25').column).toBeNull();

        api.moveColumns(['c25'], 1);
        expect(headerPositions(api, 'c25').column).toBe('2500px/100px');
        api.moveColumns(['c25'], 2);
        expect(headerPositions(api, 'c25').column).toBe('200px/100px');
        // drawn after `c25`, so it moves into place no sooner
        api.moveColumns(['c26'], 4);
        expect(headerPositions(api, 'c26').column).toBe('2600px/100px');
        await waitFor(() => expect(headerPositions(api, 'c26').column).toBe('400px/100px'));
        expect(headerPositions(api, 'c25').column).toBe('200px/100px');
    });

    test('a header drawn as its moved column scrolls into view starts where its column was', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: Array.from({ length: 30 }, (_, i) => ({ colId: `c${i}`, width: 100 })),
            rowData: [{}],
            suppressColumnVirtualisation: false,
        });
        await waitFor(() => expect(headerPositions(api, 'c1').column).toBe('100px/100px'));

        api.moveColumns(['c1'], 25);
        expect(headerPositions(api, 'c1').column).toBeNull();
        api.ensureColumnVisible('c1');

        expect(headerPositions(api, 'c1').column).toBe('100px/100px');
        await waitFor(() => expect(headerPositions(api, 'c1').column).toBe('2500px/100px'));
    });

    test('a focused header is scrolled into view at once, or once the columns settle while they animate', async () => {
        onTestFinished(installFocusScroll());
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'make' }, { colId: 'model' }],
            rowData: [{}],
        });
        const grid = getGridElement(api)!;
        const header = (colId: string) => grid.querySelector(`.ag-header-cell[col-id="${colId}"]`);
        await waitFor(() => expect(header('model')).not.toBeNull());

        api.setFocusedHeader('make');
        expect(getRevealedElements()).toEqual([header('make')]);

        useFakeClock();
        api.applyColumnState({ state: [{ colId: 'model' }, { colId: 'make' }], applyOrder: true });
        api.setFocusedHeader('model');
        expect(document.activeElement).toBe(header('model'));
        expect(grid.querySelector('.ag-column-moving')).not.toBeNull();
        expect(getRevealedElements()).toEqual([header('make')]);
        await vi.advanceTimersByTimeAsync(COLUMN_SLIDE_MS);
        expect(getRevealedElements()).toEqual([header('make'), header('model')]);
    });

    test('of headers focused one after another as columns animate, only the last is scrolled into view', async () => {
        onTestFinished(installFocusScroll());
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'make' }, { colId: 'model' }],
            rowData: [{}],
        });
        const grid = getGridElement(api)!;
        await waitFor(() => expect(grid.querySelector('.ag-header-cell[col-id="model"]')).not.toBeNull());

        useFakeClock();
        api.applyColumnState({ state: [{ colId: 'model' }, { colId: 'make' }], applyOrder: true });
        api.setFocusedHeader('make');
        api.setFocusedHeader('model');
        expect(grid.querySelector('.ag-column-moving')).not.toBeNull();
        await vi.advanceTimersByTimeAsync(COLUMN_SLIDE_MS);
        expect(grid.querySelector('.ag-column-moving')).toBeNull();
        expect(getRevealedElements().map((element) => element.getAttribute('col-id'))).toEqual(['model']);
    });

    test('a header that loses focus before the columns settle is not scrolled into view', async () => {
        onTestFinished(installFocusScroll());
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'make' }, { colId: 'model' }],
            rowData: [{}],
        });
        const grid = getGridElement(api)!;
        const cell = () => grid.querySelector('.ag-cell[col-id="model"]');
        await waitFor(() => expect(cell()).not.toBeNull());

        useFakeClock();
        api.applyColumnState({ state: [{ colId: 'model' }, { colId: 'make' }], applyOrder: true });
        api.setFocusedHeader('make');
        api.setFocusedCell(0, 'model');
        expect(document.activeElement).toBe(cell());
        await vi.advanceTimersByTimeAsync(COLUMN_SLIDE_MS);
        expect(grid.querySelector('.ag-column-moving')).toBeNull();
        expect(getRevealedElements()).toEqual([cell()]);
    });

    test('a header whose focus moves into its own content as columns animate is still scrolled into view', async () => {
        onTestFinished(installFocusScroll());
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'make', filter: true, floatingFilter: true }, { colId: 'model' }],
            rowData: [{}],
        });
        const grid = getGridElement(api)!;
        const filterHeader = () => grid.querySelector('.ag-header-row-filter .ag-header-cell[col-id="make"]');
        await waitFor(() => expect(filterHeader()?.querySelector('input')).toBeTruthy());

        useFakeClock();
        api.applyColumnState({ state: [{ colId: 'model' }, { colId: 'make' }], applyOrder: true });
        api.setFocusedHeader('make', true);
        filterHeader()!.querySelector('input')!.focus();
        await vi.advanceTimersByTimeAsync(COLUMN_SLIDE_MS);
        expect(grid.querySelector('.ag-column-moving')).toBeNull();
        expect(getRevealedElements().at(-1)).toBe(filterHeader());
    });

    test('a focused header still sliding once the columns settle is scrolled into view as its slide ends', async () => {
        onTestFinished(installFocusScroll());
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'make' }, { colId: 'model' }],
            rowData: [{}],
        });
        const grid = getGridElement(api)!;
        const header = () => grid.querySelector('.ag-header-cell[col-id="model"]');
        await waitFor(() => expect(header()).not.toBeNull());
        // happy-dom runs no transitions: the header reports its slide, and a fade the reveal does not wait for
        let finishSlide!: () => void;
        const slide = { transitionProperty: 'left', finished: new Promise<void>((resolve) => (finishSlide = resolve)) };
        const fade = { transitionProperty: 'background-color', finished: new Promise<void>(() => {}) };
        let running = [slide, fade];
        Object.defineProperty(header(), 'getAnimations', { value: () => running });
        const endSlide = () => {
            running = [fade];
            finishSlide();
        };

        useFakeClock();
        api.applyColumnState({ state: [{ colId: 'model' }, { colId: 'make' }], applyOrder: true });
        api.setFocusedHeader('model');
        await vi.advanceTimersByTimeAsync(COLUMN_SLIDE_MS);
        expect(grid.querySelector('.ag-column-moving')).toBeNull();
        expect(getRevealedElements()).toEqual([]);
        endSlide();
        await vi.waitFor(() => expect(getRevealedElements()).toEqual([header()]), { interval: 5 });
    });

    test('a header cell takes the pinned edge styles as the edges move', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'p', pinned: 'left' },
                { field: 'a' },
                { field: 'r', pinned: 'right' },
                { field: 's', pinned: 'right' },
            ],
            rowData: [{}],
        });
        const edges = () =>
            Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-header-row-column .ag-header-cell'))
                .filter(
                    (cell) =>
                        cell.classList.contains('ag-header-cell-last-left-pinned') ||
                        cell.classList.contains('ag-header-cell-first-right-pinned')
                )
                .map((cell) => cell.getAttribute('col-id'))
                .sort();
        await waitFor(() => expect(edges()).toEqual(['p', 'r']));

        api.setColumnsPinned(['a'], 'left');
        api.setColumnsPinned(['r'], null);

        expect(edges()).toEqual(['a', 's']);
    });

    test('header rows stack by their heights, and follow a header height option change', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ groupId: 'g', children: [{ field: 'a' }, { field: 'b' }] }],
            defaultColDef: { filter: true, floatingFilter: true },
            rowData: [{ a: 'x', b: 'y' }],
            groupHeaderHeight: 30,
            headerHeight: 40,
            floatingFiltersHeight: 20,
        });
        const rows = () =>
            Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-header > .ag-header-row')).map(
                (row) => ({
                    kind: (['group', 'column', 'filter'] as const).find((kind) =>
                        row.classList.contains(`ag-header-row-${kind}`)
                    ),
                    top: row.style.top,
                    height: row.style.height,
                })
            );
        await waitFor(() => expect(rows().map((row) => row.kind)).toEqual(['group', 'column', 'filter']));
        expect(rows()).toEqual([
            { kind: 'group', top: '0px', height: '30px' },
            { kind: 'column', top: '30px', height: '40px' },
            { kind: 'filter', top: '70px', height: '20px' },
        ]);

        api.setGridOption('groupHeaderHeight', 50);
        await waitFor(() =>
            expect(rows()).toEqual([
                { kind: 'group', top: '0px', height: '50px' },
                { kind: 'column', top: '50px', height: '40px' },
                { kind: 'filter', top: '90px', height: '20px' },
            ])
        );

        api.setGridOption('headerHeight', 25);
        await waitFor(() =>
            expect(rows()).toEqual([
                { kind: 'group', top: '0px', height: '50px' },
                { kind: 'column', top: '50px', height: '25px' },
                { kind: 'filter', top: '75px', height: '20px' },
            ])
        );
    });

    test('a column header with no group above it spans the group header rows, and follows a header height change', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ headerName: 'Group', children: [{ colId: 'a' }] }, { colId: 'b' }],
            rowData: [{}],
            headerHeight: 30,
            groupHeaderHeight: 40,
        });
        const spanStyle = () => {
            const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
            return { height: cell.style.height, top: cell.style.top };
        };
        await waitFor(() => expect(spanStyle()).toEqual({ height: '70px', top: '-40px' }));

        api.setGridOption('groupHeaderHeight', 50);

        await waitFor(() => expect(spanStyle()).toEqual({ height: '80px', top: '-50px' }));
    });

    test('a column header with no group above it spans the group row while one is shown, through hiding, regrouping and moving', async () => {
        const grouped = [
            {
                headerName: 'Group',
                children: [
                    { colId: 'a1', width: 100 },
                    { colId: 'a2', width: 100 },
                ],
            },
            { colId: 'b', width: 100 },
            { colId: 'c', width: 100 },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: grouped,
            rowData: [{}],
            headerHeight: 30,
            groupHeaderHeight: 40,
        });
        const spanCell = () => {
            const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!;
            return {
                spans: cell.classList.contains('ag-header-span-height'),
                top: cell.style.top,
                height: cell.style.height,
            };
        };
        const spanning = { spans: true, top: '-40px', height: '70px' };
        await waitFor(() => expect(spanCell()).toEqual(spanning));

        // the group row stays while its columns are hidden, so the cell still spans it
        api.setColumnsVisible(['a1', 'a2'], false);
        expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['b', 'c']);
        await waitFor(() => expect(spanCell()).toEqual(spanning));
        api.setColumnsVisible(['a1', 'a2'], true);

        api.setGridOption('columnDefs', [
            { colId: 'a1', width: 100 },
            { colId: 'a2', width: 100 },
            { colId: 'b', width: 100 },
            { colId: 'c', width: 100 },
        ]);
        await waitFor(() => expect(spanCell()).toEqual({ spans: false, top: '0px', height: '30px' }));

        api.setGridOption('columnDefs', grouped);
        await waitFor(() => expect(spanCell()).toEqual(spanning));

        api.moveColumns(['b'], 0);
        expect(api.getColumnState().map((state) => state.colId)).toEqual(['b', 'a1', 'a2', 'c']);
        await waitFor(() => expect(spanCell()).toEqual(spanning));

        api.setGridOption('columnDefs', [
            { headerName: 'Group', children: [{ colId: 'a1', width: 100 }] },
            {
                headerName: 'Other',
                children: [
                    { colId: 'a2', width: 100 },
                    { colId: 'b', width: 100 },
                ],
            },
            { colId: 'c', width: 100 },
        ]);
        await waitFor(() => expect(spanCell()).toEqual({ spans: false, top: '0px', height: '30px' }));
    });

    test('an auto-height header is measured again as its column is resized', async () => {
        // the header text wraps, so the narrower its cell the taller it is
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper')
                ? 8000 / Number.parseFloat(el.closest<HTMLElement>('.ag-header-cell')!.style.width)
                : undefined;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a', width: 100, autoHeaderHeight: true }],
            rowData: [{}],
        });
        const a = api.getColumn('a')!;
        await waitFor(() => expect(a.getAutoHeaderHeight()).toBe(80));

        api.setColumnWidths([{ key: 'a', newWidth: 200 }]);
        // the wrapper fills its cell, so only the observer watching it hears the new width
        triggerResizeObservers(getGridElement(api)!.querySelector('.ag-header-cell-comp-wrapper')!);

        await waitFor(() => expect(a.getAutoHeaderHeight()).toBe(40));
    });

    test('an auto-height header is measured again after a sort that only pads its cell', async () => {
        // application CSS pads a sorted header cell: its wrapper keeps its size, so no resize is reported
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper') ? 40 : undefined;
        const style = document.createElement('style');
        style.textContent = '.ag-header-cell[aria-sort="ascending"] { padding-top: 30px; }';
        document.head.appendChild(style);
        onTestFinished(() => style.remove());
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ colId: 'a', autoHeaderHeight: true, wrapHeaderText: true }],
            rowData: [{ a: 1 }],
        });
        const a = api.getColumn('a')!;
        await waitFor(() => expect(a.getAutoHeaderHeight()).toBe(40));
        // the cell's first measure, made before it was in the document, is tried again a frame later
        await nextAnimationFrame();
        await asyncSetTimeout(0);

        api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });

        await waitFor(() => expect(a.getAutoHeaderHeight()).toBe(70));
    });

    test('an auto-height header still waiting for its content is not measured once auto header height is off', async () => {
        // a framework that has yet to render into the wrapper leaves it empty, so measuring retries a frame later
        const heights: Record<string, number> = { a: 0, b: 0 };
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper')
                ? heights[el.closest<HTMLElement>('.ag-header-cell')!.getAttribute('col-id')!]
                : undefined;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { colId: 'a', autoHeaderHeight: true },
                { colId: 'b', autoHeaderHeight: true },
            ],
            rowData: [{}],
        });

        api.setGridOption('columnDefs', [
            { colId: 'a', autoHeaderHeight: false },
            { colId: 'b', autoHeaderHeight: true },
        ]);
        heights.a = 80;
        heights.b = 80;

        // b retries on the same frames as a would
        await waitFor(() => expect(api.getColumn('b')!.getAutoHeaderHeight()).toBe(80));
        expect(api.getColumn('a')!.getAutoHeaderHeight()).toBeNull();
    });

    test('a group header row keeps its measured auto height when the header is refreshed', async () => {
        // the outer group's header wraps to 90px; every other header keeps its default height
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper') &&
            el.closest('.ag-header-group-cell')?.getAttribute('col-id')?.startsWith('tall')
                ? 90
                : undefined;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    groupId: 'tall',
                    headerName: 'Tall',
                    autoHeaderHeight: true,
                    children: [{ groupId: 'inner', headerName: 'Inner', children: [{ colId: 'a', width: 100 }] }],
                },
                { colId: 'solo', width: 100 },
            ],
            rowData: [{}],
            headerHeight: 30,
            groupHeaderHeight: 40,
        });
        const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header')!;
        const layout = () => {
            const solo = header.querySelector<HTMLElement>('.ag-header-cell[col-id="solo"]')!;
            return {
                rows: Array.from(header.querySelectorAll<HTMLElement>('.ag-header-row')).map(
                    (row) => `${row.getAttribute('aria-rowindex')}:${row.style.top}/${row.style.height}`
                ),
                solo: `${solo.style.top}/${solo.style.height}`,
                header: header.style.height,
            };
        };
        // the solo column's cell spans both group rows; the header adds its 1px bottom border to the rows
        const measured = { rows: ['1:0px/90px', '2:90px/40px', '3:130px/30px'], solo: '-130px/160px', header: '161px' };
        await waitFor(() => expect(layout()).toEqual(measured));

        api.refreshHeader();

        expect(layout()).toEqual(measured);
    });

    test('print layout keeps the header cells in column order, the pinned ones first', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'p', pinned: 'left', width: 100 },
                { field: 'q', pinned: 'left', width: 100 },
                { field: 'a', width: 100 },
                { field: 'b', width: 100 },
            ],
            rowData: [{ p: 0, q: 1, a: 2, b: 3 }],
        });
        const order = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-row-column .ag-header-cell')).map((cell) =>
                cell.getAttribute('col-id')
            );
        await waitFor(() => expect(order()).toEqual(['p', 'q', 'a', 'b']));

        api.setGridOption('domLayout', 'print');
        await waitFor(() => expect(headerPositions(api, 'b').column).toBe('300px/100px'));
        expect(order()).toEqual(['p', 'q', 'a', 'b']);
    });
});

describe('auto-height headers of columns hidden and shown again', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, TextFilterModule],
    });

    afterEach(() => {
        gridsManager.reset();
        mockGridLayout.useRealOffsetDimensions = false;
        mockGridLayout.elementHeightOverride = undefined;
    });

    /** Records every `console.error` and window `error` event until the test ends. */
    const recordErrors = () => {
        const errors: string[] = [];
        const consoleError = vi.spyOn(console, 'error').mockImplementation((...args) => {
            errors.push(`console.error: ${args.map(String).join(' ')}`);
        });
        const onError = (event: ErrorEvent) => errors.push(`error event: ${event.message}`);
        window.addEventListener('error', onError);
        onTestFinished(() => {
            window.removeEventListener('error', onError);
            consoleError.mockRestore();
        });
        return errors;
    };

    const setUp = async (colIds: string[]) => {
        mockGridLayout.useRealOffsetDimensions = true;
        mockGridLayout.elementHeightOverride = (el) =>
            el.classList.contains('ag-header-cell-comp-wrapper') ? 40 : undefined;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: colIds.map((colId) => ({ colId, autoHeaderHeight: true, filter: true })),
            rowData: [{}],
        });
        await waitFor(() => expect(api.getColumn(colIds[0])!.getAutoHeaderHeight()).toBe(40));
        return api;
    };

    const isFiltered = (api: GridApi, colId: string) =>
        getGridElement(api)!
            .querySelector(`.ag-header-row-column .ag-header-cell[col-id="${colId}"]`)
            ?.classList.contains('ag-header-cell-filtered');

    const filterWhileHidden = async (api: GridApi, colId: string, errors: string[]) => {
        // An error thrown by an API call is recorded with the others, not only propagated.
        const recorded = async (call: () => unknown) => {
            try {
                await call();
            } catch (error) {
                errors.push(`thrown: ${String(error)}`);
            }
        };

        await recorded(() => api.setColumnsVisible([colId], false));
        expect(isFiltered(api, colId)).toBeUndefined();

        await recorded(async () => {
            await api.setColumnFilterModel(colId, { filterType: 'text', type: 'contains', filter: 'a' });
            api.onFilterChanged();
        });
        await asyncSetTimeout(0);
        expect(errors).toEqual([]);

        await recorded(() => api.setColumnsVisible([colId], true));
        await waitFor(() => expect(isFiltered(api, colId)).toBe(true));
        await asyncSetTimeout(0);
        expect(errors).toEqual([]);
    };

    test('a filter changed while the only column is hidden raises no error, and its header is filtered once shown', async () => {
        const errors = recordErrors();
        const api = await setUp(['a']);

        await filterWhileHidden(api, 'a', errors);
    });

    test('a filter changed while a second column is hidden raises no error, and its header is filtered once shown', async () => {
        const errors = recordErrors();
        const api = await setUp(['a', 'b']);

        await filterWhileHidden(api, 'b', errors);
        expect(isFiltered(api, 'a')).toBe(false);
    });
});

describe('header height of a server-side grid', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => gridsManager.reset());

    test('pivoting an SSRM grid with floating filters through column state keeps the header sized for its two rows', async () => {
        const years = [2020, 2024];
        const countries = ['Ireland', 'France', 'Germany'];
        const api = gridsManager.createGrid('myGrid', {
            rowModelType: 'serverSide',
            columnDefs: [
                {
                    field: 'country',
                    enableRowGroup: true,
                    filter: 'agTextColumnFilter',
                    floatingFilter: true,
                },
                { field: 'year', enablePivot: true, filter: 'agNumberColumnFilter', floatingFilter: true },
                {
                    field: 'gold',
                    enableValue: true,
                    aggFunc: 'sum',
                    filter: 'agNumberColumnFilter',
                    floatingFilter: true,
                },
            ],
            processPivotResultColDef: (colDef) => {
                colDef.floatingFilter = false;
            },
            serverSideDatasource: {
                getRows(params) {
                    const { pivotMode, pivotCols, rowGroupCols, groupKeys } = params.request;
                    if (pivotMode && pivotCols.length && rowGroupCols.length && groupKeys.length === 0) {
                        const rowData = countries.map((country, i) => {
                            const row: Record<string, unknown> = { country };
                            years.forEach((year, j) => (row[`${year}_gold`] = (i + 1) * (j + 3)));
                            return row;
                        });
                        params.success({
                            rowData,
                            rowCount: rowData.length,
                            pivotResultFields: years.map((year) => `${year}_gold`),
                        });
                        return;
                    }
                    const rowData = countries.flatMap((country, i) =>
                        years.map((year, j) => ({ country, year, gold: (i + 1) * (j + 3) }))
                    );
                    params.success({ rowData, rowCount: rowData.length });
                },
            },
        });
        const header = () => getGridElement(api)!.querySelector<HTMLElement>('.ag-header')!;
        const headerRows = () =>
            Array.from(header().querySelectorAll('.ag-header-row')).map((row) =>
                (['group', 'column', 'filter'] as const).find((kind) => row.classList.contains(`ag-header-row-${kind}`))
            );
        await waitFor(() => expect(headerRows()).toEqual(['column', 'filter']));
        const heightBefore = header().style.height;
        expect(heightBefore).not.toBe('');

        api.setGridOption('pivotMode', true);
        api.applyColumnState({
            state: [
                { colId: 'country', rowGroup: true, rowGroupIndex: 0 },
                { colId: 'year', pivot: true, pivotIndex: 0 },
                { colId: 'gold', aggFunc: 'sum' },
            ],
            applyOrder: true,
        });

        await waitFor(() => expect(api.getPivotResultColumns()).toHaveLength(2));

        // Pivot result columns have no floating filter: a group row above the column row.
        await waitFor(() => expect(headerRows()).toEqual(['group', 'column']), { timeout: 1000 });
        expect(header().querySelectorAll('.ag-header-row-group .ag-header-group-cell')).toHaveLength(2);
        await waitFor(() => expect(header().style.height).toBe(heightBefore), { timeout: 1000 });
    });
});

describe('the header follows its rows and displayed columns', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    test('its height follows group rows, floating filters, the advanced filter and pivot mode; its overflow class the spanning columns', () => {
        const flat = [
            { field: 'a', rowGroup: true },
            { field: 'b', pivot: true },
            { field: 'c', aggFunc: 'sum' },
        ];
        const grouped = [{ headerName: 'G', children: [flat[0], flat[1]] }, flat[2]];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: flat,
            headerHeight: 30,
            groupHeaderHeight: 40,
            floatingFiltersHeight: 20,
            pivotHeaderHeight: 35,
            pivotGroupHeaderHeight: 45,
            rowData: [{ a: 'x', b: 'p', c: 1 }],
        });
        const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-header')!;
        const state = () => [header.style.height, header.classList.contains('ag-header-allow-overflow')];
        // each row's height, plus the 1px bottom border of the header
        expect(state()).toEqual(['31px', true]);

        api.setGridOption('columnDefs', grouped);
        expect(state()).toEqual(['71px', true]);

        api.setGridOption('defaultColDef', { filter: true, floatingFilter: true });
        expect(state()).toEqual(['91px', true]);

        api.setGridOption('enableAdvancedFilter', true);
        expect(state()).toEqual(['71px', true]);
        api.setGridOption('enableAdvancedFilter', false);
        expect(state()).toEqual(['91px', true]);

        // the same two rows, at the pivot heights: a pivot group row above the pivot result columns
        api.setGridOption('pivotMode', true);
        expect(state()).toEqual(['101px', true]);
        api.setGridOption('pivotMode', false);
        expect(state()).toEqual(['91px', true]);

        api.setGridOption('columnDefs', [
            // no group column, which spans
            { field: 'a', rowGroup: false, suppressSpanHeaderHeight: true },
            { field: 'c', aggFunc: null, suppressSpanHeaderHeight: true },
            { field: 'd', hide: true },
        ]);
        expect(state()).toEqual(['51px', false]);
        api.setColumnsVisible(['d'], true);
        expect(state()).toEqual(['51px', true]);
    });
});
