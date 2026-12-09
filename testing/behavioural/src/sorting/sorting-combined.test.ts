import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('sort-order numbers combined with other features', () => {
    const mgr = new TestGridsManager({ modules: [AllEnterpriseModule] });
    afterEach(() => mgr.reset());

    const rowData = [
        { country: 'Ireland', year: 2000, athlete: 'a', sport: 'x', total: 1, path: ['A'] },
        { country: 'Spain', year: 2008, athlete: 'b', sport: 'y', total: 2, path: ['A', 'B'] },
        { country: 'Spain', year: 2012, athlete: 'c', sport: 'x', total: 3, path: ['C'] },
    ];
    const headerCell = (api: GridApi, colId: string) =>
        getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${colId}"]`);
    const click = (api: GridApi, colId: string, init: MouseEventInit = {}) =>
        headerCell(api, colId)!
            .querySelector('.ag-header-cell-label')!
            .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
    const shiftClick = (api: GridApi, colId: string) => click(api, colId, { shiftKey: true });
    /** The number each listed header shows, null for none and 'absent' for a header not in the DOM. */
    const numbers = (api: GridApi, colIds: string[]) =>
        colIds.map((colId) => {
            const cell = headerCell(api, colId);
            const el = cell?.querySelector('.ag-sort-order');
            return !cell ? 'absent' : el && !el.classList.contains('ag-hidden') ? el.textContent : null;
        });
    /** Every number shown in every header: the invariant is none, or unique ones starting at 1 and without gaps. */
    const allShown = (api: GridApi) =>
        Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell .ag-sort-order'))
            .filter((el) => !el.classList.contains('ag-hidden'))
            .map((el) => Number(el.textContent))
            .sort((a, b) => a - b);
    const expectNumbering = (api: GridApi) => {
        const shown = allShown(api);
        expect(shown).toEqual(shown.map((_, i) => i + 1));
    };
    const orderOf = (api: GridApi, colIds: string[]) =>
        waitFor(() => expectNumbering(api)).then(() => numbers(api, colIds));

    describe('column pinning, moving and ordering', () => {
        const make = () =>
            mgr.createGridAndWait('numbers-pinning', {
                columnDefs: [
                    { field: 'athlete', sort: 'asc', sortIndex: 2 },
                    { field: 'sport', sort: 'desc', sortIndex: 0 },
                    { field: 'total', sort: 'asc', sortIndex: 1 },
                    { field: 'year' },
                ],
                rowData,
            });

        test('the numbers follow the sort priority, not the position, across pinning, moving and applyOrder', async () => {
            const api = await make();
            const ids = ['athlete', 'sport', 'total'];
            expect(numbers(api, ids)).toEqual(['3', '1', '2']);
            api.setColumnsPinned(['athlete'], 'right');
            api.setColumnsPinned(['sport'], 'left');
            await waitFor(() => expect(numbers(api, ids)).toEqual(['3', '1', '2']));
            api.moveColumns(['total'], 0);
            await waitFor(() => expect(numbers(api, ids)).toEqual(['3', '1', '2']));
            api.applyColumnState({
                applyOrder: true,
                state: [{ colId: 'year' }, { colId: 'total' }, { colId: 'athlete' }, { colId: 'sport' }],
            });
            await waitFor(() => expect(numbers(api, ids)).toEqual(['3', '1', '2']));
            expectNumbering(api);
        });

        test('a pinned header renumbers when a sorted header is cleared and when the pin is removed', async () => {
            const api = await make();
            api.setColumnsPinned(['athlete', 'sport'], 'left');
            api.applyColumnState({ state: [{ colId: 'total', sort: null }] });
            await waitFor(() => expect(numbers(api, ['athlete', 'sport', 'total'])).toEqual(['2', '1', null]));
            api.setColumnsPinned(['athlete', 'sport'], null);
            await waitFor(() => expect(numbers(api, ['athlete', 'sport', 'total'])).toEqual(['2', '1', null]));
        });
    });

    describe('row grouping with pivot mode, aggregation and a sorted value column', () => {
        const make = (pivotMode: boolean) =>
            mgr.createGridAndWait('numbers-pivot', {
                pivotMode,
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year' },
                    { field: 'total', aggFunc: 'sum' },
                    { field: 'athlete' },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowData,
            });

        test('leaving pivot mode renumbers the sorts it had hidden', async () => {
            const api = await make(true);
            click(api, 'total');
            await waitFor(() => expect(api.getColumn('total')!.getSort()).toBe('asc'));
            expect(numbers(api, ['total', 'ag-Grid-AutoColumn'])).toEqual([null, null]);
            shiftClick(api, 'ag-Grid-AutoColumn');
            await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('asc'));
            await waitFor(() => expectNumbering(api));
            api.setGridOption('pivotMode', false);
            await waitFor(() => expect(headerCell(api, 'athlete')).not.toBeNull());
            shiftClick(api, 'athlete');
            await waitFor(() => expect(api.getColumn('athlete')!.getSort()).toBe('asc'));
            const shown = await orderOf(api, ['ag-Grid-AutoColumn', 'total', 'athlete']);
            expect(shown.filter((n) => n === null)).toEqual([]);
        });
    });

    describe('tree data and the Columns tool panel', () => {
        const make = () =>
            mgr.createGridAndWait('numbers-tree', {
                treeData: true,
                getDataPath: (data) => data.path,
                columnDefs: [
                    { field: 'athlete', sort: 'asc', sortIndex: 0 },
                    { field: 'sport', sort: 'asc', sortIndex: 1 },
                ],
                autoGroupColumnDef: { headerName: 'Tree', sortable: true },
                sideBar: 'columns',
                rowData,
            });

        test('the tree Group column takes the next number, and toggling a column in the tool panel renumbers', async () => {
            const api = await make();
            shiftClick(api, 'ag-Grid-AutoColumn');
            await waitFor(() =>
                expect(numbers(api, ['athlete', 'sport', 'ag-Grid-AutoColumn'])).toEqual(['1', '2', '3'])
            );
            api.setColumnsVisible(['athlete'], false);
            await waitFor(() => expect(numbers(api, ['sport', 'ag-Grid-AutoColumn'])).toEqual(['1', '2']));
            api.setColumnsVisible(['sport'], false);
            await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn'])).toEqual([null]));
        });
    });

    describe('filters, quick filter and row updates', () => {
        const make = () =>
            mgr.createGridAndWait('numbers-filters', {
                columnDefs: [
                    { field: 'athlete', filter: 'agTextColumnFilter', floatingFilter: true },
                    { field: 'sport', filter: 'agSetColumnFilter' },
                    { field: 'total' },
                ],
                rowData,
            });

        test('filtering, quick filtering and updating rows leave the numbers alone', async () => {
            const api = await make();
            click(api, 'athlete');
            shiftClick(api, 'sport');
            await waitFor(() => expect(numbers(api, ['athlete', 'sport', 'total'])).toEqual(['1', '2', null]));
            api.setFilterModel({ athlete: { type: 'contains', filter: 'a' } });
            api.setGridOption('quickFilterText', 'x');
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));
            expect(numbers(api, ['athlete', 'sport', 'total'])).toEqual(['1', '2', null]);
            api.applyTransaction({ add: [{ athlete: 'z', sport: 'x', total: 9 }], remove: [rowData[0]] });
            api.setFilterModel({ sport: { values: ['x'] } });
            await waitFor(() => expect(numbers(api, ['athlete', 'sport', 'total'])).toEqual(['1', '2', null]));
            api.setFilterModel(null);
            api.setGridOption('rowData', []);
            await waitFor(() => expect(numbers(api, ['athlete', 'sport', 'total'])).toEqual(['1', '2', null]));
        });
    });

    describe('the Row Group Panel', () => {
        const make = (hidden: boolean) =>
            mgr.createGridAndWait('numbers-panel', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: hidden, sortable: true },
                    { field: 'year', rowGroup: true, hide: hidden, sortable: true },
                    { field: 'athlete', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowGroupPanelShow: 'always',
                rowData,
            });

        test('reordering the row group columns keeps the numbers unique with the Group column sorted', async () => {
            const api = await make(false);
            const ids = ['ag-Grid-AutoColumn', 'country', 'year', 'athlete'];
            click(api, 'ag-Grid-AutoColumn');
            shiftClick(api, 'athlete');
            await waitFor(() => expectNumbering(api));
            api.moveRowGroupColumn(0, 1);
            await waitFor(() => expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['year', 'country']));
            const shown = await orderOf(api, ids);
            expect(shown[3]).not.toBeNull();
            expect(new Set(shown.filter(Boolean)).size).toBe(shown.filter(Boolean).length);
        });

        test('hidden pills reordered then removed one by one with Group and a sibling sorted', async () => {
            const api = await make(true);
            click(api, 'ag-Grid-AutoColumn');
            shiftClick(api, 'athlete');
            await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn', 'athlete'])).toEqual(['1', '2']));
            api.moveRowGroupColumn(0, 1);
            await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn', 'athlete'])).toEqual(['1', '2']));
            api.removeRowGroupColumns(['country']);
            await waitFor(() => expectNumbering(api));
            api.removeRowGroupColumns(['year']);
            await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn'])).toEqual(['absent']));
            expectNumbering(api);
        });
    });

    describe('saved column state', () => {
        const make = () =>
            mgr.createGridAndWait('numbers-state', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true, sortable: true },
                    { field: 'year', rowGroup: true, sortable: true },
                    { field: 'athlete', sortable: true },
                    { field: 'sport', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowData,
            });
        const ids = ['ag-Grid-AutoColumn', 'year', 'athlete', 'sport'];

        test('a getColumnState, resetColumnState and applyColumnState round trip restores the same numbers', async () => {
            const api = await make();
            click(api, 'sport');
            shiftClick(api, 'ag-Grid-AutoColumn');
            shiftClick(api, 'athlete');
            await waitFor(() => expectNumbering(api));
            const before = numbers(api, ids);
            expect(before.filter(Boolean).length).toBeGreaterThan(1);
            const saved = api.getColumnState();
            api.resetColumnState();
            await waitFor(() => expect(allShown(api)).toEqual([]));
            api.applyColumnState({ state: saved, applyOrder: true });
            await waitFor(() => expect(numbers(api, ids)).toEqual(before));
        });
    });

    describe('hiding, showing and moving the Group column itself', () => {
        test('the Group column keeps its number through moves to the middle, the end and back to the start', async () => {
            const api = await mgr.createGridAndWait('numbers-group-col', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'athlete', sortable: true },
                    { field: 'sport', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowData,
            });
            const ids = ['ag-Grid-AutoColumn', 'athlete', 'sport'];
            click(api, 'sport');
            shiftClick(api, 'ag-Grid-AutoColumn');
            shiftClick(api, 'athlete');
            await waitFor(() => expect(numbers(api, ids)).toEqual(['2', '3', '1']));
            api.moveColumns(['ag-Grid-AutoColumn'], 2);
            await waitFor(() => expect(numbers(api, ids)).toEqual(['2', '3', '1']));
            api.moveColumns(['ag-Grid-AutoColumn'], 0);
            await waitFor(() => expect(numbers(api, ids)).toEqual(['2', '3', '1']));
        });
    });

    describe('sortingOrder and the multi-sort options with grouping', () => {
        const make = (options: GridOptions) =>
            mgr.createGridAndWait('numbers-multi-options', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'athlete', sortable: true },
                    { field: 'sport', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowData,
                ...options,
            });
        const ids = ['ag-Grid-AutoColumn', 'athlete', 'sport'];

        test('alwaysMultiSort numbers plain clicks, a plain click on the same header keeps it', async () => {
            const api = await make({ alwaysMultiSort: true });
            click(api, 'ag-Grid-AutoColumn');
            await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('asc'));
            expect(numbers(api, ids)).toEqual([null, null, null]);
            click(api, 'sport');
            await waitFor(() => expect(numbers(api, ids)).toEqual(['1', null, '2']));
        });

        test("multiSortKey 'ctrl' multi-sorts on ctrl-click and a shift-click replaces the sort", async () => {
            const api = await make({ multiSortKey: 'ctrl' });
            click(api, 'ag-Grid-AutoColumn');
            click(api, 'sport', { ctrlKey: true });
            await waitFor(() => expect(numbers(api, ids)).toEqual(['1', null, '2']));
            click(api, 'athlete', { shiftKey: true });
            await waitFor(() => expect(numbers(api, ids)).toEqual([null, null, null]));
        });

        test("sortingOrder ['asc'] and [null, 'asc'] keep the numbers unique as sorts cycle", async () => {
            const api = await make({ defaultColDef: { sortingOrder: ['asc'] } });
            click(api, 'ag-Grid-AutoColumn');
            shiftClick(api, 'sport');
            shiftClick(api, 'athlete');
            await waitFor(() => expect(numbers(api, ids)).toEqual(['1', '3', '2']));
            api.setGridOption('defaultColDef', { sortingOrder: [null, 'asc'] });
            shiftClick(api, 'athlete');
            await waitFor(() => expect(numbers(api, ids)).toEqual(['1', null, '2']));
        });
    });

    describe('accessibility', () => {
        test('the header sort priority announcement counts only the displayed sorts', async () => {
            const api = await mgr.createGridAndWait('numbers-aria', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                    { field: 'sport', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                rowData,
            });
            click(api, 'ag-Grid-AutoColumn');
            shiftClick(api, 'sport');
            await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn', 'sport'])).toEqual(['1', '2']));
            api.setFocusedHeader('ag-Grid-AutoColumn');
            await waitFor(() => {
                const text = getGridElement(api)!.querySelector('.ag-aria-description-container')?.textContent;
                expect(text?.replace(/\u200B/g, '')).toContain('Sort priority 1 of 2');
            });
        });
    });

    describe('the Server-Side Row Model', () => {
        test('hidden row groups sorted with Group and a sibling show 1 and 2, and the datasource gets both sorts', async () => {
            const requests: any[] = [];
            const api = mgr.createGrid('numbers-ssrm', {
                rowModelType: 'serverSide',
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                    { field: 'athlete', sortable: true },
                ],
                autoGroupColumnDef: { headerName: 'Group' },
                isServerSideGroupOpenByDefault: () => false,
                serverSideDatasource: {
                    getRows: (params) => {
                        requests.push(params.request.sortModel);
                        params.success({ rowData: [], rowCount: 0 });
                    },
                },
            });
            await waitFor(() => expect(headerCell(api, 'ag-Grid-AutoColumn')).not.toBeNull());
            click(api, 'ag-Grid-AutoColumn');
            await waitFor(() => expect(api.getColumn('ag-Grid-AutoColumn')!.getSort()).toBe('asc'));
            expect(numbers(api, ['ag-Grid-AutoColumn', 'athlete'])).toEqual([null, null]);
            shiftClick(api, 'athlete');
            await waitFor(() => expect(numbers(api, ['ag-Grid-AutoColumn', 'athlete'])).toEqual(['1', '2']));
            await waitFor(() => expect(requests[requests.length - 1].length).toBeGreaterThan(1));
        });
    });
});
