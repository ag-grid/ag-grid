import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, TestGridsManager, cachedJSONObjects } from 'ag-test-utils';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

class GroupCountRenderer {
    private eGui = document.createElement('span');
    init(params: any) {
        this.eGui.className = 'group-count-renderer';
        this.eGui.textContent = `${params.api.getRowGroupColumns().length}:${params.value}`;
    }
    getGui() {
        return this.eGui;
    }
    refresh() {
        return false;
    }
}

const groupCountRendererTexts = () =>
    Array.from(document.querySelectorAll('.group-count-renderer')).map((el) => el.textContent);

describe('ag-grid grouping edge cases', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('groupHideOpenParents - hide expanded parent groups', async () => {
        const rowData = cachedJSONObjects.array([
            { id: '1', country: 'Ireland', city: 'Dublin', sport: 'Sailing' },
            { id: '2', country: 'Ireland', city: 'Cork', sport: 'Soccer' },
            { id: '3', country: 'Ireland', city: 'Dublin', sport: 'Football' },
            { id: '4', country: 'Italy', city: 'Rome', sport: 'Soccer' },
            { id: '5', country: 'Italy', city: 'Milan', sport: 'Football' },
        ]);

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'city', rowGroup: true, hide: true },
                { field: 'sport' },
            ],
            autoGroupColumnDef: { headerName: 'Location' },
            animateRows: false,
            groupDefaultExpanded: -1,
            groupHideOpenParents: true,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'groupHideOpenParents=true').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-city:null
            ├── LEAF id:1 ag-Grid-AutoColumn-country:"Ireland" ag-Grid-AutoColumn-city:"Dublin" country:"Ireland" city:"Dublin" sport:"Sailing"
            ├── LEAF id:3 country:"Ireland" city:"Dublin" sport:"Football"
            ├── LEAF id:2 ag-Grid-AutoColumn-city:"Cork" country:"Ireland" city:"Cork" sport:"Soccer"
            ├── LEAF id:4 ag-Grid-AutoColumn-country:"Italy" ag-Grid-AutoColumn-city:"Rome" country:"Italy" city:"Rome" sport:"Soccer"
            └── LEAF id:5 ag-Grid-AutoColumn-city:"Milan" country:"Italy" city:"Milan" sport:"Football"
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-country "Location" width:200
            ├── ag-Grid-AutoColumn-city "Location" width:200
            └── sport "Sport" width:200
        `);
    });

    test('groupHideParentOfSingleChild - remove groups with single children', async () => {
        const rowData = cachedJSONObjects.array([
            { id: '1', department: 'Engineering', team: 'Frontend', name: 'Alice' },
            { id: '2', department: 'Engineering', team: 'Backend', name: 'Bob' },
            { id: '3', department: 'Marketing', team: 'Digital', name: 'Charlie' },
            { id: '4', department: 'Sales', team: 'Enterprise', name: 'Diana' },
        ]);

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'department', rowGroup: true, hide: true },
                { field: 'team', rowGroup: true, hide: true },
                { field: 'name' },
            ],
            autoGroupColumnDef: { headerName: 'Organization' },
            animateRows: false,
            groupDefaultExpanded: -1,
            groupHideParentOfSingleChild: true,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'groupHideParentOfSingleChild=true').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-department-Engineering ag-Grid-AutoColumn:"Engineering"
            │ ├── LEAF id:1 department:"Engineering" team:"Frontend" name:"Alice"
            │ └── LEAF id:2 department:"Engineering" team:"Backend" name:"Bob"
            ├── LEAF id:3 department:"Marketing" team:"Digital" name:"Charlie"
            └── LEAF id:4 department:"Sales" team:"Enterprise" name:"Diana"
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Organization" width:200
            └── name "Name" width:200
        `);
    });

    test('groupHideParentOfSingleChild="leafGroupsOnly" - remove only leaf groups with single children', async () => {
        const rowData = cachedJSONObjects.array([
            { id: '1', department: 'Engineering', team: 'Frontend', name: 'Alice' },
            { id: '2', department: 'Marketing', team: 'Digital', name: 'Charlie' },
        ]);

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'department', rowGroup: true, hide: true },
                { field: 'team', rowGroup: true, hide: true },
                { field: 'name' },
            ],
            autoGroupColumnDef: { headerName: 'Organization' },
            animateRows: false,
            groupDefaultExpanded: -1,
            groupHideParentOfSingleChild: 'leafGroupsOnly',
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'groupHideParentOfSingleChild="leafGroupsOnly"').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-department-Engineering ag-Grid-AutoColumn:"Engineering"
            │ └── LEAF id:1 department:"Engineering" team:"Frontend" name:"Alice"
            └─┬ filler id:row-group-department-Marketing ag-Grid-AutoColumn:"Marketing"
            · └── LEAF id:2 department:"Marketing" team:"Digital" name:"Charlie"
        `);
    });

    test('groupAllowUnbalanced with null/undefined group values', async () => {
        const rowData = cachedJSONObjects.array([
            { id: '1', category: 'A', subcategory: 'A1', name: 'Item 1' },
            { id: '2', category: 'A', subcategory: null, name: 'Item 2' },
            { id: '3', category: 'B', subcategory: undefined, name: 'Item 3' },
            { id: '4', category: null, subcategory: 'C1', name: 'Item 4' },
            { id: '5', category: '', subcategory: '', name: 'Item 5' },
        ]);

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'category', rowGroup: true, hide: true },
                { field: 'subcategory', rowGroup: true, hide: true },
                { field: 'name' },
            ],
            autoGroupColumnDef: { headerName: 'Category' },
            animateRows: false,
            groupDefaultExpanded: -1,
            groupAllowUnbalanced: true,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'groupAllowUnbalanced with nulls').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:5 category:"" subcategory:"" name:"Item 5"
            ├─┬ filler id:row-group-category-A ag-Grid-AutoColumn:"A"
            │ ├── LEAF id:2 category:"A" subcategory:null name:"Item 2"
            │ └─┬ LEAF_GROUP id:row-group-category-A-subcategory-A1 ag-Grid-AutoColumn:"A1"
            │ · └── LEAF id:1 category:"A" subcategory:"A1" name:"Item 1"
            ├─┬ filler id:row-group-category-B ag-Grid-AutoColumn:"B"
            │ └── LEAF id:3 category:"B" name:"Item 3"
            └─┬ filler id:row-group-subcategory-C1 ag-Grid-AutoColumn:"C1"
            · └── LEAF id:4 category:null subcategory:"C1" name:"Item 4"
        `);
    });

    // Regression for AG-16708: valueService.getDataValue() for a showRowGroup column
    // used to apply an early null-return guard to all rows (group and leaf alike) when
    // colRowGroupIndex > rowNode.level.  After the fix the guard is restricted to group
    // rows only (rowNode.group === true), so leaf rows now correctly receive undefined
    // (no value) instead of null from this path.
    test('showRowGroup column getDataValue: null on shallower group rows, undefined on leaf rows', async () => {
        const rowData = cachedJSONObjects.array([
            { id: '1', country: 'Ireland', year: '2000', athlete: 'Alice' },
            { id: '2', country: 'Italy', year: '2001', athlete: 'Bob' },
        ]);

        // `createGridAndWait`: the DOM check below reads the group cell text, which is empty until the
        // first render — the other tests here assert model state only, so plain `createGrid` is fine there.
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                // Two levels of row grouping: country (index 0), year (index 1).
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'athlete' },
                // showRowGroup column for 'year': renders the year group key.
                // On a country-level group row (rowNode.level=0, colRowGroupIndex=1),
                // 1 > 0 is true → should return null (retro-compat).
                // On leaf rows the guard is intentionally skipped → should return undefined.
                {
                    colId: 'showYear',
                    showRowGroup: 'year',
                    cellRenderer: 'agGroupCellRenderer',
                    hide: false,
                },
            ],
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (params) => params.data.id,
        });
        await new GridColumns(
            api,
            `showRowGroup column getDataValue: null on shallower group rows, undefined on lea setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── athlete "Athlete" width:200
            └── showYear width:200
        `);
        await new GridRows(
            api,
            `showRowGroup column getDataValue: null on shallower group rows, undefined on lea setup`
        ).check(`
            ROOT id:ROOT_NODE_ID showYear:null
            ├─┬ filler id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland" showYear:null
            │ └─┬ LEAF_GROUP id:row-group-country-Ireland-year-2000 ag-Grid-AutoColumn:"2000" showYear:"2000"
            │ · └── LEAF id:1 country:"Ireland" year:"2000" athlete:"Alice"
            └─┬ filler id:row-group-country-Italy ag-Grid-AutoColumn:"Italy" showYear:null
            · └─┬ LEAF_GROUP id:row-group-country-Italy-year-2001 ag-Grid-AutoColumn:"2001" showYear:"2001"
            · · └── LEAF id:2 country:"Italy" year:"2001" athlete:"Bob"
        `);

        // Find one country-level group row (level 0) and one leaf row (level 2).
        let countryGroupNode: any = null;
        let leafNode: any = null;
        api.forEachNode((node) => {
            if (node.group && node.level === 0 && !countryGroupNode) {
                countryGroupNode = node;
            }
            if (!node.group && !leafNode) {
                leafNode = node;
            }
        });
        await new GridRows(
            api,
            `showRowGroup column getDataValue: null on shallower group rows, undefined on lea after forEachNode`
        ).check(`
            ROOT id:ROOT_NODE_ID showYear:null
            ├─┬ filler id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland" showYear:null
            │ └─┬ LEAF_GROUP id:row-group-country-Ireland-year-2000 ag-Grid-AutoColumn:"2000" showYear:"2000"
            │ · └── LEAF id:1 country:"Ireland" year:"2000" athlete:"Alice"
            └─┬ filler id:row-group-country-Italy ag-Grid-AutoColumn:"Italy" showYear:null
            · └─┬ LEAF_GROUP id:row-group-country-Italy-year-2001 ag-Grid-AutoColumn:"2001" showYear:"2001"
            · · └── LEAF id:2 country:"Italy" year:"2001" athlete:"Bob"
        `);

        expect(countryGroupNode).not.toBeNull();
        expect(leafNode).not.toBeNull();

        // Country-level group row: showRowGroup column for 'year' (deeper level) → null.
        expect(countryGroupNode.getDataValue('showYear')).toBeNull();

        // Leaf row: showRowGroup guard is skipped for non-group rows → undefined.
        expect(leafNode.getDataValue('showYear')).toBeUndefined();
    });

    interface BlankHeaderCallRow {
        name: string;
        update: GridOptions;
    }
    const blankHeaderCallRows: BlankHeaderCallRow[] = [
        { name: 'alone', update: { groupSuppressBlankHeader: true } },
        {
            name: 'before columnDefs',
            update: {
                groupSuppressBlankHeader: true,
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'v', aggFunc: 'sum' },
                    { field: 'w' },
                ],
            },
        },
        {
            name: 'after columnDefs',
            update: {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'v', aggFunc: 'sum' },
                    { field: 'w' },
                ],
                groupSuppressBlankHeader: true,
            },
        },
    ];

    test.each(blankHeaderCallRows)('groupSuppressBlankHeader set $name shows the open group row aggregate', (row) => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'v', aggFunc: 'sum' },
            ],
            rowData: [
                { id: '1', country: 'IT', v: 2 },
                { id: '2', country: 'IT', v: 3 },
            ],
            getRowId: (params) => params.data.id,
            groupTotalRow: 'bottom',
            groupDefaultExpanded: -1,
        });
        const groupRowSums = () =>
            Array.from(document.querySelectorAll('.ag-row[row-id="row-group-country-IT"] [col-id="v"]')).map(
                (cell) => cell.textContent
            );
        // the total row alone shows the sum while the group is open
        expect(groupRowSums()).toEqual(['']);

        api.updateGridOptions(row.update);

        expect(groupRowSums()).toEqual(['5']);
    });

    test('groupSuppressBlankHeader behavior', async () => {
        const rowData = cachedJSONObjects.array([
            { id: '1', category: '', subcategory: 'Sub1', name: 'Item 1' },
            { id: '2', category: null, subcategory: 'Sub2', name: 'Item 2' },
            { id: '3', category: 'Valid', subcategory: '', name: 'Item 3' },
            { id: '4', category: 'Valid', subcategory: null, name: 'Item 4' },
        ]);

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'category', rowGroup: true, hide: true },
                { field: 'subcategory', rowGroup: true, hide: true },
                { field: 'name' },
            ],
            autoGroupColumnDef: { headerName: 'Category/Sub' },
            animateRows: false,
            groupDefaultExpanded: -1,
            groupSuppressBlankHeader: true,
            rowData,
            getRowId: (params) => params.data.id,
        });

        await new GridRows(api, 'groupSuppressBlankHeader=true').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-category-Valid ag-Grid-AutoColumn:"Valid"
            │ └─┬ LEAF_GROUP id:row-group-category-Valid-subcategory- ag-Grid-AutoColumn:"(Blanks)"
            │ · ├── LEAF id:3 category:"Valid" subcategory:"" name:"Item 3"
            │ · └── LEAF id:4 category:"Valid" subcategory:null name:"Item 4"
            └─┬ filler id:row-group-category- ag-Grid-AutoColumn:"(Blanks)"
            · ├─┬ LEAF_GROUP id:row-group-category--subcategory-Sub1 ag-Grid-AutoColumn:"Sub1"
            · │ └── LEAF id:1 category:"" subcategory:"Sub1" name:"Item 1"
            · └─┬ LEAF_GROUP id:row-group-category--subcategory-Sub2 ag-Grid-AutoColumn:"Sub2"
            · · └── LEAF id:2 category:null subcategory:"Sub2" name:"Item 2"
        `);
    });

    describe('group cell renderer is re-evaluated when row groups change', () => {
        const createGrid = (columnDefs: ColDef[], autoGroupColumnDef?: ColDef) =>
            gridsManager.createGrid('myGrid', {
                columnDefs,
                autoGroupColumnDef,
                groupDefaultExpanded: 1,
                rowData: [
                    { id: '1', company: 'A', website: 'x', revenue: 1 },
                    { id: '2', company: 'B', website: 'y', revenue: 2 },
                ],
                getRowId: (params) => params.data.id,
            });

        test('cellRendererSelector on the grouped column feeds the group inner renderer', async () => {
            const api = createGrid([
                {
                    field: 'company',
                    rowGroup: true,
                    hide: true,
                    cellRendererSelector: (params) =>
                        params.node?.group ? { component: GroupCountRenderer } : undefined,
                },
                { field: 'website', enableRowGroup: true },
                { field: 'revenue' },
            ]);
            await waitFor(() => expect(groupCountRendererTexts()).toEqual(['1:A', '1:B']));

            api.addRowGroupColumns(['website']);
            await waitFor(() => expect(groupCountRendererTexts().slice(0, 2)).toEqual(['2:A', '2:B']));

            api.removeRowGroupColumns(['website']);
            await waitFor(() => expect(groupCountRendererTexts()).toEqual(['1:A', '1:B']));
        });

        test('cellRendererSelector on autoGroupColumnDef', async () => {
            const api = createGrid(
                [
                    { field: 'company', rowGroup: true, hide: true },
                    { field: 'website', enableRowGroup: true },
                    { field: 'revenue' },
                ],
                {
                    cellRendererSelector: (params) =>
                        params.node?.group ? { component: GroupCountRenderer } : undefined,
                }
            );
            await waitFor(() => expect(groupCountRendererTexts()).toEqual(['1:A', '1:B']));

            api.addRowGroupColumns(['website']);
            await waitFor(() => expect(groupCountRendererTexts()).toEqual(['2:A', '2:x', '2:B', '2:y']));
        });
    });

    describe('showOpenedGroup shows the new opened group when the row group columns change', () => {
        const ROW_DATA = [
            { id: 'r1', country: 'UK', sport: 'Rowing' },
            { id: 'r2', country: 'UK', sport: 'Golf' },
            { id: 'r3', country: 'FR', sport: 'Rowing' },
        ];
        const columnDefs = (groupBy: 'country' | 'sport'): ColDef[] => [
            { field: 'country', rowGroup: groupBy === 'country', enableRowGroup: true },
            { field: 'sport', rowGroup: groupBy === 'sport', enableRowGroup: true },
        ];

        const leafAutoColumnTexts = () =>
            Object.fromEntries(
                ['r1', 'r2', 'r3'].map((id) => [
                    id,
                    document.querySelector(`[row-id="${id}"] [col-id="ag-Grid-AutoColumn"]`)?.textContent?.trim(),
                ])
            );

        test('turning showOpenedGroup on at runtime shows each leaf row its opened group', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnDefs('country'),
                groupDefaultExpanded: -1,
                rowData: ROW_DATA,
                getRowId: (params) => params.data.id,
            });
            await waitFor(() => expect(leafAutoColumnTexts()).toEqual({ r1: '', r2: '', r3: '' }));

            api.setGridOption('showOpenedGroup', true);
            await waitFor(() => expect(leafAutoColumnTexts()).toEqual({ r1: 'UK', r2: 'UK', r3: 'FR' }));
        });

        test.each([
            ['setRowGroupColumns', (api: GridApi) => api.setRowGroupColumns(['sport'])],
            [
                'applyColumnState',
                (api: GridApi) =>
                    api.applyColumnState({
                        state: [
                            { colId: 'country', rowGroup: false },
                            { colId: 'sport', rowGroup: true },
                        ],
                    }),
            ],
            ['columnDefs', (api: GridApi) => api.setGridOption('columnDefs', columnDefs('sport'))],
        ])(
            'leaf rows show their new opened group after the row group columns change (%s)',
            async (_path, changeRowGroups) => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: columnDefs('country'),
                    showOpenedGroup: true,
                    groupDefaultExpanded: -1,
                    rowData: ROW_DATA,
                    getRowId: (params) => params.data.id,
                });
                await waitFor(() => expect(leafAutoColumnTexts()).toEqual({ r1: 'UK', r2: 'UK', r3: 'FR' }));

                changeRowGroups(api);
                await waitFor(() => expect(leafAutoColumnTexts()).toEqual({ r1: 'Rowing', r2: 'Golf', r3: 'Rowing' }));
            }
        );
    });
});
