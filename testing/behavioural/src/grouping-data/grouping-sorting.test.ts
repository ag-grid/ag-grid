import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, ColumnState, GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    TextFilterModule,
    _processOnChange,
    getGridElement,
} from 'ag-grid-community';
import { RowGroupingModule, TreeDataModule } from 'ag-grid-enterprise';

describe('ag-grid grouping sorting', () => {
    const gridsManager = new TestGridsManager({
        modules: [TextFilterModule, ClientSideRowModelModule, GridStateModule, RowGroupingModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('grouping with custom sort', async () => {
        const rowData = [
            { id: '1', country: 'Ireland', athlete: 'John Smith', sport: 'Sailing', gold: 1 },
            { id: '2', country: 'Ireland', athlete: 'Jane Doe', sport: 'Soccer', gold: 2 },
            { id: '3', country: 'Ireland', athlete: 'Bob Johnson', sport: 'Football', gold: 3 },
            { id: '4', country: 'Italy', athlete: 'Mario Rossi', sport: 'Soccer', gold: 4 },
            { id: '5', country: 'Italy', athlete: 'Luigi Verdi', sport: 'Football', gold: 5 },
        ];

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'athlete', filter: 'agTextColumnFilter' },
                { field: 'sport', sortable: true },
                { field: 'gold', sortable: true },
            ],
            autoGroupColumnDef: { headerName: 'Country' },
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'initial').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:1 country:"Ireland" athlete:"John Smith" sport:"Sailing" gold:1
            │ ├── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            │ └── LEAF id:3 country:"Ireland" athlete:"Bob Johnson" sport:"Football" gold:3
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
            · └── LEAF id:5 country:"Italy" athlete:"Luigi Verdi" sport:"Football" gold:5
        `);

        // Sort by sport ascending
        api.applyColumnState({
            state: [{ colId: 'sport', sort: 'asc' }],
        });

        await new GridRows(api, 'sort by sport asc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:3 country:"Ireland" athlete:"Bob Johnson" sport:"Football" gold:3
            │ ├── LEAF id:1 country:"Ireland" athlete:"John Smith" sport:"Sailing" gold:1
            │ └── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:5 country:"Italy" athlete:"Luigi Verdi" sport:"Football" gold:5
            · └── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
        `);

        // Sort by gold descending
        api.applyColumnState({
            state: [{ colId: 'gold', sort: 'desc' }],
        });

        await new GridRows(api, 'sort by sport asc + gold desc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:3 country:"Ireland" athlete:"Bob Johnson" sport:"Football" gold:3
            │ ├── LEAF id:1 country:"Ireland" athlete:"John Smith" sport:"Sailing" gold:1
            │ └── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:5 country:"Italy" athlete:"Luigi Verdi" sport:"Football" gold:5
            · └── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
        `);

        // Multi-column sort: sport asc, then gold desc
        api.applyColumnState({
            state: [
                { colId: 'gold', sort: 'asc' },
                { colId: 'sport', sort: 'desc' },
            ],
        });

        await new GridRows(api, 'multi-column sort').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            │ ├── LEAF id:1 country:"Ireland" athlete:"John Smith" sport:"Sailing" gold:1
            │ └── LEAF id:3 country:"Ireland" athlete:"Bob Johnson" sport:"Football" gold:3
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
            · └── LEAF id:5 country:"Italy" athlete:"Luigi Verdi" sport:"Football" gold:5
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Country" width:200
            ├── athlete "Athlete" width:200
            ├── sport "Sport" width:200 sort:desc sortIndex:0
            └── gold "Gold" width:200 sort:asc sortIndex:1
        `);
    });

    test('grouping with sort and filter combined', async () => {
        const rowData = [
            { id: '1', country: 'Ireland', athlete: 'John Smith', sport: 'Sailing', gold: 1 },
            { id: '2', country: 'Ireland', athlete: 'Jane Doe', sport: 'Soccer', gold: 2 },
            { id: '3', country: 'Ireland', athlete: 'Bob Johnson', sport: 'Football', gold: 3 },
            { id: '4', country: 'Italy', athlete: 'Mario Rossi', sport: 'Soccer', gold: 4 },
            { id: '5', country: 'Italy', athlete: 'Luigi Verdi', sport: 'Football', gold: 5 },
            { id: '6', country: 'France', athlete: 'Jean Dupont', sport: 'Soccer', gold: 1 },
        ];

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'athlete', sortable: true },
                { field: 'sport', filter: 'agTextColumnFilter', sortable: true },
                { field: 'gold', sortable: true },
            ],
            autoGroupColumnDef: { headerName: 'Country' },
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (params) => params.data.id,
        });

        // Sort by gold descending first
        api.applyColumnState({
            state: [{ colId: 'gold', sort: 'desc' }],
        });

        await new GridRows(api, 'sort by gold desc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:3 country:"Ireland" athlete:"Bob Johnson" sport:"Football" gold:3
            │ ├── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            │ └── LEAF id:1 country:"Ireland" athlete:"John Smith" sport:"Sailing" gold:1
            ├─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            │ ├── LEAF id:5 country:"Italy" athlete:"Luigi Verdi" sport:"Football" gold:5
            │ └── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
            └─┬ LEAF_GROUP id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF id:6 country:"France" athlete:"Jean Dupont" sport:"Soccer" gold:1
        `);

        // Filter by sport containing "Soccer"
        api.setFilterModel({
            sport: { filterType: 'text', type: 'contains', filter: 'Soccer' },
        });

        await new GridRows(api, 'filter Soccer + sort gold desc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ └── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            ├─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            │ └── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
            └─┬ LEAF_GROUP id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF id:6 country:"France" athlete:"Jean Dupont" sport:"Soccer" gold:1
        `);

        // Change sort to athlete ascending while filter is active
        api.applyColumnState({
            state: [{ colId: 'athlete', sort: 'asc' }],
        });

        await new GridRows(api, 'filter Soccer + sort athlete asc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ └── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            ├─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            │ └── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
            └─┬ LEAF_GROUP id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF id:6 country:"France" athlete:"Jean Dupont" sport:"Soccer" gold:1
        `);

        // Clear filter, sort should remain
        api.setFilterModel(null);

        await new GridRows(api, 'clear filter, keep sort athlete asc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:3 country:"Ireland" athlete:"Bob Johnson" sport:"Football" gold:3
            │ ├── LEAF id:2 country:"Ireland" athlete:"Jane Doe" sport:"Soccer" gold:2
            │ └── LEAF id:1 country:"Ireland" athlete:"John Smith" sport:"Sailing" gold:1
            ├─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            │ ├── LEAF id:5 country:"Italy" athlete:"Luigi Verdi" sport:"Football" gold:5
            │ └── LEAF id:4 country:"Italy" athlete:"Mario Rossi" sport:"Soccer" gold:4
            └─┬ LEAF_GROUP id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF id:6 country:"France" athlete:"Jean Dupont" sport:"Soccer" gold:1
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Country" width:200
            ├── athlete "Athlete" width:200 sort:asc sortIndex:0
            ├── sport "Sport" width:200
            └── gold "Gold" width:200 sort:desc sortIndex:1
        `);
    });

    test('grouping with custom comparator', async () => {
        const rowData = [
            { id: '1', country: 'Ireland', priority: 'High', task: 'Task A', score: 10 },
            { id: '2', country: 'Ireland', priority: 'Low', task: 'Task B', score: 5 },
            { id: '3', country: 'Ireland', priority: 'Medium', task: 'Task C', score: 8 },
            { id: '4', country: 'Italy', priority: 'High', task: 'Task D', score: 12 },
            { id: '5', country: 'Italy', priority: 'Low', task: 'Task E', score: 3 },
        ];

        type Priority = 'High' | 'Medium' | 'Low';
        const priorityOrder: Record<Priority, number> = { High: 1, Medium: 2, Low: 3 };

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'task' },
                {
                    field: 'priority',
                    sortable: true,
                    comparator: (valueA: Priority, valueB: Priority) => {
                        return priorityOrder[valueA] - priorityOrder[valueB];
                    },
                },
                { field: 'score', sortable: true },
            ],
            autoGroupColumnDef: { headerName: 'Country' },
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'initial').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:1 country:"Ireland" task:"Task A" priority:"High" score:10
            │ ├── LEAF id:2 country:"Ireland" task:"Task B" priority:"Low" score:5
            │ └── LEAF id:3 country:"Ireland" task:"Task C" priority:"Medium" score:8
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:4 country:"Italy" task:"Task D" priority:"High" score:12
            · └── LEAF id:5 country:"Italy" task:"Task E" priority:"Low" score:3
        `);

        // Sort by priority using custom comparator
        api.applyColumnState({
            state: [{ colId: 'priority', sort: 'asc' }],
        });

        await new GridRows(api, 'sort by priority with custom comparator').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:1 country:"Ireland" task:"Task A" priority:"High" score:10
            │ ├── LEAF id:3 country:"Ireland" task:"Task C" priority:"Medium" score:8
            │ └── LEAF id:2 country:"Ireland" task:"Task B" priority:"Low" score:5
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:4 country:"Italy" task:"Task D" priority:"High" score:12
            · └── LEAF id:5 country:"Italy" task:"Task E" priority:"Low" score:3
        `);

        // Sort by priority descending
        api.applyColumnState({
            state: [{ colId: 'priority', sort: 'desc' }],
        });

        await new GridRows(api, 'sort by priority desc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├── LEAF id:2 country:"Ireland" task:"Task B" priority:"Low" score:5
            │ ├── LEAF id:3 country:"Ireland" task:"Task C" priority:"Medium" score:8
            │ └── LEAF id:1 country:"Ireland" task:"Task A" priority:"High" score:10
            └─┬ LEAF_GROUP id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├── LEAF id:5 country:"Italy" task:"Task E" priority:"Low" score:3
            · └── LEAF id:4 country:"Italy" task:"Task D" priority:"High" score:12
        `);
    });

    test('sorting the group column follows autoGroupColumnDef.comparator as it is set and removed at runtime', () => {
        const rowData = [
            { id: '1', country: 'Ireland' },
            { id: '2', country: 'Ireland' },
            { id: '3', country: 'Ireland' },
            { id: '4', country: 'Italy' },
            { id: '5', country: 'Brazil' },
            { id: '6', country: 'Brazil' },
        ];

        // Documented custom group sort: rows ordered by their number of descendants (a leaf has none).
        const leafCount = (node: any): number => node.allLeafChildren?.length ?? 0;
        const byLeafCount = (_a: unknown, _b: unknown, nodeA: any, nodeB: any) => leafCount(nodeA) - leafCount(nodeB);

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }],
            autoGroupColumnDef: { headerName: 'Country' },
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (params) => params.data.id,
        });

        const groupKeys = () => {
            const keys: (string | null)[] = [];
            api.forEachNodeAfterFilterAndSort((node) => node.group && keys.push(node.key));
            return keys;
        };
        const sort = (country: 'asc' | 'desc' | null, groupColumn: 'asc' | 'desc' | null) =>
            api.applyColumnState({
                state: [
                    { colId: 'country', sort: country },
                    { colId: 'ag-Grid-AutoColumn', sort: groupColumn },
                ],
            });

        expect(groupKeys()).toEqual(['Ireland', 'Italy', 'Brazil']);

        // Coupled: sorting the grouped column orders the groups.
        sort('asc', null);
        expect(groupKeys()).toEqual(['Brazil', 'Ireland', 'Italy']);

        // Decoupled: sorting the grouped column leaves the groups in their structural order.
        api.setGridOption('autoGroupColumnDef', { headerName: 'Country', comparator: byLeafCount });
        sort('desc', null);
        expect(groupKeys()).toEqual(['Ireland', 'Italy', 'Brazil']);

        // The group column sorts with the comparator (leaf count: Italy 1, Brazil 2, Ireland 3).
        sort(null, 'desc');
        expect(groupKeys()).toEqual(['Ireland', 'Brazil', 'Italy']);

        // Coupled again once the comparator is removed: the grouped column orders the groups.
        api.setGridOption('autoGroupColumnDef', { headerName: 'Country' });
        sort('asc', null);
        expect(groupKeys()).toEqual(['Brazil', 'Ireland', 'Italy']);
    });

    test('grouping with multi-level sorting', async () => {
        const rowData = [
            { id: '1', country: 'Ireland', year: 2020, athlete: 'John Smith', sport: 'Sailing', gold: 1 },
            { id: '2', country: 'Ireland', year: 2020, athlete: 'Jane Doe', sport: 'Soccer', gold: 2 },
            { id: '3', country: 'Ireland', year: 2021, athlete: 'Bob Johnson', sport: 'Football', gold: 3 },
            { id: '4', country: 'Italy', year: 2020, athlete: 'Mario Rossi', sport: 'Soccer', gold: 4 },
            { id: '5', country: 'Italy', year: 2021, athlete: 'Luigi Verdi', sport: 'Football', gold: 5 },
        ];

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'athlete', sortable: true },
                { field: 'sport', sortable: true },
                { field: 'gold', sortable: true },
            ],
            autoGroupColumnDef: { headerName: 'Country/Year' },
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'initial').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├─┬ LEAF_GROUP id:row-group-country-Ireland-year-2020 ag-Grid-AutoColumn:2020
            │ │ ├── LEAF id:1 country:"Ireland" year:2020 athlete:"John Smith" sport:"Sailing" gold:1
            │ │ └── LEAF id:2 country:"Ireland" year:2020 athlete:"Jane Doe" sport:"Soccer" gold:2
            │ └─┬ LEAF_GROUP id:row-group-country-Ireland-year-2021 ag-Grid-AutoColumn:2021
            │ · └── LEAF id:3 country:"Ireland" year:2021 athlete:"Bob Johnson" sport:"Football" gold:3
            └─┬ filler id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├─┬ LEAF_GROUP id:row-group-country-Italy-year-2020 ag-Grid-AutoColumn:2020
            · │ └── LEAF id:4 country:"Italy" year:2020 athlete:"Mario Rossi" sport:"Soccer" gold:4
            · └─┬ LEAF_GROUP id:row-group-country-Italy-year-2021 ag-Grid-AutoColumn:2021
            · · └── LEAF id:5 country:"Italy" year:2021 athlete:"Luigi Verdi" sport:"Football" gold:5
        `);

        // Sort by sport ascending within each group
        api.applyColumnState({
            state: [{ colId: 'sport', sort: 'asc' }],
        });

        await new GridRows(api, 'sort by sport asc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├─┬ LEAF_GROUP id:row-group-country-Ireland-year-2020 ag-Grid-AutoColumn:2020
            │ │ ├── LEAF id:1 country:"Ireland" year:2020 athlete:"John Smith" sport:"Sailing" gold:1
            │ │ └── LEAF id:2 country:"Ireland" year:2020 athlete:"Jane Doe" sport:"Soccer" gold:2
            │ └─┬ LEAF_GROUP id:row-group-country-Ireland-year-2021 ag-Grid-AutoColumn:2021
            │ · └── LEAF id:3 country:"Ireland" year:2021 athlete:"Bob Johnson" sport:"Football" gold:3
            └─┬ filler id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├─┬ LEAF_GROUP id:row-group-country-Italy-year-2020 ag-Grid-AutoColumn:2020
            · │ └── LEAF id:4 country:"Italy" year:2020 athlete:"Mario Rossi" sport:"Soccer" gold:4
            · └─┬ LEAF_GROUP id:row-group-country-Italy-year-2021 ag-Grid-AutoColumn:2021
            · · └── LEAF id:5 country:"Italy" year:2021 athlete:"Luigi Verdi" sport:"Football" gold:5
        `);

        // Sort by gold descending within each group
        api.applyColumnState({
            state: [{ colId: 'gold', sort: 'desc' }],
        });

        await new GridRows(api, 'sort by gold desc').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ ├─┬ LEAF_GROUP id:row-group-country-Ireland-year-2020 ag-Grid-AutoColumn:2020
            │ │ ├── LEAF id:1 country:"Ireland" year:2020 athlete:"John Smith" sport:"Sailing" gold:1
            │ │ └── LEAF id:2 country:"Ireland" year:2020 athlete:"Jane Doe" sport:"Soccer" gold:2
            │ └─┬ LEAF_GROUP id:row-group-country-Ireland-year-2021 ag-Grid-AutoColumn:2021
            │ · └── LEAF id:3 country:"Ireland" year:2021 athlete:"Bob Johnson" sport:"Football" gold:3
            └─┬ filler id:row-group-country-Italy ag-Grid-AutoColumn:"Italy"
            · ├─┬ LEAF_GROUP id:row-group-country-Italy-year-2020 ag-Grid-AutoColumn:2020
            · │ └── LEAF id:4 country:"Italy" year:2020 athlete:"Mario Rossi" sport:"Soccer" gold:4
            · └─┬ LEAF_GROUP id:row-group-country-Italy-year-2021 ag-Grid-AutoColumn:2021
            · · └── LEAF id:5 country:"Italy" year:2021 athlete:"Luigi Verdi" sport:"Football" gold:5
        `);
    });

    describe('a sort applied to a group column through state sorts the row grouped columns it represents', () => {
        const rowData = [
            { id: '1', country: 'B', year: 1 },
            { id: '2', country: 'A', year: 2 },
            { id: '3', country: 'C', year: 1 },
            { id: '4', country: 'A', year: 1 },
        ];
        const groupKeys = (api: GridApi) => {
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (node.group) {
                    keys.push(node.parent?.key ? node.parent.key + '/' + node.key : node.key!);
                }
            });
            return keys;
        };
        const sorts = (api: GridApi, ...colIds: string[]) =>
            colIds.map((colId) => [colId, api.getColumn(colId)!.getSort() ?? null]);

        test('the single group column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                ],
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
            });
            expect(groupKeys(api)).toEqual(['B', 'B/1', 'A', 'A/2', 'A/1', 'C', 'C/1']);

            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'desc' }] });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'desc'],
                ['year', 'desc'],
            ]);
            expect(groupKeys(api)).toEqual(['C', 'C/1', 'B', 'B/1', 'A', 'A/2', 'A/1']);

            // a row grouped column the state sorts itself keeps its own sort
            api.applyColumnState({
                state: [
                    { colId: 'ag-Grid-AutoColumn', sort: 'asc' },
                    { colId: 'year', sort: 'desc' },
                ],
            });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'asc'],
                ['year', 'desc'],
            ]);
            expect(groupKeys(api)).toEqual(['A', 'A/2', 'A/1', 'B', 'B/1', 'C', 'C/1']);

            // a state naming the group column without a sort sorts nothing
            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', width: 300 }] });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'asc'],
                ['year', 'desc'],
            ]);

            // a saved state restores as it was saved, its sort priorities too
            const saved = api.getColumnState();
            const sortStates = () =>
                api.getColumnState().map(({ colId, sort, sortIndex }) => ({ colId, sort, sortIndex }));
            const savedSorts = sortStates();
            api.applyColumnState({ defaultState: { sort: null } });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', null],
                ['year', null],
            ]);
            api.applyColumnState({ state: saved });
            expect(sortStates()).toEqual(savedSorts);

            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: null }] });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', null],
                ['year', null],
            ]);
            expect(groupKeys(api)).toEqual(['B', 'B/1', 'A', 'A/2', 'A/1', 'C', 'C/1']);

            // the group column's sort outranks the default state, also for a column the state names without a sort
            api.applyColumnState({
                state: [
                    { colId: 'ag-Grid-AutoColumn', sort: 'desc' },
                    { colId: 'year', width: 150 },
                ],
                defaultState: { sort: null },
            });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'desc'],
                ['year', 'desc'],
            ]);

            // a comparator unlinks the group column from the row grouped columns
            api.applyColumnState({ defaultState: { sort: null } });
            api.setGridOption('autoGroupColumnDef', { comparator: () => 0 });
            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'desc' }] });
            expect(sorts(api, 'ag-Grid-AutoColumn', 'country', 'year')).toEqual([
                ['ag-Grid-AutoColumn', 'desc'],
                ['country', null],
                ['year', null],
            ]);
        });

        test("a state giving a row grouped column no sort, as a saved state lists it, gives it the group column's sort", () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                ],
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
            });

            api.applyColumnState({
                state: [
                    { colId: 'ag-Grid-AutoColumn', sort: 'desc' },
                    { colId: 'country', sort: null },
                    { colId: 'year', sortType: 'absolute' },
                ],
            });
            expect(sorts(api, 'ag-Grid-AutoColumn', 'country', 'year')).toEqual([
                ['ag-Grid-AutoColumn', 'desc'],
                ['country', 'desc'],
                ['year', 'desc'],
            ]);
            expect(groupKeys(api)).toEqual(['C', 'C/1', 'B', 'B/1', 'A', 'A/2', 'A/1']);
        });

        test('a group column per row grouped column, a column that is not sortable left unsorted', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true, sortable: false },
                ],
                groupDisplayType: 'multipleColumns',
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
            });

            api.applyColumnState({
                state: [
                    { colId: 'ag-Grid-AutoColumn-year', width: 300 },
                    { colId: 'ag-Grid-AutoColumn-country', sort: 'desc' },
                ],
            });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'desc'],
                ['year', null],
            ]);
            expect(groupKeys(api)).toEqual(['C', 'C/1', 'B', 'B/1', 'A', 'A/2', 'A/1']);

            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn-year', sort: 'asc' }] });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'desc'],
                ['year', null],
            ]);

            // a sort type without a direction clears the sort, of the group column and its row grouped column alike
            api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn-country', sortType: 'absolute' }] });
            expect(sorts(api, 'ag-Grid-AutoColumn-country', 'country')).toEqual([
                ['ag-Grid-AutoColumn-country', null],
                ['country', null],
            ]);
        });

        test('a custom group column showing every row grouped column, one of them not sortable', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'group', showRowGroup: true, cellRenderer: 'agGroupCellRenderer' },
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true, sortable: false },
                ],
                groupDisplayType: 'custom',
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'group', sort: 'desc' }] });
            expect(sorts(api, 'group', 'country', 'year')).toEqual([
                ['group', 'desc'],
                ['country', 'desc'],
                ['year', null],
            ]);
            expect(groupKeys(api)).toEqual(['C', 'C/1', 'B', 'B/1', 'A', 'A/2', 'A/1']);

            // a row grouped column the state sorts itself keeps its own sort; the group column reports its own
            api.applyColumnState({
                state: [
                    { colId: 'country', sort: 'desc' },
                    { colId: 'group', sort: 'asc' },
                ],
            });
            expect(sorts(api, 'group', 'country')).toEqual([
                ['group', 'asc'],
                ['country', 'desc'],
            ]);
        });

        test("a custom group column's definition sort sorts the row grouped columns it shows, at creation and on a columnDefs update", async () => {
            for (const showRowGroup of ['country', true] as const) {
                const columnDefs = (sort: 'asc' | 'desc') => [
                    { colId: 'group', showRowGroup, cellRenderer: 'agGroupCellRenderer', sort },
                    { field: 'country', rowGroup: true, hide: true },
                ];
                const events = { modelUpdated: 0, sortChanged: 0 };
                const api = await gridsManager.createGridAndWait('myGrid', {
                    columnDefs: columnDefs('asc'),
                    groupDisplayType: 'custom',
                    animateRows: false,
                    rowData,
                    getRowId: (params) => params.data.id,
                    onModelUpdated: () => ++events.modelUpdated,
                    onSortChanged: () => ++events.sortChanged,
                });
                expect({ showRowGroup, sorts: sorts(api, 'group', 'country'), groups: groupKeys(api) }).toEqual({
                    showRowGroup,
                    sorts: [
                        ['group', 'asc'],
                        ['country', 'asc'],
                    ],
                    groups: ['A', 'B', 'C'],
                });

                events.modelUpdated = 0;
                events.sortChanged = 0;
                api.setGridOption('columnDefs', columnDefs('desc'));
                await asyncSetTimeout(0);
                expect({ showRowGroup, sorts: sorts(api, 'group', 'country'), groups: groupKeys(api), events }).toEqual(
                    {
                        showRowGroup,
                        sorts: [
                            ['group', 'desc'],
                            ['country', 'desc'],
                        ],
                        groups: ['C', 'B', 'A'],
                        events: { modelUpdated: 1, sortChanged: 1 },
                    }
                );
                gridsManager.reset();
            }

            // a row grouped column keeps its own sort, the group column its own; it may sit in a column group
            const api = await gridsManager.createGridAndWait('myGrid', {
                columnDefs: [
                    {
                        headerName: 'Groups',
                        children: [
                            { colId: 'group', showRowGroup: true, cellRenderer: 'agGroupCellRenderer', sort: 'asc' },
                        ],
                    },
                    { field: 'country', rowGroup: true, hide: true, sort: 'desc' },
                    { field: 'year', rowGroup: true, hide: true, sort: null },
                ],
                groupDisplayType: 'custom',
                rowData,
            });
            expect(sorts(api, 'group', 'country', 'year')).toEqual([
                ['group', 'asc'],
                ['country', 'desc'],
                ['year', 'asc'],
            ]);
        });

        describe("a group column's definition sort sorts its row grouped columns however they are grouped", () => {
            const AUTO = 'ag-Grid-AutoColumn';
            const createGrid = (display: 'custom' | 'singleColumn', groupColDef: ColDef, options: GridOptions) =>
                gridsManager.createGridAndWait('myGrid', {
                    animateRows: false,
                    rowData,
                    getRowId: (params) => params.data.id,
                    groupDisplayType: display,
                    ...(display === 'custom' ? {} : { autoGroupColumnDef: groupColDef }),
                    ...options,
                    columnDefs: [
                        ...(display === 'custom'
                            ? [
                                  {
                                      colId: 'group',
                                      showRowGroup: true,
                                      cellRenderer: 'agGroupCellRenderer',
                                      ...groupColDef,
                                  },
                              ]
                            : []),
                        ...options.columnDefs!,
                    ],
                });

            test.each([
                ['custom', { rowGroupIndex: 0 }],
                ['custom', { initialRowGroup: true }],
                ['custom', { type: 'grouped' }],
                ['singleColumn', { rowGroupIndex: 0 }],
                ['singleColumn', { initialRowGroup: true }],
                ['singleColumn', { type: 'grouped' }],
            ] as const)('%s group column, the column grouped by %o', async (display, grouping) => {
                const api = await createGrid(
                    display,
                    { sort: 'desc' },
                    {
                        columnTypes: { grouped: { rowGroup: true } },
                        columnDefs: [{ field: 'country', hide: true, ...grouping }, { field: 'year' }],
                    }
                );
                expect({ country: api.getColumn('country')!.getSort(), groups: groupKeys(api) }).toEqual({
                    country: 'desc',
                    groups: ['C', 'B', 'A'],
                });
            });

            test('a sort the custom group column takes from its column type', async () => {
                const api = await createGrid(
                    'custom',
                    { type: 'sortedDesc' },
                    {
                        columnTypes: { sortedDesc: { sort: 'desc' } },
                        columnDefs: [{ field: 'country', rowGroup: true, hide: true }],
                    }
                );
                expect(sorts(api, 'group', 'country')).toEqual([
                    ['group', 'desc'],
                    ['country', 'desc'],
                ]);
            });

            test('a column grouped through the API, once the column definitions are set again', async () => {
                const columnDefs = (): ColDef[] => [
                    { colId: 'group', showRowGroup: true, cellRenderer: 'agGroupCellRenderer', sort: 'desc' },
                    { field: 'country', hide: true },
                ];
                const api = await gridsManager.createGridAndWait('myGrid', {
                    columnDefs: columnDefs(),
                    groupDisplayType: 'custom',
                    animateRows: false,
                    rowData,
                });
                api.setRowGroupColumns(['country']);
                api.setGridOption('columnDefs', columnDefs());
                expect(sorts(api, 'group', 'country')).toEqual([
                    ['group', 'desc'],
                    ['country', 'desc'],
                ]);
                expect(groupKeys(api)).toEqual(['C', 'B', 'A']);
            });

            test.each(['custom', 'singleColumn'] as const)(
                '%s group column: a row grouped column not sortable, or sorted by its own definition, keeps its sort',
                async (display) => {
                    const api = await createGrid(
                        display,
                        { sort: 'desc' },
                        {
                            columnDefs: [
                                { field: 'country', rowGroup: true, hide: true, sortable: false },
                                { field: 'year', rowGroup: true, hide: true, sort: 'asc' },
                            ],
                        }
                    );
                    expect(sorts(api, 'country', 'year')).toEqual([
                        ['country', null],
                        ['year', 'asc'],
                    ]);
                }
            );

            test('a columnDefs update leaves the sort the user cleared on a row grouped column, autoGroupColumnDef unchanged', async () => {
                const columnDefs = (): ColDef[] => [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year' },
                ];
                const api = await gridsManager.createGridAndWait('myGrid', {
                    columnDefs: columnDefs(),
                    autoGroupColumnDef: { sort: 'desc' },
                    animateRows: false,
                    rowData,
                });
                api.applyColumnState({ state: [{ colId: 'country', sort: null }] });
                api.setGridOption('columnDefs', columnDefs());
                // the row grouped column keeps the cleared sort; the group column's, which it no longer has, is
                // not reported
                expect(sorts(api, AUTO, 'country')).toEqual([
                    [AUTO, null],
                    ['country', null],
                ]);
            });
        });

        test.each(['custom', 'singleColumn'] as const)(
            '%s group column: a sort the default state gives it sorts the row grouped columns the state leaves unsorted',
            async (display) => {
                const groupColId = display === 'custom' ? 'group' : 'ag-Grid-AutoColumn';
                const api = await gridsManager.createGridAndWait('myGrid', {
                    columnDefs: [
                        ...(display === 'custom'
                            ? [{ colId: 'group', showRowGroup: true, cellRenderer: 'agGroupCellRenderer' }]
                            : []),
                        { field: 'country', rowGroup: true, hide: true },
                        { field: 'year' },
                    ],
                    groupDisplayType: display,
                    animateRows: false,
                    rowData,
                });
                api.applyColumnState({
                    state: [
                        { colId: 'country', sort: null },
                        { colId: groupColId, sortIndex: 0 },
                    ],
                    defaultState: { sort: 'desc' },
                });
                const sortStates = api
                    .getColumnState()
                    .filter((state) => state.sort)
                    .map(({ colId, sort, sortIndex }) => [colId, sort, sortIndex]);
                // given a priority, the group column ranks there, the row grouped columns it sorts just before it
                expect(sortStates).toEqual([
                    [groupColId, 'desc', 1],
                    ['country', 'desc', 0],
                    ['year', 'desc', 2],
                ]);
                expect(groupKeys(api)).toEqual(['C', 'B', 'A']);
            }
        );

        test('a custom group column showing one row grouped column', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'group', showRowGroup: 'country', cellRenderer: 'agGroupCellRenderer' },
                    { colId: 'yearGroup', showRowGroup: 'year', cellRenderer: 'agGroupCellRenderer' },
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                ],
                groupDisplayType: 'custom',
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'group', sort: 'desc' }] });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'desc'],
                ['year', null],
            ]);
            expect(groupKeys(api)).toEqual(['C', 'C/1', 'B', 'B/1', 'A', 'A/2', 'A/1']);
        });

        test('two custom group columns showing one row grouped column: it has the sort of the sorted one', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'group', showRowGroup: 'country', cellRenderer: 'agGroupCellRenderer' },
                    { colId: 'group2', showRowGroup: 'country' },
                    { field: 'country', rowGroup: true, hide: true },
                ],
                groupDisplayType: 'custom',
                animateRows: false,
                rowData,
                getRowId: (params) => params.data.id,
            });

            api.applyColumnState({ state: [{ colId: 'group2', sort: 'desc' }] });
            expect(sorts(api, 'country', 'group', 'group2')).toEqual([
                ['country', 'desc'],
                ['group', null],
                ['group2', 'desc'],
            ]);

            // both sorted: the first one's
            api.applyColumnState({ state: [{ colId: 'group', sort: 'asc' }] });
            expect(sorts(api, 'country', 'group', 'group2')).toEqual([
                ['country', 'asc'],
                ['group', 'asc'],
                ['group2', 'desc'],
            ]);
        });

        test('a sort model naming only the group column, and an autoGroupColumnDef sort set at runtime', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'year', rowGroup: true, hide: true },
                ],
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
            });

            api.setState({ sort: { sortModel: [{ colId: 'ag-Grid-AutoColumn', sort: 'desc' }] } }, [
                'aggregation',
                'columnOrder',
                'columnPinning',
                'columnSizing',
                'columnVisibility',
                'pivot',
                'rowGroup',
            ]);
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'desc'],
                ['year', 'desc'],
            ]);
            expect(groupKeys(api)).toEqual(['C', 'C/1', 'B', 'B/1', 'A', 'A/2', 'A/1']);

            api.setGridOption('autoGroupColumnDef', { sort: 'asc' });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'asc'],
                ['year', 'asc'],
            ]);
            expect(groupKeys(api)).toEqual(['A', 'A/1', 'A/2', 'B', 'B/1', 'C', 'C/1']);

            // the option's sort applies again whenever the option is set, as a column definition's sort does
            api.applyColumnState({ state: [{ colId: 'country', sort: 'desc' }] });
            api.setGridOption('autoGroupColumnDef', { sort: 'asc', headerName: 'Group' });
            expect(sorts(api, 'country', 'year')).toEqual([
                ['country', 'asc'],
                ['year', 'asc'],
            ]);
        });
    });
    describe('the sort priority a group column and the row grouped columns it sorts take', () => {
        const G = 'ag-Grid-AutoColumn';
        const GC = 'ag-Grid-AutoColumn-country';
        const GS = 'ag-Grid-AutoColumn-sport';
        type Step = (api: GridApi) => void;
        const click =
            (colId: string): Step =>
            (api) =>
                getGridElement(api)!
                    .querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"] .ag-header-cell-label`)!
                    .click();
        const state =
            (...items: ColumnState[]): Step =>
            (api) =>
                api.applyColumnState({ state: items });
        // a lone sort keeps no priority of its own
        const sortYear = state({ colId: 'year', sort: 'asc' });
        const setAutoGroupColumnDef =
            (autoGroupColumnDef: ColDef): Step =>
            (api) =>
                api.setGridOption('autoGroupColumnDef', autoGroupColumnDef);
        const columnDefs = (twoGroups = false, country: ColDef = {}, year: ColDef = {}): ColDef[] => [
            { field: 'country', rowGroup: true, hide: true, ...country },
            { field: 'sport', rowGroup: twoGroups, hide: twoGroups },
            { field: 'year', ...year },
            { field: 'gold' },
        ];
        const multipleColumns: GridOptions = { groupDisplayType: 'multipleColumns' };
        const comparator = () => 0;

        test.each<{ name: string; options?: GridOptions; steps: Step[]; expected: string[] }>([
            {
                name: 'a header click ranks the row grouped columns it sorts after a sort with no priority, then the group column',
                steps: [sortYear, click(G)],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: 'a header click on one group column per row grouped column',
                options: multipleColumns,
                steps: [sortYear, click(GC)],
                expected: ['year:0', 'country:1', `${GC}:2`],
            },
            {
                name: 'a header click after a sort with a priority',
                steps: [state({ colId: 'year', sort: 'asc', sortIndex: 0 }), click(G)],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: 'a header click on the group column ranks a row grouped column sorted already just before it, after the other sorts',
                options: { columnDefs: columnDefs(true) },
                steps: [
                    state(
                        { colId: 'country', sort: 'asc', sortIndex: 0 },
                        { colId: 'year', sort: 'asc', sortIndex: 1 }
                    ),
                    click(G),
                ],
                expected: ['year:0', 'country:1', 'sport:2', `${G}:3`],
            },
            {
                name: 'a header click on a row grouped column ranks it after the other sorts, before the group column showing it',
                options: { columnDefs: columnDefs(false, { hide: false }) },
                steps: [sortYear, click('country')],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: 'a state giving the group column a sort and no sortIndex ranks as a header click',
                steps: [sortYear, state({ colId: G, sort: 'asc' })],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: 'a state giving one group column per row grouped column a sort and no sortIndex',
                options: multipleColumns,
                steps: [sortYear, state({ colId: GC, sort: 'asc' })],
                expected: ['year:0', 'country:1', `${GC}:2`],
            },
            {
                name: 'a state giving the group column sortIndex 0 ranks it first, after the row grouped columns it sorts',
                steps: [
                    state({ colId: 'year', sort: 'asc', sortIndex: 0 }),
                    state({ colId: G, sort: 'asc', sortIndex: 0 }),
                ],
                expected: ['country:0', `${G}:1`, 'year:2'],
            },
            {
                name: 'a state giving the group column sortIndex 1 ranks it after a sort with priority 0',
                steps: [
                    state({ colId: 'year', sort: 'asc', sortIndex: 0 }),
                    state({ colId: G, sort: 'asc', sortIndex: 1 }),
                ],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: "a state clearing the group column's sortIndex ranks it by column position, before year, the row grouped column just before it",
                steps: [sortYear, state({ colId: G, sort: 'asc', sortIndex: null })],
                expected: ['country:0', `${G}:1`, 'year:2'],
            },
            {
                name: 'a state sorting the group column ranks a row grouped column sorted already just before it, after the other sorts',
                options: { columnDefs: columnDefs(true) },
                steps: [
                    state(
                        { colId: 'country', sort: 'asc', sortIndex: 0 },
                        { colId: 'year', sort: 'asc', sortIndex: 1 }
                    ),
                    state({ colId: G, sort: 'desc' }),
                ],
                expected: ['year:0', 'country:1', 'sport:2', `${G}:3`],
            },
            {
                name: 'a state sorting two group columns ranks each after its row grouped column, in column order',
                options: { ...multipleColumns, columnDefs: columnDefs(true) },
                steps: [sortYear, state({ colId: GC, sort: 'asc' }, { colId: GS, sort: 'asc' })],
                expected: ['year:0', 'country:1', `${GC}:2`, 'sport:3', `${GS}:4`],
            },
            {
                name: 'a group column a state does not sort keeps its priority, as on a header click',
                options: { ...multipleColumns, columnDefs: columnDefs(true) },
                steps: [click(GC), click('year'), state({ colId: GS, sort: 'asc' })],
                expected: ['country:0', `${GC}:1`, 'year:2', 'sport:3', `${GS}:4`],
            },
            {
                name: 'a group column a header click does not sort keeps its priority',
                options: { ...multipleColumns, columnDefs: columnDefs(true) },
                steps: [click(GC), click('year'), click(GS)],
                expected: ['country:0', `${GC}:1`, 'year:2', 'sport:3', `${GS}:4`],
            },
            {
                name: 'an autoGroupColumnDef sort set after another sort ranks as a header click',
                steps: [sortYear, setAutoGroupColumnDef({ sort: 'asc' })],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: 'a custom group column sorted through state ranks as a header click',
                options: {
                    columnDefs: [
                        { field: 'country', rowGroup: true, hide: true },
                        { field: 'year' },
                        { colId: 'grp', showRowGroup: 'country', cellRenderer: 'agGroupCellRenderer' },
                    ],
                    groupDisplayType: 'custom',
                },
                steps: [sortYear, state({ colId: 'grp', sort: 'asc' })],
                expected: ['year:0', 'country:1', 'grp:2'],
            },
            {
                name: 'a group column coupled again keeps its place after the sorts before it',
                options: { autoGroupColumnDef: { comparator } },
                steps: [click('year'), click(G), setAutoGroupColumnDef({})],
                expected: ['year:0', 'country:1', `${G}:2`],
            },
            {
                name: 'a group column coupled again keeps its place before the sorts after it',
                options: { autoGroupColumnDef: { comparator } },
                steps: [click(G), click('year'), setAutoGroupColumnDef({})],
                expected: ['country:0', `${G}:1`, 'year:2'],
            },
            {
                name: 'a group column coupled again keeps the place its column position gave it',
                options: {
                    columnDefs: columnDefs(false, {}, { sort: 'asc' }),
                    autoGroupColumnDef: { sort: 'asc', comparator },
                },
                steps: [setAutoGroupColumnDef({ sort: 'asc' })],
                expected: ['country:0', `${G}:1`, 'year:2'],
            },
            {
                name: 'resetColumnState ranks the group column as on a new grid',
                options: { columnDefs: columnDefs(false, {}, { sort: 'asc' }), autoGroupColumnDef: { sort: 'asc' } },
                steps: [
                    (api) => api.applyColumnState({ defaultState: { sort: null } }),
                    (api) => api.resetColumnState(),
                ],
                expected: ['country:0', `${G}:1`, 'year:2'],
            },
            {
                name: 'resetColumnState gives back the priorities the column order first gave, whatever order the columns had',
                options: {
                    columnDefs: [
                        { field: 'country', rowGroup: true, hide: true },
                        { field: 'year', sort: 'asc' },
                        { field: 'gold', sort: 'asc' },
                    ],
                },
                steps: [
                    (api) => api.applyColumnState({ state: [{ colId: 'gold' }, { colId: 'year' }], applyOrder: true }),
                    state({ colId: 'gold', sortIndex: 0 }, { colId: 'year', sortIndex: 1 }),
                    (api) => api.resetColumnState(),
                ],
                expected: ['year:0', 'gold:1'],
            },
        ])('$name', async ({ options, steps, expected }) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs(),
                rowData: [
                    { country: 'B', sport: 's', year: 1, gold: 1 },
                    { country: 'A', sport: 't', year: 2, gold: 2 },
                ],
                alwaysMultiSort: true,
                ...options,
            });
            for (const step of steps) {
                step(api);
                await asyncSetTimeout(0);
            }
            const priorities = api
                .getColumnState()
                .filter((s) => s.sort)
                .sort((a, b) => a.sortIndex! - b.sortIndex!)
                .map((s) => `${s.colId}:${s.sortIndex}`);
            expect(priorities).toEqual(expected);
        });
    });

    describe('the sort a column reports is the sort the grid sorts it by', () => {
        const G = 'ag-Grid-AutoColumn';
        const gridsWithTreeData = new TestGridsManager({
            modules: [ClientSideRowModelModule, GridStateModule, RowGroupingModule, TreeDataModule],
        });
        afterEach(() => gridsWithTreeData.reset());

        const rowData = [
            { country: 'B', year: 1 },
            { country: 'A', year: 3 },
            { country: 'C', year: 2 },
        ];
        const columnDefs = (country: ColDef = {}): ColDef[] => [
            { field: 'country', rowGroup: true, hide: true, ...country },
            { field: 'year' },
        ];
        /** The group keys, or the leaves' countries once nothing is grouped, in the order the grid shows them. */
        const rowOrder = (api: GridApi): string[] => {
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (node.group || !api.getRowGroupColumns().length) {
                    keys.push(String(node.group ? node.key : node.data.country));
                }
            });
            return keys;
        };
        const sorts = (api: GridApi, colIds: string[]) =>
            colIds.map((colId) => {
                const state = api.getColumnState().find((s) => s.colId === colId)!;
                return `${colId}:${api.getColumn(colId)!.getSort() ?? null}:${state.sort ?? null}:${state.sortIndex ?? null}`;
            });
        const createGrid = async (gridOptions: GridOptions = {}) => {
            const events: string[] = [];
            const api = gridsWithTreeData.createGrid('myGrid', {
                columnDefs: columnDefs(),
                rowData,
                animateRows: false,
                onSortChanged: (e) =>
                    events.push(`grid:${e.source}:${(e.columns ?? []).map((c) => c.getColId()).sort()}`),
                ...gridOptions,
            });
            await asyncSetTimeout(0);
            events.length = 0;
            return { api, events };
        };

        test('a group column never sorted keeps reporting no sort while its header shows the sort given to the row grouped column it shows', async () => {
            const api = (await createGrid()).api;
            api.applyColumnState({ state: [{ colId: 'country', sort: 'desc' }] });
            await asyncSetTimeout(0);

            const header = getGridElement(api)!.querySelector(`.ag-header-cell[col-id="${G}"]`)!;
            expect({
                sorts: sorts(api, ['country', G]),
                sortModel: api.getState().sort?.sortModel,
                header: [!!header.querySelector('.ag-header-cell-sorted-desc'), header.getAttribute('aria-sort')],
                rows: rowOrder(api),
            }).toEqual({
                sorts: ['country:desc:desc:null', `${G}:null:null:null`],
                sortModel: [{ colId: 'country', sort: 'desc', type: 'default' }],
                header: [true, 'descending'],
                rows: ['C', 'B', 'A'],
            });
        });

        test.each([
            {
                name: 'a comparator uncoupling the group column',
                change: (api: GridApi) => api.setGridOption('autoGroupColumnDef', { comparator: () => 0 }),
                modelUpdates: 0,
            },
            {
                name: 'the column no longer grouped',
                change: (api: GridApi) => api.setRowGroupColumns([]),
                modelUpdates: 1,
            },
        ])(
            'a row grouped column sort the group column cleared stays cleared after $name, which redraws the rows only to regroup them',
            async (row) => {
                const { api, events } = await createGrid({ columnDefs: columnDefs({ sort: 'asc' }) });
                expect(rowOrder(api)).toEqual(['A', 'B', 'C']);
                api.applyColumnState({ state: [{ colId: G, sort: null }] });
                await asyncSetTimeout(0);
                expect([sorts(api, ['country']), rowOrder(api)]).toEqual([['country:null:null:null'], ['B', 'A', 'C']]);
                events.length = 0;
                let modelUpdates = 0;
                api.addEventListener('modelUpdated', () => ++modelUpdates);

                row.change(api);
                await asyncSetTimeout(0);
                expect([sorts(api, ['country']), rowOrder(api), events, modelUpdates]).toEqual([
                    ['country:null:null:null'],
                    ['B', 'A', 'C'],
                    [],
                    row.modelUpdates,
                ]);
            }
        );

        test.each([
            {
                name: 'a comparator uncoupling the group column',
                change: (api: GridApi) => api.setGridOption('autoGroupColumnDef', { comparator: () => 0 }),
            },
            { name: 'the column no longer grouped', change: (api: GridApi) => api.setRowGroupColumns([]) },
        ])('a row grouped column sort the group column cleared stays cleared after $name', async (row) => {
            const { api, events } = await createGrid({ columnDefs: columnDefs({ sort: 'asc' }) });
            expect(rowOrder(api)).toEqual(['A', 'B', 'C']);
            api.applyColumnState({ state: [{ colId: G, sort: null }] });
            await asyncSetTimeout(0);
            expect([sorts(api, ['country']), rowOrder(api)]).toEqual([['country:null:null:null'], ['B', 'A', 'C']]);
            events.length = 0;

            row.change(api);
            await asyncSetTimeout(0);
            expect([sorts(api, ['country']), rowOrder(api), events]).toEqual([
                ['country:null:null:null'],
                ['B', 'A', 'C'],
                [],
            ]);
        });

        test('a header click on the group column raises sortChanged on each column whose sort it changes', async () => {
            const { api, events } = await createGrid();
            for (const colId of [G, 'country']) {
                const column = api.getColumn(colId)!;
                column.addEventListener('sortChanged', () => events.push(`${colId}:${column.getSort()}`));
            }
            getGridElement(api)!
                .querySelector<HTMLElement>(`.ag-header-cell[col-id="${G}"] .ag-header-cell-label`)!
                .click();
            await asyncSetTimeout(0);
            expect(events).toEqual([`${G}:asc`, 'country:asc', `grid:uiColumnSorted:${G},country`]);
        });

        test('tree data turned off: the sorted group column gives its sort to the row grouped column, with one sortChanged and one rows refresh', async () => {
            const { api, events } = await createGrid({
                treeData: true,
                getDataPath: (data) => [data.country],
            });
            api.applyColumnState({ state: [{ colId: G, sort: 'desc' }] });
            await asyncSetTimeout(0);
            events.length = 0;
            let modelUpdates = 0;
            api.addEventListener('modelUpdated', () => ++modelUpdates);

            _processOnChange({ treeData: false }, api);
            await asyncSetTimeout(0);
            expect({ sorts: sorts(api, ['country', G]), rows: rowOrder(api), events, modelUpdates }).toEqual({
                sorts: ['country:desc:desc:0', `${G}:desc:desc:1`],
                rows: ['C', 'B', 'A'],
                events: [`grid:gridOptionsChanged:${G},country`],
                modelUpdates: 1,
            });
        });
    });
    describe('a group column header shows the sort of the columns it groups by, after a regroup', () => {
        const groupHeaderSort = () => {
            const header = document.querySelector('.ag-header-cell[col-id="ag-Grid-AutoColumn"]')!;
            const iconShown = (name: string) => {
                const icon = header.querySelector('.ag-sort-' + name + '-icon');
                return !!icon && !icon.classList.contains('ag-hidden');
            };
            return {
                ascending: iconShown('ascending'),
                descending: iconShown('descending'),
                ariaSort: header.getAttribute('aria-sort'),
            };
        };
        const regroups: Record<string, (api: GridApi) => void> = {
            columnDefs: (api) =>
                api.setGridOption('columnDefs', [
                    { field: 'sport', rowGroup: false, hide: true, sort: 'asc' },
                    { field: 'year', rowGroup: true, hide: true, sort: 'desc' },
                    { field: 'gold' },
                ]),
            setRowGroupColumns: (api) => api.setRowGroupColumns(['year']),
            applyColumnState: (api) =>
                api.applyColumnState({
                    state: [
                        { colId: 'sport', rowGroup: false },
                        { colId: 'year', rowGroup: true },
                    ],
                }),
        };
        test.each(Object.keys(regroups))('regrouped by %s', async (how) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'sport', rowGroup: true, hide: true, sort: 'asc' },
                    { field: 'year', hide: true, sort: 'desc' },
                    { field: 'gold' },
                ],
                rowData: [
                    { sport: 'A', year: 2001, gold: 1 },
                    { sport: 'B', year: 2000, gold: 2 },
                ],
            });
            await asyncSetTimeout(0);
            const before = groupHeaderSort();
            regroups[how](api);
            await asyncSetTimeout(0);

            expect({ before, after: groupHeaderSort() }).toEqual({
                before: { ascending: true, descending: false, ariaSort: 'ascending' },
                after: { ascending: false, descending: true, ariaSort: 'descending' },
            });
        });
    });
});
