import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import {
    DragEventDispatcher,
    TestGridsManager,
    accessibleRowCells,
    asyncSetTimeout,
    isHiddenFromAt,
} from 'ag-test-utils';
import { expect } from 'vitest';

import {
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    ScrollApiModule,
    getGridElement,
} from 'ag-grid-community';
import type { ColDef, ColGroupDef, ColumnGroup, GridApi } from 'ag-grid-community';
import { PivotModule, RowNumbersModule } from 'ag-grid-enterprise';

/** Table columns a browser gives a cell: one in Chromium and Firefox, `aria-colspan` in WebKit; none read
 *  `aria-colindex` for placement. */
type Engine = 'chromium' | 'webkit';
const spanOf = (cell: Element, engine: Engine): number =>
    engine === 'webkit' ? Math.max(1, Number(cell.getAttribute('aria-colspan') ?? 1) || 1) : 1;

/** The cell a browser places at table column `column` of `row`: cells go in DOM order, each taking its span. */
const cellAtColumn = (row: Element, column: number, engine: Engine): Element | undefined => {
    let start = 0;
    for (const cell of accessibleRowCells(row)) {
        const end = start + spanOf(cell, engine);
        if (column < end) {
            return cell;
        }
        start = end;
    }
    return undefined;
};

/** The column header cells a browser gives `colId`'s first body cell, top row first. */
const headerCellsOf = (api: GridApi, colId: string, engine: Engine = 'chromium'): Element[] => {
    const grid = getGridElement(api)!;
    const bodyCell = grid.querySelector(`.ag-row [col-id="${colId}"]`)!;
    expect(bodyCell, `no body cell for ${colId}`).not.toBeNull();
    const bodyCells = accessibleRowCells(bodyCell.closest('[role="row"]')!);
    const position = bodyCells.indexOf(bodyCell);
    expect(position, `no body cell for ${colId}`).toBeGreaterThanOrEqual(0);
    let column = 0;
    for (let i = 0; i < position; ++i) {
        column += spanOf(bodyCells[i], engine);
    }

    const headerRows = Array.from(grid.querySelectorAll('.ag-header [role="row"]')).filter(
        (row) => !isHiddenFromAt(row)
    );
    return headerRows.flatMap((row) => {
        const cell = cellAtColumn(row, column, engine);
        return cell?.getAttribute('role') === 'columnheader' ? [cell] : [];
    });
};

/** The column headers a browser announces for `colId`'s first body cell, top row first. */
const announcedHeaders = (api: GridApi, colId: string, engine: Engine = 'chromium'): string[] =>
    headerCellsOf(api, colId, engine).map((cell) => cell.textContent!.trim());

/** The group headers announced above `colId`: every non-empty header but the column's own, which comes last. */
const groupsOf = (api: GridApi, colId: string, engine: Engine = 'chromium') =>
    announcedHeaders(api, colId, engine).filter(Boolean).slice(0, -1);

