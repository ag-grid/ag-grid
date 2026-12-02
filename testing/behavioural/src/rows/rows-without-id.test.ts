import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout, getGridHTMLElement } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';

import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import {
    GridStateModule,
    InfiniteRowModelModule,
    RenderApiModule,
    RowApiModule,
    ScrollApiModule,
} from 'ag-grid-community';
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
            InfiniteRowModelModule,
            ServerSideRowModelModule,
            ServerSideRowModelApiModule,
            RowGroupingModule,
            RenderApiModule,
            RowApiModule,
            GridStateModule,
            ScrollApiModule,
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

    test('expanding a loading group row records no expansion state', async () => {
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'country', rowGroup: true }, { field: 'athlete' }],
            rowModelType: 'serverSide',
            serverSideInitialRowCount: 2,
            serverSideDatasource: { getRows: () => {} },
        });
        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(2));
        const loadingGroup = api.getDisplayedRowAtIndex(0);
        expect({ group: loadingGroup?.group, id: loadingGroup?.id }).toEqual({ group: true, id: undefined });

        api.setRowNodeExpanded(loadingGroup!, true);
        await asyncSetTimeout(0);
        expect(api.getState().rowGroupExpansion).toEqual({ expandedRowGroupIds: [], collapsedRowGroupIds: [] });
    });

    test('a focused loading row stays rendered when scrolled out of view', async () => {
        const useRealOffsetDimensions = mockGridLayout.useRealOffsetDimensions;
        mockGridLayout.useRealOffsetDimensions = true;
        try {
            const api = gridsManager.createGrid('g', {
                columnDefs: [{ field: 'a' }],
                rowModelType: 'infinite',
                cacheBlockSize: 10,
                infiniteInitialRowCount: 200,
                rowBuffer: 0,
                rowHeight: 20,
                suppressRowVirtualisation: false,
                datasource: { getRows: () => {} },
            });
            await waitFor(() => expect(api.getDisplayedRowCount()).toBe(200));
            const loadingRow = api.getDisplayedRowAtIndex(0);
            api.setFocusedCell(0, 'a');
            api.ensureIndexVisible(150, 'top');
            await asyncSetTimeout(0);

            const rendered = api.getRenderedNodes();
            expect({
                focused: rendered.includes(loadingRow!),
                next: rendered.includes(api.getDisplayedRowAtIndex(1)!),
            }).toEqual({
                focused: true,
                next: false,
            });
            expect(getGridHTMLElement(api)!.querySelectorAll('.ag-row[row-index="0"]').length).toBe(1);
        } finally {
            mockGridLayout.useRealOffsetDimensions = useRealOffsetDimensions;
        }
    });
});
