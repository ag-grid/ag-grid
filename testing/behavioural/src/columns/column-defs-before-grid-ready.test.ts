import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { test } from 'vitest';

import type { GridApi, GridOptions, GridParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnAutoSizeModule, VanillaFrameworkOverrides } from 'ag-grid-community';

/** Readies the grid's UI after `createGrid` returns, as React does, so an options call can come first. */
class LateReadyFrameworkOverrides extends VanillaFrameworkOverrides {
    public runWhenReadyAsync(): boolean {
        return true;
    }
}

describe('columnDefs set before the grid is ready', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ColumnAutoSizeModule] });

    afterEach(() => gridsManager.reset());

    const createAndSet = async (options: GridOptions, set: (api: GridApi) => void) => {
        const rowDataUpdated: number[] = [];
        const newColumnsLoaded: string[] = [];
        const params: GridParams = { frameworkOverrides: new LateReadyFrameworkOverrides() };
        const api = gridsManager.createGrid(
            'myGrid',
            {
                ...options,
                autoSizeStrategy: { type: 'fitCellContents' },
                onRowDataUpdated: () => rowDataUpdated.push(1),
                onNewColumnsLoaded: (event) => newColumnsLoaded.push(event.source),
            },
            params
        );
        set(api);
        await asyncSetTimeout(0);
        return {
            columns: api.getAllDisplayedColumns().map((column) => column.getColId()),
            rows: api.getDisplayedRowCount(),
            rowDataUpdated: rowDataUpdated.length,
            newColumnsLoaded,
        };
    };

    test('on a grid created with columns: the grid initialises, then the call redefines them as told', async () => {
        const result = await createAndSet({ columnDefs: [{ field: 'a' }], rowData: [{ a: 1, b: 2 }] }, (api) =>
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }])
        );

        expect(result).toEqual({
            columns: ['a', 'b'],
            rows: 1,
            rowDataUpdated: 1,
            newColumnsLoaded: ['gridInitializing', 'api'],
        });
    });

    test.skip('on a grid created without columns: the columns and rows set in one call load once', async () => {
        const result = await createAndSet({}, (api) =>
            api.updateGridOptions({ columnDefs: [{ field: 'a' }, { field: 'b' }], rowData: [{ a: 1, b: 2 }] })
        );

        expect(result).toEqual({
            columns: ['a', 'b'],
            rows: 1,
            rowDataUpdated: 1,
            newColumnsLoaded: ['gridInitializing'],
        });
    });

    test('on a grid created with rows and without columns: the columns set start them once', async () => {
        const result = await createAndSet({ rowData: [{ a: 1, b: 2 }] }, (api) =>
            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }])
        );

        expect(result).toEqual({
            columns: ['a', 'b'],
            rows: 1,
            rowDataUpdated: 1,
            newColumnsLoaded: ['gridInitializing'],
        });
    });
});
