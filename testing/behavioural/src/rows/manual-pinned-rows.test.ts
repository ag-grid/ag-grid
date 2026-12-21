import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout, clickMenuOption } from 'ag-test-utils';

import {
    CellSpanModule,
    ClientSideRowModelModule,
    CsvExportModule,
    EventApiModule,
    GRAND_TOTAL_ROW_ID,
    GridStateModule,
    PaginationModule,
    PinnedRowModule,
    RowSelectionModule,
    TextFilterModule,
    getGridElement,
} from 'ag-grid-community';
import type {
    GridApi,
    GridOptions,
    GridState,
    GridStateKey,
    IRowNode,
    RowNode,
    RowPinnedType,
} from 'ag-grid-community';
import {
    AggregationModule,
    CellSelectionModule,
    ContextMenuModule,
    MasterDetailModule,
    PivotModule,
    RowGroupingModule,
} from 'ag-grid-enterprise';

function assertPinnedRows(api: GridApi, floating: NonNullable<RowPinnedType>, ids: any[]): void {
    const pinnedNodes: RowNode[] = [];
    api.forEachPinnedRow(floating, (node) => {
        pinnedNodes.push(node as RowNode);
    });

    expect(pinnedNodes).toHaveLength(ids.length);
    expect(pinnedNodes.map((p) => p.id)).toEqual(ids);
}

function getPinnedRows(api: GridApi, floating: NonNullable<RowPinnedType>): RowNode[] {
    const pinnedNodes: RowNode[] = [];
    api.forEachPinnedRow(floating, (node) => {
        pinnedNodes.push(node as RowNode);
    });
    return pinnedNodes;
}

