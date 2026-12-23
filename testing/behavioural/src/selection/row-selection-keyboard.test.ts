import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, TestGridsManager, assertSelectedRowsByIndex, asyncSetTimeout } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { GridApi, GridOptions, Module } from 'ag-grid-community';
import {
    CheckboxEditorModule,
    ClientSideRowModelModule,
    PinnedRowModule,
    QuickFilterModule,
    RowSelectionModule,
    enableDevValidations,
} from 'ag-grid-community';
import { CellSelectionModule, RowGroupingModule } from 'ag-grid-enterprise';

import { GridActions, holdSpaceKey, pressAKey, pressSpaceKey, releaseSpaceKey } from './utils';

describe('Row Selection with Keyboard', () => {
    const SELECTION_COL = 'ag-Grid-SelectionColumn';
    const columnDefs = [{ field: 'sport' }];
    const rowData = [
        { sport: 'football' },
        { sport: 'rugby' },
        { sport: 'tennis' },
        { sport: 'cricket' },
        { sport: 'golf' },
        { sport: 'swimming' },
        { sport: 'rowing' },
    ];
    let consoleErrorSpy: MockInstance;
    let consoleWarnSpy: MockInstance;

    function createGrid(gridOptions: GridOptions, modules?: Module[]): [GridApi, GridActions] {
        const api = gridMgr.createGrid('myGrid', gridOptions, { modules });
        const actions = new GridActions(api, '#myGrid');
        return [api, actions];
    }

    const gridMgr = new TestGridsManager({
        modules: [RowSelectionModule, ClientSideRowModelModule, RowGroupingModule, CellSelectionModule],
    });

    beforeEach(() => {
        gridMgr.reset();

        consoleErrorSpy = vitest.spyOn(console, 'error').mockImplementation(() => {});
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        gridMgr.reset();

        consoleErrorSpy.mockRestore();
        consoleWarnSpy.mockRestore();
    });

    test('Space on an editable boolean cell toggles no row selection', () => {
        const [api, actions] = createGrid(
            {
                columnDefs: [{ field: 'sport' }, { field: 'done', editable: true }],
                rowData: [{ sport: 'football', done: true }],
                rowSelection: { mode: 'singleRow' },
            },
            [CheckboxEditorModule]
        );

        pressSpaceKey(actions.getCellByPosition(0, 'done')!);
        assertSelectedRowsByIndex([], api);

        // Space on the row's checkbox cell selects it
        pressSpaceKey(actions.getCellByPosition(0, SELECTION_COL)!);
        assertSelectedRowsByIndex([0], api);
    });

    test('select row with keyboard only', async () => {
        const [api, actions] = createGrid({
            columnDefs,
            rowData,
            rowSelection: { mode: 'singleRow' },
        });
        await new GridColumns(api, `select row with keyboard only setup`).checkColumns(`
            CENTER
            ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
            └── sport "Sport" width:200
        `);
        await new GridRows(api, `select row with keyboard only setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
        `);

        pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
        assertSelectedRowsByIndex([2], api);

        pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
        assertSelectedRowsByIndex([3], api);

        pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
        assertSelectedRowsByIndex([], api);
        await new GridRows(api, `select row with keyboard only final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
        `);
    });

    test('select multiple rows with keyboard only', async () => {
        const [api, actions] = createGrid({
            columnDefs,
            rowData,
            rowSelection: { mode: 'multiRow' },
        });

        pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
        pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
        pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!);
        assertSelectedRowsByIndex([2, 3, 5], api);

        pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
        assertSelectedRowsByIndex([2, 5], api);
        await new GridRows(api, `select multiple rows with keyboard only final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF selected id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF selected id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
        `);
    });

    test('ctrl+A', async () => {
        const [api, actions] = createGrid({
            columnDefs,
            rowData,
            rowSelection: { mode: 'multiRow' },
            cellSelection: true,
        });

        assertSelectedRowsByIndex([], api);
        expect(api.getCellRanges()).toEqual([]);

        // CTRL+A on a random cell
        pressAKey(actions.getCellByPosition(2, 'sport')!, { ctrlKey: true });

        assertSelectedRowsByIndex([], api);
        const ranges = api.getCellRanges()?.slice();
        expect(ranges).toHaveLength(1);
        expect(ranges![0].startRow?.rowIndex).toBe(0);
        expect(ranges![0].endRow?.rowIndex).toBe(6);
        expect(ranges![0].columns).toHaveLength(2);

        api.clearCellSelection();
        expect(api.getCellRanges()).toEqual([]);

        api.setGridOption('rowSelection', { mode: 'multiRow', ctrlASelectsRows: true });
        await new GridColumns(api, `ctrl+A after setGridOption rowSelection`).checkColumns(`
            CENTER
            ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
            └── sport "Sport" width:200
        `);
        await new GridRows(api, `ctrl+A after setGridOption rowSelection`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
        `);

        // CTRL+A on a random cell
        pressAKey(actions.getCellByPosition(2, 'sport')!, { ctrlKey: true });

        assertSelectedRowsByIndex([0, 1, 2, 3, 4, 5, 6], api);
        expect(api.getCellRanges()).toEqual([]);
    });

    describe('ctrl+A outside multi-row selection', () => {
        beforeEach(() => {
            // Diagnostics are asserted through the console here, and `rowSelection: 'single'` is deprecated.
            enableDevValidations({ throwOn: [] });
        });

        function expectCtrlAChangesNothing(api: GridApi): void {
            const selectedBefore = api.getSelectedNodes();
            consoleErrorSpy.mockClear();
            consoleWarnSpy.mockClear();

            const cell = document.querySelector<HTMLElement>('#myGrid .ag-cell[col-id="sport"]')!;
            const event = pressAKey(cell, { ctrlKey: true });

            expect(api.getSelectedNodes()).toEqual(selectedBefore);
            expect(consoleWarnSpy).not.toHaveBeenCalled();
            expect(consoleErrorSpy).not.toHaveBeenCalled();
            expect(event.defaultPrevented).toBe(true);
        }

        test.each<[string, GridOptions['rowSelection']]>([
            ["mode: 'singleRow'", { mode: 'singleRow' }],
            ["deprecated 'single'", 'single'],
        ])('%s keeps the selected row and logs nothing', (_name, rowSelection) => {
            const [api] = createGrid({ columnDefs, rowData, rowSelection });

            expectCtrlAChangesNothing(api);
            assertSelectedRowsByIndex([], api);

            api.getDisplayedRowAtIndex(0)!.setSelected(true);
            expectCtrlAChangesNothing(api);
            assertSelectedRowsByIndex([0], api);
        });

        test('no rowSelection logs nothing', () => {
            const [api] = createGrid({ columnDefs, rowData });
            expectCtrlAChangesNothing(api);
        });

        test('cellSelection with only a pinned row logs nothing', () => {
            const [api] = createGrid(
                { columnDefs, rowData: [], pinnedTopRowData: [{ sport: 'football' }], cellSelection: true },
                [PinnedRowModule]
            );
            expectCtrlAChangesNothing(api);
        });
    });

    describe('Space acts on release', () => {
        test('holding SPACE on a cell selects the row once, when SPACE is released', () => {
            const [api, actions] = createGrid({ columnDefs, rowData, rowSelection: { mode: 'multiRow' } });
            const cell = actions.getCellByPosition(1, SELECTION_COL)!;

            holdSpaceKey(cell);
            assertSelectedRowsByIndex([], api);

            releaseSpaceKey(cell);
            assertSelectedRowsByIndex([1], api);
        });

        test('holding SPACE on a full-width row selects it once, when SPACE is released', () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                isFullWidthRow: (p) => (p.rowNode.rowIndex ?? -1) === 0,
                fullWidthCellRenderer: () => 'full width',
                rowSelection: { mode: 'multiRow', enableClickSelection: true },
            });
            const row = actions.getRowByIndex(0)!;

            holdSpaceKey(row);
            assertSelectedRowsByIndex([], api);

            releaseSpaceKey(row);
            assertSelectedRowsByIndex([0], api);
        });

        test('SPACE released on a different cell from the one it was pressed on selects neither row', () => {
            const [api, actions] = createGrid({ columnDefs, rowData, rowSelection: { mode: 'multiRow' } });

            holdSpaceKey(actions.getCellByPosition(1, SELECTION_COL)!);
            releaseSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);

            assertSelectedRowsByIndex([], api);
        });

        test('SPACE pressed on a cell, then released there after focus has left and come back, selects nothing', () => {
            const [api, actions] = createGrid({ columnDefs, rowData, rowSelection: { mode: 'multiRow' } });
            api.setFocusedCell(1, 'sport');
            const cell = actions.getCellByPosition(1, 'sport')!;

            holdSpaceKey(cell);
            api.setFocusedCell(2, 'sport');
            api.setFocusedCell(1, 'sport');
            releaseSpaceKey(cell);

            assertSelectedRowsByIndex([], api);
        });

        test('SHIFT held when SPACE is pressed selects the range, even when SHIFT is released first', () => {
            const [api, actions] = createGrid({ columnDefs, rowData, rowSelection: { mode: 'multiRow' } });
            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
            const cell = actions.getCellByPosition(5, SELECTION_COL)!;

            holdSpaceKey(cell, { shiftKey: true });
            releaseSpaceKey(cell, { shiftKey: false });

            assertSelectedRowsByIndex([2, 3, 4, 5], api);
        });

        test('holding SPACE on an editable boolean cell toggles its value once, when released, without selecting the row', async () => {
            const [api, actions] = createGrid(
                {
                    columnDefs: [{ field: 'done', cellDataType: 'boolean', editable: true }],
                    rowData: [{ done: false }, { done: false }],
                    rowSelection: { mode: 'multiRow' },
                },
                [CheckboxEditorModule]
            );
            api.setFocusedCell(0, 'done');
            await asyncSetTimeout(0);
            const cell = actions.getCellByPosition(0, 'done')!;

            holdSpaceKey(cell);
            expect(api.getDisplayedRowAtIndex(0)!.data.done).toBe(false);

            releaseSpaceKey(cell);
            expect(api.getDisplayedRowAtIndex(0)!.data.done).toBe(true);
            assertSelectedRowsByIndex([], api);
        });

        test('suppressKeyboardEvent returning true for SPACE still stops row selection', () => {
            const suppressKeyboardEvent = vi.fn(({ event }) => event.key === ' ');
            const [api, actions] = createGrid({
                columnDefs: [{ field: 'sport', suppressKeyboardEvent }],
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: true },
            });

            pressSpaceKey(actions.getCellByPosition(1, 'sport')!);

            assertSelectedRowsByIndex([], api);
            expect(suppressKeyboardEvent.mock.calls.every(([{ event }]) => event.type === 'keydown')).toBe(true);
        });
    });

    describe('Range selection behaviour', () => {
        test('Holding SHIFT while selecting row with SPACE selects range of rows', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!, { shiftKey: true });

            assertSelectedRowsByIndex([2, 3, 4, 5], api);
            await new GridRows(api, `Holding SHIFT while selecting row with SPACE selects range of rows final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF selected id:2 sport:"tennis"
                    ├── LEAF selected id:3 sport:"cricket"
                    ├── LEAF selected id:4 sport:"golf"
                    ├── LEAF selected id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);
        });

        test('Can extend range downwards from last selected row when holding SHIFT', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(1, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([1, 3, 4, 5], api);
            await new GridRows(api, `Can extend range downwards from last selected row when holding SHIFT final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF selected id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF selected id:3 sport:"cricket"
                    ├── LEAF selected id:4 sport:"golf"
                    ├── LEAF selected id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);
        });

        test('Can extend range upwards from last selected row when holding SHIFT', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            actions.selectRowsByIndex([2, 4], false);

            pressSpaceKey(actions.getCellByPosition(1, SELECTION_COL)!, { shiftKey: true });

            assertSelectedRowsByIndex([2, 4, 1, 3], api);
            await new GridRows(api, `Can extend range upwards from last selected row when holding SHIFT final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF selected id:1 sport:"rugby"
                    ├── LEAF selected id:2 sport:"tennis"
                    ├── LEAF selected id:3 sport:"cricket"
                    ├── LEAF selected id:4 sport:"golf"
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);
        });

        test('Using SHIFT+SPACE to select on un-selected table selects clicked row', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(4, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([4], api);

            pressSpaceKey(actions.getCellByPosition(6, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([4, 5, 6], api);
            await new GridRows(api, `Using SHIFT+SPACE to select on un-selected table selects clicked row final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF id:3 sport:"cricket"
                    ├── LEAF selected id:4 sport:"golf"
                    ├── LEAF selected id:5 sport:"swimming"
                    └── LEAF selected id:6 sport:"rowing"
                `);
        });

        test('Range selection is preserved on new keyboard selection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(1, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([1, 2, 3], api);

            pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!);
            assertSelectedRowsByIndex([1, 2, 3, 5], api);
            await new GridRows(api, `Range selection is preserved on new keyboard selection final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF selected id:1 sport:"rugby"
                ├── LEAF selected id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF id:4 sport:"golf"
                ├── LEAF selected id:5 sport:"swimming"
                └── LEAF id:6 sport:"rowing"
            `);
        });

        test('Range is extended downwards from selection root', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(4, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([2, 3, 4], api);

            pressSpaceKey(actions.getCellByPosition(6, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([2, 3, 4, 5, 6], api);
            await new GridRows(api, `Range is extended downwards from selection root final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF id:1 sport:"rugby"
                ├── LEAF selected id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF selected id:4 sport:"golf"
                ├── LEAF selected id:5 sport:"swimming"
                └── LEAF selected id:6 sport:"rowing"
            `);
        });

        test('Range is extended upwards from selection root', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(6, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(4, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([6, 4, 5], api);

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([6, 4, 5, 2, 3], api);
            await new GridRows(api, `Range is extended upwards from selection root final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF id:1 sport:"rugby"
                ├── LEAF selected id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF selected id:4 sport:"golf"
                ├── LEAF selected id:5 sport:"swimming"
                └── LEAF selected id:6 sport:"rowing"
            `);
        });

        test('Range can be inverted', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(4, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(6, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([4, 5, 6], api);

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([2, 3, 4], api);
            await new GridRows(api, `Range can be inverted final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF id:1 sport:"rugby"
                ├── LEAF selected id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF selected id:4 sport:"golf"
                ├── LEAF id:5 sport:"swimming"
                └── LEAF id:6 sport:"rowing"
            `);
        });

        test('SHIFT-SPACE within range after de-selection resets root and clears previous selection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(6, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([2, 3, 4, 5, 6], api);

            pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
            assertSelectedRowsByIndex([2, 4, 5, 6], api);

            pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([3, 4, 5], api);
            await new GridRows(
                api,
                `SHIFT-SPACE within range after de-selection resets root and clears previous sele final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF id:1 sport:"rugby"
                ├── LEAF id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF selected id:4 sport:"golf"
                ├── LEAF selected id:5 sport:"swimming"
                └── LEAF id:6 sport:"rowing"
            `);
        });

        test('SHIFT-SPACE below range after de-selection resets root and clears previous selection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([2, 3, 4, 5], api);

            pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
            assertSelectedRowsByIndex([2, 4, 5], api);

            pressSpaceKey(actions.getCellByPosition(6, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([3, 4, 5, 6], api);
            await new GridRows(
                api,
                `SHIFT-SPACE below range after de-selection resets root and clears previous selec final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF id:1 sport:"rugby"
                ├── LEAF id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF selected id:4 sport:"golf"
                ├── LEAF selected id:5 sport:"swimming"
                └── LEAF selected id:6 sport:"rowing"
            `);
        });

        test('SHIFT-SPACE above range after de-selection resets root and clears previous selection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow' },
            });

            pressSpaceKey(actions.getCellByPosition(2, SELECTION_COL)!);
            pressSpaceKey(actions.getCellByPosition(5, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([2, 3, 4, 5], api);

            pressSpaceKey(actions.getCellByPosition(3, SELECTION_COL)!);
            assertSelectedRowsByIndex([2, 4, 5], api);

            pressSpaceKey(actions.getCellByPosition(1, SELECTION_COL)!, { shiftKey: true });
            assertSelectedRowsByIndex([1, 2, 3], api);
            await new GridRows(
                api,
                `SHIFT-SPACE above range after de-selection resets root and clears previous selec final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 sport:"football"
                ├── LEAF selected id:1 sport:"rugby"
                ├── LEAF selected id:2 sport:"tennis"
                ├── LEAF selected id:3 sport:"cricket"
                ├── LEAF id:4 sport:"golf"
                ├── LEAF id:5 sport:"swimming"
                └── LEAF id:6 sport:"rowing"
            `);
        });
    });

    test('pressing SPACE on a focused full-width group row toggles its selection', async () => {
        const [api, actions] = createGrid({
            columnDefs: [{ field: 'sport', rowGroup: true, hide: true }, { field: 'athlete' }],
            rowData: [
                { sport: 'football', athlete: 'Alice' },
                { sport: 'football', athlete: 'Bob' },
                { sport: 'rugby', athlete: 'Carol' },
            ],
            groupDisplayType: 'groupRows',
            rowSelection: { mode: 'multiRow', enableClickSelection: true },
        });
        await new GridRows(api, `SPACE on full-width group row setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-sport-football
            │ ├── LEAF hidden id:0 sport:"football" athlete:"Alice"
            │ └── LEAF hidden id:1 sport:"football" athlete:"Bob"
            └─┬ LEAF_GROUP collapsed id:row-group-sport-rugby
            · └── LEAF hidden id:2 sport:"rugby" athlete:"Carol"
        `);

        pressSpaceKey(actions.getRowByIndex(0)!);
        await new GridRows(api, `SPACE on full-width group row final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP selected collapsed id:row-group-sport-football
            │ ├── LEAF hidden id:0 sport:"football" athlete:"Alice"
            │ └── LEAF hidden id:1 sport:"football" athlete:"Bob"
            └─┬ LEAF_GROUP collapsed id:row-group-sport-rugby
            · └── LEAF hidden id:2 sport:"rugby" athlete:"Carol"
        `);
    });

    test('SPACE on an interactive control inside a full-width row is left to the control, not row selection', async () => {
        const [api, actions] = createGrid({
            columnDefs: [{ field: 'sport' }, { field: 'athlete' }],
            rowData: [
                { sport: 'football', athlete: 'Alice' },
                { sport: 'rugby', athlete: 'Bob' },
            ],
            isFullWidthRow: (p) => (p.rowNode.rowIndex ?? -1) === 0,
            fullWidthCellRenderer: () => '<button class="fw-btn">x</button>',
            rowSelection: { mode: 'multiRow', enableClickSelection: true },
        });
        await new GridRows(api, `SPACE in full-width control setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football" athlete:"Alice"
            └── LEAF id:1 sport:"rugby" athlete:"Bob"
        `);

        // SPACE on a focusable control inside the full-width renderer must not toggle the row.
        pressSpaceKey(actions.getRowByIndex(0)!.querySelector<HTMLElement>('.fw-btn')!);
        await new GridRows(api, `SPACE on full-width child control`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football" athlete:"Alice"
            └── LEAF id:1 sport:"rugby" athlete:"Bob"
        `);

        // SPACE on the full-width row itself still toggles its selection.
        pressSpaceKey(actions.getRowByIndex(0)!);
        await new GridRows(api, `SPACE on full-width row`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF selected id:0 sport:"football" athlete:"Alice"
            └── LEAF id:1 sport:"rugby" athlete:"Bob"
        `);
    });

    describe('Space following enableClickSelection', () => {
        test('Space on a row neither selects nor deselects when click selection is disabled', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: false },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!);
            assertSelectedRowsByIndex([], api);

            api.getDisplayedRowAtIndex(3)!.setSelected(true);
            pressSpaceKey(actions.getCellByPosition(3, 'sport')!);
            assertSelectedRowsByIndex([3], api);
        });

        test('Space on a row replaces the selection, as a click does', () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: true },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!);
            pressSpaceKey(actions.getCellByPosition(4, 'sport')!);
            assertSelectedRowsByIndex([4], api);
        });

        test('Space on a selected row narrows a wider selection to it, then deselects it', () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: true },
            });
            api.setNodesSelected({
                nodes: [api.getDisplayedRowAtIndex(2)!, api.getDisplayedRowAtIndex(4)!],
                newValue: true,
            });

            pressSpaceKey(actions.getCellByPosition(4, 'sport')!);
            assertSelectedRowsByIndex([4], api);

            pressSpaceKey(actions.getCellByPosition(4, 'sport')!);
            assertSelectedRowsByIndex([], api);
        });

        test('CTRL+Space on a row adds it to or removes it from the selection, as CTRL-click does', () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: true },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!);
            pressSpaceKey(actions.getCellByPosition(4, 'sport')!, { ctrlKey: true });
            assertSelectedRowsByIndex([2, 4], api);

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!, { metaKey: true });
            assertSelectedRowsByIndex([4], api);
        });

        test('Space on the selection checkbox cell still toggles the row', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: false },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'ag-Grid-SelectionColumn')!);
            assertSelectedRowsByIndex([2], api);

            pressSpaceKey(actions.getCellByPosition(2, 'ag-Grid-SelectionColumn')!);
            assertSelectedRowsByIndex([], api);
        });

        test('Space on a row whose checkbox is disabled obeys click selection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: {
                    mode: 'multiRow',
                    enableClickSelection: false,
                    checkboxes: (params) => params.node?.rowIndex !== 2,
                },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'ag-Grid-SelectionColumn')!);
            assertSelectedRowsByIndex([], api);
        });

        describe('the Space announcement', () => {
            // the announcement is debounced and then written on a second timer
            async function settleAnnouncement(): Promise<void> {
                await asyncSetTimeout(0);
                await asyncSetTimeout(0);
            }

            function getAnnouncement(): string {
                return document.querySelector('#myGrid .ag-aria-description-container')?.textContent ?? '';
            }

            test('is not made on a row where Space does nothing', async () => {
                const [api] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: false },
                });

                api.setFocusedCell(1, 'sport');
                await settleAnnouncement();
                expect(getAnnouncement()).toBe('');

                // the checkbox cell still accepts Space, which also shows the announcement is wired up here
                api.setFocusedCell(1, 'ag-Grid-SelectionColumn');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select this row'));
            });

            test('only offers the direction click selection allows', async () => {
                const [api] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: 'enableSelection' },
                });

                api.getDisplayedRowAtIndex(1)!.setSelected(true);
                api.setFocusedCell(1, 'sport');
                await settleAnnouncement();
                expect(getAnnouncement()).toBe('');

                api.setFocusedCell(2, 'sport');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select only this row'));
            });

            test('is not made on an unselected row that Space cannot select', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: 'enableDeselection' },
                });
                api.getDisplayedRowAtIndex(1)!.setSelected(true);
                api.setFocusedCell(3, 'sport');
                await settleAnnouncement();
                expect(getAnnouncement()).toBe('');

                const onSelectionChanged = vitest.fn();
                api.addEventListener('selectionChanged', onSelectionChanged);
                pressSpaceKey(actions.getCellByPosition(3, 'sport')!);
                await settleAnnouncement();
                assertSelectedRowsByIndex([1], api);
                expect(onSelectionChanged).not.toHaveBeenCalled();
            });

            test('offers to select a row, not only it, when nothing else is selected', async () => {
                const [api] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: true },
                });

                api.setFocusedCell(2, 'sport');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select this row'));
            });

            test('offers to select only an unselected row when others are selected', async () => {
                const [api] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: true },
                });

                api.getDisplayedRowAtIndex(1)!.setSelected(true);
                api.setFocusedCell(2, 'sport');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select only this row'));
            });

            test('is corrected when Space narrows the selection to the focused row', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: true },
                });

                api.setNodesSelected({
                    nodes: [api.getDisplayedRowAtIndex(1)!, api.getDisplayedRowAtIndex(3)!],
                    newValue: true,
                });
                api.setFocusedCell(1, 'sport');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select only this row'));

                pressSpaceKey(actions.getCellByPosition(1, 'sport')!);
                assertSelectedRowsByIndex([1], api);
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to deselect this row'));
            });

            test('is cleared when a selection change leaves Space nothing to do', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: 'enableSelection' },
                });

                api.setNodesSelected({
                    nodes: [api.getDisplayedRowAtIndex(1)!, api.getDisplayedRowAtIndex(3)!],
                    newValue: true,
                });
                api.setFocusedCell(1, 'sport');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select only this row'));

                pressSpaceKey(actions.getCellByPosition(1, 'sport')!);
                assertSelectedRowsByIndex([1], api);
                await settleAnnouncement();
                expect(getAnnouncement()).toBe('');
            });

            test('is cleared when Space deselects a row it cannot then select again', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', enableClickSelection: 'enableDeselection' },
                });

                api.getDisplayedRowAtIndex(1)!.setSelected(true);
                api.setFocusedCell(1, 'sport');
                await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to deselect this row'));

                pressSpaceKey(actions.getCellByPosition(1, 'sport')!);
                assertSelectedRowsByIndex([], api);
                await settleAnnouncement();
                expect(getAnnouncement()).toBe('');
            });

            test.each([true, 'enableSelection'] as const)(
                'offers to select only a row within a wider selection (enableClickSelection: %s)',
                async (enableClickSelection) => {
                    const [api] = createGrid({
                        columnDefs,
                        rowData,
                        rowSelection: { mode: 'multiRow', enableClickSelection },
                    });

                    api.setNodesSelected({
                        nodes: [api.getDisplayedRowAtIndex(1)!, api.getDisplayedRowAtIndex(3)!],
                        newValue: true,
                    });
                    api.setFocusedCell(1, 'sport');
                    await waitFor(() => expect(getAnnouncement()).toContain('Press SPACE to select only this row'));
                }
            );
        });

        describe('with grouped rows', () => {
            const groupedColumnDefs = [{ field: 'country', rowGroup: true, hide: true }, { field: 'sport' }];
            const groupedRowData = [
                { country: 'Ireland', sport: 'football' },
                { country: 'Ireland', sport: 'rugby' },
                { country: 'Italy', sport: 'tennis' },
            ];

            test('Space on the group column checkbox cell still toggles the row', async () => {
                const [api, actions] = createGrid({
                    columnDefs: groupedColumnDefs,
                    rowData: groupedRowData,
                    groupDefaultExpanded: -1,
                    rowSelection: {
                        mode: 'multiRow',
                        enableClickSelection: false,
                        checkboxLocation: 'autoGroupColumn',
                    },
                });

                const groupCell = actions.getCellByPosition(1, 'ag-Grid-AutoColumn')!;
                await waitFor(() => expect(groupCell.querySelector('.ag-selection-checkbox')).not.toBeNull());

                pressSpaceKey(actions.getCellByPosition(1, 'sport')!);
                assertSelectedRowsByIndex([], api);

                pressSpaceKey(groupCell);
                assertSelectedRowsByIndex([1], api);
            });

            describe("with groupSelects: 'filteredDescendants'", () => {
                const filteredColumnDefs = [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'athlete' },
                    { field: 'medal' },
                ];
                const filteredRowData = [
                    { country: 'United States', athlete: 'Phelps', medal: 'gold' },
                    { country: 'United States', athlete: 'Coughlin', medal: 'gold' },
                    { country: 'United States', athlete: 'Lochte', medal: 'silver' },
                    { country: 'Russia', athlete: 'Nemov', medal: 'gold' },
                ];

                function createFilteredGroupGrid(
                    enableClickSelection: true | 'enableSelection',
                    selectedAthletes: string[]
                ): [GridApi, GridActions] {
                    const [api, actions] = createGrid(
                        {
                            columnDefs: filteredColumnDefs,
                            rowData: filteredRowData,
                            getRowId: (p) => p.data.athlete,
                            groupDefaultExpanded: -1,
                            rowSelection: {
                                mode: 'multiRow',
                                checkboxes: false,
                                groupSelects: 'filteredDescendants',
                                enableClickSelection,
                            },
                        },
                        [QuickFilterModule]
                    );
                    api.setNodesSelected({ nodes: selectedAthletes.map((id) => api.getRowNode(id)!), newValue: true });
                    return [api, actions];
                }

                function selectedIds(api: GridApi): string[] {
                    return api
                        .getSelectedNodes()
                        .filter((node) => !node.group)
                        .map((node) => node.id!)
                        .sort();
                }

                const interactions = {
                    click: (actions: GridActions) => actions.clickRowByIndex(0),
                    Space: (actions: GridActions) => pressSpaceKey(actions.getCellByPosition(0, 'athlete')!),
                };

                test.each(['click', 'Space'] as const)(
                    '%s on a partly selected group selects its rows in place of the selection',
                    (interaction) => {
                        const [api, actions] = createFilteredGroupGrid(true, ['Phelps', 'Nemov']);
                        expect(api.getDisplayedRowAtIndex(0)!.isSelected()).toBeUndefined();

                        interactions[interaction](actions);
                        expect(selectedIds(api)).toEqual(['Coughlin', 'Lochte', 'Phelps']);
                        expect(api.getDisplayedRowAtIndex(0)!.isSelected()).toBe(true);
                    }
                );

                test.each(['click', 'Space'] as const)(
                    "%s does not deselect a group's filtered rows under 'enableSelection'",
                    (interaction) => {
                        const [api, actions] = createFilteredGroupGrid('enableSelection', [
                            'Phelps',
                            'Coughlin',
                            'Nemov',
                        ]);
                        api.setGridOption('quickFilterText', 'gold');
                        expect(api.getDisplayedRowAtIndex(0)!.isSelected()).toBeUndefined();

                        interactions[interaction](actions);
                        expect(selectedIds(api)).toEqual(['Coughlin', 'Nemov', 'Phelps']);
                    }
                );

                test("click deselects a group's filtered rows when click selection allows it", () => {
                    const [api, actions] = createFilteredGroupGrid(true, ['Phelps', 'Coughlin', 'Nemov']);
                    api.setGridOption('quickFilterText', 'gold');

                    actions.clickRowByIndex(0);
                    expect(selectedIds(api)).toEqual(['Nemov']);
                });
            });

            test('Space on a full-width group row with a checkbox still toggles the group', async () => {
                const [api, actions] = createGrid({
                    columnDefs: groupedColumnDefs,
                    rowData: groupedRowData,
                    groupDisplayType: 'groupRows',
                    rowSelection: {
                        mode: 'multiRow',
                        enableClickSelection: false,
                        checkboxLocation: 'autoGroupColumn',
                    },
                });

                const groupRow = actions.getRowByIndex(0)!;
                await waitFor(() => expect(groupRow.querySelector('.ag-selection-checkbox')).not.toBeNull());

                pressSpaceKey(groupRow);
                assertSelectedRowsByIndex([0], api);
            });

            describe('in multiple group columns', () => {
                const multiColumnDefs = [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                    { field: 'sport' },
                ];
                const multiRowData = [
                    { country: 'Ireland', year: 2000, sport: 'football' },
                    { country: 'Ireland', year: 2000, sport: 'rugby' },
                ];

                function createMultiColumnGrid() {
                    return createGrid({
                        columnDefs: multiColumnDefs,
                        rowData: multiRowData,
                        groupDisplayType: 'multipleColumns',
                        groupDefaultExpanded: -1,
                        rowSelection: {
                            mode: 'multiRow',
                            enableClickSelection: false,
                            checkboxLocation: 'autoGroupColumn',
                        },
                    });
                }

                test('Space on a group column cell without a checkbox obeys click selection', async () => {
                    const [api, actions] = createMultiColumnGrid();

                    const yearGroupCell = actions.getCellByPosition(1, 'ag-Grid-AutoColumn-year')!;
                    await waitFor(() => expect(yearGroupCell.querySelector('.ag-selection-checkbox')).not.toBeNull());

                    // a leaf row, and a year group seen from the country column
                    pressSpaceKey(actions.getCellByPosition(2, 'ag-Grid-AutoColumn-country')!);
                    pressSpaceKey(actions.getCellByPosition(2, 'ag-Grid-AutoColumn-year')!);
                    pressSpaceKey(actions.getCellByPosition(1, 'ag-Grid-AutoColumn-country')!);
                    assertSelectedRowsByIndex([], api);
                });

                test('Space on the group column showing the checkbox still toggles the group', async () => {
                    const [api, actions] = createMultiColumnGrid();

                    const yearGroupCell = actions.getCellByPosition(1, 'ag-Grid-AutoColumn-year')!;
                    await waitFor(() => expect(yearGroupCell.querySelector('.ag-selection-checkbox')).not.toBeNull());

                    pressSpaceKey(yearGroupCell);
                    assertSelectedRowsByIndex([1], api);
                });
            });
        });

        test('Space on a row can select but not deselect with enableSelection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: 'enableSelection' },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!);
            assertSelectedRowsByIndex([2], api);

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!);
            assertSelectedRowsByIndex([2], api);
        });

        test('Space on a row can deselect but not select with enableDeselection', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: 'enableDeselection' },
            });

            pressSpaceKey(actions.getCellByPosition(2, 'sport')!);
            assertSelectedRowsByIndex([], api);

            api.getDisplayedRowAtIndex(3)!.setSelected(true);
            pressSpaceKey(actions.getCellByPosition(3, 'sport')!);
            assertSelectedRowsByIndex([], api);
        });

        test('SHIFT+Space and CTRL+Space on a row do nothing when click selection is disabled', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                rowSelection: { mode: 'multiRow', enableClickSelection: false },
            });

            api.getDisplayedRowAtIndex(1)!.setSelected(true);
            pressSpaceKey(actions.getCellByPosition(4, 'sport')!, { shiftKey: true });
            pressSpaceKey(actions.getCellByPosition(5, 'sport')!, { ctrlKey: true });
            pressSpaceKey(actions.getCellByPosition(1, 'sport')!, { ctrlKey: true });
            assertSelectedRowsByIndex([1], api);
        });

        test('Space on a full-width row does nothing when click selection is disabled', async () => {
            const [api, actions] = createGrid({
                columnDefs,
                rowData,
                isFullWidthRow: (p) => (p.rowNode.rowIndex ?? -1) === 0,
                fullWidthCellRenderer: () => 'full width',
                rowSelection: { mode: 'multiRow', enableClickSelection: false },
            });

            pressSpaceKey(actions.getRowByIndex(0)!);
            assertSelectedRowsByIndex([], api);
        });
    });
});
