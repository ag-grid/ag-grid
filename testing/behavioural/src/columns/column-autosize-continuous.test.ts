/**
 * Continuous `fitCellContents` auto-sizing: `autoSizeStrategy.continuous`, the width-ownership rules that
 * decide which columns it may touch, and the `shouldAutoSizeColumns` callback. Kept apart from
 * `column-autosize.test.ts` because the surface is the continuous strategy rather than the one-shot
 * auto-size API, and because vitest parallelises across files rather than within one.
 *
 * happy-dom measures the fixed-position autosize dummy container as 0 px, so a measured column lands on
 * `autoSizePadding` (20) clamped up to its own `minWidth`. Every column here therefore carries an explicit
 * `minWidth` distinct from its starting width, which makes "was this column re-sized?" a plain assertion:
 * the width becomes `minWidth` if it was eligible, and is left alone if it was not.
 *
 * A column that must NOT move has nothing to poll for, so those assertions wait on an eligible column
 * moving first — proof the sizing pass actually ran — and only then assert the protected width.
 */
import { waitFor } from '@testing-library/dom';
import { DragEventDispatcher, TestGridsManager, asyncSetTimeout, mockGridLayout } from 'ag-test-utils';
import { test } from 'vitest';

import type { AgEvent, AutoSizeColumnsTriggerParams, ColDef, GridApi, GridOptions } from 'ag-grid-community';
import {
    AlignedGridsModule,
    ClientSideRowModelModule,
    ColumnAutoSizeModule,
    PaginationModule,
    QuickFilterModule,
} from 'ag-grid-community';
import { RowGroupingModule, ServerSideRowModelApiModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

/** The width every eligible column lands on once measured: `minWidth` beats the 20px happy-dom measurement. */
const MEASURED_WIDTH = 120;
const START_WIDTH = 300;

describe('Continuous Column Autosize', () => {
    test('a data change after a column state reset raises columnResized with source autosizeColumns for the re-sized column', async () => {
        vi.useFakeTimers();
        const api = createGrid();
        await settleOnFakeClock();
        api.resetColumnState();
        const resized: string[] = [];
        api.addEventListener('columnResized', (event) =>
            resized.push(`${(event.columns ?? []).map((column) => column.getColId())}:${event.source}`)
        );

        api.setGridOption('rowData', LONGER_DATA);
        await settleOnFakeClock();

        expect(resized).toEqual(['eligible:autosizeColumns']);
    });

    test('a widthChanged listener throwing while a data change re-sizes a column does not escape the autosize timer', async () => {
        vi.useFakeTimers();
        const api = createGrid();
        await settleOnFakeClock();
        api.resetColumnState();
        let thrown = 0;
        api.getColumn('eligible')!.addEventListener('widthChanged', () => {
            ++thrown;
            throw new Error('listener boom');
        });

        api.setGridOption('rowData', LONGER_DATA);
        await settleOnFakeClock();

        expect(thrown).toBe(1);
    });

    test('a grid destroyed while a continuous re-size is running raises no columnResized and throws nothing', async () => {
        vi.useFakeTimers();
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);
        process.on('unhandledRejection', onUnhandled);
        onTestFinished(() => void process.off('unhandledRejection', onUnhandled));

        let destroyOnNextResize = false;
        let asked = 0;
        const api = createGrid({
            autoSizeStrategy: {
                type: 'fitCellContents',
                continuous: true,
                skipHeader: true,
                shouldAutoSizeColumns: () => {
                    ++asked;
                    if (destroyOnNextResize) {
                        queueMicrotask(() => api.destroy());
                    }
                    return true;
                },
            },
        });
        await settleOnFakeClock();
        api.resetColumnState();
        const resized: string[] = [];
        api.addEventListener('columnResized', (event) => resized.push(event.source));
        // a live grid reports the re-size, so the listener can see the event it must not see after destroy
        api.setGridOption('rowData', LONGER_DATA);
        await settleOnFakeClock();
        expect(resized).toEqual(['autosizeColumns']);
        resized.length = 0;
        const askedBefore = asked;

        destroyOnNextResize = true;
        api.setGridOption('rowData', [{ pinned: 'another value', eligible: 'another value' }]);
        await settleOnFakeClock();

        expect({ asked: asked - askedBefore, destroyed: api.isDestroyed(), resized, unhandled }).toEqual({
            asked: 1,
            destroyed: true,
            resized: [],
            unhandled: [],
        });
    });

    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ColumnAutoSizeModule,
            AlignedGridsModule,
            PaginationModule,
            ServerSideRowModelModule,
            ServerSideRowModelApiModule,
        ],
    });

    afterEach(() => {
        vi.useRealTimers();
        gridsManager.reset();
    });

    const widthOf = (api: GridApi, colId: string): number => api.getColumn(colId)!.getActualWidth();

    // The tests sampling the scheduler's windows switch to the fake clock before creating the grid, so a pass
    // still pending from startup cannot land on the real clock after they clear what they record.

    /** Runs the fake clock until startup's passes, retries and echo frames have all landed. */
    const settleOnFakeClock = (): Promise<unknown> => vi.advanceTimersByTimeAsync(1000);

    /**
     * Runs the fake clock past a continuous re-size scheduled by the preceding statement: the scheduler's
     * `setTimeout(0)` plus animation frame (`scheduleContinuousAutoSize` in `columnAutosizeService.ts`).
     */
    const flushScheduledResize = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50);

    /**
     * Shorter than the 150ms debounce the streaming triggers settle on
     * (`CONTINUOUS_STREAMING_DEBOUNCE` in `columnAutosizeService.ts`), so a trigger sent after this wait
     * still lands inside the window opened by the previous one and postpones it again.
     */
    const insideDebounceWindow = (): Promise<unknown> => vi.advanceTimersByTimeAsync(40);

    const pastDebounceWindow = (): Promise<unknown> => vi.advanceTimersByTimeAsync(300);

    /** Stands in for an internal trigger the grid would dispatch itself, payload and all. */
    const dispatchGridEvent = (api: GridApi, event: { type: string } & Record<string, unknown>): void =>
        api.dispatchEvent(event as AgEvent);

    const expectWidth = (api: GridApi, colId: string, width: number): Promise<void> =>
        waitFor(() => expect(widthOf(api, colId)).toBe(width));

    /**
     * `pinned` opts out explicitly with `suppressAutoSize`; `eligible` is left for the grid to manage. Both
     * start at 300 with a `minWidth` of 120, so only an eligible column ends up at 120 once measured.
     */
    const createGrid = (options: GridOptions = {}): GridApi =>
        gridsManager.createGrid('myGrid', {
            columnDefs: [
                {
                    colId: 'pinned',
                    field: 'pinned',
                    width: START_WIDTH,
                    minWidth: MEASURED_WIDTH,
                    suppressAutoSize: true,
                },
                { colId: 'eligible', field: 'eligible', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
            ],
            rowData: [{ pinned: 'a', eligible: 'b' }],
            autoSizeStrategy: { type: 'fitCellContents', continuous: true, skipHeader: true },
            ...options,
        });

    /** A grid whose strategy records every reason the callback is invoked with. */
    const createGridRecordingReasons = (): { api: GridApi; reasons: string[] } => {
        const reasons: string[] = [];
        const api = createGrid({
            autoSizeStrategy: {
                type: 'fitCellContents',
                continuous: true,
                skipHeader: true,
                shouldAutoSizeColumns: ({ reason }) => {
                    reasons.push(reason);
                    return true;
                },
            },
        });
        return { api, reasons };
    };

    /** A `fitGridWidth` grid over two plain columns, recording every reason its callback is invoked with. */
    const createGridFittingGridWidth = (): { api: GridApi; reasons: string[] } => {
        const reasons: string[] = [];
        const api = createGrid({
            columnDefs: [
                { colId: 'a', field: 'a' },
                { colId: 'b', field: 'b' },
            ],
            autoSizeStrategy: {
                type: 'fitGridWidth',
                continuous: true,
                shouldAutoSizeColumns: ({ reason }) => {
                    reasons.push(reason);
                    return true;
                },
            },
        });
        return { api, reasons };
    };

    const LONGER_DATA = [{ pinned: 'a much longer value', eligible: 'b much longer value' }];

    test.each(['fitCellContents', 'fitGridWidth'] as const)(
        'a server-side transaction updating several rows asks %s for a re-size once, for changed data',
        async (type) => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const rows = ['1', '2', '3'].map((id) => ({ id, pinned: 'a', eligible: 'b' }));
            const shouldAutoSizeColumns = (params: AutoSizeColumnsTriggerParams) => {
                reasons.push(params.reason);
                return true;
            };
            const api = createGrid({
                rowData: undefined,
                rowModelType: 'serverSide',
                getRowId: (params) => params.data.id,
                serverSideDatasource: { getRows: (params) => params.success({ rowData: rows, rowCount: rows.length }) },
                autoSizeStrategy:
                    type === 'fitCellContents'
                        ? { type, continuous: true, skipHeader: true, shouldAutoSizeColumns }
                        : { type, continuous: true, shouldAutoSizeColumns },
            });
            await settleOnFakeClock();
            expect(api.getDisplayedRowCount()).toBe(3);
            reasons.length = 0;

            api.applyServerSideTransaction({
                update: rows.map((row) => ({ ...row, eligible: 'b much longer value' })),
            });
            await settleOnFakeClock();

            expect(reasons).toEqual(['dataChanged']);
        }
    );

    describe('ownership', () => {
        test('`initialWidth` is not owned, so a data change re-sizes the column', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            // `setColumnWidths` is an api resize, so it widens the column without taking ownership
            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);

            api.setGridOption('rowData', LONGER_DATA);
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('`suppressAutoSize` holds a column at its starting width through a data change', async () => {
            const api = createGrid();
            // the eligible column moving is proof the pass ran; `pinned` opted out, so it did not move
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            expect(widthOf(api, 'pinned')).toBe(START_WIDTH);
        });

        test('a header drag resize takes ownership, and survives a later data change', async () => {
            const api = createGrid({
                columnDefs: [
                    {
                        colId: 'dragged',
                        field: 'dragged',
                        initialWidth: START_WIDTH,
                        minWidth: MEASURED_WIDTH,
                        resizable: true,
                    },
                    { colId: 'eligible', field: 'eligible', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                ],
            });
            await expectWidth(api, 'dragged', MEASURED_WIDTH);

            const eResize = document.querySelector('[col-id="dragged"] .ag-header-cell-resize');
            expect(eResize).not.toBeNull();

            const dispatcher = new DragEventDispatcher('mouse', null, false);
            await dispatcher.startDrag(eResize!, 100, 10);
            await dispatcher.movePointer(eResize!, 200, 10);
            await dispatcher.finishDrag();

            const draggedWidth = widthOf(api, 'dragged');
            expect(draggedWidth).toBeGreaterThan(MEASURED_WIDTH);

            // widen `eligible` without owning it, so its return to 120 proves the follow-up pass ran
            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            api.setGridOption('rowData', [{ dragged: 'a much longer value', eligible: 'b much longer value' }]);
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            expect(widthOf(api, 'dragged')).toBe(draggedWidth);
        });

        test('a `colDef.width` is only a starting width, so the column is still re-sized', async () => {
            const api = createGrid({
                columnDefs: [{ colId: 'eligible', field: 'eligible', width: START_WIDTH, minWidth: MEASURED_WIDTH }],
            });

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('a reused definition with an updated `width` is still re-sized', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.setGridOption('columnDefs', [
                { colId: 'pinned', field: 'pinned', minWidth: MEASURED_WIDTH, suppressAutoSize: true },
                { colId: 'eligible', field: 'eligible', width: 280, minWidth: MEASURED_WIDTH },
            ]);
            api.setGridOption('rowData', LONGER_DATA);

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('a user resize survives a column-definition update', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            const eResize = document.querySelector('[col-id="eligible"] .ag-header-cell-resize');
            const dispatcher = new DragEventDispatcher('mouse', null, false);
            await dispatcher.startDrag(eResize!, 100, 10);
            await dispatcher.movePointer(eResize!, 220, 10);
            await dispatcher.finishDrag();

            const draggedWidth = widthOf(api, 'eligible');
            expect(draggedWidth).toBeGreaterThan(MEASURED_WIDTH);

            api.setGridOption('columnDefs', [
                { colId: 'pinned', field: 'pinned', minWidth: MEASURED_WIDTH, suppressAutoSize: true },
                { colId: 'eligible', field: 'eligible', minWidth: MEASURED_WIDTH },
            ]);
            api.setGridOption('rowData', LONGER_DATA);
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));

            expect(widthOf(api, 'eligible')).toBe(draggedWidth);
        });

        test('`applyColumnState` with an explicit width takes ownership', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.applyColumnState({ state: [{ colId: 'eligible', width: 260 }] });
            await waitFor(() => expect(widthOf(api, 'eligible')).toBe(260));

            api.setGridOption('rowData', LONGER_DATA);
            // nothing is eligible any more, so wait on the callback-free path settling and assert it held
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));
            expect(widthOf(api, 'eligible')).toBe(260);
        });

        test('a state width below the column minimum is ignored and does not take ownership', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.applyColumnState({ state: [{ colId: 'eligible', width: 10 }] });
            api.setGridOption('rowData', LONGER_DATA);

            // the invalid width was dropped, so the column is still eligible and still measures to 120
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('resetting column state restores ownership from the colDef', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.applyColumnState({ state: [{ colId: 'eligible', width: 260 }] });
            await waitFor(() => expect(widthOf(api, 'eligible')).toBe(260));

            api.resetColumnState();
            api.setGridOption('rowData', LONGER_DATA);

            // the colDef declares `initialWidth`, so the column is eligible again
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
            expect(widthOf(api, 'pinned')).toBe(START_WIDTH);
        });

        test('resetting column state leaves the group column fitting its contents, its width only a start', async () => {
            const api = gridsManager.createGrid(
                'myGrid',
                {
                    columnDefs: [
                        { colId: 'country', field: 'country', rowGroup: true, hide: true },
                        { colId: 'eligible', field: 'eligible', width: START_WIDTH, minWidth: MEASURED_WIDTH },
                    ],
                    autoGroupColumnDef: { width: START_WIDTH, minWidth: MEASURED_WIDTH },
                    rowData: [{ country: 'x', eligible: 'b' }],
                    autoSizeStrategy: { type: 'fitCellContents', continuous: true, skipHeader: true },
                },
                { modules: [RowGroupingModule] }
            );
            await expectWidth(api, 'ag-Grid-AutoColumn', MEASURED_WIDTH);

            api.resetColumnState();

            await expectWidth(api, 'ag-Grid-AutoColumn', MEASURED_WIDTH);
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        const createGroupedGrid = (): GridApi =>
            gridsManager.createGrid(
                'myGrid',
                {
                    columnDefs: [
                        { colId: 'country', field: 'country', rowGroup: true, hide: true },
                        { colId: 'eligible', field: 'eligible', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                    ],
                    autoGroupColumnDef: { minWidth: MEASURED_WIDTH },
                    rowData: [{ country: 'x', eligible: 'b' }],
                    autoSizeStrategy: { type: 'fitCellContents', continuous: true, skipHeader: true },
                },
                { modules: [RowGroupingModule] }
            );
        const NEW_GROUPED_DATA = [{ country: 'a much longer country', eligible: 'b much longer value' }];

        test.each([
            [
                'autoGroupColumnDef',
                (api: GridApi) =>
                    api.setGridOption('autoGroupColumnDef', { minWidth: MEASURED_WIDTH, width: START_WIDTH }),
            ],
            ['defaultColDef', (api: GridApi) => api.setGridOption('defaultColDef', { width: START_WIDTH })],
        ])('a width a new `%s` gives the group column is only a starting width', async (_option, setWidth) => {
            const api = createGroupedGrid();
            await expectWidth(api, 'ag-Grid-AutoColumn', MEASURED_WIDTH);

            setWidth(api);
            expect(widthOf(api, 'ag-Grid-AutoColumn')).toBe(START_WIDTH);
            api.setGridOption('rowData', NEW_GROUPED_DATA);

            await expectWidth(api, 'ag-Grid-AutoColumn', MEASURED_WIDTH);
        });

        test('a width the inferred data type gives through its column types is only a starting width', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'eligible', field: 'eligible', minWidth: MEASURED_WIDTH }],
                columnTypes: { wide: { width: START_WIDTH } },
                dataTypeDefinitions: {
                    wideText: {
                        baseDataType: 'text',
                        extendsDataType: 'text',
                        columnTypes: ['wide'],
                        dataTypeMatcher: (value) => typeof value === 'string',
                    },
                },
                autoSizeStrategy: { type: 'fitCellContents', continuous: true, skipHeader: true },
            });

            api.setGridOption('rowData', [{ eligible: 'b' }]);
            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('a group column the user sized stays theirs at the width a new `autoGroupColumnDef` gives it', async () => {
            const api = createGroupedGrid();
            await expectWidth(api, 'ag-Grid-AutoColumn', MEASURED_WIDTH);

            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', width: 260 }] });
            api.setGridOption('autoGroupColumnDef', { minWidth: MEASURED_WIDTH, width: START_WIDTH });
            // widen `eligible` without owning it, so its return to 120 proves the follow-up pass ran
            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            api.setGridOption('rowData', NEW_GROUPED_DATA);
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            expect(widthOf(api, 'ag-Grid-AutoColumn')).toBe(START_WIDTH);
        });
    });

    describe('triggers', () => {
        test('data replacement re-sizes eligible columns', async () => {
            const api = createGrid({ rowData: [] });
            api.setGridOption('rowData', [{ pinned: 'a', eligible: 'b' }]);

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('a transaction update re-sizes eligible columns', async () => {
            const api = createGrid({ rowData: [] });
            api.applyTransaction({ add: [{ pinned: 'a', eligible: 'b' }] });

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('`rowNode.setData` re-sizes eligible columns', async () => {
            const api = createGrid();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            api.getDisplayedRowAtIndex(0)!.setData({ pinned: 'x', eligible: 'a much longer value' });

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test.each(['a transaction', 'row data by id'] as const)(
            'an update through %s re-runs a width-distribution strategy, which its model refresh does not report',
            async (via) => {
                vi.useFakeTimers();
                const reasons: string[] = [];
                const api = createGrid({
                    columnDefs: [
                        { colId: 'a', field: 'a' },
                        { colId: 'b', field: 'b' },
                    ],
                    rowData: [{ id: '1', a: 'x', b: 'y' }],
                    getRowId: (params) => params.data.id,
                    autoSizeStrategy: {
                        type: 'fitGridWidth',
                        continuous: true,
                        shouldAutoSizeColumns: ({ reason }) => {
                            reasons.push(reason);
                            return true;
                        },
                    },
                });
                await settleOnFakeClock();
                reasons.length = 0;

                if (via === 'a transaction') {
                    api.applyTransaction({ update: [{ id: '1', a: 'xx', b: 'yy' }] });
                } else {
                    api.setGridOption('rowData', [{ id: '1', a: 'xx', b: 'yy' }]);
                }
                await flushScheduledResize();

                expect(reasons).toEqual(['dataChanged']);
            }
        );

        test('sorting is a data change for the content strategy, which re-measures what is rendered', async () => {
            const { api, reasons } = createGridRecordingReasons();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
            reasons.length = 0;

            api.applyColumnState({ state: [{ colId: 'eligible', sort: 'asc' }] });

            await waitFor(() => expect(reasons).toContain('dataChanged'));
        });

        test('sorting alone is not a data change for the width-distribution strategies', async () => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const api = createGrid({
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                autoSizeStrategy: {
                    type: 'fitGridWidth',
                    continuous: true,
                    shouldAutoSizeColumns: ({ reason }) => {
                        reasons.push(reason);
                        return true;
                    },
                },
            });
            // startup schedules an initial pass of its own; let it land before clearing, or it turns up
            // afterwards and looks like a re-size the statement under test caused
            await settleOnFakeClock();
            expect(reasons.length).toBeGreaterThan(0);
            reasons.length = 0;

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await flushScheduledResize();

            // applying the sort re-creates the displayed columns, so `columnsChanged` is the frame sampled.
            // `dataChanged` outranks it, so a sort that had scheduled one would be reported in its place.
            expect(reasons).toContain('columnsChanged');
            // re-ordering rows changes neither the column set nor the width to share out
            expect(reasons).not.toContain('dataChanged');
        });

        test('a displayed-column change is reported as a column change', async () => {
            const { api, reasons } = createGridRecordingReasons();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
            reasons.length = 0;

            api.setColumnsVisible(['pinned'], false);
            await waitFor(() => expect(reasons).toContain('columnsChanged'));
        });

        test('multiple triggers in one frame coalesce into a single evaluation', async () => {
            const { api, reasons } = createGridRecordingReasons();
            await expectWidth(api, 'eligible', MEASURED_WIDTH);
            reasons.length = 0;

            api.setGridOption('rowData', [{ pinned: 'a', eligible: 'b' }]);
            api.setGridOption('rowData', [{ pinned: 'c', eligible: 'd' }]);
            api.setGridOption('rowData', [{ pinned: 'e', eligible: 'f' }]);

            await waitFor(() => expect(reasons.length).toBeGreaterThan(0));
            expect(reasons).toEqual(['dataChanged']);
        });

        /**
         * A real scroll is not drivable in happy-dom — there is no laid-out body viewport to scroll — so
         * the debounce is driven through the `viewportChanged` event the row renderer would dispatch as
         * new rows come into view, which is what makes a scroll re-size at all.
         */
        test('a stream of viewport triggers re-sizes once, after the triggers stop', async () => {
            vi.useFakeTimers();
            const { api, reasons } = createGridRecordingReasons();
            await settleOnFakeClock();
            expect(widthOf(api, 'eligible')).toBe(MEASURED_WIDTH);
            reasons.length = 0;

            // a scroll's worth of triggers, each arriving inside the 150ms debounce window of the last
            for (let firstRow = 0; firstRow < 5; firstRow++) {
                dispatchGridEvent(api, { type: 'viewportChanged', firstRow, lastRow: firstRow + 10 });
                await insideDebounceWindow();
            }

            // 200ms of triggers so far, and every one of them still postponed
            expect(reasons).toEqual([]);

            await pastDebounceWindow();
            expect(reasons).toEqual(['viewportChanged']);
        });

        test('a viewport trigger is ignored when no callback opts into it', async () => {
            vi.useFakeTimers();
            const api = createGrid();
            await settleOnFakeClock();
            expect(widthOf(api, 'eligible')).toBe(MEASURED_WIDTH);

            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            dispatchGridEvent(api, { type: 'viewportChanged', firstRow: 0, lastRow: 10 });
            await pastDebounceWindow();

            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);
        });

        /** A data change must still be sized within the frame, rather than held back by the debounce. */
        test('a data change is not held back by the debounce', async () => {
            vi.useFakeTimers();
            const { api, reasons } = createGridRecordingReasons();
            await settleOnFakeClock();
            expect(widthOf(api, 'eligible')).toBe(MEASURED_WIDTH);
            reasons.length = 0;

            api.setGridOption('rowData', LONGER_DATA);
            // sampled well inside the debounce window, so a data change caught by it would be missed here
            await flushScheduledResize();

            expect(reasons).toContain('dataChanged');
        });

        /**
         * A resize drag streams `gridSizeChanged` the way a scroll streams viewport changes, so it settles
         * on the same debounce — for the width-distribution strategies too, which is where the widths visibly
         * chase the drag.
         */
        test('a stream of grid-size triggers re-sizes once, after the triggers stop', async () => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const api = createGrid({
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                autoSizeStrategy: {
                    type: 'fitGridWidth',
                    continuous: true,
                    shouldAutoSizeColumns: ({ reason }) => {
                        reasons.push(reason);
                        return true;
                    },
                },
            });
            await settleOnFakeClock();
            expect(reasons.length).toBeGreaterThan(0);
            reasons.length = 0;

            for (let i = 0; i < 5; i++) {
                dispatchGridEvent(api, { type: 'gridSizeChanged', clientWidth: 400 + i, clientHeight: 300 });
                await insideDebounceWindow();
            }

            expect(reasons).toEqual([]);

            await pastDebounceWindow();
            expect(reasons).toEqual(['gridSizeChanged']);
        });

        test('a page change re-sizes eligible columns', async () => {
            const api = createGrid({
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: [1, 2],
                rowData: [
                    { pinned: 'a', eligible: 'b' },
                    { pinned: 'c', eligible: 'd' },
                ],
            });
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            api.paginationGoToNextPage();

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('a page-size change re-sizes eligible columns', async () => {
            const api = createGrid({
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: [1, 2],
                rowData: [
                    { pinned: 'a', eligible: 'b' },
                    { pinned: 'c', eligible: 'd' },
                ],
            });
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            api.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            api.setGridOption('paginationPageSize', 2);

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });

        test('a page change re-sizes once, as a data change', async () => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const api = createGrid({
                pagination: true,
                paginationPageSize: 1,
                paginationPageSizeSelector: [1, 2],
                rowData: [
                    { pinned: 'a', eligible: 'b' },
                    { pinned: 'c', eligible: 'd' },
                ],
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    skipHeader: true,
                    shouldAutoSizeColumns: ({ reason }) => {
                        reasons.push(reason);
                        return true;
                    },
                },
            });
            await settleOnFakeClock();
            expect(widthOf(api, 'eligible')).toBe(MEASURED_WIDTH);
            reasons.length = 0;

            api.paginationGoToNextPage();

            await pastDebounceWindow();
            expect(reasons).toEqual(['dataChanged']);
        });

        /**
         * Shrinking the grid makes the columns momentarily wider than the viewport, so a horizontal
         * scrollbar appears alongside each `gridSizeChanged`. Routed straight through, that drains the
         * pending reason the debounce was holding, and the drag re-sizes once per frame instead of once.
         */
        test('a shrink gesture re-sizes once, like a widen gesture', async () => {
            vi.useFakeTimers();
            const { api, reasons } = createGridFittingGridWidth();
            await settleOnFakeClock();
            expect(reasons.length).toBeGreaterThan(0);
            reasons.length = 0;

            for (let i = 0; i < 5; i++) {
                dispatchGridEvent(api, { type: 'gridSizeChanged', clientWidth: 400 - i * 20, clientHeight: 300 });
                dispatchGridEvent(api, { type: 'scrollVisibilityChanged' });
                await insideDebounceWindow();
            }

            await pastDebounceWindow();
            expect(reasons).toEqual(['gridSizeChanged']);
            await flushScheduledResize();
            expect(reasons).toEqual(['gridSizeChanged']);
        });

        /**
         * Outside a resize gesture, a scrollbar appearing is the only signal a row transaction gave the
         * width-distribution strategies, so it must not wait out the debounce.
         */
        test('a scrollbar change outside a gesture is not held back by the debounce', async () => {
            vi.useFakeTimers();
            const { api, reasons } = createGridFittingGridWidth();
            await settleOnFakeClock();
            expect(reasons.length).toBeGreaterThan(0);
            reasons.length = 0;

            dispatchGridEvent(api, { type: 'scrollVisibilityChanged' });
            // sampled well inside the debounce window, so a re-size caught by it would be missed here
            await flushScheduledResize();

            expect(reasons).toEqual(['gridSizeChanged']);
        });

        test('the strategy stays one-shot when `continuous` is omitted', async () => {
            vi.useFakeTimers();
            const api = createGrid({
                autoSizeStrategy: { type: 'fitCellContents', skipHeader: true },
            });
            // the one-shot pass runs on first data render and, by design, ignores ownership
            await settleOnFakeClock();
            expect(widthOf(api, 'eligible')).toBe(MEASURED_WIDTH);

            api.applyColumnState({ state: [{ colId: 'eligible', width: START_WIDTH }] });
            api.setGridOption('rowData', LONGER_DATA);
            await flushScheduledResize();
            expect(api.getDisplayedRowCount()).toBe(1);

            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);
        });
    });

    describe('all strategy types', () => {
        test('`fitProvidedWidth` re-distributes the provided width on a data change', async () => {
            const api = createGrid({
                columnDefs: [
                    { colId: 'pinnedWidth', field: 'pinnedWidth', width: 200, suppressSizeToFit: true },
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                autoSizeStrategy: { type: 'fitProvidedWidth', width: 800, continuous: true },
            });
            await waitFor(() => expect(widthOf(api, 'a') + widthOf(api, 'b')).toBe(600));

            // the opted-out column is held out of the distribution and stays where the colDef put it
            expect(widthOf(api, 'pinnedWidth')).toBe(200);

            api.setColumnWidths([
                { key: 'a', newWidth: 100 },
                { key: 'b', newWidth: 100 },
            ]);
            api.setGridOption('rowData', [{ pinnedWidth: 'x', a: 'y', b: 'z' }]);

            await waitFor(() => expect(widthOf(api, 'a') + widthOf(api, 'b')).toBe(600));
            expect(widthOf(api, 'pinnedWidth')).toBe(200);
        });

        test('`fitGridWidth` re-runs on a data change and holds opted-out columns fixed', async () => {
            const api = createGrid({
                columnDefs: [
                    { colId: 'pinnedWidth', field: 'pinnedWidth', width: 200, suppressSizeToFit: true },
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                autoSizeStrategy: { type: 'fitGridWidth', continuous: true },
            });
            await waitFor(() => expect(widthOf(api, 'a')).not.toBe(200));

            const distributed = widthOf(api, 'a') + widthOf(api, 'b');
            expect(widthOf(api, 'pinnedWidth')).toBe(200);

            api.setColumnWidths([
                { key: 'a', newWidth: 50 },
                { key: 'b', newWidth: 50 },
            ]);
            api.setGridOption('rowData', [{ pinnedWidth: 'x', a: 'y', b: 'z' }]);

            await waitFor(() => expect(widthOf(api, 'a') + widthOf(api, 'b')).toBe(distributed));
            expect(widthOf(api, 'pinnedWidth')).toBe(200);
        });

        /**
         * A real horizontal scroll is not drivable in happy-dom — there is no laid-out body viewport to
         * scroll — so this covers the registration instead: `virtualColumnsChanged` and `viewportChanged` do
         * fire during startup and on a column change, and would be reported here if the width-distribution
         * strategies had been wired to them. The scroll itself is covered by the docs e2e suite.
         */
        test('the width-distribution strategies never report a viewport change', async () => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const api = createGrid({
                columnDefs: [
                    { colId: 'a', field: 'a' },
                    { colId: 'b', field: 'b' },
                ],
                autoSizeStrategy: {
                    type: 'fitGridWidth',
                    continuous: true,
                    shouldAutoSizeColumns: ({ reason }) => {
                        reasons.push(reason);
                        return true;
                    },
                },
            });
            // startup schedules an initial pass of its own; let it land before clearing, or it turns up
            // afterwards and looks like a re-size the statement under test caused
            await settleOnFakeClock();
            expect(reasons.length).toBeGreaterThan(0);
            reasons.length = 0;

            api.setColumnsVisible(['b'], false);
            await flushScheduledResize();
            expect(reasons).toContain('columnsChanged');
            await flushScheduledResize();

            expect(reasons).not.toContain('viewportChanged');
        });
    });

    describe('shouldAutoSizeColumns callback', () => {
        test('receives the reason, the eligible columns and the api', async () => {
            const seen: AutoSizeColumnsTriggerParams[] = [];
            const api = createGrid({
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    skipHeader: true,
                    shouldAutoSizeColumns: (params) => {
                        seen.push(params);
                        return true;
                    },
                },
            });

            api.setGridOption('rowData', [{ pinned: 'a', eligible: 'b' }]);
            await waitFor(() => expect(seen.length).toBeGreaterThan(0));

            const last = seen[seen.length - 1];
            expect(last.api).toBe(api);
            // only `eligible` is a candidate — `pinned` sets `suppressAutoSize`
            expect(last.columns.map((col) => col.getColId())).toEqual(['eligible']);
            expect(['dataChanged', 'columnsChanged', 'viewportChanged', 'gridSizeChanged']).toContain(last.reason);
        });

        test.each(['fitCellContents', 'fitGridWidth'] as const)(
            'a %s grid created with rowData asks once for its first data, and once more for the next',
            async (type) => {
                vi.useFakeTimers();
                const reasons: string[] = [];
                const api = createGrid({
                    columnDefs: [
                        { colId: 'a', field: 'pinned' },
                        { colId: 'b', field: 'eligible' },
                    ],
                    autoSizeStrategy: {
                        type,
                        continuous: true,
                        shouldAutoSizeColumns: (params) => {
                            reasons.push(params.reason);
                            return true;
                        },
                    },
                });
                await settleOnFakeClock();
                const atStartup = [...reasons];

                api.setGridOption('rowData', LONGER_DATA);
                await settleOnFakeClock();

                expect({ atStartup, afterNewData: reasons }).toEqual({
                    atStartup: ['dataChanged'],
                    afterNewData: ['dataChanged', 'dataChanged'],
                });
            }
        );

        test('a fitCellContents grid created without rowData asks once for the first rows set later, and once more for the next', async () => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', field: 'pinned' },
                    { colId: 'b', field: 'eligible' },
                ],
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    shouldAutoSizeColumns: (params) => {
                        reasons.push(params.reason);
                        return true;
                    },
                },
            });
            await settleOnFakeClock();
            const beforeRows = reasons.splice(0);

            api.setGridOption('rowData', [{ pinned: 'a', eligible: 'b' }]);
            await settleOnFakeClock();
            const firstRows = reasons.splice(0);

            api.setGridOption('rowData', LONGER_DATA);
            await settleOnFakeClock();

            // the first rows are sized once; a scrollbar appearing after them is a trigger of its own
            expect({ beforeRows, firstRows, nextRows: reasons }).toEqual({
                beforeRows: ['columnsChanged'],
                firstRows: ['dataChanged', 'gridSizeChanged'],
                nextRows: ['dataChanged'],
            });
        });

        test.skip('a fitCellContents grid whose rows are all filtered out from the start is still asked on a column change', async () => {
            vi.useFakeTimers();
            const reasons: string[] = [];
            const api = gridsManager.createGrid(
                'myGrid',
                {
                    columnDefs: [
                        { colId: 'a', field: 'pinned' },
                        { colId: 'b', field: 'eligible' },
                    ],
                    rowData: [{ pinned: 'a', eligible: 'b' }],
                    quickFilterText: 'matches no row',
                    autoSizeStrategy: {
                        type: 'fitCellContents',
                        continuous: true,
                        shouldAutoSizeColumns: (params) => {
                            reasons.push(params.reason);
                            return true;
                        },
                    },
                },
                { modules: [QuickFilterModule] }
            );
            await settleOnFakeClock();
            const displayedRowsBefore = api.getDisplayedRowCount();
            reasons.length = 0;

            api.setColumnsVisible(['a'], false);
            await settleOnFakeClock();

            // hiding a column re-runs the quick filter, so the rows' refresh is the reason reported
            expect({ displayedRowsBefore, afterColumnChange: reasons }).toEqual({
                displayedRowsBefore: 0,
                afterColumnChange: ['dataChanged'],
            });
        });

        test('returning false suppresses the resize', async () => {
            let calls = 0;
            const api = createGrid({
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    skipHeader: true,
                    shouldAutoSizeColumns: () => {
                        calls++;
                        return false;
                    },
                },
            });

            api.setGridOption('rowData', LONGER_DATA);
            await waitFor(() => expect(calls).toBeGreaterThan(0));

            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);
        });

        test('a throwing callback does not leave the service locked', async () => {
            let shouldThrow = true;
            const api = createGrid({
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    skipHeader: true,
                    shouldAutoSizeColumns: () => {
                        if (shouldThrow) {
                            throw new Error('callback failed');
                        }
                        return true;
                    },
                },
            });

            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));
            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);

            shouldThrow = false;
            api.setGridOption('rowData', LONGER_DATA);

            await expectWidth(api, 'eligible', MEASURED_WIDTH);
        });
    });

    describe('exclusions', () => {
        test('`suppressAutoSize` columns are left alone', async () => {
            const api = createGrid({
                columnDefs: [
                    {
                        colId: 'suppressed',
                        field: 'suppressed',
                        initialWidth: START_WIDTH,
                        minWidth: MEASURED_WIDTH,
                        suppressAutoSize: true,
                    },
                    { colId: 'eligible', field: 'eligible', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                ],
            });
            await expectWidth(api, 'eligible', MEASURED_WIDTH);

            expect(widthOf(api, 'suppressed')).toBe(START_WIDTH);
        });

        // `colDef.flex` alongside `autoSizeStrategy` is a validated conflict (warning #318), so flex is
        // applied through column state — the one route that legally produces a flexing column here.
        test('flex columns are excluded from the candidate set', async () => {
            const seen: string[][] = [];
            const api = createGrid({
                columnDefs: [
                    { colId: 'flexed', field: 'flexed', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                    { colId: 'eligible', field: 'eligible', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                ],
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    skipHeader: true,
                    shouldAutoSizeColumns: ({ columns }) => {
                        seen.push(columns.map((col) => col.getColId()));
                        return true;
                    },
                },
            });
            await waitFor(() => expect(widthOf(api, 'flexed')).toBe(MEASURED_WIDTH));

            api.applyColumnState({ state: [{ colId: 'flexed', flex: 1 }] });
            await waitFor(() => expect(api.getColumn('flexed')!.getFlex()).toBe(1));
            seen.length = 0;

            api.setGridOption('rowData', [{ flexed: 'a', eligible: 'b' }]);
            await waitFor(() => expect(seen.length).toBeGreaterThan(0));

            expect(seen[seen.length - 1]).toEqual(['eligible']);
        });

        test('a re-size that finds the grid with no width runs again once it has one', async () => {
            const gridWidth = mockGridLayout.gridWidth;
            mockGridLayout.gridWidth = 0;
            vi.useFakeTimers();
            try {
                const api = createGrid({
                    columnDefs: [
                        { colId: 'eligible', field: 'eligible', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                    ],
                });
                api.setGridOption('rowData', [{ eligible: 'a' }]);
                await flushScheduledResize();
                expect(widthOf(api, 'eligible')).toBe(START_WIDTH);

                // the grid is shown before the retries run out
                mockGridLayout.gridWidth = 1000;
                await settleOnFakeClock();
                expect(widthOf(api, 'eligible')).toBe(MEASURED_WIDTH);
            } finally {
                mockGridLayout.gridWidth = gridWidth;
            }
        });

        test('`colIds` restricts sizing to the listed columns', async () => {
            const api = createGrid({
                columnDefs: [
                    { colId: 'listed', field: 'listed', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                    { colId: 'unlisted', field: 'unlisted', initialWidth: START_WIDTH, minWidth: MEASURED_WIDTH },
                ],
                autoSizeStrategy: {
                    type: 'fitCellContents',
                    continuous: true,
                    skipHeader: true,
                    colIds: ['listed'],
                },
            });

            api.setGridOption('rowData', [{ listed: 'a', unlisted: 'b' }]);
            await expectWidth(api, 'listed', MEASURED_WIDTH);

            expect(widthOf(api, 'unlisted')).toBe(START_WIDTH);
        });

        test('`suppressSizeToFit` columns are excluded from the width-distribution strategies', async () => {
            const seen: string[][] = [];
            const api = createGrid({
                columnDefs: [
                    { colId: 'pinnedWidth', field: 'pinnedWidth', suppressSizeToFit: true },
                    { colId: 'eligible', field: 'eligible' },
                ],
                autoSizeStrategy: {
                    type: 'fitProvidedWidth',
                    width: 800,
                    continuous: true,
                    shouldAutoSizeColumns: ({ columns }) => {
                        seen.push(columns.map((col) => col.getColId()));
                        return true;
                    },
                },
            });

            api.setGridOption('rowData', [{ pinnedWidth: 'a', eligible: 'b' }]);
            await waitFor(() => expect(seen.length).toBeGreaterThan(0));

            expect(seen[seen.length - 1]).toEqual(['eligible']);
        });

        test('an empty grid is safe and leaves widths untouched', async () => {
            const api = createGrid({ rowData: [] });
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(0));

            expect(widthOf(api, 'pinned')).toBe(START_WIDTH);
            expect(widthOf(api, 'eligible')).toBe(START_WIDTH);
        });
    });

    describe('aligned grids', () => {
        /**
         * Two bidirectionally aligned grids, each continuously auto-sizing its own columns. A resize in
         * either grid is propagated to the other as an `alignedGridChanged` resize.
         */
        const createAlignedGrids = (grid2Eligible: ColDef = {}): { api1: GridApi; api2: GridApi } => {
            const options = (eligible: ColDef = {}): GridOptions => ({
                columnDefs: [
                    {
                        colId: 'pinned',
                        field: 'pinned',
                        width: START_WIDTH,
                        minWidth: MEASURED_WIDTH,
                        suppressAutoSize: true,
                    },
                    {
                        colId: 'eligible',
                        field: 'eligible',
                        initialWidth: START_WIDTH,
                        minWidth: MEASURED_WIDTH,
                        resizable: true,
                        ...eligible,
                    },
                ],
                rowData: [{ pinned: 'a', eligible: 'b' }],
                autoSizeStrategy: { type: 'fitCellContents', continuous: true, skipHeader: true },
            });
            const api1 = gridsManager.createGrid('grid1', options());
            const api2 = gridsManager.createGrid('grid2', options(grid2Eligible));
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);
            return { api1, api2 };
        };

        test('a user resize in one grid takes ownership in both', async () => {
            const { api1, api2 } = createAlignedGrids();
            await expectWidth(api1, 'eligible', MEASURED_WIDTH);
            await expectWidth(api2, 'eligible', MEASURED_WIDTH);

            const eResize = document.querySelector('#grid2 [col-id="eligible"] .ag-header-cell-resize');
            expect(eResize).not.toBeNull();

            const dispatcher = new DragEventDispatcher('mouse', null, false);
            await dispatcher.startDrag(eResize!, 100, 10);
            await dispatcher.movePointer(eResize!, 220, 10);
            await dispatcher.finishDrag();

            const draggedWidth = widthOf(api2, 'eligible');
            expect(draggedWidth).toBeGreaterThan(MEASURED_WIDTH);
            expect(widthOf(api1, 'eligible')).toBe(draggedWidth);

            // the propagated resize is owned in grid1 too, so its own continuous pass must not undo it —
            // nor, through the resize grid1 would fire back, the resize the user made in grid2
            api1.setGridOption('rowData', LONGER_DATA);
            api2.setGridOption('rowData', LONGER_DATA);
            // eslint-disable-next-line no-restricted-syntax -- the drag runs on the real clock, so this samples past the continuous-resize frame on it; the assertions after it are negative
            await asyncSetTimeout(50);

            expect(widthOf(api2, 'eligible')).toBe(draggedWidth);
            expect(widthOf(api1, 'eligible')).toBe(draggedWidth);
        });

        test('an api resize propagated between the grids leaves both columns eligible', async () => {
            const { api1, api2 } = createAlignedGrids();
            await expectWidth(api1, 'eligible', MEASURED_WIDTH);
            await expectWidth(api2, 'eligible', MEASURED_WIDTH);

            api1.setColumnWidths([{ key: 'eligible', newWidth: START_WIDTH }]);
            await expectWidth(api2, 'eligible', START_WIDTH);

            api1.setGridOption('rowData', LONGER_DATA);
            api2.setGridOption('rowData', LONGER_DATA);

            await expectWidth(api1, 'eligible', MEASURED_WIDTH);
            await expectWidth(api2, 'eligible', MEASURED_WIDTH);
        });

        test("a width past this grid's maxWidth lands on it, owned as in the other grid", async () => {
            vi.useFakeTimers();
            const { api1, api2 } = createAlignedGrids({ maxWidth: 250 });
            await settleOnFakeClock();
            expect(widthOf(api1, 'eligible')).toBe(MEASURED_WIDTH);
            expect(widthOf(api2, 'eligible')).toBe(MEASURED_WIDTH);

            // an explicit state width takes ownership in grid1, so ownership is there to be propagated
            api1.applyColumnState({ state: [{ colId: 'eligible', width: 400 }] });
            await flushScheduledResize();
            expect(widthOf(api1, 'eligible')).toBe(400);
            expect(widthOf(api2, 'eligible')).toBe(250);

            // owned in both, so neither continuous pass sizes it back to what it measures
            api1.setGridOption('rowData', LONGER_DATA);
            api2.setGridOption('rowData', LONGER_DATA);
            await flushScheduledResize();

            expect(widthOf(api1, 'eligible')).toBe(400);
            expect(widthOf(api2, 'eligible')).toBe(250);
        });
    });
});
