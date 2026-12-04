import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    GridStateModule,
    NumberFilterModule,
    TextFilterModule,
    getGridElement,
} from 'ag-grid-community';
import { NewFiltersToolPanelModule, SideBarModule } from 'ag-grid-enterprise';

describe('new filters tool panel cards before the cell data types are inferred', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            TextFilterModule,
            NumberFilterModule,
            DateFilterModule,
            GridStateModule,
            SideBarModule,
            NewFiltersToolPanelModule,
        ],
    });

    afterEach(() => gridsManager.reset());

    /** Each card's title and the types of the inputs its filter offers. */
    function getCards(api: GridApi): [string, string[]][] {
        return Array.from(getGridElement(api)!.querySelectorAll('.ag-filter-card:not(.ag-filter-card-add)'), (card) => [
            card.querySelector('.ag-filter-card-title')!.textContent!,
            Array.from(card.querySelectorAll('input'), (input) => input.type),
        ]);
    }

    test('a card restored before the rows arrive offers the filter of the type inferred from them', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [{ field: 'name' }, { field: 'age' }, { field: 'date' }],
            defaultColDef: { filter: true },
            sideBar: 'filters-new',
            enableFilterHandlers: true,
            initialState: {
                sideBar: {
                    visible: true,
                    position: 'right',
                    openToolPanel: 'filters-new',
                    toolPanels: {
                        'filters-new': {
                            filters: [
                                { colId: 'age', expanded: true },
                                { colId: 'date', expanded: true },
                            ],
                        },
                    },
                },
            },
        });
        await asyncSetTimeout(0);
        expect(getCards(api)).toEqual([
            ['Age', ['text', 'text']],
            ['Date', ['text', 'text']],
        ]);

        api.setGridOption('rowData', [
            { name: 'Alice', age: 30, date: '2020-01-01' },
            { name: 'Bob', age: 25, date: '2021-02-02' },
        ]);
        await asyncSetTimeout(0);

        expect(getCards(api)).toEqual([
            ['Age', ['number', 'number']],
            ['Date', ['date', 'date']],
        ]);
    });
});
