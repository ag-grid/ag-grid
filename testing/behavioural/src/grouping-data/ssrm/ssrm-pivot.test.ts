import { waitFor } from '@testing-library/dom';
import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout, waitForNoLoadingRows } from 'ag-test-utils';

import type {
    Column,
    GridApi,
    IServerSideDatasource,
    IServerSideGetRowsParams,
    IServerSideGetRowsRequest,
} from 'ag-grid-community';
import { GridStateModule, NumberFilterModule, TextFilterModule, getGridElement } from 'ag-grid-community';
import {
    DuplicateColumnsModule,
    PivotModule,
    RowGroupingModule,
    ServerSideRowModelApiModule,
    ServerSideRowModelModule,
} from 'ag-grid-enterprise';

import { createFakeServer, createServerSideDatasource } from '../../columnToolPanel/deferredPivotModeFakeServer';
import { pivotGroups } from '../pivotGroups';

/**
 * Characterisation (golden-master) tests pinning the CURRENT behaviour of the Server-Side Row Model
 * in pivot mode: the shape of the pivot-mode request (pivotMode / pivotCols / valueCols / rowGroupCols),
 * the pivot result columns generated from the server's `pivotResultFields`, the effect of
 * `serverSidePivotResultFieldSeparator`, and pivot leaf-group expansion.
 *
 * These tests document what the grid does today. Where an assertion encodes a quirk it is deliberate:
 * the value is the observed mechanic, not a specification of desired behaviour.
 */
