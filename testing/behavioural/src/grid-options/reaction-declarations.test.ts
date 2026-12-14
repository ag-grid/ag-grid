import { TestGridsManager } from 'ag-test-utils';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';

import type { GridOptions } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { Reactions } from '../../../../packages/ag-grid-community/src/reactions';

// Bit i of an owner's reactions is its i-th name, kept clear of the sign bit.
describe('reaction declarations', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });
    afterEach(() => gridsManager.reset());

    test('every owner each row model wires declares at most 31 reactions', () => {
        const add = vi.spyOn(Reactions.prototype, 'add');
        onTestFinished(() => add.mockRestore());
        const rowModels: GridOptions[] = [
            { rowModelType: 'clientSide', rowData: [{ a: 1 }] },
            { rowModelType: 'serverSide', serverSideDatasource: { getRows: (p) => p.success({ rowData: [] }) } },
            { rowModelType: 'infinite', datasource: { getRows: (p) => p.successCallback([], 0) } },
            { rowModelType: 'viewport', viewportDatasource: { init: () => {}, setViewportRange: () => {} } },
        ];
        const ownersByRowModel = rowModels.map((options) => {
            const before = add.mock.calls.length;
            gridsManager.createGrid(null, { columnDefs: [{ field: 'a' }], ...options });
            return add.mock.calls.slice(before).map(([declaration]) => Object.keys(declaration ?? {}));
        });
        const owned = { wiresOwners: true, eachAtMost31: true };
        expect(
            ownersByRowModel.map((owners) => ({
                wiresOwners: owners.length > 0,
                eachAtMost31: owners.every((names) => names.length <= 31),
            }))
        ).toEqual([owned, owned, owned, owned]);
    });
});
