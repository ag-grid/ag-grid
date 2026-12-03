import { TestGridsManager } from 'ag-test-utils';

import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, PinnedRowModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

const flat: ColDef[] = [{ field: 'a' }, { field: 'b' }];
const grouped: ColGroupDef[] = [{ headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }];
const rowData = [
    { id: '0', a: 'a0', b: 'b0' },
    { id: '1', a: 'a1', b: 'b1' },
];

/** The grid's aria-rowcount, each row's `id=aria-rowindex`, and the advanced filter header's aria-rowindex. */
function ariaRows(api: GridApi) {
    const root = TestGridsManager.getHTMLElement(api)!;
    const rows = Array.from(root.querySelectorAll<HTMLElement>('.ag-row[row-id]'))
        .map((row) => `${row.getAttribute('row-id')}=${row.getAttribute('aria-rowindex')}`)
        .sort();
    return {
        rowCount: root.querySelector('[aria-rowcount]')?.getAttribute('aria-rowcount') ?? null,
        rows,
        advancedFilter: root.querySelector('.ag-advanced-filter-header')?.getAttribute('aria-rowindex') ?? null,
    };
}

describe('aria row indexes follow the header rows', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, PinnedRowModule, TextFilterModule, AdvancedFilterModule],
    });

    afterEach(() => gridsManager.reset());

    test('rows and the row count count the header rows a column group or floating filters add or remove', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: flat,
            rowData,
            pinnedTopRowData: [{ id: 't', a: 'top' }],
            getRowId: (params) => params.data.id,
        });
        // one header row, then the pinned row and the two rows
        expect(ariaRows(api)).toEqual({ rowCount: '4', rows: ['0=3', '1=4', 't=2'], advancedFilter: null });

        api.setGridOption('columnDefs', grouped);
        expect(ariaRows(api)).toEqual({ rowCount: '5', rows: ['0=4', '1=5', 't=3'], advancedFilter: null });

        api.setGridOption('defaultColDef', { filter: true, floatingFilter: true });
        expect(ariaRows(api)).toEqual({ rowCount: '6', rows: ['0=5', '1=6', 't=4'], advancedFilter: null });

        api.updateGridOptions({ columnDefs: flat, defaultColDef: { filter: true, floatingFilter: false } });
        expect(ariaRows(api)).toEqual({ rowCount: '4', rows: ['0=3', '1=4', 't=2'], advancedFilter: null });
    });

    test('the advanced filter header sits below the header rows a column group adds or removes', () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: flat,
            rowData,
            enableAdvancedFilter: true,
            getRowId: (params) => params.data.id,
        });
        // one header row, then the advanced filter row, then the two rows
        expect(ariaRows(api)).toEqual({ rowCount: '4', rows: ['0=3', '1=4'], advancedFilter: '2' });

        api.setGridOption('columnDefs', grouped);
        expect(ariaRows(api)).toEqual({ rowCount: '5', rows: ['0=4', '1=5'], advancedFilter: '3' });

        api.setGridOption('columnDefs', flat);
        expect(ariaRows(api)).toEqual({ rowCount: '4', rows: ['0=3', '1=4'], advancedFilter: '2' });
    });
});