describe('column group headers in the browser table model', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelApiModule,
            ClientSideRowModelModule,
            ColumnApiModule,
            PivotModule,
            RowNumbersModule,
            ScrollApiModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const sports = ['Alpine Skiing', 'Archery', 'Athletics'];
    const createPivotGrid = (id: string) => {
        const years = [2000, 2004];
        const rowData = ['United States', 'Russia'].flatMap((country, i) =>
            sports.flatMap((sport, j) => years.map((year, k) => ({ country, sport, year, gold: i + j + k })))
        );
        return gridsManager.createGrid(id, {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData,
            // production's default, so new header cells must land in column order without a full reorder
            ensureDomOrder: false,
        });
    };

    test('pivot columns are announced with their own pivot group, and the group column with none', async () => {
        const api = createPivotGrid('pivotAria');
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBeGreaterThan(0));

        // One collapsed pivot group per sport: only its total column is displayed.
        const displayed = api.getAllDisplayedColumns();
        const groupColId = displayed[0].getColId();
        const totalColIdFor = (sport: string) =>
            displayed
                .find((col) => col.getColDef().pivotKeys?.[0] === sport && col.getColDef().pivotTotalColumnIds != null)!
                .getColId();

        await waitFor(() => expect(getGridElement(api)!.querySelector('.ag-header-group-cell')).not.toBeNull());

        // The group column has no column group above it, and each sport's total column is announced with its own
        // sport rather than its left neighbour's.
        expect({
            [groupColId]: groupsOf(api, groupColId),
            ...Object.fromEntries(sports.map((sport) => [sport, groupsOf(api, totalColIdFor(sport))])),
        }).toEqual({
            [groupColId]: [],
            ...Object.fromEntries(sports.map((sport) => [sport, [sport]])),
        });
    });

    test('every column of a multi-column group is announced with that group', async () => {
        const api = gridsManager.createGrid('plainGroupsAria', {
            columnDefs: [
                { headerName: 'GrpAthlete', children: [{ field: 'athlete' }, { field: 'age' }] },
                { headerName: 'GrpMedals', children: [{ field: 'gold' }, { field: 'silver' }, { field: 'bronze' }] },
            ],
            rowData: [{ athlete: 'A', age: 20, gold: 1, silver: 2, bronze: 3 }],
        });
        await waitFor(() => expect(getGridElement(api)!.querySelector('.ag-header-group-cell')).not.toBeNull());

        const cols = ['athlete', 'age', 'gold', 'silver', 'bronze'];
        const expected = {
            athlete: ['GrpAthlete'],
            age: ['GrpAthlete'],
            gold: ['GrpMedals'],
            silver: ['GrpMedals'],
            bronze: ['GrpMedals'],
        };
        for (const engine of ['chromium', 'webkit'] as const) {
            expect(
                Object.fromEntries(cols.map((col) => [col, groupsOf(api, col, engine)])),
                `announced in ${engine}`
            ).toEqual(expected);
        }
    });

    test('a collapsed group is not stretched over the columns it hides (WebKit honours aria-colspan)', async () => {
        const api = gridsManager.createGrid('collapsedGroupAria', {
            columnDefs: [
                {
                    headerName: 'G1',
                    children: [
                        { field: 'a' },
                        { field: 'b', columnGroupShow: 'open' },
                        { field: 'c', columnGroupShow: 'open' },
                    ],
                },
                { headerName: 'G2', children: [{ field: 'd' }, { field: 'e' }] },
            ],
            rowData: [{ a: 1, b: 2, c: 3, d: 4, e: 5 }],
        });
        await waitFor(() => expect(getGridElement(api)!.querySelector('.ag-header-group-cell')).not.toBeNull());

        for (const engine of ['chromium', 'webkit'] as const) {
            expect(
                Object.fromEntries(['a', 'd', 'e'].map((col) => [col, groupsOf(api, col, engine)])),
                `announced in ${engine}`
            ).toEqual({ a: ['G1'], d: ['G2'], e: ['G2'] });
        }
    });

    test('scrolled with column virtualisation, each drawn column is announced with its own group', async () => {
        // G0 measures its header height, so its cell stays drawn after it scrolls out of view
        const api = gridsManager.createGrid('virtualGroupsAria', {
            columnDefs: Array.from({ length: 8 }, (_, g) => ({
                headerName: `G${g}`,
                autoHeaderHeight: g === 0,
                children: Array.from({ length: 3 }, (_, c) => ({
                    colId: `g${g}c${c}`,
                    headerName: `g${g}c${c}`,
                    width: 200,
                })),
            })),
            rowData: [{}],
            suppressColumnVirtualisation: false,
            ensureDomOrder: false,
        });
        await waitFor(() => expect(api.getHorizontalPixelRange().right).toBeGreaterThan(0));

        // leaves G0 wholly, and the first column of a later group, left of the view
        api.ensureColumnVisible('g4c1', 'start');
        await waitFor(() => expect(api.getAllDisplayedVirtualColumns()[0].getColId()).not.toMatch(/^g[0-2]/));
        const drawn = () =>
            Array.from(getGridElement(api)!.querySelectorAll('[role="gridcell"][col-id]'), (cell) =>
                cell.getAttribute('col-id')!
            );
        await waitFor(() => expect(drawn()).toEqual(api.getAllDisplayedVirtualColumns().map((col) => col.getColId())));
        expect(drawn()[0]).not.toMatch(/c0$/);

        const ownGroup = (colId: string) => [`G${colId[1]}`];
        expect(Object.fromEntries(drawn().map((colId) => [colId, groupsOf(api, colId)]))).toEqual(
            Object.fromEntries(drawn().map((colId) => [colId, ownGroup(colId)]))
        );
    });

    test.each(['body', 'header'] as const)(
        'retained header groups follow focus moving to another %s cell',
        async (target) => {
            const api = gridsManager.createGrid('retainedFocusAria', {
                columnDefs: Array.from({ length: 8 }, (_, g) => ({
                    headerName: `G${g}`,
                    children: Array.from({ length: 3 }, (_, c) => ({
                        colId: `g${g}c${c}`,
                        headerName: `C${g}${c}`,
                        width: 200,
                    })),
                })),
                rowData: [{}],
                suppressColumnVirtualisation: false,
                ensureDomOrder: false,
            });
            const grid = getGridElement(api)!;
            await waitFor(() => expect(grid.querySelector('.ag-header-cell[col-id="g0c1"]')).not.toBeNull());

            api.setFocusedHeader('g0c1');
            api.ensureColumnVisible('g6c1', 'start');
            await waitFor(() => expect(grid.querySelector('.ag-header-cell[col-id="g6c1"]')).not.toBeNull());

            const columnCells = accessibleRowCells(grid.querySelector('.ag-header-row-column')!);
            const focusedIndex = columnCells.findIndex((cell) => cell.getAttribute('col-id') === 'g0c1');
            expect(focusedIndex).toBeGreaterThanOrEqual(0);
            const groupCells = accessibleRowCells(grid.querySelector('.ag-header-row-group')!);
            expect({ count: groupCells.length, aboveFocused: groupCells[focusedIndex]?.textContent?.trim() }).toEqual({
                count: columnCells.length,
                aboveFocused: 'G0',
            });

            const nextFocus = grid.querySelector<HTMLElement>(
                target === 'body' ? '.ag-row [col-id="g6c1"]' : '.ag-header-cell[col-id="g6c1"]'
            )!;
            nextFocus.focus();
            await waitFor(() => expect(document.activeElement).toBe(nextFocus));
            await waitFor(() => {
                const bodyCells = accessibleRowCells(grid.querySelector('.ag-row')!);
                for (const cell of bodyCells) {
                    const colId = cell.getAttribute('col-id')!;
                    expect(groupsOf(api, colId)).toEqual([`G${colId[1]}`]);
                }
                expect(grid.querySelector('.ag-header-cell[col-id="g0c1"]')).toBeNull();
            });
        }
    );

    test('an expanded pivot group announces its own sport over each of its columns, without ensureDomOrder', async () => {
        const api = createPivotGrid('pivotExpandedAria');
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBeGreaterThan(0));
        await waitFor(() => expect(getGridElement(api)!.querySelector('.ag-header-group-cell')).not.toBeNull());

        const alpine = api
            .getAllDisplayedColumnGroups()!
            .find((group) => 'getGroupId' in group && group.getColGroupDef()?.headerName === sports[0]);
        expect(alpine, 'Alpine Skiing pivot group').toBeDefined();
        api.setColumnGroupOpened((alpine as ColumnGroup).getGroupId(), true);

        const alpineCols = () =>
            api.getAllDisplayedColumns().filter((col) => col.getColDef().pivotKeys?.[0] === sports[0]);
        await waitFor(() => expect(alpineCols().length).toBeGreaterThan(1));
        await waitFor(() =>
            expect(
                alpineCols().every((col) =>
                    getGridElement(api)!.querySelector(`[role="gridcell"][col-id="${col.getColId()}"]`)
                )
            ).toBe(true)
        );

        const archeryTotal = api
            .getAllDisplayedColumns()
            .find((col) => col.getColDef().pivotKeys?.[0] === sports[1])!
            .getColId();
        // Each column is announced with its pivot keys over its own column header (matched by col-id, as every
        // pivot column's header reads the same), so the new header cells went in at their columns, not at the end.
        const announced = (colId: string) => {
            const cells = headerCellsOf(api, colId).filter((cell) => cell.textContent!.trim());
            const own = cells.pop();
            return [...cells.map((cell) => cell.textContent!.trim()), own?.getAttribute('col-id')];
        };
        const expected = (colId: string) => [...api.getColumn(colId)!.getColDef().pivotKeys!, colId];
        expect({
            alpine: alpineCols().map((col) => announced(col.getColId())),
            archery: announced(archeryTotal),
        }).toEqual({
            alpine: alpineCols().map((col) => expected(col.getColId())),
            archery: expected(archeryTotal),
        });
    });
    const mixedColumnDefs = (): (ColDef | ColGroupDef)[] => [
        { groupId: 'g', headerName: 'G', children: [{ field: 'a', pinned: 'left' }, { field: 'b' }, { field: 'c' }] },
        { field: 'u' },
        { field: 'v', suppressSpanHeaderHeight: true },
        {
            groupId: 'top',
            headerName: 'Top',
            children: [
                { headerName: 'Mid', children: [{ field: 'x' }, { field: 'y' }] },
                { field: 'z1' },
                { field: 'z2' },
            ],
        },
    ];
    const mixedGroups = {
        a: ['G'],
        b: ['G'],
        c: ['G'],
        u: [],
        v: [],
        x: ['Top', 'Mid'],
        y: ['Top', 'Mid'],
        z1: ['Top'],
        z2: ['Top'],
    };

    test('pinned lanes, service and ungrouped columns, rendered padding and shallower leaves each keep their own groups', async () => {
        const api = gridsManager.createGrid('mixedAria', {
            columnDefs: mixedColumnDefs(),
            rowData: [{}],
            rowNumbers: true,
            ensureDomOrder: false,
        });
        await waitFor(() =>
            expect(getGridElement(api)!.querySelector('[role="gridcell"][col-id="z2"]')).not.toBeNull()
        );

        const cols = ['ag-Grid-RowNumbersColumn', ...Object.keys(mixedGroups)];
        const expected = { 'ag-Grid-RowNumbersColumn': [], ...mixedGroups };
        for (const engine of ['chromium', 'webkit'] as const) {
            expect(
                Object.fromEntries(cols.map((col) => [col, groupsOf(api, col, engine)])),
                `announced in ${engine}`
            ).toEqual(expected);
        }
    });

    test.each([false, true])(
        'each hidden cell is placed at its own column, as a screen reader scrolls it into view (enableRtl: %s)',
        async (enableRtl) => {
            const api = gridsManager.createGrid('placedAria', {
                columnDefs: mixedColumnDefs(),
                rowData: [{}],
                rowNumbers: true,
                enableRtl,
            });
            const grid = getGridElement(api)!;
            await waitFor(() => expect(grid.querySelector('.ag-header-aria-cell')).not.toBeNull());

            const placement = (cell: HTMLElement) => ({ left: cell.style.left, right: cell.style.right });
            const placed = Array.from(grid.querySelectorAll<HTMLElement>('.ag-header-aria-cell'), (cell) => {
                const column = grid.querySelector<HTMLElement>(
                    `.ag-header-row-column [aria-colindex="${cell.getAttribute('aria-colindex')}"]`
                )!;
                return { cell: placement(cell), column: placement(column) };
            });
            expect(placed.length).toBeGreaterThan(5);
            expect(placed.map(({ cell }) => cell)).toEqual(placed.map(({ column }) => column));
        }
    );

    test('renaming a group renames the hidden cells repeating its name', async () => {
        const api = gridsManager.createGrid('renameAria', {
            columnDefs: mixedColumnDefs(),
            rowData: [{}],
        });
        await waitFor(() => expect(groupsOf(api, 'y')).toEqual(['Top', 'Mid']));

        const renamed = mixedColumnDefs();
        renamed[3].headerName = 'Renamed';
        api.setGridOption('columnDefs', renamed);

        await waitFor(() =>
            expect(['x', 'y', 'z1', 'z2'].map((col) => groupsOf(api, col)[0])).toEqual([
                'Renamed',
                'Renamed',
                'Renamed',
                'Renamed',
            ])
        );
    });

    test('the hidden cells take no focus, and keyboard navigation visits only the visible header cells', async () => {
        const api = gridsManager.createGrid('focusAria', {
            columnDefs: mixedColumnDefs(),
            rowData: [{}],
        });
        const grid = getGridElement(api)!;
        await waitFor(() => expect(grid.querySelector('.ag-header-aria-cell')).not.toBeNull());
        expect(Array.from(grid.querySelectorAll('.ag-header-aria-cell[tabindex]'))).toEqual([]);

        const centreG = grid.querySelectorAll<HTMLElement>('.ag-header-group-cell[col-id^="g"]')[1];
        centreG.focus();
        const user = userEvent.setup();
        const visited: (string | null)[] = [];
        for (let i = 0; i < 3; ++i) {
            await user.keyboard('{ArrowRight}');
            visited.push(document.activeElement!.getAttribute('col-id'));
        }
        // u spans the header height; v's padding cell is drawn as it does not
        expect(visited).toEqual(['u', '4_0', 'top_0']);
    });

    test('a pinned column goes into its lane in column order, as in the body', async () => {
        const api = gridsManager.createGrid('pinOrderAria', {
            columnDefs: [{ field: 'p' }, { field: 'q' }, { field: 'r' }],
            rowData: [{}],
            ensureDomOrder: false,
        });
        const grid = getGridElement(api)!;
        await waitFor(() => expect(grid.querySelector('[role="gridcell"][col-id="r"]')).not.toBeNull());

        api.setColumnsPinned(['r'], 'left');
        api.setColumnsPinned(['p'], 'left');
        const leftLane = (selector: string) =>
            Array.from(grid.querySelectorAll(`${selector} .ag-grid-pinned-left-cells [col-id]`), (cell) =>
                cell.getAttribute('col-id')
            );
        await waitFor(() => expect(leftLane('.ag-row')).toHaveLength(2));
        const leftCols = api.getDisplayedLeftColumns().map((col) => col.getColId());
        expect({ header: leftLane('.ag-header-row-column'), body: leftLane('.ag-row') }).toEqual({
            header: leftCols,
            body: leftCols,
        });
    });

    const medalColumnDefs = (): (ColDef | ColGroupDef)[] => [
        { groupId: 'nc', headerName: 'Name & Country', children: [{ field: 'athlete' }, { field: 'country' }] },
        {
            groupId: 'sr',
            headerName: 'Sports Results',
            children: [
                { columnGroupShow: 'closed', field: 'total' },
                { columnGroupShow: 'open', field: 'gold' },
                { columnGroupShow: 'open', field: 'silver' },
                { columnGroupShow: 'open', field: 'bronze' },
            ],
        },
    ];
    const createMedalGrid = (id: string) =>
        gridsManager.createGrid(id, {
            columnDefs: medalColumnDefs(),
            rowData: [{ athlete: 'A', country: 'C', total: 6, gold: 1, silver: 2, bronze: 3 }],
            getRowId: (params) => params.data.athlete,
            // production's default, so drawn cells keep their place while columns move
            ensureDomOrder: false,
        });
    /** Each header and body row's cells, by col-id, in DOM order. */
    const rowsColIds = (api: GridApi) =>
        Array.from(getGridElement(api)!.querySelectorAll('.ag-header-row-column, .ag-row'), (row) =>
            Array.from(row.querySelectorAll('[col-id]'), (cell) => cell.getAttribute('col-id'))
        );
    const sportsResultsCell = (api: GridApi) =>
        getGridElement(api)!.querySelector<HTMLElement>('.ag-header-group-cell[col-id^="sr_"]')!;

    test('after a group is dragged before another, every header and body row is in column order, and each column is announced with its own group', async () => {
        const api = createMedalGrid('groupDragAria');
        await waitFor(() => expect(groupsOf(api, 'total')).toEqual(['Sports Results']));

        const viewport = getGridElement(api)!.querySelector('.ag-grid-viewport')!;
        const dispatcher = new DragEventDispatcher('mouse', null, false);
        try {
            await dispatcher.startDrag(sportsResultsCell(api), 500, 100);
            for (let x = 500; x >= 0; x -= 40) {
                await dispatcher.movePointer(viewport, x, 100);
            }
            await dispatcher.finishDrag(viewport);
        } finally {
            dispatcher.reset();
        }
        expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['total', 'athlete', 'country']);
        // a row drawn after the move goes in column order from the start, so the rows drawn before must follow it
        api.applyTransaction({ add: [{ athlete: 'B', country: 'D', total: 1 }] });

        const columnOrder = ['total', 'athlete', 'country'];
        await waitFor(() => expect(rowsColIds(api)).toEqual([columnOrder, columnOrder, columnOrder]));
        expect(columnOrder.map((colId) => groupsOf(api, colId))).toEqual([
            ['Sports Results'],
            ['Name & Country'],
            ['Name & Country'],
        ]);
    });

    test('after a moved group expands, each of its columns is announced with it', async () => {
        const api = createMedalGrid('movedGroupExpandAria');
        await waitFor(() => expect(groupsOf(api, 'total')).toEqual(['Sports Results']));

        // the state the grid starts from is applied without animation until the next turn
        await asyncSetTimeout(0);
        api.moveColumns(['total', 'gold', 'silver', 'bronze'], 0);
        // drawn cells keep their place while they slide
        expect(rowsColIds(api)).toEqual([
            ['athlete', 'country', 'total'],
            ['athlete', 'country', 'total'],
        ]);
        api.setColumnGroupOpened('sr', true);

        await waitFor(() =>
            expect(['gold', 'silver', 'bronze', 'athlete', 'country'].map((colId) => groupsOf(api, colId))).toEqual([
                ['Sports Results'],
                ['Sports Results'],
                ['Sports Results'],
                ['Name & Country'],
                ['Name & Country'],
            ])
        );
    });

    test('a header moved by keyboard keeps focus as its row is put in column order', async () => {
        const api = createMedalGrid('keyboardMoveAria');
        await waitFor(() => expect(groupsOf(api, 'total')).toEqual(['Sports Results']));

        const moved = sportsResultsCell(api);
        moved.focus();
        const user = userEvent.setup();
        await user.keyboard('{Shift>}{ArrowLeft}{/Shift}');
        await waitFor(() =>
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).not.toEqual([
                'athlete',
                'country',
                'total',
            ])
        );

        const columnOrder = api.getAllDisplayedColumns().map((col) => col.getColId());
        await waitFor(() => expect(rowsColIds(api)).toEqual([columnOrder, columnOrder]));
        expect(document.activeElement).toBe(moved);
    });
});