describe('SSRM pivot (characterisation)', () => {
    const gridsManager = new TestGridsManager({
        modules: [PivotModule, RowGroupingModule, ServerSideRowModelModule, ServerSideRowModelApiModule],
    });

    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    const rowData = [
        { athlete: 'a', country: 'USA', year: 2000, sport: 'Swimming', gold: 1, silver: 0, bronze: 0, total: 1 },
        { athlete: 'b', country: 'USA', year: 2004, sport: 'Swimming', gold: 2, silver: 1, bronze: 0, total: 3 },
        { athlete: 'c', country: 'USA', year: 2008, sport: 'Swimming', gold: 3, silver: 0, bronze: 1, total: 4 },
        { athlete: 'd', country: 'Russia', year: 2000, sport: 'Swimming', gold: 4, silver: 0, bronze: 0, total: 4 },
        { athlete: 'e', country: 'Russia', year: 2004, sport: 'Swimming', gold: 5, silver: 2, bronze: 0, total: 7 },
    ];

    // Records the raw SSRM requests so we can pin the pivot-mode request shape.
    const recordingDatasource = (
        requests: IServerSideGetRowsRequest[],
        rows: typeof rowData
    ): IServerSideDatasource => {
        const inner = createServerSideDatasource(createFakeServer(rows as any));
        return {
            getRows: (params) => {
                requests.push(params.request);
                inner.getRows(params);
            },
        };
    };

    test('pivot result columns set again equal keep their definitions and show a defaultColDef changed in place', async () => {
        const defaultColDef = { minWidth: 51 };
        const api: GridApi = await gridsManager.createGridAndWait('ssrm-pivot-keep', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
            ],
            defaultColDef,
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: recordingDatasource([], rowData),
        });
        await waitForNoLoadingRows(api);
        const resultDef = (colId: string) =>
            api
                .getPivotResultColumns()!
                .find((c) => c.getColId() === colId)!
                .getColDef();
        const x = () => ({ colId: 'x', field: 'gold', headerName: 'X' });
        const y = () => ({ colId: 'y', field: 'silver', headerName: 'Y' });
        api.setPivotResultColumns([x()]);
        api.setPivotResultColumns([x()]);
        const before = resultDef('x');
        api.setPivotResultColumns([x()]);
        const kept = resultDef('x') === before;

        defaultColDef.minWidth = 52;
        api.setPivotResultColumns([x(), y()]);

        expect({ kept, minWidths: ['x', 'y'].map((colId) => resultDef(colId).minWidth) }).toEqual({
            kept: true,
            minWidths: [52, 52],
        });
    });

    // --- Scenario 1: enabling pivot mode issues a pivotMode request and generates pivot result columns ---

    test('pivot mode request carries pivotMode/pivotCols/valueCols and generates pivot result columns', async () => {
        const requests: IServerSideGetRowsRequest[] = [];
        const api: GridApi = await gridsManager.createGridAndWait('ssrm', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: recordingDatasource(requests, rowData),
        });
        await waitForNoLoadingRows(api);

        // The initial (root) request runs in pivot mode and forwards the pivot/value/group column metadata.
        const rootRequest = requests[0];
        expect(rootRequest.pivotMode).toBe(true);
        expect(rootRequest.pivotCols.map((c) => c.id)).toEqual(['year']);
        expect(rootRequest.valueCols.map((c) => c.id)).toEqual(['gold']);
        expect(rootRequest.valueCols.map((c) => c.aggFunc)).toEqual(['sum']);
        expect(rootRequest.rowGroupCols.map((c) => c.id)).toEqual(['country']);
        expect(rootRequest.groupKeys).toEqual([]);

        // Pivot result columns are generated from the server's pivotResultFields (one per year x gold).
        await new GridColumns(api, 'pivot result columns (default separator)').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "2000" GROUP
            │ └── 2000_gold "Gold" width:200
            ├─┬ "2004" GROUP
            │ └── 2004_gold "Gold" width:200
            └─┬ "2008" GROUP
              └── 2008_gold "Gold" width:200
        `);
    });

    // --- Scenario 2: serverSidePivotResultFieldSeparator changes the split of pivotResultFields ---

    test('serverSidePivotResultFieldSeparator controls how pivot result fields are split into columns', async () => {
        // Hand-rolled datasource returning pivotResultFields joined with the non-default '|' separator.
        const separator = '|';
        const requests: IServerSideGetRowsRequest[] = [];
        const datasource: IServerSideDatasource = {
            getRows: (params) => {
                requests.push(params.request);
                // Single group level (country) -> one pivoted row per country; pivot on year, value gold.
                const years = ['2000', '2004', '2008'];
                const pivotResultFields = years.map((y) => `${y}${separator}gold`);
                const countries = Array.from(new Set(rowData.map((r) => r.country)));
                const rows = countries.map((country) => {
                    const row: any = { country };
                    for (const y of years) {
                        const match = rowData.filter((r) => r.country === country && String(r.year) === y);
                        row[`${y}${separator}gold`] = match.reduce((s, r) => s + r.gold, 0);
                    }
                    return row;
                });
                setTimeout(() => {
                    params.success({ rowData: rows, rowCount: rows.length, pivotResultFields });
                }, 0);
            },
        };

        const api: GridApi = await gridsManager.createGridAndWait('ssrm', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSidePivotResultFieldSeparator: separator,
            serverSideDatasource: datasource,
        });
        await waitForNoLoadingRows(api);

        // With the '|' separator the grid splits "2000|gold" into pivot-key "2000" + value col "gold";
        // the generated colId keeps the raw field (still separator-joined).
        await new GridColumns(api, 'pivot result columns (pipe separator)').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├─┬ "2000" GROUP
            │ └── 2000|gold "Gold" width:200
            ├─┬ "2004" GROUP
            │ └── 2004|gold "Gold" width:200
            └─┬ "2008" GROUP
              └── 2008|gold "Gold" width:200
        `);
    });

    test.each([
        { pivotDefaultExpanded: 0, sportOpen: false, yearOpen: false },
        { pivotDefaultExpanded: 1, sportOpen: true, yearOpen: false },
        { pivotDefaultExpanded: -1, sportOpen: true, yearOpen: true },
    ])(
        'pivotDefaultExpanded $pivotDefaultExpanded opens the pivot result column groups to that depth',
        async ({ pivotDefaultExpanded, sportOpen, yearOpen }) => {
            const pivotResultFields = ['Swim_2000_gold', 'Swim_2004_gold', 'Run_2000_gold', 'Run_2004_gold'];
            const datasource: IServerSideDatasource = {
                getRows: (params) => {
                    const rows = [
                        { country: 'USA', Swim_2000_gold: 1, Swim_2004_gold: 2, Run_2000_gold: 3, Run_2004_gold: 4 },
                    ];
                    setTimeout(() => {
                        params.success({ rowData: rows, rowCount: rows.length, pivotResultFields });
                    }, 0);
                },
            };

            const api: GridApi = await gridsManager.createGridAndWait('ssrm', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'sport', pivot: true, hide: true },
                    { field: 'year', pivot: true, hide: true },
                    { field: 'gold', aggFunc: 'sum', hide: true },
                ],
                pivotMode: true,
                pivotDefaultExpanded,
                rowModelType: 'serverSide',
                serverSideDatasource: datasource,
            });
            await waitForNoLoadingRows(api);

            expect(pivotGroups(api)).toEqual([
                { id: 'Run', path: 'Run', open: sportOpen, expandable: false },
                { id: 'Run_2000', path: 'Run > 2000', open: yearOpen, expandable: false },
                { id: 'Run_2004', path: 'Run > 2004', open: yearOpen, expandable: false },
                { id: 'Swim', path: 'Swim', open: sportOpen, expandable: false },
                { id: 'Swim_2000', path: 'Swim > 2000', open: yearOpen, expandable: false },
                { id: 'Swim_2004', path: 'Swim > 2004', open: yearOpen, expandable: false },
            ]);
        }
    );

    test('entering pivot mode hides the primary columns at once and keeps them hidden once loads settle', async () => {
        const getRows = vi.fn((params: IServerSideGetRowsParams) => params.success({ rowData: [] }));
        const api: GridApi = gridsManager.createGrid('ssrm', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'v', aggFunc: 'sum' },
            ],
            pivotMode: false,
            rowModelType: 'serverSide',
            serverSideDatasource: { getRows },
        });
        await waitFor(() => expect(getRows).toHaveBeenCalledTimes(1));

        const displayedIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());
        const before = displayedIds();
        expect(before).toEqual(['ag-Grid-AutoColumn', 'country', 'year', 'v']);

        const onDisplayedColumnsChanged = vi.fn();
        api.addEventListener('displayedColumnsChanged', onDisplayedColumnsChanged);

        api.setGridOption('pivotMode', true);

        expect(displayedIds()).toEqual(['ag-Grid-AutoColumn', 'v']);
        expect(displayedIds()).not.toEqual(before);

        await waitFor(() => expect(onDisplayedColumnsChanged).toHaveBeenCalled());
        await waitFor(() => expect(getRows).toHaveBeenCalledTimes(2));

        expect(displayedIds()).toEqual(['ag-Grid-AutoColumn', 'v']);
    });

    test('application-supplied pivot result columns stay while pivot mode is turned off and on again', async () => {
        const getRows = vi.fn((params: IServerSideGetRowsParams) => params.success({ rowData: [] }));
        const api: GridApi = gridsManager.createGrid('ssrm', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: { getRows },
        });
        await waitFor(() => expect(getRows).toHaveBeenCalledTimes(1));

        const resultIds = () => (api.getPivotResultColumns() ?? []).map((col) => col.getColId());
        const displayedIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());

        api.setPivotResultColumns([
            { colId: '2000_gold', field: '2000_gold', headerName: '2000 Gold', pivotKeys: ['2000'], aggFunc: 'sum' },
        ]);
        expect({ resultIds: resultIds(), displayedIds: displayedIds() }).toEqual({
            resultIds: ['2000_gold'],
            displayedIds: ['ag-Grid-AutoColumn', '2000_gold'],
        });

        api.setGridOption('pivotMode', false);
        expect(resultIds()).toEqual(['2000_gold']);

        api.setGridOption('pivotMode', true);
        await waitFor(() =>
            expect({ resultIds: resultIds(), displayedIds: displayedIds() }).toEqual({
                resultIds: ['2000_gold'],
                displayedIds: ['ag-Grid-AutoColumn', '2000_gold'],
            })
        );
    });

    // --- Scenario 3: pivot leaf-group expansion requests the group route and returns pivoted rows ---

    test('expanding a pivot row group requests the group route and returns pivoted child rows', async () => {
        // Two row-group levels (country, year) so country is an expandable (non-leaf) group; pivot on sport.
        const requests: IServerSideGetRowsRequest[] = [];
        const api: GridApi = await gridsManager.createGridAndWait('ssrm', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', rowGroup: true, hide: true },
                { field: 'sport', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: recordingDatasource(requests, rowData),
            getRowId: ({ data, level, parentKeys }) => {
                const key = level === 0 ? data.country : data.year;
                return [...(parentKeys ?? []), key].join('-');
            },
        });
        await waitForNoLoadingRows(api);

        requests.length = 0;
        api.getRowNode('USA')!.setExpanded(true);
        await waitForNoLoadingRows(api);

        // The expansion issues a request scoped to the USA group route, still in pivot mode.
        const expandRequest = requests[0];
        expect(expandRequest.pivotMode).toBe(true);
        expect(expandRequest.groupKeys).toEqual(['USA']);
        expect(expandRequest.rowGroupCols.map((c) => c.id)).toEqual(['country', 'year']);
        expect(expandRequest.pivotCols.map((c) => c.id)).toEqual(['sport']);

        await new GridRows(api, 'SSRM pivot expand USA').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ GROUP id:USA ag-Grid-AutoColumn:"USA" Swimming_gold:6
            │ ├── GROUP-leafGroup collapsed id:USA-2000 ag-Grid-AutoColumn:"2000" Swimming_gold:1
            │ ├── GROUP-leafGroup collapsed id:USA-2004 ag-Grid-AutoColumn:"2004" Swimming_gold:2
            │ └── GROUP-leafGroup collapsed id:USA-2008 ag-Grid-AutoColumn:"2008" Swimming_gold:3
            └── GROUP collapsed id:Russia ag-Grid-AutoColumn:"Russia" Swimming_gold:9
        `);
    });

    test('a column update changing the pivot columns of a grid with no datasource resets the store once', async () => {
        const api: GridApi = gridsManager.createGrid('ssrm', {
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'year' }, { field: 'gold', aggFunc: 'sum' }],
            pivotMode: true,
            rowModelType: 'serverSide',
        });
        let modelUpdated = 0;
        api.addEventListener('modelUpdated', () => ++modelUpdated);

        api.setGridOption('columnDefs', [
            { field: 'country', rowGroup: true },
            { field: 'year', pivot: true },
            { field: 'gold', aggFunc: 'sum' },
        ]);
        await asyncSetTimeout(0);

        expect({ pivotColumns: api.getPivotColumns().map((col) => col.getColId()), modelUpdated }).toEqual({
            pivotColumns: ['year'],
            modelUpdated: 1,
        });
    });

    test('a block load returning the same pivotResultFields keeps the pivot result columns unchanged', async () => {
        const fields = ['2000_gold', '2000_unknown', '2004_gold'];
        let loads = 0;
        const api: GridApi = await gridsManager.createGridAndWait('ssrmPivotReload', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) => {
                    ++loads;
                    setTimeout(() => {
                        params.success({
                            rowData: [{ country: 'USA', '2000_gold': 1, '2000_unknown': 3, '2004_gold': 2 }],
                            rowCount: 1,
                            pivotResultFields: fields,
                        });
                    }, 0);
                },
            },
        });
        await waitForNoLoadingRows(api);

        const before = [...(api.getPivotResultColumns() ?? [])];
        const redefined: string[] = [];
        for (const col of before) {
            col.addEventListener('colDefChanged', () => redefined.push(col.getColId()));
        }

        api.refreshServerSide({ purge: true });
        await waitFor(() => expect(loads).toBe(2));
        await waitForNoLoadingRows(api);

        expect({
            ids: before.map((col) => col.getColId()),
            kept: (api.getPivotResultColumns() ?? []).map((col, i) => col === before[i]),
            redefined,
        }).toEqual({
            ids: ['2000_gold', '2000_unknown', '2004_gold'],
            kept: [true, true, true],
            redefined: [],
        });
    });

    test('pivot result columns built from pivotResultFields show the server values when processPivotResultColDef renames their colId', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('ssrmPivotRenamedColId', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'year', pivot: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            processPivotResultColDef: (colDef) => {
                colDef.colId = `p_${colDef.colId}`;
            },
            serverSideDatasource: {
                getRows: (params) => {
                    setTimeout(() => {
                        params.success({
                            rowData: [{ country: 'USA', '2000_gold': 1, '2000_unknown': 3, '2004_gold': 2 }],
                            rowCount: 1,
                            pivotResultFields: ['2000_gold', '2000_unknown', '2004_gold'],
                        });
                    }, 0);
                },
            },
        });
        await waitForNoLoadingRows(api);

        const rowNode = api.getDisplayedRowAtIndex(0)!;
        expect(
            (api.getPivotResultColumns() ?? []).map((col) => [
                col.getColId(),
                api.getCellValue({ rowNode, colKey: col }),
            ])
        ).toEqual([
            ['p_2000_gold', 1],
            ['p_2000_unknown', 3],
            ['p_2004_gold', 2],
        ]);
    });

    const renameDatasource = (getRows: (params: IServerSideGetRowsParams) => void): IServerSideDatasource => ({
        getRows: (params) => {
            getRows(params);
            setTimeout(() => {
                params.success({
                    rowData: [{ country: 'USA', '2000_gold': 1, '2004_gold': 2 }],
                    rowCount: 1,
                    pivotResultFields: ['2000_gold', '2004_gold'],
                });
            }, 0);
        },
    });

    const headerSnapshot = (api: GridApi) => ({
        dom: Array.from(
            getGridElement(api)!.querySelectorAll('.ag-header-cell-text, .ag-header-group-text'),
            (el) => el.textContent
        ),
        names: (api.getPivotResultColumns() ?? []).map(
            (col) => `${col.getColId()}: ${api.getDisplayNameForColumn(col, 'header')}`
        ),
    });

    const renameColumnDefs = (gold: object) => [
        { field: 'country', rowGroup: true },
        { field: 'year', pivot: true },
        gold,
    ];

    test('renaming a value column with applyColumnState renames the generated pivot result headers in the same call as a grid named so from the start, with no new getRows request', async () => {
        const getRows = vi.fn();
        const api: GridApi = await gridsManager.createGridAndWait('ssrm', {
            columnDefs: renameColumnDefs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: renameDatasource(getRows),
        });
        await waitForNoLoadingRows(api);
        expect(getRows).toHaveBeenCalledTimes(1);
        const before = headerSnapshot(api);
        const colsBefore = [...(api.getPivotResultColumns() ?? [])];
        expect(before.names).toEqual(['2000_gold: Gold', '2004_gold: Gold']);

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const after = headerSnapshot(api);
        const same = (api.getPivotResultColumns() ?? []).map((col, i) => col === colsBefore[i]);
        await waitForNoLoadingRows(api);
        const requests = getRows.mock.calls.length;
        gridsManager.reset();

        const controlGetRows = vi.fn();
        const control = await gridsManager.createGridAndWait('ssrm', {
            columnDefs: renameColumnDefs({ field: 'gold', aggFunc: 'sum', headerName: 'Medals' }),
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: renameDatasource(controlGetRows),
        });
        await waitForNoLoadingRows(control);

        expect(after).toEqual(headerSnapshot(control));
        expect(after.names).toEqual(['2000_gold: Medals', '2004_gold: Medals']);
        expect({ same, requests }).toEqual({ same: [true, true], requests: 1 });
    });

    test('renaming a value column leaves the headers of application-supplied pivot result columns as supplied', async () => {
        const getRows = vi.fn();
        const api: GridApi = gridsManager.createGrid('ssrm', {
            columnDefs: renameColumnDefs({ field: 'gold', aggFunc: 'sum' }),
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) => {
                    getRows(params);
                    params.success({ rowData: [] });
                },
            },
        });
        await waitFor(() => expect(getRows).toHaveBeenCalledTimes(1));
        api.setPivotResultColumns([
            { colId: '2000_gold', field: '2000_gold', headerName: '2000 Gold', pivotKeys: ['2000'], aggFunc: 'sum' },
        ]);
        const supplied = () =>
            getGridElement(api)!.querySelector('.ag-header-cell[col-id="2000_gold"] .ag-header-cell-text')?.textContent;
        const colsBefore: Column[] = [...(api.getPivotResultColumns() ?? [])];
        expect({ supplied: supplied(), names: headerSnapshot(api).names }).toEqual({
            supplied: '2000 Gold',
            names: ['2000_gold: 2000 Gold'],
        });

        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });

        const valueColumnName = api.getDisplayNameForColumn(api.getColumn('gold')!, 'header');
        const same = (api.getPivotResultColumns() ?? []).map((col, i) => col === colsBefore[i]);
        const after = { supplied: supplied(), names: headerSnapshot(api).names };
        await waitForNoLoadingRows(api);

        expect({ valueColumnName, same, after, requests: getRows.mock.calls.length }).toEqual({
            valueColumnName: 'Medals',
            same: [true],
            after: { supplied: '2000 Gold', names: ['2000_gold: 2000 Gold'] },
            requests: 1,
        });
    });
});

describe('SSRM pivot header height', () => {
    const gridsManager = new TestGridsManager({
        modules: [PivotModule, RowGroupingModule, ServerSideRowModelModule, TextFilterModule, NumberFilterModule],
    });

    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    const rowClasses = (api: GridApi) =>
        Array.from(TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-header-row'), (row) =>
            ['ag-header-row-group', 'ag-header-row-column', 'ag-header-row-filter'].find((cls) =>
                row.classList.contains(cls)
            )
        );
    const headerHeight = (api: GridApi) =>
        parseFloat(TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>('.ag-header')!.style.height);

    test('header resizes when pivot mode swaps [column, floating filter] for [group, column] and back', async () => {
        const years = [2020, 2024];
        const countries = ['Ireland', 'France'];
        const datasource: IServerSideDatasource = {
            getRows: ({ request, success }) => {
                setTimeout(() => {
                    if (request.pivotMode && request.pivotCols.length && request.rowGroupCols.length) {
                        const pivotResultFields = years.map((y) => `${y}_gold`);
                        const rowData = countries.map((country) => {
                            const row: Record<string, unknown> = { country };
                            years.forEach((y) => (row[`${y}_gold`] = 1));
                            return row;
                        });
                        success({ rowData, rowCount: rowData.length, pivotResultFields });
                        return;
                    }
                    const rowData = countries.flatMap((country) => years.map((year) => ({ country, year, gold: 1 })));
                    success({ rowData, rowCount: rowData.length });
                }, 0);
            },
        };

        const api: GridApi = await gridsManager.createGridAndWait('ssrm', {
            headerHeight: 30,
            groupHeaderHeight: 20,
            floatingFiltersHeight: 40,
            columnDefs: [
                { field: 'country', enableRowGroup: true, filter: 'agTextColumnFilter', floatingFilter: true },
                { field: 'year', enablePivot: true, filter: 'agNumberColumnFilter', floatingFilter: true },
                {
                    field: 'gold',
                    enableValue: true,
                    aggFunc: 'sum',
                    filter: 'agNumberColumnFilter',
                    floatingFilter: true,
                },
            ],
            rowModelType: 'serverSide',
            serverSideDatasource: datasource,
            // Pivot result columns have no floating filter.
            processPivotResultColDef: (colDef) => {
                colDef.floatingFilter = false;
            },
        });
        await waitForNoLoadingRows(api);

        expect(rowClasses(api)).toEqual(['ag-header-row-column', 'ag-header-row-filter']);
        // The header is sized for its rows plus the theme's header row border.
        const border = headerHeight(api) - (30 + 40);
        expect(border).toBeGreaterThanOrEqual(0);

        api.setGridOption('pivotMode', true);
        api.applyColumnState({
            state: [
                { colId: 'country', rowGroup: true, rowGroupIndex: 0 },
                { colId: 'year', pivot: true, pivotIndex: 0 },
                { colId: 'gold', aggFunc: 'sum' },
            ],
            applyOrder: true,
        });

        await waitFor(() => expect(rowClasses(api)).toEqual(['ag-header-row-group', 'ag-header-row-column']));
        await waitForNoLoadingRows(api);
        await waitFor(() => expect(headerHeight(api)).toBe(20 + 30 + border));

        api.setGridOption('pivotMode', false);

        await waitFor(() => expect(rowClasses(api)).toEqual(['ag-header-row-column', 'ag-header-row-filter']));
        await waitForNoLoadingRows(api);
        await waitFor(() => expect(headerHeight(api)).toBe(30 + 40 + border));
    });
});

describe('SSRM pivot result fields of value columns whose ids hold the separator', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            DuplicateColumnsModule,
            GridStateModule,
            PivotModule,
            RowGroupingModule,
            ServerSideRowModelApiModule,
            ServerSideRowModelModule,
        ],
    });

    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    // Answers every request with one field per year and value column, keyed by the value column's id.
    const yearsDatasource: IServerSideDatasource = {
        getRows: (params: IServerSideGetRowsParams) => {
            const fields: string[] = [];
            for (const year of ['2020', '2024']) {
                for (const valueCol of params.request.valueCols) {
                    fields.push(`${year}_${valueCol.id}`);
                }
            }
            params.success({ rowData: [{ country: 'USA' }], pivotResultFields: fields });
        },
    };

    const pivotResults = (api: GridApi) =>
        (api.getPivotResultColumns() ?? []).map((col) => ({
            colId: col.getColId(),
            pivotKeys: col.getColDef().pivotKeys,
            header: api.getDisplayNameForColumn(col, 'header'),
            group: col.getParent()?.getColGroupDef()?.headerName,
        }));

    test('a field whose parts after the pivot keys name no value column splits at every separator', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('ssrm-pivot-separator-in-key', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params: IServerSideGetRowsParams) =>
                    params.success({ rowData: [{ country: 'USA' }], pivotResultFields: ['2020_q1_gold'] }),
            },
        });
        await waitFor(() => expect(api.getPivotResultColumns()?.length).toBe(1));

        expect(pivotResults(api)).toEqual([
            { colId: '2020_q1_gold', pivotKeys: ['2020', 'q1'], header: 'Gold', group: 'q1' },
        ]);
    });

    test('a field takes the value column leaving one key per pivot column, though a longer id also ends it', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('ssrm-pivot-separator-depth', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'metal', pivot: true, hide: true },
                { colId: 'total', field: 'total', aggFunc: 'sum', hide: true },
                { colId: 'gold_total', field: 'goldTotal', aggFunc: 'sum', hide: true },
            ],
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params: IServerSideGetRowsParams) =>
                    params.success({
                        rowData: [{ country: 'USA' }],
                        pivotResultFields: ['2020_gold_total', '2020_gold_gold_total'],
                    }),
            },
        });
        await waitForNoLoadingRows(api);
        const name = (colId: string) => api.getDisplayNameForColumn(api.getColumn(colId)!, 'header');
        expect(pivotResults(api)).toEqual([
            { colId: '2020_gold_total', pivotKeys: ['2020', 'gold'], header: name('total'), group: 'gold' },
            { colId: '2020_gold_gold_total', pivotKeys: ['2020', 'gold'], header: name('gold_total'), group: 'gold' },
        ]);
    });

    test('a copy and a declared id holding the default separator each get one column per year, named as their value column', async () => {
        const api: GridApi = await gridsManager.createGridAndWait('ssrm-pivot-separator-ids', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'gold', aggFunc: 'sum', enableValue: true, hide: true },
                { colId: 'total', field: 'total', aggFunc: 'sum', hide: true },
                { colId: 'gold_total', field: 'total', aggFunc: 'avg', hide: true },
            ],
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
            pivotMode: true,
            rowModelType: 'serverSide',
            serverSideDatasource: yearsDatasource,
        });
        await waitForNoLoadingRows(api);
        const valueIds = api.getValueColumns().map((col) => col.getColId());
        const name = (colId: string) => api.getDisplayNameForColumn(api.getColumn(colId)!, 'header');

        const expected = [];
        for (const year of ['2020', '2024']) {
            for (const valueId of valueIds) {
                expected.push({ colId: `${year}_${valueId}`, pivotKeys: [year], header: name(valueId), group: year });
            }
        }
        expect({ valueIds, results: pivotResults(api) }).toEqual({
            valueIds: ['gold', 'total', 'gold_total', 'duplicate_1'],
            results: expected,
        });
    });
});
