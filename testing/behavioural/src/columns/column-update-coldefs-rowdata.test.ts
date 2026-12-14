import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, ColGroupDef, GetRowIdParams, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { displayedTree, settle } from './column-update-events-helpers';

describe('columnDefs and rowData changed in one call', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    /** The grid events of `types` heard from now, in order. */
    const hear = (api: GridApi, types: ('modelUpdated' | 'rowDataUpdated')[]) => {
        const heard: string[] = [];
        for (const type of types) {
            api.addEventListener(type, () => heard.push(type));
        }
        return heard;
    };

    /** The value of `colId` in each row, in row order. */
    const cellValues = (api: GridApi, colId: string) => {
        const values: unknown[] = [];
        api.forEachNode((rowNode) => values.push(api.getCellValue({ rowNode, colKey: colId })));
        return values;
    };

    /** `update` with its keys in the order named. */
    const inOrder = (order: 'columnDefs first' | 'rowData first', columnDefs: ColDef[], rowData: any[]): GridOptions =>
        order === 'columnDefs first' ? { columnDefs, rowData } : { rowData, columnDefs };

    const orders = [{ order: 'columnDefs first' as const }, { order: 'rowData first' as const }];

    test.each(orders)(
        'an update adding a column that reads the new rows, $order, refreshes the rows once and never evaluates it on a row without them',
        async (testCase) => {
            const order = testCase.order;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'name' }],
                rowData: [{ id: 1, name: 'Some name' }],
            });
            await settle();
            const heard = hear(api, ['modelUpdated', 'rowDataUpdated']);
            const withoutNc: string[] = [];
            let evaluations = 0;

            api.updateGridOptions(
                inOrder(
                    order,
                    [
                        { field: 'name' },
                        {
                            colId: 'nc',
                            valueGetter: (params) => {
                                const data = params.data;
                                ++evaluations;
                                if (!data?.nc) {
                                    withoutNc.push(JSON.stringify(data));
                                }
                                return data?.nc?.p;
                            },
                        },
                    ],
                    [{ id: 1, name: 'Some name', nc: { p: 'v' } }]
                )
            );
            await settle();

            expect(evaluations).toBeGreaterThan(0);
            expect({
                withoutNc,
                columns: api.getAllDisplayedColumns().map((column) => column.getColId()),
                nc: cellValues(api, 'nc'),
                // Only how many times each event is heard is fixed, not their order.
                heard: heard.sort(),
            }).toEqual({
                withoutNc: [],
                columns: ['name', 'nc'],
                nc: ['v'],
                heard: ['modelUpdated', 'rowDataUpdated'],
            });
        }
    );

    test.each(orders)(
        'prepending a column while the rows gain a value, $order, never evaluates a column on a value that is not its own',
        async (testCase) => {
            const order = testCase.order;
            const mismatches: string[] = [];
            // Column i of n reads values[n - 1 - i], which a row of n values holds as i: its own index.
            const columnsOf = (n: number): ColDef[] =>
                Array.from({ length: n }, (_, j) => {
                    const i = n - 1 - j;
                    return {
                        colId: String(i),
                        valueGetter: (params) => {
                            const value = params.data?.values[n - 1 - i];
                            if (value !== i) {
                                mismatches.push(`column ${i} defined for ${n} columns read ${value}`);
                            }
                            return value;
                        },
                    };
                });
            const rowsOf = (n: number) =>
                ['a', 'b'].map((id) => ({ id, values: Array.from({ length: n }, (_, k) => n - 1 - k) }));

            const api = gridsManager.createGrid('myGrid', {
                columnDefs: columnsOf(1),
                rowData: rowsOf(1),
                getRowId: (params) => params.data.id,
            });
            await settle();
            const heard = hear(api, ['modelUpdated']);

            for (const n of [2, 3]) {
                heard.length = 0;
                api.updateGridOptions(inOrder(order, columnsOf(n), rowsOf(n)));
                await settle();

                expect({
                    n,
                    mismatches,
                    columns: api.getAllDisplayedColumns().map((column) => column.getColId()),
                    values: api.getAllDisplayedColumns().map((column) => cellValues(api, column.getColId())),
                    heard,
                }).toEqual({
                    n,
                    mismatches: [],
                    columns: Array.from({ length: n }, (_, j) => String(n - 1 - j)),
                    values: Array.from({ length: n }, (_, j) => [n - 1 - j, n - 1 - j]),
                    heard: ['modelUpdated'],
                });
            }
        }
    );

    test('an update changing only rowData, and one changing only columnDefs, each refresh the rows once', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ id: 1, name: 'a' }],
        });
        await settle();
        const heard = hear(api, ['modelUpdated']);

        api.updateGridOptions({ rowData: [{ id: 1, name: 'b' }] });
        await settle();
        const afterRowData = heard.splice(0);

        api.updateGridOptions({ columnDefs: [{ field: 'name' }, { field: 'id' }] });
        await settle();

        expect({
            afterRowData,
            afterColumnDefs: heard,
            name: cellValues(api, 'name'),
            id: cellValues(api, 'id'),
        }).toEqual({ afterRowData: ['modelUpdated'], afterColumnDefs: ['modelUpdated'], name: ['b'], id: [1] });
    });

    const rowId = (params: GetRowIdParams): string => params.data.id;

    test.each([
        { order: 'rowData first' as const, rowIds: 'without getRowId', getRowId: undefined },
        { order: 'columnDefs first' as const, rowIds: 'without getRowId', getRowId: undefined },
        { order: 'rowData first' as const, rowIds: 'with getRowId', getRowId: rowId },
        {
            order: 'columnDefs first' as const,
            rowIds: 'with getRowId',
            getRowId: rowId,
        },
    ])(
        'rowData and columnDefs set together on a grid created without columns load the rows once ($order, $rowIds)',
        async (testCase) => {
            const heard: string[] = [];
            const api = gridsManager.createGrid('myGrid', {
                getRowId: testCase.getRowId,
                onRowDataUpdated: () => heard.push('rowDataUpdated'),
                onModelUpdated: (event) => heard.push(event.newData ? 'modelUpdated:new' : 'modelUpdated'),
            });
            await settle();
            heard.length = 0;

            api.updateGridOptions(
                inOrder(
                    testCase.order,
                    [{ field: 'x' }],
                    [
                        { id: 'a', x: 1 },
                        { id: 'b', x: 2 },
                    ]
                )
            );
            await settle();

            expect({ heard, x: cellValues(api, 'x') }).toEqual({
                heard: ['rowDataUpdated', 'modelUpdated:new'],
                x: [1, 2],
            });
        }
    );

    test('rowData and columnDefs set together mark the new master rows', async () => {
        const columnDefs = (): ColDef[] => [{ field: 'name', cellRenderer: 'agGroupCellRenderer' }, { field: 'n' }];
        const masters = (api: GridApi) => {
            const rows: { name: string; master: boolean }[] = [];
            api.forEachNode((node) => rows.push({ name: node.data.name, master: !!node.master }));
            return rows;
        };
        const api = gridsManager.createGrid('myGrid', {
            masterDetail: true,
            isRowMaster: (data) => !!data.kids,
            detailCellRendererParams: {
                detailGridOptions: { columnDefs: [{ field: 'k' }] },
                getDetailRowData: (params: any) => params.successCallback(params.data.kids),
            },
            columnDefs: columnDefs(),
            rowData: [{ name: 'a', n: 1 }],
        });
        await settle();

        api.updateGridOptions({
            columnDefs: columnDefs(),
            rowData: [
                { name: 'b', n: 2, kids: [{ k: 1 }] },
                { name: 'c', n: 3 },
            ],
        });
        await settle();

        expect(masters(api)).toEqual([
            { name: 'b', master: true },
            { name: 'c', master: false },
        ]);
    });

    test('rowData and columnDefs set together keep the group and leaf nodes of an immutable update', async () => {
        const columnDefs = (): ColDef[] => [
            { field: 'g', rowGroup: true, hide: true },
            { field: 'v', aggFunc: 'sum' },
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: columnDefs(),
            getRowId: (params) => params.data.id,
            rowData: [
                { id: '1', g: 'x', v: 1 },
                { id: '2', g: 'x', v: 2 },
            ],
        });
        await settle();
        const groupBefore = api.getRowNode('row-group-g-x');
        const leaf1Before = api.getRowNode('1');
        const leaf2Before = api.getRowNode('2');
        expect({ group: groupBefore?.aggData?.v, leaf1: leaf1Before?.data.v, leaf2: leaf2Before?.data.v }).toEqual({
            group: 3,
            leaf1: 1,
            leaf2: 2,
        });

        api.updateGridOptions({
            columnDefs: columnDefs(),
            rowData: [
                { id: '1', g: 'x', v: 5 },
                { id: '2', g: 'x', v: 2 },
            ],
        });
        await settle();

        const groupAfter = api.getRowNode('row-group-g-x');
        const leaf1After = api.getRowNode('1');
        const leaf2After = api.getRowNode('2');
        expect({
            sameGroup: groupAfter === groupBefore,
            sameLeaf1: leaf1After === leaf1Before,
            sameLeaf2: leaf2After === leaf2Before,
            groupSum: groupAfter?.aggData?.v,
            leaf1: leaf1After?.data.v,
        }).toEqual({ sameGroup: true, sameLeaf1: true, sameLeaf2: true, groupSum: 7, leaf1: 5 });
    });

    const groupedColumns: ColDef[] = [
        { field: 'country', rowGroup: true, hide: true },
        { field: 'sales', aggFunc: 'sum', type: 'num' },
    ];
    const oldRows = [
        { country: 'UK', sales: 1, city: 'London' },
        { country: 'UK', sales: 2, city: 'Leeds' },
        { country: 'DE', sales: 4, city: 'Berlin' },
    ];
    const newRows = [
        { country: 'IE', sales: 5, city: 'Cork' },
        { country: 'FR', sales: 7, city: 'Paris' },
        { country: 'IE', sales: 11, city: 'Dublin' },
    ];

    /** Every displayed row, top to bottom: a group by its key and sum, a leaf by its values. */
    const displayedRows = (api: GridApi) => {
        const rows: unknown[] = [];
        for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
            const node = api.getDisplayedRowAtIndex(i);
            rows.push(
                node?.group
                    ? { group: node.key, sum: node.aggData?.sales }
                    : { country: node?.data.country, sales: node?.data.sales }
            );
        }
        return rows;
    };

    const salesWidth = (api: GridApi) => api.getColumn('sales')?.getActualWidth();
    const displayedIds = (api: GridApi) => api.getAllDisplayedColumns().map((column) => column.getColId());
    const forms: {
        form: string;
        update: GridOptions;
        observed: (api: GridApi) => unknown;
        expectedObserved: unknown;
    }[] = [
        {
            form: 'new columnDefs',
            update: { columnDefs: [...groupedColumns, { field: 'city' }] },
            observed: displayedIds,
            expectedObserved: ['ag-Grid-AutoColumn', 'sales', 'city'],
        },
        {
            form: 'new defaultColDef',
            update: { defaultColDef: { width: 120 } },
            observed: salesWidth,
            expectedObserved: 120,
        },
        {
            form: 'new columnTypes',
            update: { columnTypes: { num: { width: 90 } } },
            observed: salesWidth,
            expectedObserved: 90,
        },
    ];

    test.each(forms)(
        'rowData set with $form groups the new rows as a grid created with them does, with one model update',
        async ({ update, observed, expectedObserved }) => {
            const baseOptions: GridOptions = {
                columnDefs: groupedColumns,
                columnTypes: { num: {} },
                groupDefaultExpanded: -1,
            };

            const reference = gridsManager.createGrid('reference', {
                ...baseOptions,
                ...update,
                rowData: newRows,
            });
            await settle();
            const expectedRows = displayedRows(reference);
            gridsManager.reset();

            const api = gridsManager.createGrid('myGrid', { ...baseOptions, rowData: oldRows });
            await settle();
            const heard = hear(api, ['modelUpdated']);

            api.updateGridOptions({ ...update, rowData: newRows });
            await settle();

            expect({ observed: observed(api), rows: displayedRows(api), heard }).toEqual({
                observed: expectedObserved,
                rows: expectedRows,
                heard: ['modelUpdated'],
            });
            expect(expectedRows).toEqual([
                { group: 'IE', sum: 16 },
                { country: 'IE', sales: 5 },
                { country: 'IE', sales: 11 },
                { group: 'FR', sum: 7 },
                { country: 'FR', sales: 7 },
            ]);
        }
    );

    /** The displayed row ids after filter and sort, in order. */
    const rowIds = (api: GridApi) => {
        const ids: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => ids.push(node.data.id));
        return ids;
    };

    test('rowData set with columnDefs on a grid that already took rowData shows the new rows, loaded once', async () => {
        const api = gridsManager.createGrid('myGrid', {});
        await settle();
        api.setGridOption('rowData', [{ id: 'a1' }, { id: 'a2' }]);
        await settle();
        const heard = hear(api, ['rowDataUpdated', 'modelUpdated']);
        const readByRowDataUpdated: { count: number; ids: string[] }[] = [];
        api.addEventListener('rowDataUpdated', () =>
            readByRowDataUpdated.push({ count: api.getDisplayedRowCount(), ids: rowIds(api) })
        );

        api.updateGridOptions({
            columnDefs: [{ field: 'id' }],
            rowData: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }],
        });
        await settle();

        expect({ heard, readByRowDataUpdated, displayed: rowIds(api) }).toEqual({
            heard: ['rowDataUpdated', 'modelUpdated'],
            readByRowDataUpdated: [{ count: 3, ids: ['b1', 'b2', 'b3'] }],
            displayed: ['b1', 'b2', 'b3'],
        });
    });

    test('a grid created with rowData and no columnDefs shows no rows until its first columnDefs arrive, and then at the width another option gave', async () => {
        const rowData = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
        const api = gridsManager.createGrid('myGrid', { rowData });
        await settle();
        const heard = hear(api, ['rowDataUpdated', 'modelUpdated']);
        const displayedRowIds = () => {
            const ids: string[] = [];
            for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                ids.push(api.getDisplayedRowAtIndex(i)!.data.id);
            }
            return ids;
        };

        api.setGridOption('defaultColDef', { width: 120 });
        await settle();
        const afterDefaultColDef = { heard: heard.splice(0), displayed: displayedRowIds() };

        api.setGridOption('columnDefs', [{ field: 'id' }]);
        await settle();
        const afterColumnDefs = {
            heard: heard.splice(0),
            displayed: displayedRowIds(),
            columns: displayedIds(api),
            width: api.getColumn('id')?.getActualWidth(),
        };

        expect({ afterDefaultColDef, afterColumnDefs }).toEqual({
            afterDefaultColDef: { heard: [], displayed: [] },
            afterColumnDefs: {
                heard: ['rowDataUpdated', 'modelUpdated'],
                displayed: ['a', 'b', 'c'],
                columns: ['id'],
                width: 120,
            },
        });
    });

    test('the first columnDefs of a grid created with neither columnDefs nor rowData raise no model or pagination event, as when it is created with them; with rowData they raise one modelUpdated', async () => {
        const heardAfterColumnDefs = async (options: GridOptions, types: ('modelUpdated' | 'paginationChanged')[]) => {
            const api = gridsManager.createGrid(options.rowData ? 'withRowData' : 'withoutRowData', options);
            await settle();
            const heard: string[] = [];
            for (const type of types) {
                api.addEventListener(type, () => heard.push(type));
            }

            api.setGridOption('columnDefs', [{ field: 'a' }]);
            await settle();

            return { heard, columns: displayedIds(api) };
        };

        const withoutRowData = await heardAfterColumnDefs({}, ['modelUpdated', 'paginationChanged']);
        const withRowData = await heardAfterColumnDefs({ rowData: [{ a: 1 }] }, ['modelUpdated']);

        expect({ withoutRowData, withRowData }).toEqual({
            withoutRowData: { heard: [], columns: ['a'] },
            withRowData: { heard: ['modelUpdated'], columns: ['a'] },
        });
    });

    test('a data type matcher throwing while the new columnDefs are built throws to the caller, and the next update shows its columns and rowData', async () => {
        let armed = false;
        let matcherCalls = 0;
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'a' }],
            rowData: [{ a: 1 }],
            dataTypeDefinitions: {
                mine: {
                    baseDataType: 'text',
                    extendsDataType: 'text',
                    dataTypeMatcher: () => {
                        if (armed) {
                            ++matcherCalls;
                            throw new Error('matcher failed');
                        }
                        return false;
                    },
                },
            },
        });
        await settle();
        armed = true;

        expect(() =>
            api.updateGridOptions({
                columnDefs: [{ field: 'a' }, { colId: 'b', valueGetter: () => 1 }],
                rowData: [{ a: 2 }, { a: 3 }],
            })
        ).toThrow('matcher failed');
        armed = false;
        const matcherCallsBefore = matcherCalls;
        await settle();

        api.updateGridOptions({
            columnDefs: [{ field: 'a' }, { colId: 'b', valueGetter: () => 1 }],
            rowData: [{ a: 4 }, { a: 5 }, { a: 6 }],
        });
        await settle();

        const displayed: unknown[] = [];
        for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
            displayed.push(api.getDisplayedRowAtIndex(i)!.data.a);
        }
        expect({
            matcherRan: matcherCallsBefore > 0,
            columns: api.getAllDisplayedColumns().map((column) => column.getColId()),
            displayed,
            b: cellValues(api, 'b'),
        }).toEqual({
            matcherRan: true,
            columns: ['a', 'b'],
            displayed: [4, 5, 6],
            b: [1, 1, 1],
        });
    });

    test('a data type matcher throwing during a columnDefs update leaves the column groups open, and the next update keeps them', async () => {
        let armed = false;
        const columnDefs = (withB: boolean): (ColDef | ColGroupDef)[] => [
            { headerName: 'G', children: [{ field: 'a' }, { field: 'c', columnGroupShow: 'open' }] },
            { headerName: 'H', groupId: 'h', children: [{ field: 'd' }, { field: 'e', columnGroupShow: 'open' }] },
            ...(withB ? [{ field: 'b' }] : []),
        ];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: columnDefs(false),
            rowData: [{ a: 1 }],
            dataTypeDefinitions: {
                mine: {
                    baseDataType: 'text',
                    extendsDataType: 'text',
                    dataTypeMatcher: () => {
                        if (armed) {
                            throw new Error('matcher failed');
                        }
                        return false;
                    },
                },
            },
        });
        await settle();
        const groups = [api.getProvidedColumnGroup('0'), api.getProvidedColumnGroup('h')];
        api.setColumnGroupOpened('0', true);
        armed = true;

        expect(() => api.setGridOption('columnDefs', columnDefs(true))).toThrow('matcher failed');
        armed = false;
        api.setColumnGroupOpened('h', true);
        await settle();
        const afterFailure = displayedIds(api);
        api.setGridOption('columnDefs', columnDefs(true));
        await settle();

        expect({
            afterFailure,
            displayed: displayedIds(api),
            kept: [api.getProvidedColumnGroup('0'), api.getProvidedColumnGroup('h')].map(
                (group, i) => group === groups[i]
            ),
            open: api.getColumnGroupState().map(({ groupId, open }) => `${groupId} ${open}`),
        }).toEqual({
            afterFailure: ['a', 'c', 'd', 'e'],
            displayed: ['a', 'c', 'd', 'e', 'b'],
            kept: [true, true],
            open: ['0 true', 'h true', '1 false'],
        });
    });

    describe('grouped rows', () => {
        const reversed = (a: string, b: string) => b.localeCompare(a);

        const treeColumns = (): ColDef[] => [
            { field: 'a', rowGroup: true, hide: true },
            { field: 'b', rowGroup: true, hide: true },
            { field: 'v' },
        ];
        const treeRows = (changedValue: number) =>
            ['X', 'Y', 'Z'].flatMap((a) =>
                ['p', 'q'].map((b) => ({ id: `${a}-${b}`, a, b, v: a === 'X' && b === 'p' ? changedValue : 1 }))
            );
        const treeOptions = (): GridOptions => ({
            columnDefs: treeColumns(),
            groupDisplayType: 'singleColumn',
            groupDefaultExpanded: -1,
            getRowId: (params) => params.data.id,
        });

        test('rowData and autoGroupColumnDef changed in one call order every level by the new comparator, as a grid created with them', async () => {
            const newAutoColumn = { sort: 'asc' as const, comparator: reversed };
            const reference = gridsManager.createGrid('reference', {
                ...treeOptions(),
                autoGroupColumnDef: newAutoColumn,
                rowData: treeRows(2),
            });
            await settle();
            const expectedTree = displayedTree(reference);
            gridsManager.reset();

            // an immutable update touching one row: every other row keeps its data object
            const rows = treeRows(1);
            const api = gridsManager.createGrid('myGrid', {
                ...treeOptions(),
                autoGroupColumnDef: { sort: 'asc' },
                rowData: rows,
            });
            await settle();
            expect(displayedTree(api)).toEqual([
                '0 X',
                '1 p',
                '2 X-p',
                '1 q',
                '2 X-q',
                '0 Y',
                '1 p',
                '2 Y-p',
                '1 q',
                '2 Y-q',
                '0 Z',
                '1 p',
                '2 Z-p',
                '1 q',
                '2 Z-q',
            ]);

            api.updateGridOptions({
                rowData: rows.map((row) => (row.id === 'X-p' ? { ...row, v: 2 } : row)),
                autoGroupColumnDef: newAutoColumn,
            });
            await settle();

            expect(displayedTree(api)).toEqual(expectedTree);
            expect(expectedTree).toEqual([
                '0 Z',
                '1 q',
                '2 Z-q',
                '1 p',
                '2 Z-p',
                '0 Y',
                '1 q',
                '2 Y-q',
                '1 p',
                '2 Y-p',
                '0 X',
                '1 q',
                '2 X-q',
                '1 p',
                '2 X-p',
            ]);
        });

        describe('two transactions on one new row inside a column update', () => {
            const rowN = (a: string) => ({ id: 'n', a, v: 9 });
            const createGrid = (second: 'remove' | 'move to Z') => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [{ field: 'a', rowGroup: true, hide: true }, { field: 'v' }],
                    groupDefaultExpanded: -1,
                    getRowId: (params) => params.data.id,
                    rowData: [
                        { id: '1', a: 'X', v: 1 },
                        { id: '2', a: 'X', v: 2 },
                    ],
                });
                let ran = 0;
                api.getColumn('v')!.addEventListener('visibleChanged', () => {
                    ++ran;
                    api.applyTransaction({ add: [rowN('Y')] });
                    api.applyTransaction(second === 'remove' ? { remove: [{ id: 'n' }] } : { update: [rowN('Z')] });
                });
                return { api, ran: () => ran };
            };

            test('an add then a remove leave the row nowhere', async () => {
                const { api, ran } = createGrid('remove');
                await settle();
                expect(displayedTree(api)).toEqual(['0 X', '1 1', '1 2']);

                api.setColumnsVisible(['v'], false);
                await settle();

                expect({
                    ran: ran(),
                    vVisible: api.getColumn('v')!.isVisible(),
                    n: api.getRowNode('n')?.id,
                    groupY: api.getRowNode('row-group-a-Y')?.id,
                    displayed: displayedTree(api),
                }).toEqual({
                    ran: 1,
                    vVisible: false,
                    n: undefined,
                    groupY: undefined,
                    displayed: ['0 X', '1 1', '1 2'],
                });
            });

            test('an add then an update moving it to another group leave it once, under that group', async () => {
                const { api, ran } = createGrid('move to Z');
                await settle();

                api.setColumnsVisible(['v'], false);
                await settle();

                expect({
                    ran: ran(),
                    vVisible: api.getColumn('v')!.isVisible(),
                    groupY: api.getRowNode('row-group-a-Y')?.id,
                    childrenOfZ: api.getRowNode('row-group-a-Z')?.childrenAfterGroup?.map((node) => node.data.id),
                    displayed: displayedTree(api),
                }).toEqual({
                    ran: 1,
                    vVisible: false,
                    groupY: undefined,
                    childrenOfZ: ['n'],
                    displayed: ['0 X', '1 1', '1 2', '0 Z', '1 n'],
                });
            });
        });
    });
});

