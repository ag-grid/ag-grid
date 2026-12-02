import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { IGetRowsParams } from 'ag-grid-community';
import { InfiniteRowModelModule, ROOT_NODE_ID } from 'ag-grid-community';

describe('infinite row model', () => {
    const gridsManager = new TestGridsManager({ modules: [InfiniteRowModelModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    test('the root row is found by ROOT_NODE_ID, before and after rows load', async () => {
        let pending: IGetRowsParams | undefined;
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'a' }],
            rowModelType: 'infinite',
            datasource: {
                getRows: (params) => {
                    pending = params;
                },
            },
        });
        await waitFor(() => expect(pending?.startRow).toBe(0));
        const root = api.getRowNode(ROOT_NODE_ID);
        expect({ id: root?.id, level: root?.level }).toEqual({ id: ROOT_NODE_ID, level: -1 });

        pending!.successCallback([{ a: 1 }], 1);
        await waitFor(() => expect(api.getRowNode('0')?.data).toEqual({ a: 1 }));
        expect(api.getRowNode(ROOT_NODE_ID)).toBe(root);
    });
});
