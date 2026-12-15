import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

describe('Setting rowData that changes no row', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('a later onGroupExpandedOrCollapsed still refreshes the rows', async () => {
        const rowData = [
            { id: '1', country: 'Ireland', name: 'Alice' },
            { id: '2', country: 'Ireland', name: 'Bob' },
        ];
        const api = await gridsManager.createGridAndWait('G', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'name' }],
            rowData,
            getRowId: ({ data }) => data.id,
        });
        expect(api.getDisplayedRowCount()).toBe(1);

        // the same row objects in a new array: the load changes no row, so asks no refresh
        api.setGridOption('rowData', [...rowData]);

        api.getDisplayedRowAtIndex(0)!.expanded = true;
        api.onGroupExpandedOrCollapsed();

        await waitFor(() => expect(api.getDisplayedRowCount()).toBe(3));
    });
});
