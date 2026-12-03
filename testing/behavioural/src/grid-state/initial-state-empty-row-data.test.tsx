import { waitFor } from '@testing-library/dom';
import { cleanup, render } from '@testing-library/react';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import React from 'react';
import { test } from 'vitest';

import type { GridApi, GridOptions, GridState } from 'ag-grid-community';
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
        ['rowData unset then set', {}, (api) => api.setGridOption('rowData', rows(10))],
    ])('%s: the saved page, expansion and selection are restored', async (_name, extra, load) => {
        const api = gridsManager.createGrid('g', options(extra));
        await asyncSetTimeout(0);
        load(api);
        await asyncSetTimeout(0);
        expect(restored(api)).toEqual(RESTORED);
    });

    test.skip('before the rows arrive, getState reports the saved sections', async () => {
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
    test.skip.each<[string, (api: GridApi) => void, object]>([
        ['page', (api) => api.paginationGoToPage(1), { ...RESTORED, page: 0 }],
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

    test.skip('React: rowData prop [] then rows', async () => {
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
