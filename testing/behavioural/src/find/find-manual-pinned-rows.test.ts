import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout, clickMenuOption } from 'ag-test-utils';
import { test } from 'vitest';

import { ClientSideRowModelModule, GridStateModule, PinnedRowModule } from 'ag-grid-community';
import { ContextMenuModule, FindModule } from 'ag-grid-enterprise';

describe('Find with manually pinned rows', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, PinnedRowModule, GridStateModule, FindModule, ContextMenuModule],
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test.skip('counts a pinned copy as soon as a pin changes, once per change', async () => {
        const findChanged = vi.fn();
        const api = await gridMgr.createGridAndWait('findPinnedRows', {
            columnDefs: [{ field: 'sport' }],
            rowData: [
                { id: 'a', sport: 'rugby' },
                { id: 'b', sport: 'tennis' },
                { id: 'c', sport: 'rugby league' },
            ],
            getRowId: (params) => params.data.id,
            enableRowPinning: true,
            findSearchValue: 'rugby',
            getContextMenuItems: () => ['pinTop', 'unpinRow'],
            onFindChanged: findChanged,
        });
        await waitFor(() => expect(api.findGetTotalMatches()).toBe(2));
        const firstMatch = () => {
            api.findGoTo(1);
            const match = api.findGetActiveMatch();
            return { id: match?.node.id, rowPinned: match?.node.rowPinned ?? null };
        };

        // a context menu pin: the copy of a is the first match, before the body rows
        await userEvent.pointer({
            keys: '[MouseRight]',
            target: document.querySelector<HTMLElement>('[row-id="a"] .ag-cell')!,
        });
        await clickMenuOption('Pin to Top');
        expect({ pinning: api.getState().rowPinning, total: api.findGetTotalMatches() }).toEqual({
            pinning: { top: ['a'], bottom: [] },
            total: 3,
        });
        expect(firstMatch()).toEqual({ id: 't-top-a', rowPinned: 'top' });

        // `isRowPinned` pins c in place of a
        api.setGridOption('isRowPinned', (node) => (node.data?.id === 'c' ? 'top' : null));
        expect({ pinning: api.getState().rowPinning, total: api.findGetTotalMatches() }).toEqual({
            pinning: { top: ['c'], bottom: [] },
            total: 3,
        });
        expect(firstMatch()).toEqual({ id: 't-top-c', rowPinned: 'top' });

        // Find refreshes on a 0 ms debounce; a removal unpinning in its rows refresh counts once, on `modelUpdated`
        await asyncSetTimeout(0);
        findChanged.mockClear();
        api.applyTransaction({ remove: [{ id: 'c' }] });
        await asyncSetTimeout(0);
        expect({
            pinning: api.getState().rowPinning,
            total: api.findGetTotalMatches(),
            findChanged: findChanged.mock.calls.length,
        }).toEqual({ pinning: { top: [], bottom: [] }, total: 1, findChanged: 1 });
    });
});
