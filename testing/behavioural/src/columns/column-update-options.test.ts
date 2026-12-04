import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';

import type { ColDef, GridApi, GridOptions, KeyCreatorParams } from 'ag-grid-community';
import { GRAND_TOTAL_ROW_ID, enableDevValidations } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { EVERYTHING_CHANGED_DEPRECATED, captureWarnings, displayedTree, settle } from './column-update-events-helpers';

// Listening to a deprecated event raises deprecation #306, which the global throw-on-validation setup would throw on.
beforeEach(() => {
    enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
});

describe('the column events of an updateGridOptions call changing column options', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    const rowData = [
        { a: 'x', b: 'p', c: 1 },
        { a: 'x', b: 'q', c: 2 },
        { a: 'y', b: 'p', c: 3 },
    ];

    const createGroupedGrid = (options: GridOptions = {}) =>
        gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'a', rowGroup: true, hide: true },
                { field: 'b', rowGroup: true, hide: true },
                { field: 'c', aggFunc: 'sum' },
            ],
            rowData,
            ...options,
        });

    /** The grid events of `types` heard from now, in order. */
    const hear = (
        api: GridApi,
        types: ('columnEverythingChanged' | 'columnPivotModeChanged' | 'modelUpdated' | 'displayedColumnsChanged')[]
    ) => {
        const heard: string[] = [];
        for (const type of types) {
            api.addEventListener(type, () => heard.push(type));
        }
        return heard;
    };

    const displayedIds = (api: GridApi) => api.getAllDisplayedColumns().map((column) => column.getColId());

    const autoGroupColumns = (api: GridApi) =>
        api.getAllGridColumns().filter((column) => column.getColId().startsWith('ag-Grid-AutoColumn'));

    /** Every grid event heard from now, in order. */
    const hearAll = (api: GridApi) => {
        const heard: string[] = [];
        api.addGlobalListener((type: string) => heard.push(type));
        return heard;
    };

    const columnHeaders = (api: GridApi) =>
        api.getAllGridColumns().map((column) => [column.getColId(), api.getDisplayNameForColumn(column, 'header')]);

    test('one update changing groupDisplayType and autoGroupColumnDef refreshes the rows, then raises columnEverythingChanged with one displayed columns change', async () => {
        const api = createGroupedGrid();
        await settle();
        const heard = hearAll(api);

        api.updateGridOptions({ groupDisplayType: 'multipleColumns', autoGroupColumnDef: { headerName: 'G' } });
        await settle();

        expect(columnHeaders(api)).toEqual([
            ['ag-Grid-AutoColumn-a', 'G'],
            ['ag-Grid-AutoColumn-b', 'G'],
            ['a', 'A'],
            ['b', 'B'],
            ['c', 'C'],
        ]);
        expect(heard).toEqual([
            'gridColumnsChanged',
            'virtualColumnsChanged',
            'displayedColumnsChanged',
            'columnEverythingChanged',
            'modelUpdated',
            'paginationChanged',
            'virtualRowRemoved',
            'virtualRowRemoved',
            'displayedRowsChanged',
            'stateUpdated',
        ]);
    });

    test('one update turning on rowNumbers and rowSelection raises one displayed columns change, showing both columns', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData,
        });
        await settle();
        const heard = hear(api, ['displayedColumnsChanged']);

        api.updateGridOptions({ rowNumbers: true, rowSelection: { mode: 'multiRow' } });
        await settle();

        expect(displayedIds(api).sort()).toEqual(
            ['a', 'ag-Grid-RowNumbersColumn', 'ag-Grid-SelectionColumn', 'b'].sort()
        );
        expect(heard).toEqual(['displayedColumnsChanged']);
    });

    test('one update switching pivot mode on, turning on rowNumbers and changing defaultColDef refreshes the rows once and raises one displayed columns change', async () => {
        const api = createGroupedGrid();
        await settle();
        const heard = hear(api, ['displayedColumnsChanged', 'modelUpdated']);

        api.updateGridOptions({ pivotMode: true, rowNumbers: true, defaultColDef: { width: 123 } });
        await settle();

        expect(api.isPivotMode()).toBe(true);
        expect(heard.sort()).toEqual(['displayedColumnsChanged', 'modelUpdated']);
    });

    test('one update changing groupDisplayType, rowData and autoGroupColumnDef refreshes the rows once, with the new auto group column header, then raises columnEverythingChanged', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'a', rowGroup: true, hide: true },
                { field: 'c', aggFunc: 'sum' },
            ],
            rowData,
        });
        await settle();
        const heard = hearAll(api);
        const headersHeard: string[][][] = [];
        api.addEventListener('modelUpdated', () => {
            headersHeard.push(columnHeaders(api));
        });

        api.updateGridOptions({
            groupDisplayType: 'multipleColumns',
            rowData: [
                { a: 'z', c: 5 },
                { a: 'w', c: 6 },
            ],
            autoGroupColumnDef: { headerName: 'P' },
        });
        await settle();

        expect(headersHeard).toEqual([
            [
                ['ag-Grid-AutoColumn-a', 'P'],
                ['a', 'A'],
                ['c', 'C'],
            ],
        ]);
        expect(heard).toEqual([
            'rowDataUpdated',
            'gridColumnsChanged',
            'virtualColumnsChanged',
            'displayedColumnsChanged',
            'columnEverythingChanged',
            'modelUpdated',
            'paginationChanged',
            'virtualRowRemoved',
            'virtualRowRemoved',
            'displayedRowsChanged',
            'stateUpdated',
        ]);
    });

    test('one update turning on rowSelection and changing groupDisplayType and autoGroupColumnDef raises one displayed columns change, showing the selection column and every auto group column', async () => {
        const api = createGroupedGrid();
        await settle();
        const heard = hear(api, ['displayedColumnsChanged']);

        api.updateGridOptions({
            groupDisplayType: 'multipleColumns',
            rowSelection: { mode: 'multiRow' },
            autoGroupColumnDef: { headerName: 'S' },
        });
        await settle();

        const displayedAutoGroups = api
            .getAllDisplayedColumns()
            .filter((column) => column.getColId().startsWith('ag-Grid-AutoColumn'));
        expect(displayedAutoGroups.map((column) => api.getDisplayNameForColumn(column, 'header'))).toEqual(['S', 'S']);
        expect(displayedIds(api)).toEqual([
            'ag-Grid-SelectionColumn',
            'ag-Grid-AutoColumn-a',
            'ag-Grid-AutoColumn-b',
            'c',
        ]);
        expect(heard).toEqual(['displayedColumnsChanged']);
    });

    test('one update changing groupDisplayType and the rowNumbers options, which need no column refresh, shows every auto group column after the row numbers column', async () => {
        const api = createGroupedGrid({ rowNumbers: true });
        await settle();
        expect(displayedIds(api)).toEqual(['ag-Grid-RowNumbersColumn', 'ag-Grid-AutoColumn', 'c']);

        api.updateGridOptions({
            groupDisplayType: 'multipleColumns',
            rowNumbers: { suppressCellSelectionIntegration: true },
        });
        await settle();

        expect(displayedIds(api)).toEqual([
            'ag-Grid-RowNumbersColumn',
            'ag-Grid-AutoColumn-a',
            'ag-Grid-AutoColumn-b',
            'c',
        ]);
    });

    test('one update turning on calculatedColumns and changing defaultColDef raises one displayed columns change and one model update, showing the calculated column at the new width', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'c' }],
            rowData,
            calculatedColumns: false,
            initialState: {
                userColumns: [
                    {
                        colId: 'double',
                        created: true,
                        properties: [{ property: 'calculatedExpression', value: '[c] * 2' }],
                    },
                ],
            },
        });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'c']);
        const heard = hear(api, ['displayedColumnsChanged', 'modelUpdated']);

        api.updateGridOptions({ calculatedColumns: true, defaultColDef: { width: 170 } });
        await settle();

        expect(displayedIds(api)).toEqual(['a', 'c', 'double']);
        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([170, 170, 170]);
        expect(heard.sort()).toEqual(['displayedColumnsChanged', 'modelUpdated']);
    });

    test('one update switching pivot mode on and changing groupDisplayType and autoGroupColumnDef raises one displayed columns change, the pivot mode change before columnEverythingChanged', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'a', rowGroup: true, hide: true },
                { field: 'b', pivot: true },
                { field: 'c', aggFunc: 'sum' },
            ],
            rowData,
        });
        await settle();
        const warned = captureWarnings();
        const heard = hear(api, ['columnPivotModeChanged', 'columnEverythingChanged', 'displayedColumnsChanged']);
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);

        api.updateGridOptions({
            pivotMode: true,
            groupDisplayType: 'multipleColumns',
            autoGroupColumnDef: { headerName: 'PB' },
        });
        await settle();

        expect(api.isPivotMode()).toBe(true);
        expect(autoGroupColumns(api).map((column) => api.getDisplayNameForColumn(column, 'header'))).toEqual(['PB']);
        expect(heard).toEqual(['columnPivotModeChanged', 'displayedColumnsChanged', 'columnEverythingChanged']);
    });

    test('one update changing defaultColDef and autoGroupColumnDef gives the auto group column its own header and width and every other column the default width', async () => {
        const api = createGroupedGrid();
        await settle();

        api.updateGridOptions({
            defaultColDef: { width: 140 },
            autoGroupColumnDef: { headerName: 'E', width: 222 },
        });
        await settle();

        const autoGroups = autoGroupColumns(api);
        expect(autoGroups.map((column) => api.getDisplayNameForColumn(column, 'header'))).toEqual(['E']);
        expect(autoGroups.map((column) => column.getActualWidth())).toEqual([222]);
        expect(
            api
                .getAllGridColumns()
                .filter((column) => !autoGroups.includes(column))
                .map((column) => `${column.getColId()}:${column.getActualWidth()}`)
        ).toEqual(['a:140', 'b:140', 'c:140']);
    });

    test('one update changing rowData before autoGroupColumnDef raises columnEverythingChanged before the modelUpdated of its refresh', async () => {
        const api = createGroupedGrid();
        await settle();
        // Each event with the top-level group keys displayed when it arrives.
        const heard: string[] = [];
        const topGroupKeys = () => {
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (node.group && node.level === 0) {
                    keys.push(String(node.key));
                }
            });
            return keys.join(',');
        };
        api.addEventListener('modelUpdated', () => heard.push(`modelUpdated:${topGroupKeys()}`));
        const warned = captureWarnings();
        api.addEventListener('columnEverythingChanged', () => heard.push('columnEverythingChanged'));
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);

        api.updateGridOptions({
            rowData: [
                { a: 'z', b: 'r', c: 5 },
                { a: 'w', b: 's', c: 6 },
            ],
            autoGroupColumnDef: { headerName: 'F' },
        });
        await settle();

        expect(autoGroupColumns(api).map((column) => api.getDisplayNameForColumn(column, 'header'))).toEqual(['F']);
        const everythingChanged = heard.indexOf('columnEverythingChanged');
        expect(everythingChanged).toBeGreaterThanOrEqual(0);
        // The refresh reported after columnEverythingChanged holds the replacement groups.
        expect(heard[everythingChanged + 1]).toBe('modelUpdated:z,w');
    });

    test("columnDefs and autoGroupColumnDef in one call apply the auto group column's state with the other columns', before newColumnsLoaded", async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                { field: 'v', width: 100 },
            ],
            rowData: [
                { g: 'b', v: 1 },
                { g: 'a', v: 2 },
                { g: 'c', v: 3 },
            ],
            autoGroupColumnDef: { headerName: 'G0', width: 150 },
        });
        await settle();
        const columnState = (colId: string) => {
            const column = api.getColumn(colId)!;
            return {
                header: api.getDisplayNameForColumn(column, 'header'),
                width: column.getActualWidth(),
                pinned: column.getPinned(),
            };
        };
        expect([columnState('ag-Grid-AutoColumn'), columnState('v')]).toEqual([
            { header: 'G0', width: 150, pinned: null },
            { header: 'V', width: 100, pinned: null },
        ]);
        const heard: { type: string; ids: string[] }[] = [];
        for (const type of ['columnResized', 'columnPinned', 'newColumnsLoaded'] as const) {
            api.addEventListener(type, (event) => {
                const columns = 'columns' in event ? event.columns : null;
                heard.push({ type, ids: (columns ?? []).map((column) => column.getColId()).sort() });
            });
        }

        api.updateGridOptions({
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                { field: 'v', width: 120, pinned: 'right' },
            ],
            autoGroupColumnDef: { headerName: 'G1', width: 220, pinned: 'left' },
        });
        await settle();

        // One event per type or one per column, and their order before newColumnsLoaded, are open: split and sorted.
        const told = heard.flatMap(({ type, ids }) => (ids.length ? ids.map((id) => `${type}:${id}`) : [type]));
        const loaded = told.indexOf('newColumnsLoaded');
        expect([...told.slice(0, loaded).sort(), ...told.slice(loaded)]).toEqual([
            'columnPinned:ag-Grid-AutoColumn',
            'columnPinned:v',
            'columnResized:ag-Grid-AutoColumn',
            'columnResized:v',
            'newColumnsLoaded',
        ]);
        expect([columnState('ag-Grid-AutoColumn'), columnState('v')]).toEqual([
            { header: 'G1', width: 220, pinned: 'left' },
            { header: 'V', width: 120, pinned: 'right' },
        ]);
    });

    test('rowSelection turning its checkboxes on, off and on in three calls shows, removes and shows the selection column', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData,
            rowSelection: { mode: 'multiRow', checkboxes: false, headerCheckbox: false },
        });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'b']);

        api.updateGridOptions({ rowSelection: { mode: 'multiRow', checkboxes: true } });
        await settle();
        expect(displayedIds(api)).toEqual(['ag-Grid-SelectionColumn', 'a', 'b']);

        api.updateGridOptions({ rowSelection: { mode: 'multiRow', checkboxes: false, headerCheckbox: false } });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'b']);

        api.updateGridOptions({ rowSelection: { mode: 'multiRow', checkboxes: true } });
        await settle();
        expect(displayedIds(api)).toEqual(['ag-Grid-SelectionColumn', 'a', 'b']);
    });

    test('rowSelection turning its checkboxes on, off and on in single row mode shows, removes and shows the selection column', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData,
            rowSelection: { mode: 'singleRow', checkboxes: false },
        });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'b']);

        api.updateGridOptions({ rowSelection: { mode: 'singleRow', checkboxes: true } });
        await settle();
        expect(displayedIds(api)).toEqual(['ag-Grid-SelectionColumn', 'a', 'b']);

        api.updateGridOptions({ rowSelection: { mode: 'singleRow', checkboxes: false } });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'b']);

        api.updateGridOptions({ rowSelection: { mode: 'singleRow', checkboxes: true } });
        await settle();
        expect(displayedIds(api)).toEqual(['ag-Grid-SelectionColumn', 'a', 'b']);
    });

    test('calculatedColumns enabled, disabled and enabled in three calls shows, removes and shows the calculated column', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'c' }],
            rowData,
            calculatedColumns: false,
            initialState: {
                userColumns: [
                    {
                        colId: 'double',
                        created: true,
                        properties: [{ property: 'calculatedExpression', value: '[c] * 2' }],
                    },
                ],
            },
        });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'c']);
        // Row 0 has c = 1, so its double is 2.
        const firstDouble = () => {
            const rowNode = api.getRowNode('0');
            return rowNode && api.getCellValue({ rowNode, colKey: 'double' });
        };

        api.setGridOption('calculatedColumns', true);
        await settle();
        expect({ ids: displayedIds(api), double: firstDouble() }).toEqual({ ids: ['a', 'c', 'double'], double: 2 });

        api.setGridOption('calculatedColumns', false);
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'c']);

        api.setGridOption('calculatedColumns', true);
        await settle();
        expect({ ids: displayedIds(api), double: firstDouble() }).toEqual({ ids: ['a', 'c', 'double'], double: 2 });
    });

    // d is neither grouped nor aggregated, so pivot mode hides it.
    test.each<{
        option: keyof GridOptions;
        update: GridOptions;
        ids: string[];
        autoHeader: string | undefined;
    }>([
        {
            option: 'groupDisplayType',
            update: { groupDisplayType: 'multipleColumns' },
            ids: ['ag-Grid-AutoColumn-a', 'ag-Grid-AutoColumn-b', 'c', 'd'],
            autoHeader: undefined,
        },
        {
            option: 'autoGroupColumnDef',
            update: { autoGroupColumnDef: { headerName: 'G' } },
            ids: ['ag-Grid-AutoColumn', 'c', 'd'],
            autoHeader: 'G',
        },
        {
            option: 'rowNumbers',
            update: { rowNumbers: true },
            ids: ['ag-Grid-RowNumbersColumn', 'ag-Grid-AutoColumn', 'c', 'd'],
            autoHeader: 'Group',
        },
        {
            option: 'rowSelection',
            update: { rowSelection: { mode: 'multiRow' } },
            ids: ['ag-Grid-SelectionColumn', 'ag-Grid-AutoColumn', 'c', 'd'],
            autoHeader: 'Group',
        },
        {
            option: 'pivotMode',
            update: { pivotMode: true },
            ids: ['ag-Grid-AutoColumn', 'c'],
            autoHeader: 'Group',
        },
    ])(
        'one update changing only $option raises one displayed columns change',
        async ({ option, update, ids, autoHeader }) => {
            const api = createGroupedGrid({
                columnDefs: [
                    { field: 'a', rowGroup: true, hide: true },
                    { field: 'b', rowGroup: true, hide: true },
                    { field: 'c', aggFunc: 'sum' },
                    { field: 'd' },
                ],
            });
            await settle();
            expect(displayedIds(api)).toEqual(['ag-Grid-AutoColumn', 'c', 'd']);
            const heard = hear(api, ['displayedColumnsChanged']);

            api.updateGridOptions(update);
            await settle();

            const auto = api.getColumn('ag-Grid-AutoColumn');
            expect({
                option: api.getGridOption(option),
                ids: displayedIds(api),
                autoHeader: auto ? api.getDisplayNameForColumn(auto, 'header') : undefined,
            }).toEqual({ option: update[option], ids, autoHeader });
            expect(heard).toEqual(['displayedColumnsChanged']);
        }
    );

    test('one update turning on rowNumbers and rowSelection shows both columns', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData,
        });
        await settle();

        api.updateGridOptions({ rowNumbers: true, rowSelection: { mode: 'multiRow' } });
        await settle();

        expect(displayedIds(api).sort()).toEqual(
            ['a', 'ag-Grid-RowNumbersColumn', 'ag-Grid-SelectionColumn', 'b'].sort()
        );
    });

    test('one update turning on rowSelection and changing groupDisplayType and autoGroupColumnDef shows the selection column and every auto group column', async () => {
        const api = createGroupedGrid();
        await settle();

        api.updateGridOptions({
            groupDisplayType: 'multipleColumns',
            rowSelection: { mode: 'multiRow' },
            autoGroupColumnDef: { headerName: 'S' },
        });
        await settle();

        const displayedAutoGroups = api
            .getAllDisplayedColumns()
            .filter((column) => column.getColId().startsWith('ag-Grid-AutoColumn'));
        expect(displayedAutoGroups.map((column) => api.getDisplayNameForColumn(column, 'header'))).toEqual(['S', 'S']);
        expect(displayedIds(api).filter((id) => !id.startsWith('ag-Grid-AutoColumn'))).toEqual([
            'ag-Grid-SelectionColumn',
            'c',
        ]);
    });

    test('one update turning on calculatedColumns and changing defaultColDef shows the calculated column at the new width', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }, { field: 'c' }],
            rowData,
            calculatedColumns: false,
            initialState: {
                userColumns: [
                    {
                        colId: 'double',
                        created: true,
                        properties: [{ property: 'calculatedExpression', value: '[c] * 2' }],
                    },
                ],
            },
        });
        await settle();
        expect(displayedIds(api)).toEqual(['a', 'c']);

        api.updateGridOptions({ calculatedColumns: true, defaultColDef: { width: 170 } });
        await settle();

        expect(displayedIds(api)).toEqual(['a', 'c', 'double']);
        expect(api.getAllDisplayedColumns().map((column) => column.getActualWidth())).toEqual([170, 170, 170]);
    });

    test('one update switching pivot mode on and changing groupDisplayType and autoGroupColumnDef turns pivot mode on with the new auto group column, raising columnPivotModeChanged and columnEverythingChanged', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'a', rowGroup: true, hide: true },
                { field: 'b', pivot: true },
                { field: 'c', aggFunc: 'sum' },
            ],
            rowData,
        });
        await settle();
        const warned = captureWarnings();
        const heard = hear(api, ['columnPivotModeChanged', 'columnEverythingChanged', 'displayedColumnsChanged']);
        expect(warned(306)).toEqual([expect.stringContaining(EVERYTHING_CHANGED_DEPRECATED)]);

        api.updateGridOptions({
            pivotMode: true,
            groupDisplayType: 'multipleColumns',
            autoGroupColumnDef: { headerName: 'PB' },
        });
        await settle();

        expect(api.isPivotMode()).toBe(true);
        expect(autoGroupColumns(api).map((column) => api.getDisplayNameForColumn(column, 'header'))).toEqual(['PB']);
        const pivotModeChanged = heard.indexOf('columnPivotModeChanged');
        const everythingChanged = heard.indexOf('columnEverythingChanged');
        expect(pivotModeChanged).toBeGreaterThanOrEqual(0);
        expect(everythingChanged).toBeGreaterThanOrEqual(0);
    });
});

