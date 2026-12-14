import { TestGridsManager } from 'ag-test-utils';

import type { GridState } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, GridStateModule, ValidationModule } from 'ag-grid-community';

// The calculated-columns module being absent is a different grid setup, so it needs its own manager.
describe('calculated columns - grid state persistence without the calculated columns module', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, GridStateModule, ValidationModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    test('userColumns in initialState are preserved by getState when the module is not registered', () => {
        const userColumns: GridState['userColumns'] = [
            {
                colId: 'calc_1',
                type: 'calculated',
                created: true,
                parentGroupId: null,
                properties: [
                    { property: 'calculatedExpression', value: '[a] * 2' },
                    { property: 'cellDataType', value: 'text' },
                    { property: 'headerName', value: 'Double A' },
                ],
                calculatedExpressionError: { expression: '[a] * 2', reason: 'restrictedReference', reference: 'A' },
            },
        ];
        const api = gridsManager.createGrid('state-no-module', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns },
        });

        // No calc col is created, but the descriptors must survive a re-save untouched so the state can
        // later be restored into a grid that does register the module.
        expect(api.getAllGridColumns().map((col) => col.getColId())).toEqual(['a', 'b']);
        expect(api.getState().userColumns).toEqual(userColumns);
    });

    test('overrides and removals of declared columns are inert when the module is not registered', () => {
        const userColumns: GridState['userColumns'] = [
            { colId: 'a', type: 'calculated', properties: [{ property: 'headerName', value: 'Overridden' }] },
            { colId: 'b', type: 'calculated', removed: true },
        ];
        const api = gridsManager.createGrid('state-no-module-declared', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns },
        });

        // With no owner to interpret them, entries must not touch the developer's columns — an applied
        // tombstone would destroy a column for a feature that is not even loaded.
        expect(api.getAllGridColumns().map((col) => col.getColId())).toEqual(['a', 'b']);
        expect(api.getColumn('a')!.getColDef().headerName).toBeUndefined();
        expect(api.getState().userColumns).toEqual(userColumns);
    });

    test('setting columnDefs or resetting the column state clears userColumns when the module is not registered', () => {
        const userColumns: GridState['userColumns'] = [{ colId: 'b', type: 'calculated', removed: true }];
        const api = gridsManager.createGrid('state-no-module-clear', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns },
        });
        expect(api.getState().userColumns).toEqual(userColumns);

        // Clearing cannot depend on an owning service that was never registered.
        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }]);
        expect(api.getState().userColumns).toBeUndefined();

        api.setState({ userColumns });
        expect(api.getState().userColumns).toEqual(userColumns);
        api.resetColumnState();
        expect(api.getState().userColumns).toBeUndefined();
    });

    test('entries are re-saved as given, untyped and unknown ones too, when the module is not registered', () => {
        // Nothing interprets them here, so a grid that does register the module reads them as they were saved.
        const userColumns: GridState['userColumns'] = [
            { colId: 'calc_1', created: true, properties: [{ property: 'calculatedExpression', value: '[a]' }] },
            { colId: 'undeclared', properties: [{ property: 'headerName', value: 'Gone' }] },
        ];
        const api = gridsManager.createGrid('state-no-module-as-given', {
            rowData: [{ id: 'r1', a: 5, b: 2 }],
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            initialState: { userColumns },
        });
        expect(api.getState().userColumns).toEqual(userColumns);

        api.setState({ userColumns });
        expect(api.getState().userColumns).toEqual(userColumns);
    });
});
