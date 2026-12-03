import { GridColumns, GridRows, assertSelectedRowsByIndex, asyncSetTimeout } from 'ag-test-utils';
import { test } from 'vitest';

import { LocaleModule } from 'ag-grid-community';

import {
    columnDefs,
    createGrid,
    createGridAndWait,
    groupGridOptions,
    rowData,
    setupRowSelectionSuite,
} from './rowSelectionHarness';
import { holdSpaceKey, releaseSpaceKey } from './utils';

describe('Row Selection Grid Options', () => {
    describe('Basic Interactions', () => {
        setupRowSelectionSuite();

        describe('Header checkbox selection', () => {
            test('can be used to select and deselect all rows', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', headerCheckbox: true },
                });
                await new GridColumns(api, `can be used to select and deselect all rows setup`).checkColumns(`
                    CENTER
                    ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                    └── sport "Sport" width:200
                `);
                await new GridRows(api, `can be used to select and deselect all rows setup`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF id:3 sport:"cricket"
                    ├── LEAF id:4 sport:"golf"
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([0, 1, 2, 3, 4, 5, 6], api);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([], api);
                await new GridRows(api, `can be used to select and deselect all rows final state`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF id:3 sport:"cricket"
                    ├── LEAF id:4 sport:"golf"
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);
            });

            test('holding SPACE on the focused header selects all rows once, when SPACE is released', async () => {
                const [api] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', headerCheckbox: true },
                });
                api.setFocusedHeader('ag-Grid-SelectionColumn');
                await asyncSetTimeout(0);
                const headerCell = document.querySelector<HTMLElement>(
                    '.ag-header-cell[col-id="ag-Grid-SelectionColumn"]'
                )!;

                holdSpaceKey(headerCell);
                assertSelectedRowsByIndex([], api);

                releaseSpaceKey(headerCell);
                assertSelectedRowsByIndex([0, 1, 2, 3, 4, 5, 6], api);
            });

            test('can select multiple pages of data', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', headerCheckbox: true },
                    pagination: true,
                    paginationPageSize: 5,
                    paginationPageSizeSelector: false,
                });

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([0, 1, 2, 3, 4, 5, 6], api);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([], api);
                await new GridRows(api, `can select multiple pages of data final state`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF id:3 sport:"cricket"
                    ├── LEAF id:4 sport:"golf"
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);
            });

            test('can select only current page of data', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: {
                        mode: 'multiRow',
                        headerCheckbox: true,
                        selectAll: 'currentPage',
                    },
                    pagination: true,
                    paginationPageSize: 5,
                    paginationPageSizeSelector: false,
                });

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([0, 1, 2, 3, 4], api);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([], api);
                await new GridRows(api, `can select only current page of data final state`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF id:3 sport:"cricket"
                    ├── LEAF id:4 sport:"golf"
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);
            });

            test('can select only filtered data', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: {
                        mode: 'multiRow',
                        headerCheckbox: true,
                        selectAll: 'filtered',
                    },
                    pagination: true,
                    paginationPageSize: 5,
                    paginationPageSizeSelector: false,
                });

                api.setGridOption('quickFilterText', 'ing');
                await new GridColumns(api, `can select only filtered data after setGridOption quickFilterText`)
                    .checkColumns(`
                        CENTER
                        ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                        └── sport "Sport" width:200
                    `);
                await new GridRows(api, `can select only filtered data after setGridOption quickFilterText`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([0, 1], api);

                api.setGridOption('quickFilterText', '');
                await new GridColumns(api, `can select only filtered data after setGridOption quickFilterText #2`)
                    .checkColumns(`
                        CENTER
                        ├── ag-Grid-SelectionColumn width:50 !resizable !sortable suppressMovable lockPosition:left
                        └── sport "Sport" width:200
                    `);
                await new GridRows(api, `can select only filtered data after setGridOption quickFilterText #2`).check(
                    `
                        ROOT id:ROOT_NODE_ID
                        ├── LEAF id:0 sport:"football"
                        ├── LEAF id:1 sport:"rugby"
                        ├── LEAF id:2 sport:"tennis"
                        ├── LEAF id:3 sport:"cricket"
                        ├── LEAF id:4 sport:"golf"
                        ├── LEAF selected id:5 sport:"swimming"
                        └── LEAF selected id:6 sport:"rowing"
                    `
                );

                assertSelectedRowsByIndex([5, 6], api);
            });

            test('indeterminate selection state transitions to select all', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: { mode: 'multiRow', headerCheckbox: true },
                });

                actions.selectRowsByIndex([3], false);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([3, 0, 1, 2, 4, 5, 6], api);
                await new GridRows(api, `indeterminate selection state transitions to select all final state`).check(
                    `
                        ROOT id:ROOT_NODE_ID
                        ├── LEAF selected id:0 sport:"football"
                        ├── LEAF selected id:1 sport:"rugby"
                        ├── LEAF selected id:2 sport:"tennis"
                        ├── LEAF selected id:3 sport:"cricket"
                        ├── LEAF selected id:4 sport:"golf"
                        ├── LEAF selected id:5 sport:"swimming"
                        └── LEAF selected id:6 sport:"rowing"
                    `
                );
            });

            test('un-selectable rows are not part of the selection', async () => {
                const [api, actions] = createGrid({
                    columnDefs,
                    rowData,
                    rowSelection: {
                        mode: 'multiRow',
                        headerCheckbox: true,
                        isRowSelectable: (node) => node.data?.sport !== 'football',
                    },
                });
                await new GridRows(api, `un-selectable rows are not part of the selection setup`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF 🚫 id:0 sport:"football"
                    ├── LEAF id:1 sport:"rugby"
                    ├── LEAF id:2 sport:"tennis"
                    ├── LEAF id:3 sport:"cricket"
                    ├── LEAF id:4 sport:"golf"
                    ├── LEAF id:5 sport:"swimming"
                    └── LEAF id:6 sport:"rowing"
                `);

                actions.toggleHeaderCheckboxByIndex(0);
                assertSelectedRowsByIndex([1, 2, 3, 4, 5, 6], api);
                await new GridRows(api, `un-selectable rows are not part of the selection final state`).check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF 🚫 id:0 sport:"football"
                    ├── LEAF selected id:1 sport:"rugby"
                    ├── LEAF selected id:2 sport:"tennis"
                    ├── LEAF selected id:3 sport:"cricket"
                    ├── LEAF selected id:4 sport:"golf"
                    ├── LEAF selected id:5 sport:"swimming"
                    └── LEAF selected id:6 sport:"rowing"
                `);
            });

            test.skip('header checkbox is refreshed once per rows refresh, page change and selection change', () => {
                let refreshes = 0;
                const [api] = createGrid(
                    {
                        columnDefs,
                        rowData,
                        getRowId: (params) => params.data.sport,
                        rowSelection: { mode: 'multiRow', headerCheckbox: true },
                        pagination: true,
                        paginationPageSize: 5,
                        paginationPageSizeSelector: false,
                        getLocaleText: (params) => {
                            if (params.key === 'ariaRowSelectAll') {
                                ++refreshes;
                            }
                            return params.defaultValue;
                        },
                    },
                    { modules: [LocaleModule] }
                );
                const count = (action: () => void) => {
                    refreshes = 0;
                    action();
                    return refreshes;
                };

                expect({
                    rowData: count(() =>
                        api.setGridOption(
                            'rowData',
                            rowData.map((row) => ({ ...row }))
                        )
                    ),
                    transaction: count(() => api.applyTransaction({ add: [{ sport: 'polo' }] })),
                    quickFilter: count(() => api.setGridOption('quickFilterText', 'o')),
                    page: count(() => api.paginationGoToPage(1)),
                    selection: count(() => api.getRowNode('golf')!.setSelected(true)),
                }).toEqual({ rowData: 1, transaction: 1, quickFilter: 1, page: 1, selection: 1 });
            });

            describe('header checkbox state follows each select-all mode', () => {
                const sports = ['golf', 'tennis', 'polo', 'golf', 'tennis', 'polo', 'golf', 'tennis', 'polo', 'golf'];
                const makeRows = (selectable: boolean) =>
                    sports.map((sport, i) => ({ id: String(i), sport, selectable }));
                const headerState = () => {
                    const input = document.querySelector<HTMLInputElement>('#myGrid .ag-header-select-all input')!;
                    let value = input.checked ? 'checked' : 'unchecked';
                    if (input.indeterminate) {
                        value = 'indeterminate';
                    }
                    return input.disabled ? value + ' disabled' : value;
                };
                const createModeGrid = (selectAll: 'all' | 'filtered' | 'currentPage') =>
                    createGrid({
                        columnDefs,
                        rowData: makeRows(false),
                        getRowId: (params) => params.data.id,
                        rowSelection: {
                            mode: 'multiRow',
                            headerCheckbox: true,
                            selectAll,
                            isRowSelectable: (node) => node.data?.selectable === true,
                        },
                        pagination: true,
                        paginationPageSize: 4,
                        paginationPageSizeSelector: false,
                    });

                test('all', () => {
                    const [api] = createModeGrid('all');
                    const states = [headerState()];
                    api.setGridOption('rowData', makeRows(true));
                    states.push(headerState());
                    api.getRowNode('1')!.setSelected(true);
                    states.push(headerState());
                    api.setGridOption('quickFilterText', 'tennis');
                    states.push(headerState());
                    api.applyTransaction({ remove: [{ id: '0' }, { id: '2' }, { id: '3' }, { id: '5' }] });
                    states.push(headerState());
                    api.selectAll('all');
                    states.push(headerState());
                    api.applyTransaction({ add: [{ id: '10', sport: 'golf', selectable: false }] });
                    states.push(headerState());
                    api.applyTransaction({ add: [{ id: '11', sport: 'golf', selectable: true }] });
                    states.push(headerState());
                    expect(states).toEqual([
                        'unchecked disabled',
                        'unchecked',
                        'indeterminate',
                        'indeterminate',
                        'indeterminate',
                        'checked',
                        'checked',
                        'indeterminate',
                    ]);
                });

                test('filtered', () => {
                    const [api] = createModeGrid('filtered');
                    api.setGridOption('rowData', makeRows(true));
                    api.getRowNode('1')!.setSelected(true);
                    const states = [headerState()];
                    api.setGridOption('quickFilterText', 'golf');
                    states.push(headerState());
                    api.selectAll('filtered');
                    states.push(headerState());
                    api.applyTransaction({ add: [{ id: '10', sport: 'golf', selectable: true }] });
                    states.push(headerState());
                    api.applyTransaction({ remove: [{ id: '10' }] });
                    states.push(headerState());
                    api.setGridOption('quickFilterText', '');
                    states.push(headerState());
                    api.setGridOption('rowData', makeRows(false));
                    states.push(headerState());
                    expect(states).toEqual([
                        'indeterminate',
                        'unchecked',
                        'checked',
                        'indeterminate',
                        'checked',
                        'indeterminate',
                        'unchecked disabled',
                    ]);
                });

                test('currentPage', () => {
                    const [api] = createModeGrid('currentPage');
                    api.setGridOption('rowData', makeRows(true));
                    api.getRowNode('1')!.setSelected(true);
                    const states = [headerState()];
                    api.paginationGoToPage(1);
                    states.push(headerState());
                    api.selectAll('currentPage');
                    states.push(headerState());
                    api.paginationGoToPage(0);
                    states.push(headerState());
                    api.setGridOption('paginationPageSize', 2);
                    states.push(headerState());
                    api.paginationGoToPage(2);
                    states.push(headerState());
                    api.setGridOption('pagination', false);
                    states.push(headerState());
                    expect(states).toEqual([
                        'indeterminate',
                        'unchecked',
                        'checked',
                        'indeterminate',
                        'indeterminate',
                        'checked',
                        'indeterminate',
                    ]);
                });
            });

            test('grand total row does not affect selected state when selectAll = "currentPage"', async () => {
                const [, actions] = await createGridAndWait({
                    ...groupGridOptions,
                    grandTotalRow: 'bottom',
                    rowSelection: { mode: 'multiRow', selectAll: 'currentPage' },
                });

                const checkbox = actions.getHeaderCheckboxByIndex(0);

                actions.toggleHeaderCheckboxByIndex(0);
                expect((checkbox as any).checked).toBe(true);

                actions.toggleHeaderCheckboxByIndex(0);
                expect((checkbox as any).checked).toBe(false);
            });
        });
    });
});
