import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { test } from 'vitest';

import type { Column, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { AggregationModule, AllEnterpriseModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

/**
 * Event coverage for every public entry point of the cols services (rowGroup / pivot / value).
 * Locks the redesign's invariant: each logical mutation dispatches its grid `columnXChanged` event
 * exactly once (a batch of changes collapses to one), with the changed columns as payload; and the
 * per-column event fires on the affected column before the call returns.
 */
describe('Cols service events', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, PivotModule, AggregationModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const baseOptions = (): GridOptions => ({
        columnDefs: [
            { colId: 'a', field: 'a', enableRowGroup: true, enableValue: true, enablePivot: true },
            { colId: 'b', field: 'b', enableRowGroup: true, enableValue: true, enablePivot: true },
            { colId: 'c', field: 'c', enableRowGroup: true, enableValue: true, enablePivot: true },
            { colId: 'd', field: 'd' },
        ],
        rowData: [{ a: 'x', b: 'p', c: 1, d: 2 }],
    });

    /** Subscribe to a grid event, returning the captured events array. */
    function capture(api: GridApi, eventName: any): any[] {
        const events: any[] = [];
        api.addEventListener(eventName, (e: any) => events.push(e));
        return events;
    }

    /** Listens to the deprecated `columnEverythingChanged`, asserting the deprecation #306 that listening logs. */
    function captureEverythingChanged(api: GridApi): any[] {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const events = capture(api, 'columnEverythingChanged');
            expect(warnSpy).toHaveBeenCalledWith(
                'AG Grid: warning #306',
                expect.stringContaining('`columnEverythingChanged` is deprecated'),
                expect.any(String)
            );
            return events;
        } finally {
            warnSpy.mockRestore();
        }
    }

    const ids = (cols: Column[] | null | undefined): string[] => (cols ?? []).map((c) => c.getColId());

    describe('rowGroup', () => {
        test('setRowGroupColumns fires columnRowGroupChanged once with the new cols', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a', 'b']);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('setRowGroupColumns with the identical set fires no event (no spurious refresh/dispatch)', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.setRowGroupColumns(['a', 'b']); // identical membership + order → no-op
            await asyncSetTimeout(0);

            expect(events.length).toBe(0);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('a columnDefs update keeping the grouping raises no columnRowGroupChanged', async () => {
            const defs = () => [
                { colId: 'a', field: 'a', rowGroup: true },
                { colId: 'b', field: 'b', rowGroup: true },
                { colId: 'c', field: 'c' },
            ];
            const api = gridsManager.createGrid('g', { columnDefs: defs(), rowData: [{ a: 'x', b: 'p', c: 1 }] });
            await asyncSetTimeout(0);
            const before = api.getRowGroupColumns();
            const events = capture(api, 'columnRowGroupChanged');

            api.setGridOption('columnDefs', defs());
            await asyncSetTimeout(0);
            expect(ids(before)).toEqual(['a', 'b']);
            expect(events.length).toBe(0);
        });

        test('a columnDefs update keeping the grouping changes no row group column and raises no columnRowGroupChanged', async () => {
            const defs = () => [
                { colId: 'a', field: 'a', rowGroup: true },
                { colId: 'b', field: 'b', rowGroup: true },
                { colId: 'c', field: 'c' },
            ];
            const api = gridsManager.createGrid('g', { columnDefs: defs(), rowData: [{ a: 'x', b: 'p', c: 1 }] });
            await asyncSetTimeout(0);
            const before = api.getRowGroupColumns();
            const events = capture(api, 'columnRowGroupChanged');

            api.setGridOption('columnDefs', defs());
            await asyncSetTimeout(0);

            expect({ now: ids(api.getRowGroupColumns()), before: ids(before), events: events.length }).toEqual({
                now: ['a', 'b'],
                before: ['a', 'b'],
                events: 0,
            });
        });

        test('removing a hierarchy column not grouped from the row groups groups none of its levels', () => {
            const api = gridsManager.createGrid(
                'g',
                {
                    columnDefs: [
                        { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                        { field: 'c' },
                    ],
                    rowData: [{ date: '2008-08-24', c: 1 }],
                },
                { modules: [AllEnterpriseModule] }
            );

            api.removeRowGroupColumns(['date']);
            const afterRemove = ids(api.getRowGroupColumns());
            api.applyColumnState({ state: [{ colId: 'date', rowGroup: false }] });

            expect({ afterRemove, afterState: ids(api.getRowGroupColumns()) }).toEqual({
                afterRemove: [],
                afterState: [],
            });
        });

        test('addRowGroupColumns then removeRowGroupColumns fire one event each', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.addRowGroupColumns(['a']);
            await asyncSetTimeout(0);
            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toContain('a');

            api.removeRowGroupColumns(['a']);
            await asyncSetTimeout(0);
            expect(events.length).toBe(2);
            expect(ids(events[1].columns)).toContain('a');
            expect(api.getRowGroupColumns().length).toBe(0);
        });

        test('removeRowGroupColumns reports the removed columns and those they shift up, in grouping order', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setRowGroupColumns(['a', 'b', 'c']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.removeRowGroupColumns(['b', 'a']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a', 'b', 'c']);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['c']);
        });

        test('addRowGroupColumns reports only the columns it groups, as setRowGroupColumns does', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setRowGroupColumns(['a']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.addRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['b']);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('moveRowGroupColumn fires columnRowGroupChanged once, reporting the moved column', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.moveRowGroupColumn(0, 1);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a']);
            expect(events[0].column?.getColId()).toBe('a');
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['b', 'a']);
        });

        test('the per-column columnRowGroupChanged event fires on the affected column before the call returns', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const colA = api.getColumn('a')!;
            const colEvents: any[] = [];
            colA.addEventListener('columnRowGroupChanged', (e: any) => colEvents.push(e));

            api.addRowGroupColumns(['a']);

            // column events are synchronous, unlike the grid event: assert before any tick
            expect(colEvents.length).toBe(1);
        });
    });

    describe('value', () => {
        test('setValueColumns fires columnValueChanged once', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const events = capture(api, 'columnValueChanged');

            api.setValueColumns(['a', 'b']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a', 'b']);
            expect(api.getValueColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('setColumnAggFunc activates a value col and fires columnValueChanged once', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const events = capture(api, 'columnValueChanged');

            api.setColumnAggFunc('c', 'sum');
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['c']);
            expect(api.getColumn('c')!.getAggFunc()).toBe('sum');
        });

        test('addValueColumns reports only the columns it adds', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setValueColumns(['a']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnValueChanged');

            api.addValueColumns(['a', 'b']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['b']);
            expect(api.getValueColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('setColumnAggFunc removing a value col reports it and the value cols it shifts up, as removeValueColumns does', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setValueColumns(['a', 'b', 'c']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnValueChanged');

            api.setColumnAggFunc('a', null);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a', 'b', 'c']);
            expect(api.getValueColumns().map((c) => c.getColId())).toEqual(['b', 'c']);
        });
    });

    describe('pivot', () => {
        test('setPivotColumns fires columnPivotChanged once', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const events = capture(api, 'columnPivotChanged');

            api.setPivotColumns(['a', 'b']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a', 'b']);
            expect(api.getPivotColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('removePivotColumns reports the removed columns and those they shift up, in pivot order', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setPivotColumns(['a', 'b', 'c']);
            await asyncSetTimeout(0);
            const events = capture(api, 'columnPivotChanged');

            api.removePivotColumns(['c', 'a']);
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns)).toEqual(['a', 'b', 'c']);
            expect(api.getPivotColumns().map((c) => c.getColId())).toEqual(['b']);
        });
    });

    describe('applyColumnState (batched diff dispatch)', () => {
        test('a multi-col rowGroup change collapses to one columnRowGroupChanged', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const events = capture(api, 'columnRowGroupChanged');

            api.applyColumnState({
                state: [
                    { colId: 'a', rowGroupIndex: 0 },
                    { colId: 'b', rowGroupIndex: 1 },
                ],
            });
            await asyncSetTimeout(0);

            expect(events.length).toBe(1);
            expect(ids(events[0].columns).sort()).toEqual(['a', 'b']);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        });

        test('rowGroup + value + pivot changes in one applyColumnState fire one event per role', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const rowGroup = capture(api, 'columnRowGroupChanged');
            const value = capture(api, 'columnValueChanged');
            const pivot = capture(api, 'columnPivotChanged');

            api.applyColumnState({
                state: [
                    { colId: 'a', rowGroupIndex: 0 },
                    { colId: 'b', aggFunc: 'sum' },
                    { colId: 'c', pivotIndex: 0 },
                ],
            });
            await asyncSetTimeout(0);

            expect(rowGroup.length).toBe(1);
            expect(value.length).toBe(1);
            expect(pivot.length).toBe(1);
            expect(ids(rowGroup[0].columns)).toContain('a');
            expect(ids(value[0].columns)).toContain('b');
            expect(ids(pivot[0].columns)).toContain('c');
        });
    });

    // Mutating columns from within a column-change listener re-enters the flush pipeline. The guarantee we
    // verify is robustness: the change applies to state, with no hang / infinite loop / corruption. (Nested
    // event *delivery* timing is governed by the async event service, so we don't assert event counts here.)
    describe('re-entrancy (mutating inside a column-change listener)', () => {
        test('adding a value column inside a columnRowGroupChanged listener applies cleanly', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);

            let reentered = false;
            api.addEventListener('columnRowGroupChanged', () => {
                if (!reentered) {
                    reentered = true;
                    api.addValueColumns(['c']); // re-enter the pipeline mid-dispatch
                }
            });

            api.addRowGroupColumns(['a']);
            await asyncSetTimeout(0);

            expect(reentered).toBe(true);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['a']);
            expect(api.getValueColumns().map((c) => c.getColId())).toEqual(['c']);
        });

        test('moveColumn inside a columnRowGroupChanged listener reorders cleanly', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);

            let moved = false;
            api.addEventListener('columnRowGroupChanged', () => {
                if (!moved) {
                    moved = true;
                    api.moveRowGroupColumn(0, 1); // order-only (no-refresh) re-entrant change
                }
            });

            api.addRowGroupColumns(['c']);
            await asyncSetTimeout(0);

            expect(moved).toBe(true);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['b', 'a', 'c']);
        });

        test.skip('a column listener grouping by another column and setting the column definitions raises one columnEverythingChanged per call', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);
            let reentered = false;
            api.getColumn('a')!.addEventListener('columnRowGroupChanged', () => {
                if (!reentered) {
                    reentered = true;
                    api.addRowGroupColumns(['b']);
                    api.setGridOption('columnDefs', baseOptions().columnDefs);
                }
            });

            api.addRowGroupColumns(['a']);
            await asyncSetTimeout(0);

            expect(reentered).toBe(true);
            expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
            expect(everything.map((e) => e.source)).toEqual(['api', 'api', 'api']);
        });
    });

    // Legacy `columnEverythingChanged` (unused by AG Grid, kept for external listeners): a direct role
    // membership change raises it once; order-only/width changes don't; a colDef rebuild isn't doubled.
    describe('columnEverythingChanged legacy event', () => {
        test('a direct row-group membership change raises it exactly once per change (never doubled)', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);

            api.addRowGroupColumns(['a']);
            await asyncSetTimeout(0);
            expect(everything.length).toBe(1);

            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);
            expect(everything.length).toBe(2);
        });

        test('order-only and width changes do not raise it', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);

            api.moveColumns(['d'], 0);
            api.moveRowGroupColumn(0, 1);
            api.setRowGroupColumns(['a', 'b']); // pure reorder back — same set, no membership change
            api.setColumnWidths([{ key: 'd', newWidth: 123 }]);
            await asyncSetTimeout(0);
            expect(everything.length).toBe(0);
        });

        test('a colDef rebuild raises it exactly once (a staged role flush must not double it)', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);

            api.setGridOption('columnDefs', [
                { colId: 'a', field: 'a', rowGroup: true },
                { colId: 'b', field: 'b' },
            ]);
            await asyncSetTimeout(0);
            expect(everything.length).toBe(1);
        });

        // TODO: disabled due to AG-19381 - re-enable once fixed
        test.skip('a defaultColDef change in a grid grouping by a column raises it once, and one resize and one pin event for the group column and the others together', async () => {
            const api = gridsManager.createGrid('g', {
                ...baseOptions(),
                columnDefs: [
                    { colId: 'a', field: 'a', rowGroup: true },
                    { colId: 'b', field: 'b' },
                ],
            });
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);
            const resized = capture(api, 'columnResized');
            const pinned = capture(api, 'columnPinned');
            const ids = (events: { columns?: Column[] | null }[]) =>
                events.map((event) => (event.columns ?? []).map((col) => col.getColId()).sort());

            api.setGridOption('defaultColDef', { width: 150, pinned: 'left' });
            await asyncSetTimeout(0);

            expect({ everything: everything.length, resized: ids(resized), pinned: ids(pinned) }).toEqual({
                everything: 1,
                resized: [['a', 'ag-Grid-AutoColumn', 'b']],
                pinned: [['a', 'ag-Grid-AutoColumn', 'b']],
            });
            expect(api.getColumn('ag-Grid-AutoColumn')!.getActualWidth()).toBe(150);
        });

        test('a dataTypeDefinitions change in a grid grouping by a column applies the width of the column type its new data type names', async () => {
            const api = gridsManager.createGrid('g', {
                ...baseOptions(),
                columnDefs: [
                    { colId: 'a', field: 'a', rowGroup: true },
                    { colId: 'b', field: 'b' },
                ],
                columnTypes: { wide: { width: 150, pinned: 'left' } },
            });
            await asyncSetTimeout(0);

            api.setGridOption('dataTypeDefinitions', {
                text: { baseDataType: 'text', extendsDataType: 'text', columnTypes: 'wide' },
            });
            await asyncSetTimeout(0);
            expect(api.getColumn('b')!.getActualWidth()).toBe(150);
        });

        test('a hide a column listener makes during another hide raises its own in that update, and a later column move raises none', async () => {
            const api = gridsManager.createGrid('g', {
                columnDefs: ['a', 'b', 'c', 'd', 'e'].map((colId) => ({ colId, field: colId })),
                rowData: [{ a: 1, b: 2, c: 3, d: 4, e: 5 }],
            });
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);
            const order = () => api.getAllGridColumns().map((col) => col.getColId());

            // control: a move owes none on a grid without the listener
            api.moveColumns(['b'], 0);
            await asyncSetTimeout(0);
            const control = { raised: everything.length, order: order() };

            let listenerRuns = 0;
            api.getColumn('c')!.addEventListener('visibleChanged', () => {
                if (listenerRuns++ === 0) {
                    api.setColumnsVisible(['e'], false);
                }
            });

            api.setColumnsVisible(['c'], false);
            await asyncSetTimeout(0);
            const afterHide = {
                listenerRuns,
                visible: api.getAllDisplayedColumns().map((col) => col.getColId()),
                raised: everything.length,
            };

            api.moveColumns(['a'], 0);
            await asyncSetTimeout(0);

            expect({ control, afterHide, afterMove: { raised: everything.length, order: order() } }).toEqual({
                control: { raised: 0, order: ['b', 'a', 'c', 'd', 'e'] },
                afterHide: { listenerRuns: 1, visible: ['b', 'a', 'd'], raised: 2 },
                afterMove: { raised: 2, order: ['a', 'b', 'c', 'd', 'e'] },
            });
        });

        test.skip('a dataTypeDefinitions change in a grid grouping by a column raises it once, and one resize and one pin event', async () => {
            const api = gridsManager.createGrid('g', {
                ...baseOptions(),
                columnDefs: [
                    { colId: 'a', field: 'a', rowGroup: true },
                    { colId: 'b', field: 'b' },
                ],
                columnTypes: { wide: { width: 150, pinned: 'left' } },
            });
            await asyncSetTimeout(0);
            const everything = captureEverythingChanged(api);
            const resized = capture(api, 'columnResized');
            const pinned = capture(api, 'columnPinned');
            const ids = (events: { columns?: Column[] | null }[]) =>
                events.map((event) => (event.columns ?? []).map((col) => col.getColId()).sort());

            api.setGridOption('dataTypeDefinitions', {
                text: { baseDataType: 'text', extendsDataType: 'text', columnTypes: 'wide' },
            });
            await asyncSetTimeout(0);

            expect({ everything: everything.length, resized: ids(resized), pinned: ids(pinned) }).toEqual({
                everything: 1,
                resized: [['a', 'b']],
                pinned: [['a', 'b']],
            });
            expect(api.getColumn('b')!.getActualWidth()).toBe(150);
        });
    });

    // `displayedColumnsChanged` is the replacement for the legacy event: it fires for the same membership
    // changes and colDef rebuilds, so listeners migrating off `columnEverythingChanged` keep working.
    describe('displayedColumnsChanged (replacement for the legacy event)', () => {
        test('a direct row-group membership change raises it for each change', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const displayed = capture(api, 'displayedColumnsChanged');

            api.addRowGroupColumns(['a']);
            await asyncSetTimeout(0);
            const afterFirst = displayed.length;
            expect(afterFirst).toBeGreaterThan(0);

            api.setRowGroupColumns(['a', 'b']);
            await asyncSetTimeout(0);
            expect(displayed.length).toBeGreaterThan(afterFirst);
        });

        test('a colDef rebuild raises it', async () => {
            const api = gridsManager.createGrid('g', baseOptions());
            await asyncSetTimeout(0);
            const displayed = capture(api, 'displayedColumnsChanged');

            api.setGridOption('columnDefs', [
                { colId: 'a', field: 'a', rowGroup: true },
                { colId: 'b', field: 'b' },
            ]);
            await asyncSetTimeout(0);
            expect(displayed.length).toBeGreaterThan(0);
        });
    });

    test('an aggregation change a column listener makes and then throws throws to the caller, and the next aggregation change aggregates the rows with its function', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'a' },
                { field: 'b', rowGroup: true },
                { field: 'c' },
                { field: 'd', aggFunc: 'sum' },
            ],
            rowData: [
                { a: 1, b: 2, c: 3, d: 4 },
                { a: 1, b: 2, c: 3, d: 7 },
            ],
        });
        const seen: string[] = [];
        let failing = true;
        api.getColumn('a')!.addEventListener('visibleChanged', () => {
            if (failing) {
                api.setColumnAggFunc('d', 'count');
                throw new Error('listener failed');
            }
        });
        api.getColumn('d')!.addEventListener('columnStateUpdated', () =>
            seen.push(String(api.getDisplayedRowAtIndex(0)!.aggData?.d))
        );

        expect(() => api.applyColumnState({ state: [{ colId: 'a', hide: true }] })).toThrow('listener failed');
        failing = false;
        seen.length = 0;

        api.setColumnAggFunc('d', 'max');

        // the max of the group's rows, neither their count nor their sum
        expect(seen).toEqual(['7']);
        expect(api.getDisplayedRowAtIndex(0)!.aggData).toEqual({ d: 7 });
    });
});
