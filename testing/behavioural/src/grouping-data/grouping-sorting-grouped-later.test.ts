import { waitFor } from '@testing-library/dom';
import { DragEventDispatcher, TestGridsManager } from 'ag-test-utils';

import type { GridApi, IRowNode } from 'ag-grid-community';
import { ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';

describe('a column grouped while its group column is sorted takes the group column sort', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, RowGroupingPanelModule],
    });
    afterEach(() => gridsManager.reset());

    const rowData = [
        { country: 'B', year: 1, athlete: 'p' },
        { country: 'A', year: 2, athlete: 'q' },
        { country: 'C', year: 1, athlete: 'r' },
        { country: 'A', year: 1, athlete: 's' },
        { country: 'B', year: 2, athlete: 't' },
    ];

    const groupPaths = (api: GridApi): string[] => {
        const paths: string[] = [];
        api.forEachNodeAfterFilterAndSort((node: IRowNode) => {
            if (node.group) {
                const keys: string[] = [];
                for (let n: IRowNode | null = node; n && n.level >= 0; n = n.parent) {
                    keys.unshift(String(n.key));
                }
                paths.push(keys.join('/'));
            }
        });
        return paths;
    };

    const createGrid = async () => {
        const events: string[] = [];
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'year', enableRowGroup: true },
                { field: 'athlete' },
            ],
            autoGroupColumnDef: { sort: 'desc' },
            rowGroupPanelShow: 'always',
            groupDefaultExpanded: -1,
            animateRows: false,
            rowData,
            onSortChanged: (e) => events.push(e.source + ':' + (e.columns ?? []).some((c) => c.getColId() === 'year')),
        });
        expect(groupPaths(api)).toEqual(['C', 'B', 'A']);
        events.length = 0;
        return { api, events };
    };

    test('by setRowGroupColumns', async () => {
        const { api, events } = await createGrid();

        api.setRowGroupColumns(['country', 'year']);

        expect(api.getColumn('year')!.getSort()).toBe('desc');
        expect(groupPaths(api)).toEqual(['C', 'C/1', 'B', 'B/2', 'B/1', 'A', 'A/2', 'A/1']);
        // grid events are delivered after the call returns
        await waitFor(() => expect(events).toEqual(['api:true']));
    });

    test('by dragging the column into the row group panel', async () => {
        const { api, events } = await createGrid();
        const root = getGridElement(api)!;
        const source = root.querySelector<HTMLElement>('.ag-header-cell[col-id="year"]')!;
        const target = root.querySelector<HTMLElement>('.ag-column-drop-horizontal-rowgroup')!;
        // happy-dom has no layout to resolve the drop target
        const sourceRect = new DOMRect(10, 10, 24, 24);
        const targetRect = new DOMRect(100, 100, 240, 80);
        source.getBoundingClientRect = () => sourceRect;
        target.getBoundingClientRect = () => targetRect;
        const dispatcher = new DragEventDispatcher('mouse', null, false);
        try {
            await dispatcher.startDrag(source, sourceRect.left + 2, sourceRect.top + 2);
            await dispatcher.movePointer(target, targetRect.left + 10, targetRect.top + 10);
            await dispatcher.finishDrag(target);
        } finally {
            dispatcher.reset();
        }
        await waitFor(() => expect(api.getRowGroupColumns().map((c) => c.getColId())).toEqual(['year', 'country']));

        expect(api.getColumn('year')!.getSort()).toBe('desc');
        expect(groupPaths(api)).toEqual(['2', '2/B', '2/A', '1', '1/C', '1/B', '1/A']);
        await waitFor(() => expect(events).toEqual(['toolPanelUi:true']));
    });
});

describe('grouped later by the API with autoGroupColumnDef.initialSort', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });
    afterEach(() => gridsManager.reset());

    const groupKeys = (api: GridApi): string[] => {
        const keys: string[] = [];
        api.forEachNodeAfterFilterAndSort((node: IRowNode) => {
            if (node.group) {
                keys.push(String(node.key));
            }
        });
        return keys;
    };

    test('the group column is sorted by initialSort each time grouping creates it', async () => {
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'country', enableRowGroup: true }, { field: 'athlete' }],
            autoGroupColumnDef: { initialSort: 'desc' },
            animateRows: false,
            rowData: [
                { country: 'B', athlete: 'p' },
                { country: 'A', athlete: 'q' },
                { country: 'C', athlete: 'r' },
            ],
        });
        const sorted = () => ({
            groups: groupKeys(api),
            sorts: api
                .getColumnState()
                .filter((state) => state.sort != null)
                .map((state) => `${state.colId}:${state.sort}`),
        });

        api.setRowGroupColumns(['country']);
        const first = sorted();
        api.setRowGroupColumns([]);
        api.applyColumnState({ defaultState: { sort: null } });
        api.setRowGroupColumns(['country']);

        expect({ first, again: sorted() }).toEqual({
            first: { groups: ['C', 'B', 'A'], sorts: ['ag-Grid-AutoColumn:desc', 'country:desc'] },
            again: { groups: ['C', 'B', 'A'], sorts: ['ag-Grid-AutoColumn:desc', 'country:desc'] },
        });
    });
});
