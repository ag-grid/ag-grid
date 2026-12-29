import { getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions, IServerSideGetRowsRequest } from 'ag-grid-community';
import { ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { PivotModule, RowGroupingModule, RowGroupingPanelModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

import { open } from '../columnToolPanel/dropZoneMoveMenuHarness';

const AUTO = 'ag-Grid-AutoColumn';

const rowData = [
    { country: 'Ireland', year: 2000, sport: 'Rowing', athlete: 'A', total: 3 },
    { country: 'Ireland', year: 2004, sport: 'Swimming', athlete: 'B', total: 1 },
    { country: 'Spain', year: 2000, sport: 'Rowing', athlete: 'C', total: 2 },
    { country: 'Spain', year: 2008, sport: 'Cycling', athlete: 'D', total: 5 },
];

/**
 * With coupled sorting a group column and the row grouped columns it sorts are one sort: their headers show one sort
 * number, while column state gives each column its own `sortIndex`. These tests check that both give the sorts in
 * the same order: every column of the sort numbered N has a lower `sortIndex` than every column of the sort numbered
 * N + 1, so a restored column state keeps the order the headers show (AG-19769).
 */
describe('sort numbers shown in headers and the sortIndex column state reports', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, RowGroupingPanelModule, PivotModule],
    });

    afterEach(() => {
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        gridMgr.reset();
    });

    const headerCell = (api: GridApi, colId: string) =>
        getGridElement(api)!.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"]`);

    const shown = (cell: Element, selector: string) => {
        const el = cell.querySelector(selector);
        return !!el && !el.classList.contains('ag-hidden');
    };

    /** The sorts the headers show, in column order: "Group↑1", "Group↕" (mixed), "Group 2" (a number, no arrow). */
    const headers = (api: GridApi): string[] => {
        const out: string[] = [];
        for (const col of api.getAllDisplayedColumns()) {
            const cell = headerCell(api, col.getColId());
            if (!cell) {
                continue;
            }
            const arrow = shown(cell, '.ag-sort-ascending-icon')
                ? '↑'
                : shown(cell, '.ag-sort-descending-icon')
                  ? '↓'
                  : shown(cell, '.ag-sort-mixed-icon')
                    ? '↕'
                    : '';
            const num = shown(cell, '.ag-sort-order') ? cell.querySelector('.ag-sort-order')!.textContent : '';
            if (arrow || num) {
                out.push(cell.querySelector('.ag-header-cell-text')!.textContent + (arrow || ' ') + num);
            }
        }
        return out;
    };

    /** The sorted columns of the column state, by `sortIndex`: "colId:sort:sortIndex". */
    const state = (api: GridApi): string[] =>
        api
            .getColumnState()
            .filter((s) => s.sort)
            .sort((a, b) => (a.sortIndex ?? Infinity) - (b.sortIndex ?? Infinity))
            .map((s) => `${s.colId}:${s.sort}:${s.sortIndex}`);

    /** The number the header of `colId` shows, `1` when no header shows one; for a row grouped column without a
     *  header, its group column's. */
    const sortNumber = (api: GridApi, colId: string): number | undefined => {
        const anyNumber = Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell')).some((cell) =>
            shown(cell, '.ag-sort-order')
        );
        let cell = headerCell(api, colId);
        if (!cell && api.getRowGroupColumns().some((col) => col.getColId() === colId)) {
            const multiple = api.getGridOption('groupDisplayType') === 'multipleColumns';
            cell = headerCell(api, multiple ? `${AUTO}-${colId}` : AUTO);
        }
        if (!cell) {
            return undefined;
        }
        if (!anyNumber) {
            return 1;
        }
        return shown(cell, '.ag-sort-order') ? Number(cell.querySelector('.ag-sort-order')!.textContent) : undefined;
    };

    /** Expects the sorts the column state gives, by `sortIndex`, to fall into the header sort numbers in order. */
    const expectSameOrder = (api: GridApi) => {
        const sorted = api
            .getColumnState()
            .filter((s) => s.sort)
            .sort((a, b) => (a.sortIndex ?? Infinity) - (b.sortIndex ?? Infinity));
        const numbers = sorted.map((s) => sortNumber(api, s.colId));
        expect({ sortIndexes: sorted.map((s) => s.sortIndex != null), numbers }).toEqual({
            sortIndexes: sorted.map(() => true),
            numbers: [...numbers].sort((a, b) => a! - b!),
        });
        expect(numbers.every((n) => n != null)).toBe(true);
        // every number a header shows is the number of a sort the column state gives
        const headerNumbers = headers(api)
            .map((h) => Number(h.match(/\d+$/)?.[0]))
            .filter((n) => !isNaN(n));
        expect(headerNumbers.every((n) => numbers.includes(n))).toBe(true);
    };

    /** Restores the column state the grid reports, and expects the headers and state to come back as they were. */
    const expectRoundTrip = async (api: GridApi) => {
        const before = { headers: headers(api), state: state(api) };
        api.applyColumnState({ state: api.getColumnState(), applyOrder: true });
        await asyncSetTimeout(0);
        expect({ headers: headers(api), state: state(api) }).toEqual(before);
    };

    const click = async (api: GridApi, colId: string, shiftKey = false) => {
        headerCell(api, colId)!
            .querySelector('.ag-header-cell-label')!
            .dispatchEvent(new MouseEvent('click', { shiftKey, bubbles: true, cancelable: true }));
        await asyncSetTimeout(0);
    };

    const clickPill = async (api: GridApi, text: string, shiftKey = false) => {
        const pills = Array.from(
            getGridElement(api)!.querySelectorAll<HTMLElement>(
                '.ag-column-drop-horizontal-rowgroup .ag-column-drop-cell'
            )
        );
        pills
            .find((pill) => pill.textContent?.includes(text))!
            .dispatchEvent(new MouseEvent('click', { shiftKey, bubbles: true, cancelable: true }));
        await asyncSetTimeout(0);
    };

    const groupedCols = (hide: boolean): ColDef[] => [
        { field: 'country', rowGroup: true, enableRowGroup: true, hide },
        { field: 'year', rowGroup: true, enableRowGroup: true, hide },
        { field: 'sport' },
        { field: 'athlete' },
        { field: 'total' },
    ];

    let gridCount = 0;
    const create = async (options: GridOptions) => {
        const api = gridMgr.createGrid('grid' + ++gridCount, {
            autoGroupColumnDef: { headerName: 'Group' },
            rowGroupPanelShow: 'always',
            rowData,
            animateRows: false,
            ...options,
        });
        await asyncSetTimeout(0);
        return api;
    };

    test('the ticket steps: the group column sorted with its row grouped columns ranks them as one sort', async () => {
        const api = await create({
            columnDefs: [
                { field: 'country', rowGroup: true, sort: 'desc' },
                { field: 'year', rowGroup: true, sort: 'asc' },
                { field: 'athlete' },
                { field: 'total' },
            ],
            rowGroupPanelShow: undefined,
        });
        // the group column shows the sorts of its row grouped columns, which differ, without a number
        expect(headers(api)).toEqual(['Group↕', 'Country↓', 'Year↑']);
        expectSameOrder(api);

        await click(api, AUTO);
        await click(api, 'total', true);
        await click(api, 'athlete', true);
        expect(headers(api)).toEqual(['Group↑1', 'Country↑1', 'Year↑1', 'Athlete↑3', 'Total↑2']);
        expect(state(api)).toEqual(['country:asc:0', 'year:asc:1', `${AUTO}:asc:2`, 'total:asc:3', 'athlete:asc:4']);
        expectSameOrder(api);
        await expectRoundTrip(api);
    });

    for (const hide of [true, false]) {
        describe(hide ? 'row grouped columns hidden' : 'row grouped columns shown', () => {
            test('a header click on the group column, then other columns', async () => {
                const api = await create({ columnDefs: groupedCols(hide) });
                await click(api, AUTO);
                await click(api, 'sport', true);
                await click(api, 'total', true);
                expectSameOrder(api);
                await expectRoundTrip(api);

                // a new direction for the group column
                await click(api, AUTO, true);
                expectSameOrder(api);
                await expectRoundTrip(api);
            });

            test('another column sorted before the group column', async () => {
                const api = await create({ columnDefs: groupedCols(hide) });
                await click(api, 'sport');
                await click(api, AUTO, true);
                expect(headers(api)[0]).toBe('Group↑2');
                expectSameOrder(api);
                await expectRoundTrip(api);
            });

            test('a row group panel pill sorts its row grouped column and the group column as one sort', async () => {
                // a restored state gives the row grouped column the pill left unsorted the group column's sort, as
                // `sort: null` in a state does, so these are not restored here
                const api = await create({ columnDefs: groupedCols(hide) });
                await clickPill(api, 'Country');
                expectSameOrder(api);

                await click(api, 'sport', true);
                expectSameOrder(api);

                await clickPill(api, 'Year', true);
                await clickPill(api, 'Year', true);
                expect(headers(api)[0]).toBe('Group↕1');
                expectSameOrder(api);
            });

            test('a row grouped column removed leaves no group column number without a sort (AG-19772)', async () => {
                const api = await create({ columnDefs: groupedCols(hide) });
                await clickPill(api, 'Country');
                await click(api, 'sport', true);
                api.removeRowGroupColumns(['country']);
                await asyncSetTimeout(0);
                // the ungrouped column keeps its sort; the group column, sorting nothing, shows none
                expect(headers(api)).toEqual(['Country↑1', 'Sport↑2']);
                expectSameOrder(api);
                await expectRoundTrip(api);
            });

            test('the row grouped columns cleared by state leave no group column number without a sort', async () => {
                const api = await create({ columnDefs: groupedCols(hide) });
                await click(api, AUTO);
                await click(api, 'sport', true);
                api.applyColumnState({
                    state: [
                        { colId: 'country', sort: null },
                        { colId: 'year', sort: null },
                    ],
                });
                await asyncSetTimeout(0);
                expect(headers(api)).toEqual(['Sport↑']);
                expectSameOrder(api);
                await expectRoundTrip(api);
            });

            test('a row grouped column removed and grouped again sorts as one never removed', async () => {
                const removed = await create({ columnDefs: groupedCols(hide) });
                await clickPill(removed, 'Country');
                removed.removeRowGroupColumns(['country']);
                removed.setRowGroupColumns(['country', 'year']);
                await click(removed, 'sport', true);
                expectSameOrder(removed);

                const kept = await create({ columnDefs: groupedCols(hide) });
                await clickPill(kept, 'Country');
                await click(kept, 'sport', true);
                expect(headers(removed)[0]).toBe(headers(kept)[0]);
                expect(state(removed)).toEqual(state(kept));
            });
        });
    }

    test('a row group panel chip menu sort ranks the row grouped column with its group column', async () => {
        const api = await create({ columnDefs: groupedCols(true) });
        await click(api, 'sport');
        const menu = await open(api, 'rowGroup', true, 'Year');
        await userEvent.click(getByRole(menu, 'menuitem', { name: 'Sort Descending' }));
        await asyncSetTimeout(0);
        await click(api, 'sport', true);
        expect(headers(api)).toEqual(['Group↕1', 'Sport↑2']);
        expectSameOrder(api);
    });

    test('one group column per row grouped column: each is its own sort', async () => {
        const api = await create({ columnDefs: groupedCols(true), groupDisplayType: 'multipleColumns' });
        await click(api, `${AUTO}-country`);
        await click(api, 'sport', true);
        await click(api, `${AUTO}-year`, true);
        expectSameOrder(api);
        await expectRoundTrip(api);

        api.applyColumnState({ state: [{ colId: 'country', sort: null }] });
        await asyncSetTimeout(0);
        expect(headers(api)).toEqual(['Group↑2', 'Sport↑1']);
        expect(state(api)).toEqual(['sport:asc:0', 'year:asc:1', `${AUTO}-year:asc:2`]);
        expectSameOrder(api);
    });

    const groupKeys = (api: GridApi) => {
        const keys: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => {
            if (node.group && node.level === 0) {
                keys.push(node.key!);
            }
        });
        return keys;
    };

    test('the row grouped columns cleared by state: the groups keep their data order', async () => {
        const api = await create({ columnDefs: groupedCols(true) });
        await click(api, AUTO);
        await click(api, AUTO);
        await click(api, 'sport', true);
        expect(groupKeys(api)).toEqual(['Spain', 'Ireland']);
        api.applyColumnState({
            state: [
                { colId: 'country', sort: null },
                { colId: 'year', sort: null },
            ],
        });
        await asyncSetTimeout(0);
        expect(headers(api)).toEqual(['Sport↑']);
        expect(groupKeys(api)).toEqual(['Ireland', 'Spain']);
    });

    test('the row grouped columns cleared by state: a group column click starts from the sort it kept', async () => {
        const api = await create({ columnDefs: groupedCols(true) });
        await click(api, AUTO);
        api.applyColumnState({
            state: [
                { colId: 'country', sort: null },
                { colId: 'year', sort: null },
            ],
        });
        await asyncSetTimeout(0);
        expect(headers(api)).toEqual([]);
        await click(api, AUTO);
        expect(headers(api)).toEqual(['Group↓']);
        expect(state(api)).toEqual(['country:desc:0', 'year:desc:1', `${AUTO}:desc:2`]);
        expect(groupKeys(api)).toEqual(['Spain', 'Ireland']);
    });

    test('pivot mode: a pivot result column sorted after the group column ranks after it', async () => {
        const api = await create({
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { field: 'total', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowGroupPanelShow: undefined,
        });
        const rowing = api.getPivotResultColumns()!.find((col) => col.getColDef().pivotKeys?.[0] === 'Rowing')!;
        await click(api, AUTO);
        await click(api, rowing.getColId(), true);
        expect(headers(api)).toEqual(['Group↑1', 'sum(Total)↑2']);
        expect(groupKeys(api)).toEqual(['Ireland', 'Spain']);
        expectSameOrder(api);
    });

    describe('pivot mode switched while sorted', () => {
        for (const groupDisplayType of ['singleColumn', 'multipleColumns'] as const) {
            test(`${groupDisplayType}: the sort numbers count the sorts the mode applies`, async () => {
                const groupColId = groupDisplayType === 'singleColumn' ? AUTO : `${AUTO}-country`;
                const groupName = groupDisplayType === 'singleColumn' ? 'Group' : 'Country';
                const api = await create({
                    columnDefs: [
                        { field: 'country', rowGroup: true },
                        { field: 'sport' },
                        { field: 'total', aggFunc: 'sum' },
                    ],
                    autoGroupColumnDef: { headerName: groupName },
                    groupDisplayType,
                    rowGroupPanelShow: undefined,
                });
                await click(api, 'sport');
                await click(api, groupColId, true);
                expect(headers(api)).toEqual([`${groupName}↑2`, 'Country↑2', 'Sport↑1']);

                // pivot mode does not apply the sport sort, so a single sort is left
                api.setGridOption('pivotMode', true);
                await asyncSetTimeout(0);
                expect(headers(api)).toEqual([`${groupName}↑`]);

                await click(api, 'total', true);
                expect(headers(api)).toEqual([`${groupName}↑1`, 'sum(Total)↑2']);

                api.setGridOption('pivotMode', false);
                await asyncSetTimeout(0);
                expect(headers(api)).toEqual([`${groupName}↑2`, 'Country↑2', 'Sport↑1', 'sum(Total)↑3']);
                expectSameOrder(api);
            });
        }
    });

    describe('custom group columns showing the same row grouped column', () => {
        const customCols = (rowGroup = true): ColDef[] => [
            {
                colId: 'countryA',
                headerName: 'Country A',
                showRowGroup: 'country',
                cellRenderer: 'agGroupCellRenderer',
            },
            {
                colId: 'countryB',
                headerName: 'Country B',
                showRowGroup: 'country',
                cellRenderer: 'agGroupCellRenderer',
            },
            { field: 'country', rowGroup, hide: true, sort: 'asc', sortIndex: 0 },
            { field: 'sport', sort: 'asc', sortIndex: 1 },
            { field: 'athlete' },
        ];

        test('each shows the sort number of the sort they show', async () => {
            const api = await create({ columnDefs: customCols(), groupDisplayType: 'custom' });
            expect(headers(api)).toEqual(['Country A↑1', 'Country B↑1', 'Sport↑2']);
            expect(state(api)).toEqual(['country:asc:0', 'sport:asc:1']);
        });

        test('one hidden, the other still shows the sort number', async () => {
            const api = await create({ columnDefs: customCols(), groupDisplayType: 'custom' });
            api.setColumnsVisible(['countryA'], false);
            await asyncSetTimeout(0);
            expect(headers(api)).toEqual(['Country B↑1', 'Sport↑2']);
        });

        test('both hidden, the other sorts keep their sort numbers', async () => {
            const api = await create({ columnDefs: customCols(), groupDisplayType: 'custom' });
            api.setColumnsVisible(['countryA', 'countryB'], false);
            await asyncSetTimeout(0);
            expect(headers(api)).toEqual(['Sport↑2']);
            expect(state(api)).toEqual(['country:asc:0', 'sport:asc:1']);
        });

        test('no row grouping, each still shows the sort number of the column it shows', async () => {
            const api = await create({ columnDefs: customCols(false), groupDisplayType: 'custom' });
            expect(headers(api)).toEqual(['Country A↑1', 'Country B↑1', 'Sport↑2']);
            expect(state(api)).toEqual(['country:asc:0', 'sport:asc:1']);
        });

        const unsorted = (cols: ColDef[]) => cols.map(({ sort: _, sortIndex: __, ...col }) => col);

        for (const shiftKey of [true, false]) {
            test(`a ${shiftKey ? 'Shift+' : ''}click on the second changes the sort both show`, async () => {
                const api = await create({ columnDefs: unsorted(customCols()), groupDisplayType: 'custom' });
                await click(api, 'countryB');
                expect(headers(api)).toEqual(['Country A↑', 'Country B↑']);
                await click(api, 'countryA', shiftKey);
                expect(headers(api)).toEqual(['Country A↓', 'Country B↓']);
                expect(state(api)).toEqual(['country:desc:0', 'countryB:desc:1']);
                expect(groupKeys(api)).toEqual(['Spain', 'Ireland']);

                await click(api, 'countryA', shiftKey);
                expect(headers(api)).toEqual([]);
                expect(state(api)).toEqual([]);
            });
        }

        test('a click on the second lists it in sortChanged, its header showing the sort it changed', async () => {
            const api = await create({ columnDefs: unsorted(customCols()), groupDisplayType: 'custom' });
            await click(api, 'countryB');
            const listed: string[][] = [];
            api.addEventListener('sortChanged', (e) => listed.push((e.columns ?? []).map((c) => c.getColId())));
            await click(api, 'countryA');
            expect(listed.map((ids) => ids.sort())).toEqual([['country', 'countryA', 'countryB']]);
        });

        test("a click on the second follows its own sortingOrder, not the first's", async () => {
            const columnDefs = unsorted(customCols()).map((col) =>
                col.colId === 'countryA' ? { ...col, sortingOrder: ['asc', null] as ColDef['sortingOrder'] } : col
            );
            const api = await create({ columnDefs, groupDisplayType: 'custom' });
            await click(api, 'countryB');
            expect(headers(api)).toEqual(['Country A↑', 'Country B↑']);
            // Country A skips descending, so its click after the ascending sort clears it
            await click(api, 'countryA');
            expect(headers(api)).toEqual([]);
            expect(state(api)).toEqual([]);
        });

        test("a click on the second keeps its place in its own sortingOrder's repeated entries", async () => {
            const columnDefs = unsorted(customCols()).map((col) =>
                col.colId === 'countryA'
                    ? { ...col, sortingOrder: ['asc', 'desc', 'asc', null] as ColDef['sortingOrder'] }
                    : col
            );
            const api = await create({ columnDefs, groupDisplayType: 'custom' });
            await click(api, 'countryB');
            await click(api, 'countryA');
            expect(headers(api)).toEqual(['Country A↓', 'Country B↓']);
            await click(api, 'countryA');
            expect(headers(api)).toEqual(['Country A↑', 'Country B↑']);
            await click(api, 'countryA');
            expect(headers(api)).toEqual([]);
            expect(state(api)).toEqual([]);
        });

        for (const shiftKey of [false, true]) {
            test(`a ${shiftKey ? 'Shift+' : ''}click on the second advances the sort it shows when its row grouped column overrides the first`, async () => {
                const api = await create({ columnDefs: unsorted(customCols()), groupDisplayType: 'custom' });
                api.applyColumnState({
                    state: [
                        { colId: 'countryB', sort: 'asc' },
                        { colId: 'country', sort: 'desc' },
                        { colId: 'athlete', sort: 'asc' },
                    ],
                });
                await asyncSetTimeout(0);
                expect(headers(api)).toEqual(['Country A↓1', 'Country B↓1', 'Athlete↑2']);
                await click(api, 'countryA', shiftKey);
                expect(headers(api)).toEqual(shiftKey ? ['Athlete↑'] : []);
                expect(state(api)).toEqual(shiftKey ? ['athlete:asc:0'] : []);
            });
        }

        for (const groupFirst of [true, false]) {
            describe(`a column showing every row group ${groupFirst ? 'before' : 'after'} one showing the first`, () => {
                const createBoth = () => {
                    const all: ColDef = { colId: 'all', headerName: 'All', showRowGroup: true };
                    const one: ColDef = { colId: 'one', headerName: 'One', showRowGroup: 'country' };
                    return create({
                        columnDefs: [...(groupFirst ? [all, one] : [one, all]), ...groupedCols(true)],
                        groupDisplayType: 'custom',
                    });
                };
                const inOrder = (all: string, one: string) => (groupFirst ? [all, one] : [one, all]);

                test('a Shift+click on the narrower one sorts its row group, as one on its pill does', async () => {
                    const api = await createBoth();
                    const pillApi = await createBoth();
                    for (const grid of [api, pillApi]) {
                        await click(grid, 'all');
                        await click(grid, 'sport', true);
                        expect(headers(grid)).toEqual([...inOrder('All↑1', 'One↑1'), 'Sport↑2']);
                    }

                    await click(api, 'one', true);
                    await clickPill(pillApi, 'Country', true);
                    // the other row group keeps its sort and its priority, which the group columns share
                    expect(headers(api)).toEqual([...inOrder('All↕1', 'One↓1'), 'Sport↑2']);
                    expect(groupKeys(api)).toEqual(['Spain', 'Ireland']);
                    expect(headers(pillApi)).toEqual(headers(api));
                    expect(state(pillApi)).toEqual(state(api));
                });

                test('a Shift+click on the wider one takes over the sort of the narrower one', async () => {
                    const api = await createBoth();
                    await click(api, 'one');
                    await click(api, 'sport', true);
                    expect(headers(api)).toEqual([...inOrder('All↕1', 'One↑1'), 'Sport↑2']);

                    await click(api, 'all', true);
                    expect(headers(api)).toEqual([...inOrder('All↑2', 'One↑2'), 'Sport↑1']);
                    expect(state(api).filter((s) => s.startsWith('one'))).toEqual([]);
                });

                test('a Shift+click clearing the narrower one clears the sort its row group had before', async () => {
                    const api = await createBoth();
                    if (groupFirst) {
                        await click(api, 'one');
                        await clickPill(api, 'Country', true);
                        expect(headers(api)).toEqual(inOrder('All↕', 'One↓'));
                    } else {
                        await clickPill(api, 'Country');
                        await clickPill(api, 'Year', true);
                        await clickPill(api, 'Country', true);
                        expect(headers(api)).toEqual(inOrder('All↕1', 'One↓2'));
                    }

                    await click(api, 'one', true);
                    expect(headers(api).filter((h) => h.startsWith('One'))).toEqual([]);
                    expect(state(api).filter((s) => s.startsWith('country') || s.startsWith('one'))).toEqual([]);
                    expect(groupKeys(api)).toEqual(['Ireland', 'Spain']);
                });
            });
        }
    });
});