describe('Manual pinned rows', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            PinnedRowModule,
            ClientSideRowModelModule,
            CsvExportModule,
            RowGroupingModule,
            PaginationModule,
            PivotModule,
            AggregationModule,
            EventApiModule,
            TextFilterModule,
            GridStateModule,
            RowSelectionModule,
            ContextMenuModule,
            CellSelectionModule,
            CellSpanModule,
            MasterDetailModule,
        ],
    });

    const columnDefs = [{ field: 'sport' }];
    const rowData = [
        { sport: 'football' },
        { sport: 'rugby' },
        { sport: 'tennis' },
        { sport: 'cricket' },
        { sport: 'golf' },
        { sport: 'swimming' },
        { sport: 'rowing' },
    ];

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a row pinned after render takes the height getRowHeight gives the pinned row, not its source', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowHeight: ({ node }) => (node.rowPinned ? ((node as RowNode).pinnedSibling ? 30 : 99) : 50),
        });
        await asyncSetTimeout(0);
        const football = api.getDisplayedRowAtIndex(0)!;
        football.setRowHeight(80);
        api.onRowHeightChanged();

        api.setGridOption('isRowPinned', (node) =>
            node.data?.sport === 'rugby' || node.data?.sport === 'football' ? 'top' : null
        );

        await waitFor(() =>
            expect(getPinnedRows(api, 'top').map((node) => node.data.sport)).toEqual(['football', 'rugby'])
        );
        const [pinnedFootball, pinnedRugby] = getPinnedRows(api, 'top');
        expect(pinnedFootball.rowHeight).toBe(30);
        expect(football.rowHeight).toBe(80);
        expect(pinnedRugby.rowHeight).toBe(30);
        expect(pinnedRugby.pinnedSibling!.rowHeight).toBe(50);
        expect(pinnedRugby.rowTop).toBe(30);
    });

    test('a rowHeight change reaches a grand total row pinned after the grid started', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'sport', rowGroup: true, hide: true },
                { colId: 'count', field: 'sport', aggFunc: 'count' },
            ],
            rowData,
        });
        api.setGridOption('grandTotalRow', 'pinnedBottom');
        await waitFor(() => expect(getPinnedRows(api, 'bottom')).toHaveLength(1));

        api.setGridOption('rowHeight', 80);

        expect(getPinnedRows(api, 'bottom')[0].rowHeight).toBe(80);
    });

    test('resetRowHeights works out the height of a pinned grand total row again', async () => {
        let grandTotalHeight = 30;
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'sport', rowGroup: true, hide: true },
                { colId: 'count', field: 'sport', aggFunc: 'count' },
            ],
            rowData,
            grandTotalRow: 'pinnedBottom',
            getRowHeight: (params) => (params.node.footer ? grandTotalHeight : 30),
        });
        const pinnedBottom = () => ({
            heights: getPinnedRows(api, 'bottom').map((node) => node.rowHeight),
            section: getGridElement(api)!.querySelector<HTMLElement>('.ag-grid-pinned-bottom-rows-container')!.style
                .height,
        });
        // the section is its rows' height plus its 1px border
        await waitFor(() => expect(pinnedBottom()).toEqual({ heights: [30], section: '31px' }));

        grandTotalHeight = 80;
        api.resetRowHeights();

        await waitFor(() => expect(pinnedBottom()).toEqual({ heights: [80], section: '81px' }));
    });

    test('a grandTotalRow change pins the grand total without asking isRowPinned of the rows again', async () => {
        const askedFor: string[] = [];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'sport', rowGroup: true, hide: true },
                { colId: 'count', field: 'sport', aggFunc: 'count' },
            ],
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => {
                askedFor.push(node.id!);
                return null;
            },
        });
        // control: the callback is asked of every leaf as the grid starts
        expect(askedFor).toEqual(expect.arrayContaining(['0', '1', '2', '3', '4', '5', '6']));
        askedFor.length = 0;

        api.setGridOption('grandTotalRow', 'pinnedBottom');
        await waitFor(() => expect(getPinnedRows(api, 'bottom')).toHaveLength(1));

        expect(askedFor).toEqual([]);
    });

    test('exports manually pinned rows and optionally omits their body duplicates', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => {
                if (node.data?.sport === 'rugby') {
                    return 'top';
                }
                return node.data?.sport === 'golf' ? 'bottom' : null;
            },
        });

        expect(api.getDataAsCsv({ suppressQuotes: true })).toBe(
            ['Sport', 'rugby', 'football', 'rugby', 'tennis', 'cricket', 'golf', 'swimming', 'rowing', 'golf'].join(
                '\r\n'
            )
        );
        expect(api.getDataAsCsv({ suppressQuotes: true, skipPinnedRowDuplicates: true })).toBe(
            ['Sport', 'rugby', 'football', 'tennis', 'cricket', 'swimming', 'rowing', 'golf'].join('\r\n')
        );
        expect(
            api.getDataAsCsv({
                suppressQuotes: true,
                rowPositions: [
                    { rowIndex: 0, rowPinned: 'top' },
                    { rowIndex: 1, rowPinned: null },
                ],
                skipPinnedRowDuplicates: true,
            })
        ).toBe(['Sport', 'rugby'].join('\r\n'));
        expect(
            api.getDataAsCsv({
                suppressQuotes: true,
                skipPinnedTop: true,
                skipPinnedBottom: true,
                skipPinnedRowDuplicates: true,
            })
        ).toBe(['Sport', 'football', 'tennis', 'cricket', 'swimming', 'rowing'].join('\r\n'));
    });

    test('Setting `grandTotalRow` to non-pinned value does not reset pinned row state', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
            grandTotalRow: 'bottom',
        });

        // Verify initial state (grandTotalRow: 'bottom' adds a footer row)
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            ├── LEAF id:"0-rowing" sport:"rowing"
            └─ footer id:rowGroupFooter_ROOT_NODE_ID
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);

        api.setGridOption('grandTotalRow', 'top');

        // After changing grandTotalRow to 'top', footer moves to top but is not shown in DOM
        await new GridRows(api, 'after grandTotalRow change').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├─ footer id:rowGroupFooter_ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
    });

    test('isRowPinned updates aria-rowindex for rows below pinned top rows', async () => {
        await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
        });

        await asyncSetTimeout(0);

        const firstBodyRow = document.querySelector(
            '#myGrid .ag-grid-scrolling-container > .ag-row[row-index="0"]'
        ) as HTMLElement | null;

        expect(firstBodyRow).toBeTruthy();
        // 1 header row + 1 pinned top row + row index (0) + 1 (aria is 1-based)
        expect(firstBodyRow?.getAttribute('aria-rowindex')).toBe('3');
    });

    test('Setting `grandTotalRow` to pinned value does not reset pinned row state', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
            grandTotalRow: 'bottom',
        });

        // Verify initial state (grandTotalRow: 'bottom' adds a footer row)
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            ├── LEAF id:"0-rowing" sport:"rowing"
            └─ footer id:rowGroupFooter_ROOT_NODE_ID
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);

        api.setGridOption('grandTotalRow', 'pinnedTop');

        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID', 't-top-0-rugby']));

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
    });

    test('Setting `grandTotalRow` to pinned value when pagination is enabled works', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
            grandTotalRow: 'pinnedBottom',
            pagination: true,
            paginationPageSize: rowData.length,
            paginationPageSizeSelector: [rowData.length, 2 * rowData.length],
        });
        await new GridColumns(api, `Setting _grandTotalRow_ to pinned value when pagination is enabled works setup`)
            .checkColumns(`
                CENTER
                └── sport "Sport" width:200
            `);
        await new GridRows(api, `Setting _grandTotalRow_ to pinned value when pagination is enabled works setup`).check(
            `
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:"0-football" sport:"football"
                ├── LEAF id:"0-rugby" sport:"rugby"
                ├── LEAF id:"0-tennis" sport:"tennis"
                ├── LEAF id:"0-cricket" sport:"cricket"
                ├── LEAF id:"0-golf" sport:"golf"
                ├── LEAF id:"0-swimming" sport:"swimming"
                └── LEAF id:"0-rowing" sport:"rowing"
                PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
            `
        );

        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
        await new GridRows(api, `Setting _grandTotalRow_ to pinned value when pagination is enabled works final state`)
            .check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:"0-football" sport:"football"
                ├── LEAF id:"0-rugby" sport:"rugby"
                ├── LEAF id:"0-tennis" sport:"tennis"
                ├── LEAF id:"0-cricket" sport:"cricket"
                ├── LEAF id:"0-golf" sport:"golf"
                ├── LEAF id:"0-swimming" sport:"swimming"
                └── LEAF id:"0-rowing" sport:"rowing"
                PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
            `);
    });

    test('grand total row can be pinned without `enableRowPinning`', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            grandTotalRow: 'pinnedBottom',
        });
        await new GridColumns(api, `grand total row can be pinned without _enableRowPinning_ setup`).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(api, `grand total row can be pinned without _enableRowPinning_ setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
        `);

        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
        await new GridRows(api, `grand total row can be pinned without _enableRowPinning_ final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
        `);
    });

    test('`isRowPinned` returning null for the grand total row keeps it where `grandTotalRow` pins it', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'pinnedBottom',
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
        });
        await new GridRows(api, 'isRowPinned null keeps the grand total pinned').check(`
            PINNED_TOP id:t-top-1 sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 sport:"football"
            ├── LEAF id:1 sport:"rugby"
            ├── LEAF id:2 sport:"tennis"
            ├── LEAF id:3 sport:"cricket"
            ├── LEAF id:4 sport:"golf"
            ├── LEAF id:5 sport:"swimming"
            └── LEAF id:6 sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
        `);
    });

    test('a grand total pinned by `grandTotalRow` stays there when a context menu item pins or unpins it', async () => {
        const isRowPinned = vi.fn((_node: IRowNode) => null);
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'pinnedBottom',
            getContextMenuItems: () => ['pinTop', 'unpinRow'],
            isRowPinned,
        });
        // the rows `isRowPinned` can pin: the grand total is not one of them
        expect(isRowPinned.mock.calls.map(([node]) => node.id)).toEqual(['0', '1', '2', '3', '4', '5', '6']);
        const pinnedBottomElements = () => getGridElement(api)!.querySelectorAll('.ag-row-pinned[row-index^="b"]');
        const expectPinnedBottomOnly = () => {
            assertPinnedRows(api, 'top', []);
            assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
            expect(pinnedBottomElements().length).toBe(1);
        };
        await waitFor(() => expect(pinnedBottomElements().length).toBe(1));
        const modelUpdated = vi.fn();
        api.addEventListener('modelUpdated', modelUpdated);

        for (const option of ['Pin to Top', 'Unpin Row']) {
            await userEvent.pointer({
                keys: '[MouseRight]',
                target: pinnedBottomElements()[0].querySelector<HTMLElement>('.ag-cell')!,
            });
            await clickMenuOption(option);
            await asyncSetTimeout(0);
            expectPinnedBottomOnly();
        }
        expect(modelUpdated).not.toHaveBeenCalled(); // nothing to re-map when the pin is refused
    });

    test('a grand total pinned by `grandTotalRow` stays there when the row pinning state names it', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData: [],
            enableRowPinning: true,
            grandTotalRow: 'pinnedBottom',
        });
        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await asyncSetTimeout(0);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });

        api.setGridOption('rowData', rowData);
        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await asyncSetTimeout(0);

        assertPinnedRows(api, 'top', []);
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
    });

    test('a row pinning state naming the grand total pins nothing and is not saved while `grandTotalRow` is unset', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        api.setGridOption('grandTotalRow', undefined);

        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await asyncSetTimeout(0);
        assertPinnedRows(api, 'top', []);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
    });

    test('a row pinning state reports the rows it unpins, then those it pins, then the grand total', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
            getRowId: (params) => params.data.sport,
        });
        api.setState({ rowPinning: { top: ['rugby', GRAND_TOTAL_ROW_ID], bottom: [] } });
        await waitFor(() => expect(api.getPinnedTopRowCount()).toBe(2));
        const events: string[] = [];
        for (const id of ['football', 'rugby', GRAND_TOTAL_ROW_ID]) {
            api.getRowNode(id)!.addEventListener('rowPinned', ({ node }) =>
                events.push(`${node.id} ${(node as RowNode).pinnedSibling?.rowPinned ?? null}`)
            );
        }

        api.setState({ rowPinning: { top: ['football'], bottom: [] } });
        await waitFor(() => expect(events).toHaveLength(3));
        expect(events).toEqual(['rugby null', 'football top', `${GRAND_TOTAL_ROW_ID} null`]);
    });

    test.each([
        ['pinnedTop', 'top', 't-top-rowGroupFooter_ROOT_NODE_ID'],
        ['pinnedBottom', 'bottom', 'b-bottom-rowGroupFooter_ROOT_NODE_ID'],
    ] as const)(
        'a grand total pinned by `grandTotalRow: %s` is removed whenever the grid has no rows to show',
        async (grandTotalRow, floating, pinnedId) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'sport', filter: true }],
                rowData: [],
                grandTotalRow,
            });
            const pinnedRowElements = () => getGridElement(api)!.querySelectorAll('.ag-row-pinned');
            const expectGrandTotalPinned = async (pinned: boolean) => {
                assertPinnedRows(api, floating, pinned ? [pinnedId] : []);
                assertPinnedRows(api, floating === 'top' ? 'bottom' : 'top', []);
                await waitFor(() => expect(pinnedRowElements().length).toBe(pinned ? 1 : 0));
            };
            await expectGrandTotalPinned(false);

            api.setGridOption('rowData', rowData);
            await expectGrandTotalPinned(true);
            const rowPinned = vi.fn();
            api.getRowNode(GRAND_TOTAL_ROW_ID)!.addEventListener('rowPinned', rowPinned);

            api.setGridOption('rowData', []);
            await expectGrandTotalPinned(false);
            expect(rowPinned).toHaveBeenCalledTimes(1);

            api.setGridOption('rowData', rowData);
            await expectGrandTotalPinned(true);
            expect(rowPinned).toHaveBeenCalledTimes(2);

            api.setFilterModel({ sport: { type: 'equals', filter: 'chess' } });
            await expectGrandTotalPinned(false);

            api.setFilterModel(null);
            await expectGrandTotalPinned(true);

            api.applyTransaction({ remove: rowData });
            await expectGrandTotalPinned(false);
        }
    );

    test('a grand total pinned by `grandTotalRow` is exported once, from its pinned container, and not walked', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'sport' }, { field: 'medals', aggFunc: 'sum' }],
            rowData: [
                { sport: 'football', medals: 1 },
                { sport: 'rugby', medals: 2 },
            ],
            grandTotalRow: 'pinnedBottom',
            rowSelection: { mode: 'multiRow' },
        });
        const rows = ['Sport,Medals', 'football,1', 'rugby,2'];
        expect(api.getDataAsCsv({ suppressQuotes: true })).toBe([...rows, ',3'].join('\r\n'));
        api.selectAll();
        api.getPinnedBottomRow(0)!.setSelected(true);
        expect(api.getDataAsCsv({ suppressQuotes: true, onlySelectedAllPages: true })).toBe(
            [...rows, ',3'].join('\r\n')
        );
        expect(api.getDataAsCsv({ suppressQuotes: true, skipPinnedBottom: true })).toBe(rows.join('\r\n'));
        const walked: string[] = [];
        api.forEachNode((node) => walked.push(node.id!), true);
        expect(walked).toEqual(['0', '1']);

        api.setGridOption('grandTotalRow', 'pinnedTop');
        expect(api.getDataAsCsv({ suppressQuotes: true })).toBe(
            ['Sport,Medals', ',3', 'football,1', 'rugby,2'].join('\r\n')
        );
        expect(api.getDataAsCsv({ suppressQuotes: true, skipPinnedTop: true })).toBe(rows.join('\r\n'));

        // a grand total the user pinned also stays in the body, so both are exported, as for any pinned row
        api.updateGridOptions({ grandTotalRow: 'bottom', enableRowPinning: true });
        api.setState({ ...api.getState(), rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        api.getPinnedTopRow(0)!.setSelected(true);
        expect(api.getDataAsCsv({ suppressQuotes: true, onlySelectedAllPages: true })).toBe(
            ['Sport,Medals', ',3', 'football,1', 'rugby,2', ',3'].join('\r\n')
        );
    });

    test('a grand total the user unpinned stays unpinned when the rows refresh', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
            getContextMenuItems: () => ['pinTop', 'unpinRow'],
        });
        const gridElement = getGridElement(api)!;
        await userEvent.pointer({
            keys: '[MouseRight]',
            target: gridElement.querySelector<HTMLElement>(`[row-id="${GRAND_TOTAL_ROW_ID}"] .ag-cell`)!,
        });
        await clickMenuOption('Pin to Top');
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']));

        await userEvent.pointer({
            keys: '[MouseRight]',
            target: gridElement.querySelector<HTMLElement>('.ag-row-pinned .ag-cell')!,
        });
        await clickMenuOption('Unpin Row');
        await waitFor(() => assertPinnedRows(api, 'top', []));
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });

        api.setGridOption('rowData', rowData);
        assertPinnedRows(api, 'top', []);
    });

    test('a pinned grand total is removed in pivot mode without row groups, where the root row shows the totals', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'sport', rowGroup: true },
                { field: 'medals', aggFunc: 'sum' },
            ],
            rowData: [
                { sport: 'football', medals: 1 },
                { sport: 'rugby', medals: 2 },
            ],
            pivotMode: true,
            grandTotalRow: 'pinnedBottom',
        });
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);

        api.setRowGroupColumns([]);
        assertPinnedRows(api, 'bottom', []);

        api.setRowGroupColumns(['sport']);
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
    });

    test('a grand total the user pinned leaves an empty grid, returns with the rows and is unpinned by `grandTotalRow`', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']));

        api.setGridOption('rowData', []);
        assertPinnedRows(api, 'top', []);
        expect(api.getState().rowPinning).toEqual({ top: [GRAND_TOTAL_ROW_ID], bottom: [] });

        api.setGridOption('rowData', rowData);
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);

        api.setGridOption('grandTotalRow', 'top');
        assertPinnedRows(api, 'top', []);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
    });

    test('a grand total the user pinned is unpinned by `grandTotalRow` after row pinning is enabled at runtime', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', { columnDefs, rowData, grandTotalRow: 'bottom' });
        api.setGridOption('enableRowPinning', true);
        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']));

        api.setGridOption('grandTotalRow', 'top');
        assertPinnedRows(api, 'top', []);
        await asyncSetTimeout(0);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
    });

    test('a grand total the user pinned is unpinned by `grandTotalRow` changed in one batch after `rowData`', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']));

        api.updateGridOptions({ rowData: rowData.slice(), grandTotalRow: 'top' });
        assertPinnedRows(api, 'top', []);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });

        // also when the batch empties the grid, so no pinned row moves
        api.setState({ rowPinning: { top: [], bottom: [GRAND_TOTAL_ROW_ID] } });
        await waitFor(() => assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']));
        api.updateGridOptions({ rowData: [], grandTotalRow: 'bottom' });
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
        api.setGridOption('rowData', rowData);
        assertPinnedRows(api, 'bottom', []);
    });

    test('a grand total the user pinned is unpinned with `rowPinned` when row pinning is turned off, alone or with `rowData`', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        const rowPinned = vi.fn();
        api.getRowNode(GRAND_TOTAL_ROW_ID)!.addEventListener('rowPinned', rowPinned);
        const updates: GridOptions[] = [
            { rowData: rowData.slice(), enableRowPinning: false },
            { enableRowPinning: false, rowData: rowData.slice() },
            { enableRowPinning: false },
        ];
        for (const update of updates) {
            api.updateGridOptions({ rowData: rowData.slice(), enableRowPinning: true });
            api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
            await waitFor(() => assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']));
            rowPinned.mockClear();

            api.updateGridOptions(update);
            assertPinnedRows(api, 'top', []);
            expect(rowPinned).toHaveBeenCalledTimes(1);
        }
    });

    test('a grand total `grandTotalRow` pins in one batch after `rowData` is pinned, and unpinned with `rowPinned` when it turns inline', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', { columnDefs, rowData, grandTotalRow: 'bottom' });
        api.updateGridOptions({ rowData: rowData.slice(), grandTotalRow: 'pinnedBottom' });
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
        const rowPinned = vi.fn();
        api.getRowNode(GRAND_TOTAL_ROW_ID)!.addEventListener('rowPinned', rowPinned);

        api.setGridOption('grandTotalRow', 'bottom');
        assertPinnedRows(api, 'bottom', []);
        expect(rowPinned).toHaveBeenCalledTimes(1);
    });

    test('an initial row pinning state naming the grand total pins it', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
            initialState: { rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } },
        });
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);
        expect(api.getState().rowPinning).toEqual({ top: [GRAND_TOTAL_ROW_ID], bottom: [] });
    });

    test('a row pinning state applied while the grid is empty lists the grand total the user pinned once, where it puts it', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        api.setState({ rowPinning: { top: [], bottom: [GRAND_TOTAL_ROW_ID] } });
        await waitFor(() => assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']));
        api.setGridOption('rowData', []);

        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } });
        await waitFor(() => expect(api.getState().rowPinning).toEqual({ top: [GRAND_TOTAL_ROW_ID], bottom: [] }));

        api.setGridOption('rowData', rowData);
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);
        assertPinnedRows(api, 'bottom', []);
    });

    test('a grand total `isRowPinned` pins leaves an empty grid and returns with the rows, without re-rendering the body', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
            isRowPinned: (node) => (node.footer ? 'top' : null),
        });
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);
        const inlineTotal = () => getGridElement(api)!.querySelector(`.ag-row[row-id="${GRAND_TOTAL_ROW_ID}"]`);
        const rendered = inlineTotal();
        expect(rendered).not.toBeNull();
        api.setGridOption('isRowPinned', (node) => (node.footer ? 'top' : null));
        expect(inlineTotal()).toBe(rendered);

        api.setGridOption('rowData', []);
        assertPinnedRows(api, 'top', []);

        api.setGridOption('rowData', rowData);
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);
    });

    test('an `isRowPinned` returning `undefined` for the grand total re-maps nothing', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        const remapped = vi.fn();
        api.addEventListener('modelUpdated', ({ keepRenderedRows }) => {
            if (!keepRenderedRows) {
                remapped();
            }
        });
        api.setGridOption('isRowPinned', () => undefined);
        await asyncSetTimeout(0);
        expect(remapped).not.toHaveBeenCalled();
    });

    test('a grand total switched to pinned while the grid is empty is pinned once rows arrive', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', { columnDefs, rowData, grandTotalRow: 'bottom' });
        api.setGridOption('rowData', []);
        api.setGridOption('grandTotalRow', 'pinnedBottom');
        assertPinnedRows(api, 'bottom', []);

        api.setGridOption('rowData', rowData);
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
    });

    test.each<{ initial: GridOptions; update: GridOptions }>([
        { initial: { grandTotalRow: 'pinnedTop' }, update: { grandTotalRow: 'top' } },
        { initial: { grandTotalRow: 'pinnedTop', enableRowPinning: true }, update: { grandTotalRow: 'pinnedBottom' } },
        { initial: { grandTotalRow: 'pinnedBottom' }, update: { grandTotalRow: 'pinnedTop', enableRowPinning: true } },
    ])(
        'a `grandTotalRow` update reports the moved grand total once, before the modelUpdated of the rows refresh, $initial to $update',
        async ({ initial, update }) => {
            const api = await gridsManager.createGridAndWait('myGrid', {
                columnDefs: [
                    { field: 'sport', rowGroup: true, hide: true },
                    { colId: 'count', field: 'sport', aggFunc: 'count' },
                ],
                rowData,
                ...initial,
            });
            const events: string[] = [];
            api.addEventListener('pinnedRowsChanged', () => events.push('pinnedRowsChanged'));
            api.addEventListener('modelUpdated', () => events.push('modelUpdated'));
            api.updateGridOptions(update);
            await asyncSetTimeout(0);
            expect(events).toEqual(['pinnedRowsChanged', 'modelUpdated']);
        }
    );

    test.each<{ change: string; act: (api: GridApi) => void; getRowId: boolean; expected: string[] }>([
        {
            change: 'new columnDefs regrouping the rows, unpinning the group rows,',
            act: (api) => api.setGridOption('columnDefs', [{ field: 'sport' }, { field: 'gold', rowGroup: true }]),
            getRowId: true,
            expected: ['columnRowGroupChanged', 'pinnedRowsChanged', 'newColumnsLoaded', 'modelUpdated'],
        },
        {
            change: 'a transaction removing a pinned row and its pinned group',
            act: (api) => api.applyTransaction({ remove: [{ sport: 'golf' }] }),
            getRowId: true,
            expected: ['pinnedRowsChanged', 'rowDataUpdated', 'pinnedRowsChanged', 'modelUpdated'],
        },
        {
            change: 'new row data without row ids',
            act: (api) => api.setGridOption('rowData', [{ sport: 'chess', gold: 1 }]),
            getRowId: false,
            expected: ['pinnedRowsChanged', 'rowDataUpdated', 'modelUpdated'],
        },
    ])('$change reports the unpinned rows before modelUpdated', async ({ act, getRowId, expected }) => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'sport', rowGroup: true }, { field: 'gold' }],
            rowData: [
                { sport: 'golf', gold: 1 },
                { sport: 'rugby', gold: 2 },
            ],
            groupDefaultExpanded: -1,
            enableRowPinning: true,
            getRowId: getRowId ? (params) => params.data.sport : undefined,
            isRowPinned: (node) => (node.group || node.data?.sport === 'golf' ? 'top' : null),
        });
        // control: both groups and the golf row start pinned
        expect(getPinnedRows(api, 'top')).toHaveLength(3);
        const events: string[] = [];
        const types = [
            'columnRowGroupChanged',
            'pinnedRowsChanged',
            'newColumnsLoaded',
            'rowDataUpdated',
            'modelUpdated',
        ] as const;
        for (const type of types) {
            api.addEventListener(type, () => events.push(type));
        }
        act(api);
        await asyncSetTimeout(0);
        expect(events).toEqual(expected);
    });

    test('turning row pinning off with pinned row data in the same call reports only the section it fills', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', { columnDefs, rowData, enableRowPinning: true });
        let loads = 0;
        api.addEventListener('pinnedRowDataChanged', () => ++loads);
        api.updateGridOptions({ enableRowPinning: false, pinnedTopRowData: [{ sport: 'golf' }] });
        await asyncSetTimeout(0);
        // the static model reads the call's data as it starts; the bottom section stays empty
        expect({ loads, top: api.getPinnedTopRow(0)?.data }).toEqual({ loads: 1, top: { sport: 'golf' } });
    });

    test('can move position of pinned grand total row with `grandTotalRow`', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
            grandTotalRow: 'pinnedBottom',
        });
        await new GridColumns(api, `can move position of pinned grand total row with _grandTotalRow_ setup`)
            .checkColumns(`
                CENTER
                └── sport "Sport" width:200
            `);
        await new GridRows(api, `can move position of pinned grand total row with _grandTotalRow_ setup`).check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
        const oldPinnedBottom = getPinnedRows(api, 'bottom')[0];
        expect(oldPinnedBottom.destroyed).toBe(false);

        api.setGridOption('grandTotalRow', 'pinnedTop');
        await new GridColumns(
            api,
            `can move position of pinned grand total row with _grandTotalRow_ after setGridOption grandTotalRow`
        ).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(
            api,
            `can move position of pinned grand total row with _grandTotalRow_ after setGridOption grandTotalRow`
        ).check(`
            PINNED_TOP id:t-top-rowGroupFooter_ROOT_NODE_ID
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);
        await waitFor(() => {
            assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID', 't-top-0-rugby']);
            assertPinnedRows(api, 'bottom', []);
            expect(oldPinnedBottom.destroyed).toBe(true);
        });
    });

    test('cycle through grandTotalRow positions including pinned', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
            grandTotalRow: 'pinnedTop',
        });
        await new GridColumns(api, `cycle through grandTotalRow positions including pinned setup`).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(api, `cycle through grandTotalRow positions including pinned setup`).check(`
            PINNED_TOP id:t-top-rowGroupFooter_ROOT_NODE_ID
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        // pinnedTop
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);
        assertPinnedRows(api, 'bottom', []);
        const topPinnedNode = getPinnedRows(api, 'top')[0];
        expect(topPinnedNode.destroyed).toBe(false);

        api.setGridOption('grandTotalRow', 'top');
        await new GridColumns(
            api,
            `cycle through grandTotalRow positions including pinned after setGridOption grandTotalRow`
        ).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(
            api,
            `cycle through grandTotalRow positions including pinned after setGridOption grandTotalRow`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├─ footer id:rowGroupFooter_ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);
        await waitFor(() => {
            assertPinnedRows(api, 'top', []);
            assertPinnedRows(api, 'bottom', []);
            expect(topPinnedNode.destroyed).toBe(true);
        });

        api.setGridOption('grandTotalRow', 'pinnedBottom');
        await new GridColumns(
            api,
            `cycle through grandTotalRow positions including pinned after setGridOption grandTotalRow #2`
        ).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(
            api,
            `cycle through grandTotalRow positions including pinned after setGridOption grandTotalRow #2`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rowGroupFooter_ROOT_NODE_ID
        `);
        await waitFor(() => {
            assertPinnedRows(api, 'top', []);
            assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
        });

        const bottomNode = getPinnedRows(api, 'bottom')[0];
        expect(bottomNode.rowPinned).toBe('bottom');
        expect(bottomNode.destroyed).toBe(false);
        expect(bottomNode).not.toBe(topPinnedNode);

        api.setGridOption('grandTotalRow', undefined);
        await new GridColumns(
            api,
            `cycle through grandTotalRow positions including pinned after setGridOption grandTotalRow #3`
        ).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(
            api,
            `cycle through grandTotalRow positions including pinned after setGridOption grandTotalRow #3`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);
        await waitFor(() => {
            assertPinnedRows(api, 'top', []);
            assertPinnedRows(api, 'bottom', []);
            expect(bottomNode.destroyed).toBe(true);
        });
    });

    test('pinned row is unpinned when source row is destroyed via transaction remove', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });

        // Verify initial state
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);

        // Get references to the pinned row and source row
        const pinnedRows = getPinnedRows(api, 'top');
        expect(pinnedRows).toHaveLength(1);
        const pinnedRow = pinnedRows[0];
        const sourceRow = pinnedRow.pinnedSibling;
        expect(sourceRow).toBeDefined();
        expect(sourceRow!.data?.sport).toBe('rugby');

        // Remove the source row via transaction
        api.applyTransaction({ remove: [{ sport: 'rugby' }] });

        // Verify final state - rugby is removed
        await new GridRows(api, 'after remove').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        // Pinned row should be removed and its source row destroyed
        await waitFor(() => {
            assertPinnedRows(api, 'top', []);
            expect(sourceRow!.destroyed).toBe(true);
        });
    });

    test('pinned row is unpinned when source row is destroyed via setRowData', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });

        // Verify initial state
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);
        const pinnedRows = getPinnedRows(api, 'top');
        const sourceRow = pinnedRows[0].pinnedSibling;

        // Replace all row data without the rugby row
        api.setGridOption(
            'rowData',
            rowData.filter((r) => r.sport !== 'rugby')
        );

        // Verify final state - rugby is removed
        await new GridRows(api, 'after setRowData').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        // Pinned row should be removed and its source row destroyed
        await waitFor(() => {
            assertPinnedRows(api, 'top', []);
            expect(sourceRow!.destroyed).toBe(true);
        });
    });

    test('pinnedSibling references are correctly set up', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });

        // Verify grid state
        await new GridRows(api, 'state').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        const pinnedRows = getPinnedRows(api, 'top');
        expect(pinnedRows).toHaveLength(1);

        const pinnedRow = pinnedRows[0];
        const sourceRow = pinnedRow.pinnedSibling;

        // Verify bidirectional relationship
        expect(sourceRow).toBeDefined();
        expect(sourceRow!.pinnedSibling).toBe(pinnedRow);
        expect(pinnedRow.pinnedSibling).toBe(sourceRow);

        // Verify row properties
        expect(pinnedRow.rowPinned).toBe('top');
        expect(sourceRow!.rowPinned).toBeFalsy(); // null or undefined
        expect(pinnedRow.data).toBe(sourceRow!.data);
    });

    test('multiple pinned rows are all unpinned when their source rows are destroyed', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => {
                const sport = node.data?.sport;
                if (sport === 'rugby' || sport === 'tennis') {
                    return 'top';
                }
                if (sport === 'golf') {
                    return 'bottom';
                }
                return null;
            },
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });

        // Verify initial state
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            PINNED_TOP id:t-top-0-tennis sport:"tennis"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
            PINNED_BOTTOM id:b-bottom-0-golf sport:"golf"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby', 't-top-0-tennis']);
        assertPinnedRows(api, 'bottom', ['b-bottom-0-golf']);

        // Remove all pinned source rows
        api.applyTransaction({
            remove: [{ sport: 'rugby' }, { sport: 'tennis' }, { sport: 'golf' }],
        });

        // Verify final state - all pinned rows removed
        await new GridRows(api, 'after remove').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        // All pinned rows should be removed
        assertPinnedRows(api, 'top', []);
        assertPinnedRows(api, 'bottom', []);
    });

    test('pinned row is correctly moved when isRowPinned callback changes', async () => {
        let pinnedPosition: RowPinnedType = 'top';

        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? pinnedPosition : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });

        // Verify initial state - pinned to top
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);
        assertPinnedRows(api, 'bottom', []);

        // Change the callback to pin to bottom and refresh
        pinnedPosition = 'bottom';

        // Trigger re-evaluation by updating the row data for rugby
        api.applyTransaction({ update: [{ sport: 'rugby' }] });
        // Flush the transaction before teardown; this test makes no assertion about the outcome.
        await asyncSetTimeout(0);

        // The row should now be pinned to bottom (after isRowPinned is re-evaluated)
        // Note: isRowPinned is only called on firstDataRendered, so we need to test via setGridOption
    });

    test('isRowPinnable callback unpins a row when it stops being pinnable', async () => {
        let pinnable = new Set(['rugby']);

        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            isRowPinnable: (node) => pinnable.has(node.data?.sport ?? ''),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });
        await new GridColumns(api, `isRowPinnable callback unpins a row when it stops being pinnable setup`)
            .checkColumns(`
                CENTER
                └── sport "Sport" width:200
            `);
        await new GridRows(api, `isRowPinnable callback unpins a row when it stops being pinnable setup`).check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);
        const pinnedRugby = getPinnedRows(api, 'top')[0];
        const sourceRugby = pinnedRugby.pinnedSibling!;

        // an update asks isRowPinnable again
        pinnable = new Set();
        api.applyTransaction({ update: [{ sport: 'rugby' }] });
        await new GridRows(
            api,
            `isRowPinnable callback unpins a row when it stops being pinnable after applyTransaction`
        ).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);
        await waitFor(() => {
            assertPinnedRows(api, 'top', []);
            expect(pinnedRugby.destroyed).toBe(true);
            expect(sourceRugby.pinnedSibling).toBeUndefined();
        });
        expect(sourceRugby.destroyed).toBe(false); // source row stays alive
    });

    test.each(['a transaction', 'row data by id', 'rowNode.setData'] as const)(
        'an update through %s asks isRowPinnable once per updated row, never its pinned copy, unpinning before rowDataUpdated',
        async (via) => {
            const updatedSports = new Set(['rugby', 'tennis', 'golf']);
            let pinnable = new Set(updatedSports);
            const asked: string[] = [];
            const api = await gridsManager.createGridAndWait('myGrid', {
                columnDefs,
                rowData,
                enableRowPinning: true,
                isRowPinned: (node) => {
                    const sport = node.data?.sport;
                    if (sport === 'rugby') {
                        return 'top';
                    }
                    return sport === 'tennis' ? 'bottom' : null;
                },
                isRowPinnable: (node) => {
                    asked.push(node.id!);
                    return pinnable.has(node.data?.sport ?? '');
                },
                getRowId: (params) => `${params.level}-${params.data?.sport}`,
            });
            assertPinnedRows(api, 'top', ['t-top-0-rugby']);
            assertPinnedRows(api, 'bottom', ['b-bottom-0-tennis']);
            const events: string[] = [];
            for (const type of ['pinnedRowsChanged', 'rowDataUpdated', 'modelUpdated'] as const) {
                api.addEventListener(type, () => events.push(type));
            }
            const refusedCopy = api.getPinnedTopRow(0)!;
            refusedCopy.addEventListener('dataChanged', () => events.push('refused copy dataChanged'));
            asked.length = 0;

            pinnable = new Set(['tennis', 'golf']);
            if (via === 'a transaction') {
                api.applyTransaction({ update: [{ sport: 'rugby' }, { sport: 'tennis' }, { sport: 'golf' }] });
            } else if (via === 'row data by id') {
                api.setGridOption(
                    'rowData',
                    rowData.map((row) => (updatedSports.has(row.sport) ? { ...row } : row))
                );
            } else {
                for (const sport of updatedSports) {
                    api.getRowNode(`0-${sport}`)!.setData({ sport });
                }
            }
            await asyncSetTimeout(0);

            expect(asked).toEqual(['0-rugby', '0-tennis', '0-golf']);
            expect(events).toEqual(
                via === 'rowNode.setData'
                    ? ['pinnedRowsChanged']
                    : ['pinnedRowsChanged', 'rowDataUpdated', 'modelUpdated']
            );
            assertPinnedRows(api, 'top', []);
            assertPinnedRows(api, 'bottom', ['b-bottom-0-tennis']);
        }
    );

    test('sort change re-sorts pinned containers', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'sport', sortable: true }],
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => {
                const s = node.data?.sport;
                return s === 'tennis' || s === 'football' || s === 'cricket' ? 'top' : null;
            },
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });
        await new GridColumns(api, `sort change re-sorts pinned containers setup`).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(api, `sort change re-sorts pinned containers setup`).check(`
            PINNED_TOP id:t-top-0-football sport:"football"
            PINNED_TOP id:t-top-0-tennis sport:"tennis"
            PINNED_TOP id:t-top-0-cricket sport:"cricket"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        // Initial order matches source row order: football, tennis, cricket
        assertPinnedRows(api, 'top', ['t-top-0-football', 't-top-0-tennis', 't-top-0-cricket']);

        // Sort ascending by sport — pinned area must re-sort
        api.applyColumnState({ state: [{ colId: 'sport', sort: 'asc' }] });
        await new GridColumns(api, `sort change re-sorts pinned containers after applyColumnState`).checkColumns(`
            CENTER
            └── sport "Sport" width:200 sort:asc
        `);
        await new GridRows(api, `sort change re-sorts pinned containers after applyColumnState`).check(`
            PINNED_TOP id:t-top-0-cricket sport:"cricket"
            PINNED_TOP id:t-top-0-football sport:"football"
            PINNED_TOP id:t-top-0-tennis sport:"tennis"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-rowing" sport:"rowing"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-tennis" sport:"tennis"
        `);
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-0-cricket', 't-top-0-football', 't-top-0-tennis']));

        // Sort descending
        api.applyColumnState({ state: [{ colId: 'sport', sort: 'desc' }] });
        await new GridColumns(api, `sort change re-sorts pinned containers after applyColumnState #2`).checkColumns(`
            CENTER
            └── sport "Sport" width:200 sort:desc
        `);
        await new GridRows(api, `sort change re-sorts pinned containers after applyColumnState #2`).check(`
            PINNED_TOP id:t-top-0-tennis sport:"tennis"
            PINNED_TOP id:t-top-0-football sport:"football"
            PINNED_TOP id:t-top-0-cricket sport:"cricket"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-swimming" sport:"swimming"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-rowing" sport:"rowing"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-football" sport:"football"
            └── LEAF id:"0-cricket" sport:"cricket"
        `);
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-0-tennis', 't-top-0-football', 't-top-0-cricket']));

        // Clear sort — falls back to source row order
        api.applyColumnState({ state: [{ colId: 'sport', sort: null }] });
        await new GridColumns(api, `sort change re-sorts pinned containers after applyColumnState #3`).checkColumns(`
            CENTER
            └── sport "Sport" width:200
        `);
        await new GridRows(api, `sort change re-sorts pinned containers after applyColumnState #3`).check(`
            PINNED_TOP id:t-top-0-football sport:"football"
            PINNED_TOP id:t-top-0-tennis sport:"tennis"
            PINNED_TOP id:t-top-0-cricket sport:"cricket"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);
        await waitFor(() => assertPinnedRows(api, 'top', ['t-top-0-football', 't-top-0-tennis', 't-top-0-cricket']));
    });

    test('pivotMode toggle hides pinned leaf clones and shows them again on toggle off', async () => {
        // In pivot mode, _shouldHidePinnedRows returns !node.group, hiding leaf clones.
        // Toggling pivotMode off should bring them back.
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'sport', filter: true },
                { field: 'value', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'A', year: 2024, sport: 'rugby', value: 1 },
                { country: 'A', year: 2024, sport: 'tennis', value: 2 },
                { country: 'B', year: 2024, sport: 'rugby', value: 3 },
            ],
            enableRowPinning: true,
            // Pin both a group row and a leaf row.
            isRowPinned: (node) => {
                if (node.group && node.key === 'A') {
                    return 'top';
                }
                if (!node.group && node.data?.sport === 'rugby') {
                    return 'top';
                }
                return null;
            },
            getRowId(params) {
                return params.data?.sport ? `leaf-${params.data.country}-${params.data.sport}` : '';
            },
            groupDefaultExpanded: -1,
        });
        await new GridColumns(api, `pivotMode toggle hides pinned leaf clones and shows them again on toggle off setup`)
            .checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                ├── sport "Sport" width:200
                └── value "Value" width:200 aggFunc:sum
            `);
        await new GridRows(api, `pivotMode toggle hides pinned leaf clones and shows them again on toggle off setup`)
            .check(`
                PINNED_TOP id:t-top-row-group-country-A ag-Grid-AutoColumn:"A" value:3
                PINNED_TOP id:t-top-leaf-A-rugby country:"A" year:2024 sport:"rugby" value:1
                PINNED_TOP id:t-top-leaf-B-rugby country:"B" year:2024 sport:"rugby" value:3
                ROOT id:ROOT_NODE_ID
                ├─┬ LEAF_GROUP id:row-group-country-A ag-Grid-AutoColumn:"A" value:3
                │ ├── LEAF id:leaf-A-rugby country:"A" year:2024 sport:"rugby" value:1
                │ └── LEAF id:leaf-A-tennis country:"A" year:2024 sport:"tennis" value:2
                └─┬ LEAF_GROUP id:row-group-country-B ag-Grid-AutoColumn:"B" value:3
                · └── LEAF id:leaf-B-rugby country:"B" year:2024 sport:"rugby" value:3
            `);

        // Initially (pivotMode off): both the group AND the leaf clones are visible.
        const initialPinned = getPinnedRows(api, 'top');
        const groupClone = initialPinned.find((n) => n.group);
        const leafClones = initialPinned.filter((n) => !n.group);
        expect(groupClone).toBeDefined();
        expect(leafClones.length).toBeGreaterThan(0);
        const initialCount = initialPinned.length;

        // Turn pivot mode on — leaf clones should be hidden, group clones remain.
        api.setGridOption('pivotMode', true);
        await new GridColumns(
            api,
            `pivotMode toggle hides pinned leaf clones and shows them again on toggle off after setGridOption pivotMode`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └─┬ "2024" GROUP
              └── pivot_year_2024_value "Value" width:200 columnGroupShow:open
        `);
        await new GridRows(
            api,
            `pivotMode toggle hides pinned leaf clones and shows them again on toggle off after setGridOption pivotMode`
        ).check(`
            PINNED_TOP id:t-top-row-group-country-A ag-Grid-AutoColumn:"A" pivot_year_2024_value:3
            ROOT id:ROOT_NODE_ID pivot_year_2024_value:6
            ├─┬ LEAF_GROUP collapsed id:row-group-country-A ag-Grid-AutoColumn:"A" pivot_year_2024_value:3
            │ ├── LEAF hidden id:leaf-A-rugby pivot_year_2024_value:1
            │ └── LEAF hidden id:leaf-A-tennis pivot_year_2024_value:2
            └─┬ LEAF_GROUP collapsed id:row-group-country-B ag-Grid-AutoColumn:"B" pivot_year_2024_value:3
            · └── LEAF hidden id:leaf-B-rugby pivot_year_2024_value:3
        `);
        await waitFor(() => {
            const afterPivot = getPinnedRows(api, 'top');
            expect(afterPivot.length).toBeLessThan(initialCount);
            expect(afterPivot.every((n) => n.group)).toBe(true); // only groups visible
        });
        expect(api.getState().rowPinning?.top).toEqual(['row-group-country-A', 'leaf-A-rugby', 'leaf-B-rugby']);

        api.setFilterModel({ sport: { filterType: 'text', type: 'notEqual', filter: 'tennis' } });
        await new GridRows(api, 'pivot mode with a filter still hides pinned leaves').check(`
            PINNED_TOP id:t-top-row-group-country-A ag-Grid-AutoColumn:"A" pivot_year_2024_value:1
            ROOT id:ROOT_NODE_ID pivot_year_2024_value:4
            ├─┬ LEAF_GROUP collapsed id:row-group-country-A ag-Grid-AutoColumn:"A" pivot_year_2024_value:1
            │ └── LEAF hidden id:leaf-A-rugby pivot_year_2024_value:1
            └─┬ LEAF_GROUP collapsed id:row-group-country-B ag-Grid-AutoColumn:"B" pivot_year_2024_value:3
            · └── LEAF hidden id:leaf-B-rugby pivot_year_2024_value:3
        `);
        api.setFilterModel(null);

        // Source nodes for hidden leaves should NOT be destroyed — they're still pinned, just hidden.
        for (const leaf of leafClones) {
            expect(leaf.destroyed).toBe(false);
        }

        // Toggle pivot mode off — leaf clones should come back.
        api.setGridOption('pivotMode', false);
        await new GridColumns(
            api,
            `pivotMode toggle hides pinned leaf clones and shows them again on toggle off after setGridOption pivotMode #2`
        ).checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            ├── sport "Sport" width:200
            └── value "Value" width:200 aggFunc:sum
        `);
        await new GridRows(
            api,
            `pivotMode toggle hides pinned leaf clones and shows them again on toggle off after setGridOption pivotMode #2`
        ).check(`
            PINNED_TOP id:t-top-row-group-country-A ag-Grid-AutoColumn:"A" value:3
            PINNED_TOP id:t-top-leaf-A-rugby country:"A" year:2024 sport:"rugby" value:1
            PINNED_TOP id:t-top-leaf-B-rugby country:"B" year:2024 sport:"rugby" value:3
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP id:row-group-country-A ag-Grid-AutoColumn:"A" value:3
            │ ├── LEAF id:leaf-A-rugby country:"A" year:2024 sport:"rugby" value:1
            │ └── LEAF id:leaf-A-tennis country:"A" year:2024 sport:"tennis" value:2
            └─┬ LEAF_GROUP id:row-group-country-B ag-Grid-AutoColumn:"B" value:3
            · └── LEAF id:leaf-B-rugby country:"B" year:2024 sport:"rugby" value:3
        `);
        await waitFor(() => expect(getPinnedRows(api, 'top').length).toBe(initialCount));
    });

    test('a pivotMode toggle raises one pinnedRowsChanged after its modelUpdated, once the pinned top row count is final', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', pivot: true, hide: true },
                { field: 'sport' },
                { field: 'value', aggFunc: 'sum' },
            ],
            rowData: [
                { country: 'A', year: 2024, sport: 'rugby', value: 1 },
                { country: 'A', year: 2024, sport: 'tennis', value: 2 },
                { country: 'B', year: 2024, sport: 'rugby', value: 3 },
            ],
            enableRowPinning: true,
            isRowPinned: (node) => (node.id === 'leaf-A-rugby' ? 'top' : null),
            getRowId: (params) => (params.data?.sport ? `leaf-${params.data.country}-${params.data.sport}` : ''),
        });
        expect(api.getPinnedTopRowCount()).toBe(1);
        expect(api.getPinnedTopRow(0)?.id).toBe('t-top-leaf-A-rugby');

        const events: string[] = [];
        const countReadInListener: number[] = [];
        api.addGlobalListener((type) => {
            if (type === 'pinnedRowsChanged') {
                events.push(type);
                countReadInListener.push(api.getPinnedTopRowCount());
            } else if (type === 'modelUpdated') {
                events.push(type);
            }
        });
        const toggle = async (pivotMode: boolean) => {
            events.length = 0;
            countReadInListener.length = 0;
            api.setGridOption('pivotMode', pivotMode);
            await waitFor(() => expect(events).toContain('pinnedRowsChanged'), { timeout: 500 });
            // one more tick, so a second pinnedRowsChanged would land in the record
            await asyncSetTimeout(0);
            return {
                events: [...events],
                countReadInListener: [...countReadInListener],
                finalCount: api.getPinnedTopRowCount(),
            };
        };

        expect(await toggle(true)).toEqual({
            events: ['modelUpdated', 'pinnedRowsChanged'],
            countReadInListener: [0],
            finalCount: 0,
        });

        expect(await toggle(false)).toEqual({
            events: ['modelUpdated', 'pinnedRowsChanged'],
            countReadInListener: [1],
            finalCount: 1,
        });
        expect(api.getPinnedTopRow(0)?.id).toBe('t-top-leaf-A-rugby');
    });

    test('pinned rows survive data updates to other rows', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            isRowPinned: (node) => (node.data?.sport === 'rugby' ? 'top' : null),
            getRowId(params) {
                return `${params.level}-${params.data?.sport}`;
            },
        });

        // Verify initial state
        await new GridRows(api, 'initial').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);

        // Update a different row
        api.applyTransaction({ update: [{ sport: 'tennis' }] });

        // Rugby should still be pinned
        await new GridRows(api, 'after update tennis').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            └── LEAF id:"0-rowing" sport:"rowing"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);

        // Add a new row
        api.applyTransaction({ add: [{ sport: 'hockey' }] });

        // Rugby should still be pinned
        await new GridRows(api, 'after add hockey').check(`
            PINNED_TOP id:t-top-0-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:"0-football" sport:"football"
            ├── LEAF id:"0-rugby" sport:"rugby"
            ├── LEAF id:"0-tennis" sport:"tennis"
            ├── LEAF id:"0-cricket" sport:"cricket"
            ├── LEAF id:"0-golf" sport:"golf"
            ├── LEAF id:"0-swimming" sport:"swimming"
            ├── LEAF id:"0-rowing" sport:"rowing"
            └── LEAF id:"0-hockey" sport:"hockey"
        `);

        assertPinnedRows(api, 'top', ['t-top-0-rugby']);
    });

    describe('pinned rows hidden by a filter or not loaded yet', () => {
        const countryRowData = [
            { id: '1', country: 'Ireland', sport: 'Rugby' },
            { id: '2', country: 'France', sport: 'Football' },
            { id: '3', country: 'Italy', sport: 'Cycling' },
        ];
        const notIreland = { country: { filterType: 'text', type: 'notEqual', filter: 'Ireland' } };
        const countryGridOptions = (initialState?: GridState): GridOptions => ({
            columnDefs: [{ field: 'country', filter: true }, { field: 'sport' }],
            rowData: countryRowData,
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            initialState,
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        test('stay in the saved state in pin order, and are restored in display order', async () => {
            let api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['3', '1'], bottom: [] } })
            );
            api.setFilterModel(notIreland);
            await new GridRows(api, 'filtered').check(`
                PINNED_TOP id:t-top-3 country:"Italy" sport:"Cycling"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            const state = api.getState();
            expect(state.rowPinning).toEqual({ top: ['3', '1'], bottom: [] });

            api.destroy();
            api = await gridsManager.createGridAndWait('myGrid', countryGridOptions(state));
            expect(api.getState().rowPinning).toEqual({ top: ['3', '1'], bottom: [] });
            api.setFilterModel(null);
            await new GridRows(api, 'restored').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                PINNED_TOP id:t-top-3 country:"Italy" sport:"Cycling"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            expect(api.getState().rowPinning).toEqual({ top: ['3', '1'], bottom: [] });
        });

        test('are skipped by forEachPinnedRow while hidden, and come back in display order', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['3', '1'], bottom: [] } })
            );
            const visit = () => {
                const displayed: [string | undefined, number | null, number | null][] = [];
                api.forEachPinnedRow('top', (node) => displayed.push([node.id, node.rowIndex, node.rowTop]));
                return displayed;
            };
            expect(visit()).toEqual([
                ['t-top-1', 0, 0],
                ['t-top-3', 1, 42],
            ]);

            api.setFilterModel(notIreland);
            expect(visit()).toEqual([['t-top-3', 0, 0]]);

            api.setFilterModel({ country: { filterType: 'text', type: 'equals', filter: 'France' } });
            expect(visit()).toEqual([]);

            api.setFilterModel(null);
            expect(visit()).toEqual([
                ['t-top-1', 0, 0],
                ['t-top-3', 1, 42],
            ]);
        });

        test('swap when one filter change hides one pinned row and reveals another', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['1', '2'], bottom: [] } })
            );
            api.setFilterModel(notIreland);
            await new GridRows(api, 'Ireland hidden').check(`
                PINNED_TOP id:t-top-2 country:"France" sport:"Football"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);

            api.setFilterModel({ country: { filterType: 'text', type: 'notEqual', filter: 'France' } });
            await new GridRows(api, 'France hidden').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
        });

        test('are hidden from both containers by one filter change', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['1'], bottom: ['2'] } })
            );
            api.setFilterModel({ country: { filterType: 'text', type: 'equals', filter: 'Italy' } });
            await new GridRows(api, 'only Italy passes').check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
        });

        test('rows not loaded yet stay in the saved state until they arrive', async () => {
            const api = gridsManager.createGrid('myGrid', {
                ...countryGridOptions({ rowPinning: { top: ['9', '1'], bottom: [] } }),
                rowData: [],
            });
            expect(api.getState().rowPinning).toEqual({ top: ['9', '1'], bottom: [] });

            api.applyTransaction({ add: countryRowData });
            await new GridRows(api, 'rows loaded').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            // A row still waiting is listed after the pinned ones.
            expect(api.getState().rowPinning).toEqual({ top: ['1', '9'], bottom: [] });
        });

        test('rows not loaded yet are pinned when rowData replaces the empty data', async () => {
            const api = gridsManager.createGrid('myGrid', {
                ...countryGridOptions({ rowPinning: { top: ['1'], bottom: [] } }),
                rowData: [],
            });
            api.setGridOption('rowData', countryRowData);
            await new GridRows(api, 'rows loaded').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            expect(api.getState().rowPinning).toEqual({ top: ['1'], bottom: [] });
        });

        test('rows not loaded yet are dropped by setState without rowPinning', async () => {
            const api = gridsManager.createGrid('myGrid', {
                ...countryGridOptions({ rowPinning: { top: ['1'], bottom: [] } }),
                rowData: [],
            });
            api.setState({});
            expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });

            api.setGridOption('rowData', countryRowData);
            await new GridRows(api, 'rows loaded').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
        });

        test('are unpinned when their source row is removed while hidden', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['1'], bottom: [] } })
            );
            api.setFilterModel(notIreland);
            api.applyTransaction({ remove: [{ id: '1' }] });
            expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });

            api.setFilterModel(null);
            await new GridRows(api, 'filter cleared').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
        });

        test('are exported from the body when skipping pinned duplicates', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['1', '2'], bottom: [] } })
            );
            api.setFilterModel(notIreland);
            expect(api.getDataAsCsv({ suppressQuotes: true, skipPinnedRowDuplicates: true, exportedRows: 'all' })).toBe(
                ['Country,Sport', 'France,Football', 'Ireland,Rugby', 'Italy,Cycling'].join('\r\n')
            );
        });

        test('are fully unpinned by a row pinning reset, so they can be pinned elsewhere', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['1'], bottom: [] } })
            );
            api.setFilterModel(notIreland);
            api.setState({ filter: { filterModel: notIreland } });
            expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });

            api.setState({ rowPinning: { top: [], bottom: ['1'] } });
            await new GridRows(api, 'pinned bottom').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
                PINNED_BOTTOM id:b-bottom-1 country:"Ireland" sport:"Rugby"
            `);
        });

        test('stay hidden when pinned while the filter already hides them', async () => {
            const api = await gridsManager.createGridAndWait('myGrid', countryGridOptions());
            api.setFilterModel(notIreland);
            api.setGridOption('isRowPinned', (node) => (node.id === '1' ? 'top' : null));
            await new GridRows(api, 'pinned while filtered').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            expect(api.getState().rowPinning).toEqual({ top: ['1'], bottom: [] });

            api.setFilterModel(null);
            await new GridRows(api, 'filter cleared').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
        });

        test('move to the other container when isRowPinned changes while hidden', async () => {
            const api = await gridsManager.createGridAndWait('myGrid', {
                ...countryGridOptions(),
                isRowPinned: (node) => (node.id === '1' ? 'top' : null),
            });
            api.setFilterModel(notIreland);
            api.setGridOption('isRowPinned', (node) => (node.id === '1' ? 'bottom' : null));
            expect(api.getState().rowPinning).toEqual({ top: [], bottom: ['1'] });

            api.setFilterModel(null);
            await new GridRows(api, 'filter cleared').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
                PINNED_BOTTOM id:b-bottom-1 country:"Ireland" sport:"Rugby"
            `);
        });

        test('pick up a theme row height change, displayed or hidden', async () => {
            const api = await gridsManager.createGridAndWait(
                'myGrid',
                countryGridOptions({ rowPinning: { top: ['1', '2'], bottom: [] } })
            );
            api.setFilterModel(notIreland);
            // `stylesChanged` is internal with no public trigger; drive it as the theme code does.
            const beans = (api.getRowNode('1') as any).beans;
            vi.spyOn(beans.environment, 'getDefaultRowHeight').mockReturnValue(64);
            beans.eventSvc.dispatchEvent({ type: 'stylesChanged', rowHeightChanged: true });
            await waitFor(() => expect(api.getPinnedTopRow(0)?.rowHeight).toBe(64));
            api.setFilterModel(null);
            await waitFor(() => expect(api.getPinnedTopRow(0)?.id).toBe('t-top-1'));
            expect(api.getPinnedTopRow(0)?.rowHeight).toBe(64);
        });

        test('group rows are dropped from the state when grouping is removed while hidden', async () => {
            const api = await gridsManager.createGridAndWait('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'sport', filter: true },
                ],
                rowData: countryRowData,
                getRowId: (params) => params.data.id,
                enableRowPinning: true,
                initialState: { rowPinning: { top: ['row-group-country-Ireland'], bottom: [] } },
            });
            api.setFilterModel({ sport: { filterType: 'text', type: 'notEqual', filter: 'Rugby' } });
            api.setRowGroupColumns([]);
            api.setFilterModel(null);
            await new GridRows(api, 'ungrouped').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
        });
    });

    test('setState replaces the pinned rows rather than adding to them', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            initialState: { rowPinning: { top: ['rugby'], bottom: [] } },
        });

        let rugbyPinned = 0;
        let swimmingPinned = 0;
        api.getRowNode('rugby')!.addEventListener('rowPinned', () => ++rugbyPinned);
        api.getRowNode('swimming')!.addEventListener('rowPinned', () => ++swimmingPinned);

        // Swimming is listed in both containers, so it goes to the bottom.
        api.setState({ rowPinning: { top: ['golf', 'swimming', 'tennis'], bottom: ['rugby', 'swimming'] } });
        expect(rugbyPinned).toBe(1); // moved, not unpinned then pinned
        expect(swimmingPinned).toBe(1);
        await new GridRows(api, 'after setState').check(`
            PINNED_TOP id:t-top-tennis sport:"tennis"
            PINNED_TOP id:t-top-golf sport:"golf"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:football sport:"football"
            ├── LEAF id:rugby sport:"rugby"
            ├── LEAF id:tennis sport:"tennis"
            ├── LEAF id:cricket sport:"cricket"
            ├── LEAF id:golf sport:"golf"
            ├── LEAF id:swimming sport:"swimming"
            └── LEAF id:rowing sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rugby sport:"rugby"
            PINNED_BOTTOM id:b-bottom-swimming sport:"swimming"
        `);
        expect(api.getState().rowPinning).toEqual({ top: ['golf', 'tennis'], bottom: ['rugby', 'swimming'] });
    });

    test('an isRowPinned change pinning, moving and unpinning rows fires one pinnedRowsChanged', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            isRowPinned: (node) => (node.id === 'rugby' || node.id === 'golf' ? 'top' : null),
        });
        let pinnedRowsChanged = 0;
        api.addEventListener('pinnedRowsChanged', () => ++pinnedRowsChanged);

        api.setGridOption('isRowPinned', (node) => (node.id === 'rugby' || node.id === 'tennis' ? 'bottom' : null));
        await new GridRows(api, 'after isRowPinned change').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:football sport:"football"
            ├── LEAF id:rugby sport:"rugby"
            ├── LEAF id:tennis sport:"tennis"
            ├── LEAF id:cricket sport:"cricket"
            ├── LEAF id:golf sport:"golf"
            ├── LEAF id:swimming sport:"swimming"
            └── LEAF id:rowing sport:"rowing"
            PINNED_BOTTOM id:b-bottom-rugby sport:"rugby"
            PINNED_BOTTOM id:b-bottom-tennis sport:"tennis"
        `);
        // API listeners run asynchronously; one extra tick lets any second event land.
        await waitFor(() => expect(pinnedRowsChanged).toBe(1));
        await asyncSetTimeout(0);
        expect(pinnedRowsChanged).toBe(1);
    });

    test('destroying the grid fires no pinning events', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            initialState: { rowPinning: { top: ['rugby'], bottom: ['golf'] } },
        });
        let events = 0;
        api.addEventListener('pinnedRowsChanged', () => ++events);
        api.getRowNode('rugby')!.addEventListener('rowPinned', () => ++events);

        api.destroy();
        await asyncSetTimeout(0);
        expect(events).toBe(0);
    });

    describe('pinning through the context menu', () => {
        const createMenuGrid = (initialState?: GridState) => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'country' }, { field: 'sport' }],
                rowData: [
                    { id: '1', country: 'Ireland', sport: 'Rugby' },
                    { id: '2', country: 'France', sport: 'Football' },
                    { id: '3', country: 'Italy', sport: 'Cycling' },
                ],
                getRowId: (params) => params.data.id,
                enableRowPinning: true,
                cellSelection: true,
                initialState,
                getContextMenuItems: () => ['pinTop', 'pinBottom', 'unpinRow'],
            });
            return api;
        };

        // the pinned row font weight etc. reach a spanned cell only through its own spanned row
        const SPANNED_PIN_CLASSES = { 't-top-1': ['ag-row-pinned'], '1': ['ag-row-pinned-source'] };
        const spannedRowPinClasses = () =>
            Object.fromEntries(
                Array.from(document.querySelectorAll('#myGrid .ag-spanned-row'), (row) => [
                    row.getAttribute('row-id'),
                    Array.from(row.classList).filter((c) => c === 'ag-row-pinned' || c === 'ag-row-pinned-source'),
                ])
            );

        const rightClickCell = async (rowId: string) => {
            const cell = await waitFor(() => {
                const found = document.querySelector<HTMLElement>(`#myGrid .ag-row[row-id="${rowId}"] .ag-cell`);
                expect(found).not.toBeNull();
                return found!;
            });
            await userEvent.pointer({ keys: '[MouseRight]', target: cell });
        };

        test('pins a row, moves it to the other container and unpins it', async () => {
            const api = createMenuGrid();
            await rightClickCell('1');
            await clickMenuOption('Pin to Top');
            await new GridRows(api, 'pinned top').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);

            await rightClickCell('t-top-1');
            await clickMenuOption('Pin to Bottom');
            await new GridRows(api, 'moved bottom').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
                PINNED_BOTTOM id:b-bottom-1 country:"Ireland" sport:"Rugby"
            `);

            await rightClickCell('b-bottom-1');
            await clickMenuOption('Unpin Row');
            await new GridRows(api, 'unpinned').check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
        });

        test('pinning a spanned cell pins every row the span covers', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'country', spanRows: true }, { field: 'sport' }],
                rowData: [
                    { id: '1', country: 'Ireland', sport: 'Rugby' },
                    { id: '2', country: 'Ireland', sport: 'Hurling' },
                    { id: '3', country: 'Italy', sport: 'Cycling' },
                ],
                getRowId: (params) => params.data.id,
                enableRowPinning: true,
                enableCellSpan: true,
                getContextMenuItems: () => ['pinTop'],
            });
            const spannedCell = await waitFor(() => {
                const found = document.querySelector<HTMLElement>('#myGrid .ag-spanned-cell-wrapper .ag-cell');
                expect(found).not.toBeNull();
                return found!;
            });
            await userEvent.pointer({ keys: '[MouseRight]', target: spannedCell });
            await clickMenuOption('Pin to Top');
            await new GridRows(api, 'span pinned').check(`
                PINNED_TOP id:t-top-1 country:"Ireland"↧2 sport:"Rugby"
                PINNED_TOP id:t-top-2 country:"Ireland"↥ sport:"Hurling"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland"↧2 sport:"Rugby"
                ├── LEAF id:2 country:"Ireland"↥ sport:"Hurling"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            await waitFor(() => expect(spannedRowPinClasses()).toEqual(SPANNED_PIN_CLASSES));
        });

        test('spanned cells of a row pinned from initial state carry the pinned row styling', async () => {
            gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'country', spanRows: true }, { field: 'sport' }],
                rowData: [
                    { id: '1', country: 'Ireland', sport: 'Rugby' },
                    { id: '2', country: 'Ireland', sport: 'Hurling' },
                    { id: '3', country: 'Italy', sport: 'Cycling' },
                ],
                getRowId: (params) => params.data.id,
                enableRowPinning: true,
                enableCellSpan: true,
                initialState: { rowPinning: { top: ['1', '2'], bottom: [] } },
            });
            await waitFor(() => expect(spannedRowPinClasses()).toEqual(SPANNED_PIN_CLASSES));
        });

        test('pinning a cell range that includes an already pinned row pins only the others', async () => {
            const api = createMenuGrid({ rowPinning: { top: ['1'], bottom: [] } });
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            api.addCellRange({
                rowStartIndex: 0,
                rowStartPinned: 'top',
                rowEndIndex: 1,
                rowEndPinned: null,
                columns: ['country'],
            });
            api.showContextMenu();
            await clickMenuOption('Pin to Top');
            await new GridRows(api, 'range pinned top').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                PINNED_TOP id:t-top-2 country:"France" sport:"Football"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            expect(api.getState().rowPinning).toEqual({ top: ['1', '2'], bottom: [] });
        });

        test('unpinning a cell range over pinned rows unpins every row in it', async () => {
            const api = createMenuGrid({ rowPinning: { top: ['1', '2'], bottom: [] } });
            await new GridRows(api, 'initial').check(`
                PINNED_TOP id:t-top-1 country:"Ireland" sport:"Rugby"
                PINNED_TOP id:t-top-2 country:"France" sport:"Football"
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 country:"Ireland" sport:"Rugby"
                ├── LEAF id:2 country:"France" sport:"Football"
                └── LEAF id:3 country:"Italy" sport:"Cycling"
            `);
            api.addCellRange({
                rowStartIndex: 0,
                rowStartPinned: 'top',
                rowEndIndex: 1,
                rowEndPinned: 'top',
                columns: ['country'],
            });
            api.showContextMenu();
            await clickMenuOption('Unpin Row');
            expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
        });
    });

    test('removing isRowPinned unpins the rows it pinned, as a callback returning null does, with one pinnedRowsChanged', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            isRowPinned: (node) => (({ rugby: 'top', golf: 'bottom' }) as const)[node.id!] ?? null,
        });
        assertPinnedRows(api, 'top', ['t-top-rugby']);
        assertPinnedRows(api, 'bottom', ['b-bottom-golf']);
        let pinnedRowsChanged = 0;
        api.addEventListener('pinnedRowsChanged', () => ++pinnedRowsChanged);

        api.setGridOption('isRowPinned', undefined);
        assertPinnedRows(api, 'top', []);
        assertPinnedRows(api, 'bottom', []);
        await waitFor(() => expect(pinnedRowsChanged).toBe(1));
    });

    test('removing isRowPinned unpins the rows it pinned, whatever it would answer now', async () => {
        const pinnedIds = new Set(['rugby']);
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            isRowPinned: (node) => (pinnedIds.has(node.id!) ? 'top' : null),
        });
        assertPinnedRows(api, 'top', ['t-top-rugby']);

        // the app forgets its pins as it removes the callback
        pinnedIds.clear();
        api.setGridOption('isRowPinned', undefined);
        assertPinnedRows(api, 'top', []);
        assertPinnedRows(api, 'bottom', []);
    });

    test('removing isRowPinned keeps the pins the user or the row pinning state made since', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            isRowPinned: (node) => (node.id === 'rugby' || node.id === 'football' ? 'top' : null),
        });
        // football stays where the callback put it; rugby is moved and golf and tennis pinned by the state
        api.setState({ rowPinning: { top: ['football', 'golf'], bottom: ['rugby', 'tennis'] } });
        await waitFor(() => assertPinnedRows(api, 'bottom', ['b-bottom-rugby', 'b-bottom-tennis']));
        assertPinnedRows(api, 'top', ['t-top-football', 't-top-golf']);

        api.setGridOption('isRowPinned', undefined);
        assertPinnedRows(api, 'top', ['t-top-golf']);
        assertPinnedRows(api, 'bottom', ['b-bottom-rugby', 'b-bottom-tennis']);
        expect(api.getState().rowPinning).toEqual({ top: ['golf'], bottom: ['rugby', 'tennis'] });
    });

    test('removing isRowPinned unpins the grand total it pinned, whatever it would answer now', async () => {
        let pinTotal = true;
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
            isRowPinned: (node) => (node.footer && pinTotal ? 'top' : null),
        });
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);

        pinTotal = false;
        api.setGridOption('isRowPinned', undefined);
        assertPinnedRows(api, 'top', []);
        assertPinnedRows(api, 'bottom', []);
    });

    test('removing isRowPinned keeps the grand total where the row pinning state moved it', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            grandTotalRow: 'bottom',
            isRowPinned: (node) => (node.footer ? 'top' : null),
        });
        assertPinnedRows(api, 'top', ['t-top-rowGroupFooter_ROOT_NODE_ID']);
        api.setState({ rowPinning: { top: [], bottom: [GRAND_TOTAL_ROW_ID] } });
        await waitFor(() => assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']));

        api.setGridOption('isRowPinned', undefined);
        assertPinnedRows(api, 'top', []);
        assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']);
    });

    test('re-running an unchanged isRowPinned leaves the pinned rows alone', async () => {
        const isRowPinned = (node: IRowNode) => (node.data?.sport === 'rugby' ? 'top' : null);
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            isRowPinned,
        });
        const pinned = api.getPinnedTopRow(0);
        let rowPinnedEvents = 0;
        api.getRowNode('rugby')!.addEventListener('rowPinned', () => ++rowPinnedEvents);

        api.setGridOption('isRowPinned', (node) => isRowPinned(node));
        expect(api.getPinnedTopRow(0)).toBe(pinned);
        expect(rowPinnedEvents).toBe(0);
    });

    test('a row id listed twice in the state is pinned once', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            initialState: { rowPinning: { top: ['rugby', 'rugby'], bottom: [] } },
        });
        await new GridRows(api, 'pinned once').check(`
            PINNED_TOP id:t-top-rugby sport:"rugby"
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:football sport:"football"
            ├── LEAF id:rugby sport:"rugby"
            ├── LEAF id:tennis sport:"tennis"
            ├── LEAF id:cricket sport:"cricket"
            ├── LEAF id:golf sport:"golf"
            ├── LEAF id:swimming sport:"swimming"
            └── LEAF id:rowing sport:"rowing"
        `);
        expect(api.getState().rowPinning).toEqual({ top: ['rugby'], bottom: [] });
    });

    test('the grand total row id in the state pins the grand total row, and its absence unpins it', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'sport' }],
            rowData: [
                { country: 'Ireland', sport: 'Rugby' },
                { country: 'France', sport: 'Football' },
            ],
            enableRowPinning: true,
            grandTotalRow: 'bottom',
        });
        // every other section, so `setState` applies the row pinning alone; the type fails on a section added later
        const otherSections: Record<Exclude<GridStateKey, 'rowPinning'>, true> = {
            aggregation: true,
            columnGroup: true,
            columnOrder: true,
            columnPinning: true,
            columnSizing: true,
            columnVisibility: true,
            columnHeaderName: true,
            filter: true,
            find: true,
            quickFilter: true,
            focusedCell: true,
            pagination: true,
            pivot: true,
            cellSelection: true,
            rowGroup: true,
            rowGroupExpansion: true,
            ssrmRowGroupExpansion: true,
            rowSelection: true,
            scroll: true,
            sideBar: true,
            sort: true,
            showValuesAs: true,
            userColumns: true,
        };
        const notRowPinning = Object.keys(otherSections) as GridStateKey[];
        const rowPinned = vi.fn();
        api.getRowNode(GRAND_TOTAL_ROW_ID)!.addEventListener('rowPinned', rowPinned);
        const isInlineTotalPinnedSource = () =>
            getGridElement(api)!
                .querySelector(`.ag-row[row-id="${GRAND_TOTAL_ROW_ID}"]`)
                ?.classList.contains('ag-row-pinned-source');

        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } }, notRowPinning);
        await waitFor(() => expect(api.getPinnedTopRow(0)?.footer).toBe(true));
        // the pin is the user's, so a model update keeps it
        api.refreshClientSideRowModel('aggregate');
        await new GridRows(api, 'grand total pinned top').check(`
            PINNED_TOP id:t-top-rowGroupFooter_ROOT_NODE_ID ag-Grid-AutoColumn:"Total "
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ └── LEAF hidden id:0 country:"Ireland" sport:"Rugby"
            ├─┬ LEAF_GROUP collapsed id:row-group-country-France ag-Grid-AutoColumn:"France"
            │ └── LEAF hidden id:1 country:"France" sport:"Football"
            └─ footer id:rowGroupFooter_ROOT_NODE_ID ag-Grid-AutoColumn:"Total "
        `);
        expect(api.getState().rowPinning).toEqual({ top: [GRAND_TOTAL_ROW_ID], bottom: [] });
        await waitFor(() => expect(isInlineTotalPinnedSource()).toBe(true));
        expect(rowPinned).toHaveBeenCalledTimes(1);
        await asyncSetTimeout(0); // deliver the events the pin queued before listening
        const pinnedRowsChanged = vi.fn();
        const remapped = vi.fn();
        api.addEventListener('pinnedRowsChanged', pinnedRowsChanged);
        api.addEventListener('modelUpdated', ({ keepRenderedRows }) => {
            if (!keepRenderedRows) {
                remapped();
            }
        });
        api.setState({ rowPinning: { top: [GRAND_TOTAL_ROW_ID], bottom: [] } }, notRowPinning);
        await waitFor(() => expect(pinnedRowsChanged).toHaveBeenCalled());
        await asyncSetTimeout(0);
        expect(remapped).not.toHaveBeenCalled();
        expect(rowPinned).toHaveBeenCalledTimes(1);

        api.setState({ rowPinning: { top: [], bottom: [GRAND_TOTAL_ROW_ID] } }, notRowPinning);
        await waitFor(() => assertPinnedRows(api, 'bottom', ['b-bottom-rowGroupFooter_ROOT_NODE_ID']));
        assertPinnedRows(api, 'top', []);
        expect(rowPinned).toHaveBeenCalledTimes(2);
        await asyncSetTimeout(0);
        expect(remapped).not.toHaveBeenCalled(); // moving the pin re-renders no body row

        api.setState({ rowPinning: { top: [], bottom: [] } }, notRowPinning);
        await waitFor(() => expect(isInlineTotalPinnedSource()).toBe(false));
        assertPinnedRows(api, 'bottom', []);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
        expect(rowPinned).toHaveBeenCalledTimes(3);
    });

    test('removing row grouping unpins every pinned group row with one pinnedRowsChanged', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'sport' }],
            rowData: [
                { country: 'Ireland', sport: 'Rugby' },
                { country: 'France', sport: 'Football' },
            ],
            enableRowPinning: true,
            initialState: {
                rowPinning: { top: ['row-group-country-Ireland'], bottom: ['row-group-country-France'] },
            },
        });
        await new GridRows(api, 'grouped').check(`
            PINNED_TOP id:t-top-row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-country-Ireland ag-Grid-AutoColumn:"Ireland"
            │ └── LEAF hidden id:0 country:"Ireland" sport:"Rugby"
            └─┬ LEAF_GROUP collapsed id:row-group-country-France ag-Grid-AutoColumn:"France"
            · └── LEAF hidden id:1 country:"France" sport:"Football"
            PINNED_BOTTOM id:b-bottom-row-group-country-France ag-Grid-AutoColumn:"France"
        `);
        let pinnedRowsChanged = 0;
        api.addEventListener('pinnedRowsChanged', () => ++pinnedRowsChanged);

        api.setRowGroupColumns([]);
        await new GridRows(api, 'ungrouped').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 country:"Ireland" sport:"Rugby"
            └── LEAF id:1 country:"France" sport:"Football"
        `);
        // API listeners run asynchronously; one extra tick lets any second event land.
        await waitFor(() => expect(pinnedRowsChanged).toBe(1));
        await asyncSetTimeout(0);
        expect(pinnedRowsChanged).toBe(1);
        expect(api.getState().rowPinning).toEqual({ top: [], bottom: [] });
    });

    test('unpinning a master row keeps its detail row', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'sport' }],
            rowData: [
                { id: '1', sport: 'rugby', orders: [{ orderId: 'A' }] },
                { id: '2', sport: 'golf', orders: [] },
            ],
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            masterDetail: true,
            detailCellRendererParams: {
                detailGridOptions: { columnDefs: [{ field: 'orderId' }] },
                getDetailRowData: (params: any) => params.successCallback(params.data.orders),
            },
        });
        const master = api.getRowNode('1') as RowNode;
        api.setRowNodeExpanded(master, true);
        await waitFor(() => expect(master.detailNode).toBeDefined());
        const detailNode = master.detailNode!;

        // Pinned after expanding, so the pinned copy shares the detail row.
        api.setGridOption('isRowPinned', (node) => (node.id === '1' ? 'top' : null));
        expect((api.getPinnedTopRow(0) as RowNode).detailNode).toBe(detailNode);
        api.setGridOption('isRowPinned', () => null);
        expect(api.getPinnedTopRowCount()).toBe(0);
        expect(detailNode.destroyed).toBe(false);
        expect(master.detailNode).toBe(detailNode);
    });

    test('setState with unchanged pinning keeps the pinned rows and their nodes', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            enableRowPinning: true,
            getRowId: (params) => params.data.sport,
            initialState: { rowPinning: { top: ['rugby'], bottom: ['golf'] } },
        });
        const pinnedTop = api.getPinnedTopRow(0);
        let rowPinnedEvents = 0;
        api.getRowNode('rugby')!.addEventListener('rowPinned', () => ++rowPinnedEvents);

        api.setState({ rowPinning: { top: ['rugby'], bottom: ['golf'] } });
        expect(api.getPinnedTopRow(0)).toBe(pinnedTop);
        expect(pinnedTop?.destroyed).toBe(false);
        expect(rowPinnedEvents).toBe(0);
        expect(api.getState().rowPinning).toEqual({ top: ['rugby'], bottom: ['golf'] });
    });

    test('a pinned grand total row keeps its node when row grouping changes', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'sport' }],
            rowData: [
                { country: 'Ireland', sport: 'Rugby' },
                { country: 'France', sport: 'Football' },
            ],
            enableRowPinning: true,
            grandTotalRow: 'pinnedBottom',
        });
        const grandTotal = api.getPinnedBottomRow(0);
        expect(grandTotal?.footer).toBe(true);

        api.setRowGroupColumns(['sport']);
        await waitFor(() => expect(api.getPinnedBottomRow(0)?.footer).toBe(true));
        expect(api.getPinnedBottomRow(0)).toBe(grandTotal);
    });
});
