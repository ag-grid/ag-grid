import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

describe('row animation when the rows stop being grouped', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });

    afterEach(() => gridsManager.reset());

    const rowIdsInDom = (api: GridApi) =>
        Array.from(getGridElement(api)!.querySelectorAll('.ag-row'), (row) => row.getAttribute('row-id'));

    test('removing the last row group column takes the group rows off the screen at once, with row animation on', async () => {
        const api = gridsManager.createGrid('grid', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }],
            groupDefaultExpanded: -1,
            // `ensureDomOrder` switches row animation off, and the test grids default it on
            animateRows: true,
            ensureDomOrder: false,
            getRowId: ({ data }) => data.id,
            rowData: [
                { id: '1', country: 'A', athlete: 'x' },
                { id: '2', country: 'B', athlete: 'y' },
            ],
        });
        await asyncSetTimeout(0);
        expect(rowIdsInDom(api)).toEqual(['row-group-country-A', '1', 'row-group-country-B', '2']);

        api.applyColumnState({ state: [{ colId: 'country', rowGroup: false }] });

        expect(rowIdsInDom(api)).toEqual(['1', '2']);
    });
});