describe('an equal columnDefs update on columns whose cell data type is inferred from the rows', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    const equalDefs = (): ColDef[] => [{ field: 'v' }];
    const typeOf = (api: GridApi, colId = 'v') => api.getColumn(colId)!.getColDef().cellDataType;

    test('rows of another type set earlier give the column that type when the equal definitions are set again', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: equalDefs(), rowData: [{ v: 1 }] });
        await settle();
        // an equal update first, so the change below meets a column holding the definition it was merged from
        api.setGridOption('columnDefs', equalDefs());
        expect(typeOf(api)).toBe('number');

        api.setGridOption('rowData', [{ v: 'text now' }]);
        await settle();
        expect(typeOf(api)).toBe('number');

        api.setGridOption('columnDefs', equalDefs());
        await settle();

        expect(typeOf(api)).toBe('text');
    });

    test('a column whose values were all null is typed when the equal definitions are set again after a transaction added values', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: equalDefs(),
            rowData: [{ id: 'n1', v: null }],
            getRowId: (params) => params.data.id,
        });
        await settle();
        // an equal update first, so the change below meets a column holding the definition it was merged from
        api.setGridOption('columnDefs', equalDefs());
        expect(typeOf(api)).not.toBe('number');

        api.applyTransaction({ add: [{ id: 'n2', v: 5 }] });
        await settle();
        expect(typeOf(api)).not.toBe('number');

        api.setGridOption('columnDefs', equalDefs());
        await settle();

        expect(typeOf(api)).toBe('number');
    });

    test('a transaction changing the type of the first row re-types the column when the equal definitions are set again', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: equalDefs(),
            rowData: [
                { id: 'r1', v: 1 },
                { id: 'r2', v: 2 },
            ],
            getRowId: (params) => params.data.id,
        });
        await settle();
        // an equal update first, so the change below meets a column holding the definition it was merged from
        api.setGridOption('columnDefs', equalDefs());
        expect(typeOf(api)).toBe('number');

        api.applyTransaction({ update: [{ id: 'r1', v: 'one' }] });
        await settle();
        expect(typeOf(api)).toBe('number');

        api.setGridOption('columnDefs', equalDefs());
        await settle();

        expect(typeOf(api)).toBe('text');
    });

    test('a row object mutated in place, with the same rowData, re-types the column when the equal definitions are set again', async () => {
        const rowData: any[] = [{ v: 1 }];
        const api = gridsManager.createGrid('myGrid', { columnDefs: equalDefs(), rowData });
        await settle();
        // an equal update first, so the change below meets a column holding the definition it was merged from
        api.setGridOption('columnDefs', equalDefs());
        expect(typeOf(api)).toBe('number');

        rowData[0].v = 'now text';
        api.setGridOption('columnDefs', equalDefs());
        await settle();

        expect(typeOf(api)).toBe('text');
    });

    test('a data type matcher reading outside state re-types the column on an equal update, and is called once per inferred column on each', async () => {
        let matching = false;
        let calls = 0;
        const defs = (): ColDef[] => [{ field: 'v' }, { field: 'w' }];
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: defs(),
            rowData: [{ v: 'a', w: 'b' }],
            dataTypeDefinitions: {
                mine: {
                    baseDataType: 'text',
                    extendsDataType: 'text',
                    dataTypeMatcher: (value) => {
                        ++calls;
                        return matching && typeof value === 'string';
                    },
                },
            },
        });
        await settle();
        expect([typeOf(api, 'v'), typeOf(api, 'w')]).toEqual(['text', 'text']);

        calls = 0;
        api.setGridOption('columnDefs', defs());
        await settle();
        const callsWhileNotMatching = calls;
        expect([typeOf(api, 'v'), typeOf(api, 'w')]).toEqual(['text', 'text']);

        matching = true;
        calls = 0;
        api.setGridOption('columnDefs', defs());
        await settle();

        expect({
            callsWhileNotMatching,
            callsWhileMatching: calls,
            types: [typeOf(api, 'v'), typeOf(api, 'w')],
        }).toEqual({ callsWhileNotMatching: 2, callsWhileMatching: 2, types: ['mine', 'mine'] });
    });

    test('a column created with no rows stays waiting for them through an equal update, is typed when the rows arrive, and keeps that type through another', async () => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: equalDefs() });
        await settle();
        expect(typeOf(api)).not.toBe('number');

        api.setGridOption('columnDefs', equalDefs());
        await settle();
        expect(typeOf(api)).not.toBe('number');

        api.setGridOption('rowData', [{ v: 1 }]);
        await settle();
        expect(typeOf(api)).toBe('number');

        api.setGridOption('columnDefs', equalDefs());
        await settle();
        expect(typeOf(api)).toBe('number');
    });
});
