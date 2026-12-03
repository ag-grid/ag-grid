import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { test } from 'vitest';

import type {
    ColDef,
    GridOptions,
    ICellRendererComp,
    ICellRendererParams,
    IDatasource,
    IHeaderComp,
    IHeaderParams,
} from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

const tick = async () => {
    await asyncSetTimeout(0);
    await asyncSetTimeout(0);
};
const rowData = Array.from({ length: 30 }, (_, i) => ({ id: 'r' + i, sport: 'S' + (i % 4), gold: i }));

describe('options set with rows or columns in one call apply before the rows refresh', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });
    afterEach(() => gridMgr.reset());

    const infiniteDs = (calls: string[], name: string): IDatasource => ({
        getRows: (p) => {
            calls.push(name + ' ' + p.startRow + ' ' + p.sortModel.map((s) => s.colId + ':' + s.sort).join(','));
            setTimeout(() => p.successCallback(rowData.slice(p.startRow, p.endRow), rowData.length), 0);
        },
    });

    // the blocks a datasource is asked for, as 'name start-end sort|filtered columns'
    const blockDs = (calls: string[], name: string, destroyed?: string[]): IDatasource => ({
        getRows: (p) => {
            const sort = p.sortModel.map((s) => s.colId + ':' + s.sort);
            calls.push(name + ' ' + p.startRow + '-' + p.endRow + ' ' + sort + '|' + Object.keys(p.filterModel));
            p.successCallback(rowData.slice(p.startRow, p.endRow), rowData.length);
        },
        destroy: () => destroyed?.push(name),
    });
    const infiniteGrid = (id: string, calls: string[], options: GridOptions = {}) =>
        gridMgr.createGrid(id, {
            columnDefs: [{ field: 'sport', filter: 'agTextColumnFilter' }, { field: 'gold' }],
            rowModelType: 'infinite',
            getRowId: (p) => p.data.id,
            datasource: blockDs(calls, 'old'),
            cacheBlockSize: 20,
            ...options,
        });

    test('infinite: a datasource replaced alone loads each block once, from the new one only', async () => {
        const calls: string[] = [];
        const api = infiniteGrid('options-infinite-ds', calls);
        await tick();
        expect(calls).toEqual(['old 0-20 |', 'old 20-40 |']);
        calls.length = 0;
        api.setGridOption('datasource', blockDs(calls, 'new'));
        await tick();
        expect(calls).toEqual(['new 0-20 |', 'new 20-40 |']);
    });

    test.each(['setGridOption', 'updateGridOptions'] as const)(
        'infinite: a block size changed alone by %s reloads the blocks at the new size, each once',
        async (how) => {
            const calls: string[] = [];
            const api = infiniteGrid('options-infinite-size', calls);
            await tick();
            calls.length = 0;
            if (how === 'setGridOption') {
                api.setGridOption('cacheBlockSize', 10);
            } else {
                api.updateGridOptions({ cacheBlockSize: 10 });
            }
            await tick();
            expect(calls).toEqual(['old 0-10 |', 'old 10-20 |', 'old 20-30 |']);
        }
    );

    test.each(['setGridOption', 'updateGridOptions'] as const)(
        'infinite: a datasource replaced by %s destroys the old one once and loads each block from the new one',
        async (how) => {
            const calls: string[] = [];
            const destroyed: string[] = [];
            const api = infiniteGrid('options-infinite-destroy', calls, {
                datasource: blockDs(calls, 'old', destroyed),
            });
            await tick();
            calls.length = 0;
            const datasource = blockDs(calls, 'new', destroyed);
            if (how === 'setGridOption') {
                api.setGridOption('datasource', datasource);
            } else {
                api.updateGridOptions({ datasource });
            }
            await tick();
            expect({ calls, destroyed }).toEqual({ calls: ['new 0-20 |', 'new 20-40 |'], destroyed: ['old'] });
        }
    );

    test('infinite: the datasource set again, the same instance, reloads each block (docs: infinite-scrolling)', async () => {
        const calls: string[] = [];
        const datasource = blockDs(calls, 'same');
        const api = infiniteGrid('options-infinite-same', calls, { datasource });
        await tick();
        expect(calls).toEqual(['same 0-20 |', 'same 20-40 |']);
        calls.length = 0;
        api.setGridOption('datasource', datasource);
        await tick();
        expect(calls).toEqual(['same 0-20 |', 'same 20-40 |']);
    });

    test.each(['columnDefs first', 'option first'])(
        'infinite: a datasource or a block size set with a column added, no sort or filter, loads each block once (%s)',
        async (order) => {
            const calls: string[] = [];
            const api = infiniteGrid('options-infinite-column-added', calls);
            await tick();
            let version = 0;
            const set = async (option: GridOptions) => {
                calls.length = 0;
                const columnDefs = ['sport', 'gold', 'id'].map((field) => ({ field, headerName: field + ++version }));
                const entries = Object.entries({ columnDefs, ...option });
                api.updateGridOptions(Object.fromEntries(order === 'columnDefs first' ? entries : entries.reverse()));
                await tick();
                return [...calls];
            };
            const datasource = await set({ datasource: blockDs(calls, 'new') });
            const blockSize = await set({ cacheBlockSize: 10 });
            expect({ datasource, blockSize }).toEqual({
                datasource: ['new 0-20 |', 'new 20-40 |'],
                blockSize: ['new 0-10 |', 'new 10-20 |', 'new 20-30 |'],
            });
        }
    );

    test('infinite: changes that move no row, a column added, hidden or renamed, load no block again', async () => {
        const calls: string[] = [];
        const api = infiniteGrid('options-infinite-no-reload', calls);
        await tick();
        calls.length = 0;
        api.updateGridOptions({ columnDefs: [{ field: 'sport' }, { field: 'gold' }, { field: 'id' }] });
        await tick();
        api.applyColumnState({ state: [{ colId: 'gold', hide: true }] });
        await tick();
        api.updateGridOptions({ columnDefs: [{ field: 'sport', headerName: 'Sport' }, { field: 'id' }] });
        await tick();
        api.setGridOption('rowHeight', 40);
        await tick();
        expect(calls).toEqual([]);
    });

    test('infinite: a sort, then a filter, each applied alone reload each block once with the new models', async () => {
        const calls: string[] = [];
        const api = infiniteGrid('options-infinite-sort-filter', calls);
        await tick();
        calls.length = 0;
        api.applyColumnState({ state: [{ colId: 'gold', sort: 'desc' }] });
        await tick();
        const sorted = [...calls];
        calls.length = 0;
        api.setFilterModel({ sport: { filterType: 'text', type: 'contains', filter: 'S1' } });
        await tick();
        expect({ sorted, filtered: calls }).toEqual({
            sorted: ['old 0-20 gold:desc|', 'old 20-40 gold:desc|'],
            filtered: ['old 0-20 gold:desc|sport', 'old 20-40 gold:desc|sport'],
        });
    });

    for (const order of ['datasource first', 'columnDefs first']) {
        test.skip(
            'infinite: a datasource replaced with a sort loads each block once from the new one (' + order + ')',
            async () => {
                const calls: string[] = [];
                const api = gridMgr.createGrid('options-first-inf-' + order, {
                    columnDefs: [{ field: 'sport' }, { field: 'gold' }],
                    rowModelType: 'infinite',
                    getRowId: (p) => p.data.id,
                    datasource: infiniteDs(calls, 'old'),
                    cacheBlockSize: 20,
                });
                await waitFor(() => expect(calls).toEqual(['old 0 ', 'old 20 ']));
                calls.length = 0;
                const datasource = infiniteDs(calls, 'new');
                const columnDefs = [{ field: 'sport' }, { field: 'gold', sort: 'desc' as const }];
                api.updateGridOptions(
                    order === 'datasource first' ? { datasource, columnDefs } : { columnDefs, datasource }
                );
                await waitFor(() => expect(calls).toEqual(['new 0 gold:desc', 'new 20 gold:desc']));
            }
        );
    }

    test.skip('infinite: replacing the datasource in one call with a sort refreshes the grid as often as replacing it alone', async () => {
        const modelUpdated = async (options: GridOptions) => {
            let count = 0;
            const calls: string[] = [];
            const api = infiniteGrid('options-infinite-count', calls, { onModelUpdated: () => ++count });
            await tick();
            count = 0;
            api.updateGridOptions({ datasource: blockDs(calls, 'new'), ...options });
            await tick();
            gridMgr.reset();
            return count;
        };
        const alone = await modelUpdated({});
        const withSort = await modelUpdated({ columnDefs: [{ field: 'sport' }, { field: 'gold', sort: 'desc' }] });
        expect({ refreshed: alone > 0, withSort }).toEqual({ refreshed: true, withSort: alone });
    });

    for (const order of ['datasource first', 'block size first', 'columnDefs first']) {
        test.skip(`infinite: a datasource, a block size and a sort in one call load each block once from the new datasource (${order})`, async () => {
            const calls: string[] = [];
            const api = infiniteGrid('options-infinite-all', calls);
            await tick();
            calls.length = 0;
            const datasource = blockDs(calls, 'new');
            const columnDefs = [{ field: 'sport' }, { field: 'gold', sort: 'desc' as const }];
            const cacheBlockSize = 10;
            const byOrder: Record<string, GridOptions> = {
                'datasource first': { datasource, cacheBlockSize, columnDefs },
                'block size first': { cacheBlockSize, datasource, columnDefs },
                'columnDefs first': { columnDefs, cacheBlockSize, datasource },
            };
            api.updateGridOptions(byOrder[order]);
            await tick();
            expect(calls).toEqual(['new 0-10 gold:desc|', 'new 10-20 gold:desc|', 'new 20-30 gold:desc|']);
        });
    }

    for (const order of ['rowSelection first']) {
        test('a replaced rowSelection.isRowSelectable is not called again (' + order + ')', async () => {
            let oldCalls = 0;
            const api = gridMgr.createGrid('options-first-sel-' + order, {
                columnDefs: [{ field: 'sport' }, { field: 'gold' }],
                rowData,
                getRowId: (p) => p.data.id,
                rowSelection: {
                    mode: 'multiRow',
                    isRowSelectable: () => {
                        oldCalls++;
                        return true;
                    },
                },
            });
            await tick();
            oldCalls = 0;
            const rowSelection = { mode: 'multiRow' as const, isRowSelectable: (n: any) => n.data.gold % 2 === 0 };
            const newRows = rowData.map((r) => ({ ...r, gold: r.gold + 2 }));
            api.updateGridOptions(
                order === 'rowSelection first' ? { rowSelection, rowData: newRows } : { rowData: newRows, rowSelection }
            );
            await tick();
            expect(oldCalls).toBe(0);
            const selectable: string[] = [];
            api.forEachNode((n) => selectable.push(n.id + ':' + n.selectable));
            expect(selectable).toEqual(newRows.map((r) => r.id + ':' + (r.gold % 2 === 0)));
        });
    }

    test('pagination turned on with a page size and the page size selector off raises no warning', async () => {
        const api = gridMgr.createGrid('options-first-selector', {
            columnDefs: [{ field: 'sport' }, { field: 'gold' }],
            rowData,
        });
        await tick();
        api.updateGridOptions({ pagination: true, paginationPageSize: 10, paginationPageSizeSelector: false });
        await tick();
        expect(api.paginationGetPageSize()).toBe(10);
        expect(api.paginationGetTotalPages()).toBe(3);
    });

    // the cell renderer runs once per row the new page newly shows: a kept row is not drawn again
    const PAGE_CASES: {
        name: string;
        init: GridOptions;
        set: GridOptions;
        pages: number;
        draws: number;
        optionFirst: boolean[];
    }[] = [
        {
            name: 'pagination on with a sort draws no kept row again',
            init: {},
            set: { pagination: true },
            pages: 3,
            draws: 0,
            optionFirst: [false],
        },
        {
            name: 'pagination off with a sort draws only the rows the page hid',
            init: { pagination: true },
            set: { pagination: false },
            pages: 1,
            draws: 20,
            optionFirst: [true],
        },
    ];
    for (const c of PAGE_CASES) {
        for (const optionFirst of c.optionFirst) {
            test(c.name + ' (' + (optionFirst ? 'option first' : 'columnDefs first') + ')', async () => {
                let draws = 0;
                const renderer = (p: any) => {
                    draws++;
                    return String(p.value);
                };
                const api = gridMgr.createGrid('options-first-page', {
                    columnDefs: [{ field: 'sport', cellRenderer: renderer }, { field: 'gold' }],
                    rowData,
                    getRowId: (p) => p.data.id,
                    paginationPageSize: 10,
                    paginationPageSizeSelector: false,
                    ...c.init,
                });
                await tick();
                draws = 0;
                const columnDefs: GridOptions['columnDefs'] = [
                    { field: 'sport', cellRenderer: renderer },
                    { field: 'gold', sort: 'desc' },
                ];
                api.updateGridOptions(optionFirst ? { ...c.set, columnDefs } : { columnDefs, ...c.set });
                await tick();
                expect(api.paginationGetTotalPages()).toBe(c.pages);
                expect(draws).toBe(c.draws);
            });
        }
    }
    // only the rows a page shows are drawn on their new data: a row leaving it is not drawn first
    const DATA_CASES: { name: string; init: GridOptions; set: GridOptions; draws: number }[] = [
        {
            name: 'new rowData with pagination turned on draws the first page only',
            init: {},
            set: { pagination: true },
            draws: 10,
        },
        {
            name: 'new rowData with a smaller page size draws the smaller page only',
            init: { pagination: true },
            set: { paginationPageSize: 5 },
            draws: 5,
        },
    ];
    for (const c of DATA_CASES) {
        for (const optionFirst of [true]) {
            test(c.name + ' (' + (optionFirst ? 'option first' : 'rowData first') + ')', async () => {
                let draws = 0;
                const api = gridMgr.createGrid('rows-first-page', {
                    columnDefs: [
                        {
                            field: 'sport',
                            cellRenderer: (p: ICellRendererParams) => {
                                ++draws;
                                return String(p.value);
                            },
                        },
                        { field: 'gold' },
                    ],
                    rowData,
                    getRowId: (p) => p.data.id,
                    paginationPageSize: 10,
                    paginationPageSizeSelector: false,
                    ...c.init,
                });
                await tick();
                draws = 0;
                const newRows = rowData.map((r) => ({ ...r, sport: r.sport + '!' }));
                api.updateGridOptions(optionFirst ? { ...c.set, rowData: newRows } : { rowData: newRows, ...c.set });
                await tick();
                expect(draws).toBe(c.draws);
            });
        }
    }

    test.skip.each(['applyTransaction', 'applyTransactionAsync'] as const)(
        '%s sorting every shown row off the page draws only the rows it brings',
        async (apply) => {
            let draws = 0;
            const api = gridMgr.createGrid('rows-transaction-page', {
                columnDefs: [
                    {
                        field: 'sport',
                        cellRenderer: (p: ICellRendererParams) => {
                            ++draws;
                            return String(p.value);
                        },
                    },
                    { field: 'gold', sort: 'desc' },
                ],
                rowData,
                getRowId: (p) => p.data.id,
                pagination: true,
                paginationPageSize: 10,
                paginationPageSizeSelector: false,
            });
            await tick();
            draws = 0;
            const update = rowData.map((r) => ({ ...r, sport: r.sport + '!', gold: 29 - r.gold }));
            if (apply === 'applyTransaction') {
                api.applyTransaction({ update });
            } else {
                api.applyTransactionAsync({ update });
                api.flushAsyncTransactions();
            }
            await tick();
            const shown: string[] = [];
            api.forEachNodeAfterFilterAndSort((n) => shown.push(n.id!));
            expect({ shown, draws }).toEqual({ shown: rowData.map((r) => r.id), draws: 10 });
        }
    );

    test.skip('one flush of two transactions refreshes a row once on its last data, and no row it filters out', async () => {
        const redraws: string[] = [];
        class Cell implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(p: ICellRendererParams): void {
                this.eGui.textContent = String(p.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(p: ICellRendererParams): boolean {
                redraws.push(p.colDef!.field + ' ' + p.node.id + ' ' + p.value);
                this.eGui.textContent = String(p.value);
                return true;
            }
        }
        const api = gridMgr.createGrid('rows-transactions-owed', {
            columnDefs: [
                { field: 'sport', cellRenderer: Cell },
                { field: 'gold', cellRenderer: Cell },
            ],
            rowData: rowData.slice(0, 3),
            getRowId: (p) => p.data.id,
            quickFilterText: 'S',
        });
        await tick();
        api.applyTransactionAsync({ update: [{ id: 'r1', sport: 'S-first', gold: 1 }] });
        api.applyTransactionAsync({
            update: [
                { id: 'r1', sport: 'S-last', gold: 1 },
                { id: 'r2', sport: 'filtered out', gold: 2 },
            ],
        });
        api.flushAsyncTransactions();
        await tick();
        const shown: string[] = [];
        api.forEachNodeAfterFilterAndSort((n) => shown.push(n.id!));

        expect({ shown, redraws }).toEqual({ shown: ['r0', 'r1'], redraws: ['sport r1 S-last'] });
    });

    test('a row a transaction sorts off the page leaves on its new data when rows animate', async () => {
        const api = gridMgr.createGrid('rows-transaction-animate', {
            columnDefs: [{ field: 'sport' }, { field: 'gold', sort: 'desc' }],
            rowData,
            getRowId: (p) => p.data.id,
            animateRows: true,
            ensureDomOrder: false, // the harness default, which would turn the animation off
            pagination: true,
            paginationPageSize: 10,
            paginationPageSizeSelector: false,
        });
        await tick();
        const leaving = getGridElement(api)!.querySelector('.ag-row[row-id="r29"]')!;
        expect(leaving.querySelector('[col-id="sport"]')!.textContent).toBe('S1');
        api.applyTransaction({ update: rowData.map((r) => ({ ...r, sport: r.sport + '!', gold: 29 - r.gold })) });
        expect({
            connected: leaving.isConnected,
            sport: leaving.querySelector('[col-id="sport"]')!.textContent,
        }).toEqual({
            connected: true,
            sport: 'S1!',
        });
    });

    test.skip('rowData, a sort and a hidden column in one call redraw each shown changed cell and header once', async () => {
        const redraws: string[] = [];
        class Cell implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(p: ICellRendererParams): void {
                this.eGui.textContent = String(p.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(p: ICellRendererParams): boolean {
                redraws.push(p.colDef!.field + ' ' + p.node.id);
                this.eGui.textContent = String(p.value);
                return true;
            }
        }
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('span');
            public init(p: IHeaderParams): void {
                this.eGui.textContent = p.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(p: IHeaderParams): boolean {
                redraws.push('header ' + p.column.getColId());
                return true;
            }
        }
        const columnDefs = (sort: ColDef['sort'], hideGold: boolean): ColDef[] => [
            { field: 'id', cellRenderer: Cell, headerComponent: Header, sort },
            {
                field: 'sport',
                cellRenderer: Cell,
                headerComponent: Header,
                headerName: hideGold ? 'Sport' : undefined,
            },
            { field: 'gold', cellRenderer: Cell, headerComponent: Header, hide: hideGold },
        ];
        const few = rowData.slice(0, 3);
        const api = gridMgr.createGrid('rows-cols-one-call', {
            columnDefs: columnDefs(undefined, false),
            rowData: few,
            getRowId: (p) => p.data.id,
        });
        await tick();
        api.updateGridOptions({
            columnDefs: columnDefs('desc', true),
            rowData: few.map((r) => (r.id === 'r1' ? { ...r, sport: 'changed', gold: 99 } : r)),
        });
        await tick();
        // id and sport are redefined, r1's sport and gold changed too, gold is hidden: each shown cell redraws once
        expect(redraws.sort()).toEqual([
            'header id',
            'header sport',
            'id r0',
            'id r1',
            'id r2',
            'sport r0',
            'sport r1',
            'sport r2',
        ]);
    });

    test('rowData and a row drag added in one call give each changed cell its drag handle', async () => {
        const few = rowData.slice(0, 3);
        const api = gridMgr.createGrid('rows-row-drag-one-call', {
            columnDefs: [{ field: 'sport' }, { field: 'gold' }],
            rowData: few,
            getRowId: (p) => p.data.id,
        });
        await tick();
        api.updateGridOptions({
            columnDefs: [{ field: 'sport', rowDrag: true }, { field: 'gold' }],
            rowData: few.map((r) => ({ ...r, sport: r.sport + '!' })),
        });
        await tick();
        const cells = [...getGridElement(api)!.querySelectorAll('.ag-cell[col-id="sport"]')];

        expect(cells.map((cell) => [cell.textContent, !!cell.querySelector('.ag-drag-handle')])).toEqual([
            ['S0!', true],
            ['S1!', true],
            ['S2!', true],
        ]);
    });

    test('a pagination panels change keeping the page size draws and reports nothing', async () => {
        let draws = 0;
        const api = gridMgr.createGrid('panels-only', {
            columnDefs: [
                {
                    field: 'sport',
                    cellRenderer: (p: ICellRendererParams) => {
                        ++draws;
                        return String(p.value);
                    },
                },
            ],
            rowData,
            pagination: true,
            paginationPageSize: 10,
            paginationPageSizeSelector: false,
            paginationPanels: ['rowSummary'],
        });
        await tick();
        draws = 0;
        const pageChanges: boolean[] = [];
        api.addEventListener('paginationChanged', (e) => pageChanges.push(e.newPage));
        api.updateGridOptions({ paginationPanels: ['rowSummary', 'pageSummary'] });
        await tick();
        expect({ draws, pageChanges, pageSize: api.paginationGetPageSize() }).toEqual({
            draws: 0,
            pageChanges: [],
            pageSize: 10,
        });
    });

    test.skip('unchanged rowData with an option changing the group totals sorts the groups by their new totals', async () => {
        // each group's filtered-out row outweighs its shown one, so counting every row reverses the order
        const rows = ['A', 'B', 'C', 'D', 'E', 'F'].flatMap((country, i) => [
            { id: country + '1', country, year: 2000, gold: i + 1 },
            { id: country + '2', country, year: 2004, gold: 100 - 20 * i },
        ]);
        const api = gridMgr.createGrid('noop-load-sort', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', filter: 'agNumberColumnFilter' },
                { field: 'gold', aggFunc: 'sum', sort: 'desc' },
            ],
            rowData: rows,
            getRowId: (p) => p.data.id,
            deltaSort: true,
        });
        api.setFilterModel({ year: { filterType: 'number', type: 'equals', filter: 2000 } });
        await tick();
        const groups = () => {
            const shown: string[] = [];
            api.forEachNodeAfterFilterAndSort((n) => {
                if (n.group) {
                    shown.push(n.key + ':' + n.aggData.gold);
                }
            });
            return shown;
        };
        expect(groups()).toEqual(['F:6', 'E:5', 'D:4', 'C:3', 'B:2', 'A:1']);
        api.updateGridOptions({ rowData: [...rows], suppressAggFilteredOnly: true });
        await tick();
        expect(groups()).toEqual(['A:101', 'B:82', 'C:63', 'D:44', 'E:25', 'F:6']);
    });

    for (const rowHeightFirst of [true, false]) {
        test.skip(`rowHeight and rowData in one call refresh the rows once (${rowHeightFirst ? 'rowHeight' : 'rowData'} first)`, async () => {
            const events: object[] = [];
            const api = gridMgr.createGrid('row-height-with-rows', {
                columnDefs: [{ field: 'sport' }, { field: 'gold' }],
                rowData,
                getRowId: (p) => p.data.id,
            });
            await tick();
            api.addEventListener('rowDataUpdated', (event) => events.push({ type: event.type }));
            api.addEventListener('modelUpdated', ({ type, animate, keepRenderedRows, newData, keepUndoRedoStack }) =>
                events.push({ type, animate, keepRenderedRows, newData, keepUndoRedoStack })
            );
            api.addEventListener('paginationChanged', ({ type, animate, keepRenderedRows, newData, newPage }) =>
                events.push({ type, animate, keepRenderedRows, newData, newPage })
            );
            const newRowData = rowData.map((row) => ({ ...row, gold: row.gold + 1 }));
            api.updateGridOptions(
                rowHeightFirst ? { rowHeight: 50, rowData: newRowData } : { rowData: newRowData, rowHeight: 50 }
            );
            await tick();
            // the heights' refresh never animates; the data change clears the undo stack
            const flags = { animate: false, keepRenderedRows: true, newData: false };
            expect(events).toEqual([
                { type: 'rowDataUpdated' },
                { type: 'modelUpdated', ...flags, keepUndoRedoStack: false },
                { type: 'paginationChanged', ...flags, newPage: false },
            ]);
            const tops: string[] = [];
            api.forEachNode((node) => tops.push(node.id + ':' + node.rowTop + '/' + node.rowHeight));
            expect(tops).toEqual(rowData.map((row, i) => row.id + ':' + i * 50 + '/50'));
        });
    }

    test('rowData set alone animates the rows refresh', async () => {
        const events: object[] = [];
        const api = gridMgr.createGrid('rows-alone', {
            columnDefs: [{ field: 'sport' }, { field: 'gold' }],
            rowData,
            getRowId: (p) => p.data.id,
        });
        await tick();
        api.addEventListener('modelUpdated', ({ animate, keepRenderedRows, keepUndoRedoStack }) =>
            events.push({ animate, keepRenderedRows, keepUndoRedoStack })
        );
        api.setGridOption(
            'rowData',
            rowData.map((row) => ({ ...row, gold: row.gold + 1 }))
        );
        await tick();
        expect(events).toEqual([{ animate: true, keepRenderedRows: true, keepUndoRedoStack: false }]);
    });

    test('infinite: rowHeight set alone resizes the loaded rows and loads no block again', async () => {
        const calls: string[] = [];
        const api = gridMgr.createGrid('row-height-infinite', {
            columnDefs: [{ field: 'sport' }, { field: 'gold' }],
            rowModelType: 'infinite',
            getRowId: (p) => p.data.id,
            datasource: infiniteDs(calls, 'ds'),
            cacheBlockSize: 20,
        });
        await waitFor(() => expect(calls).toEqual(['ds 0 ', 'ds 20 ']));
        api.setGridOption('rowHeight', 50);
        await tick();
        expect(calls).toEqual(['ds 0 ', 'ds 20 ']);
        const row = api.getDisplayedRowAtIndex(2)!;
        expect([row.rowTop, row.rowHeight]).toEqual([100, 50]);
    });
});
