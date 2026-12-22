import { TestGridsManager } from 'ag-test-utils';

import type { GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    RowApiModule,
    ValueCacheModule,
} from 'ag-grid-community';

/**
 * Issue: with `valueCache` enabled, a transaction that both updates a displayed row's data and adds a row leaves the
 * updated row with a cached `valueGetter` result computed before the new row was added. A getter that depends on
 * other rows (here, the number of rows) therefore keeps a wrong value after the update has finished.
 *
 * Setup: client-side row model, `ValueCacheModule`, `valueCache: true`, `getRowId`, and a `valueGetter` that counts
 * the rows with `api.forEachNode`. Rows 'a' and 'b' are displayed. `applyTransaction` updates row 'b' with a new data
 * object and adds row 'c' in the same call; then the cell value for row 'b' is read.
 *
 * Expected: the Value Cache docs say the whole cache is invalidated on any data change because "a Value Getter is a
 * function where you can take data from anywhere in the grid". Once the transaction has been applied the value should
 * be 3, as it is with `valueCache` off.
 *
 * Actual: the value is 2, the row count part-way through the transaction, and it stays cached.
 *
 * Reported on: not reported; found by area review.
 *
 * Source: found by an area review of Value getters and the value cache for AG-18665.
 */
describe('Value cache keeps a value computed part-way through a data update', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ClientSideRowModelApiModule, ValueCacheModule, RowApiModule],
    });

    afterEach(() => gridsManager.reset());

    const ALPHA = { id: 'a', name: 'Alpha' };
    const BRAVO = { id: 'b', name: 'Bravo' };
    const BRAVO2 = { id: 'b', name: 'Bravo2' };
    const CHARLIE = { id: 'c', name: 'Charlie' };

    const gridOptions: GridOptions = {
        valueCache: true,
        getRowId: (p) => p.data.id,
        rowData: [ALPHA, BRAVO],
        columnDefs: [
            { field: 'name' },
            {
                colId: 'count',
                valueGetter: (p) => {
                    let count = 0;
                    p.api.forEachNode(() => count++);
                    return count;
                },
            },
        ],
    };

    test('transaction that updates one row and adds another', () => {
        const api = gridsManager.createGrid('myGrid', gridOptions);

        api.applyTransaction({ update: [BRAVO2], add: [CHARLIE] });

        expect(api.getCellValue({ rowNode: api.getRowNode('b')!, colKey: 'count' })).toBe(3);
    });

    test('async transaction that updates one row and adds another', () => {
        const api = gridsManager.createGrid('myGrid', gridOptions);

        api.applyTransactionAsync({ update: [BRAVO2], add: [CHARLIE] });
        api.flushAsyncTransactions();

        expect(api.getCellValue({ rowNode: api.getRowNode('b')!, colKey: 'count' })).toBe(3);
    });

    test('rowData update with getRowId that updates one row and adds another', () => {
        const api = gridsManager.createGrid('myGrid', gridOptions);

        api.setGridOption('rowData', [ALPHA, BRAVO2, CHARLIE]);

        expect(api.getCellValue({ rowNode: api.getRowNode('b')!, colKey: 'count' })).toBe(3);
    });
});
