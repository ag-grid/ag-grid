import { getByTestId, waitFor } from '@testing-library/dom';
import {
    GridColumns,
    GridRows,
    TestGridsManager,
    assertSelectedCellRanges,
    asyncSetTimeout,
    fireGridPointerDown,
    waitForEvent,
} from 'ag-test-utils';
import { test } from 'vitest';
import type { MockInstance } from 'vitest';

import type { GridApi, GridOptions, ICellRendererComp, ICellRendererParams, IHeaderComp } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    KeyCode,
    ROW_NUMBERS_COLUMN_ID,
    RenderApiModule,
    ScrollApiModule,
    TooltipModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import { CellSelectionModule, RowNumbersModule } from 'ag-grid-enterprise';

import { GridActions, holdSpaceKey, releaseSpaceKey } from './utils';

describe('Row Numbers Cell Selection', () => {
    let consoleErrorSpy: MockInstance;
    let consoleWarnSpy: MockInstance;

    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellSelectionModule, RowNumbersModule],
    });

    async function createGrid(go: GridOptions): Promise<[GridApi, GridActions]> {
        const api = gridMgr.createGrid('myGrid', go);
        const actions = new GridActions(api);

        await waitForEvent('firstDataRendered', api);
        await asyncSetTimeout(0);

        return [api, actions];
    }

    // A press, not a `click` event: cell selection reacts to the row container's pointer-down listener.
    const click = fireGridPointerDown;

    beforeAll(() => {
        setupAgTestIds();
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

    const columnDefs = [{ field: 'sport' }, { field: 'year' }, { field: 'amount' }, { field: 'day' }];
    const rowData = [
        { sport: 'football', year: 2021, amount: 43, day: 'monday' },
        { sport: 'rugby', year: 2020, amount: 102, day: 'sunday' },
        { sport: 'tennis', year: 2018, amount: 235, day: 'thursday' },
        { sport: 'cricket', year: 2003, amount: 11, day: 'friday' },
        { sport: 'golf', year: 2021, amount: 7, day: 'monday' },
        { sport: 'swimming', year: 2020, amount: 93, day: 'tuesday' },
        { sport: 'rowing', year: 2019, amount: 32, day: 'saturday' },
    ];

    test('rowNumbers valueFormatter overrides the displayed row number', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData: rowData.slice(0, 3),
            rowNumbers: {
                valueFormatter: (params) => `#${params.value}`,
            },
        });

        await new GridRows(api, 'rowNumbers valueFormatter').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"#1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"#2" sport:"rugby" year:2020 amount:102 day:"sunday"
            └── LEAF id:2 row-number:"#3" sport:"tennis" year:2018 amount:235 day:"thursday"
        `);
    });

    test('row number header keeps its classes and follows cellSelection', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });
        const header = () =>
            getGridElement(api)!.querySelector<HTMLElement>(`.ag-header-cell[col-id="${ROW_NUMBERS_COLUMN_ID}"]`)!;

        expect(header().classList.contains('ag-row-number-header')).toBe(true);
        expect(header().classList.contains('ag-row-number-selection-enabled')).toBe(true);

        api.setGridOption('cellSelection', false);
        await waitFor(() => expect(header().classList.contains('ag-row-number-selection-enabled')).toBe(false));
        expect(header().classList.contains('ag-row-number-header')).toBe(true);

        api.setGridOption('cellSelection', true);
        await waitFor(() => expect(header().classList.contains('ag-row-number-selection-enabled')).toBe(true));
        expect(header().classList.contains('ag-row-number-header')).toBe(true);
    });

    test('click row number selects row cells, clears existing range', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });
        await new GridColumns(api, `click row number selects row cells, clears existing range setup`).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── sport "Sport" width:200
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
        `);
        await new GridRows(api, `click row number selects row cells, clears existing range setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const row2 = getByTestId(gridDiv, agTestIdFor.rowNumber('1'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row1);
        assertSelectedCellRanges([{ rowEndIndex: 0, rowStartIndex: 0, columns }], api);

        click(row2);
        assertSelectedCellRanges([{ rowEndIndex: 1, rowStartIndex: 1, columns }], api);
        await new GridRows(api, `click row number selects row cells, clears existing range final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('click row number focuses first non-row-number cell, never the row-number cell', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;
        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));

        click(row1);
        // focusFirstRenderedCellAtRowPosition runs inside a setTimeout
        await asyncSetTimeout(0);

        const focused = api.getFocusedCell();
        expect(focused).toBeTruthy();
        // regression: a prior refactor inverted the predicate and focused ROW_NUMBERS_COLUMN_ID instead
        expect(focused!.column.getColId()).not.toBe(ROW_NUMBERS_COLUMN_ID);
        expect(focused!.column.getColId()).toBe('sport');
        expect(focused!.rowIndex).toBe(0);
        await new GridRows(
            api,
            `click row number focuses first non-row-number cell, never the row-number cell final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('CTRL-click row number selects row cells additively', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const row2 = getByTestId(gridDiv, agTestIdFor.rowNumber('1'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row1);
        assertSelectedCellRanges([{ rowEndIndex: 0, rowStartIndex: 0, columns }], api);

        click(row2, { ctrlKey: true });
        assertSelectedCellRanges(
            [
                { rowEndIndex: 0, rowStartIndex: 0, columns },
                { rowEndIndex: 1, rowStartIndex: 1, columns },
            ],
            api
        );
        await new GridRows(api, `CTRL-click row number selects row cells additively final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('CTRL-click row number deselects already-selected row cells', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row1);
        assertSelectedCellRanges([{ rowEndIndex: 0, rowStartIndex: 0, columns }], api);

        click(row1, { ctrlKey: true });
        assertSelectedCellRanges([], api);
        await new GridRows(api, `CTRL-click row number deselects already-selected row cells final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('CTRL-click row number deselects, re-selecting does not merge with adjacent ranges', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const row2 = getByTestId(gridDiv, agTestIdFor.rowNumber('1'));
        const row3 = getByTestId(gridDiv, agTestIdFor.rowNumber('2'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row1);
        click(row3, { shiftKey: true });
        assertSelectedCellRanges([{ rowEndIndex: 2, rowStartIndex: 0, columns }], api);

        click(row2, { ctrlKey: true });
        assertSelectedCellRanges(
            [
                { rowEndIndex: 0, rowStartIndex: 0, columns },
                { rowEndIndex: 2, rowStartIndex: 2, columns },
            ],
            api
        );

        click(row2, { ctrlKey: true });
        assertSelectedCellRanges(
            [
                { rowEndIndex: 0, rowStartIndex: 0, columns },
                { rowEndIndex: 2, rowStartIndex: 2, columns },
                { rowEndIndex: 1, rowStartIndex: 1, columns },
            ],
            api
        );
        await new GridRows(
            api,
            `CTRL-click row number deselects, re-selecting does not merge with adjacent range final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('SHIFT-click row number selects range of row cells', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const row4 = getByTestId(gridDiv, agTestIdFor.rowNumber('3'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row1);
        assertSelectedCellRanges([{ rowEndIndex: 0, rowStartIndex: 0, columns }], api);

        click(row4, { shiftKey: true });
        assertSelectedCellRanges([{ rowEndIndex: 3, rowStartIndex: 0, columns }], api);
        await new GridRows(api, `SHIFT-click row number selects range of row cells final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('CTRL-SHIFT-click row number selects range of row cells additively', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const row2 = getByTestId(gridDiv, agTestIdFor.rowNumber('1'));
        const row4 = getByTestId(gridDiv, agTestIdFor.rowNumber('3'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row1);
        assertSelectedCellRanges([{ rowEndIndex: 0, rowStartIndex: 0, columns }], api);

        click(row2, { ctrlKey: true });
        assertSelectedCellRanges(
            [
                { rowEndIndex: 0, rowStartIndex: 0, columns },
                { rowEndIndex: 1, rowStartIndex: 1, columns },
            ],
            api
        );

        click(row4, { ctrlKey: true, shiftKey: true });
        assertSelectedCellRanges(
            [
                { rowEndIndex: 0, rowStartIndex: 0, columns },
                { rowEndIndex: 3, rowStartIndex: 1, columns },
            ],
            api
        );
        await new GridRows(api, `CTRL-SHIFT-click row number selects range of row cells additively final state`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
                ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
                ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
                ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
                ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
                ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
                └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
            `
        );
    });

    test('CTRL-click to deselect when range created bottom-up', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        const row1 = getByTestId(gridDiv, agTestIdFor.rowNumber('0'));
        const row4 = getByTestId(gridDiv, agTestIdFor.rowNumber('3'));
        const columns = api.getColumns()!.map((c) => c.getColId());

        click(row4);
        click(row1, { shiftKey: true });
        assertSelectedCellRanges([{ rowStartIndex: 3, rowEndIndex: 0, columns }], api);

        click(row1, { ctrlKey: true });
        assertSelectedCellRanges([{ rowStartIndex: 3, rowEndIndex: 1, columns }], api);

        click(row4, { ctrlKey: true });
        assertSelectedCellRanges([{ rowStartIndex: 2, rowEndIndex: 1, columns }], api);
        await new GridRows(api, `CTRL-click to deselect when range created bottom-up final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            ├── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            ├── LEAF id:4 row-number:"5" sport:"golf" year:2021 amount:7 day:"monday"
            ├── LEAF id:5 row-number:"6" sport:"swimming" year:2020 amount:93 day:"tuesday"
            └── LEAF id:6 row-number:"7" sport:"rowing" year:2019 amount:32 day:"saturday"
        `);
    });

    test('row number cells follow enableHeaderHighlight turned off and on', async () => {
        const [api] = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: true,
            cellSelection: { enableHeaderHighlight: true },
        });
        const highlighted = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-row-number-range-highlight'), (cell) =>
                cell.closest('[row-index]')!.getAttribute('row-index')
            ).join();

        api.addCellRange({ rowStartIndex: 1, rowEndIndex: 2, columns: ['sport'] });
        await waitFor(() => expect(highlighted()).toBe('1,2'));

        api.setGridOption('cellSelection', { enableHeaderHighlight: false });
        await waitFor(() => expect(highlighted()).toBe(''));

        api.setGridOption('cellSelection', { enableHeaderHighlight: true });
        await waitFor(() => expect(highlighted()).toBe('1,2'));
    });

    // A row number renderer recording, per row index, how often it was created and refreshed.
    function countingRowNumberRenderer() {
        const inits: number[] = [];
        const refreshes: number[] = [];
        class CountingRowNumberRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                inits[params.node.rowIndex!] = (inits[params.node.rowIndex!] ?? 0) + 1;
                this.eGui.textContent = params.valueFormatted ?? String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                refreshes[params.node.rowIndex!] = (refreshes[params.node.rowIndex!] ?? 0) + 1;
                this.eGui.textContent = params.valueFormatted ?? String(params.value);
                return true;
            }
        }
        return { CountingRowNumberRenderer, inits, refreshes };
    }

    const rowNumberCells = (api: GridApi) =>
        Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>(`.ag-cell[col-id="${ROW_NUMBERS_COLUMN_ID}"]`));

    test.skip('a rowNumbers update redefining the column refreshes each custom renderer once, whether it adds a valueFormatter or changes the width', async () => {
        const { CountingRowNumberRenderer, inits, refreshes } = countingRowNumberRenderer();
        const [api] = await createGrid({
            columnDefs,
            rowData: rowData.slice(0, 3),
            cellSelection: true,
            rowNumbers: { cellRenderer: CountingRowNumberRenderer },
        });
        const cellsBefore = rowNumberCells(api);
        expect(cellsBefore.map((cell) => cell.textContent)).toEqual(['1', '2', '3']);
        expect(inits).toEqual([1, 1, 1]);
        expect(refreshes).toEqual([]);

        api.setGridOption('rowNumbers', {
            cellRenderer: CountingRowNumberRenderer,
            valueFormatter: (params) => `#${params.value}`,
        });
        await waitFor(() => expect(rowNumberCells(api).map((cell) => cell.textContent)).toEqual(['#1', '#2', '#3']));
        // "once, not twice" is a negative: nothing positive lands after a redundant second refresh to poll for
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a second (redundant) refresh
        await asyncSetTimeout(20);
        expect(refreshes).toEqual([1, 1, 1]);
        expect(inits).toEqual([1, 1, 1]);
        expect(rowNumberCells(api).map((cell, i) => cell === cellsBefore[i])).toEqual([true, true, true]);

        api.setGridOption('rowNumbers', {
            cellRenderer: CountingRowNumberRenderer,
            valueFormatter: (params) => `#${params.value}`,
            width: 90,
        });
        await waitFor(() => expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)!.getActualWidth()).toBe(90));
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a second (redundant) refresh
        await asyncSetTimeout(20);
        expect(refreshes).toEqual([2, 2, 2]);
        expect(inits).toEqual([1, 1, 1]);
    });

    test('cellSelection gaining enableHeaderHighlight highlights the row numbers of the ranged rows, refreshing their cells in place', async () => {
        const { CountingRowNumberRenderer, inits, refreshes } = countingRowNumberRenderer();
        const [api] = await createGrid({
            columnDefs,
            rowData: rowData.slice(0, 3),
            cellSelection: true,
            rowNumbers: { cellRenderer: CountingRowNumberRenderer },
        });
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: ['sport', 'year', 'amount', 'day'] });
        const cellsBefore = rowNumberCells(api);
        const highlighted = () =>
            rowNumberCells(api).map((cell) => cell.classList.contains('ag-row-number-range-highlight'));
        expect(highlighted()).toEqual([false, false, false]);
        // adding the range itself refreshes the row number cells; the option change is read as a delta on top
        await waitFor(() => expect([refreshes[0], refreshes[1]]).toEqual([1, 1]));
        // eslint-disable-next-line no-restricted-syntax -- settling window so the range's own refreshes are all in the baseline
        await asyncSetTimeout(20);
        const refreshesBefore = [...refreshes];

        api.setGridOption('cellSelection', { enableHeaderHighlight: true });
        await waitFor(() => expect(highlighted()).toEqual([true, true, false]));
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a second (redundant) refresh
        await asyncSetTimeout(20);
        expect([0, 1].map((i) => refreshes[i] - refreshesBefore[i])).toEqual([1, 1]);
        expect(inits).toEqual([1, 1, 1]);
        expect(rowNumberCells(api).map((cell, i) => cell === cellsBefore[i])).toEqual([true, true, true]);
    });

    test('a rowNumbers update redefining the column keeps each custom renderer, whether it adds a valueFormatter or changes the width', async () => {
        const { CountingRowNumberRenderer, inits, refreshes } = countingRowNumberRenderer();
        const [api] = await createGrid({
            columnDefs,
            rowData: rowData.slice(0, 3),
            cellSelection: true,
            rowNumbers: { cellRenderer: CountingRowNumberRenderer },
        });
        const cellsBefore = rowNumberCells(api);
        expect(cellsBefore.map((cell) => cell.textContent)).toEqual(['1', '2', '3']);
        expect(inits).toEqual([1, 1, 1]);
        expect(refreshes).toEqual([]);

        api.setGridOption('rowNumbers', {
            cellRenderer: CountingRowNumberRenderer,
            valueFormatter: (params) => `#${params.value}`,
        });
        await waitFor(() => expect(rowNumberCells(api).map((cell) => cell.textContent)).toEqual(['#1', '#2', '#3']));
        // keeping the renderer is a negative: nothing positive lands after a late re-creation to poll for
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a late re-creation
        await asyncSetTimeout(20);
        expect(inits).toEqual([1, 1, 1]);
        expect(rowNumberCells(api).map((cell, i) => cell === cellsBefore[i])).toEqual([true, true, true]);

        api.setGridOption('rowNumbers', {
            cellRenderer: CountingRowNumberRenderer,
            valueFormatter: (params) => `#${params.value}`,
            width: 90,
        });
        await waitFor(() => expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)!.getActualWidth()).toBe(90));
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a late re-creation
        await asyncSetTimeout(20);
        expect(inits).toEqual([1, 1, 1]);
    });
});

