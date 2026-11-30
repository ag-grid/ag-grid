import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';

describe('Column identity & id allocation', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });
    describe('column groups without groupId across a columnDefs update', () => {
        // Each call builds fresh definition objects, as a framework wrapper or a re-render does.
        const leaf = (field: string, extra: Partial<ColDef> = {}): ColDef => ({ field, ...extra });
        const plainDefs = (): (ColDef | ColGroupDef)[] => [
            leaf('a'),
            { headerName: 'G', children: [leaf('c'), leaf('d')] },
        ];
        const groupDefs = (groupExtra: Partial<ColGroupDef>, ...children: ColDef[]): (ColDef | ColGroupDef)[] => [
            leaf('a'),
            { headerName: 'G', children, ...groupExtra },
        ];
        const provided = (api: GridApi, colId: string) => api.getColumn(colId)!.getOriginalParent()!;
        const headerGroupCells = (api: GridApi) =>
            Array.from(
                getGridElement(api)!.querySelectorAll<HTMLElement>(
                    '.ag-header-group-cell:not(.ag-header-group-cell-no-group)'
                )
            );
        const update = async (api: GridApi, columnDefs: (ColDef | ColGroupDef)[]) => {
            api.setGridOption('columnDefs', columnDefs);
            await asyncSetTimeout(0);
        };
        const createAndRender = async (columnDefs: (ColDef | ColGroupDef)[], groupCells = 1) => {
            const api = gridsManager.createGrid('myGrid', { columnDefs });
            await waitFor(() => expect(headerGroupCells(api).length).toBe(groupCells), { timeout: 1000 });
            return api;
        };

        test('a group given marryChildren is a new group, and so is one that drops it', async () => {
            const api = await createAndRender(plainDefs());
            const groupBefore = provided(api, 'c');

            await update(api, groupDefs({ marryChildren: true }, leaf('c'), leaf('d')));
            const married = provided(api, 'c');
            await update(api, groupDefs({}, leaf('c'), leaf('d')));

            expect([married === groupBefore, provided(api, 'c') === married]).toEqual([false, false]);
        });
        describe('which old group a group without groupId takes', () => {
            // the nearest group above a column that is not padding
            const groupAbove = (api: GridApi, colId: string) => {
                let group = api.getColumn(colId)!.getOriginalParent();
                while (group?.isPadding()) {
                    group = group.getOriginalParent();
                }
                return group!;
            };

            test('a group without groupId takes neither the group nor the open state of an old group with a groupId holding its columns', async () => {
                const children = () => [leaf('a'), leaf('b', { columnGroupShow: 'open' })];
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [{ groupId: 'g', headerName: 'G', children: children() }],
                });
                const before = groupAbove(api, 'a');
                api.setColumnGroupOpened('g', true);
                await asyncSetTimeout(0);

                await update(api, [{ headerName: 'H', children: children() }]);

                expect([groupAbove(api, 'a') === before, groupAbove(api, 'a').isExpanded()]).toEqual([false, false]);
            });
        });
    });
});
