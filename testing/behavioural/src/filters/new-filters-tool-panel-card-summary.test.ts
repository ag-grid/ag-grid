import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    GridStateModule,
    LocaleModule,
    NumberFilterModule,
    TextFilterModule,
    getGridElement,
} from 'ag-grid-community';
import { NewFiltersToolPanelModule, SideBarModule } from 'ag-grid-enterprise';

describe('new filters tool panel card summary', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            LocaleModule,
            TextFilterModule,
            NumberFilterModule,
            GridStateModule,
            SideBarModule,
            NewFiltersToolPanelModule,
        ],
    });

    afterEach(() => gridsManager.reset());

    async function createFilteredGrid(localeText: GridOptions['localeText']): Promise<GridApi> {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', filter: 'agTextColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ],
            rowData: [
                { country: 'Italy', age: 7 },
                { country: 'Iceland', age: 30 },
            ],
            localeText,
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
                                { colId: 'country', expanded: false },
                                { colId: 'age', expanded: false },
                            ],
                        },
                    },
                },
            },
        });
        await asyncSetTimeout(0);
        api.setFilterModel({
            country: { filterType: 'text', type: 'contains', filter: 'ita' },
            age: { filterType: 'number', type: 'inRange', filter: 5, filterTo: 10 },
        });
        return api;
    }

    function getSummaries(api: GridApi): string[] {
        return Array.from(
            getGridElement(api)!.querySelectorAll('.ag-filter-card-summary'),
            (summary) => summary.textContent ?? ''
        );
    }

    test('a locale can phrase each operator with the value where its word order needs it', async () => {
        const api = await createFilteredGrid({
            filterSummaryContainsCondition: '${value} を含む',
            filterSummaryInRangeCondition: '${from} から ${to} の間',
        });

        await waitFor(() => expect(getSummaries(api)).toEqual(['"ita" を含む', '5 から 10 の間']));
    });

    test('a locale written before the per-operator keys keeps its operator words and order', async () => {
        const api = await createFilteredGrid({
            filterSummaryContains: 'enthält',
            filterSummaryInRange: 'zwischen',
            filterSummaryInRangeValues: '${from} und ${to}',
            filterSummaryCondition: '${value} ${operator}',
        });

        await waitFor(() => expect(getSummaries(api)).toEqual(['"ita" enthält', '5 und 10 zwischen']));
    });
});
