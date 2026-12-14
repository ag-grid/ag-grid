import { TestGridsManager } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, PaginationModule, ValidationModule, enableDevValidations } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

describe('deprecated v33 grid options', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, PaginationModule, ValidationModule],
    });
    let warnSpy: MockInstance;
    let errorSpy: MockInstance;

    beforeEach(() => {
        enableDevValidations({ throwOn: [] });
        gridsManager.reset();
        warnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        errorSpy = vitest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        gridsManager.reset();
        warnSpy.mockRestore();
        errorSpy.mockRestore();
    });

    const warned = (text: string) => warnSpy.mock.calls.filter((args) => args.join(' ').includes(text));

    describe('single child groups', () => {
        const rowData = [
            { id: '1', department: 'Engineering', team: 'Frontend', name: 'Alice' },
            { id: '2', department: 'Engineering', team: 'Backend', name: 'Bob' },
            { id: '3', department: 'Marketing', team: 'Digital', name: 'Charlie' },
        ];

        const createGrid = (options: GridOptions) =>
            gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'department', rowGroup: true, hide: true },
                    { field: 'team', rowGroup: true, hide: true },
                    { field: 'name' },
                ],
                animateRows: false,
                groupDefaultExpanded: -1,
                rowData,
                getRowId: (params) => params.data.id,
                ...options,
            });

        const displayedIds = (api: GridApi) =>
            Array.from({ length: api.getDisplayedRowCount() }, (_, i) => api.getDisplayedRowAtIndex(i)!.id);

        test('groupRemoveSingleChildren hides every single-child group', () => {
            const api = createGrid({ groupRemoveSingleChildren: true });

            expect(displayedIds(api)).toEqual(['row-group-department-Engineering', '1', '2', '3']);
        });

        test('groupRemoveLowestSingleChildren hides only single-child leaf groups', () => {
            const api = createGrid({
                groupRemoveLowestSingleChildren: true,
                rowData: [rowData[0], rowData[2]],
            });

            expect(displayedIds(api)).toEqual([
                'row-group-department-Engineering',
                '1',
                'row-group-department-Marketing',
                '3',
            ]);
        });

        test('groupRemoveSingleChildren paginates child rows', () => {
            const api = createGrid({
                groupRemoveSingleChildren: true,
                pagination: true,
                paginationPageSize: 10,
            });

            expect(api.paginationGetRowCount()).toBe(4);
        });
    });

    describe('group column visibility', () => {
        const createGrid = (options: GridOptions) =>
            gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'athlete' }, { field: 'country', enableRowGroup: true }],
                rowData: [{ athlete: 'Michael Phelps', country: 'United States' }],
                ...options,
            });

        test('suppressRowGroupHidesColumns keeps the column visible when grouped', () => {
            const api = createGrid({ suppressRowGroupHidesColumns: true });
            api.addRowGroupColumns(['country']);
            expect(api.getColumn('country')!.isVisible()).toBe(true);
        });

        test('suppressMakeColumnVisibleAfterUnGroup keeps the column hidden when ungrouped', () => {
            const api = createGrid({ suppressMakeColumnVisibleAfterUnGroup: true });
            api.addRowGroupColumns(['country']);
            api.removeRowGroupColumns(['country']);
            expect(api.getColumn('country')!.isVisible()).toBe(false);
        });
    });

    describe('grid level sorting options', () => {
        const rowData = [{ n: 2 }, { n: 1 }];

        const createGrid = (options: GridOptions): GridApi =>
            gridsManager.createGrid('myGrid', { columnDefs: [{ colId: 'n', field: 'n' }], rowData, ...options });

        const header = (api: GridApi) =>
            TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>('.ag-header-cell[col-id="n"]')!;

        const clickHeader = (api: GridApi) =>
            header(api)
                .querySelector('.ag-header-cell-label')!
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));

        const sort = (api: GridApi) => api.getColumnState().find((s) => s.colId === 'n')!.sort ?? null;

        const noSortIconShown = (api: GridApi) =>
            !header(api).querySelector('.ag-sort-none-icon')!.classList.contains('ag-hidden');

        test('grid sortingOrder drives the header click cycle', () => {
            const api = createGrid({ sortingOrder: ['desc', 'asc', null] });

            const cycle: unknown[] = [];
            for (let i = 0; i < 3; i++) {
                clickHeader(api);
                cycle.push(sort(api));
            }
            expect(cycle).toEqual(['desc', 'asc', null]);
        });

        test('colDef sortingOrder overrides the grid sortingOrder', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'n', field: 'n', sortingOrder: ['asc', null] }],
                rowData,
                sortingOrder: ['desc', 'asc', null],
            });

            clickHeader(api);
            expect(sort(api)).toBe('asc');
            clickHeader(api);
            expect(sort(api)).toBe(null);
        });

        test('sortingOrder set after init takes effect', () => {
            const api = createGrid({});

            clickHeader(api);
            expect(sort(api)).toBe('asc');
            clickHeader(api);
            expect(sort(api)).toBe('desc');
            clickHeader(api);
            expect(sort(api)).toBe(null);

            api.setGridOption('sortingOrder', ['desc', null]);

            clickHeader(api);
            expect(sort(api)).toBe('desc');
            clickHeader(api);
            expect(sort(api)).toBe(null);
        });

        test('invalid grid sortingOrder warns #324', () => {
            createGrid({ sortingOrder: ['up'] } as unknown as GridOptions);
            expect(warned('warning #324')).toHaveLength(1);
        });

        test('empty grid sortingOrder warns #325', () => {
            createGrid({ sortingOrder: [] });
            expect(warned('warning #325')).toHaveLength(1);
        });

        test('unSortIcon shows the no-sort icon and updates live', () => {
            const api = createGrid({ unSortIcon: true });
            expect(noSortIconShown(api)).toBe(true);

            api.setGridOption('unSortIcon', false);
            expect(noSortIconShown(api)).toBe(false);

            api.setGridOption('unSortIcon', true);
            expect(noSortIconShown(api)).toBe(true);
        });
    });

    test.each([
        'groupRemoveSingleChildren',
        'groupRemoveLowestSingleChildren',
        'suppressRowGroupHidesColumns',
        'suppressMakeColumnVisibleAfterUnGroup',
        'unSortIcon',
        'sortingOrder',
    ])('%s logs deprecation warning #306', (option) => {
        const value = option === 'sortingOrder' ? ['asc', 'desc'] : true;
        gridsManager.createGrid('myGrid', { columnDefs: [], rowData: [], [option]: value } as GridOptions);

        expect(warned(`\`${option}\` is deprecated`).length).toBeGreaterThanOrEqual(1);
        expect(warned('warning #306').length).toBeGreaterThanOrEqual(1);
    });
});
