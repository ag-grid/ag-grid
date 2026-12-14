import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions, IRowNode } from 'ag-grid-community';
import { ClientSideRowModelModule, _processOnChange } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

describe('a colDef change to what a coupled group sort reads reports the sorts it changes', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });
    afterEach(() => gridsManager.reset());

    const AUTO = 'ag-Grid-AutoColumn';
    const country = (colDef: ColDef = {}): ColDef => ({ field: 'country', rowGroup: true, hide: true, ...colDef });
    const groupKeys = (api: GridApi): string[] => {
        const keys: string[] = [];
        api.forEachNodeAfterFilterAndSort((node: IRowNode) => {
            if (node.group) {
                keys.push(String(node.key));
            }
        });
        return keys;
    };
    const sorts = (api: GridApi, colIds = [AUTO, 'country']) =>
        colIds.map((colId) => api.getColumn(colId)!.getSort() ?? null);
    const createGrid = async (gridOptions: GridOptions) => {
        const events: string[][] = [];
        const api = await gridsManager.createGridAndWait('myGrid', {
            ...gridOptions,
            animateRows: false,
            rowData: [
                { country: 'B', year: 1 },
                { country: 'A', year: 3 },
                { country: 'C', year: 2 },
            ],
            onSortChanged: (e) => events.push((e.columns ?? []).map((c) => c.getColId()).sort()),
        });
        await waitFor(() => expect(groupKeys(api)).toHaveLength(3));
        events.length = 0;
        return { api, events };
    };

    test('sortable on the row grouped column: it takes or leaves the group column sort', async () => {
        const { api, events } = await createGrid({
            columnDefs: [country(), { field: 'year' }],
            autoGroupColumnDef: { sort: 'desc' },
        });
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
        ]);

        // not sortable, it has no sort; the group column keeps its own, which sorts nothing: the groups in data order
        api.setGridOption('columnDefs', [country({ sortable: false }), { field: 'year' }]);
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', null],
            ['B', 'A', 'C'],
        ]);
        await waitFor(() => expect(events).toEqual([[AUTO, 'country']]));

        events.length = 0;
        api.setGridOption('columnDefs', [country(), { field: 'year' }]);
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
        ]);
        await waitFor(() => expect(events).toEqual([[AUTO, 'country']]));
    });

    test('a field given to the group column: it reports its own sort, in the one sortChanged of the call', async () => {
        const { api, events } = await createGrid({
            columnDefs: [country({ sort: 'asc' }), { field: 'year' }],
            autoGroupColumnDef: { sort: 'desc' },
        });
        // without a field too, it reports its own sort; the row grouped column keeps its newer one
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', 'asc'],
            ['A', 'B', 'C'],
        ]);

        // its sort given again is the newer, which the row grouped column then has
        api.setGridOption('autoGroupColumnDef', { sort: 'desc', field: 'year' });
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
        ]);
        // its own sort and priority stay, so only the row grouped column is listed
        await waitFor(() => expect(events).toEqual([['country']]));
    });

    test('its field taken from the group column: only the row grouped column, whose sort changes, is reported', async () => {
        const { api, events } = await createGrid({
            columnDefs: [country({ sort: 'asc' }), { field: 'year' }],
            autoGroupColumnDef: { sort: 'desc', field: 'year' },
        });
        // with a field, it has its own sort; the groups have no year, so the row grouped column orders them
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', 'asc'],
            ['A', 'B', 'C'],
        ]);

        // its sort given again is the newer, which the row grouped column then has
        api.setGridOption('autoGroupColumnDef', { sort: 'desc' });
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
        ]);
        await waitFor(() => expect(events).toEqual([['country']]));
    });

    test('a sorted row grouped column no column shows sorts the groups', async () => {
        const api = (
            await createGrid({
                groupDisplayType: 'custom',
                columnDefs: [country({ sort: 'desc' }), { field: 'year' }],
            })
        ).api;
        expect([sorts(api, ['country']), groupKeys(api)]).toEqual([['desc'], ['C', 'B', 'A']]);
    });

    test('a custom group column no longer showing the groups: the rows keep the sorts the columns have', async () => {
        const groupCol = (colDef: ColDef = {}): ColDef => ({
            colId: 'g',
            cellRenderer: 'agGroupCellRenderer',
            ...colDef,
        });
        const { api, events } = await createGrid({
            groupDisplayType: 'custom',
            columnDefs: [groupCol({ showRowGroup: true, sort: 'desc' }), country(), { field: 'year' }],
        });
        expect([sorts(api, ['g', 'country']), groupKeys(api)]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
        ]);

        // the row grouped column keeps the sort it had; the column, now without values, keeps its own
        api.setGridOption('columnDefs', [groupCol({ sort: 'desc' }), country(), { field: 'year' }]);
        expect([sorts(api, ['g', 'country']), groupKeys(api)]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
        ]);
        await asyncSetTimeout(0);
        expect(events).toEqual([]);
    });

    test('a framework update removing the comparator raises the sortChanged of the sorts it couples with its own source', async () => {
        const sourceEvents: string[] = [];
        const api = (
            await createGrid({
                groupDisplayType: 'custom',
                columnDefs: [
                    { colId: 'g', showRowGroup: true, cellRenderer: 'agGroupCellRenderer', sort: 'asc' },
                    country(),
                    { field: 'year' },
                ],
                autoGroupColumnDef: { comparator: () => 0 },
            })
        ).api;
        api.addEventListener('sortChanged', (e) =>
            sourceEvents.push(`${e.source}:${(e.columns ?? []).map((c) => c.getColId()).sort()}`)
        );

        _processOnChange({ autoGroupColumnDef: {} }, api);
        expect([sorts(api, ['g', 'country']), groupKeys(api)]).toEqual([
            ['asc', 'asc'],
            ['A', 'B', 'C'],
        ]);
        await waitFor(() => expect(sourceEvents).toEqual(['gridOptionsChanged:country,g']));
    });

    test('a framework update removing the auto group column comparator raises the sortChanged of the sorts it couples with its own source', async () => {
        const sourceEvents: string[] = [];
        const api = (
            await createGrid({
                columnDefs: [country(), { field: 'year' }],
                autoGroupColumnDef: { comparator: () => 0 },
            })
        ).api;
        api.applyColumnState({ state: [{ colId: AUTO, sort: 'asc' }] });
        expect(sorts(api)).toEqual(['asc', null]);
        api.addEventListener('sortChanged', (e) =>
            sourceEvents.push(`${e.source}:${(e.columns ?? []).map((c) => c.getColId()).sort()}`)
        );

        _processOnChange({ autoGroupColumnDef: {} }, api);
        expect([sorts(api), groupKeys(api)]).toEqual([
            ['asc', 'asc'],
            ['A', 'B', 'C'],
        ]);
        await waitFor(() => expect(sourceEvents).toEqual([`gridOptionsChanged:${AUTO},country`]));
    });

    test('a column grouped by a framework columnDefs update while its group column is sorted is told of the sort it takes with the update source', async () => {
        const groupCol: ColDef = { colId: 'g', showRowGroup: true, cellRenderer: 'agGroupCellRenderer', sort: 'desc' };
        const api = (
            await createGrid({
                groupDisplayType: 'custom',
                columnDefs: [groupCol, country({ rowGroup: false }), { field: 'year', rowGroup: true }],
            })
        ).api;
        const told: string[] = [];
        const column = api.getColumn('country')!;
        column.addEventListener('sortChanged', (e) => told.push(`${e.source}:${column.getSort()}`));

        _processOnChange({ columnDefs: [groupCol, country(), { field: 'year', rowGroup: false }] }, api);
        await asyncSetTimeout(0);
        expect([sorts(api, ['g', 'country']), groupKeys(api), told]).toEqual([
            ['desc', 'desc'],
            ['C', 'B', 'A'],
            ['gridOptionsChanged:desc'],
        ]);
    });
});
