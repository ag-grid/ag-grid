import { TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

describe('the checkbox renderer of a column of the definitions on a group row', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, RowGroupingModule] });

    afterEach(() => gridsManager.reset());

    /** Whether each group row shows the checkbox of the column with the given id, which has no aggregation. */
    async function groupRowCheckboxShown(colId: string): Promise<boolean[]> {
        const api = await gridsManager.createGridAndWait(colId, {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { colId, field: 'active', cellRenderer: 'agCheckboxCellRenderer' },
            ],
            rowData: [
                { country: 'Italy', active: true },
                { country: 'USA', active: false },
            ],
        });
        const element = TestGridsManager.getHTMLElement(api)!;
        const shown: boolean[] = [];
        api.forEachNode((node) => {
            if (node.group) {
                const checkbox = element.querySelector(`[row-id="${node.id}"] [col-id="${colId}"] .ag-checkbox`);
                shown.push(!!checkbox && !checkbox.classList.contains('ag-hidden'));
            }
        });
        return shown;
    }

    test('hides the checkbox without aggregation whatever the column id, one starting as the group column id too', async () => {
        expect(await groupRowCheckboxShown('active')).toEqual([false, false]);
        expect(await groupRowCheckboxShown('ag-Grid-AutoColumn-mine')).toEqual([false, false]);
    });
});
