import { TestGridsManager, asyncSetTimeout, installFilterLayoutMock, uninstallFilterLayoutMock } from 'ag-test-utils';

import type { GridApi, KeyCreatorParams, SetFilterHandler } from 'ag-grid-community';
import { ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { SetFilterModule, TreeDataModule } from 'ag-grid-enterprise';

describe('Set Filter on the group column of tree data, when the tree changes with no row data change', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, SetFilterModule, TreeDataModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    const AUTO = 'ag-Grid-AutoColumn';
    const keyCreator = ({ value }: KeyCreatorParams) => value.join('#');

    test('refreshing the grouping after the paths change lists the new paths, and drops the selection of a path no row has any more', async () => {
        let root = 'T';
        const api: GridApi = gridsManager.createGrid('grid', {
            columnDefs: [{ field: 'athlete' }],
            autoGroupColumnDef: { filter: 'agSetColumnFilter', filterParams: { treeList: true, keyCreator } },
            treeData: true,
            groupDefaultExpanded: -1,
            getDataPath: (data) => [root, data.athlete],
            getRowId: ({ data }) => data.id,
            rowData: [
                { id: '1', athlete: 'x' },
                { id: '2', athlete: 'y' },
            ],
        });
        const handler = () => api.getColumnFilterHandler(AUTO) as SetFilterHandler;
        await asyncSetTimeout(0);
        await api.setColumnFilterModel(AUTO, { filterType: 'set', values: ['T#x'] });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        expect(handler().getFilterKeys().sort()).toEqual(['T#x', 'T#y']);

        root = 'U';
        api.refreshClientSideRowModel('group');
        await asyncSetTimeout(0);

        expect(handler().getFilterKeys().sort()).toEqual(['U#x', 'U#y']);
        expect(api.getColumnFilterModel<any>(AUTO)?.values).toEqual([]);
    });
});
