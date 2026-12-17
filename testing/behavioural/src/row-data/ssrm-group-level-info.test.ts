import { TestGridsManager, waitForEvent } from 'ag-test-utils';

import { ServerSideRowModelApiModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

describe('SSRM group level info', () => {
    const gridsManager = new TestGridsManager({
        modules: [ServerSideRowModelApiModule, ServerSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('groupLevelInfo keys are copied to the level state, except keys reserved by Object', async () => {
        // JSON.parse keeps __proto__ as an own key, as a server response would.
        const groupLevelInfo = JSON.parse('{"total": 3, "__proto__": {"injected": true}, "constructor": "c"}');
        const api = gridsManager.createGrid(null, {
            columnDefs: [{ field: 'id' }],
            rowModelType: 'serverSide',
            serverSideDatasource: {
                getRows: (params) => params.success({ rowData: [{ id: 1 }], rowCount: 1, groupLevelInfo }),
            },
        });
        await waitForEvent('firstDataRendered', api);

        const info = api.getServerSideGroupLevelState()[0].info;
        expect(Object.getPrototypeOf(info)).toBe(Object.prototype);
        expect(Object.keys(info)).toEqual(['total']);
        expect(info.total).toBe(3);
    });
});