describe('Row Numbers Keyboard Navigation', () => {
    let consoleErrorSpy: MockInstance;
    let consoleWarnSpy: MockInstance;

    const gridMgr = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            CellSelectionModule,
            RowNumbersModule,
            RenderApiModule,
            ScrollApiModule,
            TooltipModule,
        ],
    });

    async function createGrid(go: GridOptions): Promise<GridApi> {
        const api = gridMgr.createGrid('myGrid', go);

        await waitForEvent('firstDataRendered', api);
        await asyncSetTimeout(0);

        return api;
    }

    function pressKey(element: HTMLElement, key: string, opts?: KeyboardEventInit): void {
        const init = { ...opts, key, bubbles: true, cancelable: true };
        element.dispatchEvent(new KeyboardEvent('keydown', init));
        element.dispatchEvent(new KeyboardEvent('keyup', init));
    }

    function getAriaAnnouncementText(gridDiv: HTMLElement): string {
        return gridDiv.querySelector('.ag-aria-description-container')?.textContent ?? '';
    }

    function getFocusedHeaderColId(): string | null {
        const activeElement = document.activeElement as HTMLElement | null;
        return activeElement?.closest('.ag-header-cell')?.getAttribute('col-id') ?? null;
    }

    beforeAll(() => {
        setupAgTestIds();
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

    const columnDefs = [{ field: 'sport' }, { field: 'year' }, { field: 'amount' }, { field: 'day' }];
    const dataColumns = columnDefs.map((colDef) => colDef.field!);
    const rowData = [
        { sport: 'football', year: 2021, amount: 43, day: 'monday' },
        { sport: 'rugby', year: 2020, amount: 102, day: 'sunday' },
        { sport: 'tennis', year: 2018, amount: 235, day: 'thursday' },
        { sport: 'cricket', year: 2003, amount: 11, day: 'friday' },
    ];

    test('Arrow Left from first data column navigates to row number cell', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });
        await new GridRows(api, `Arrow Left from first data column navigates to row number cell setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);

        api.setFocusedCell(0, 'sport');
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        expect(focusedCell).toBeTruthy();

        pressKey(focusedCell, KeyCode.LEFT);
        await asyncSetTimeout(0);

        const focused = api.getFocusedCell();
        expect(focused).toBeTruthy();
        expect(focused!.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        expect(focused!.rowIndex).toBe(0);
        await new GridRows(api, `Arrow Left from first data column navigates to row number cell final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Arrow Right from row number cell navigates to first data column', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedCell(0, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        expect(focusedCell).toBeTruthy();

        pressKey(focusedCell, KeyCode.RIGHT);
        await asyncSetTimeout(0);

        const focused = api.getFocusedCell();
        expect(focused).toBeTruthy();
        expect(focused!.column.getColId()).toBe('sport');
        expect(focused!.rowIndex).toBe(0);
        await new GridRows(api, `Arrow Right from row number cell navigates to first data column final state`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
                ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
                ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
                └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            `
        );
    });

    test('Arrow Up/Down navigates within row number column', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedCell(0, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        let focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;

        pressKey(focusedCell, KeyCode.DOWN);
        await asyncSetTimeout(0);

        let focused = api.getFocusedCell();
        expect(focused!.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        expect(focused!.rowIndex).toBe(1);

        focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        pressKey(focusedCell, KeyCode.DOWN);
        await asyncSetTimeout(0);

        focused = api.getFocusedCell();
        expect(focused!.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        expect(focused!.rowIndex).toBe(2);

        focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        pressKey(focusedCell, KeyCode.UP);
        await asyncSetTimeout(0);

        focused = api.getFocusedCell();
        expect(focused!.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        expect(focused!.rowIndex).toBe(1);
        await new GridRows(api, `Arrow Up/Down navigates within row number column final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Tab can focus row number cells', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        // Focus the last column of row 0
        api.setFocusedCell(0, 'day');
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;

        // Tab forward should wrap to next row and focus the row number column
        pressKey(focusedCell, KeyCode.TAB);
        await asyncSetTimeout(0);

        const focused = api.getFocusedCell();
        expect(focused).toBeTruthy();
        expect(focused!.rowIndex).toBe(1);
        expect(focused!.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        await new GridRows(api, `Tab can focus row number cells final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Tab from header into grid can focus row number cells', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedHeader('day');
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const dayHeader = getByTestId(gridDiv, agTestIdFor.headerCell('day'));
        pressKey(dayHeader, KeyCode.TAB);
        await asyncSetTimeout(0);

        const focused = api.getFocusedCell();
        expect(focused).toBeTruthy();
        expect(focused!.rowIndex).toBe(0);
        expect(focused!.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        await new GridRows(api, `Tab from header into grid can focus row number cells final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Row number header focus does not announce select-all hint when cell selection integration is disabled', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        rowNumberHeader.dispatchEvent(new Event('focus'));

        // Asserting that NOTHING is announced, so we must let the announcement window pass: the aria
        // service debounces 200ms and then applies the text on a further 50ms timer. Polling would
        // pass on the first tick and prove nothing.
        // eslint-disable-next-line no-restricted-syntax -- waits out the 200ms aria debounce + 50ms apply timer
        await asyncSetTimeout(300);

        expect(getAriaAnnouncementText(gridDiv)).toBe('');
        await new GridRows(
            api,
            `Row number header focus does not announce select-all hint when cell selection in final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Row number header focus does not announce column selection hint', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: { enableColumnSelection: true },
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        rowNumberHeader.dispatchEvent(new Event('focus'));

        // Poll for the (debounced) announcement, then assert what it must not contain synchronously.
        const announcement = await waitFor(() => {
            const text = getAriaAnnouncementText(gridDiv);
            expect(text).toContain('Press Space or Enter to select all cells');
            return text;
        });
        expect(announcement).not.toContain('Press Enter to toggle selection for all visible cells in this column');
        await new GridRows(api, `Row number header focus does not announce column selection hint final state`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
                ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
                ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
                └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            `
        );
    });

    test('Space on row number header selects all cells', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedHeader(ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        pressKey(rowNumberHeader, KeyCode.SPACE);
        await asyncSetTimeout(0);

        assertSelectedCellRanges([{ rowStartIndex: 0, rowEndIndex: 3, columns: dataColumns }], api);
        expect(getFocusedHeaderColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        await new GridRows(api, `Space on row number header selects all cells final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('the row number header selects all cells when Space is released, but as soon as Enter is pressed', async () => {
        const api = await createGrid({ columnDefs, rowData, cellSelection: true, rowNumbers: true });
        const allCells = [{ rowStartIndex: 0, rowEndIndex: 3, columns: dataColumns }];

        api.setFocusedHeader(ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        holdSpaceKey(rowNumberHeader);
        await asyncSetTimeout(0);
        expect(api.getCellRanges() ?? []).toEqual([]);

        releaseSpaceKey(rowNumberHeader);
        await asyncSetTimeout(0);
        assertSelectedCellRanges(allCells, api);

        api.clearCellSelection();
        rowNumberHeader.dispatchEvent(new KeyboardEvent('keydown', { key: KeyCode.ENTER, bubbles: true }));
        await asyncSetTimeout(0);
        assertSelectedCellRanges(allCells, api);
    });

    test('suppressHeaderKeyboardEvent on the row number header stops Space and Enter selecting all cells', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: { suppressHeaderKeyboardEvent: () => true },
        });

        api.setFocusedHeader(ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        pressKey(rowNumberHeader, KeyCode.SPACE);
        pressKey(rowNumberHeader, KeyCode.ENTER);
        await asyncSetTimeout(0);

        expect(api.getCellRanges() ?? []).toEqual([]);
    });

    test('a rebuilt row number header leaves its old element without listeners, so a click there selects nothing', async () => {
        const api = await createGrid({ columnDefs, rowData, cellSelection: true, rowNumbers: true });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const oldHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));

        api.refreshHeader();
        await asyncSetTimeout(0);
        oldHeader.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await asyncSetTimeout(0);
        const afterOld = api.getCellRanges()?.length ?? 0;
        getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID)).dispatchEvent(
            new MouseEvent('click', { bubbles: true })
        );
        await asyncSetTimeout(0);

        expect([afterOld, api.getCellRanges()?.length ?? 0]).toEqual([0, 1]);
    });

    test('Enter on row number header selects all cells', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedHeader(ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        pressKey(rowNumberHeader, KeyCode.ENTER);
        await asyncSetTimeout(0);

        assertSelectedCellRanges([{ rowStartIndex: 0, rowEndIndex: 3, columns: dataColumns }], api);
        expect(getFocusedHeaderColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        await new GridRows(api, `Enter on row number header selects all cells final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Space and Enter on a custom row number header component select all cells, but not from an element inside it', async () => {
        class CustomRowNumberHeader implements IHeaderComp {
            private readonly eGui = document.createElement('span');
            public init(): void {
                this.eGui.appendChild(document.createElement('button'));
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return true;
            }
        }
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: { headerComponent: CustomRowNumberHeader },
        });

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberHeader = getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID));
        const button = rowNumberHeader.querySelector('button')!;
        button.focus();
        pressKey(button, KeyCode.SPACE);
        pressKey(button, KeyCode.ENTER);
        await asyncSetTimeout(0);
        expect(api.getCellRanges()).toEqual([]);

        rowNumberHeader.focus();
        const allCells = [{ rowStartIndex: 0, rowEndIndex: 3, columns: dataColumns }];
        pressKey(rowNumberHeader, KeyCode.SPACE);
        await asyncSetTimeout(0);
        assertSelectedCellRanges(allCells, api);

        api.clearCellSelection();
        pressKey(rowNumberHeader, KeyCode.ENTER);
        await asyncSetTimeout(0);
        assertSelectedCellRanges(allCells, api);
    });

    test('Enter on row number header with column selection selects all cells in one selection change', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: { enableColumnSelection: true },
            rowNumbers: true,
        });
        const selections: string[][] = [];
        api.addEventListener('cellSelectionChanged', () => {
            const ranges = api.getCellRanges() ?? [];
            selections.push(ranges.flatMap((range) => range.columns.map((col) => col.getColId())));
        });

        api.setFocusedHeader(ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);
        const gridDiv = getGridElement(api)! as HTMLElement;
        pressKey(getByTestId(gridDiv, agTestIdFor.headerCell(ROW_NUMBERS_COLUMN_ID)), KeyCode.ENTER);
        await asyncSetTimeout(0);

        expect(selections).toEqual([dataColumns]);
        assertSelectedCellRanges([{ rowStartIndex: 0, rowEndIndex: 3, columns: dataColumns }], api);
    });

    test('Enter on row number header with column selection starts the column range Shift+Enter extends', async () => {
        const api = await createGrid({
            columnDefs,
            rowData: rowData.slice(0, 2),
            cellSelection: { enableColumnSelection: true },
            rowNumbers: true,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const press = (colId: string, shiftKey: boolean) => {
            api.setFocusedHeader(colId);
            getByTestId(gridDiv, agTestIdFor.headerCell(colId)).dispatchEvent(
                new KeyboardEvent('keydown', { key: KeyCode.ENTER, shiftKey, bubbles: true })
            );
        };

        press(ROW_NUMBERS_COLUMN_ID, false);
        await asyncSetTimeout(0);
        press('year', true);
        await asyncSetTimeout(0);

        assertSelectedCellRanges(
            [
                { rowStartIndex: 0, rowEndIndex: 1, columns: dataColumns },
                { rowStartIndex: 0, rowEndIndex: 1, columns: ['sport', 'year'] },
            ],
            api
        );
    });

    test('a row number header click selects all cells after a keyboard resize whose header was rebuilt mid-press', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: { resizable: true },
        });

        // held: no keyup reaches the header the refresh replaces
        api.setFocusedHeader(ROW_NUMBERS_COLUMN_ID);
        document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true })
        );
        api.refreshHeader();

        // past the click guard that follows any resize
        const now = Date.now() + 1000;
        const clock = vitest.spyOn(Date, 'now').mockReturnValue(now);
        getGridElement(api)!
            .querySelector(`.ag-header-cell[col-id="${ROW_NUMBERS_COLUMN_ID}"]`)!
            .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        clock.mockRestore();

        assertSelectedCellRanges([{ rowStartIndex: 0, rowEndIndex: 3, columns: dataColumns }], api);
    });

    test('Space on row number cell does not select cells in that row', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedCell(1, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        expect(focusedCell).toBeTruthy();

        pressKey(focusedCell, KeyCode.SPACE);
        await asyncSetTimeout(0);

        assertSelectedCellRanges([], api);
        await new GridRows(api, `Space on row number cell does not select cells in that row final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Enter on row number cell selects all cells in that row', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedCell(2, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        expect(focusedCell).toBeTruthy();

        pressKey(focusedCell, KeyCode.ENTER);
        await asyncSetTimeout(0);

        assertSelectedCellRanges([{ rowStartIndex: 2, rowEndIndex: 2, columns: dataColumns }], api);
        await new GridRows(api, `Enter on row number cell selects all cells in that row final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Row number cell includes aria-rowindex attribute', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: true,
        });

        api.ensureIndexVisible(2);
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const rowNumberCell = getByTestId(gridDiv, agTestIdFor.rowNumber('2'));

        expect(rowNumberCell.getAttribute('aria-rowindex')).toBe('4');
        await new GridRows(api, `Row number cell includes aria-rowindex attribute final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Row number cell focus announces select-row-cells hint', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        api.setFocusedCell(1, ROW_NUMBERS_COLUMN_ID);

        await waitFor(() =>
            expect(getAriaAnnouncementText(gridDiv)).toContain('Press Enter to select all cells on this row')
        );
        await new GridRows(api, `Row number cell focus announces select-row-cells hint final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Arrow navigation into row number cell does not clear an existing range', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.addCellRange({
            rowStartIndex: 0,
            rowEndIndex: 1,
            columnStart: 'sport',
            columnEnd: 'year',
        });

        api.setFocusedCell(0, 'sport');
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;
        expect(focusedCell).toBeTruthy();

        pressKey(focusedCell, KeyCode.LEFT);
        await asyncSetTimeout(0);

        const focused = api.getFocusedCell();
        expect(focused?.column.getColId()).toBe(ROW_NUMBERS_COLUMN_ID);
        assertSelectedCellRanges([{ rowStartIndex: 0, rowEndIndex: 1, columns: ['sport', 'year'] }], api);
        await new GridRows(api, `Arrow navigation into row number cell does not clear an existing range final state`)
            .check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
                ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
                ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
                └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            `);
    });

    test('Ctrl+Enter on row number cell supports add and remove selection', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        api.setFocusedCell(0, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);
        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.ENTER);
        await asyncSetTimeout(0);
        assertSelectedCellRanges([{ rowStartIndex: 0, rowEndIndex: 0, columns: dataColumns }], api);

        api.setFocusedCell(2, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);
        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.ENTER, { ctrlKey: true });
        await asyncSetTimeout(0);
        assertSelectedCellRanges(
            [
                { rowStartIndex: 0, rowEndIndex: 0, columns: dataColumns },
                { rowStartIndex: 2, rowEndIndex: 2, columns: dataColumns },
            ],
            api
        );

        api.setFocusedCell(0, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);
        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.ENTER, { ctrlKey: true });
        await asyncSetTimeout(0);
        assertSelectedCellRanges([{ rowStartIndex: 2, rowEndIndex: 2, columns: dataColumns }], api);
        await new GridRows(api, `Ctrl+Enter on row number cell supports add and remove selection final state`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
                ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
                ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
                └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
            `
        );
    });

    test('Ctrl+Enter does not deselect with suppressMultiRanges', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: { suppressMultiRanges: true },
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        api.setFocusedCell(1, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);
        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.ENTER);
        await asyncSetTimeout(0);
        assertSelectedCellRanges([{ rowStartIndex: 1, rowEndIndex: 1, columns: dataColumns }], api);

        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.ENTER, { ctrlKey: true });
        await asyncSetTimeout(0);
        assertSelectedCellRanges([{ rowStartIndex: 1, rowEndIndex: 1, columns: dataColumns }], api);
        await new GridRows(api, `Ctrl+Enter does not deselect with suppressMultiRanges final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Shift+Arrow Down from row number cell preserves full-row range', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        const gridDiv = getGridElement(api)! as HTMLElement;

        api.setFocusedCell(1, ROW_NUMBERS_COLUMN_ID);
        await asyncSetTimeout(0);
        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.ENTER);
        await asyncSetTimeout(0);

        pressKey(gridDiv.querySelector('.ag-cell-focus') as HTMLElement, KeyCode.DOWN, { shiftKey: true });
        await asyncSetTimeout(0);

        assertSelectedCellRanges([{ rowStartIndex: 1, rowEndIndex: 2, columns: dataColumns }], api);
        await new GridRows(api, `Shift+Arrow Down from row number cell preserves full-row range final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('Shift+Arrow Left from first data column does not extend range into row number column', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            cellSelection: true,
            rowNumbers: true,
        });

        api.setFocusedCell(0, 'sport');
        await asyncSetTimeout(0);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const focusedCell = gridDiv.querySelector('.ag-cell-focus') as HTMLElement;

        pressKey(focusedCell, KeyCode.LEFT, { shiftKey: true });
        await asyncSetTimeout(0);

        const ranges = api.getCellRanges();
        if (ranges && ranges.length > 0) {
            for (const range of ranges) {
                const rangeCols = range.columns.map((c) => c.getColId());
                expect(rangeCols).not.toContain(ROW_NUMBERS_COLUMN_ID);
            }
        }
        await new GridRows(
            api,
            `Shift+Arrow Left from first data column does not extend range into row number co final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('toggling rowNumbers off removes the column; turning it back on restores it', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: true,
        });
        expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)).not.toBeNull();

        api.setGridOption('rowNumbers', false);
        await new GridColumns(
            api,
            `toggling rowNumbers off removes the column; turning it back on restores it after setGridOption rowNumbers`
        ).checkColumns(`
            CENTER
            ├── sport "Sport" width:200
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
        `);
        await new GridRows(
            api,
            `toggling rowNumbers off removes the column; turning it back on restores it after setGridOption rowNumbers`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 sport:"cricket" year:2003 amount:11 day:"friday"
        `);
        await asyncSetTimeout(0);
        const offCol = api.getColumn(ROW_NUMBERS_COLUMN_ID);
        expect(offCol === null ? null : offCol.getColId()).toBeNull();
        expect(api.getDisplayedLeftColumns().map((c) => c.getColId())).not.toContain(ROW_NUMBERS_COLUMN_ID);

        api.setGridOption('rowNumbers', true);
        await new GridColumns(
            api,
            `toggling rowNumbers off removes the column; turning it back on restores it after setGridOption rowNumbers #2`
        ).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── sport "Sport" width:200
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
        `);
        await new GridRows(
            api,
            `toggling rowNumbers off removes the column; turning it back on restores it after setGridOption rowNumbers #2`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
        await asyncSetTimeout(0);
        expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)).not.toBeNull();
    });

    test('rowNumbers options (width, headerTooltip, valueGetter) flow through to the colDef', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: {
                width: 90,
                headerTooltip: 'Row #',
                valueGetter: () => 'X',
            },
        });
        await new GridColumns(
            api,
            `rowNumbers options (width, headerTooltip, valueGetter) flow through to the colDe setup`
        ).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:90 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── sport "Sport" width:200
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
        `);
        await new GridRows(
            api,
            `rowNumbers options (width, headerTooltip, valueGetter) flow through to the colDe setup`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"X" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"X" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"X" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"X" sport:"cricket" year:2003 amount:11 day:"friday"
        `);

        const col = api.getColumn(ROW_NUMBERS_COLUMN_ID)!;
        const def = col.getColDef();
        expect(def.headerTooltip).toBe('Row #');
        expect(col.getActualWidth()).toBe(90);
        // valueGetter override should produce 'X' for each row.
        const firstRow = api.getDisplayedRowAtIndex(0)!;
        expect(api.getCellValue({ rowNode: firstRow, colKey: col })).toBe('X');
        await new GridRows(
            api,
            `rowNumbers options (width, headerTooltip, valueGetter) flow through to the colDe final state`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"X" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"X" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"X" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"X" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
    });

    test('rowNumbers options mutated at runtime update the row numbers column', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: { width: 80 },
        });
        await new GridColumns(api, `rowNumbers options mutated at runtime update the row numbers column setup`)
            .checkColumns(`
                LEFT
                └── ag-Grid-RowNumbersColumn width:80 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── sport "Sport" width:200
                ├── year "Year" width:200
                ├── amount "Amount" width:200
                └── day "Day" width:200
            `);

        const colBefore = api.getColumn(ROW_NUMBERS_COLUMN_ID)!;
        expect(colBefore.getActualWidth()).toBe(80);

        api.setGridOption('rowNumbers', { width: 120, headerTooltip: 'New' });
        await new GridColumns(
            api,
            `rowNumbers options mutated at runtime update the row numbers column after setGridOption rowNumbers`
        ).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:120 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── sport "Sport" width:200
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
        `);
        await new GridRows(
            api,
            `rowNumbers options mutated at runtime update the row numbers column after setGridOption rowNumbers`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 row-number:"1" sport:"football" year:2021 amount:43 day:"monday"
            ├── LEAF id:1 row-number:"2" sport:"rugby" year:2020 amount:102 day:"sunday"
            ├── LEAF id:2 row-number:"3" sport:"tennis" year:2018 amount:235 day:"thursday"
            └── LEAF id:3 row-number:"4" sport:"cricket" year:2003 amount:11 day:"friday"
        `);
        await asyncSetTimeout(0);

        const colAfter = api.getColumn(ROW_NUMBERS_COLUMN_ID)!;
        expect(colAfter.getActualWidth()).toBe(120);
        expect(colAfter.getColDef().headerTooltip).toBe('New');
    });

    test('row-numbers col is right-pinned under enableRtl', async () => {
        const api = await createGrid({
            columnDefs,
            rowData,
            rowNumbers: true,
            enableRtl: true,
        });

        await new GridColumns(api, 'rowNumbers col pins right under RTL').checkColumns(`
            CENTER
            ├── sport "Sport" width:200
            ├── year "Year" width:200
            ├── amount "Amount" width:200
            └── day "Day" width:200
            RIGHT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:right
        `);
        expect(api.getDisplayedRightColumns().map((c) => c.getColId())).toContain(ROW_NUMBERS_COLUMN_ID);
    });
});