describe('columnDefs given with an option the row grouping reads, in one call', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    /** Every row node in grid order, a group by its key and a leaf by its id. */
    const nodeList = (api: GridApi) => {
        const nodes: {
            kind: 'group' | 'leaf';
            key: string | null;
            level: number;
            parentKey: string | null;
            sum?: number;
        }[] = [];
        api.forEachNode((node) => {
            const parent = node.parent;
            nodes.push({
                kind: node.group ? 'group' : 'leaf',
                key: node.group ? node.key : node.data.id,
                level: node.level,
                parentKey: parent && parent.level >= 0 ? parent.key : null,
                ...(node.group ? { sum: node.aggData?.gold } : {}),
            });
        });
        return nodes;
    };

    const byKind = (nodes: ReturnType<typeof nodeList>) =>
        [...nodes].sort((a, b) => `${a.kind} ${a.key}`.localeCompare(`${b.kind} ${b.key}`));

    /** Each displayed row, top to bottom, as its level and its sum of gold. */
    const displayedSums = (api: GridApi) => {
        const rows: { level: number; sum: number | undefined }[] = [];
        for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
            const node = api.getDisplayedRowAtIndex(i)!;
            rows.push({ level: node.level, sum: node.aggData?.gold });
        }
        return rows;
    };

    test.each([{ order: 'columnDefs first' as const }, { order: 'groupAllowUnbalanced first' as const }])(
        'the same columns given again with groupAllowUnbalanced, $order, leave a row with a blank group key at the top level, as a grid created with it',
        async (testCase) => {
            const rowData = [
                { id: '1', sport: 'Golf', gold: 1 },
                { id: '2', sport: 'Tennis', gold: 2 },
                { id: '3', sport: 'Golf', gold: 3 },
                { id: '4', sport: '', gold: 4 },
            ];
            const columns = (): ColDef[] => [
                { field: 'sport', rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ];
            const reference = gridsManager.createGrid('reference', {
                columnDefs: columns(),
                rowData,
                groupDefaultExpanded: -1,
                groupAllowUnbalanced: true,
            });
            await settle();
            const expectedNodes = nodeList(reference);
            const expectedDisplayed = displayedTree(reference);
            gridsManager.reset();

            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columns(),
                rowData,
                groupDefaultExpanded: -1,
            });
            await settle();

            api.updateGridOptions(
                testCase.order === 'columnDefs first'
                    ? { columnDefs: columns(), groupAllowUnbalanced: true }
                    : { groupAllowUnbalanced: true, columnDefs: columns() }
            );
            await settle();

            expect({ nodes: nodeList(api), displayed: displayedTree(api) }).toEqual({
                nodes: expectedNodes,
                displayed: expectedDisplayed,
            });
            expect(byKind(nodeList(api))).toEqual([
                { kind: 'group', key: 'Golf', level: 0, parentKey: null, sum: 4 },
                { kind: 'group', key: 'Tennis', level: 0, parentKey: null, sum: 2 },
                { kind: 'leaf', key: '1', level: 1, parentKey: 'Golf' },
                { kind: 'leaf', key: '2', level: 1, parentKey: 'Tennis' },
                { kind: 'leaf', key: '3', level: 1, parentKey: 'Golf' },
                { kind: 'leaf', key: '4', level: 0, parentKey: null },
            ]);
        }
    );

    test('the same columns given again with pivotMode on show one total row, as a grid created in pivot mode', async () => {
        const rowData = [
            { id: '1', sport: 'Golf', gold: 1 },
            { id: '2', sport: 'Tennis', gold: 2 },
            { id: '3', sport: 'Golf', gold: 3 },
            { id: '4', sport: '', gold: 4 },
        ];
        const columns = (): ColDef[] => [{ field: 'sport' }, { field: 'gold', aggFunc: 'sum' }];
        const reference = gridsManager.createGrid('reference', { columnDefs: columns(), rowData, pivotMode: true });
        await settle();
        const expectedDisplayed = displayedSums(reference);
        gridsManager.reset();

        const api = gridsManager.createGrid('myGrid', { columnDefs: columns(), rowData });
        await settle();

        api.updateGridOptions({ columnDefs: columns(), pivotMode: true });
        await settle();

        expect(displayedSums(api)).toEqual(expectedDisplayed);
        expect(expectedDisplayed).toEqual([{ level: -1, sum: 10 }]);
    });

    test('the same columns given again with pivotMode on group a blank key too, as a grid created in pivot mode', async () => {
        const rowData = [
            { id: '1', sport: 'Golf', gold: 1 },
            { id: '2', sport: 'Tennis', gold: 2 },
            { id: '3', sport: 'Golf', gold: 3 },
            { id: '4', sport: '', gold: 4 },
        ];
        const columns = (): ColDef[] => [
            { field: 'sport', rowGroup: true, hide: true },
            { field: 'gold', aggFunc: 'sum' },
        ];
        const reference = gridsManager.createGrid('reference', {
            columnDefs: columns(),
            rowData,
            groupDefaultExpanded: -1,
            groupAllowUnbalanced: true,
            pivotMode: true,
        });
        await settle();
        const expectedNodes = nodeList(reference);
        gridsManager.reset();

        const api = gridsManager.createGrid('myGrid', {
            columnDefs: columns(),
            rowData,
            groupDefaultExpanded: -1,
            groupAllowUnbalanced: true,
        });
        await settle();
        expect(byKind(nodeList(api))).toEqual([
            { kind: 'group', key: 'Golf', level: 0, parentKey: null, sum: 4 },
            { kind: 'group', key: 'Tennis', level: 0, parentKey: null, sum: 2 },
            { kind: 'leaf', key: '1', level: 1, parentKey: 'Golf' },
            { kind: 'leaf', key: '2', level: 1, parentKey: 'Tennis' },
            { kind: 'leaf', key: '3', level: 1, parentKey: 'Golf' },
            { kind: 'leaf', key: '4', level: 0, parentKey: null },
        ]);

        api.updateGridOptions({ columnDefs: columns(), pivotMode: true });
        await settle();

        expect(nodeList(api)).toEqual(expectedNodes);
        expect(byKind(nodeList(api))).toEqual([
            { kind: 'group', key: '', level: 0, parentKey: null, sum: 4 },
            { kind: 'group', key: 'Golf', level: 0, parentKey: null, sum: 4 },
            { kind: 'group', key: 'Tennis', level: 0, parentKey: null, sum: 2 },
            { kind: 'leaf', key: '1', level: 1, parentKey: 'Golf' },
            { kind: 'leaf', key: '2', level: 1, parentKey: 'Tennis' },
            { kind: 'leaf', key: '3', level: 1, parentKey: 'Golf' },
            { kind: 'leaf', key: '4', level: 1, parentKey: '' },
        ]);
    });

    test('the same columns given again with a grand total row do not regroup the rows, and the grand total shows', async () => {
        let keyCreatorCalls = 0;
        const keyCreator = (params: KeyCreatorParams) => {
            ++keyCreatorCalls;
            return String(params.value ?? '');
        };
        const columns = (): ColDef[] => [
            { field: 'sport', rowGroup: true, hide: true, keyCreator },
            { field: 'gold', aggFunc: 'sum' },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: columns(),
            rowData: [
                { id: '1', sport: 'Golf', gold: 1 },
                { id: '2', sport: 'Tennis', gold: 2 },
                { id: '3', sport: 'Golf', gold: 3 },
                { id: '4', sport: '', gold: 4 },
            ],
            groupDefaultExpanded: -1,
        });
        await settle();
        keyCreatorCalls = 0;

        api.updateGridOptions({ columnDefs: columns(), grandTotalRow: 'bottom' });
        await settle();

        const grandTotal = api.getRowNode(GRAND_TOTAL_ROW_ID);
        expect({
            keyCreatorCalls,
            grandTotalSum: grandTotal?.aggData?.gold,
            lastDisplayedIsGrandTotal: api.getDisplayedRowAtIndex(api.getDisplayedRowCount() - 1) === grandTotal,
        }).toEqual({ keyCreatorCalls: 0, grandTotalSum: 10, lastDisplayedIsGrandTotal: true });

        api.refreshClientSideRowModel('group');
        await settle();

        expect(keyCreatorCalls).toBe(4);
    });
});
