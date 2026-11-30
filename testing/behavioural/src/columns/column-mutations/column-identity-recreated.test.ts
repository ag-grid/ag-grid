import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import type { ColDef, ColGroupDef, ColumnState, GridApi } from 'ag-grid-community';

describe('Column identity & id allocation', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    const colIds = (api: GridApi): string[] => (api.getColumns() ?? []).map((c) => c.getColId());
    /** Warning 273, the expected colId collision: returns the check that it was given. */
    const expectWarning273 = () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        return () => expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
    };
    describe('recreated columns without colId or field', () => {
        // Each column as header, width and sort.
        const shown = (api: GridApi): string[] =>
            api.getColumns()!.map((c) => `${c.getColDef().headerName} ${c.getActualWidth()} ${c.getSort() ?? '-'}`);
        const recreated = (...headers: string[]): ColDef[] => headers.map((headerName) => ({ headerName }));
        const sorted = (colId: string): ColumnState[] => [{ colId, width: 111, sort: 'asc' }];

        test('a column keeps its colId when a group declaring it is added before it, the group taking a suffix', () => {
            const warned = expectWarning273();
            const x: ColDef = { colId: 'p', headerName: 'X' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [x] });
            api.applyColumnState({ state: [{ colId: 'p', width: 101 }] });

            api.setGridOption('columnDefs', [{ groupId: 'p', children: [{ field: 'k', headerName: 'K' }] }, x]);

            expect({
                ids: colIds(api),
                group: api.getColumn('k')!.getOriginalParent()!.getGroupId(),
                shown: shown(api),
            }).toEqual({ ids: ['k', 'p'], group: 'p_1', shown: ['K 200 -', 'X 101 -'] });
            warned();
        });

        test('a colId a group declares, then a field, keeps each column its state when the definitions are set again', () => {
            const warned = expectWarning273();
            const defs = (): (ColDef | ColGroupDef)[] => [
                { groupId: 'g', headerName: 'G', children: [{ field: 'x', headerName: 'X' }] },
                { field: 'g', headerName: 'F' },
                { colId: 'g', headerName: 'C' },
            ];
            const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
            const before = api.getColumns()!.map((col) => col.getColId());
            api.applyColumnState({ state: before.map((colId, i) => ({ colId, width: 101 + i })) });

            api.setGridOption('columnDefs', defs());

            expect({ before, after: shown(api) }).toEqual({ before, after: ['X 101 -', 'F 102 -', 'C 103 -'] });
            warned();
        });

        test('a renamed column after one matched by its headerName in a renamed group takes the state at its position', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ headerName: 'G', children: recreated('A') }, ...recreated('B')],
            });
            api.applyColumnState({ state: sorted(api.getColumns()![1].getColId()) });

            api.setGridOption('columnDefs', [{ headerName: 'H', children: recreated('A') }, ...recreated('C')]);

            expect(shown(api)).toEqual(['A 200 -', 'C 111 asc']);
        });

        test('a colDef object used once more than before takes, for the extra use, the width and sort of the removed column at its position', () => {
            const a: ColDef = { headerName: 'A' };
            const api = gridsManager.createGrid('myGrid', { columnDefs: [a, ...recreated('B')] });
            api.applyColumnState({ state: sorted('1') });

            api.setGridOption('columnDefs', [a, a]);

            expect(shown(api)).toEqual(['A 200 -', 'A 111 asc']);
        });

        test('a column whose field comes from a column type keeps its width and sort when recreated, but not when a def sets that field', () => {
            const typed = (): ColDef[] => [{ headerName: 'A', type: 't' }];
            const api = gridsManager.createGrid('myGrid', { columnDefs: typed(), columnTypes: { t: { field: 'x' } } });
            api.applyColumnState({ state: sorted(api.getColumns()![0].getColId()) });

            api.setGridOption('columnDefs', typed());

            expect(shown(api)).toEqual(['A 111 asc']);

            api.setGridOption('columnDefs', [{ headerName: 'A', field: 'x' }]);

            expect(shown(api)).toEqual(['A 200 -']);
        });

        test('a column kept by headerName keeps its listeners', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: recreated('A') });
            const listener = vi.fn();
            api.getColumn('0')!.addEventListener('sortChanged', listener);

            api.setGridOption('columnDefs', recreated('A'));
            api.applyColumnState({ state: sorted('0') });

            expect(listener).toHaveBeenCalledTimes(1);
        });

        test('a column without colId or field keeps its width by a header of ten or more characters when a group is added around it and a column is added', () => {
            const api = gridsManager.createGrid('myGrid', { columnDefs: [{ headerName: 'Population' }] });
            api.applyColumnState({ state: [{ colId: '0', width: 111 }] });

            api.setGridOption('columnDefs', [
                { groupId: 'g', children: [{ headerName: 'Population' }] },
                { headerName: 'Other' },
            ]);

            const headerWidths = api.getColumns()!.map((c) => `${c.getColDef().headerName} ${c.getActualWidth()}`);
            expect(headerWidths).toEqual(['Population 111', 'Other 200']);
        });
    });
});
