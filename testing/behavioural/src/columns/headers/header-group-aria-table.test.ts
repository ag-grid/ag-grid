import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';
import { expect } from 'vitest';

import { ClientSideRowModelModule, ScrollApiModule, getGridElement } from 'ag-grid-community';
import type { ColumnGroup, GridApi } from 'ag-grid-community';
import { PivotModule } from 'ag-grid-enterprise';

const CELL_ROLES = new Set(['columnheader', 'gridcell', 'rowheader']);

/**
 * Hidden from assistive technology by ARIA, or by the theme's `display: none` rules, which happy-dom does not apply:
 * `ag-hidden`, and a padding group cell above columns that span the header height.
 */
const isHiddenFromAt = (el: Element) =>
    el.closest('[aria-hidden="true"], .ag-hidden, .ag-header-group-cell-no-group.ag-header-span-height') != null;

/** The cells a browser places in `row`, in DOM order. */
const rowCells = (row: Element): Element[] =>
    Array.from(row.querySelectorAll('[role]')).filter(
        (cell) =>
            CELL_ROLES.has(cell.getAttribute('role')!) && cell.closest('[role="row"]') === row && !isHiddenFromAt(cell)
    );

/**
 * How many table columns a browser gives a cell. Chromium and Firefox give every ARIA cell one; WebKit runs the HTML
 * "forming a table" algorithm with `aria-colspan` as the span. None of them read `aria-colindex` for placement.
 */
type Engine = 'chromium' | 'webkit';
const spanOf = (cell: Element, engine: Engine): number =>
    engine === 'webkit' ? Math.max(1, Number(cell.getAttribute('aria-colspan') ?? 1) || 1) : 1;

/** The cell a browser places at table column `column` of `row`: cells go in DOM order, each taking its span. */
const cellAtColumn = (row: Element, column: number, engine: Engine): Element | undefined => {
    let start = 0;
    for (const cell of rowCells(row)) {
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
    const bodyCell = grid.querySelector(`[role="gridcell"][col-id="${colId}"]`)!;
    expect(bodyCell, `no body cell for ${colId}`).not.toBeNull();
    const bodyCells = rowCells(bodyCell.closest('[role="row"]')!);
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

describe('column group headers in the browser table model (AG-19436)', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, PivotModule, ScrollApiModule],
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
});