describe('a group column sort the row grouped columns cleared, with the Server-Side Row Model', () => {
    const grids = new TestGridsManager({ modules: [ServerSideRowModelModule, RowGroupingModule] });
    afterEach(() => grids.reset());

    test('is not sent in the sort model', async () => {
        const requests: IServerSideGetRowsRequest[] = [];
        const api = await grids.createGrid('grid', {
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'year', rowGroup: true }, { field: 'sport' }],
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) => {
                    requests.push(params.request);
                    params.success({ rowData: [{ country: 'Ireland', year: 2000, sport: 'Rowing' }], rowCount: 1 });
                },
            },
        });
        await waitFor(() => expect(requests).toHaveLength(1));
        api.applyColumnState({
            state: [
                { colId: AUTO, sort: 'asc', sortIndex: 0 },
                { colId: 'sport', sort: 'asc', sortIndex: 1 },
            ],
        });
        await waitFor(() => expect(requests).toHaveLength(2));
        api.applyColumnState({
            state: [
                { colId: 'country', sort: null },
                { colId: 'year', sort: null },
            ],
        });
        await waitFor(() => expect(requests).toHaveLength(3));
        expect(requests[2].sortModel).toEqual([{ colId: 'sport', sort: 'asc', type: 'default' }]);
    });
});
