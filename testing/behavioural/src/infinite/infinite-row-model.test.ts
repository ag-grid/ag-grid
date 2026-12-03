import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { test } from 'vitest';

import type { IDatasource, IGetRowsParams } from 'ag-grid-community';
import { InfiniteRowModelModule, ROOT_NODE_ID, RowSelectionModule } from 'ag-grid-community';

describe('infinite row model', () => {
    const gridsManager = new TestGridsManager({ modules: [InfiniteRowModelModule] });

    afterEach(() => {
        gridsManager.reset();
    });

    test('the root row is found by ROOT_NODE_ID, before and after rows load', async () => {
        let pending: IGetRowsParams | undefined;
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'a' }],
            rowModelType: 'infinite',
            datasource: {
                getRows: (params) => {
                    pending = params;
                },
            },
        });
        await waitFor(() => expect(pending?.startRow).toBe(0));
        const root = api.getRowNode(ROOT_NODE_ID);
        expect({ id: root?.id, level: root?.level }).toEqual({ id: ROOT_NODE_ID, level: -1 });

        pending!.successCallback([{ a: 1 }], 1);
        await waitFor(() => expect(api.getRowNode('0')?.data).toEqual({ a: 1 }));
        expect(api.getRowNode(ROOT_NODE_ID)).toBe(root);
    });

    test('a cache option set with a column option keeps the selection of rows without ids; a datasource resets it', async () => {
        const blockEnds: number[] = [];
        const datasource = (): IDatasource => ({
            getRows: (params) => {
                blockEnds.push(params.endRow);
                params.successCallback([{ a: 1 }, { a: 2 }], 2);
            },
        });
        const api = gridsManager.createGrid(
            'g',
            {
                columnDefs: [{ field: 'a' }],
                rowModelType: 'infinite',
                rowSelection: { mode: 'multiRow', headerCheckbox: false },
                datasource: datasource(),
            },
            { modules: [RowSelectionModule] }
        );
        const loaded = () => ({ blockEnds, row1: api.getDisplayedRowAtIndex(1)?.data });
        const selection = () => ({
            selected: api.getSelectedNodes().map((node) => node.id),
            row1: api.getDisplayedRowAtIndex(1)?.isSelected(),
        });
        await waitFor(() => expect(loaded()).toEqual({ blockEnds: [100], row1: { a: 2 } }));
        api.getDisplayedRowAtIndex(1)!.setSelected(true);
        expect(selection()).toEqual({ selected: ['1'], row1: true });

        api.updateGridOptions({ cacheBlockSize: 50, columnDefs: [{ field: 'a', headerName: 'A2' }] });
        await waitFor(() => expect(loaded()).toEqual({ blockEnds: [100, 50], row1: { a: 2 } }));
        expect(selection()).toEqual({ selected: ['1'], row1: true });

        api.updateGridOptions({ datasource: datasource(), columnDefs: [{ field: 'a', headerName: 'A3' }] });
        await waitFor(() => expect(loaded()).toEqual({ blockEnds: [100, 50, 50], row1: { a: 2 } }));
        expect(selection()).toEqual({ selected: [], row1: false });

        api.getDisplayedRowAtIndex(1)!.setSelected(true);
        api.updateGridOptions({ cacheBlockSize: 25, columnDefs: [{ field: 'a', headerName: 'A4' }] });
        await waitFor(() => expect(loaded()).toEqual({ blockEnds: [100, 50, 50, 25], row1: { a: 2 } }));
        expect(selection()).toEqual({ selected: ['1'], row1: true });
    });

    test('columns set again reload the rows, resetting the selection, only when they change the sort', async () => {
        const sortModels: string[] = [];
        const api = gridsManager.createGrid(
            'g',
            {
                columnDefs: [{ field: 'a' }, { field: 'b', sort: 'asc' }],
                rowModelType: 'infinite',
                rowSelection: { mode: 'multiRow', headerCheckbox: false },
                datasource: {
                    getRows: (params) => {
                        sortModels.push(params.sortModel.map((sort) => `${sort.colId}:${sort.sort}`).join());
                        params.successCallback([{ a: 1 }, { a: 2 }], 2);
                    },
                },
            },
            { modules: [RowSelectionModule] }
        );
        const state = () => ({ sortModels, selected: api.getSelectedNodes().map((node) => node.id) });
        await waitFor(() => expect(api.getDisplayedRowAtIndex(1)?.data).toEqual({ a: 2 }));
        api.getDisplayedRowAtIndex(1)!.setSelected(true);
        expect(state()).toEqual({ sortModels: ['b:asc'], selected: ['1'] });

        api.setGridOption('columnDefs', [{ field: 'a', headerName: 'A2' }, { field: 'b' }]);
        await asyncSetTimeout(0);
        expect(state()).toEqual({ sortModels: ['b:asc'], selected: ['1'] });

        api.setGridOption('columnDefs', [{ field: 'a' }]);
        await waitFor(() => expect(state()).toEqual({ sortModels: ['b:asc', ''], selected: [] }));

        api.getDisplayedRowAtIndex(1)!.setSelected(true);
        api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
        await waitFor(() => expect(state()).toEqual({ sortModels: ['b:asc', '', 'a:desc'], selected: [] }));
    });

    test.skip.each([
        ['alone', {}],
        ['with a column option', { columnDefs: [{ field: 'a', headerName: 'A2' }] }],
    ])(
        'a cache option set %s before any datasource loads nothing, and the datasource set later loads',
        async (_, more) => {
            const api = gridsManager.createGrid('g', { columnDefs: [{ field: 'a' }], rowModelType: 'infinite' });

            api.updateGridOptions({ cacheBlockSize: 50, ...more });
            await asyncSetTimeout(0);
            expect(api.getDisplayedRowCount()).toBe(0);

            const blockEnds: number[] = [];
            api.setGridOption('datasource', {
                getRows: (params) => {
                    blockEnds.push(params.endRow);
                    params.successCallback([{ a: 1 }], 1);
                },
            });
            await waitFor(() => expect(api.getDisplayedRowAtIndex(0)?.data).toEqual({ a: 1 }));
            expect(blockEnds).toEqual([50]);
        }
    );
});
