import { GridColumns, GridRows, TestGridsManager, asyncSetTimeout, getRowsSnapshot } from 'ag-test-utils';
import { test } from 'vitest';

import { ClientSideRowModelModule } from 'ag-grid-community';
import type { GridOptions } from 'ag-grid-community';
import { RowGroupingModule, TreeDataModule } from 'ag-grid-enterprise';

describe('ag-grid grouping treeData is reactive', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, TreeDataModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('ag-grid grouping treeData is reactive', async () => {
        const rowData = [
            { orgHierarchy: ['A'], g: 0, v: 0 },
            { orgHierarchy: ['A', 'B', 'C'], g: 1, v: 1 },
            { orgHierarchy: ['D', 'E'], g: 0, v: 2 },
        ];

        const getDataPath = (data: any) => data.orgHierarchy;

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'groupType',
                    valueGetter: (params) => (params.data ? 'Provided' : 'Filler'),
                },
                { field: 'g', rowGroup: true },
                { field: 'v' },
            ],
            autoGroupColumnDef: {
                headerName: 'group column',
                valueGetter: (params) => {
                    return 'X-' + params.node?.id;
                },
            },
            treeData: false,
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getDataPath,
        };

        const api = gridsManager.createGrid('myGrid', gridOptions);

        for (let repeat = 0; repeat < 2; repeat++) {
            api.setGridOption('treeData', false);

            let gridRows = new GridRows(api, 'data 1 ' + repeat);
            await gridRows.check(`
                ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn:"X-ROOT_NODE_ID" groupType:"Filler"
                ├─┬ LEAF_GROUP id:row-group-g-0 ag-Grid-AutoColumn:0 groupType:"Filler"
                │ ├── LEAF id:0 ag-Grid-AutoColumn:"X-0" groupType:"Provided" g:0 v:0
                │ └── LEAF id:2 ag-Grid-AutoColumn:"X-2" groupType:"Provided" g:0 v:2
                └─┬ LEAF_GROUP id:row-group-g-1 ag-Grid-AutoColumn:1 groupType:"Filler"
                · └── LEAF id:1 ag-Grid-AutoColumn:"X-1" groupType:"Provided" g:1 v:1
            `);

            const groupRows = gridRows.rowNodes;
            expect(groupRows.length).toBe(5);

            expect(groupRows[0].data).toEqual(undefined);
            expect(groupRows[1].data).toEqual(rowData[0]);
            expect(groupRows[2].data).toEqual(rowData[2]);
            expect(groupRows[3].data).toEqual(undefined);
            expect(groupRows[4].data).toEqual(rowData[1]);

            // Switch to treeData

            api.setGridOption('treeData', true);

            gridRows = new GridRows(api, 'data 2 ' + repeat);
            await gridRows.check(`
                ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn:"X-ROOT_NODE_ID" groupType:"Filler"
                ├─┬ A GROUP id:0 ag-Grid-AutoColumn:"X-0" groupType:"Provided" g:0 v:0
                │ └─┬ B filler id:row-group-0-A-1-B ag-Grid-AutoColumn:"X-row-group-0-A-1-B" groupType:"Filler"
                │ · └── C LEAF id:1 ag-Grid-AutoColumn:"X-1" groupType:"Provided" g:1 v:1
                └─┬ D filler id:row-group-0-D ag-Grid-AutoColumn:"X-row-group-0-D" groupType:"Filler"
                · └── E LEAF id:2 ag-Grid-AutoColumn:"X-2" groupType:"Provided" g:0 v:2
            `);

            const treeRows = gridRows.rowNodes;
            const treeSnapshot = getRowsSnapshot(treeRows);
            expect(treeRows.length).toBe(5);

            expect(treeRows[0].data).toEqual(rowData[0]);
            expect(treeRows[1].data).toEqual(undefined);
            expect(treeRows[2].data).toEqual(rowData[1]);
            expect(treeRows[3].data).toEqual(undefined);
            expect(treeRows[4].data).toEqual(rowData[2]);

            const expectedTreeSnapshot = [
                {
                    allChildrenCount: 2,
                    allLeafChildren: ['C'],
                    childrenAfterFilter: ['B'],
                    childrenAfterGroup: ['B'],
                    childrenAfterSort: ['B'],
                    detail: undefined,
                    displayed: true,
                    expanded: true,
                    footer: undefined,
                    group: true,
                    groupData: { 'ag-Grid-AutoColumn': 'A' },
                    id: '0',
                    key: 'A',
                    leafGroup: undefined,
                    level: 0,
                    master: false,
                    parentKey: null,
                    rowGroupIndex: undefined,
                    rowPinned: undefined,
                    selectable: true,
                    siblingKey: undefined,
                    uiLevel: 0,
                    rowIndex: 0,
                },
                {
                    allChildrenCount: 1,
                    allLeafChildren: ['C'],
                    childrenAfterFilter: ['C'],
                    childrenAfterGroup: ['C'],
                    childrenAfterSort: ['C'],
                    detail: undefined,
                    displayed: true,
                    expanded: true,
                    footer: undefined,
                    group: true,
                    groupData: { 'ag-Grid-AutoColumn': 'B' },
                    id: 'row-group-0-A-1-B',
                    key: 'B',
                    leafGroup: false,
                    level: 1,
                    master: false,
                    parentKey: 'A',
                    rowGroupIndex: null,
                    rowPinned: undefined,
                    selectable: true,
                    siblingKey: undefined,
                    uiLevel: 1,
                    rowIndex: 1,
                },
                {
                    allChildrenCount: null,
                    allLeafChildren: null,
                    childrenAfterFilter: null,
                    childrenAfterGroup: null,
                    childrenAfterSort: null,
                    detail: undefined,
                    displayed: true,
                    expanded: false,
                    footer: undefined,
                    group: false,
                    groupData: { 'ag-Grid-AutoColumn': 'C' },
                    id: '1',
                    key: 'C',
                    leafGroup: undefined,
                    level: 2,
                    master: false,
                    parentKey: 'B',
                    rowGroupIndex: undefined,
                    rowPinned: undefined,
                    selectable: true,
                    siblingKey: undefined,
                    uiLevel: 2,
                    rowIndex: 2,
                },
                {
                    allChildrenCount: 1,
                    allLeafChildren: ['E'],
                    childrenAfterFilter: ['E'],
                    childrenAfterGroup: ['E'],
                    childrenAfterSort: ['E'],
                    detail: undefined,
                    displayed: true,
                    expanded: true,
                    footer: undefined,
                    group: true,
                    groupData: { 'ag-Grid-AutoColumn': 'D' },
                    id: 'row-group-0-D',
                    key: 'D',
                    leafGroup: false,
                    level: 0,
                    master: false,
                    parentKey: null,
                    rowGroupIndex: null,
                    rowPinned: undefined,
                    selectable: true,
                    siblingKey: undefined,
                    uiLevel: 0,
                    rowIndex: 3,
                },
                {
                    allChildrenCount: null,
                    allLeafChildren: null,
                    childrenAfterFilter: null,
                    childrenAfterGroup: null,
                    childrenAfterSort: null,
                    detail: undefined,
                    displayed: true,
                    expanded: false,
                    footer: undefined,
                    group: false,
                    groupData: { 'ag-Grid-AutoColumn': 'E' },
                    id: '2',
                    key: 'E',
                    leafGroup: undefined,
                    level: 1,
                    master: false,
                    parentKey: 'D',
                    rowGroupIndex: undefined,
                    rowPinned: undefined,
                    selectable: true,
                    siblingKey: undefined,
                    uiLevel: 1,
                    rowIndex: 4,
                },
            ];

            expect(treeSnapshot).toMatchObject(expectedTreeSnapshot);
        }

        await new GridColumns(api, 'columns').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "group column" width:200
            ├── groupType "Group Type" width:200
            ├── g "G" width:200 rowGroup
            └── v "V" width:200
        `);
    });

    describe('sorted by the auto group column values', () => {
        const rowData = [
            { id: 'a', path: ['B'], v: 1 },
            { id: 'b', path: ['B', 'x'], v: 5 },
            { id: 'c', path: ['A'], v: 9 },
            { id: 'd', path: ['A', 'y'], v: 2 },
        ];

        const createOptions = (treeData: boolean): GridOptions => ({
            columnDefs: [{ field: 'v', aggFunc: 'sum' }],
            autoGroupColumnDef: { sort: 'desc', valueGetter: (p) => p.data?.v },
            treeData,
            animateRows: false,
            groupDefaultExpanded: -1,
            rowData,
            getRowId: (p) => p.data.id,
            getDataPath: (d) => d.path,
        });

        const displayedIds = (api: ReturnType<TestGridsManager['createGrid']>) => {
            const ids: (string | undefined)[] = [];
            for (let i = 0; i < api.getDisplayedRowCount(); ++i) {
                ids.push(api.getDisplayedRowAtIndex(i)?.id);
            }
            return ids;
        };

        test('turning tree data on sorts by the auto group column as a grid created with tree data', () => {
            const api = gridsManager.createGrid('treeOn', createOptions(false));
            expect(displayedIds(api)).toEqual(['a', 'b', 'c', 'd']);

            api.setGridOption('treeData', true);

            const ids = displayedIds(api);
            expect(ids).toEqual(['c', 'd', 'a', 'b']);
            expect(
                ids.map((id) => api.getCellValue({ rowNode: api.getRowNode(id!)!, colKey: 'ag-Grid-AutoColumn' }))
            ).toEqual([9, 2, 1, 5]);
        });

        test('turning tree data off shows the rows in data order, as a grid created without tree data', () => {
            const api = gridsManager.createGrid('treeOff', createOptions(true));
            expect(displayedIds(api)).toEqual(['c', 'd', 'a', 'b']);

            api.setGridOption('treeData', false);

            expect(displayedIds(api)).toEqual(['a', 'b', 'c', 'd']);
        });
    });

    test.skip('toggling treeData regroups the rows it holds, each row node kept, with no rowDataUpdated', async () => {
        let rowDataUpdated = 0;
        const api = gridsManager.createGrid('toggled', {
            columnDefs: [{ field: 'g', rowGroup: true }],
            treeData: true,
            groupDefaultExpanded: -1,
            rowData: [
                { id: 'a', path: ['A'], g: 0 },
                { id: 'b', path: ['A', 'B'], g: 1 },
            ],
            getDataPath: (data) => data.path,
            getRowId: (params) => params.data.id,
            onRowDataUpdated: () => ++rowDataUpdated,
        });
        await asyncSetTimeout(0);
        const nodeB = api.getRowNode('b');
        const shown = () => {
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) =>
                keys.push(node.group && !node.data ? 'G:' + node.key : node.id!)
            );
            return keys;
        };
        const counted = rowDataUpdated;

        api.setGridOption('treeData', false);
        await asyncSetTimeout(0);
        const grouped = shown();
        api.setGridOption('treeData', true);
        await asyncSetTimeout(0);
        const tree = shown();
        const kept = api.getRowNode('b') === nodeB;
        const toggled = rowDataUpdated - counted;
        // the same listener sees a load
        api.setGridOption('rowData', [{ id: 'a', path: ['A'], g: 0 }]);
        await asyncSetTimeout(0);

        expect({ grouped, tree, kept, toggled, loaded: rowDataUpdated - counted }).toEqual({
            grouped: ['G:0', 'a', 'G:1', 'b'],
            tree: ['a', 'b'],
            kept: true,
            toggled: 0,
            loaded: 1,
        });
    });
});
