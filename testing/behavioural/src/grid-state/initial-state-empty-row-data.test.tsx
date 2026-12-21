import { waitFor } from '@testing-library/dom';
import { cleanup, render } from '@testing-library/react';
import { TestGridsManager, asyncSetTimeout, clickSelectOption, openPicker } from 'ag-test-utils';
import React from 'react';

import type { GridApi, GridOptions, GridState } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

describe('initialState restored once the rows of an empty rowData arrive', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridsManager.reset();
        cleanup();
    });

    const IRELAND = 'row-group-country-Ireland';
    const rows = (count: number) =>
        Array.from({ length: count }, (_, i) => ({ id: String(i), country: i % 2 ? 'France' : 'Ireland', n: i }));
    const initialState: GridState = {
        pagination: { page: 2, pageSize: 2 },
        rowGroupExpansion: { expandedRowGroupIds: [IRELAND] },
        rowSelection: ['1', '3'],
    };
    const options = (extra: Partial<GridOptions> = {}): GridOptions => ({
        columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'n' }],
        groupDisplayType: 'groupRows',
        rowSelection: { mode: 'multiRow' },
        pagination: true,
        paginationPageSize: 2,
        paginationPageSizeSelector: false,
        paginateChildRows: true,
        initialState,
        ...extra,
    });
    const restored = (api: GridApi) => ({
        page: api.paginationGetCurrentPage(),
        irelandExpanded: api.getRowNode(IRELAND)?.expanded,
        franceExpanded: api.getRowNode('row-group-country-France')?.expanded,
        selected: api
            .getSelectedNodes()
            .map((node) => node.id)
            .sort(),
    });
    const RESTORED = { page: 2, irelandExpanded: true, franceExpanded: false, selected: ['1', '3'] };

    test.each<[string, Partial<GridOptions>, (api: GridApi) => void]>([
        ['rowData [] then set', { rowData: [] }, (api) => api.setGridOption('rowData', rows(10))],
        ['rowData [] then a transaction', { rowData: [] }, (api) => api.applyTransaction({ add: rows(10) })],
        ['rowData unset then set', {}, (api) => api.setGridOption('rowData', rows(10))],
        [
            'rowData [] set twice then rows',
            { rowData: [] },
            (api) => {
                api.setGridOption('rowData', []);
                api.setGridOption('rowData', rows(10));
            },
        ],
        [
            'rowData [] with getRowId then set',
            { rowData: [], getRowId: (params) => params.data.id },
            (api) => api.setGridOption('rowData', rows(10)),
        ],
    ])('%s: the saved page, expansion and selection are restored', async (_name, extra, load) => {
        const api = gridsManager.createGrid('g', options(extra));
        await asyncSetTimeout(0);
        load(api);
        await asyncSetTimeout(0);
        expect(restored(api)).toEqual(RESTORED);
    });

    test('before the rows arrive, getState reports the saved sections', async () => {
        const api = gridsManager.createGrid('g', options({ rowData: [] }));
        await asyncSetTimeout(0);
        const state = api.getState();
        expect([state.pagination, state.rowGroupExpansion, state.rowSelection]).toEqual([
            initialState.pagination,
            initialState.rowGroupExpansion,
            initialState.rowSelection,
        ]);
    });

    // as without initialState: an empty grid's page is the first; collapsed groups fill one page
    test.each<[string, (api: GridApi) => void, object]>([
        ['page', (api) => api.paginationGoToPage(1), { ...RESTORED, page: 0 }],
        ['first page', (api) => api.paginationGoToFirstPage(), { ...RESTORED, page: 0 }],
        ['expansion', (api) => api.collapseAll(), { ...RESTORED, page: 0, irelandExpanded: false }],
    ])('the %s the app sets before the rows wins over the saved one', async (_name, change, expected) => {
        const api = gridsManager.createGrid('g', options({ rowData: [] }));
        await asyncSetTimeout(0);
        change(api);
        await asyncSetTimeout(0);
        api.setGridOption('rowData', rows(10));
        await asyncSetTimeout(0);
        expect(restored(api)).toEqual(expected);
    });

    test.each<[string, (api: GridApi) => Promise<void> | void]>([
        ['option', (api) => api.setGridOption('paginationPageSize', 4)],
        [
            'selector',
            async (api) => {
                await openPicker(getGridElement(api)!.querySelector('.ag-paging-page-size')!);
                await clickSelectOption('4');
            },
        ],
    ])(
        'a page size the %s sets before the rows wins over the saved page, and getState follows it',
        async (_name, change) => {
            const sources: string[] = [];
            const api = gridsManager.createGrid(
                'g',
                options({
                    rowData: [],
                    paginationPageSizeSelector: [2, 4],
                    onStateUpdated: (event) => sources.push(...event.sources),
                })
            );
            await waitFor(() => expect(sources).toEqual(['gridInitializing']));
            sources.length = 0;
            await change(api);
            await asyncSetTimeout(0);
            expect({ pagination: api.getState().pagination, sources }).toEqual({
                pagination: { page: 0, pageSize: 4 },
                sources: ['pagination'],
            });
            api.setGridOption('rowData', rows(10));
            await asyncSetTimeout(0);
            expect(restored(api)).toEqual({ ...RESTORED, page: 0 });
        }
    );

    test('a saved page without a page size is reported with the page size the grid uses until the rows arrive', async () => {
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'n' }],
            pagination: true,
            paginationPageSize: 2,
            paginationPageSizeSelector: false,
            initialState: { pagination: { page: 2 } },
            rowData: [],
        });
        await asyncSetTimeout(0);
        const created = api.getState().pagination;
        api.setGridOption('rowData', rows(10));
        await asyncSetTimeout(0);
        expect({
            created,
            loaded: { page: api.paginationGetCurrentPage(), pagination: api.getState().pagination },
        }).toEqual({
            created: { page: 2, pageSize: 2 },
            loaded: { page: 2, pagination: { page: 2, pageSize: 2 } },
        });
    });

    test('React: rowData prop [] then rows', async () => {
        const apis: GridApi[] = [];
        const props = {
            ...options(),
            modules: [AllEnterpriseModule],
            onGridReady: (e: { api: GridApi }) => apis.push(e.api),
        };
        const { rerender } = render(
            <div style={{ width: 400, height: 300 }}>
                <AgGridReact {...props} rowData={[]} />
            </div>
        );
        await waitFor(() => expect(apis).toHaveLength(1));
        rerender(
            <div style={{ width: 400, height: 300 }}>
                <AgGridReact {...props} rowData={rows(10)} />
            </div>
        );
        await waitFor(() => expect(apis[0].getDisplayedRowCount()).toBeGreaterThan(0));
        expect(restored(apis[0])).toEqual(RESTORED);
    });
});
