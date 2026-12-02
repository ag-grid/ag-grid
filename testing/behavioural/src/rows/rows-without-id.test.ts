import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ICellRendererComp, ICellRendererParams, IServerSideGetRowsParams } from 'ag-grid-community';
import { GridStateModule, RenderApiModule, RowApiModule } from 'ag-grid-community';
import { RowGroupingModule, ServerSideRowModelApiModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

class RowIndexLoadingRenderer implements ICellRendererComp {
    public rowIndex: number | null = null;
    private readonly eGui = document.createElement('span');

    public init(params: ICellRendererParams): void {
        this.rowIndex = params.node.rowIndex;
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public refresh(): boolean {
        return false;
    }
}

describe('rows with no id, while loading', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ServerSideRowModelModule,
            ServerSideRowModelApiModule,
            RowGroupingModule,
            RenderApiModule,
            RowApiModule,
            GridStateModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a render API call given one loading row acts on that row alone', async () => {
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'a' }],
            rowModelType: 'serverSide',
            serverSideInitialRowCount: 3,
            loadingCellRenderer: RowIndexLoadingRenderer,
            serverSideDatasource: { getRows: () => {} },
        });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
        const renderedRowIndexes = (rows: Parameters<typeof api.getCellRendererInstances>[0]) =>
            api
                .getCellRendererInstances(rows)
                .map((renderer) => (renderer instanceof RowIndexLoadingRenderer ? renderer.rowIndex : null))
                .sort();
        await waitFor(() => expect(renderedRowIndexes(undefined)).toEqual([0, 1, 2]));

        const loadingRow = api.getDisplayedRowAtIndex(1);
        expect(renderedRowIndexes({ rowNodes: loadingRow ? [loadingRow] : [] })).toEqual([1]);
    });

    test('expanding a loading group row records no expansion state, a loaded one records its id', async () => {
        const requests: IServerSideGetRowsParams[] = [];
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'athlete' }],
            rowModelType: 'serverSide',
            serverSideInitialRowCount: 2,
            serverSideDatasource: { getRows: (params) => requests.push(params) },
        });
        await waitFor(() => expect(requests.length).toBe(1));
        const loadingGroup = api.getDisplayedRowAtIndex(0)!;
        expect({ group: loadingGroup.group, id: loadingGroup.id }).toEqual({ group: true, id: undefined });

        api.setRowNodeExpanded(loadingGroup, true);
        await asyncSetTimeout(0);
        expect(api.getState().rowGroupExpansion).toEqual({ expandedRowGroupIds: [], collapsedRowGroupIds: [] });

        requests[0].success({ rowData: [{ country: 'Italy' }, { country: 'Spain' }], rowCount: 2 });
        await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.key).toBe('Italy'));
        const loadedGroup = api.getDisplayedRowAtIndex(0)!;
        api.setRowNodeExpanded(loadedGroup, true);
        await asyncSetTimeout(0);
        expect(api.getState().rowGroupExpansion).toEqual({
            expandedRowGroupIds: [loadedGroup.id],
            collapsedRowGroupIds: [],
        });
    });
});
