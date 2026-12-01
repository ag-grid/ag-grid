import { getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager } from 'ag-test-utils';

import type { IServerSideGetRowsRequest } from 'ag-grid-community';
import { RowGroupingModule, RowGroupingPanelModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

import { open } from './dropZoneMoveMenuHarness';

describe('drop zone chip menu with the Server-Side Row Model', () => {
    const grids = new TestGridsManager({
        modules: [ServerSideRowModelModule, RowGroupingModule, RowGroupingPanelModule],
    });
    afterEach(() => {
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        grids.reset();
    });

    test('sort and move items request rows with the new sort model and group order', async () => {
        const requests: IServerSideGetRowsRequest[] = [];
        const api = await grids.createGrid('grid', {
            columnDefs: ['a', 'b', 'c'].map((field) => ({ field, rowGroup: true, enableRowGroup: true })),
            rowModelType: 'serverSide',
            rowGroupPanelShow: 'always',
            serverSideDatasource: {
                getRows: (params) => {
                    requests.push(params.request);
                    params.success({ rowData: [{ a: 'x', b: 'y', c: 'z' }], rowCount: 1 });
                },
            },
        });
        await waitFor(() => expect(requests).toHaveLength(1));

        const menu = await open(api, 'rowGroup', true, 'A');
        await userEvent.click(getByRole(menu, 'menuitem', { name: 'Sort Descending' }));
        await waitFor(() => expect(requests).toHaveLength(2));
        // The coupled group column carries the sort of its source column, which ranks just before it.
        expect(requests[1].sortModel).toEqual([
            { colId: 'a', sort: 'desc', type: 'default' },
            { colId: 'ag-Grid-AutoColumn', sort: 'desc', type: 'default' },
        ]);

        const moveMenu = await open(api, 'rowGroup', true, 'A');
        await userEvent.click(getByRole(moveMenu, 'menuitem', { name: 'Move Right' }));
        await waitFor(() => expect(requests).toHaveLength(3));
        expect(requests[2].rowGroupCols.map(({ id }) => id)).toEqual(['b', 'a', 'c']);
    });
});
