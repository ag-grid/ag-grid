import { waitFor } from '@testing-library/dom';
import {
    GridColumns,
    GridRows,
    TestGridsManager,
    applyTransactionChecked,
    asyncSetTimeout,
    cachedJSONObjects,
    executeTransactionsAsync,
    setRowDataChecked,
} from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';
import type { MockInstance } from 'vitest';

import {
    ClientSideRowModelModule,
    ExternalFilterModule,
    NumberFilterModule,
    PinnedRowModule,
    RenderApiModule,
    RowApiModule,
    ScrollApiModule,
    TextFilterModule,
} from 'ag-grid-community';
import type {
    GetDetailRowDataParams,
    GridApi,
    GridOptions,
    IRowNode,
    ModelUpdatedEvent,
    RowNode,
} from 'ag-grid-community';
import { MasterDetailModule, RowGroupingModule, TreeDataModule } from 'ag-grid-enterprise';

describe('ag-grid row data', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            TextFilterModule,
            NumberFilterModule,
            ExternalFilterModule,
            ClientSideRowModelModule,
            PinnedRowModule,
            RowApiModule,
            RenderApiModule,
            ScrollApiModule,
        ],
    });
    let consoleWarnSpy: MockInstance | undefined;
    let consoleErrorSpy: MockInstance | undefined;

    beforeEach(() => {
        cachedJSONObjects.clear();
        gridsManager.reset();
        consoleWarnSpy?.mockRestore();
        consoleErrorSpy?.mockRestore();
    });

    afterEach(() => {
        gridsManager.reset();
        consoleWarnSpy?.mockRestore();
        consoleErrorSpy?.mockRestore();
    });

    test('a row whose id is an object property name, drawn before, is drawn again when an update moves it into view', async () => {
        const rowData = (value: string, constructorIndex: number) =>
            Array.from({ length: 100 }, (_, i) => ({ id: i === constructorIndex ? 'constructor' : `row-${i}`, value }));
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'value' }],
            rowData: rowData('before', 90),
            getRowId: (p) => p.data.id,
            rowHeight: 25,
            suppressRowVirtualisation: false,
        });
        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const constructorCell = () => gridDiv.querySelector('.ag-row[row-id="constructor"] .ag-cell')?.textContent;
        api.ensureIndexVisible(90, 'top');
        await waitFor(() => expect(constructorCell()).toBe('before'));
        api.ensureIndexVisible(0, 'top');
        await waitFor(() => expect(constructorCell()).toBeUndefined());

        api.setGridOption('rowData', rowData('after', 0));

        await waitFor(() => expect(constructorCell()).toBe('after'));
    });

    test('refreshCells for some rows refreshes those rows, pinned ones included, and leaves alone a rendered row whose id is an object property name', async () => {
        const valueRowIds: string[] = [];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                {
                    colId: 'id',
                    valueGetter: (p) => {
                        valueRowIds.push(p.data.id);
                        return p.data.id;
                    },
                },
            ],
            rowData: [{ id: 'constructor' }, { id: 'row-1' }],
            pinnedTopRowData: [{ id: 'top' }],
            pinnedBottomRowData: [{ id: 'bottom' }],
            getRowId: (p) => p.data.id,
        });
        valueRowIds.length = 0;

        api.refreshCells({
            rowNodes: [api.getRowNode('row-1')!, api.getPinnedTopRow(0)!, api.getPinnedBottomRow(0)!],
            force: true,
        });

        expect([...new Set(valueRowIds)].sort()).toEqual(['bottom', 'row-1', 'top']);
    });

    test('refreshCells for some columns leaves alone a column whose id is an object property name', async () => {
        const valueColIds: string[] = [];
        const column = (colId: string) => ({
            colId,
            valueGetter: () => {
                valueColIds.push(colId);
                return colId;
            },
        });
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [column('a'), column('constructor')],
            rowData: [{ id: 'row-0' }],
        });
        valueColIds.length = 0;

        api.refreshCells({ columns: ['a'], force: true });

        expect([...new Set(valueColIds)]).toEqual(['a']);
    });

    test('a tree data group whose id is an object property name, once it stops being sticky, is drawn in the body and its sticky row removed', async () => {
        // sticky rows are budgeted from the viewport's measured height
        mockGridLayout.useRealOffsetDimensions = true;
        onTestFinished(() => mockGridLayout.resetOptions());
        const removedRowIds: string[] = [];
        const childRows = (parent: string) =>
            Array.from({ length: 60 }, (_, i) => ({ id: `${parent}-${i}`, path: [parent, `${parent}-${i}`] }));
        const api = await gridsManager.createGridAndWait(
            'myGrid',
            {
                columnDefs: [{ field: 'id' }],
                rowData: [{ id: '__proto__', path: ['__proto__'] }, ...childRows('__proto__')],
                treeData: true,
                getDataPath: (data) => data.path,
                getRowId: (p) => p.data.id,
                groupDefaultExpanded: -1,
                rowHeight: 25,
                suppressRowVirtualisation: false,
                onVirtualRowRemoved: (event) => removedRowIds.push(event.node.id!),
            },
            { modules: [TreeDataModule] }
        );
        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        const groupRowContainers = () =>
            Array.from(gridDiv.querySelectorAll('.ag-row[row-id="__proto__"]')).map((row) =>
                row.closest('.ag-grid-sticky-top-rows-container') ? 'sticky' : 'body'
            );
        api.ensureIndexVisible(40, 'top');
        await waitFor(() => expect(groupRowContainers()).toContain('sticky'));

        api.ensureIndexVisible(0, 'top');

        await waitFor(() => expect(groupRowContainers()).toEqual(['body']));
        // drawn in the body, then sticky, then in the body again: each row left the DOM once
        await waitFor(() => expect(removedRowIds.filter((id) => id === '__proto__')).toHaveLength(2));
    });

    test('onRowDataUpdated, onModelUpdated, suppressModelUpdateAfterUpdateTransaction', async () => {
        const rowData1 = [
            { id: '1', value: 1 },
            { id: '2', value: 2 },
            { id: '3', value: 3 },
            { id: '4', value: 4 },
            { id: '5', value: 5 },
        ];
        const rowData2 = [
            { id: '1', value: 1 },
            { id: '2', value: 2 },
            { id: '3', value: 30 },
            { id: '4', value: 40 },
            { id: '5', value: 5 },
        ];
        const rowData3 = [
            { id: '1', value: 1 },
            { id: '2', value: 2 },
            { id: '4', value: 40 },
            { id: '5', value: 5 },
        ];
        const rowData4 = [
            { id: '1', value: 100 },
            { id: '2', value: 2 },
            { id: '4', value: 400 },
            { id: '5', value: 5 },
        ];

        let rowDataUpdatedCount = 0;
        let modelUpdatedCount = 0;
        let compareCalled = false;

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'value',
                    sort: 'asc',
                    comparator: (a, b) => {
                        compareCalled = true;
                        return a - b;
                    },
                },
            ],
            animateRows: false,
            rowData: rowData1,
            suppressModelUpdateAfterUpdateTransaction: true,
            getRowId: (params) => params.data.id,
            onRowDataUpdated: () => {
                ++rowDataUpdatedCount;
            },
            onModelUpdated: () => {
                ++modelUpdatedCount;
            },
        };

        const api = gridsManager.createGrid('myGrid', gridOptions);
        // Exact event counts are gated in three steps throughout this file: poll for the expected
        // events to arrive, yield one macrotask so that a later duplicate would also be counted,
        // then assert the exact count. Polling the exact count alone would resolve on the first
        // matching tick and never observe the duplicate.
        await waitFor(() => {
            expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(1);
            expect(modelUpdatedCount).toBeGreaterThanOrEqual(1);
        });
        await asyncSetTimeout(0);
        expect(rowDataUpdatedCount).toBe(1);
        expect(modelUpdatedCount).toBe(1);
        expect(compareCalled).toBe(true);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:3 value:3
            ├── LEAF id:4 value:4
            └── LEAF id:5 value:5
        `);

        compareCalled = false;
        setRowDataChecked(api, rowData2);
        await waitFor(() => expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(2));
        await asyncSetTimeout(0);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:3 value:30
            ├── LEAF id:4 value:40
            └── LEAF id:5 value:5
        `);
        expect(rowDataUpdatedCount).toBe(2);
        expect(modelUpdatedCount).toBe(1);
        expect(compareCalled).toBe(false);

        compareCalled = false;
        await executeTransactionsAsync([{ update: [{ id: '3', value: 300 }] }], api);
        await waitFor(() => expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(3));
        await asyncSetTimeout(0);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:3 value:300
            ├── LEAF id:4 value:40
            └── LEAF id:5 value:5
        `);
        expect(rowDataUpdatedCount).toBe(3);
        expect(modelUpdatedCount).toBe(1);
        expect(compareCalled).toBe(false);

        api.refreshClientSideRowModel('everything');
        await waitFor(() => expect(modelUpdatedCount).toBeGreaterThanOrEqual(2));
        await asyncSetTimeout(0);
        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:5 value:5
            ├── LEAF id:4 value:40
            └── LEAF id:3 value:300
        `);
        expect(rowDataUpdatedCount).toBe(3);
        expect(modelUpdatedCount).toBe(2);
        expect(compareCalled).toBe(true);

        compareCalled = false;
        await executeTransactionsAsync([{ add: [{ id: '7', value: 700 }] }, { remove: [{ id: '4' }] }], api);
        await waitFor(() => expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(4));
        await asyncSetTimeout(0);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:5 value:5
            ├── LEAF id:3 value:300
            └── LEAF id:7 value:700
        `);
        expect(rowDataUpdatedCount).toBe(4);
        expect(modelUpdatedCount).toBe(3);
        expect(compareCalled).toBe(true);

        compareCalled = false;
        await executeTransactionsAsync([{ add: [{ id: '8', value: 8 }] }, { remove: [{ id: '8' }] }], api);
        await waitFor(() => expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(5));
        await asyncSetTimeout(0);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:5 value:5
            ├── LEAF id:3 value:300
            └── LEAF id:7 value:700
        `);
        expect(rowDataUpdatedCount).toBe(5);
        expect(modelUpdatedCount).toBe(3);
        expect(compareCalled).toBe(false);

        compareCalled = false;
        api.updateGridOptions({ suppressModelUpdateAfterUpdateTransaction: false, rowData: rowData3 });
        await waitFor(() => expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(6));
        await asyncSetTimeout(0);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            ├── LEAF id:5 value:5
            └── LEAF id:4 value:40
        `);
        expect(rowDataUpdatedCount).toBe(6);
        expect(modelUpdatedCount).toBe(4);
        expect(compareCalled).toBe(true);

        compareCalled = false;
        api.updateGridOptions({ suppressModelUpdateAfterUpdateTransaction: false, rowData: rowData4 });
        await waitFor(() => expect(rowDataUpdatedCount).toBeGreaterThanOrEqual(7));
        await asyncSetTimeout(0);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:2 value:2
            ├── LEAF id:5 value:5
            ├── LEAF id:1 value:100
            └── LEAF id:4 value:400
        `);
        expect(rowDataUpdatedCount).toBe(7);
        expect(modelUpdatedCount).toBe(5);
        expect(compareCalled).toBe(true);
    });

    test('rowData given at creation without columns, then a transaction before the columns arrive: both apply', async () => {
        const api = gridsManager.createGrid('myGrid', {
            getRowId: (params) => params.data.id,
            rowData: [
                { id: '1', value: 1 },
                { id: '2', value: 2 },
            ],
            onGridReady: (event) => {
                event.api.applyTransaction({ add: [{ id: '3', value: 3 }], update: [{ id: '1', value: 10 }] });
            },
        });
        await asyncSetTimeout(0);

        api.setGridOption('columnDefs', [{ field: 'value' }]);

        await new GridRows(api, 'columns after the transaction').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:10
            ├── LEAF id:2 value:2
            └── LEAF id:3 value:3
        `);
    });

    test('initializing columns after rowData', async () => {
        let rowDataUpdated = 0;
        let modelUpdated = 0;
        const gridOptions: GridOptions = {
            getRowId: (params) => params.data.id,
            onRowDataUpdated: () => ++rowDataUpdated,
            onModelUpdated: () => ++modelUpdated,
        };

        const api = gridsManager.createGrid('myGrid', gridOptions);

        // Grid events dispatch one macrotask later: yield to let any land. With no columns, none should.
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(0);
        expect(modelUpdated).toBe(0);

        setRowDataChecked(api, [
            { id: '1', value: 1, x: 10 },
            { id: '2', value: 2, x: 20 },
            { id: '3', value: 3, x: 30 },
        ]);

        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(0);
        expect(modelUpdated).toBe(0);

        await new GridRows(api, 'empty').check('empty');

        api.setGridOption('columnDefs', [{ field: 'value' }]);

        await waitFor(() => {
            expect(rowDataUpdated).toBeGreaterThanOrEqual(1);
            expect(modelUpdated).toBeGreaterThanOrEqual(1);
        });
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(1);
        expect(modelUpdated).toBe(1);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            └── LEAF id:3 value:3
        `);

        api.setGridOption('columnDefs', [{ field: 'value' }, { field: 'x' }]);

        await waitFor(() => expect(modelUpdated).toBeGreaterThanOrEqual(2));
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(1);
        expect(modelUpdated).toBe(2);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1 x:10
            ├── LEAF id:2 value:2 x:20
            └── LEAF id:3 value:3 x:30
        `);

        setRowDataChecked(api, [
            { id: '1', value: 1, x: 10 },
            { id: '4', value: 4, x: 40 },
        ]);

        await waitFor(() => {
            expect(rowDataUpdated).toBeGreaterThanOrEqual(2);
            expect(modelUpdated).toBeGreaterThanOrEqual(3);
        });
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(2);
        expect(modelUpdated).toBe(3);

        api.setGridOption('columnDefs', [{ field: 'x' }, { field: 'value' }]);

        await waitFor(() => expect(modelUpdated).toBeGreaterThanOrEqual(4));
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(2);
        expect(modelUpdated).toBe(4);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 x:10 value:1
            └── LEAF id:4 x:40 value:4
        `);
    });

    test('initializing columns after changing rowData', async () => {
        let rowDataUpdated = 0;
        let modelUpdated = 0;
        const gridOptions: GridOptions = {
            rowData: [{ id: '1', value: 1, x: 10 }],
            getRowId: (params) => params.data.id,
            onRowDataUpdated: () => ++rowDataUpdated,
            onModelUpdated: () => ++modelUpdated,
        };

        const api = gridsManager.createGrid('myGrid', gridOptions);

        // Grid events dispatch one macrotask later: yield to let any land. With no columns, none should.
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(0);
        expect(modelUpdated).toBe(0);

        setRowDataChecked(api, [
            { id: '1', value: 1, x: 10 },
            { id: '2', value: 2, x: 20 },
            { id: '3', value: 3, x: 30 },
        ]);

        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(0);
        expect(modelUpdated).toBe(0);

        await new GridRows(api, 'empty').check('empty');

        api.setGridOption('columnDefs', [{ field: 'value' }]);

        await waitFor(() => {
            expect(rowDataUpdated).toBeGreaterThanOrEqual(1);
            expect(modelUpdated).toBeGreaterThanOrEqual(1);
        });
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(1);
        expect(modelUpdated).toBe(1);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1
            ├── LEAF id:2 value:2
            └── LEAF id:3 value:3
        `);
    });

    test('initializing columns after initializing with a transaction', async () => {
        let rowDataUpdated = 0;
        let modelUpdated = 0;
        const gridOptions: GridOptions = {
            getRowId: (params) => params.data.id,
            onRowDataUpdated: () => ++rowDataUpdated,
            onModelUpdated: () => ++modelUpdated,
        };

        const api = gridsManager.createGrid('myGrid', gridOptions);

        applyTransactionChecked(api, {
            add: [
                { id: '1', value: 0 },
                { id: '2', value: 2 },
            ],
        });

        applyTransactionChecked(api, {
            update: [{ id: '1', value: 1 }],
            add: [{ id: '3', value: 3 }],
        });

        // Grid events dispatch one macrotask later: yield to let any land. With no columns, none should.
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(0);
        expect(modelUpdated).toBe(0);

        await new GridRows(api, 'data').check('empty');

        api.setGridOption('columnDefs', [{ field: 'value' }, { field: 'value' }]);

        await waitFor(() => {
            expect(rowDataUpdated).toBeGreaterThanOrEqual(1);
            expect(modelUpdated).toBeGreaterThanOrEqual(1);
        });
        await asyncSetTimeout(0);
        expect(rowDataUpdated).toBe(1);
        expect(modelUpdated).toBe(1);

        await new GridRows(api, 'data').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:1 value_1:1
            ├── LEAF id:2 value:2 value_1:2
            └── LEAF id:3 value:3 value_1:3
        `);
    });

    test('getRowNode does not throw when passed a numeric id', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'value' }],
            rowData: [
                { id: 1, value: 'a' },
                { id: 2, value: 'b' },
            ],
            getRowId: (params) => String(params.data.id),
        };

        const api = gridsManager.createGrid('myGrid', gridOptions);
        await new GridColumns(api, `getRowNode does not throw when passed a numeric id setup`).checkColumns(`
            CENTER
            └── value "Value" width:200
        `);
        await new GridRows(api, `getRowNode does not throw when passed a numeric id setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:"a"
            └── LEAF id:2 value:"b"
        `);

        // Passing a number should not throw, and should still find the row via property key coercion
        expect(api.getRowNode(1 as any)).toBeTruthy();
        expect(api.getRowNode(999 as any)).toBeUndefined();
        await new GridRows(api, `getRowNode does not throw when passed a numeric id final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 value:"a"
            └── LEAF id:2 value:"b"
        `);
    });

    test('setRowData without getRowId destroys old nodes silently (no position events)', async () => {
        const row1 = { value: 1 };
        const row2 = { value: 2 };
        const row3 = { value: 3 };

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'value' }],
            rowData: [row1, row2, row3],
            animateRows: false,
        };
        const api = gridsManager.createGrid('myGrid', gridOptions);
        // Yield one macrotask so the grid's init events land before the row listeners below are attached.
        await asyncSetTimeout(0);

        const initialNodes: IRowNode[] = [];
        api.forEachNode((n) => initialNodes.push(n));
        expect(initialNodes).toHaveLength(3);

        await new GridRows(api, 'before').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 value:1
            ├── LEAF id:1 value:2
            └── LEAF id:2 value:3
        `);

        let topChangedCount = 0;
        let rowIndexChangedCount = 0;
        let displayedChangedCount = 0;
        for (const node of initialNodes) {
            node.addEventListener('topChanged', () => {
                ++topChangedCount;
            });
            node.addEventListener('rowIndexChanged', () => {
                ++rowIndexChangedCount;
            });
            node.addEventListener('displayedChanged', () => {
                ++displayedChangedCount;
            });
        }

        setRowDataChecked(api, [{ value: 10 }, row2, row3]);
        await waitFor(() => expect(initialNodes[0].rowTop).toBeNull());

        const newNodes: IRowNode[] = [];
        api.forEachNode((n) => newNodes.push(n));
        expect(newNodes).toHaveLength(3);

        for (const node of initialNodes) {
            expect(node.destroyed).toBe(true);
            expect(node.rowTop).toBeNull();
            expect(node.rowIndex).toBeNull();
            expect(node.displayed).toBe(false);
        }
        await new GridRows(api, 'after').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 value:10
            ├── LEAF id:1 value:2
            └── LEAF id:2 value:3
        `);

        expect(topChangedCount).toBe(0);
        expect(rowIndexChangedCount).toBe(0);
        expect(displayedChangedCount).toBe(0);
    });

    // The row model tracks the rows it positions to know whose top to clear next time. A row event
    // listener throwing mid-pass must not orphan that tracking, or the row keeps its top for good.
    test('a row positioned by a pass that throws does not keep its top', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'id', filter: 'agTextColumnFilter' }],
            rowData: [{ id: 'a' }, { id: 'b' }],
            getRowId: ({ data }) => data.id,
        });
        // Yield one macrotask so the grid's init events land before the transaction below.
        await asyncSetTimeout(0);

        let failOnTopChanged = false;
        api.getRowNode('b')!.addEventListener('topChanged', () => {
            if (failOnTopChanged) {
                failOnTopChanged = false;
                throw new Error('topChanged listener failed');
            }
        });

        // Adding at the top moves `b` down, so the pass positions `n` before it throws on `b`.
        failOnTopChanged = true;
        expect(() => api.applyTransaction({ addIndex: 0, add: [{ id: 'n' }] })).toThrow('topChanged listener failed');

        const n = api.getRowNode('n')!;
        expect(n.rowTop).not.toBeNull();

        // `n` is filtered out, so the next pass has to recognise it as no longer displayed.
        api.setFilterModel({ id: { filterType: 'text', type: 'notEqual', filter: 'n' } });
        await waitFor(() => expect(n.rowTop).toBeNull());

        expect(n.rowTop).toBeNull();
        expect(n.rowIndex).toBeNull();
        expect(n.displayed).toBe(false);
    });

    // Mirror of the above: the rows a throwing pass never reached still hold the top the previous pass gave
    // them, so dropping them from the tracking is just as lossy as dropping the ones it did position.
    test('a row a throwing pass never reached does not keep its top', async () => {
        let hideAllButA = false;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            getRowId: ({ data }) => data.id,
            isExternalFilterPresent: () => hideAllButA,
            doesExternalFilterPass: ({ data }) => data.id === 'a',
        });
        // Yield one macrotask so the grid's init events land before the pass exercised below.
        await asyncSetTimeout(0);

        let failOnTopChanged = false;
        api.getRowNode('b')!.addEventListener('topChanged', () => {
            if (failOnTopChanged) {
                failOnTopChanged = false;
                throw new Error('topChanged listener failed');
            }
        });

        // Growing `a` shifts the tops below it without moving any row, so the pass throws on `b` and leaves
        // `c` with the top of the previous pass.
        api.getRowNode('a')!.setRowHeight(100);
        failOnTopChanged = true;
        expect(() => api.onRowHeightChanged()).toThrow('topChanged listener failed');

        const c = api.getRowNode('c')!;
        expect(c.rowTop).not.toBeNull();

        hideAllButA = true;
        api.onFilterChanged();

        expect(c.rowTop).toBeNull();
        expect(c.rowIndex).toBeNull();
        expect(c.displayed).toBe(false);
    });

    // Clearing a stale top runs row event listeners too, so the clear step can be interrupted the same way.
    test('a row a throwing clear never reached does not keep its top', async () => {
        let hideAllButA = false;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            getRowId: ({ data }) => data.id,
            isExternalFilterPresent: () => hideAllButA,
            doesExternalFilterPass: ({ data }) => data.id === 'a',
        });
        // Yield one macrotask so the grid's init events land before the pass exercised below.
        await asyncSetTimeout(0);

        let failOnTopChanged = false;
        api.getRowNode('b')!.addEventListener('topChanged', () => {
            if (failOnTopChanged) {
                failOnTopChanged = false;
                throw new Error('topChanged listener failed');
            }
        });

        // `b` and `c` both drop out of display, and clearing `b` throws before `c` is looked at.
        hideAllButA = true;
        failOnTopChanged = true;
        expect(() => api.onFilterChanged()).toThrow('topChanged listener failed');

        const c = api.getRowNode('c')!;
        expect(c.rowTop).not.toBeNull();

        // Any later pass has to finish the clearing the failed one gave up on.
        api.onRowHeightChanged();

        expect(c.rowTop).toBeNull();
        expect(c.rowIndex).toBeNull();
        expect(c.displayed).toBe(false);
    });

    // The row being positioned is the one that throws, and it was not displayed before, so neither buffer
    // holds it unless the pass tracks a row before giving it a top.
    test('a row that throws while being positioned does not keep its top', async () => {
        let hideC = true;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
            getRowId: ({ data }) => data.id,
            isExternalFilterPresent: () => hideC,
            doesExternalFilterPass: ({ data }) => data.id !== 'c',
        });
        // Yield one macrotask so the grid's init events land before the pass exercised below.
        await asyncSetTimeout(0);

        const c = api.getRowNode('c')!;
        expect(c.rowTop).toBeNull();

        let failOnTopChanged = false;
        c.addEventListener('topChanged', () => {
            if (failOnTopChanged) {
                failOnTopChanged = false;
                throw new Error('topChanged listener failed');
            }
        });

        // `c` comes back into display, and throws as it is given its top.
        hideC = false;
        failOnTopChanged = true;
        expect(() => api.onFilterChanged()).toThrow('topChanged listener failed');
        expect(c.rowTop).not.toBeNull();

        hideC = true;
        api.onFilterChanged();

        expect(c.rowTop).toBeNull();
        expect(c.rowIndex).toBeNull();
        expect(c.displayed).toBe(false);
    });

    // Scrolling or redrawing from a row event listener re-enters the model through `ensureRowHeightsValid`,
    // so a pass can start while another is midway through positioning.
    test('a pass re-entered from a row listener keeps tracking its rows', async () => {
        let hideTen = false;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'id' }],
            rowData: Array.from({ length: 30 }, (_, i) => ({ id: String(i) })),
            getRowId: ({ data }) => data.id,
            getRowHeight: () => 30, // Heights are then estimated, so `ensureRowHeightsValid` has work to do.
            isExternalFilterPresent: () => hideTen,
            doesExternalFilterPass: ({ data }) => data.id !== '10',
        });
        // Yield one macrotask so the grid's init events land before the pass exercised below.
        await asyncSetTimeout(0);

        let reenter = false;
        api.getRowNode('5')!.addEventListener('topChanged', () => {
            if (reenter) {
                reenter = false;
                api.ensureIndexVisible(20);
                api.redrawRows();
            }
        });

        // Adding at the top moves every row, so `5` fires its listener partway through the pass.
        reenter = true;
        api.applyTransaction({ addIndex: 0, add: [{ id: 'new' }] });
        // Yield one macrotask to let the redraw scheduled by the re-entrant listener settle.
        await asyncSetTimeout(0);

        hideTen = true;
        api.onFilterChanged();
        await waitFor(() => expect(api.getRowNode('10')!.rowTop).toBeNull());

        const ten = api.getRowNode('10')!;
        expect(ten.rowTop).toBeNull();
        expect(ten.rowIndex).toBeNull();
        expect(ten.displayed).toBe(false);
    });

    test('an unrendered row stops calling a removed listener, and releases its event service with its last one', () => {
        const api = gridsManager.createGrid('G', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }, { name: 'Bob' }],
            getRowId: ({ data }) => data.name,
            isExternalFilterPresent: () => true,
            doesExternalFilterPass: (node) => node.data.name !== 'Bob',
        });
        const rowNode = api.getRowNode('Bob') as RowNode;
        expect(api.getDisplayedRowCount()).toBe(1);
        rowNode.removeEventListener('dataChanged', () => {});

        const calls: string[] = [];
        const removed = () => calls.push('removed');
        const kept = () => calls.push('kept');
        rowNode.addEventListener('dataChanged', removed);
        rowNode.addEventListener('dataChanged', kept);
        rowNode.removeEventListener('dataChanged', removed);
        rowNode.setData({ name: 'Bob' });
        expect(calls).toEqual(['kept']);

        rowNode.removeEventListener('dataChanged', kept);
        expect(rowNode.__localEventService).toBeNull();
        rowNode.addEventListener('dataChanged', () => calls.push('added after'));
        rowNode.setData({ name: 'Bob' });
        expect(calls).toEqual(['kept', 'added after']);
    });

    describe('onModelUpdated event flags', () => {
        /**
         * Helper to collect modelUpdated events with relevant flags.
         */
        function collectModelUpdatedEvents(api: ReturnType<typeof gridsManager.createGrid>) {
            const events: Pick<
                ModelUpdatedEvent,
                'animate' | 'keepRenderedRows' | 'newData' | 'newPage' | 'keepUndoRedoStack'
            >[] = [];
            api.addEventListener('modelUpdated', (e: ModelUpdatedEvent) => {
                events.push({
                    animate: e.animate,
                    keepRenderedRows: e.keepRenderedRows,
                    newData: e.newData,
                    newPage: e.newPage,
                    keepUndoRedoStack: e.keepUndoRedoStack,
                });
            });
            return events;
        }

        test('initial rowData sets newData=true, keepRenderedRows=false', async () => {
            const events: ModelUpdatedEvent[] = [];
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                animateRows: false,
                onModelUpdated: (e) => events.push(e),
            };
            gridsManager.createGrid('myGrid', gridOptions);
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: true,
                keepRenderedRows: false,
                newPage: false,
                keepUndoRedoStack: false,
            });
        });

        test('setRowData without getRowId sets newData=true', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 1 }],
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `setRowData without getRowId sets newData=true setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `setRowData without getRowId sets newData=true setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 value:1
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            setRowDataChecked(api, [{ value: 2 }]);
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: true,
                keepRenderedRows: false,
                newPage: false,
            });
            await new GridRows(api, `setRowData without getRowId sets newData=true final state`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 value:2
            `);
        });

        test('setRowData with getRowId (immutable update) sets newData=false', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `setRowData with getRowId (immutable update) sets newData=false setup`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `setRowData with getRowId (immutable update) sets newData=false setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:1
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            // Update existing row - immutable update path
            setRowDataChecked(api, [{ id: '1', value: 2 }]);
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: false,
                keepRenderedRows: true,
                newPage: false,
            });
            await new GridRows(api, `setRowData with getRowId (immutable update) sets newData=false final state`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:1 value:2
                `
            );
        });

        test('applyTransaction with add/remove triggers modelUpdated', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `applyTransaction with add/remove triggers modelUpdated setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `applyTransaction with add/remove triggers modelUpdated setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:1
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            applyTransactionChecked(api, { add: [{ id: '2', value: 2 }] });
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: false,
                keepRenderedRows: true,
                // Note: transactions do not explicitly set keepUndoRedoStack, so it's false by default
                keepUndoRedoStack: false,
                newPage: false,
                // animate is true because suppressAnimationFrame defaults to false
                animate: true,
            });
            await new GridRows(api, `applyTransaction with add/remove triggers modelUpdated final state`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 value:1
                └── LEAF id:2 value:2
            `);
        });

        test('applyTransaction with update only and suppressModelUpdateAfterUpdateTransaction', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                suppressModelUpdateAfterUpdateTransaction: true,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(
                api,
                `applyTransaction with update only and suppressModelUpdateAfterUpdateTransaction setup`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `applyTransaction with update only and suppressModelUpdateAfterUpdateTransaction setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:1
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            // Update-only transaction with suppressModelUpdateAfterUpdateTransaction should not trigger modelUpdated
            applyTransactionChecked(api, { update: [{ id: '1', value: 2 }] });
            // An update-only transaction must not dispatch modelUpdated: yield the macrotask one would arrive in.
            // The add below is the positive control - it dispatches exactly one.
            await asyncSetTimeout(0);

            expect(events).toHaveLength(0);

            // Add triggers modelUpdated even with suppressModelUpdateAfterUpdateTransaction
            applyTransactionChecked(api, { add: [{ id: '2', value: 3 }] });
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: false,
                keepRenderedRows: true,
            });
            await new GridRows(
                api,
                `applyTransaction with update only and suppressModelUpdateAfterUpdateTransaction final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 value:2
                └── LEAF id:2 value:3
            `);
        });

        test('refreshClientSideRowModel triggers modelUpdated with keepRenderedRows=true', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value', sort: 'asc' }],
                rowData: [
                    { id: '1', value: 1 },
                    { id: '2', value: 2 },
                ],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(
                api,
                `refreshClientSideRowModel triggers modelUpdated with keepRenderedRows=true setup`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200 sort:asc
            `);
            await new GridRows(api, `refreshClientSideRowModel triggers modelUpdated with keepRenderedRows=true setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:1 value:1
                    └── LEAF id:2 value:2
                `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            api.refreshClientSideRowModel('sort');
            await new GridRows(
                api,
                `refreshClientSideRowModel triggers modelUpdated with keepRenderedRows=true after refreshClientSideRowModel`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 value:1
                └── LEAF id:2 value:2
            `);
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: false,
                keepRenderedRows: true,
                // Note: refreshClientSideRowModel doesn't explicitly set keepUndoRedoStack
                keepUndoRedoStack: false,
                newPage: false,
                // refreshClientSideRowModel uses suppressAnimationFrame, not animateRows
                // so animate=true when suppressAnimationFrame=false (the default)
                animate: true,
            });
        });

        test('refreshClientSideRowModel animate uses suppressAnimationFrame, not animateRows', async () => {
            // With animateRows=true, suppressAnimationFrame=false (default)
            const gridOptions1: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                animateRows: true,
            };
            const api1 = gridsManager.createGrid('grid1', gridOptions1);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events1 = collectModelUpdatedEvents(api1);

            api1.refreshClientSideRowModel('sort');
            await waitFor(() => expect(events1.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events1).toHaveLength(1);
            // animate is true because suppressAnimationFrame defaults to false
            expect(events1[0].animate).toBe(true);

            // With animateRows=false, suppressAnimationFrame=false (default)
            // animate should still be true because refreshClientSideRowModel uses suppressAnimationFrame
            const gridOptions2: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api2 = gridsManager.createGrid('grid2', gridOptions2);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events2 = collectModelUpdatedEvents(api2);

            api2.refreshClientSideRowModel('sort');
            await waitFor(() => expect(events2.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events2).toHaveLength(1);
            // animate is true because suppressAnimationFrame defaults to false (animateRows is ignored)
            expect(events2[0].animate).toBe(true);

            // With suppressAnimationFrame=true
            const gridOptions3: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                suppressAnimationFrame: true,
            };
            const api3 = gridsManager.createGrid('grid3', gridOptions3);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events3 = collectModelUpdatedEvents(api3);

            api3.refreshClientSideRowModel('sort');
            await waitFor(() => expect(events3.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events3).toHaveLength(1);
            expect(events3[0].animate).toBe(false);
        });

        test('transaction animate uses suppressAnimationFrame, not animateRows', async () => {
            // With animateRows=false but suppressAnimationFrame=false (default)
            // Transactions should still have animate=true
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `transaction animate uses suppressAnimationFrame, not animateRows setup`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `transaction animate uses suppressAnimationFrame, not animateRows setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:1
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            applyTransactionChecked(api, { add: [{ id: '2', value: 2 }] });
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            // animate=true because suppressAnimationFrame defaults to false
            expect(events[0].animate).toBe(true);
            await new GridRows(api, `transaction animate uses suppressAnimationFrame, not animateRows final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:1 value:1
                    └── LEAF id:2 value:2
                `);
        });

        test('suppressAnimationFrame=true sets animate=false for transactions', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                suppressAnimationFrame: true,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `suppressAnimationFrame=true sets animate=false for transactions setup`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `suppressAnimationFrame=true sets animate=false for transactions setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:1
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            applyTransactionChecked(api, { add: [{ id: '2', value: 2 }] });
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0].animate).toBe(false);
            await new GridRows(api, `suppressAnimationFrame=true sets animate=false for transactions final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:1 value:1
                    └── LEAF id:2 value:2
                `);
        });

        test('filter change sets keepRenderedRows=true', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value', filter: true }],
                rowData: [
                    { id: '1', value: 1 },
                    { id: '2', value: 2 },
                    { id: '3', value: 3 },
                ],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `filter change sets keepRenderedRows=true setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `filter change sets keepRenderedRows=true setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 value:1
                ├── LEAF id:2 value:2
                └── LEAF id:3 value:3
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            api.setFilterModel({ value: { type: 'greaterThan', filter: 1 } });
            await new GridRows(api, `filter change sets keepRenderedRows=true after setFilterModel`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 value:2
                └── LEAF id:3 value:3
            `);
            // Filter change may trigger multiple events (filter change + sort recalc)
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            // The filter event should have keepRenderedRows=true
            const filterEvent = events.find((e) => e.keepRenderedRows === true);
            expect(filterEvent).toBeDefined();
            expect(filterEvent).toMatchObject({
                newData: false,
                keepRenderedRows: true,
                newPage: false,
            });
        });

        test('sort change sets keepRenderedRows=true', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value', sortable: true }],
                rowData: [
                    { id: '1', value: 3 },
                    { id: '2', value: 1 },
                    { id: '3', value: 2 },
                ],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(api, `sort change sets keepRenderedRows=true setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `sort change sets keepRenderedRows=true setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:1 value:3
                ├── LEAF id:2 value:1
                └── LEAF id:3 value:2
            `);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            api.applyColumnState({ state: [{ colId: 'value', sort: 'asc' }] });
            await new GridColumns(api, `sort change sets keepRenderedRows=true after applyColumnState`).checkColumns(
                `
                    CENTER
                    └── value "Value" width:200 sort:asc
                `
            );
            await new GridRows(api, `sort change sets keepRenderedRows=true after applyColumnState`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:2 value:1
                ├── LEAF id:3 value:2
                └── LEAF id:1 value:3
            `);
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: false,
                keepRenderedRows: true,
                // sort doesn't explicitly set keepUndoRedoStack
                keepUndoRedoStack: false,
                newPage: false,
            });
        });

        test('multiple rapid setRowData calls coalesce events correctly', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'value' }],
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                animateRows: false,
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            // Yield one macrotask so the initial modelUpdated lands before the collector is attached.
            await asyncSetTimeout(0);
            const events = collectModelUpdatedEvents(api);

            // Multiple rapid calls
            setRowDataChecked(api, [{ id: '1', value: 2 }]);
            setRowDataChecked(api, [{ id: '1', value: 3 }]);
            setRowDataChecked(api, [{ id: '1', value: 4 }]);
            // Should coalesce into one event
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            // Last state should be reflected
            await new GridRows(api, 'data').check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:4
            `);
        });

        test('initial data without columns defers modelUpdated until columns set', async () => {
            const events: ModelUpdatedEvent[] = [];
            const gridOptions: GridOptions = {
                rowData: [{ id: '1', value: 1 }],
                getRowId: (p) => p.data.id,
                onModelUpdated: (e) => events.push(e),
            };
            const api = gridsManager.createGrid('myGrid', gridOptions);
            await new GridColumns(
                api,
                `initial data without columns defers modelUpdated until columns set setup`
            ).checkColumns(``);
            await new GridRows(api, `initial data without columns defers modelUpdated until columns set setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );
            // Grid events dispatch one macrotask later: yield to let any land. With no columns, none should.
            await asyncSetTimeout(0);

            // No modelUpdated without columns
            expect(events).toHaveLength(0);

            api.setGridOption('columnDefs', [{ field: 'value' }]);
            await new GridColumns(
                api,
                `initial data without columns defers modelUpdated until columns set after setGridOption columnDefs`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `initial data without columns defers modelUpdated until columns set after setGridOption columnDefs`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:1 value:1
            `);
            await waitFor(() => expect(events.length).toBeGreaterThanOrEqual(1));
            await asyncSetTimeout(0);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                newData: true,
                keepRenderedRows: false,
                newPage: false,
            });
        });
    });

    describe('row heights and tops', () => {
        const heightsGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, MasterDetailModule, RowApiModule, RowGroupingModule],
        });

        afterEach(() => heightsGridsManager.reset());

        const rowData = [
            { g: 'a', n: 1 },
            { g: 'a', n: 2 },
            { g: 'b', n: 3 },
        ];

        /** `id top height`, with `~` after the height when it is estimated, for each displayed row. */
        const layout = (api: GridApi): string[] => {
            const rows: string[] = [];
            for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                const { id, rowTop, rowHeight, rowHeightEstimated } = api.getDisplayedRowAtIndex(i) as RowNode;
                rows.push(`${id} ${rowTop} ${rowHeight}${rowHeightEstimated ? '~' : ''}`);
            }
            return rows;
        };

        const sizing: Record<string, GridOptions> = {
            theme: {},
            rowHeight: { rowHeight: 37 },
            getRowHeight: { getRowHeight: ({ node, data }) => (node.group ? 50 : 20 + data.n) },
        };
        const flat: GridOptions = { columnDefs: [{ field: 'g' }, { field: 'n' }] };
        const grouped: GridOptions = {
            columnDefs: [{ field: 'g', rowGroup: true, hide: true }, { field: 'n' }],
            groupDefaultExpanded: -1,
        };

        test.each([
            ['theme', 'flat', flat, ['0 0 42', '1 42 42', '2 84 42']],
            [
                'theme',
                'grouped',
                grouped,
                ['row-group-g-a 0 42', '0 42 42', '1 84 42', 'row-group-g-b 126 42', '2 168 42'],
            ],
            ['rowHeight', 'flat', flat, ['0 0 37', '1 37 37', '2 74 37']],
            [
                'rowHeight',
                'grouped',
                grouped,
                ['row-group-g-a 0 37', '0 37 37', '1 74 37', 'row-group-g-b 111 37', '2 148 37'],
            ],
            ['getRowHeight', 'flat', flat, ['0 0 21', '1 21 22', '2 43 23']],
            [
                'getRowHeight',
                'grouped',
                grouped,
                ['row-group-g-a 0 50', '0 50 21', '1 71 22', 'row-group-g-b 93 50', '2 143 23'],
            ],
        ])('%s gives %s rows their heights and tops', (sizingName, _shape, shape, expected) => {
            const api = heightsGridsManager.createGrid('myGrid', { ...shape, ...sizing[sizingName], rowData });
            expect(layout(api)).toEqual(expected);
        });

        test('an expanded master row is followed by its detail row at detailRowHeight', async () => {
            const api = heightsGridsManager.createGrid('myGrid', {
                ...flat,
                rowHeight: 37,
                rowData,
                masterDetail: true,
                detailRowHeight: 120,
                isRowMaster: (data) => data.n === 2,
                detailCellRendererParams: {
                    detailGridOptions: { columnDefs: [{ field: 'n' }] },
                    getDetailRowData: (params: GetDetailRowDataParams) => params.successCallback([]),
                },
            });
            api.getRowNode('1')!.setExpanded(true);
            await waitFor(() => expect(layout(api)).toEqual(['0 0 37', '1 37 37', 'detail_1 74 120', '2 194 37']));
        });

        test('a row given a height keeps it until the rowHeight option changes', async () => {
            const api = heightsGridsManager.createGrid('myGrid', { ...flat, rowData });
            api.getDisplayedRowAtIndex(1)!.setRowHeight(80);
            api.onRowHeightChanged();
            expect(layout(api)).toEqual(['0 0 42', '1 42 80', '2 122 42']);

            api.setGridOption('rowHeight', 30);
            await waitFor(() => expect(layout(api)).toEqual(['0 0 30', '1 30 30', '2 60 30']));
        });

        // The real theme and CSS sources are measured in testing/e2e/e2e/community-row-height-sources.spec.ts:
        // happy-dom cannot measure CSS, so this stubs the measured height and announces it as a theme change does.
        test('a theme row height change moves grouped rows, unless the rowHeight option is set', async () => {
            const api = heightsGridsManager.createGrid('myGrid', { ...grouped, rowData });
            const beans = (api.getDisplayedRowAtIndex(0) as any).beans;
            const applyThemeRowHeight = (height: number) => {
                vi.spyOn(beans.environment, 'getDefaultRowHeight').mockReturnValue(height);
                beans.eventSvc.dispatchEvent({ type: 'stylesChanged', rowHeightChanged: true });
            };
            try {
                applyThemeRowHeight(30);
                await waitFor(() =>
                    expect(layout(api)).toEqual([
                        'row-group-g-a 0 30',
                        '0 30 30',
                        '1 60 30',
                        'row-group-g-b 90 30',
                        '2 120 30',
                    ])
                );

                api.setGridOption('rowHeight', 37);
                applyThemeRowHeight(50);
                await waitFor(() =>
                    expect(layout(api)).toEqual([
                        'row-group-g-a 0 37',
                        '0 37 37',
                        '1 74 37',
                        'row-group-g-b 111 37',
                        '2 148 37',
                    ])
                );

                api.setGridOption('rowHeight', undefined);
                await waitFor(() =>
                    expect(layout(api)).toEqual([
                        'row-group-g-a 0 50',
                        '0 50 50',
                        '1 100 50',
                        'row-group-g-b 150 50',
                        '2 200 50',
                    ])
                );
            } finally {
                vi.restoreAllMocks();
            }
        });

        test('getRowHeight set and removed after load takes effect on resetRowHeights', async () => {
            const api = heightsGridsManager.createGrid('myGrid', { ...flat, rowData });

            api.setGridOption('getRowHeight', ({ data }) => 20 + data.n);
            api.resetRowHeights();
            await waitFor(() => expect(layout(api)).toEqual(['0 0 21', '1 21 22', '2 43 23']));

            api.setGridOption('getRowHeight', undefined);
            api.resetRowHeights();
            await waitFor(() => expect(layout(api)).toEqual(['0 0 42', '1 42 42', '2 84 42']));
        });

        test('masterDetail turned on after load sizes the detail row, and turned off gives back the shared height', async () => {
            const api = heightsGridsManager.createGrid('myGrid', {
                ...flat,
                rowHeight: 37,
                rowData,
                detailRowHeight: 120,
                isRowMaster: (data) => data.n === 2,
                detailCellRendererParams: {
                    detailGridOptions: { columnDefs: [{ field: 'n' }] },
                    getDetailRowData: (params: GetDetailRowDataParams) => params.successCallback([]),
                },
            });
            api.setGridOption('masterDetail', true);
            api.getRowNode('1')!.setExpanded(true);
            await waitFor(() => expect(layout(api)).toEqual(['0 0 37', '1 37 37', 'detail_1 74 120', '2 194 37']));

            api.setGridOption('masterDetail', false);
            await waitFor(() => expect(layout(api)).toEqual(['0 0 37', '1 37 37', '2 74 37']));
        });
    });
});
