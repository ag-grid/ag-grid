import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    TestGridsManager,
    applyTransactionChecked,
    asyncSetTimeout,
} from 'ag-test-utils';
import { vi } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, GridStateModule, enableDevValidations } from 'ag-grid-community';
import { CalculatedColumnsModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

describe('pivot with groupHierarchy (date-time)', () => {
    // Tests ported from e2e: documentation/ag-grid-docs/src/content/docs/pivoting-column-groups/_examples/pivoting-date-time/example.spec.ts

    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, PivotModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    const createPivotDateTimeGrid = (additionalOptions: Partial<GridOptions> = {}) => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'athlete' },
                { field: 'country', rowGroup: true },
                { field: 'sport' },
                {
                    field: 'date',
                    enablePivot: true,
                    groupHierarchy: ['year', 'month'],
                },
                { field: 'total', aggFunc: 'sum' },
            ],
            pivotMode: true,
            groupDefaultExpanded: -1,
            getRowId: ({ data }) => data.id,
            ...additionalOptions,
        };

        const api = gridsManager.createGrid('pivotDateTime', gridOptions);

        // Add sample data with dates
        applyTransactionChecked(api, {
            add: [
                {
                    id: '1',
                    athlete: 'Athlete A',
                    country: 'USA',
                    sport: 'Swimming',
                    date: new Date(2000, 9, 15),
                    total: 5,
                },
                {
                    id: '2',
                    athlete: 'Athlete B',
                    country: 'USA',
                    sport: 'Running',
                    date: new Date(2000, 9, 20),
                    total: 3,
                },
                {
                    id: '3',
                    athlete: 'Athlete C',
                    country: 'USA',
                    sport: 'Cycling',
                    date: new Date(2000, 10, 5),
                    total: 4,
                },
                {
                    id: '4',
                    athlete: 'Athlete D',
                    country: 'Ireland',
                    sport: 'Swimming',
                    date: new Date(2001, 0, 10),
                    total: 2,
                },
                {
                    id: '5',
                    athlete: 'Athlete E',
                    country: 'Ireland',
                    sport: 'Running',
                    date: new Date(2001, 5, 15),
                    total: 6,
                },
            ],
        });

        return api;
    };

    // Helper to get GridRows options for pivot with date hierarchy - only include auto column for simplicity
    const getGridRowsOptions = () => {
        return {
            forcedColumns: ['ag-Grid-AutoColumn'],
            printHiddenRows: false,
        };
    };

    test('quarter date-part groups each month into the correct quarter', async () => {
        const api = gridsManager.createGrid('quarterHierarchy', {
            columnDefs: [
                { field: 'date', rowGroup: true, hide: true, groupHierarchy: ['quarter'] },
                { field: 'v', aggFunc: 'sum' },
            ],
            groupDefaultExpanded: -1,
            getRowId: ({ data }) => data.id,
        });
        applyTransactionChecked(api, {
            add: [
                { id: 'mar', date: new Date(2020, 2, 1), v: 1 }, // month 3 → Q1
                { id: 'jul', date: new Date(2020, 6, 1), v: 1 }, // month 7 → Q3
                { id: 'oct', date: new Date(2020, 9, 1), v: 1 }, // month 10 → Q4
            ],
        });

        // Quarter is derived from the 1-based month: Q1=1-3, Q2=4-6, Q3=7-9, Q4=10-12.
        // March → Q1, July → Q3, October → Q4 (the months that the old `/4` math mis-bucketed).
        await new GridRows(api, 'quarter groups', { forcedColumns: ['ag-Grid-AutoColumn'] }).check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ filler id:row-group-ag-Grid-HierarchyColumn-date-quarter-1 ag-Grid-AutoColumn:"1"
            │ └─┬ LEAF_GROUP id:row-group-ag-Grid-HierarchyColumn-date-quarter-1-date-2020-03-01 ag-Grid-AutoColumn:"2020-03-01"
            │ · └── LEAF id:mar
            ├─┬ filler id:row-group-ag-Grid-HierarchyColumn-date-quarter-3 ag-Grid-AutoColumn:"3"
            │ └─┬ LEAF_GROUP id:row-group-ag-Grid-HierarchyColumn-date-quarter-3-date-2020-07-01 ag-Grid-AutoColumn:"2020-07-01"
            │ · └── LEAF id:jul
            └─┬ filler id:row-group-ag-Grid-HierarchyColumn-date-quarter-4 ag-Grid-AutoColumn:"4"
            · └─┬ LEAF_GROUP id:row-group-ag-Grid-HierarchyColumn-date-quarter-4-date-2020-10-01 ag-Grid-AutoColumn:"2020-10-01"
            · · └── LEAF id:oct
        `);
    });

    test('pivot by date column creates hierarchy columns (year -> month)', async () => {
        const api = createPivotDateTimeGrid();

        // Set pivot columns via API (equivalent to drag-drop in e2e)
        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        // Verify pivot result columns are created with hierarchy structure
        const pivotColumns = api.getPivotResultColumns();
        expect(pivotColumns).not.toBeNull();
        expect(pivotColumns!.length).toBeGreaterThan(0);

        // Verify column IDs contain the hierarchy prefix pattern
        const pivotColIds = pivotColumns!.map((col) => col.getColId());

        // Should have columns for different year/month combinations
        const hasHierarchyColumns = pivotColIds.some(
            (id) =>
                id.includes('ag-Grid-HierarchyColumn-date-year') && id.includes('ag-Grid-HierarchyColumn-date-month')
        );
        expect(hasHierarchyColumns).toBe(true);

        // Verify via GridRows snapshot
        await new GridRows(api, 'pivot with date hierarchy', getGridRowsOptions()).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA"
            └── LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "2000" GROUP closed
            │ ├─┬ "10" GROUP closed hidden
            │ │ ├─┬ "2000-10-15" GROUP hidden
            │ │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2000-10-2000-10-15_total "Total" width:200 columnGroupShow:open hidden
            │ │ ├─┬ "2000-10-20" GROUP hidden
            │ │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2000-10-2000-10-20_total "Total" width:200 columnGroupShow:open hidden
            │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2000-10_total "Total" width:200 columnGroupShow:closed hidden
            │ ├─┬ "11" GROUP closed hidden
            │ │ ├─┬ "2000-11-05" GROUP hidden
            │ │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2000-11-2000-11-05_total "Total" width:200 columnGroupShow:open hidden
            │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2000-11_total "Total" width:200 columnGroupShow:closed hidden
            │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2000_total "Total" width:200 columnGroupShow:closed
            └─┬ "2001" GROUP closed
              ├─┬ "01" GROUP closed hidden
              │ ├─┬ "2001-01-10" GROUP hidden
              │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2001-01-2001-01-10_total "Total" width:200 columnGroupShow:open hidden
              │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2001-01_total "Total" width:200 columnGroupShow:closed hidden
              ├─┬ "06" GROUP closed hidden
              │ ├─┬ "2001-06-15" GROUP hidden
              │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2001-06-2001-06-15_total "Total" width:200 columnGroupShow:open hidden
              │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2001-06_total "Total" width:200 columnGroupShow:closed hidden
              └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_2001_total "Total" width:200 columnGroupShow:closed
        `);
    });

    test('removing the pivot source col leaves year/month as pivot dimensions (result regroups to year -> month)', async () => {
        const api = createPivotDateTimeGrid();
        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        // [year, month, date] are the pivot dimensions.
        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);

        api.removePivotColumns(['date']);
        await asyncSetTimeout(0);
        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
        ]);

        await new GridColumns(api, 'pivot result after removing the date source dimension').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "2000" GROUP closed
            │ ├─┬ "10" GROUP hidden
            │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month_2000-10_total "Total" width:200 columnGroupShow:open hidden
            │ ├─┬ "11" GROUP hidden
            │ │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month_2000-11_total "Total" width:200 columnGroupShow:open hidden
            │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month_2000_total "Total" width:200 columnGroupShow:closed
            └─┬ "2001" GROUP closed
              ├─┬ "01" GROUP hidden
              │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month_2001-01_total "Total" width:200 columnGroupShow:open hidden
              ├─┬ "06" GROUP hidden
              │ └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month_2001-06_total "Total" width:200 columnGroupShow:open hidden
              └── pivot_ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month_2001_total "Total" width:200 columnGroupShow:closed
        `);
    });

    test('setPivotColumns toggles pivot result columns', async () => {
        const api = createPivotDateTimeGrid();

        // Initially no pivot columns
        expect(api.getPivotColumns()).toHaveLength(0);

        // Verify initial state without pivot - no pivot result columns
        const initialPivotResultCols = api.getPivotResultColumns();
        expect(initialPivotResultCols == null || initialPivotResultCols.length === 0).toBe(true);

        // Set date as pivot column
        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        // Should now have pivot columns set
        const pivotCols = api.getPivotColumns();
        expect(pivotCols.length).toBeGreaterThan(0);

        // Verify pivot result columns exist
        const afterSetPivotResultCols = api.getPivotResultColumns();
        expect(afterSetPivotResultCols).not.toBeNull();
        expect(afterSetPivotResultCols!.length).toBeGreaterThan(0);

        // Verify via GridRows snapshot with pivot enabled
        await new GridRows(api, 'after setPivotColumns', getGridRowsOptions()).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA"
            └── LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
        `);

        // Clear pivot columns
        api.setPivotColumns([]);
        await asyncSetTimeout(0);

        // Should be empty again
        expect(api.getPivotColumns()).toHaveLength(0);

        // Pivot result columns should be cleared (returns null or empty array)
        const clearedPivotResultCols = api.getPivotResultColumns();
        expect(clearedPivotResultCols == null || clearedPivotResultCols.length === 0).toBe(true);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── total "Total" width:200 aggFunc:sum
        `);
    });

    test('pivotIndex auto-pivots column with groupHierarchy', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'athlete' },
                { field: 'country', rowGroup: true },
                { field: 'sport' },
                {
                    field: 'date',
                    pivotIndex: 0,
                    groupHierarchy: ['year', 'month'],
                },
                { field: 'total', aggFunc: 'sum' },
            ],
            pivotMode: true,
            groupDefaultExpanded: -1,
            getRowId: ({ data }) => data.id,
        };

        const api = gridsManager.createGrid('pivotIndexDateTime', gridOptions);

        applyTransactionChecked(api, {
            add: [
                {
                    id: '1',
                    athlete: 'Athlete A',
                    country: 'USA',
                    sport: 'Swimming',
                    date: new Date(2000, 9, 15),
                    total: 5,
                },
                {
                    id: '2',
                    athlete: 'Athlete B',
                    country: 'Ireland',
                    sport: 'Running',
                    date: new Date(2001, 0, 10),
                    total: 3,
                },
            ],
        });

        await asyncSetTimeout(0);

        // With pivotIndex, pivot columns should be auto-set
        const pivotCols = api.getPivotColumns();
        expect(pivotCols.length).toBeGreaterThan(0);

        // Verify pivot result columns exist with hierarchy
        const pivotResultCols = api.getPivotResultColumns();
        expect(pivotResultCols).not.toBeNull();
        expect(pivotResultCols!.length).toBeGreaterThan(0);

        // Verify the hierarchy structure in column IDs
        const pivotColIds = pivotResultCols!.map((col) => col.getColId());
        const hasHierarchyColumns = pivotColIds.some(
            (id) =>
                id.includes('ag-Grid-HierarchyColumn-date-year') && id.includes('ag-Grid-HierarchyColumn-date-month')
        );
        expect(hasHierarchyColumns).toBe(true);

        // Verify via GridRows snapshot
        await new GridRows(api, 'pivotIndex with groupHierarchy', getGridRowsOptions()).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA"
            └── LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
        `);
    });

    test('pivot columns for year 2000 and 2001 are created from sample data', async () => {
        const api = createPivotDateTimeGrid();

        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        // Verify pivot result columns exist
        const pivotResultCols = api.getPivotResultColumns();
        expect(pivotResultCols).not.toBeNull();
        expect(pivotResultCols!.length).toBeGreaterThan(0);

        // Verify we have columns for year 2000 (our sample data has 2000 and 2001)
        const pivotColIds = pivotResultCols!.map((col) => col.getColId());
        const year2000Cols = pivotColIds.filter((id) => id.includes('2000'));
        expect(year2000Cols.length).toBeGreaterThan(0);

        // Verify we have columns for year 2001
        const year2001Cols = pivotColIds.filter((id) => id.includes('2001'));
        expect(year2001Cols.length).toBeGreaterThan(0);

        // Verify via GridRows snapshot
        await new GridRows(api, 'pivot with 2000 and 2001 data', getGridRowsOptions()).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA"
            └── LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
        `);
    });

    test('re-setting identical columnDefs does not leave destroyed hierarchy columns', async () => {
        const api = createPivotDateTimeGrid();
        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        const firstRun = api.getPivotResultColumns();
        expect(firstRun).not.toBeNull();
        expect(firstRun!.length).toBeGreaterThan(0);

        // Capture hierarchy column instances before the rebuild. These are the beans at risk
        // of being destroyed and re-exposed via the ID-equal early-return.
        const hierarchyColsBefore = api
            .getColumns()!
            .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-date'));
        expect(hierarchyColsBefore.length).toBeGreaterThan(0);

        // Re-apply the same columnDefs. This rebuilds the colDefTree, which on the buggy
        // path destroyed the hierarchy beans before keeping them via the ID-equal early-return.
        api.setGridOption('columnDefs', [
            { field: 'athlete' },
            { field: 'country', rowGroup: true },
            { field: 'sport' },
            {
                field: 'date',
                enablePivot: true,
                groupHierarchy: ['year', 'month'],
            },
            { field: 'total', aggFunc: 'sum' },
        ]);
        await asyncSetTimeout(0);

        const hierarchyColsAfter = api
            .getColumns()!
            .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-date'));
        expect(hierarchyColsAfter.length).toBeGreaterThan(0);
        for (const col of hierarchyColsAfter) {
            expect((col as any).isAlive()).toBe(true);
        }

        await new GridRows(api, 'hierarchy columns after re-setting identical defs', getGridRowsOptions()).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF_GROUP collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA"
            └── LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
        `);
    });

    test('virtual cols sort before their source col when both are row-grouped', async () => {
        const api = gridsManager.createGrid('hierarchyRowGroup', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        const rowGroupCols = api.getRowGroupColumns().map((c) => c.getColId());
        const yearIdx = rowGroupCols.findIndex((id) => id.includes('-date-year'));
        const monthIdx = rowGroupCols.findIndex((id) => id.includes('-date-month'));
        const dateIdx = rowGroupCols.findIndex((id) => id === 'date');
        expect(yearIdx).toBeGreaterThanOrEqual(0);
        expect(monthIdx).toBeGreaterThanOrEqual(0);
        expect(dateIdx).toBeGreaterThanOrEqual(0);
        expect(yearIdx).toBeLessThan(monthIdx);
        expect(monthIdx).toBeLessThan(dateIdx);

        await new GridColumns(api, 'date hierarchy as row groups').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year "Date (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month "Date (Month)" width:200
            ├── ag-Grid-AutoColumn-date "Date" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);
    });

    test('removing a hierarchy source col leaves its virtual cols grouped (virtuals are independent columns)', async () => {
        const api = gridsManager.createGrid('hierarchyDeactivate', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);

        api.removeRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
        ]);

        api.addRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        api.applyColumnState({ state: [{ colId: 'date', rowGroup: false }] });
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
        ]);
    });

    test('clearing all row-group columns also clears the hierarchy virtuals (setRowGroupColumns([]))', async () => {
        const api = gridsManager.createGrid('hierarchyClearAll', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);

        api.setRowGroupColumns([]);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([]);
    });

    const YEAR_COL = 'ag-Grid-HierarchyColumn-date-year';
    const MONTH_COL = 'ag-Grid-HierarchyColumn-date-month';

    const createHierarchyGrid = (id: string) =>
        gridsManager.createGrid(id, {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });

    test('adding a hierarchy source col that is already grouped leaves its ungrouped levels ungrouped', async () => {
        const api = createHierarchyGrid('hierarchyReAddSource');
        await asyncSetTimeout(0);
        api.removeRowGroupColumns([YEAR_COL]);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([MONTH_COL, 'date']);

        api.addRowGroupColumns(['date']);
        await asyncSetTimeout(0);

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([MONTH_COL, 'date']);
        expect(api.getColumn(YEAR_COL)!.isRowGroupActive()).toBe(false);
    });

    test('an array getRowGroupColumns returned keeps its order when column state reorders hierarchy groups', async () => {
        const api = gridsManager.createGrid('hierarchyHeldArray', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);
        const before = api.getRowGroupColumns();
        expect(before.map((c) => c.getColId())).toEqual(['country', YEAR_COL, MONTH_COL, 'date']);

        api.applyColumnState({
            state: [
                { colId: 'date', rowGroupIndex: 0 },
                { colId: 'country', rowGroupIndex: 1 },
            ],
        });
        await asyncSetTimeout(0);

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([YEAR_COL, MONTH_COL, 'date', 'country']);
        expect(before.map((c) => c.getColId())).toEqual(['country', YEAR_COL, MONTH_COL, 'date']);
    });

    test('column state reordering the pivots moves a hierarchy source with its levels, and an array getPivotColumns returned keeps its order', async () => {
        const api = gridsManager.createGrid('hierarchyHeldPivotArray', {
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'date', pivot: true, groupHierarchy: ['year', 'month'] },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1), gold: 1 },
                { country: 'UK', date: new Date(2021, 5, 15), gold: 2 },
            ],
        });
        await asyncSetTimeout(0);
        const before = api.getPivotColumns();
        expect(before.map((c) => c.getColId())).toEqual(['country', YEAR_COL, MONTH_COL, 'date']);

        api.applyColumnState({
            state: [
                { colId: 'date', pivotIndex: 0 },
                { colId: 'country', pivotIndex: 1 },
            ],
        });
        await asyncSetTimeout(0);

        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual([YEAR_COL, MONTH_COL, 'date', 'country']);
        expect(before.map((c) => c.getColId())).toEqual(['country', YEAR_COL, MONTH_COL, 'date']);
    });

    test('setRowGroupColumns gives the same groups whatever the current hierarchy state', async () => {
        const api = createHierarchyGrid('hierarchyExplicitList');
        await asyncSetTimeout(0);

        const seated = [YEAR_COL, MONTH_COL, 'date'];
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(seated);

        // From fully grouped, the source col alone still seats its levels...
        api.setRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(seated);

        // ...and so does the identical call from nothing grouped.
        api.setRowGroupColumns([]);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([]);
        api.setRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(seated);

        // Re-applying the current list (the save/restore shape) is a no-op.
        api.setRowGroupColumns(api.getRowGroupColumns());
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(seated);
    });

    test('removeRowGroupColumns drops one hierarchy level without disturbing the rest', async () => {
        const api = createHierarchyGrid('hierarchyRemoveLevel');
        await asyncSetTimeout(0);

        api.removeRowGroupColumns([YEAR_COL]);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([MONTH_COL, 'date']);
        expect(api.getColumn(YEAR_COL)!.isRowGroupActive()).toBe(false);

        // Removing the last remaining level leaves only the source col.
        api.removeRowGroupColumns([MONTH_COL]);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['date']);
    });

    test('a list naming hierarchy levels is honoured literally, a bare source col still seats them all', async () => {
        const api = createHierarchyGrid('hierarchyExplicitLevels');
        await asyncSetTimeout(0);
        const ids = () => api.getRowGroupColumns().map((c) => c.getColId());
        expect(ids()).toEqual([YEAR_COL, MONTH_COL, 'date']);

        // Naming a level explicitly selects exactly the named levels — the only way to group by one of them.
        api.setRowGroupColumns([MONTH_COL, 'date']);
        await asyncSetTimeout(0);
        expect(ids()).toEqual([MONTH_COL, 'date']);

        // Still a pure function of the list: naming no level seats every configured one, however we got here.
        api.setRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        expect(ids()).toEqual([YEAR_COL, MONTH_COL, 'date']);
        api.setRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        expect(ids()).toEqual([YEAR_COL, MONTH_COL, 'date']);
    });

    test('a removed hierarchy level is not re-seated by a later full-list set (drop-zone add / reorder)', async () => {
        const api = createHierarchyGrid('hierarchyRemovalSurvivesSet');
        await asyncSetTimeout(0);
        const ids = () => api.getRowGroupColumns().map((c) => c.getColId());

        api.removeRowGroupColumns([YEAR_COL]);
        await asyncSetTimeout(0);
        expect(ids()).toEqual([MONTH_COL, 'date']);

        // The drop zone commits an add or a reorder as a full-list set of the remaining pills. The level the
        // user removed must not come back with it.
        api.setRowGroupColumns(ids());
        await asyncSetTimeout(0);
        expect(ids()).toEqual([MONTH_COL, 'date']);

        api.setRowGroupColumns([...ids(), 'country']);
        await asyncSetTimeout(0);
        expect(ids()).toEqual([MONTH_COL, 'date', 'country']);
    });

    test('removePivotColumns drops one hierarchy level without disturbing the rest', async () => {
        const api = gridsManager.createGrid('hierarchyRemovePivotLevel', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'date', pivot: true, groupHierarchy: ['year', 'month'] },
                { field: 'total', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1), total: 1 },
                { country: 'UK', date: new Date(2021, 5, 15), total: 2 },
            ],
            pivotMode: true,
        });
        await asyncSetTimeout(0);

        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual([YEAR_COL, MONTH_COL, 'date']);

        api.removePivotColumns([YEAR_COL]);
        await asyncSetTimeout(0);
        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual([MONTH_COL, 'date']);

        api.removePivotColumns([MONTH_COL]);
        await asyncSetTimeout(0);
        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual(['date']);
    });

    test('hierarchy virtuals inherit enableRowGroup so their row-group-panel chips stay draggable', async () => {
        const api = gridsManager.createGrid('hierarchyEnableRowGroup', {
            columnDefs: [
                { field: 'country' },
                { field: 'date', rowGroup: true, enableRowGroup: true, groupHierarchy: ['year', 'month'] },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        // The row-group-panel drop zone only lets a chip drag when its column reports isAllowRowGroup();
        // the date-part virtuals must inherit it from the source so they can be reordered.
        const year = api.getColumn('ag-Grid-HierarchyColumn-date-year')!;
        const month = api.getColumn('ag-Grid-HierarchyColumn-date-month')!;
        expect(year.isAllowRowGroup()).toBe(true);
        expect(month.isAllowRowGroup()).toBe(true);
    });

    test('changing an inline hierarchy part def refreshes the hierarchy column in place (same colId)', async () => {
        const api = gridsManager.createGrid('hierarchyInlineRefresh', {
            columnDefs: [{ field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y', headerName: 'Year A' }] }],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = api.getColumn('y')!;
        expect(before.getColDef().headerName).toBe('Year A');

        // Same colId 'y', changed header: the existing hierarchy col's def must be reapplied (not left stale,
        // and not rebuilt — same instance).
        api.setGridOption('columnDefs', [
            { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y', headerName: 'Year B' }] },
        ]);
        await asyncSetTimeout(0);
        expect(api.getColumn('y')).toBe(before);
        expect(api.getColumn('y')!.getColDef().headerName).toBe('Year B');
    });

    describe('a kept hierarchy level on setting columnDefs', () => {
        const calcGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, RowGroupingModule, CalculatedColumnsModule, GridStateModule],
        });
        afterEach(() => calcGridsManager.reset());
        const rowData = [{ date: new Date(2020, 0, 1) }];
        const dateDef = (y: ColDef, withMonth: boolean): ColDef => ({
            field: 'date',
            rowGroup: true,
            groupHierarchy: [{ colId: 'y', ...y }, ...(withMonth ? [{ colId: 'm' }] : [])],
        });
        const levelState = (api: GridApi) => {
            const col = api.getColumn('y')!;
            return { width: col.getActualWidth(), visible: col.isVisible(), pinned: col.getPinned() };
        };

        test.each([
            ['width', false, { width: 100 }, { width: 200 }, { width: 200 }],
            ['width', true, { width: 100 }, { width: 200 }, { width: 200 }],
            ['pinned', true, {}, { pinned: 'left' as const }, { pinned: 'left' }],
            ['hide', false, { hide: false }, { hide: true }, { visible: false }],
        ])('takes the %s its inline part sets (adding a part: %s)', async (_name, addPart, from, to, expected) => {
            const api = gridsManager.createGrid('hierarchyLevelState', { columnDefs: [dateDef(from, false)], rowData });
            await asyncSetTimeout(0);
            const before = api.getColumn('y');

            api.setGridOption('columnDefs', [dateDef(to, addPart)]);
            await asyncSetTimeout(0);
            expect(api.getColumn('y')).toBe(before);
            expect(levelState(api)).toMatchObject(expected);
        });

        test('keeps a named part level the user showed, as its definition sets no hide', async () => {
            const yearId = 'ag-Grid-HierarchyColumn-date-year';
            const def: ColDef = { field: 'date', rowGroup: true, groupHierarchy: ['year'] };
            const api = gridsManager.createGrid('hierarchyLevelShown', { columnDefs: [def], rowData });
            await asyncSetTimeout(0);
            expect(api.getColumn(yearId)!.isVisible()).toBe(false);
            api.setColumnsVisible([yearId], true);

            api.setGridOption('columnDefs', [{ ...def }]);
            await asyncSetTimeout(0);
            expect(api.getColumn(yearId)!.isVisible()).toBe(true);
        });

        test.each([
            {
                name: 'a named part made inline takes its hide',
                from: 'year',
                shown: false,
                visible: true,
            },
            {
                name: 'an inline part made named keeps it shown',
                from: 'inline',
                shown: true,
                visible: true,
            },
        ])('$name', async ({ from, shown, visible }) => {
            const yearId = 'ag-Grid-HierarchyColumn-date-year';
            const inline: ColDef = { colId: yearId, valueGetter: () => 2020, hide: from === 'year' ? false : true };
            const def = (part: 'year' | ColDef): ColDef => ({ field: 'date', rowGroup: true, groupHierarchy: [part] });
            const api = gridsManager.createGrid('hierarchyLevelPartForm', {
                columnDefs: [def(from === 'year' ? 'year' : inline)],
                rowData,
            });
            await asyncSetTimeout(0);
            const before = api.getColumn(yearId);
            if (shown) {
                api.setColumnsVisible([yearId], true);
            }

            api.setGridOption('columnDefs', [def(from === 'year' ? inline : 'year')]);
            await asyncSetTimeout(0);
            expect({ kept: api.getColumn(yearId) === before, visible: api.getColumn(yearId)!.isVisible() }).toEqual({
                kept: true,
                visible,
            });
        });

        test('keeps the width the user gave it on an internal rebuild', async () => {
            const api = calcGridsManager.createGrid('hierarchyLevelRebuild', {
                columnDefs: [dateDef({ width: 100 }, false)],
                rowData,
                calculatedColumns: true,
            });
            await asyncSetTimeout(0);
            api.applyColumnState({ state: [{ colId: 'y', width: 333 }] });

            // restoring a calculated column rebuilds the columns from the same definitions
            api.setState({
                userColumns: [
                    {
                        colId: 'calc',
                        created: true,
                        parentGroupId: null,
                        properties: [{ property: 'calculatedExpression', value: '1' }],
                    },
                ],
            });
            await asyncSetTimeout(0);
            expect(api.getColumn('calc')).not.toBeNull();
            expect(levelState(api).width).toBe(333);
        });
    });

    test.each([
        ['a field equal to a part colId', [{ colId: 'y' }], { field: 'y' }, 'y_1'],
        ['an anonymous column at a numeric part colId', [{ colId: '0' }], { headerName: 'Anon' }, '1'],
        [
            'a field equal to a generated part id',
            ['year'],
            { field: 'ag-Grid-HierarchyColumn-date-year' },
            'ag-Grid-HierarchyColumn-date-year_1',
        ],
    ])('adding %s keeps the hierarchy column at its id', async (_name, groupHierarchy, added, addedId) => {
        const date: ColDef = { field: 'date', rowGroup: true, groupHierarchy };
        const api = gridsManager.createGrid('hierarchyIdKept', {
            columnDefs: [date, { field: 'z' }],
            rowData: [{ date: new Date(2020, 0, 1), z: 1 }],
        });
        await asyncSetTimeout(0);
        const partId = api.getAllGridColumns()[1].getColId();

        api.setGridOption('columnDefs', [date, { field: 'z' }, added]);
        await asyncSetTimeout(0);
        expect(api.getAllGridColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-AutoColumn',
            partId,
            'date',
            'z',
            addedId,
        ]);
    });

    test.each([
        ['a part colId another column has as its field', [{ colId: 'y' }], { field: 'y' }, ['y_1', 'date', 'y']],
        ['a numeric part colId', [{ colId: '0' }], { headerName: 'Anon' }, ['0_1', 'date', '0']],
        [
            'a generated part id another column has as its field',
            ['year'],
            { field: 'ag-Grid-HierarchyColumn-date-year' },
            ['ag-Grid-HierarchyColumn-date-year_1', 'date', 'ag-Grid-HierarchyColumn-date-year'],
        ],
    ])('a new grid with %s gives the hierarchy column another id', async (_name, groupHierarchy, other, ids) => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const date: ColDef = { field: 'date', rowGroup: true, groupHierarchy };
        const api = gridsManager.createGrid('hierarchyIdYields', {
            columnDefs: [date, other],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        expect({
            ids: api.getAllGridColumns().map((c) => c.getColId()),
            warned: warn.mock.calls.flat().join(' ').includes('warning #273'),
        }).toEqual({ ids: ['ag-Grid-AutoColumn', ...ids], warned: typeof groupHierarchy[0] !== 'string' });
    });

    test.each([
        ['string', '"7"'],
        ['number', '7'],
    ])(
        'a %s part colId a column then declares goes to that column, the hierarchy column taking a suffix',
        async (_form, colId) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            // JSON definitions, where a colId can be a number
            const date = (): ColDef[] =>
                JSON.parse(
                    `[{"field":"date","rowGroup":true,"groupHierarchy":[{"colId":${colId},"headerName":"Part"}]}]`
                );
            const api = gridsManager.createGrid('hierarchyPartDeclared', {
                columnDefs: date(),
                rowData: [{ date: new Date(2020, 0, 1) }],
            });
            await asyncSetTimeout(0);

            const updated = (): ColDef[] => [...date(), ...JSON.parse(`[{"colId":${colId},"headerName":"User"}]`)];
            api.setGridOption('columnDefs', updated());
            await asyncSetTimeout(0);
            const fresh = gridsManager.createGrid('hierarchyPartDeclaredFresh', {
                columnDefs: updated(),
                rowData: [{ date: new Date(2020, 0, 1) }],
            });
            await asyncSetTimeout(0);
            const columns = (grid: GridApi) =>
                grid.getAllGridColumns().map((c) => `${c.getColId()} ${c.getColDef().headerName}`);
            expect({
                columns: columns(api),
                fresh: columns(fresh),
                warned: warn.mock.calls.flat().join(' ').includes('warning #273'),
            }).toEqual({
                columns: ['ag-Grid-AutoColumn Group', '7_1 Part', 'date undefined', '7 User'],
                fresh: ['ag-Grid-AutoColumn Group', '7_1 Part', 'date undefined', '7 User'],
                warned: true,
            });
        }
    );

    test('a column without colId or field skips a kept number part colId, as it does its string form', async () => {
        // JSON definitions, where a colId can be a number
        const date = (): ColDef[] => JSON.parse('[{"field":"date","rowGroup":true,"groupHierarchy":[{"colId":1}]}]');
        const api = gridsManager.createGrid('hierarchyNumberPartPositional', {
            columnDefs: date(),
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = api.getColumn('1');
        api.setGridOption('columnDefs', [{ headerName: 'A' }, ...date(), { headerName: 'B' }]);
        await asyncSetTimeout(0);
        expect(api.getAllGridColumns().map((c) => (c === before ? 'kept' : String(c.getColId())))).toEqual([
            'ag-Grid-AutoColumn',
            'kept',
            '0',
            'date',
            '2',
        ]);
    });

    test('a number part colId switched to its string form keeps its hierarchy column at its string form, with its sort', async () => {
        // JSON definitions, where a colId can be a number
        const date = (colId: string): ColDef[] =>
            JSON.parse(`[{"field":"date","rowGroup":true,"groupHierarchy":[{"colId":${colId}}]}]`);
        const api = gridsManager.createGrid('hierarchyNumberPartSwitched', {
            columnDefs: date('1'),
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = api.getColumn('1');
        api.applyColumnState({ state: [{ colId: '1', sort: 'asc' }] });

        api.setGridOption('columnDefs', date('"1"'));
        await asyncSetTimeout(0);
        const col = api.getColumn('1');
        expect({ kept: col === before, id: col?.getColId(), sort: col?.getSort() }).toEqual({
            kept: true,
            id: '1',
            sort: 'asc',
        });
    });

    test('a number part colId 0 gives its hierarchy column the id "0", as a column colId 0 does', async () => {
        const api = gridsManager.createGrid('hierarchyNumberPartZero', {
            // JSON definitions, where a colId can be a number
            columnDefs: JSON.parse('[{"field":"date","rowGroup":true,"groupHierarchy":[{"colId":0}]}]'),
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);

        expect(api.getColumn('0')?.getColId()).toBe('0');
    });

    test('removing the first of two number part colIds keeps the other part’s hierarchy column', async () => {
        // JSON definitions, where a colId can be a number
        const date = (parts: string): ColDef[] =>
            JSON.parse(`[{"field":"date","rowGroup":true,"groupHierarchy":${parts}}]`);
        const api = gridsManager.createGrid('hierarchyNumberParts', {
            columnDefs: date('[{"colId":2},{"colId":1}]'),
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = api.getColumn('1');

        api.setGridOption('columnDefs', date('[{"colId":1}]'));
        await asyncSetTimeout(0);
        expect(api.getAllGridColumns().map((c) => (c === before ? 'kept' : c.getColId()))).toEqual([
            'ag-Grid-AutoColumn',
            'kept',
            'date',
        ]);
    });

    test.each([
        ['a part colId', [{ colId: 'year' }], 'year'],
        ['a generated part id', ['year'], 'ag-Grid-HierarchyColumn-date-year'],
    ])('a column replacing a removed hierarchy source takes the id of its %s', async (_name, groupHierarchy, field) => {
        const date: ColDef = { field: 'date', rowGroup: true, groupHierarchy };
        const api = gridsManager.createGrid('hierarchyIdFreed', {
            columnDefs: [date],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);

        api.setGridOption('columnDefs', [{ field }]);
        await asyncSetTimeout(0);
        expect(api.getAllGridColumns().map((c) => c.getColId())).toEqual([field]);
    });

    test('a column added at the part colId of a source without colId or field keeps the hierarchy column at it', async () => {
        const source: ColDef = {
            headerName: 'When',
            valueGetter: (p) => p.data?.date,
            rowGroup: true,
            groupHierarchy: [{ colId: 'y' }],
        };
        const api = gridsManager.createGrid('hierarchyAnonymousSource', {
            columnDefs: [source],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = api.getColumn('y');

        api.setGridOption('columnDefs', [source, { field: 'y' }]);
        await asyncSetTimeout(0);
        expect({ same: api.getColumn('y') === before, added: api.getAllGridColumns().at(-1)?.getColId() }).toEqual({
            same: true,
            added: 'y_1',
        });
    });

    test('a pivot result column whose colId a hierarchy column holds takes another id', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const api = gridsManager.createGrid('hierarchyIdPivotResult', {
            columnDefs: [
                { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }] },
                { field: 'k', pivot: true },
                { field: 'v', aggFunc: 'sum' },
            ],
            pivotMode: true,
            processPivotResultColDef: (colDef) => {
                colDef.colId = 'y';
            },
            rowData: [{ date: new Date(2020, 0, 1), k: 'A', v: 1 }],
        });
        await asyncSetTimeout(0);
        expect({
            hierarchyAtY: api.getColumn('y')?.getColDef().pivotValueColumn === undefined,
            warned: warn.mock.calls.flat().join(' ').includes('warning #273'),
        }).toEqual({ hierarchyAtY: true, warned: true });
    });

    test.each([
        ['a field', [{ field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }] }]],
        [
            'no colId or field',
            [
                {
                    headerName: 'When',
                    valueGetter: (p) => p.data?.date,
                    rowGroup: true,
                    groupHierarchy: [{ colId: 'y' }],
                },
            ],
        ],
        ['a duplicate field', [{ field: 'date' }, { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }] }]],
    ] as [string, ColDef[]][])(
        'setting the same definitions again keeps a column whose colId a part of a source with %s holds',
        async (_name, sources) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `y` is taken
            const api = gridsManager.createGrid('hierarchyIdColIdKept', {
                columnDefs: sources,
                rowData: [{ date: new Date(2020, 0, 1) }],
            });
            await asyncSetTimeout(0);
            const defs: ColDef[] = [...sources, { colId: 'y', headerName: 'Y' }];
            api.setGridOption('columnDefs', defs);
            const before = api.getColumn('y_1');
            api.applyColumnState({ state: [{ colId: 'y_1', width: 333 }] });

            api.setGridOption('columnDefs', defs);
            await asyncSetTimeout(0);
            expect({ same: api.getColumn('y_1') === before, width: api.getColumn('y_1')?.getActualWidth() }).toEqual({
                same: true,
                width: 333,
            });
            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
        }
    );

    test('setting the same definitions again keeps a column whose colId a part of a later duplicate colId source holds', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `date` and `y` are taken
        const first: ColDef = { colId: 'date', field: 'date' };
        const source: ColDef = { colId: 'date', field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }] };
        const api = gridsManager.createGrid('hierarchyIdLaterSource', {
            columnDefs: [first, source],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const defs: ColDef[] = [first, { colId: 'y', headerName: 'Y' }, source];
        api.setGridOption('columnDefs', defs);
        const before = api.getColumn('y_1');
        api.applyColumnState({ state: [{ colId: 'y_1', width: 333 }] });

        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        expect({ same: api.getColumn('y_1') === before, width: api.getColumn('y_1')?.getActualWidth() }).toEqual({
            same: true,
            width: 333,
        });
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test.each([
        ['removed', [{ colId: 'part', headerName: 'L1' }]],
        [
            'given another colId',
            [
                { colId: 'q', headerName: 'L2' },
                { colId: 'part', headerName: 'L1' },
            ],
        ],
    ])('a hierarchy level keeps its own column when the sibling holding its suffix is %s', async (_name, nextParts) => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `part` is taken
        const source = (groupHierarchy: ColDef[]): ColDef => ({ field: 'd', enableRowGroup: true, groupHierarchy });
        const primary: ColDef = { colId: 'part', field: 'a' };
        const api = gridsManager.createGrid('hierarchySiblingSuffixHolder', {
            columnDefs: [
                primary,
                source([
                    { colId: 'part_1', headerName: 'L2' },
                    { colId: 'part', headerName: 'L1' },
                ]),
            ],
            rowData: [{ a: 1, d: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const level = (name: string) => api.getAllGridColumns().find((c) => c.getColDef().headerName === name);
        const l1 = level('L1')!;
        expect([l1.getColId(), level('L2')?.getColId()]).toEqual(['part_2', 'part_1']);
        api.applyColumnState({
            state: [
                { colId: 'part_2', width: 111 },
                { colId: 'part_1', width: 222 },
            ],
        });

        api.setGridOption('columnDefs', [primary, source(nextParts)]);
        await asyncSetTimeout(0);
        const kept = level('L1');
        expect({ same: kept === l1, id: kept?.getColId(), width: kept?.getActualWidth() }).toEqual({
            same: true,
            id: 'part_2',
            width: 111,
        });
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('a field a later definition makes at a hierarchy level’s suffixed id goes to that column, as in a new grid', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `y` is taken
        const date: ColDef = { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y', headerName: 'H' }] };
        const rowData = [{ date: new Date(2020, 0, 1) }];
        const api = gridsManager.createGrid('hierarchySuffixYieldsToField', {
            columnDefs: [date, { field: 'y' }],
            rowData,
        });
        await asyncSetTimeout(0);
        expect(api.getColumn('y_1')?.getColDef().headerName).toBe('H');

        const defs: ColDef[] = [date, { field: 'y' }, { field: 'y_1' }];
        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        const ids = (gridApi: GridApi) =>
            gridApi
                .getAllGridColumns()
                .map((c) => `${c.getColId()}:${c.getColDef().headerName ?? c.getColDef().field}`);
        const updated = ids(api);
        gridsManager.reset();
        const fresh = ids(gridsManager.createGrid('hierarchySuffixYieldsToFieldFresh', { columnDefs: defs, rowData }));
        expect({ updated, fresh }).toEqual({
            updated: ['ag-Grid-AutoColumn:Group', 'y_2:H', 'date:date', 'y:y', 'y_1:y_1'],
            fresh: ['ag-Grid-AutoColumn:Group', 'y_2:H', 'date:date', 'y:y', 'y_1:y_1'],
        });
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('removing the column that holds a hierarchy part’s id keeps the hierarchy column and its width', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const date: ColDef = { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }] };
        const api = gridsManager.createGrid('hierarchyIdKeptAfterBlocker', {
            columnDefs: [date, { field: 'y' }],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = api.getColumn('y_1');
        api.applyColumnState({ state: [{ colId: 'y_1', width: 333 }] });

        api.setGridOption('columnDefs', [date]);
        await asyncSetTimeout(0);
        expect({
            same: api.getColumn('y_1') === before,
            width: api.getColumn('y_1')?.getActualWidth(),
            warned: warn.mock.calls.flat().join(' ').includes('warning #273'),
        }).toEqual({ same: true, width: 333, warned: true });
    });

    test('removing the column that holds the colId two parts of one source share keeps both hierarchy columns', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `y` is taken
        const date: ColDef = { field: 'date', rowGroup: true, groupHierarchy: [{ colId: 'y' }, { colId: 'y' }] };
        const api = gridsManager.createGrid('hierarchySharedIdKeptAfterBlocker', {
            columnDefs: [date, { field: 'y' }],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const before = [api.getColumn('y_1'), api.getColumn('y_2')];

        api.setGridOption('columnDefs', [date]);
        await asyncSetTimeout(0);
        expect({
            kept: [api.getColumn('y_1'), api.getColumn('y_2')].map((c, i) => c != null && c === before[i]),
        }).toEqual({
            kept: [true, true],
        });
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test.each([
        ['initialAggFunc', { colId: 'y', initialAggFunc: 'count' }, { values: ['y'], pivots: [] }],
        ['initialPivot', { colId: 'y', initialPivot: true }, { values: [], pivots: ['y'] }],
    ])('a hierarchy part’s %s applies to the column it creates', async (_name, part, expected) => {
        const api = gridsManager.createGrid('hierarchyPartInitialProps', {
            columnDefs: [{ field: 'date', enableRowGroup: true, enablePivot: true, groupHierarchy: [part] }],
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        expect({
            values: api.getValueColumns().map((c) => c.getColId()),
            pivots: api.getPivotColumns().map((c) => c.getColId()),
        }).toEqual(expected);
    });

    test('two hierarchy parts with one colId get distinct ids', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const api = gridsManager.createGrid('hierarchySharedPartColId', {
            columnDefs: [
                { field: 'd1', rowGroup: true, groupHierarchy: [{ colId: 'y' }] },
                { field: 'd2', rowGroup: true, groupHierarchy: [{ colId: 'y' }] },
            ],
            rowData: [{ d1: new Date(2020, 0, 1), d2: new Date(2021, 0, 1) }],
        });
        await asyncSetTimeout(0);
        expect(
            api
                .getAllGridColumns()
                .map((c) => c.getColId())
                .sort()
        ).toEqual(['ag-Grid-AutoColumn', 'd1', 'd2', 'y', 'y_1']);
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('a hierarchy level keeps its column when a sibling level declares its suffixed id', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `part` is taken
        const defs: ColDef[] = [
            { colId: 'part', field: 'a' },
            {
                field: 'd',
                enableRowGroup: true,
                groupHierarchy: [
                    { colId: 'part', headerName: 'L1' },
                    { colId: 'part_1', headerName: 'L2' },
                ],
            },
        ];
        const api = gridsManager.createGrid('hierarchySiblingDeclaresSuffix', {
            columnDefs: defs,
            rowData: [{ a: 1, d: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const levels = () =>
            ['L1', 'L2'].map((name) => api.getAllGridColumns().find((c) => c.getColDef().headerName === name)!);
        const [l1, l2] = levels();
        api.applyColumnState({
            state: [
                { colId: l1.getColId(), width: 111, sort: 'asc' },
                { colId: l2.getColId(), width: 222 },
            ],
        });

        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        expect(
            levels().map((c, i) => ({
                id: c.getColId(),
                same: c === [l1, l2][i],
                width: c.getActualWidth(),
                sort: c.getSort() ?? null,
            }))
        ).toEqual([
            { id: 'part_2', same: true, width: 111, sort: 'asc' },
            { id: 'part_1', same: true, width: 222, sort: null },
        ]);
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('a new hierarchy level’s suffix skips the part id of a sibling kept at a suffix, so the level keeps its column', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `x` and `x_1` are taken
        const source = (groupHierarchy: ColDef[]): ColDef => ({ field: 'd', enableRowGroup: true, groupHierarchy });
        const api = gridsManager.createGrid('hierarchySuffixSkipsKeptSiblingPartId', {
            columnDefs: [{ colId: 'x_1', field: 'b' }, source([{ colId: 'x_1', headerName: 'L2' }])],
            rowData: [{ a: 1, b: 2, d: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const defs: ColDef[] = [
            { colId: 'x', field: 'a' },
            source([
                { colId: 'x', headerName: 'L1' },
                { colId: 'x_1', headerName: 'L2' },
            ]),
        ];
        const level = (name: string) => api.getAllGridColumns().find((c) => c.getColDef().headerName === name)!;
        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        const l1 = level('L1');

        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        expect({ l1: l1.getColId(), l2: level('L2').getColId(), kept: level('L1') === l1 }).toEqual({
            l1: 'x_2',
            l2: 'x_1_1',
            kept: true,
        });
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('a sibling’s part id that one level skips stays free for another source’s level', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `x` and `x_1` are taken
        const source = (field: string, groupHierarchy: ColDef[]): ColDef => ({
            field,
            enableRowGroup: true,
            groupHierarchy,
        });
        const api = gridsManager.createGrid('hierarchySkippedSiblingIdStaysFree', {
            columnDefs: [{ colId: 'x_1', field: 'b' }, source('d1', [{ colId: 'x_1', headerName: 'L2' }])],
            rowData: [{ a: 1, b: 2, d1: new Date(2020, 0, 1), d2: new Date(2021, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const defs: ColDef[] = [
            { colId: 'x', field: 'a' },
            source('d1', [
                { colId: 'x', headerName: 'L1' },
                { colId: 'x_1', headerName: 'L2' },
            ]),
            source('d2', [{ colId: 'x', headerName: 'M' }]),
        ];
        const ids = () =>
            ['L1', 'L2', 'M'].map((name) => api.getAllGridColumns().find((c) => c.getColDef().headerName === name)!);
        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        const before = ids();

        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        expect(ids().map((c, i) => `${c.getColId()}:${c === before[i]}`)).toEqual([
            'x_2:true',
            'x_1_1:true',
            'x_1:true',
        ]);
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('a new level takes its free part id while another source’s level stays kept at a suffix of it', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); // warning 273: `yr` is taken
        const source = (field: string, headerName: string): ColDef => ({
            field,
            enableRowGroup: true,
            groupHierarchy: [{ colId: 'yr', headerName }],
        });
        const api = gridsManager.createGrid('hierarchyLevelTakesFreedPartId', {
            columnDefs: [{ colId: 'yr', field: 'b' }, source('da', 'A')],
            rowData: [{ b: 1, da: new Date(2020, 0, 1), dc: new Date(2021, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const level = (name: string) => api.getAllGridColumns().find((c) => c.getColDef().headerName === name)!;
        const a = level('A');
        const defs = [source('da', 'A'), source('dc', 'C')];
        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        const c = level('C');

        api.setGridOption('columnDefs', defs);
        await asyncSetTimeout(0);
        expect({
            a: level('A').getColId(),
            c: level('C').getColId(),
            kept: [level('A') === a, level('C') === c],
        }).toEqual({
            a: 'yr_1',
            c: 'yr',
            kept: [true, true],
        });
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    });

    test('every canonical date part extracts the expected value', async () => {
        const api = gridsManager.createGrid('hierarchyAllParts', {
            columnDefs: [
                {
                    field: 'date',
                    enableRowGroup: true,
                    groupHierarchy: ['year', 'quarter', 'month', 'formattedMonth', 'day', 'hour', 'minute', 'second'],
                },
            ],
            rowData: [{ date: new Date(2021, 6, 15, 14, 30, 45) }], // 15 July 2021, 14:30:45
        });
        await asyncSetTimeout(0);
        const node = api.getDisplayedRowAtIndex(0)!;
        const val = (part: string) =>
            api.getCellValue({ rowNode: node, colKey: `ag-Grid-HierarchyColumn-date-${part}` });
        expect(val('year')).toBe('2021');
        expect(val('quarter')).toBe('3'); // July is in Q3 (months 7-9)
        expect(val('month')).toBe('07');
        expect(val('formattedMonth')).toBe('July');
        expect(val('day')).toBe('15');
        expect(val('hour')).toBe('14');
        expect(val('minute')).toBe(':30'); // `_getDateParts` formats minute/second with a leading colon
        expect(val('second')).toBe(':45');

        const parts = ['year', 'quarter', 'month', 'formattedMonth', 'day', 'hour', 'minute', 'second'];
        const forcedColumns = parts.map((p) => `ag-Grid-HierarchyColumn-date-${p}`);
        await new GridColumns(api, 'all date-part hierarchy columns').checkColumns(`
            CENTER
            └── date "Date" width:200
        `);
        await new GridRows(api, 'all date-part values', { forcedColumns }).check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-quarter:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date-formattedMonth:null ag-Grid-HierarchyColumn-date-day:null ag-Grid-HierarchyColumn-date-hour:null ag-Grid-HierarchyColumn-date-minute:null ag-Grid-HierarchyColumn-date-second:null
            └── LEAF id:0 ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-quarter:"3" ag-Grid-HierarchyColumn-date-month:"07" ag-Grid-HierarchyColumn-date-formattedMonth:"July" ag-Grid-HierarchyColumn-date-day:"15" ag-Grid-HierarchyColumn-date-hour:"14" ag-Grid-HierarchyColumn-date-minute:":30" ag-Grid-HierarchyColumn-date-second:":45"
        `);
    });

    test('changing defaultColDef refreshes the hierarchy column defs in place', async () => {
        const api = gridsManager.createGrid('hierarchyDefaultColDef', {
            columnDefs: [{ field: 'date', rowGroup: true, groupHierarchy: ['year'] }],
            defaultColDef: { width: 150 },
            rowData: [{ date: new Date(2020, 0, 1) }],
        });
        await asyncSetTimeout(0);
        const col = api.getColumn('ag-Grid-HierarchyColumn-date-year')!;
        expect(col.getColDef().width).toBe(150);

        api.setGridOption('defaultColDef', { width: 250 });
        await asyncSetTimeout(0);
        expect(api.getColumn('ag-Grid-HierarchyColumn-date-year')).toBe(col); // reused, not rebuilt
        expect(api.getColumn('ag-Grid-HierarchyColumn-date-year')!.getColDef().width).toBe(250);
    });

    test('adding a hierarchy part at runtime creates the new column (plan grows)', async () => {
        const api = gridsManager.createGrid('hierarchyPlanGrow', {
            columnDefs: [{ field: 'date', rowGroup: true, groupHierarchy: ['year'] }],
            rowData: [{ date: new Date(2020, 0, 1) }],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'date',
        ]);

        api.setGridOption('columnDefs', [{ field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }]);
        await asyncSetTimeout(0);
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);
    });

    test('two independent hierarchy sources keep each virtual run ordered before its own source', async () => {
        const api = gridsManager.createGrid('twoHierarchies', {
            columnDefs: [
                { field: 'country' },
                { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] },
                { field: 'date2', rowGroup: true, groupHierarchy: ['year', 'quarter'] },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1), date2: new Date(2019, 3, 1) },
                { country: 'UK', date: new Date(2021, 5, 15), date2: new Date(2018, 8, 20) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await new GridColumns(
            api,
            `two independent hierarchy sources keep each virtual run ordered before its own s setup`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year "Date (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month "Date (Month)" width:200
            ├── ag-Grid-AutoColumn-date "Date" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year "Date2 (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter "Date2 (Quarter)" width:200
            ├── ag-Grid-AutoColumn-date2 "Date2" width:200
            ├── country "Country" width:200
            ├── date "Date" width:200 rowGroup
            └── date2 "Date2" width:200 rowGroup
        `);
        await new GridRows(
            api,
            `two independent hierarchy sources keep each virtual run ordered before its own s setup`
        ).check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            ├─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01 ag-Grid-AutoColumn-date:"2020-01-01" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-ag-Grid-HierarchyColumn-date2-year-2019 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:"2019" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-ag-Grid-HierarchyColumn-date2-year-2019-ag-Grid-HierarchyColumn-date2-quarter-2 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:"2" ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-ag-Grid-HierarchyColumn-date2-year-2019-ag-Grid-HierarchyColumn-date2-quarter-2-date2-2019-04-01 ag-Grid-AutoColumn-date2:"2019-04-01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · · · · └── LEAF hidden id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-HierarchyColumn-date2-year:"2019" ag-Grid-HierarchyColumn-date2-quarter:"2" country:"USA" date:"2020-01-01" date2:"2019-04-01"
            └─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2021 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15 ag-Grid-AutoColumn-date:"2021-06-15" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-ag-Grid-HierarchyColumn-date2-year-2018 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:"2018" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-ag-Grid-HierarchyColumn-date2-year-2018-ag-Grid-HierarchyColumn-date2-quarter-3 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:"3" ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-ag-Grid-HierarchyColumn-date2-year-2018-ag-Grid-HierarchyColumn-date2-quarter-3-date2-2018-09-20 ag-Grid-AutoColumn-date2:"2018-09-20" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · · · · └── LEAF hidden id:1 ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-HierarchyColumn-date2-year:"2018" ag-Grid-HierarchyColumn-date2-quarter:"3" country:"UK" date:"2021-06-15" date2:"2018-09-20"
        `);
        await asyncSetTimeout(0);

        // Each source's virtuals stay grouped and ordered (year before month / year before quarter),
        // immediately before that source col; the two source groups keep their colDef order.
        const rowGroupCols = api.getRowGroupColumns().map((c) => c.getColId());
        expect(rowGroupCols).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
            'ag-Grid-HierarchyColumn-date2-year',
            'ag-Grid-HierarchyColumn-date2-quarter',
            'date2',
        ]);
        await new GridRows(
            api,
            `two independent hierarchy sources keep each virtual run ordered before its own s final state`
        ).check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            ├─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01 ag-Grid-AutoColumn-date:"2020-01-01" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-ag-Grid-HierarchyColumn-date2-year-2019 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:"2019" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-ag-Grid-HierarchyColumn-date2-year-2019-ag-Grid-HierarchyColumn-date2-quarter-2 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:"2" ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-ag-Grid-HierarchyColumn-date2-year-2019-ag-Grid-HierarchyColumn-date2-quarter-2-date2-2019-04-01 ag-Grid-AutoColumn-date2:"2019-04-01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            │ · · · · · └── LEAF hidden id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-HierarchyColumn-date2-year:"2019" ag-Grid-HierarchyColumn-date2-quarter:"2" country:"USA" date:"2020-01-01" date2:"2019-04-01"
            └─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2021 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15 ag-Grid-AutoColumn-date:"2021-06-15" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-ag-Grid-HierarchyColumn-date2-year-2018 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:"2018" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-ag-Grid-HierarchyColumn-date2-year-2018-ag-Grid-HierarchyColumn-date2-quarter-3 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-quarter:"3" ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-ag-Grid-HierarchyColumn-date2-year-2018-ag-Grid-HierarchyColumn-date2-quarter-3-date2-2018-09-20 ag-Grid-AutoColumn-date2:"2018-09-20" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null ag-Grid-HierarchyColumn-date2-quarter:null
            · · · · · · └── LEAF hidden id:1 ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-HierarchyColumn-date2-year:"2018" ag-Grid-HierarchyColumn-date2-quarter:"3" country:"UK" date:"2021-06-15" date2:"2018-09-20"
        `);
    });

    test('applyColumnState row-group ordering sorts mixed hierarchy + plain cols correctly', async () => {
        const api = gridsManager.createGrid('stateOrder', {
            columnDefs: [
                { field: 'country' },
                { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
                { field: 'date2', enableRowGroup: true, groupHierarchy: ['year'] },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1), date2: new Date(2019, 3, 1) },
                { country: 'UK', date: new Date(2021, 5, 15), date2: new Date(2018, 8, 20) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await new GridColumns(
            api,
            `applyColumnState row-group ordering sorts mixed hierarchy + plain cols correctly setup`
        ).checkColumns(`
            CENTER
            ├── country "Country" width:200
            ├── date "Date" width:200
            └── date2 "Date2" width:200
        `);
        await new GridRows(
            api,
            `applyColumnState row-group ordering sorts mixed hierarchy + plain cols correctly setup`
        ).check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            ├── LEAF id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-HierarchyColumn-date2-year:"2019" country:"USA" date:"2020-01-01" date2:"2019-04-01"
            └── LEAF id:1 ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-HierarchyColumn-date2-year:"2018" country:"UK" date:"2021-06-15" date2:"2018-09-20"
        `);
        await asyncSetTimeout(0);

        api.applyColumnState({
            state: [
                { colId: 'date', rowGroupIndex: 0 },
                { colId: 'country', rowGroupIndex: 1 },
                { colId: 'date2', rowGroupIndex: 2 },
            ],
            applyOrder: true,
        });
        await new GridColumns(
            api,
            `applyColumnState row-group ordering sorts mixed hierarchy + plain cols correctly after applyColumnState`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year "Date (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month "Date (Month)" width:200
            ├── ag-Grid-AutoColumn-date "Date" width:200
            ├── ag-Grid-AutoColumn-country "Country" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year "Date2 (Year)" width:200
            ├── ag-Grid-AutoColumn-date2 "Date2" width:200
            ├── date "Date" width:200 rowGroup
            ├── country "Country" width:200 rowGroup
            └── date2 "Date2" width:200 rowGroup
        `);
        await new GridRows(
            api,
            `applyColumnState row-group ordering sorts mixed hierarchy + plain cols correctly after applyColumnState`
        ).check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            ├─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            │ └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            │ · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01 ag-Grid-AutoColumn-date:"2020-01-01" ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            │ · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-country-USA ag-Grid-AutoColumn-country:"USA" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            │ · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-country-USA-ag-Grid-HierarchyColumn-date2-year-2019 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:"2019" ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            │ · · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01-country-USA-ag-Grid-HierarchyColumn-date2-year-2019-date2-2019-04-01 ag-Grid-AutoColumn-date2:"2019-04-01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            │ · · · · · └── LEAF hidden id:0 date:"2020-01-01" country:"USA" date2:"2019-04-01" ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"01" ag-Grid-HierarchyColumn-date2-year:"2019"
            └─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2021 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:null ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-AutoColumn-date:null ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15 ag-Grid-AutoColumn-date:"2021-06-15" ag-Grid-AutoColumn-country:null ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-country-UK ag-Grid-AutoColumn-country:"UK" ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:null ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            · · · · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-country-UK-ag-Grid-HierarchyColumn-date2-year-2018 ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date2-year:"2018" ag-Grid-AutoColumn-date2:null ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            · · · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15-country-UK-ag-Grid-HierarchyColumn-date2-year-2018-date2-2018-09-20 ag-Grid-AutoColumn-date2:"2018-09-20" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date2-year:null
            · · · · · · └── LEAF hidden id:1 date:"2021-06-15" country:"UK" date2:"2018-09-20" ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-HierarchyColumn-date2-year:"2018"
        `);
        await asyncSetTimeout(0);

        // Each source's virtuals sort immediately before that source; the source groups + plain col
        // order by their rowGroupIndex (date group, then country, then date2 group).
        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
            'country',
            'ag-Grid-HierarchyColumn-date2-year',
            'date2',
        ]);
    });

    test('adding groupHierarchy at runtime creates virtual columns', async () => {
        const api = gridsManager.createGrid('addHierarchy', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true }],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
            groupDefaultExpanded: -1,
        });
        await asyncSetTimeout(0);

        const beforeIds = api.getAllGridColumns().map((c) => c.getColId());
        expect(beforeIds.filter((id) => id.startsWith('ag-Grid-HierarchyColumn-date'))).toHaveLength(0);

        api.setGridOption('columnDefs', [
            { field: 'country' },
            { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] },
        ]);
        await asyncSetTimeout(0);

        const afterIds = api.getAllGridColumns().map((c) => c.getColId());
        const hierarchyIds = afterIds.filter((id) => id.startsWith('ag-Grid-HierarchyColumn-date'));
        expect(hierarchyIds.length).toBeGreaterThan(0);
        expect(new Set(hierarchyIds).size).toBe(hierarchyIds.length);

        await new GridColumns(api, 'hierarchy added at runtime').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);
        await new GridRows(api, 'rows after hierarchy added').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            └─┬ filler id:row-group-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn:"2020" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · └─┬ filler id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn:"06" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · └─┬ LEAF_GROUP id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-06-date-2020-06-15 ag-Grid-AutoColumn:"2020-06-15" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · · └── LEAF id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"06" country:"USA" date:"2020-06-15"
        `);
    });

    test('removing groupHierarchy at runtime destroys virtual columns', async () => {
        const api = gridsManager.createGrid('removeHierarchy', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
            groupDefaultExpanded: -1,
        });
        await asyncSetTimeout(0);

        const virtualColsBefore = api
            .getAllGridColumns()
            .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-date'));
        expect(virtualColsBefore.length).toBeGreaterThan(0);

        api.setGridOption('columnDefs', [{ field: 'country' }, { field: 'date', rowGroup: true }]);
        await asyncSetTimeout(0);

        const virtualColsAfter = api
            .getAllGridColumns()
            .filter((c) => c.getColId().startsWith('ag-Grid-HierarchyColumn-date'));
        expect(virtualColsAfter).toHaveLength(0);

        for (const col of virtualColsBefore) {
            expect((col as any).isAlive()).toBe(false);
        }

        await new GridColumns(api, 'hierarchy removed at runtime').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);
        await new GridRows(api, 'rows after hierarchy removed').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP id:row-group-date-2020-06-15 ag-Grid-AutoColumn:"2020-06-15"
            · └── LEAF id:0 country:"USA" date:"2020-06-15"
        `);
    });

    test('changing groupHierarchy array contents regenerates virtuals', async () => {
        const api = gridsManager.createGrid('changeHierarchy', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year'] }],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
        });
        await asyncSetTimeout(0);

        const yearVirtualsBefore = api.getAllGridColumns().filter((c) => c.getColId().includes('-date-year'));
        const monthVirtualsBefore = api.getAllGridColumns().filter((c) => c.getColId().includes('-date-month'));
        expect(yearVirtualsBefore.length).toBeGreaterThan(0);
        expect(monthVirtualsBefore).toHaveLength(0);

        api.setGridOption('columnDefs', [
            { field: 'country' },
            { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] },
        ]);
        await asyncSetTimeout(0);

        const yearVirtualsAfter = api.getAllGridColumns().filter((c) => c.getColId().includes('-date-year'));
        const monthVirtualsAfter = api.getAllGridColumns().filter((c) => c.getColId().includes('-date-month'));
        expect(yearVirtualsAfter.length).toBeGreaterThan(0);
        expect(monthVirtualsAfter.length).toBeGreaterThan(0);

        const allIds = api.getAllGridColumns().map((c) => c.getColId());
        expect(new Set(allIds).size).toBe(allIds.length);

        await new GridColumns(api, 'hierarchy expanded year → year+month').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);
        await new GridRows(api, 'rows after hierarchy expanded').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            └─┬ filler collapsed id:row-group-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn:"2020" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · └─┬ filler collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn:"06" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · └─┬ LEAF_GROUP collapsed hidden id:row-group-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-06-date-2020-06-15 ag-Grid-AutoColumn:"2020-06-15" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · · └── LEAF hidden id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"06" country:"USA" date:"2020-06-15"
        `);
    });

    test('getPivotResultColumns() returns null when pivot mode is off', async () => {
        const api = gridsManager.createGrid('pivotOff', {
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'sport' }, { field: 'gold', aggFunc: 'sum' }],
            rowData: [{ country: 'USA', sport: 'Swim', gold: 5 }],
        });
        await asyncSetTimeout(0);

        const cols = api.getPivotResultColumns();
        expect(cols == null || cols.length === 0).toBe(true);

        await new GridColumns(api, 'pivot mode off — no pivot result cols').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── country "Country" width:200 rowGroup
            ├── sport "Sport" width:200
            └── gold "Gold" width:200 aggFunc:sum
        `);
    });

    test('toggling pivot mode off after on clears pivot result cols', async () => {
        const api = createPivotDateTimeGrid();
        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        expect(api.getPivotResultColumns()).not.toBeNull();
        expect(api.getPivotResultColumns()!.length).toBeGreaterThan(0);

        api.setGridOption('pivotMode', false);
        await asyncSetTimeout(0);

        const cols = api.getPivotResultColumns();
        expect(cols == null || cols.length === 0).toBe(true);

        await new GridColumns(api, 'after pivotMode → false').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── athlete "Athlete" width:200
            ├── country "Country" width:200 rowGroup
            ├── sport "Sport" width:200
            ├── date "Date" width:200 pivot
            └── total "Total" width:200 aggFunc:sum
        `);
    });

    test('row-grouping the same hierarchy col twice does not duplicate virtuals', async () => {
        const api = gridsManager.createGrid('dedup', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
        });
        await asyncSetTimeout(0);

        const beforeCount = api.getRowGroupColumns().length;
        expect(beforeCount).toBeGreaterThan(0);

        api.addRowGroupColumns(['date']);
        await asyncSetTimeout(0);

        const afterCount = api.getRowGroupColumns().length;
        expect(afterCount).toBe(beforeCount);

        const ids = api.getRowGroupColumns().map((c) => c.getColId());
        expect(new Set(ids).size).toBe(ids.length);

        await new GridColumns(api, 'addRowGroupColumns duplicate is a no-op').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);
    });

    test('virtual siblings preserve insertion order in multi-sort row-group output', async () => {
        const api = gridsManager.createGrid('multiSortVirtual', {
            columnDefs: [
                { field: 'country' },
                { field: 'date', rowGroup: true, groupHierarchy: ['year', 'quarter', 'month'] },
            ],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        const rgIds = api.getRowGroupColumns().map((c) => c.getColId());
        const yearIdx = rgIds.findIndex((id) => id.includes('-date-year'));
        const quarterIdx = rgIds.findIndex((id) => id.includes('-date-quarter'));
        const monthIdx = rgIds.findIndex((id) => id.includes('-date-month'));
        const dateIdx = rgIds.findIndex((id) => id === 'date');

        expect(yearIdx).toBeGreaterThanOrEqual(0);
        expect(quarterIdx).toBeGreaterThanOrEqual(0);
        expect(monthIdx).toBeGreaterThanOrEqual(0);
        expect(dateIdx).toBeGreaterThanOrEqual(0);
        expect(yearIdx).toBeLessThan(quarterIdx);
        expect(quarterIdx).toBeLessThan(monthIdx);
        expect(monthIdx).toBeLessThan(dateIdx);

        await new GridColumns(api, 'multi-sort row-group: year → quarter → month → date').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year "Date (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-quarter "Date (Quarter)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month "Date (Month)" width:200
            ├── ag-Grid-AutoColumn-date "Date" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);
    });

    test('clearing pivot then re-applying same pivot reuses saved pivot result cols', async () => {
        const api = createPivotDateTimeGrid();
        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        const before = api.getPivotResultColumns();
        expect(before).not.toBeNull();
        const colIdsBefore = before!.map((c) => c.getColId());

        api.setPivotColumns([]);
        await asyncSetTimeout(0);

        api.setPivotColumns(['date']);
        await asyncSetTimeout(0);

        const after = api.getPivotResultColumns();
        expect(after).not.toBeNull();
        expect(after!.map((c) => c.getColId())).toEqual(colIdsBefore);
    });

    test('hierarchy virtual visibility unchanged by ungrouping then re-grouping its source', async () => {
        const api = gridsManager.createGrid('hierVirtualVisible', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
        });
        await asyncSetTimeout(0);

        const yearVirtualBefore = api.getAllGridColumns().find((c) => c.getColId().includes('-date-year'));
        expect(yearVirtualBefore).toBeDefined();
        const wasVisible = yearVirtualBefore!.isVisible();

        api.removeRowGroupColumns(['date']);
        await asyncSetTimeout(0);
        api.addRowGroupColumns(['date']);
        await asyncSetTimeout(0);

        const yearVirtualAfter = api.getAllGridColumns().find((c) => c.getColId().includes('-date-year'));
        expect(yearVirtualAfter).toBeDefined();
        expect(yearVirtualAfter!.isVisible()).toBe(wasVisible);

        await new GridColumns(api, 'after ungroup + regroup of hierarchy source').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── country "Country" width:200
        `);
    });

    test('groupHierarchy groups by the same columns through initialRowGroup as through rowGroup', async () => {
        const groupedIds = async (flag: 'rowGroup' | 'initialRowGroup') => {
            gridsManager.reset();
            const api = gridsManager.createGrid(`hierarchyInitialRowGroup-${flag}`, {
                columnDefs: [
                    { field: 'country' },
                    { field: 'date', groupHierarchy: ['year', 'month'], [flag]: true },
                    { field: 'sport', [flag]: true },
                ],
                rowData: [
                    { country: 'USA', date: new Date(2020, 0, 1), sport: 'Swimming' },
                    { country: 'UK', date: new Date(2021, 5, 15), sport: 'Running' },
                ],
            });
            await asyncSetTimeout(0);
            return api.getRowGroupColumns().map((col) => col.getColId());
        };

        const viaRowGroup = await groupedIds('rowGroup');
        const viaInitialRowGroup = await groupedIds('initialRowGroup');

        expect({ viaRowGroup, viaInitialRowGroup }).toEqual({
            viaRowGroup: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date', 'sport'],
            viaInitialRowGroup: [
                'ag-Grid-HierarchyColumn-date-year',
                'ag-Grid-HierarchyColumn-date-month',
                'date',
                'sport',
            ],
        });
    });

    test('groupHierarchy pivots by the same columns through initialPivot as through pivot', async () => {
        const pivotedIds = async (flag: 'pivot' | 'initialPivot') => {
            gridsManager.reset();
            const api = gridsManager.createGrid(`hierarchyInitialPivot-${flag}`, {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'date', groupHierarchy: ['year', 'month'], [flag]: true },
                    { field: 'total', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'USA', date: new Date(2020, 0, 1), total: 5 },
                    { country: 'UK', date: new Date(2021, 5, 15), total: 3 },
                ],
                pivotMode: true,
            });
            await asyncSetTimeout(0);
            return api.getPivotColumns().map((col) => col.getColId());
        };

        const viaPivot = await pivotedIds('pivot');
        const viaInitialPivot = await pivotedIds('initialPivot');

        expect({ viaPivot, viaInitialPivot }).toEqual({
            viaPivot: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
            viaInitialPivot: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
        });
    });

    test('groupHierarchy groups by the same columns through initialRowGroupIndex as through rowGroupIndex', async () => {
        const groupedIds = async (flag: 'rowGroupIndex' | 'initialRowGroupIndex') => {
            gridsManager.reset();
            const api = gridsManager.createGrid(`hierarchyInitialRowGroupIndex-${flag}`, {
                columnDefs: [
                    { field: 'country' },
                    { field: 'date', groupHierarchy: ['year', 'month'], [flag]: 0 },
                    { field: 'sport', [flag]: 1 },
                ],
                rowData: [
                    { country: 'USA', date: new Date(2020, 0, 1), sport: 'Swimming' },
                    { country: 'UK', date: new Date(2021, 5, 15), sport: 'Running' },
                ],
            });
            await asyncSetTimeout(0);
            return api.getRowGroupColumns().map((col) => col.getColId());
        };

        const viaRowGroupIndex = await groupedIds('rowGroupIndex');
        const viaInitialRowGroupIndex = await groupedIds('initialRowGroupIndex');

        expect({ viaRowGroupIndex, viaInitialRowGroupIndex }).toEqual({
            viaRowGroupIndex: [
                'ag-Grid-HierarchyColumn-date-year',
                'ag-Grid-HierarchyColumn-date-month',
                'date',
                'sport',
            ],
            viaInitialRowGroupIndex: [
                'ag-Grid-HierarchyColumn-date-year',
                'ag-Grid-HierarchyColumn-date-month',
                'date',
                'sport',
            ],
        });
    });

    test('groupHierarchy pivots by the same columns through initialPivotIndex as through pivotIndex', async () => {
        const pivotedIds = async (flag: 'pivotIndex' | 'initialPivotIndex') => {
            gridsManager.reset();
            const api = gridsManager.createGrid(`hierarchyInitialPivotIndex-${flag}`, {
                columnDefs: [
                    { field: 'country', rowGroup: true },
                    { field: 'date', groupHierarchy: ['year', 'month'], [flag]: 0 },
                    { field: 'total', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'USA', date: new Date(2020, 0, 1), total: 5 },
                    { country: 'UK', date: new Date(2021, 5, 15), total: 3 },
                ],
                pivotMode: true,
            });
            await asyncSetTimeout(0);
            return api.getPivotColumns().map((col) => col.getColId());
        };

        const viaPivotIndex = await pivotedIds('pivotIndex');
        const viaInitialPivotIndex = await pivotedIds('initialPivotIndex');

        expect({ viaPivotIndex, viaInitialPivotIndex }).toEqual({
            viaPivotIndex: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
            viaInitialPivotIndex: ['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month', 'date'],
        });
    });

    test('virtuals generated from a rowGroup source col are themselves rowGroupActive', async () => {
        const api = gridsManager.createGrid('hierarchyRowGroupActive', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        await new GridColumns(api, 'virtuals + source all carry rowGroup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year "Date (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month "Date (Month)" width:200
            ├── ag-Grid-AutoColumn-date "Date" width:200
            ├── country "Country" width:200
            └── date "Date" width:200 rowGroup
        `);

        const yearVirtual = api.getColumn('ag-Grid-HierarchyColumn-date-year')!;
        const monthVirtual = api.getColumn('ag-Grid-HierarchyColumn-date-month')!;
        expect(yearVirtual).toBeDefined();
        expect(monthVirtual).toBeDefined();
        expect(api.getColumn('date')!.isRowGroupActive()).toBe(true);
        expect(yearVirtual.isRowGroupActive()).toBe(true);
        expect(monthVirtual.isRowGroupActive()).toBe(true);
    });

    test('every supported date-part valueGetter returns the expected value', async () => {
        const date = new Date(2020, 5, 15, 10, 30, 45); // 2020-06-15 10:30:45 (month index 5 = June)
        const api = gridsManager.createGrid('allDateParts', {
            columnDefs: [
                {
                    field: 'date',
                    enableRowGroup: true,
                    groupHierarchy: ['year', 'quarter', 'month', 'formattedMonth', 'day', 'hour', 'minute', 'second'],
                },
            ],
            rowData: [{ date }],
        });
        await new GridColumns(api, `every supported date-part valueGetter returns the expected value setup`)
            .checkColumns(`
                CENTER
                └── date "Date" width:200
            `);
        await new GridRows(api, `every supported date-part valueGetter returns the expected value setup`).check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-quarter:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date-formattedMonth:null ag-Grid-HierarchyColumn-date-day:null ag-Grid-HierarchyColumn-date-hour:null ag-Grid-HierarchyColumn-date-minute:null ag-Grid-HierarchyColumn-date-second:null
            └── LEAF id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-quarter:"2" ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-HierarchyColumn-date-formattedMonth:"June" ag-Grid-HierarchyColumn-date-day:"15" ag-Grid-HierarchyColumn-date-hour:"10" ag-Grid-HierarchyColumn-date-minute:":30" ag-Grid-HierarchyColumn-date-second:":45" date:"2020-06-15"
        `);
        await asyncSetTimeout(0);

        const node = api.getRowNode('0')!;
        const valueOf = (part: string): unknown => {
            const col = api.getColumn(`ag-Grid-HierarchyColumn-date-${part}`)!;
            return api.getCellValue({ rowNode: node, colKey: col });
        };
        expect(valueOf('year')).toBe('2020');
        expect(valueOf('quarter')).toBe('2');
        expect(valueOf('month')).toBe('06'); // 1-indexed (matches user expectation in date pickers)
        expect(valueOf('formattedMonth')).toBe('June');
        expect(valueOf('day')).toBe('15');
        expect(valueOf('hour')).toBe('10');
        // Minute/second are prefixed (e.g. ':30', ':45') in the format the canonical valueGetter
        // produces — they're meant to be combined with the hour above them in the hierarchy.
        expect(valueOf('minute')).toBe(':30');
        expect(valueOf('second')).toBe(':45');
        await new GridRows(api, `every supported date-part valueGetter returns the expected value final state`).check(
            `
                ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-quarter:null ag-Grid-HierarchyColumn-date-month:null ag-Grid-HierarchyColumn-date-formattedMonth:null ag-Grid-HierarchyColumn-date-day:null ag-Grid-HierarchyColumn-date-hour:null ag-Grid-HierarchyColumn-date-minute:null ag-Grid-HierarchyColumn-date-second:null
                └── LEAF id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-quarter:"2" ag-Grid-HierarchyColumn-date-month:"06" ag-Grid-HierarchyColumn-date-formattedMonth:"June" ag-Grid-HierarchyColumn-date-day:"15" ag-Grid-HierarchyColumn-date-hour:"10" ag-Grid-HierarchyColumn-date-minute:":30" ag-Grid-HierarchyColumn-date-second:":45" date:"2020-06-15"
            `
        );
    });

    test('groupHierarchyConfig overrides headerName for a canonical part', async () => {
        const api = gridsManager.createGrid('hierarchyConfigOverride', {
            columnDefs: [{ field: 'date', enableRowGroup: true, groupHierarchy: ['year'] }],
            rowData: [{ date: new Date(2020, 5, 15) }],
            groupHierarchyConfig: {
                year: { headerName: 'YR' },
            },
        });
        await asyncSetTimeout(0);

        const yearVirtual = api.getColumn('ag-Grid-HierarchyColumn-date-year')!;
        expect(yearVirtual.getColDef().headerName).toBe('YR');

        await new GridColumns(api, 'groupHierarchyConfig overrides headerName').checkColumns(`
            CENTER
            └── date "Date" width:200
        `);
    });

    test('inline ColDef hierarchy part materialises only when it has an explicit colId', async () => {
        const api = gridsManager.createGrid('hierarchyInlineColDef', {
            columnDefs: [
                {
                    field: 'date',
                    enableRowGroup: true,
                    // First inline part has a colId → materialises. Second lacks a colId → dropped.
                    groupHierarchy: [
                        { colId: 'date-decade', headerName: 'Decade', valueGetter: () => '2020s' },
                        { headerName: 'No Id', valueGetter: () => 'x' },
                    ],
                },
            ],
            rowData: [{ date: new Date(2020, 5, 15) }],
        });
        await asyncSetTimeout(0);

        const decadeCol = api.getColumn('date-decade')!;
        expect(decadeCol).toBeDefined();
        expect(decadeCol.getColDef().headerName).toBe('Decade');

        // The colId-less inline part produced no virtual: only date-decade + the source remain.
        await new GridColumns(api, 'inline ColDef hierarchy part with explicit colId').checkColumns(`
            CENTER
            ├── date-decade "Decade" width:200
            └── date "Date" width:200
        `);
    });

    test('hierarchy virtuals stay hidden when source col is un-row-grouped', async () => {
        const api = gridsManager.createGrid('hierarchyVisibilityOnUngroup', {
            columnDefs: [{ field: 'country' }, { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] }],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
        });
        await asyncSetTimeout(0);

        const yearVirtual = api.getColumn('ag-Grid-HierarchyColumn-date-year')!;
        const monthVirtual = api.getColumn('ag-Grid-HierarchyColumn-date-month')!;
        expect(yearVirtual.isVisible()).toBe(false);
        expect(monthVirtual.isVisible()).toBe(false);

        api.setRowGroupColumns([]);
        await asyncSetTimeout(0);

        expect(api.getColumn('date')!.isVisible()).toBe(true);
        expect(yearVirtual.isVisible()).toBe(false);
        expect(monthVirtual.isVisible()).toBe(false);

        await new GridColumns(api, 'after un-row-group — virtuals stay hidden').checkColumns(`
            CENTER
            ├── country "Country" width:200
            └── date "Date" width:200
        `);
    });

    test('setRowGroupColumns adding a hierarchy col to an existing group keeps rowGroupActiveIndex in order', async () => {
        // singleColumn: adding a level rebuilds no auto column, so only setRowGroupColumns re-stamps the indexes
        const api = gridsManager.createGrid('setRowGroupHierarchyIndexSingle', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
        });
        await asyncSetTimeout(0);

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['country']);

        api.setRowGroupColumns(['country', 'date']);
        await asyncSetTimeout(0);

        expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual([
            'country',
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);

        const stateById = new Map(api.getColumnState().map((s) => [s.colId, s.rowGroupIndex]));
        expect(stateById.get('country')).toBe(0);
        expect(stateById.get('ag-Grid-HierarchyColumn-date-year')).toBe(1);
        expect(stateById.get('ag-Grid-HierarchyColumn-date-month')).toBe(2);
        expect(stateById.get('date')).toBe(3);

        await new GridColumns(api, 'columns after setRowGroupColumns with hierarchy').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── country "Country" width:200 rowGroup
        `);
        await new GridRows(api, 'rows after setRowGroupColumns with hierarchy').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            ├─┬ filler collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ └─┬ filler collapsed hidden id:row-group-country-USA-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn:"2020" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ · └─┬ filler collapsed hidden id:row-group-country-USA-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01 ag-Grid-AutoColumn:"01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ · · └─┬ LEAF_GROUP collapsed hidden id:row-group-country-USA-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01 ag-Grid-AutoColumn:"2020-01-01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ · · · └── LEAF hidden id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"01" country:"USA" date:"2020-01-01"
            └─┬ filler collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · └─┬ filler collapsed hidden id:row-group-country-UK-ag-Grid-HierarchyColumn-date-year-2021 ag-Grid-AutoColumn:"2021" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · └─┬ filler collapsed hidden id:row-group-country-UK-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn:"06" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-country-UK-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15 ag-Grid-AutoColumn:"2021-06-15" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · · · └── LEAF hidden id:1 ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-month:"06" country:"UK" date:"2021-06-15"
        `);
    });

    test('setRowGroupColumns adding a hierarchy col keeps rowGroupActiveIndex in order with suppressGroupChangesColumnVisibility', async () => {
        const api = gridsManager.createGrid('setRowGroupHierarchyIndexSuppressed', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'month'] },
            ],
            suppressGroupChangesColumnVisibility: true,
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1) },
                { country: 'UK', date: new Date(2021, 5, 15) },
            ],
        });
        await asyncSetTimeout(0);

        api.setRowGroupColumns(['country', 'date']);
        await asyncSetTimeout(0);

        const stateById = new Map(api.getColumnState().map((s) => [s.colId, s.rowGroupIndex]));
        expect(stateById.get('country')).toBe(0);
        expect(stateById.get('ag-Grid-HierarchyColumn-date-year')).toBe(1);
        expect(stateById.get('ag-Grid-HierarchyColumn-date-month')).toBe(2);
        expect(stateById.get('date')).toBe(3);

        await new GridColumns(api, 'suppress: columns after setRowGroupColumns with hierarchy').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── country "Country" width:200 rowGroup
            └── date "Date" width:200 rowGroup
        `);
        await new GridRows(api, 'suppress: rows after setRowGroupColumns with hierarchy').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            ├─┬ filler collapsed id:row-group-country-USA ag-Grid-AutoColumn:"USA" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ └─┬ filler collapsed hidden id:row-group-country-USA-ag-Grid-HierarchyColumn-date-year-2020 ag-Grid-AutoColumn:"2020" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ · └─┬ filler collapsed hidden id:row-group-country-USA-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01 ag-Grid-AutoColumn:"01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ · · └─┬ LEAF_GROUP collapsed hidden id:row-group-country-USA-ag-Grid-HierarchyColumn-date-year-2020-ag-Grid-HierarchyColumn-date-month-01-date-2020-01-01 ag-Grid-AutoColumn:"2020-01-01" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            │ · · · └── LEAF hidden id:0 ag-Grid-HierarchyColumn-date-year:"2020" ag-Grid-HierarchyColumn-date-month:"01" country:"USA" date:"2020-01-01"
            └─┬ filler collapsed id:row-group-country-UK ag-Grid-AutoColumn:"UK" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · └─┬ filler collapsed hidden id:row-group-country-UK-ag-Grid-HierarchyColumn-date-year-2021 ag-Grid-AutoColumn:"2021" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · └─┬ filler collapsed hidden id:row-group-country-UK-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06 ag-Grid-AutoColumn:"06" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · · └─┬ LEAF_GROUP collapsed hidden id:row-group-country-UK-ag-Grid-HierarchyColumn-date-year-2021-ag-Grid-HierarchyColumn-date-month-06-date-2021-06-15 ag-Grid-AutoColumn:"2021-06-15" ag-Grid-HierarchyColumn-date-year:null ag-Grid-HierarchyColumn-date-month:null
            · · · · └── LEAF hidden id:1 ag-Grid-HierarchyColumn-date-year:"2021" ag-Grid-HierarchyColumn-date-month:"06" country:"UK" date:"2021-06-15"
        `);
    });

    test('setPivotColumns adding a hierarchy col to an existing pivot keeps pivotActiveIndex in order', async () => {
        const api = gridsManager.createGrid('setPivotHierarchyIndex', {
            pivotMode: true,
            columnDefs: [
                { field: 'country', pivot: true },
                { field: 'date', enablePivot: true, groupHierarchy: ['year', 'month'] },
                { field: 'val', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'USA', date: new Date(2020, 0, 1), val: 1 },
                { country: 'UK', date: new Date(2021, 5, 15), val: 2 },
            ],
        });
        await asyncSetTimeout(0);

        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual(['country']);

        api.setPivotColumns(['country', 'date']);
        await asyncSetTimeout(0);

        expect(api.getPivotColumns().map((c) => c.getColId())).toEqual([
            'country',
            'ag-Grid-HierarchyColumn-date-year',
            'ag-Grid-HierarchyColumn-date-month',
            'date',
        ]);

        const stateById = new Map(api.getColumnState().map((s) => [s.colId, s.pivotIndex]));
        expect(stateById.get('country')).toBe(0);
        expect(stateById.get('ag-Grid-HierarchyColumn-date-year')).toBe(1);
        expect(stateById.get('ag-Grid-HierarchyColumn-date-month')).toBe(2);
        expect(stateById.get('date')).toBe(3);

        await new GridColumns(api, 'columns after setPivotColumns with hierarchy').checkColumns(`
            CENTER
            ├─┬ "UK" GROUP closed
            │ ├─┬ "2021" GROUP closed hidden
            │ │ ├─┬ "06" GROUP closed hidden
            │ │ │ ├─┬ "2021-06-15" GROUP hidden
            │ │ │ │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06-2021-06-15_val "Val" width:200 columnGroupShow:open hidden
            │ │ │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06_val "Val" width:200 columnGroupShow:closed hidden
            │ │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021_val "Val" width:200 columnGroupShow:closed hidden
            │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK_val "Val" width:200 columnGroupShow:closed
            └─┬ "USA" GROUP closed
              ├─┬ "2020" GROUP closed hidden
              │ ├─┬ "01" GROUP closed hidden
              │ │ ├─┬ "2020-01-01" GROUP hidden
              │ │ │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01-2020-01-01_val "Val" width:200 columnGroupShow:open hidden
              │ │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01_val "Val" width:200 columnGroupShow:closed hidden
              │ └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020_val "Val" width:200 columnGroupShow:closed hidden
              └── pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA_val "Val" width:200 columnGroupShow:closed
        `);
        await new GridRows(api, 'rows after setPivotColumns with hierarchy').check(`
            ROOT id:ROOT_NODE_ID pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06-2021-06-15_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01-2020-01-01_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA_val:1
            ROOT id:ROOT_NODE_ID pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06-2021-06-15_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01-2020-01-01_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA_val:1
            ├── LEAF hidden id:0 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06-2021-06-15_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01-2020-01-01_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020_val:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA_val:1
            └── LEAF hidden id:1 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06-2021-06-15_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021-06_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK-2021_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_UK_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01-2020-01-01_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020-01_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA-2020_val:2 pivot_country-ag-Grid-HierarchyColumn-date-year-ag-Grid-HierarchyColumn-date-month-date_USA_val:2
        `);
    });

    test('unrecognised string parts in groupHierarchy are silently dropped', async () => {
        // The unrecognised 'bogus' part legitimately warns (#322) — silence the noise and assert it fires.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [322] });
        const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        const api = gridsManager.createGrid('unknownHierarchyPart', {
            columnDefs: [
                { field: 'country' },
                { field: 'date', enableRowGroup: true, groupHierarchy: ['year', 'bogus' as any, 'month'] },
            ],
            rowData: [{ country: 'USA', date: new Date(2020, 5, 15) }],
        });
        await asyncSetTimeout(0);
        expect(consoleWarnSpy.mock.calls[0].join(' ')).toContain('not recognised');
        consoleWarnSpy.mockRestore();

        // year + month virtuals exist; 'bogus' was filtered out and produced no virtual.
        expect(api.getColumn('ag-Grid-HierarchyColumn-date-year')).not.toBeNull();
        expect(api.getColumn('ag-Grid-HierarchyColumn-date-month')).not.toBeNull();
        expect(api.getColumn('ag-Grid-HierarchyColumn-date-bogus')).toBeNull();

        await new GridColumns(api, 'unrecognised hierarchy part dropped').checkColumns(`
            CENTER
            ├── country "Country" width:200
            └── date "Date" width:200
        `);
    });

    test('hierarchy columns coexist with grouped column headers (depth > 0)', async () => {
        const api = gridsManager.createGrid('hierarchyWithColGroups', {
            columnDefs: [
                {
                    headerName: 'Group A',
                    children: [{ field: 'country' }, { field: 'sport' }],
                },
                {
                    headerName: 'Group B',
                    children: [
                        { field: 'date', rowGroup: true, groupHierarchy: ['year', 'month'] },
                        { field: 'total' },
                    ],
                },
            ],
            rowData: [
                { country: 'USA', sport: 'Swimming', date: new Date(2020, 0, 1), total: 1 },
                { country: 'UK', sport: 'Running', date: new Date(2021, 5, 15), total: 2 },
            ],
            groupDisplayType: 'multipleColumns',
        });
        await asyncSetTimeout(0);

        const hierarchyIds = api
            .getAllGridColumns()
            .map((c) => c.getColId())
            .filter((id) => id.startsWith('ag-Grid-HierarchyColumn-date'));
        expect(hierarchyIds).toEqual(['ag-Grid-HierarchyColumn-date-year', 'ag-Grid-HierarchyColumn-date-month']);

        await new GridColumns(api, 'hierarchy cols with grouped column headers').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-year "Date (Year)" width:200
            ├── ag-Grid-AutoColumn-ag-Grid-HierarchyColumn-date-month "Date (Month)" width:200
            ├── ag-Grid-AutoColumn-date "Date" width:200
            ├─┬ "Group A" GROUP
            │ ├── country "Country" width:200
            │ └── sport "Sport" width:200
            └─┬ "Group B" GROUP
              ├── date "Date" width:200 rowGroup
              └── total "Total" width:200
        `);
    });

    test('hierarchy cols inherit enablePivot from their source col so they stay draggable to pivot', async () => {
        const api = gridsManager.createGrid('hierarchyEnablePivot', {
            columnDefs: [
                { field: 'date', enablePivot: true, groupHierarchy: ['year', 'month'] },
                { field: 'total', aggFunc: 'sum' },
            ],
            rowData: [{ date: new Date(2020, 0, 1), total: 1 }],
        });
        await asyncSetTimeout(0);

        const yearCol = api.getColumn('ag-Grid-HierarchyColumn-date-year')!;
        const monthCol = api.getColumn('ag-Grid-HierarchyColumn-date-month')!;
        expect(yearCol).toBeTruthy();
        expect(monthCol).toBeTruthy();
        // enablePivot on the source col propagates to its generated hierarchy cols.
        expect(yearCol.isAllowPivot()).toBe(true);
        expect(monthCol.isAllowPivot()).toBe(true);
    });

    test('hierarchy cols are not pivotable when the source col is not enablePivot', async () => {
        const api = gridsManager.createGrid('hierarchyNoPivot', {
            columnDefs: [
                { field: 'date', enableRowGroup: true, groupHierarchy: ['year'] },
                { field: 'total', aggFunc: 'sum' },
            ],
            rowData: [{ date: new Date(2020, 0, 1), total: 1 }],
        });
        await asyncSetTimeout(0);

        expect(api.getColumn('ag-Grid-HierarchyColumn-date-year')!.isAllowPivot()).toBe(false);
    });

    test('sorted month row groups are in chronological order', async () => {
        const api = gridsManager.createGrid('monthGroupOrder', {
            columnDefs: [{ field: 'date', rowGroup: true, hide: true, groupHierarchy: ['year', 'month'] }],
            autoGroupColumnDef: { sort: 'asc' },
            rowData: [{ date: new Date(2020, 9, 1) }, { date: new Date(2020, 1, 1) }],
        });
        await asyncSetTimeout(0);

        const monthKeys: (string | null)[] = [];
        api.forEachNodeAfterFilterAndSort((node) => {
            if (node.group && node.level === 1) {
                monthKeys.push(node.key);
            }
        });
        expect(monthKeys).toEqual(['02', '10']);
    });

    test('month pivot result columns are in chronological order', async () => {
        const api = gridsManager.createGrid('monthPivotOrder', {
            columnDefs: [
                { field: 'date', pivot: true, groupHierarchy: ['year', 'month'] },
                { field: 'total', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowData: [
                { date: new Date(2020, 9, 1), total: 1 },
                { date: new Date(2020, 1, 1), total: 2 },
            ],
        });
        await asyncSetTimeout(0);

        const monthKeys = api.getPivotResultColumns()!.map((col) => col.getColDef().pivotKeys?.[1]);
        expect([...new Set(monthKeys.filter(Boolean))]).toEqual(['02', '10']);
    });

    describe('groupHierarchyConfig colId', () => {
        const rowGroupIds = (api: ReturnType<typeof gridsManager.createGrid>) =>
            api.getRowGroupColumns().map((c) => c.getColId());
        const count273 = (warn: { mock: { calls: unknown[][] } }) =>
            warn.mock.calls.filter((call) => call.join(' ').includes('warning #273')).length;

        test.each<[string, ColDef]>([
            ['with', { colId: 'myWeek', headerName: 'Week', valueGetter: () => 'W1' }],
            ['without', { headerName: 'Week', valueGetter: () => 'W1' }],
        ])(
            'a config entry %s colId gives its hierarchy column the id made from its source column, which its definition reports',
            async (_, wk: ColDef) => {
                const api = gridsManager.createGrid('hierarchyConfigColId', {
                    columnDefs: [{ field: 'd', rowGroup: true, groupHierarchy: ['wk'] }, { field: 'v' }],
                    groupHierarchyConfig: { wk },
                    rowData: [{ d: new Date(2020, 0, 6), v: 1 }],
                });
                await asyncSetTimeout(0);
                const week = api.getColumn('ag-Grid-HierarchyColumn-d-wk');
                api.applyColumnState({ state: [{ colId: 'ag-Grid-HierarchyColumn-d-wk', sort: 'desc' }] });
                expect({
                    rowGroupIds: rowGroupIds(api),
                    configId: api.getColumn('myWeek'),
                    headerName: week?.getColDef().headerName,
                    colDefColId: week?.getColDef().colId,
                    sort: week?.getSort(),
                }).toEqual({
                    rowGroupIds: ['ag-Grid-HierarchyColumn-d-wk', 'd'],
                    configId: null,
                    headerName: 'Week',
                    colDefColId: 'ag-Grid-HierarchyColumn-d-wk',
                    sort: 'desc',
                });
            }
        );

        test('two sources using a config entry with a colId each get their own id, without warning 273', async () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('hierarchyConfigSharedColId', {
                columnDefs: [
                    { field: 'd', rowGroup: true, groupHierarchy: ['wk'] },
                    { field: 'e', rowGroup: true, groupHierarchy: ['wk'] },
                ],
                groupHierarchyConfig: { wk: { colId: 'myWeek', headerName: 'Week', valueGetter: () => 'W1' } },
                rowData: [{ d: new Date(2020, 0, 6), e: new Date(2021, 0, 6) }],
            });
            await asyncSetTimeout(0);
            expect({ ids: rowGroupIds(api), warnings273: count273(warn) }).toEqual({
                ids: ['ag-Grid-HierarchyColumn-d-wk', 'd', 'ag-Grid-HierarchyColumn-e-wk', 'e'],
                warnings273: 0,
            });
        });
    });
});
