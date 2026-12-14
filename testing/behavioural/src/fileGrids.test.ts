import { TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';

import { destroyFileGrids } from '../fileGrids';

describe('destroyFileGrids', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    test('a grid whose destroy throws leaves none of the later grids alive, and its error is rethrown', () => {
        const failing = gridsManager.createGrid('grid1', { columnDefs: [{ field: 'a' }], rowData: [] });
        const later = gridsManager.createGrid('grid2', { columnDefs: [{ field: 'a' }], rowData: [] });
        const destroy = failing.destroy;
        failing.destroy = () => {
            throw new Error('destroy failed');
        };
        try {
            expect(() => destroyFileGrids()).toThrow('destroy failed');
            expect({ failing: failing.isDestroyed(), later: later.isDestroyed() }).toEqual({
                failing: false,
                later: true,
            });
        } finally {
            failing.destroy = destroy;
        }
    });
});