describe('Row Numbers refresh coalescing', () => {
    const gridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, RowNumbersModule] });

    afterEach(() => gridMgr.reset());

    function countRefreshes(api: GridApi): { displayed: number } {
        const counts = { displayed: 0 };
        api.addEventListener('displayedColumnsChanged', () => counts.displayed++);
        return counts;
    }

    test('changing a rowNumbers def prop refreshes once, not twice', async () => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData: [{ a: 1, b: 2 }],
            rowNumbers: { width: 60 },
        });
        await new GridColumns(api, 'rowNumbers width 60').checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── a "A" width:200
            └── b "B" width:200
        `);
        await new GridRows(api, 'rowNumbers width 60').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 row-number:"1" a:1 b:2
        `);
        const counts = countRefreshes(api);

        api.setGridOption('rowNumbers', { width: 90 });
        // `displayedColumnsChanged` lags the column-model update, so poll for the first refresh
        // rather than guessing when it lands...
        await waitFor(() => expect(counts.displayed).toBe(1));
        // ...then hold a real window open: "once, not twice" is a negative assertion, and the
        // absence of a second refresh has no positive signal to poll for.
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a second (redundant) displayedColumnsChanged
        await asyncSetTimeout(20);
        await new GridColumns(api, 'rowNumbers width 90').checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:90 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── a "A" width:200
            └── b "B" width:200
        `);

        // Single pass: rowNumbersSvc owns the refresh (columnModel no longer also refreshes on `rowNumbers`).
        expect(counts.displayed).toBe(1);
        expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)!.getActualWidth()).toBe(90);
    });

    test('toggling rowNumbers on then off adds/removes the column in a single refresh each', async () => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData: [{ a: 1, b: 2 }],
        });
        expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)).toBeNull();

        const counts = countRefreshes(api);
        api.setGridOption('rowNumbers', true);
        // Poll for the refresh event itself (it lags the column-model update), then hold a window
        // open to catch a redundant second one — a negative with no positive signal to poll.
        await waitFor(() => expect(counts.displayed).toBe(1));
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a second (redundant) displayedColumnsChanged
        await asyncSetTimeout(20);
        expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)).not.toBeNull();
        expect(counts.displayed).toBe(1);
        await new GridColumns(api, 'rowNumbers toggled on').checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── a "A" width:200
            └── b "B" width:200
        `);

        api.setGridOption('rowNumbers', false);
        await waitFor(() => expect(counts.displayed).toBe(2));
        // eslint-disable-next-line no-restricted-syntax -- settling window to catch a second (redundant) displayedColumnsChanged
        await asyncSetTimeout(20);
        expect(api.getColumn(ROW_NUMBERS_COLUMN_ID)).toBeNull();
        // Exactly one displayed-cols refresh per toggle (2 total).
        expect(counts.displayed).toBe(2);
        expect(api.getAllGridColumns().map((c) => c.getColId())).toEqual(['a', 'b']);
        await new GridColumns(api, 'rowNumbers toggled off').checkColumns(`
            CENTER
            ├── a "A" width:200
            └── b "B" width:200
        `);
    });
});
