import { waitFor } from '@testing-library/dom';
import { DragEventDispatcher, GridColumns, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { afterEach, assert, describe, expect, onTestFinished, test } from 'vitest';

import type {
    ColDef,
    ColGroupDef,
    GridApi,
    GridOptions,
    HeaderStyle,
    IHeaderComp,
    IHeaderParams,
    SideBarDef,
} from 'ag-grid-community';
import {
    AgColumn,
    AllCommunityModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    RowSelectionModule,
    TextFilterModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import {
    AllEnterpriseModule,
    ColumnsToolPanelModule,
    PivotModule,
    RowGroupingModule,
    ShowValuesAsModule,
    SideBarModule,
    TreeDataModule,
} from 'ag-grid-enterprise';

const modules = [ClientSideRowModelModule, ColumnApiModule];

describe('header cell reuse', () => {
    const gridsManager = new TestGridsManager({ modules });
    afterEach(() => gridsManager.reset());

    const headerCell = (root: HTMLElement, colId: string) =>
        root.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"]`);

    test.each(['setColumnsPinned', 'applyColumnState'] as const)(
        '%s refreshes pinned header styles and classes without recreating headers',
        async (method) => {
            const styleCalls: string[] = [];
            const classCalls: string[] = [];
            const api = await gridsManager.createGridAndWait(
                'reuse',
                {
                    defaultColDef: {
                        filter: 'agTextColumnFilter',
                        floatingFilter: true,
                        headerStyle: ({ column, floatingFilter }) => {
                            const pinned = column!.getPinned() ?? 'none';
                            styleCalls.push(`${column!.getColId()}:${floatingFilter}:${pinned}`);
                            return { '--pinned-side': String(pinned) };
                        },
                        headerClass: ({ column, floatingFilter }) => {
                            const pinned = column!.getPinned() ?? 'none';
                            classCalls.push(`${column!.getColId()}:${floatingFilter}:${pinned}`);
                            return `pinned-${pinned}`;
                        },
                    },
                    columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
                    rowData: [{ a: 'A', b: 'B', c: 'C' }],
                },
                { modules: [TextFilterModule] }
            );
            const root = document.getElementById('reuse')!;
            const headers = Array.from(root.querySelectorAll<HTMLElement>('.ag-header-cell[col-id]'));
            expect(headers).toHaveLength(6);

            for (const pinned of ['left', 'right', null] as const) {
                styleCalls.length = 0;
                classCalls.length = 0;

                if (method === 'setColumnsPinned') {
                    api.setColumnsPinned(['a', 'b'], pinned);
                } else {
                    api.applyColumnState({
                        state: [
                            { colId: 'a', pinned },
                            { colId: 'b', pinned },
                        ],
                    });
                }

                const side = pinned ?? 'none';
                expect(styleCalls.sort()).toEqual([
                    `a:false:${side}`,
                    `a:true:${side}`,
                    `b:false:${side}`,
                    `b:true:${side}`,
                ]);
                expect(classCalls.sort()).toEqual([
                    `a:false:${side}`,
                    `a:true:${side}`,
                    `b:false:${side}`,
                    `b:true:${side}`,
                ]);
                for (const header of headers) {
                    expect(root.contains(header)).toBe(true);
                    const expectedSide = header.getAttribute('col-id') === 'c' ? 'none' : side;
                    expect(header.style.getPropertyValue('--pinned-side')).toBe(expectedSide);
                    expect(Array.from(header.classList).filter((name) => name.startsWith('pinned-'))).toEqual([
                        `pinned-${expectedSide}`,
                    ]);
                }
            }
        }
    );

    test.each(['setColumnsPinned', 'applyColumnState'] as const)(
        '%s refreshes expandable group header styles without recreating headers',
        async (method) => {
            const styleCalls: string[] = [];
            const api = await gridsManager.createGridAndWait('reuse', {
                defaultColGroupDef: {
                    headerStyle: ({ columnGroup }) => {
                        const pinned = columnGroup!.getPinned();
                        styleCalls.push(`${columnGroup!.getGroupId()}:${pinned}`);
                        return { backgroundColor: pinned === 'left' ? 'orange' : 'unset' };
                    },
                },
                columnDefs: [
                    { groupId: 'name', children: [{ field: 'athlete' }, { field: 'country' }] },
                    {
                        groupId: 'sports',
                        children: [
                            { columnGroupShow: 'closed', field: 'total' },
                            { columnGroupShow: 'open', field: 'gold' },
                            { columnGroupShow: 'open', field: 'silver' },
                            { columnGroupShow: 'open', field: 'bronze' },
                        ],
                    },
                ],
                rowData: [{ athlete: 'A', country: 'B', total: 3, gold: 1, silver: 1, bronze: 1 }],
            });
            const root = document.getElementById('reuse')!;
            const header = root.querySelector<HTMLElement>('.ag-header-group-cell[col-id="sports_0"]')!;
            const colIds = ['total', 'gold', 'silver', 'bronze'];

            for (const expanded of [false, true]) {
                api.setColumnGroupOpened('sports', expanded);
                for (const pinned of ['left', null, 'right', 'left', null] as const) {
                    styleCalls.length = 0;
                    if (method === 'setColumnsPinned') {
                        api.setColumnsPinned(colIds, pinned);
                    } else {
                        api.applyColumnState({ state: colIds.map((colId) => ({ colId, pinned })) });
                    }

                    expect(styleCalls).toEqual([`sports:${pinned}`]);
                    expect(root.contains(header)).toBe(true);
                    expect(header.style.backgroundColor).toBe(pinned === 'left' ? 'orange' : 'unset');
                }
            }
        }
    );

    test('refreshes nested group styles and removes stale keys when pinned groups split and merge', async () => {
        const api = await gridsManager.createGridAndWait('reuse', {
            defaultColGroupDef: {
                headerStyle: ({ columnGroup }) => {
                    const pinned = columnGroup!.getPinned();
                    return pinned ? { backgroundColor: pinned === 'left' ? 'orange' : 'green' } : undefined;
                },
            },
            columnDefs: [
                {
                    groupId: 'outer',
                    children: [
                        {
                            groupId: 'inner',
                            children: [{ field: 'a', pinned: 'left' }, { field: 'b', pinned: 'right' }, { field: 'c' }],
                        },
                    ],
                },
            ],
            rowData: [{ a: 'A', b: 'B', c: 'C' }],
        });
        const root = document.getElementById('reuse')!;
        const expectGroupStyles = (backgrounds: string[]) => {
            for (const groupId of ['outer', 'inner']) {
                const headers = root.querySelectorAll<HTMLElement>(`.ag-header-group-cell[col-id^="${groupId}_"]`);
                expect(headers).toHaveLength(backgrounds.length);
                for (const [index, background] of backgrounds.entries()) {
                    const header = root.querySelector<HTMLElement>(
                        `.ag-header-group-cell[col-id="${groupId}_${index}"]`
                    );
                    expect(header?.style.backgroundColor).toBe(background);
                }
            }
        };

        expectGroupStyles(['orange', 'green', '']);
        // Removing the left fragment reuses its header for the unchanged right-pinned column.
        api.setColumnsPinned(['a'], null);
        expectGroupStyles(['green', '']);
        api.setColumnsPinned(['b'], null);
        expectGroupStyles(['']);
        api.setColumnsPinned(['c'], 'left');
        expectGroupStyles(['orange', '']);
        api.setColumnsPinned(['a', 'b'], 'left');
        expectGroupStyles(['orange']);
        api.setColumnsPinned(['a', 'b', 'c'], null);
        expectGroupStyles(['']);
    });

    test('a pin restyles the group headers whose section changes, and none staying in its section', async () => {
        const styledFor: string[] = [];
        const api = await gridsManager.createGridAndWait('reuse', {
            columnDefs: [
                {
                    groupId: 'g',
                    headerStyle: (params) => {
                        styledFor.push(String(params.columnGroup!.getPinned()));
                        return undefined;
                    },
                    children: [{ field: 'a', pinned: 'left' }, { field: 'b' }, { field: 'c' }],
                },
            ],
            rowData: [{ a: 'A', b: 'B', c: 'C' }],
        });
        styledFor.length = 0;

        // b joins the left fragment and leaves the centre one: both stay in their section
        api.setColumnsPinned(['b'], 'left');
        expect(styledFor).toEqual([]);

        // one fragment is left, its header the one that was pinned left
        api.setColumnsPinned(['a', 'b'], null);
        expect(styledFor).toEqual(['null']);
    });

    test('a header created for a pinned column or a column group asks its headerStyle once', async () => {
        const calls = new Map<string, number>();
        const count = (id: string) => {
            calls.set(id, (calls.get(id) ?? 0) + 1);
            return undefined;
        };
        await gridsManager.createGridAndWait('reuse', {
            defaultColDef: { headerStyle: (params) => count(params.column!.getColId()) },
            columnDefs: [
                { field: 'a', pinned: 'left' },
                { field: 'b', pinned: 'right' },
                { field: 'c' },
                {
                    groupId: 'g',
                    headerStyle: () => count('group g'),
                    children: [{ field: 'd' }, { field: 'e', columnGroupShow: 'open' }],
                },
            ],
            rowData: [{ a: 1, b: 2, c: 3, d: 4, e: 5 }],
        });

        expect([...calls].sort()).toEqual([
            ['a', 1],
            ['b', 1],
            ['c', 1],
            ['d', 1],
            ['group g', 1],
        ]);
    });

    test.each<HeaderStyle | null | undefined>([undefined, null, {}, { color: 'green' }])(
        'removes stale header styles when unpinning returns %j',
        async (unpinnedStyle) => {
            const pinnedStyle = Object.freeze({ backgroundColor: 'orange', '--pinned': 'yes' });
            const api = await gridsManager.createGridAndWait(
                'reuse',
                {
                    defaultColDef: {
                        filter: 'agTextColumnFilter',
                        floatingFilter: true,
                        headerStyle: ({ column }) => (column!.isPinned() ? pinnedStyle : unpinnedStyle),
                    },
                    columnDefs: [{ field: 'a' }, { field: 'b' }],
                    rowData: [{ a: 'A', b: 'B' }],
                },
                { modules: [TextFilterModule] }
            );
            const root = document.getElementById('reuse')!;
            const headers = Array.from(root.querySelectorAll<HTMLElement>('.ag-header-cell[col-id]'));
            expect(headers).toHaveLength(4);
            const widths = headers.map((header) => header.style.width);
            expect(widths.every(Boolean)).toBe(true);

            for (const pinned of ['left', null, 'right', null] as const) {
                api.setColumnsPinned(['a', 'b'], pinned);

                for (const [index, header] of headers.entries()) {
                    expect(root.contains(header)).toBe(true);
                    expect(header.style.backgroundColor).toBe(pinned ? 'orange' : '');
                    expect(header.style.getPropertyValue('--pinned')).toBe(pinned ? 'yes' : '');
                    expect(header.style.color).toBe(pinned ? '' : (unpinnedStyle?.color ?? ''));
                    expect(header.style.width).toBe(widths[index]);
                }
            }
        }
    );

    test('applies a retained shorthand after removing an old longhand header style', async () => {
        const api = await gridsManager.createGridAndWait('reuse', {
            columnDefs: [
                {
                    field: 'a',
                    headerStyle: ({ column }): HeaderStyle =>
                        column!.isPinned()
                            ? { border: '1px solid black', borderBottom: '3px solid orange' }
                            : { border: '1px solid black' },
                },
            ],
            rowData: [{ a: 'A' }],
        });
        const header = headerCell(document.getElementById('reuse')!, 'a')!;
        const initialBorder = header.style.borderBottom;
        expect(initialBorder).not.toBe('');

        for (const pinned of ['left', null, 'right', null] as const) {
            api.setColumnsPinned(['a'], pinned);
            expect(header.style.borderBottom).toBe(pinned ? '3px solid orange' : initialBorder);
        }
    });

    test('heavy hide/show churn keeps the final rendering correct', async () => {
        const columnDefs: ColDef[] = [];
        for (let i = 0; i < 30; i++) {
            columnDefs.push({ colId: `c${i}`, field: `c${i}`, hide: i !== 0 });
        }
        const api = gridsManager.createGrid('reuse', { columnDefs, rowData: [{ c0: 1 }] });
        const root = document.getElementById('reuse')!;
        const allIds = columnDefs.map((c) => c.colId!);

        // Slide a one-column visible window across all columns.
        for (let i = 1; i < 30; i++) {
            api.setColumnsVisible(allIds, false);
            api.setColumnsVisible([allIds[i]], true);
        }

        api.setColumnsVisible(allIds, true);
        const rendered = Array.from(root.querySelectorAll<HTMLElement>('.ag-header-cell[col-id]'))
            .map((e) => e.getAttribute('col-id'))
            .sort();
        expect(rendered).toEqual(allIds.slice().sort());
        await new GridColumns(api, 'all columns shown after churn').checkColumns(`
            CENTER
            ├── c0 "C0" width:200
            ├── c1 "C1" width:200
            ├── c2 "C2" width:200
            ├── c3 "C3" width:200
            ├── c4 "C4" width:200
            ├── c5 "C5" width:200
            ├── c6 "C6" width:200
            ├── c7 "C7" width:200
            ├── c8 "C8" width:200
            ├── c9 "C9" width:200
            ├── c10 "C10" width:200
            ├── c11 "C11" width:200
            ├── c12 "C12" width:200
            ├── c13 "C13" width:200
            ├── c14 "C14" width:200
            ├── c15 "C15" width:200
            ├── c16 "C16" width:200
            ├── c17 "C17" width:200
            ├── c18 "C18" width:200
            ├── c19 "C19" width:200
            ├── c20 "C20" width:200
            ├── c21 "C21" width:200
            ├── c22 "C22" width:200
            ├── c23 "C23" width:200
            ├── c24 "C24" width:200
            ├── c25 "C25" width:200
            ├── c26 "C26" width:200
            ├── c27 "C27" width:200
            ├── c28 "C28" width:200
            └── c29 "C29" width:200
        `);
    });

    test('removing a hidden column from the grid does not leave it rendered', async () => {
        const columnDefs: ColDef[] = [];
        for (let i = 0; i < 5; i++) {
            columnDefs.push({ colId: `c${i}`, field: `c${i}` });
        }
        const api = gridsManager.createGrid('reuse', { columnDefs, rowData: [{ c0: 1 }] });
        const root = document.getElementById('reuse')!;
        expect(headerCell(root, 'c4')).not.toBeNull();

        api.setColumnsVisible(['c4'], false);
        expect(headerCell(root, 'c4')).toBeNull();

        api.setGridOption('columnDefs', [
            { colId: 'c0', field: 'c0' },
            { colId: 'c1', field: 'c1' },
            { colId: 'c2', field: 'c2' },
            { colId: 'c3', field: 'c3' },
        ]);
        expect(headerCell(root, 'c4')).toBeNull();
        expect(headerCell(root, 'c0')).not.toBeNull();
        expect(headerCell(root, 'c3')).not.toBeNull();
        await new GridColumns(api, 'c4 removed from grid').checkColumns(`
            CENTER
            ├── c0 "C0" width:200
            ├── c1 "C1" width:200
            ├── c2 "C2" width:200
            └── c3 "C3" width:200
        `);
    });

    test('a pin refreshes only the pinned column header class and style, and a hide then show of another column refreshes neither', async () => {
        const calls: { class: Record<string, number>; style: Record<string, number> } = {
            class: { a: 0, b: 0 },
            style: { a: 0, b: 0 },
        };
        const resetCalls = () => {
            calls.class = { a: 0, b: 0 };
            calls.style = { a: 0, b: 0 };
        };
        const api = gridsManager.createGrid('reuse', {
            defaultColDef: {
                headerClass: (p) => {
                    ++calls.class[p.column!.getColId()];
                    return p.column!.getPinned() ? 'pinned-header' : 'free-header';
                },
                headerStyle: (p): HeaderStyle => {
                    ++calls.style[p.column!.getColId()];
                    return { '--pinned-side': String(p.column!.getPinned() ?? 'none') };
                },
            },
            columnDefs: [
                { colId: 'a', field: 'a' },
                { colId: 'b', field: 'b' },
            ],
            rowData: [{ a: 1, b: 2 }],
        });
        const root = document.getElementById('reuse')!;
        const classesOf = (colId: string) =>
            Array.from(headerCell(root, colId)?.classList ?? []).filter((name) => name.endsWith('-header'));
        await waitFor(() =>
            expect({ a: classesOf('a'), b: classesOf('b') }).toEqual({ a: ['free-header'], b: ['free-header'] })
        );
        resetCalls();

        api.setColumnsPinned(['b'], 'left');
        await waitFor(() => expect(classesOf('b')).toEqual(['pinned-header']));

        expect(calls).toEqual({ class: { a: 0, b: 1 }, style: { a: 0, b: 1 } });

        resetCalls();
        api.setColumnsVisible(['a'], false);
        api.setColumnsVisible(['a'], true);
        await waitFor(() => expect(headerCell(root, 'a')).not.toBeNull());
        await asyncSetTimeout(0);

        // a's own cell is rebuilt, so only b's counts are asserted
        expect({ class: calls.class.b, style: calls.style.b }).toEqual({ class: 0, style: 0 });
    });

    test('a column pinned while hidden, or by a listener on another column hiding, shows its pinned header class', async () => {
        const api = gridsManager.createGrid('reuse', {
            columnDefs: [
                { colId: 'a', field: 'a' },
                {
                    colId: 'b',
                    field: 'b',
                    headerClass: (p) => (p.column?.getPinned() ? 'pinned-header' : 'free-header'),
                },
            ],
            rowData: [{ a: 1, b: 2 }],
        });
        const root = document.getElementById('reuse')!;
        const classes = () =>
            Array.from(headerCell(root, 'b')?.classList ?? []).filter((name) => name.endsWith('-header'));
        await waitFor(() => expect(classes()).toEqual(['free-header']));

        api.setColumnsVisible(['b'], false);
        api.setColumnsPinned(['b'], 'left');
        api.setColumnsVisible(['b'], true);

        await waitFor(() => expect(classes()).toEqual(['pinned-header']));

        api.setColumnsPinned(['b'], null);
        await waitFor(() => expect(classes()).toEqual(['free-header']));
        api.getColumn('a')!.addEventListener('visibleChanged', () => api.setColumnsPinned(['b'], 'left'));

        api.setColumnsVisible(['a'], false);

        await waitFor(() => expect(classes()).toEqual(['pinned-header']));
        expect(api.getColumn('b')!.getPinned()).toBe('left');
    });

    test('a value column header kept across a tree data change names its aggregation function as a new grid does', async () => {
        const options = (treeData: boolean) => ({
            treeData,
            columnDefs: [{ field: 'name' }, { field: 'amount', aggFunc: 'sum' }],
            rowData: [
                { id: '1', path: ['a'], name: 'a', amount: 1 },
                { id: '2', path: ['a', 'b'], name: 'b', amount: 2 },
            ],
            getDataPath: (data: { path: string[] }) => data.path,
        });
        const text = () =>
            document.querySelector('#reuse .ag-header-cell[col-id="amount"] .ag-header-cell-text')?.textContent;
        const treeModules = { modules: [RowGroupingModule, TreeDataModule] };

        gridsManager.createGrid('reuse', options(true), treeModules);
        await waitFor(() => expect(text()).toBe('sum(Amount)'));
        gridsManager.reset();

        const api = gridsManager.createGrid('reuse', options(false), treeModules);
        await waitFor(() => expect(text()).toBe('Amount'));
        const header = headerCell(document.getElementById('reuse')!, 'amount');

        api.setGridOption('treeData', true);
        await waitFor(() => expect(text()).toBe('sum(Amount)'));

        api.setGridOption('treeData', false);
        await waitFor(() => expect(text()).toBe('Amount'));
        expect(headerCell(document.getElementById('reuse')!, 'amount') === header).toBe(true);
    });

    test('a tree data change redraws only the headers whose name changes: a custom header component on an unchanged name is neither refreshed nor created again', async () => {
        const calls = { inits: 0, refreshes: 0 };
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                ++calls.inits;
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                ++calls.refreshes;
                this.eGui.textContent = params.displayName;
                return true;
            }
        }
        const api = gridsManager.createGrid(
            'reuse',
            {
                treeData: false,
                columnDefs: [
                    { field: 'name', headerComponent: Header },
                    { field: 'amount', aggFunc: 'sum' },
                ],
                rowData: [
                    { id: '1', path: ['a'], name: 'a', amount: 1 },
                    { id: '2', path: ['a', 'b'], name: 'b', amount: 2 },
                ],
                getDataPath: (data: { path: string[] }) => data.path,
            },
            { modules: [RowGroupingModule, TreeDataModule] }
        );
        const root = document.getElementById('reuse')!;
        const amountText = () => headerCell(root, 'amount')?.querySelector('.ag-header-cell-text')?.textContent;
        const nameText = () => headerCell(root, 'name')?.textContent?.trim();
        await waitFor(() =>
            expect({ amount: amountText(), name: nameText() }).toEqual({ amount: 'Amount', name: 'Name' })
        );
        await asyncSetTimeout(0);
        const nameHeader = headerCell(root, 'name');
        const settled = { ...calls };
        expect(settled.inits).toBeGreaterThan(0);

        for (const treeData of [true, false]) {
            api.setGridOption('treeData', treeData);
            await waitFor(() => expect(amountText()).toBe(treeData ? 'sum(Amount)' : 'Amount'));
            await asyncSetTimeout(0);

            expect({
                calls: { ...calls },
                name: nameText(),
                nameKept: headerCell(root, 'name') === nameHeader,
            }).toEqual({
                calls: settled,
                name: 'Name',
                nameKept: true,
            });
        }
    });

    test('a value column header names its aggregation function while pivot mode is on, and drops it when it is turned off', async () => {
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [{ field: 'gold', headerName: 'Gold', aggFunc: 'sum' }],
                rowData: [{ gold: 1 }],
            },
            { modules: [AllCommunityModule, AllEnterpriseModule] }
        );
        const text = () =>
            document.querySelector('#reuse .ag-header-cell[col-id="gold"] .ag-header-cell-text')?.textContent;
        await waitFor(() => expect(text()).toBe('Gold'));

        api.setGridOption('pivotMode', true);
        await waitFor(() => expect(text()).toBe('sum(Gold)'));

        api.setGridOption('pivotMode', false);
        await waitFor(() => expect(text()).toBe('Gold'));
    });

    test('a custom group column redefined to show an unsorted row group column loses the sorted class it showed, from one sorted row group or from every row group', async () => {
        const defs = (shown: string | boolean): ColDef[] => [
            { colId: 'country', field: 'country', rowGroup: true, sort: 'asc', hide: true },
            { colId: 'sport', field: 'sport', rowGroup: true, hide: true },
            { colId: 'g', headerName: 'G', showRowGroup: shown, cellRenderer: 'agGroupCellRenderer' },
        ];
        const rowData = [
            { country: 'IE', sport: 's' },
            { country: 'FR', sport: 't' },
        ];
        const sortedClasses = () =>
            Array.from(
                document.querySelector('#reuse .ag-header-cell[col-id="g"] .ag-cell-label-container')?.classList ?? [
                    '<missing>',
                ]
            ).filter((name) => name.startsWith('ag-header-cell-sorted-'));

        const api = gridsManager.createGrid(
            'reuse',
            { columnDefs: defs('country'), rowData, groupDisplayType: 'custom' },
            { modules: [RowGroupingModule] }
        );
        await waitFor(() => expect(sortedClasses()).toEqual(['ag-header-cell-sorted-asc']));

        api.setGridOption('columnDefs', defs('sport'));
        await waitFor(() => expect(sortedClasses()).toEqual(['ag-header-cell-sorted-none']));

        api.setGridOption('columnDefs', defs(true));
        await waitFor(() => expect(sortedClasses()).toContain('ag-header-cell-sorted-mixed'));

        api.setGridOption('columnDefs', defs('sport'));
        await waitFor(() => expect(sortedClasses()).toEqual(['ag-header-cell-sorted-none']));
    });

    const headerText = (root: HTMLElement, colId: string) =>
        headerCell(root, colId)?.querySelector('.ag-header-cell-text')?.textContent;

    test("a column's own listeners find its header redrawn, also ones added before its header cell was drawn", async () => {
        const api = gridsManager.createGrid('reuse', {
            columnDefs: [{ colId: 'a', headerName: 'One', hide: true }, { colId: 'b' }],
            rowData: [{}],
        });
        const root = document.getElementById('reuse')!;
        const seen: (string | null | undefined)[] = [];
        const a = api.getColumn('a')!;
        a.addEventListener('colDefChanged', () => seen.push(headerText(root, 'a')));
        a.addEventListener('headerNameChanged', () => seen.push(headerText(root, 'a')));
        api.setColumnsVisible(['a'], true);
        await waitFor(() => expect(headerText(root, 'a')).toBe('One'));

        api.setGridOption('columnDefs', [{ colId: 'a', headerName: 'Two' }, { colId: 'b' }]);
        api.applyColumnState({ state: [{ colId: 'a', headerName: 'Three' }] });

        expect(seen).toEqual(['Two', 'Three']);
    });

    test("a column's own listener finds its header showing the name a direct rename set, and a listener on another column hiding renames it", async () => {
        const api = gridsManager.createGrid('reuse', {
            columnDefs: [{ colId: 'a', headerName: 'One' }, { colId: 'b' }],
            rowData: [{}],
        });
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerText(root, 'a')).toBe('One'));
        const column = api.getColumn('a');
        assert(column instanceof AgColumn);
        const seen: (string | null | undefined)[] = [];
        column.addEventListener('headerNameChanged', () => seen.push(headerText(root, 'a')));

        column.setHeaderNameOverride('Edited', 'uiColumnHeaderEdit');
        column.setHeaderNameOverride(null, 'uiColumnHeaderEdit');

        expect({ seen, shown: headerText(root, 'a') }).toEqual({ seen: ['Edited', 'One'], shown: 'One' });

        api.getColumn('b')!.addEventListener('visibleChanged', () => {
            api.applyColumnState({ state: [{ colId: 'a', headerName: 'Two' }] });
        });

        api.setColumnsVisible(['b'], false);

        expect(headerText(root, 'a')).toBe('Two');
    });

    test('a redefined column refreshes its header component once, and not again when another column is redefined', async () => {
        const refreshes: string[] = [];
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                refreshes.push(`${params.column.getColId()}:${params.displayName}`);
                return true;
            }
        }
        const columnDefs = (a: string, b: string): ColDef[] => [
            { colId: 'a', headerName: a, headerComponent: Header },
            { colId: 'b', headerName: b, headerComponent: Header },
        ];
        const api = gridsManager.createGrid('reuse', { columnDefs: columnDefs('A1', 'B1'), rowData: [{}] });
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerCell(root, 'b')?.textContent?.trim()).toBe('B1'));

        api.setGridOption('columnDefs', columnDefs('A2', 'B1'));
        expect(refreshes).toEqual(['a:A2']);

        api.setGridOption('columnDefs', columnDefs('A2', 'B2'));
        expect(refreshes).toEqual(['a:A2', 'b:B2']);
    });

    test('an options change redefining a column and changing a header option refreshes each header component once', async () => {
        const refreshes: string[] = [];
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                refreshes.push(`${params.column.getColId()}:${params.displayName}`);
                return true;
            }
        }
        const columnDefs = (a: string): ColDef[] => [
            { colId: 'a', headerName: a, headerComponent: Header },
            { colId: 'b', headerName: 'B', headerComponent: Header },
        ];
        const api = gridsManager.createGrid('reuse', { columnDefs: columnDefs('A1'), rowData: [{}] });
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerCell(root, 'b')?.textContent?.trim()).toBe('B'));

        api.updateGridOptions({ columnDefs: columnDefs('A2'), suppressMenuHide: true });
        expect(refreshes.sort()).toEqual(['a:A2', 'b:B']);

        refreshes.length = 0;
        api.updateGridOptions({ suppressMenuHide: false, columnDefs: columnDefs('A3') });
        expect(refreshes.sort()).toEqual(['a:A3', 'b:B']);
    });

    test('turning the advanced filter on and off keeps each header component, refreshing it once each time', async () => {
        const created: string[] = [];
        const refreshes: string[] = [];
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                created.push(params.column.getColId());
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                refreshes.push(params.column.getColId());
                return true;
            }
        }
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [
                    { colId: 'a', filter: true, floatingFilter: true, headerComponent: Header },
                    { colId: 'b', filter: true, headerComponent: Header },
                ],
                rowData: [{}],
            },
            { modules: [AllCommunityModule, AllEnterpriseModule] }
        );
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(created.sort()).toEqual(['a', 'b']));
        const steps: { created: string[]; refreshes: string[]; floatingFilters: number }[] = [];
        for (const enableAdvancedFilter of [true, false]) {
            created.length = 0;
            refreshes.length = 0;
            api.setGridOption('enableAdvancedFilter', enableAdvancedFilter);
            await asyncSetTimeout(0);
            steps.push({
                created: created.slice(),
                refreshes: refreshes.slice().sort(),
                floatingFilters: root.querySelectorAll('.ag-floating-filter').length,
            });
        }

        expect(steps).toEqual([
            { created: [], refreshes: ['a', 'b'], floatingFilters: 0 },
            { created: [], refreshes: ['a', 'b'], floatingFilters: 2 },
        ]);
    });

    /** Each header element's tag, classes, attributes and own text, in document order, less the generated ids. */
    const elementSignature = (el: Element): string => {
        const attributes = Array.from(el.attributes)
            .filter((attr) => !/^(id|comp-id|class|for|data-testid|aria-labelledby|aria-describedby)$/.test(attr.name))
            .map((attr) => `${attr.name}=${attr.value.split(';').sort().join(';')}`)
            .sort();
        const text = Array.from(el.childNodes, (node) => (node.nodeType === 3 ? node.textContent!.trim() : '')).join(
            ''
        );
        return [el.tagName, Array.from(el.classList).sort().join('.'), ...attributes, text].join(' ');
    };
    /** Each header element's signature, in document order. */
    const headerSignature = (root: HTMLElement): string[] =>
        Array.from(root.querySelector('.ag-header')!.querySelectorAll('*'), elementSignature);
    /** Each header cell's elements' signatures, the cells in column id order, so moved cells compare by column. */
    const headerCellSignatures = (root: HTMLElement): string[][] =>
        Array.from(root.querySelectorAll('.ag-header-cell[col-id]'))
            .sort((a, b) => a.getAttribute('col-id')!.localeCompare(b.getAttribute('col-id')!))
            .map((cell) => [cell, ...Array.from(cell.querySelectorAll('*'))].map(elementSignature));

    const autoGroupCheckbox = { mode: 'multiRow', checkboxLocation: 'autoGroupColumn' };
    test.each<[keyof GridOptions, unknown, unknown]>([
        ['suppressHeaderFocus', false, true],
        ['suppressHeaderFocus', true, false],
        ['suppressMovableColumns', false, true],
        ['suppressMovableColumns', true, false],
        ['suppressMenuHide', true, false],
        ['suppressMenuHide', false, true],
        ['suppressAggFuncInHeader', false, true],
        ['suppressAggFuncInHeader', true, false],
        ['enableAdvancedFilter', false, true],
        ['enableAdvancedFilter', true, false],
        ['cellSelection', false, { enableColumnSelection: true }],
        ['cellSelection', { enableColumnSelection: true }, false],
        ['rowSelection', undefined, { mode: 'multiRow' }],
        ['rowSelection', { mode: 'multiRow' }, undefined],
        [
            'rowSelection',
            { mode: 'multiRow', checkboxLocation: 'autoGroupColumn', headerCheckbox: false },
            autoGroupCheckbox,
        ],
        [
            'rowSelection',
            autoGroupCheckbox,
            { mode: 'multiRow', checkboxLocation: 'autoGroupColumn', headerCheckbox: false },
        ],
        ['groupHeaderHeight', undefined, 20],
        ['groupHeaderHeight', 0, undefined],
    ])(
        'a grid given %s %j then %j shows the header of a grid created with the latter',
        async (option, before, after) => {
            const gridOptions: GridOptions = {
                columnDefs: [
                    {
                        headerName: 'Group',
                        children: [
                            { field: 'a', filter: true, floatingFilter: true },
                            { field: 'b', aggFunc: 'sum' },
                        ],
                    },
                    { field: 'c', rowGroup: true, hide: true },
                ],
                rowData: [{ a: 1, b: 2, c: 'x' }],
            };
            const allModules = { modules: [AllCommunityModule, AllEnterpriseModule] };
            const api = gridsManager.createGrid('reuse', { ...gridOptions, [option]: before }, allModules);
            const changed = document.getElementById('reuse')!;
            await asyncSetTimeout(0);
            const signatureBefore = headerSignature(changed);

            api.updateGridOptions({ [option]: after });
            gridsManager.createGrid('created', { ...gridOptions, [option]: after }, allModules);

            const created = document.getElementById('created')!;
            await waitFor(() => expect(headerSignature(changed)).toEqual(headerSignature(created)));
            expect(headerSignature(changed)).not.toEqual(signatureBefore);
        }
    );

    test.each<[string, GridOptions, GridOptions]>([
        [
            'rowSelection and suppressMovableColumns',
            { rowSelection: { mode: 'multiRow', checkboxLocation: 'autoGroupColumn', headerCheckbox: false } },
            {
                rowSelection: { mode: 'multiRow', checkboxLocation: 'autoGroupColumn' },
                suppressMovableColumns: true,
            },
        ],
        ['suppressHeaderFocus and a new column', {}, { suppressHeaderFocus: true }],
    ])('a grid given %s in one call shows the header of a grid created with them', async (_, before, after) => {
        const columnDefs = (extra: ColDef[]): (ColDef | ColGroupDef)[] => [
            { headerName: 'Group', children: [{ field: 'a', filter: true, floatingFilter: true }, { field: 'b' }] },
            { field: 'c', rowGroup: true, hide: true },
            ...extra,
        ];
        const newColumns = after.suppressHeaderFocus ? [{ field: 'd' }] : [];
        const allModules = { modules: [AllCommunityModule, AllEnterpriseModule] };
        const rowData = [{ a: 1, b: 2, c: 'x', d: 3 }];
        const api = gridsManager.createGrid('reuse', { columnDefs: columnDefs([]), rowData, ...before }, allModules);
        const changed = document.getElementById('reuse')!;
        await asyncSetTimeout(0);
        const signatureBefore = headerSignature(changed);

        api.updateGridOptions({ columnDefs: columnDefs(newColumns), ...after });
        gridsManager.createGrid('created', { columnDefs: columnDefs(newColumns), rowData, ...after }, allModules);

        const created = document.getElementById('created')!;
        await waitFor(() => expect(headerSignature(changed)).toEqual(headerSignature(created)));
        expect(headerSignature(changed)).not.toEqual(signatureBefore);
    });

    test('a header without a menu button keeps its header when suppressMenuHide changes', async () => {
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [{ field: 'a', suppressHeaderMenuButton: true }],
                rowData: [{ a: 1 }],
                suppressMenuHide: false,
            },
            { modules: [AllCommunityModule, AllEnterpriseModule] }
        );
        const root = document.getElementById('reuse')!;
        const label = () => headerCell(root, 'a')?.querySelector('.ag-header-cell-label');
        await waitFor(() => expect(label()).toBeInstanceOf(HTMLElement));
        const labelBefore = label();

        api.setGridOption('suppressMenuHide', true);
        await asyncSetTimeout(0);

        expect(label()).toBe(labelBefore);
    });

    test.each<[string, string, boolean, boolean]>([
        [
            'with a menu button',
            '<div class="t"><span data-ref="eMenu"></span><span data-ref="eText" class="ag-header-cell-text"></span></div>',
            false,
            true,
        ],
        [
            'without a menu button',
            '<div class="t"><span data-ref="eText" class="ag-header-cell-text"></span></div>',
            false,
            true,
        ],
        [
            'without a column reference under formulas',
            '<div class="t"><span data-ref="eMenu"></span><span data-ref="eText" class="ag-header-cell-text"></span></div>',
            true,
            true,
        ],
    ])(
        'a renamed column with a custom template %s keeps its header: %s %s',
        async (_, template, allowFormula, kept) => {
            const colDef = (headerName: string): ColDef => ({
                field: 'a',
                headerName,
                allowFormula,
                headerComponentParams: { template },
            });
            const api = gridsManager.createGrid(
                'reuse',
                { columnDefs: [colDef('A')], rowData: [{ a: 1 }] },
                { modules: [AllCommunityModule, AllEnterpriseModule] }
            );
            const root = document.getElementById('reuse')!;
            const templateRoot = () => headerCell(root, 'a')?.querySelector('.t');
            await waitFor(() => expect(headerText(root, 'a')).toBe('A'));
            const before = templateRoot();

            api.setGridOption('columnDefs', [colDef('B')]);

            expect({ kept: templateRoot() === before, text: headerText(root, 'a') }).toEqual({ kept, text: 'B' });
        }
    );

    test.each<[string, GridOptions, (api: GridApi) => void, GridOptions]>([
        [
            'another template',
            {
                columnDefs: [
                    {
                        colId: 'a',
                        headerComponentParams: {
                            template:
                                '<div class="t1"><span data-ref="eMenu"></span><span data-ref="eText"></span></div>',
                        },
                    },
                ],
            },
            (api) =>
                api.setGridOption('columnDefs', [
                    {
                        colId: 'a',
                        headerComponentParams: {
                            template:
                                '<div class="t2"><span data-ref="eMenu"></span><span data-ref="eText"></span></div>',
                        },
                    },
                ]),
            {
                columnDefs: [
                    {
                        colId: 'a',
                        headerComponentParams: {
                            template:
                                '<div class="t2"><span data-ref="eMenu"></span><span data-ref="eText"></span></div>',
                        },
                    },
                ],
            },
        ],
        [
            'a suppressed menu button',
            { columnDefs: [{ colId: 'a' }] },
            (api) => api.setGridOption('columnDefs', [{ colId: 'a', suppressHeaderMenuButton: true }]),
            { columnDefs: [{ colId: 'a', suppressHeaderMenuButton: true }] },
        ],
        [
            'sorting on a sorted column',
            { columnDefs: [{ colId: 'a', sortable: false, sort: 'asc' }] },
            (api) => api.setGridOption('columnDefs', [{ colId: 'a', sortable: true, sort: 'asc' }]),
            { columnDefs: [{ colId: 'a', sortable: true, sort: 'asc' }] },
        ],
        [
            'suppressMenuHide',
            { columnDefs: [{ colId: 'a' }], suppressMenuHide: false },
            (api) => api.setGridOption('suppressMenuHide', true),
            { columnDefs: [{ colId: 'a' }], suppressMenuHide: true },
        ],
        [
            'a floating filter',
            { columnDefs: [{ colId: 'a', filter: true }] },
            (api) => api.setGridOption('columnDefs', [{ colId: 'a', filter: true, floatingFilter: true }]),
            { columnDefs: [{ colId: 'a', filter: true, floatingFilter: true }] },
        ],
        [
            'a suppressed header filter button beside a floating filter',
            { columnDefs: [{ colId: 'a', filter: true, floatingFilter: true }] },
            (api) =>
                api.setGridOption('columnDefs', [
                    { colId: 'a', filter: true, floatingFilter: true, suppressHeaderFilterButton: true },
                ]),
            { columnDefs: [{ colId: 'a', filter: true, floatingFilter: true, suppressHeaderFilterButton: true }] },
        ],
        [
            'a group comparator',
            {
                columnDefs: [
                    { field: 'c', rowGroup: true, sort: 'asc', hide: true },
                    { field: 'd', rowGroup: true, sort: 'desc', hide: true },
                ],
            },
            (api) => api.setGridOption('autoGroupColumnDef', { comparator: () => 0 }),
            {
                columnDefs: [
                    { field: 'c', rowGroup: true, sort: 'asc', hide: true },
                    { field: 'd', rowGroup: true, sort: 'desc', hide: true },
                ],
                autoGroupColumnDef: { comparator: () => 0 },
            },
        ],
        [
            'a moved formula column',
            {
                columnDefs: [
                    { field: 'a', allowFormula: true },
                    { field: 'b', allowFormula: true },
                ],
            },
            (api) => api.moveColumns(['b'], 1),
            {
                columnDefs: [
                    { field: 'b', allowFormula: true },
                    { field: 'a', allowFormula: true },
                ],
            },
        ],
        [
            'another sort and a name without its aggregation function',
            {
                columnDefs: [
                    { field: 'c', rowGroup: true, hide: true },
                    { field: 'a', aggFunc: 'sum', sort: 'asc' },
                ],
            },
            (api) =>
                api.updateGridOptions({
                    columnDefs: [
                        { field: 'c', rowGroup: true, hide: true },
                        { field: 'a', aggFunc: 'sum', sort: 'desc' },
                    ],
                    suppressAggFuncInHeader: true,
                }),
            {
                columnDefs: [
                    { field: 'c', rowGroup: true, hide: true },
                    { field: 'a', aggFunc: 'sum', sort: 'desc' },
                ],
                suppressAggFuncInHeader: true,
            },
        ],
    ])('a header updated to %s shows the header of a grid created with it', async (_, before, update, after) => {
        const allModules = { modules: [AllCommunityModule, AllEnterpriseModule] };
        const rowData = [{ a: 1, b: 2, c: 'x', d: 'y' }];
        const api = gridsManager.createGrid('reuse', { rowData, ...before }, allModules);
        const changed = document.getElementById('reuse')!;
        await asyncSetTimeout(0);
        const signatureBefore = headerCellSignatures(changed);

        update(api);
        gridsManager.createGrid('created', { rowData, ...after }, allModules);

        const created = document.getElementById('created')!;
        await waitFor(() => expect(headerCellSignatures(changed)).toEqual(headerCellSignatures(created)));
        expect(headerCellSignatures(changed)).not.toEqual(signatureBefore);
    });

    const iconDefs = (icon: string, headerName: string): ColDef[] => [
        { colId: 'a', headerName, sort: 'asc', icons: { sortAscending: `<span class="${icon}"></span>` } },
    ];
    const sortIcons = (root: HTMLElement) =>
        Array.from(headerCell(root, 'a')?.querySelectorAll('.old-asc, .new-asc') ?? [], (e) => e.className);

    test('a column redefined with other icons shows the new icons', async () => {
        const api = gridsManager.createGrid('reuse', { columnDefs: iconDefs('old-asc', 'A'), rowData: [{}] });
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(sortIcons(root)).toEqual(['old-asc']));

        api.setGridOption('columnDefs', iconDefs('new-asc', 'A'));

        expect(sortIcons(root)).toEqual(['new-asc']);
    });

    test('a column renamed with equal icons in new objects keeps its header', async () => {
        const api = gridsManager.createGrid('reuse', { columnDefs: iconDefs('old-asc', 'A'), rowData: [{}] });
        const root = document.getElementById('reuse')!;
        const label = () => headerCell(root, 'a')?.querySelector('.ag-header-cell-label');
        await waitFor(() => expect(sortIcons(root)).toEqual(['old-asc']));
        const labelBefore = label();

        api.setGridOption('columnDefs', iconDefs('old-asc', 'B'));

        expect({ kept: label() === labelBefore, text: headerText(root, 'a') }).toEqual({ kept: true, text: 'B' });
    });

    test('a custom group column redefined to show the row groups shows the mixed sort icon of their mixed sorts', async () => {
        const defs = (showRowGroup: boolean | undefined): ColDef[] => [
            { colId: 'country', field: 'country', rowGroup: true, sort: 'asc', hide: true },
            { colId: 'sport', field: 'sport', rowGroup: true, sort: 'desc', hide: true },
            { colId: 'g', headerName: 'G', showRowGroup, cellRenderer: 'agGroupCellRenderer' },
        ];
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: defs(undefined),
                rowData: [{ country: 'IE', sport: 's' }],
                groupDisplayType: 'custom',
            },
            { modules: [RowGroupingModule] }
        );
        const root = document.getElementById('reuse')!;
        const mixedIcon = () => headerCell(root, 'g')?.querySelector<HTMLElement>('.ag-sort-mixed-icon');
        await waitFor(() => expect(mixedIcon()?.classList.contains('ag-hidden')).toBe(true));

        api.setGridOption('columnDefs', defs(true));

        await waitFor(() => expect(mixedIcon()?.classList.contains('ag-hidden')).toBe(false));
    });

    test("a group column header redefined to gain then lose showRowGroup shows the mixed sort icon of the row groups' sorts only while it shows them", async () => {
        const defs = (showRowGroup: boolean | undefined): ColDef[] => [
            { colId: 'country', field: 'country', rowGroup: true, sort: 'asc', hide: true },
            { colId: 'sport', field: 'sport', rowGroup: true, sort: 'desc', hide: true },
            { colId: 'g', headerName: 'G', showRowGroup, cellRenderer: 'agGroupCellRenderer' },
        ];
        const api = gridsManager.createGrid(
            'reuse',
            { columnDefs: defs(undefined), rowData: [{ country: 'IE', sport: 's' }], groupDisplayType: 'custom' },
            { modules: [RowGroupingModule] }
        );
        const root = document.getElementById('reuse')!;
        const header = () => headerCell(root, 'g')!;
        const shown = () => ({
            mixedIcon: !header().querySelector('.ag-sort-mixed-icon')!.classList.contains('ag-hidden'),
        });
        await waitFor(() => expect(header()).not.toBeNull());

        api.setGridOption('columnDefs', defs(true));
        await waitFor(() => expect({ step: 'gained', ...shown() }).toEqual({ step: 'gained', mixedIcon: true }));
        api.applyColumnState({ state: [{ colId: 'sport', sort: 'asc' }] });
        await waitFor(() => expect({ step: 'same', ...shown() }).toEqual({ step: 'same', mixedIcon: false }));
        api.applyColumnState({ state: [{ colId: 'sport', sort: 'desc' }] });
        await waitFor(() =>
            expect({ step: 'mixed again', ...shown() }).toEqual({ step: 'mixed again', mixedIcon: true })
        );

        api.setGridOption('columnDefs', defs(undefined));
        await waitFor(() => expect({ step: 'lost', ...shown() }).toEqual({ step: 'lost', mixedIcon: false }));
    });

    test("a group column header's sort classes follow its row groups' sorts, as its sort icons do", async () => {
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [
                    { colId: 'country', field: 'country', rowGroup: true, sort: 'asc', hide: true },
                    { colId: 'sport', field: 'sport', rowGroup: true, sort: 'desc', hide: true },
                    { colId: 'year', field: 'year', hide: true },
                    { colId: 'g', headerName: 'G', showRowGroup: true, cellRenderer: 'agGroupCellRenderer' },
                ],
                rowData: [{ country: 'IE', sport: 's', year: 2000 }],
                groupDisplayType: 'custom',
            },
            { modules: [RowGroupingModule] }
        );
        const root = document.getElementById('reuse')!;
        const iconNames = ['ascending', 'descending', 'absolute-ascending', 'absolute-descending', 'mixed'];
        const shown = (step: string) => {
            const header = headerCell(root, 'g')!;
            return {
                step,
                icons: iconNames.filter(
                    (name) => !header.querySelector(`.ag-sort-${name}-icon`)!.classList.contains('ag-hidden')
                ),
                classes: Array.from(header.querySelector('.ag-cell-label-container')!.classList)
                    .filter((name) => name.startsWith('ag-header-cell-sorted-'))
                    .sort(),
            };
        };
        await waitFor(() => expect(headerCell(root, 'g')).not.toBeNull());
        expect(shown('asc and desc')).toEqual({
            step: 'asc and desc',
            icons: ['mixed'],
            classes: ['ag-header-cell-sorted-mixed'],
        });

        api.applyColumnState({ state: [{ colId: 'sport', sort: 'asc' }] });
        await waitFor(() =>
            expect(shown('both asc')).toEqual({
                step: 'both asc',
                icons: ['ascending'],
                classes: ['ag-header-cell-sorted-asc'],
            })
        );

        api.applyColumnState({ state: [{ colId: 'sport', sort: 'asc', sortType: 'absolute' }] });
        await waitFor(() =>
            expect(shown('asc and absolute asc')).toEqual({
                step: 'asc and absolute asc',
                icons: ['mixed'],
                classes: ['ag-header-cell-sorted-mixed'],
            })
        );

        api.applyColumnState({
            state: [
                { colId: 'country', sort: 'desc', sortType: 'absolute' },
                { colId: 'sport', sort: 'desc', sortType: 'absolute' },
            ],
        });
        await waitFor(() =>
            expect(shown('both absolute desc')).toEqual({
                step: 'both absolute desc',
                icons: ['absolute-descending'],
                classes: ['ag-header-cell-sorted-abs-desc', 'ag-header-cell-sorted-desc'],
            })
        );

        // the last row group sorted as the first, the middle one not
        api.applyColumnState({
            state: [
                { colId: 'country', sort: 'asc', rowGroupIndex: 0 },
                { colId: 'sport', sort: 'desc', rowGroupIndex: 1 },
                { colId: 'year', sort: 'asc', rowGroupIndex: 2 },
            ],
        });
        await waitFor(() =>
            expect(shown('asc, desc, asc')).toEqual({
                step: 'asc, desc, asc',
                icons: ['mixed'],
                classes: ['ag-header-cell-sorted-mixed'],
            })
        );

        api.applyColumnState({
            state: [
                { colId: 'sport', rowGroup: false },
                { colId: 'year', rowGroup: false },
            ],
        });
        await waitFor(() =>
            expect(shown('one row group')).toEqual({
                step: 'one row group',
                icons: ['ascending'],
                classes: ['ag-header-cell-sorted-asc'],
            })
        );
    });

    test("a group column with a field of its own shows the mixed sort while its own sort differs from its row group's", async () => {
        gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [
                    { colId: 'country', field: 'country', rowGroup: true, sort: 'desc', hide: true },
                    { colId: 'g', field: 'x', showRowGroup: true, sort: 'asc', cellRenderer: 'agGroupCellRenderer' },
                ],
                rowData: [{ country: 'IE', x: 1 }],
                groupDisplayType: 'custom',
            },
            { modules: [RowGroupingModule] }
        );
        const root = document.getElementById('reuse')!;
        const shown = () => {
            const header = headerCell(root, 'g')!;
            return {
                mixedIcon: !header.querySelector('.ag-sort-mixed-icon')!.classList.contains('ag-hidden'),
                classes: Array.from(header.querySelector('.ag-cell-label-container')!.classList)
                    .filter((name) => name.startsWith('ag-header-cell-sorted-'))
                    .sort(),
            };
        };

        await waitFor(() => expect(shown()).toEqual({ mixedIcon: true, classes: ['ag-header-cell-sorted-mixed'] }));
    });

    test('a group column a custom comparator sorts apart from its row groups shows its own sort, not a mixed one, while their sorts differ', async () => {
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [
                    { colId: 'country', field: 'country', rowGroup: true, sort: 'asc', hide: true },
                    { colId: 'sport', field: 'sport', rowGroup: true, sort: 'desc', hide: true },
                    { colId: 'g', headerName: 'G', showRowGroup: true, cellRenderer: 'agGroupCellRenderer' },
                ],
                rowData: [{ country: 'IE', sport: 's' }],
                groupDisplayType: 'custom',
                autoGroupColumnDef: { comparator: (a, b) => String(a).localeCompare(String(b)) },
            },
            { modules: [RowGroupingModule] }
        );
        const root = document.getElementById('reuse')!;
        const shown = () => {
            const header = headerCell(root, 'g')!;
            return {
                mixedIcon: !header.querySelector('.ag-sort-mixed-icon')!.classList.contains('ag-hidden'),
                classes: Array.from(header.querySelector('.ag-cell-label-container')!.classList)
                    .filter((name) => name.startsWith('ag-header-cell-sorted-'))
                    .sort(),
            };
        };
        await waitFor(() => expect(headerCell(root, 'g')).not.toBeNull());

        api.applyColumnState({ state: [{ colId: 'g', sort: 'asc' }] });

        await waitFor(() => expect(shown()).toEqual({ mixedIcon: false, classes: ['ag-header-cell-sorted-asc'] }));
    });

    test.each([
        { name: 'a sorted row group, decoupled', country: 'desc', from: 'coupled' },
        { name: 'a sorted row group, coupled', country: 'desc', from: 'decoupled' },
        { name: 'an unsortable row group, decoupled', country: 'unsortable', from: 'coupled' },
        { name: 'an unsortable row group, coupled', country: 'unsortable', from: 'decoupled' },
    ] as const)(
        'a coupling flip shows the group column sort and group order of a grid created coupled so: $name',
        async ({ country, from }) => {
            const comparator = (a: unknown, b: unknown) => String(a).localeCompare(String(b));
            const options = (coupled: boolean): GridOptions => ({
                columnDefs: [
                    country === 'unsortable'
                        ? { colId: 'country', field: 'country', rowGroup: true, sortable: false, hide: true }
                        : { colId: 'country', field: 'country', rowGroup: true, sort: country, hide: true },
                    { colId: 'g', field: 'x', showRowGroup: true, sort: 'asc', cellRenderer: 'agGroupCellRenderer' },
                ],
                rowData: [
                    { country: 'b', x: 1 },
                    { country: 'a', x: 3 },
                    { country: 'c', x: 2 },
                    { country: 'a', x: 0 },
                ],
                groupDisplayType: 'custom',
                groupDefaultExpanded: -1,
                autoGroupColumnDef: coupled ? {} : { comparator },
            });
            const iconNames = ['ascending', 'descending', 'absolute-ascending', 'absolute-descending', 'mixed'];
            const shown = (gridId: string, api: GridApi) => {
                const header = headerCell(document.getElementById(gridId)!, 'g')!;
                const rows: string[] = [];
                api.forEachNodeAfterFilterAndSort((node) => rows.push(node.group ? node.key! : String(node.data.x)));
                return {
                    icons: iconNames.filter(
                        (name) => !header.querySelector(`.ag-sort-${name}-icon`)!.classList.contains('ag-hidden')
                    ),
                    classes: Array.from(header.querySelector('.ag-cell-label-container')!.classList)
                        .filter((name) => name.startsWith('ag-header-cell-sorted-'))
                        .sort(),
                    rows: rows.join(' '),
                };
            };
            // coupled, the group column's own sort differs from its row group's, so it shows a mixed one
            const coupledShown = {
                icons: ['mixed'],
                classes: ['ag-header-cell-sorted-mixed'],
                // the groups follow the row group column's sort; an unsortable one leaves them in data order
                rows: country === 'desc' ? 'c 2 b 1 a 0 3' : 'b 1 a 0 3 c 2',
            };
            // decoupled, the group column shows and sorts the groups by its own sort
            const decoupledShown = {
                icons: ['ascending'],
                classes: ['ag-header-cell-sorted-asc'],
                rows: 'a 0 3 b 1 c 2',
            };
            const [before, after] =
                from === 'coupled' ? [coupledShown, decoupledShown] : [decoupledShown, coupledShown];

            const api = gridsManager.createGrid('reuse', options(from === 'coupled'), { modules: [RowGroupingModule] });
            await waitFor(() => expect(shown('reuse', api)).toEqual(before));

            api.setGridOption('autoGroupColumnDef', from === 'coupled' ? { comparator } : {});
            await waitFor(() => expect(shown('reuse', api)).toEqual(after));

            const created = gridsManager.createGrid('created', options(from !== 'coupled'), {
                modules: [RowGroupingModule],
            });
            await waitFor(() => expect(shown('created', created)).toEqual(after));
        }
    );

    type HeaderRefresh = { colId: string; enableFilterButton: boolean; displayName: string };
    const recordingHeader = (refreshes: HeaderRefresh[]) =>
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                this.render(params);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                this.render(params);
                refreshes.push({
                    colId: params.column.getColId(),
                    enableFilterButton: params.enableFilterButton,
                    displayName: params.displayName,
                });
                return true;
            }
            private render(params: IHeaderParams): void {
                this.eGui.textContent = `${params.displayName} filterButton:${params.enableFilterButton} menu:${params.enableMenu}`;
            }
        };

    test.each<['on' | 'off', 'enableAdvancedFilter' | 'suppressMenuHide']>([
        ['on', 'enableAdvancedFilter'],
        ['on', 'suppressMenuHide'],
        ['off', 'enableAdvancedFilter'],
        ['off', 'suppressMenuHide'],
    ])(
        'one update turning the advanced filter %s and changing a header option, %s given first, shows the header of a new grid and redraws each header component once',
        async (advancedFilter, firstKey) => {
            const refreshes: HeaderRefresh[] = [];
            const gridOptions = (headerRefreshes: HeaderRefresh[]): GridOptions => ({
                columnDefs: [
                    { colId: 'a', filter: true, headerComponent: recordingHeader(headerRefreshes) },
                    {
                        colId: 'b',
                        filter: true,
                        floatingFilter: true,
                        headerComponent: recordingHeader(headerRefreshes),
                    },
                ],
                rowData: [{ a: 1, b: 2 }],
            });
            const turnedOn = advancedFilter === 'on';
            const finalOptions: GridOptions = { enableAdvancedFilter: turnedOn, suppressMenuHide: turnedOn };
            const change: GridOptions =
                firstKey === 'enableAdvancedFilter'
                    ? { enableAdvancedFilter: turnedOn, suppressMenuHide: turnedOn }
                    : { suppressMenuHide: turnedOn, enableAdvancedFilter: turnedOn };
            const allModules = { modules: [AllCommunityModule, AllEnterpriseModule] };
            const api = gridsManager.createGrid(
                'reuse',
                { ...gridOptions(refreshes), enableAdvancedFilter: !turnedOn, suppressMenuHide: !turnedOn },
                allModules
            );
            const changed = document.getElementById('reuse')!;
            await waitFor(() => expect(headerCell(changed, 'b')?.textContent).toContain('B'));
            const signatureBefore = headerSignature(changed);
            refreshes.length = 0;

            api.updateGridOptions(change);
            gridsManager.createGrid('created', { ...gridOptions([]), ...finalOptions }, allModules);

            const created = document.getElementById('created')!;
            await waitFor(() => expect(headerSignature(changed)).toEqual(headerSignature(created)));
            expect(headerSignature(changed)).not.toEqual(signatureBefore);
            await asyncSetTimeout(0);

            expect(refreshes.map((refresh) => refresh.colId).sort()).toEqual(['a', 'b']);
            expect(refreshes.find((refresh) => refresh.colId === 'a')?.enableFilterButton).toBe(!turnedOn);
        }
    );

    test('one update redefining a column and changing the advanced filter, in either key order, redraws that column header component once with its new name', async () => {
        const refreshes: HeaderRefresh[] = [];
        const Header = recordingHeader(refreshes);
        const columnDefs = (headerName: string): ColDef[] => [
            { colId: 'a', headerName, filter: true, headerComponent: Header },
            { colId: 'b', headerName: 'B', filter: true, headerComponent: Header },
        ];
        const api = gridsManager.createGrid(
            'reuse',
            { columnDefs: columnDefs('A1'), rowData: [{ a: 1, b: 2 }] },
            { modules: [AllCommunityModule, AllEnterpriseModule] }
        );
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerCell(root, 'a')?.textContent).toContain('A1'));
        const refreshed = () => refreshes.map((refresh) => `${refresh.colId}:${refresh.displayName}`).sort();

        refreshes.length = 0;
        api.updateGridOptions({ columnDefs: columnDefs('A2'), enableAdvancedFilter: true });
        await waitFor(() => expect(headerCell(root, 'a')?.textContent).toContain('A2'));
        await asyncSetTimeout(0);
        expect(refreshed()).toEqual(['a:A2', 'b:B']);

        refreshes.length = 0;
        api.updateGridOptions({ enableAdvancedFilter: false, columnDefs: columnDefs('A3') });
        await waitFor(() => expect(headerCell(root, 'a')?.textContent).toContain('A3'));
        await asyncSetTimeout(0);
        expect(refreshed()).toEqual(['a:A3', 'b:B']);
    });

    test.each<['suppressMenuHide' | 'enableAdvancedFilter', 'first' | 'last']>([
        ['suppressMenuHide', 'first'],
        ['suppressMenuHide', 'last'],
        ['enableAdvancedFilter', 'first'],
        ['enableAdvancedFilter', 'last'],
    ])(
        'one update removing a column and changing %s, given %s, calls no header callback of the column once it is gone',
        async (option, position) => {
            const calledOnceGone: string[] = [];
            const keptRefreshes: string[] = [];
            class Header implements IHeaderComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderParams): void {
                    this.eGui.textContent = params.displayName;
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(params: IHeaderParams): boolean {
                    if (params.column.getColId() !== 'b') {
                        keptRefreshes.push('refresh:a');
                    } else if (!params.api.getColumn('b')) {
                        calledOnceGone.push('refresh');
                    }
                    return true;
                }
            }
            const colDef = (colId: string): ColDef => ({
                colId,
                headerName: colId,
                headerComponent: Header,
                headerStyle: (params) => {
                    if (params.column?.getColId() === 'b' && !params.api.getColumn('b')) {
                        calledOnceGone.push('headerStyle');
                    }
                    return undefined;
                },
            });
            const api = gridsManager.createGrid(
                'reuse',
                { columnDefs: [colDef('a'), colDef('b')], rowData: [{}] },
                { modules: [AllCommunityModule, AllEnterpriseModule] }
            );
            const root = document.getElementById('reuse')!;
            await waitFor(() => expect(headerCell(root, 'b')?.textContent).toContain('b'));

            const columnDefs = [colDef('a')];
            api.updateGridOptions(
                position === 'first' ? { [option]: true, columnDefs } : { columnDefs, [option]: true }
            );
            await waitFor(() => expect(headerCell(root, 'b')).toBeNull());

            expect(calledOnceGone).toEqual([]);
            expect(keptRefreshes).toContain('refresh:a');
        }
    );

    test('two header options a column listener sets in one update both reach the header', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'a' }, { field: 'b' }],
            rowData: [{ a: 1, b: 2 }],
        };
        const api = gridsManager.createGrid('reuse', {
            ...gridOptions,
            suppressMenuHide: true,
            suppressHeaderFocus: false,
        });
        const changed = document.getElementById('reuse')!;
        await asyncSetTimeout(0);
        api.getColumn('b')!.addEventListener('visibleChanged', () => {
            api.setGridOption('suppressMenuHide', false);
            api.setGridOption('suppressHeaderFocus', true);
        });

        api.setColumnsVisible(['b'], false);
        const created = gridsManager.createGrid('created', {
            ...gridOptions,
            suppressMenuHide: false,
            suppressHeaderFocus: true,
        });
        created.setColumnsVisible(['b'], false);

        const createdRoot = document.getElementById('created')!;
        await waitFor(() => expect(headerSignature(changed)).toEqual(headerSignature(createdRoot)));
    });

    /** A header component counting its creations, showing the column's display name. */
    const countingHeader = (counter: { inits: number }) =>
        class CountingHeader implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                ++counter.inits;
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: IHeaderParams): boolean {
                this.eGui.textContent = params.displayName;
                return true;
            }
        };
    const columnHeaderCells = (api: GridApi) =>
        Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-header-cell[col-id]'));
    /** The text of each header cell, column and group, row by row in document order. */
    const headerRowTexts = (api: GridApi) =>
        Array.from(getGridElement(api)!.querySelectorAll('.ag-header-row'), (row) =>
            Array.from(row.querySelectorAll('.ag-header-cell, .ag-header-group-cell'), (cell) =>
                cell.textContent!.trim()
            )
        );
    const columnsToolPanel: SideBarDef | string | string[] | boolean | null = {
        toolPanels: ['columns'],
        defaultToolPanel: 'columns',
    };
    const deferredColumnsToolPanel: SideBarDef | string | string[] | boolean | null = {
        toolPanels: [
            {
                id: 'columns',
                labelDefault: 'Columns',
                labelKey: 'columns',
                iconKey: 'columns',
                toolPanel: 'agColumnsToolPanel',
                toolPanelParams: { buttons: ['apply', 'cancel'] },
            },
        ],
        defaultToolPanel: 'columns',
    };
    const toolPanelModules = { modules: [RowGroupingModule, PivotModule, ColumnsToolPanelModule, SideBarModule] };

    test('setting the same column definitions while the columns tool panel is shown keeps every header cell and creates no header component', async () => {
        const counter = { inits: 0 };
        const api = gridsManager.createGrid(
            'reuse',
            {
                defaultColDef: { headerComponent: countingHeader(counter) },
                columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'c' }],
                rowData: [{ a: 1, b: 2, c: 3 }],
                sideBar: columnsToolPanel,
            },
            toolPanelModules
        );
        await waitFor(() =>
            expect({
                panelShown: api.isToolPanelShowing(),
                headers: columnHeaderCells(api).map((cell) => cell.textContent!.trim()),
            }).toEqual({ panelShown: true, headers: ['A', 'B', 'C'] })
        );
        await asyncSetTimeout(0);
        const before = columnHeaderCells(api);
        counter.inits = 0;

        api.setGridOption('columnDefs', api.getColumnDefs());
        await asyncSetTimeout(0);

        expect({ inits: counter.inits, kept: columnHeaderCells(api).map((cell, i) => cell === before[i]) }).toEqual({
            inits: 0,
            kept: [true, true, true],
        });
    });

    type PivotStep = { pivotMode: boolean; inits: number; headerRows: string[][] };

    /** Turns pivot mode on then off, recording the header components created and the header shown after each step. */
    const pivotRoundTrip = async (
        sideBar: SideBarDef | string | string[] | boolean | null | undefined,
        turnPivotMode: (api: GridApi, on: boolean) => void
    ): Promise<PivotStep[]> => {
        const counter = { inits: 0 };
        const api = gridsManager.createGrid(
            'reuse',
            {
                defaultColDef: { headerComponent: countingHeader(counter) },
                columnDefs: [
                    { field: 'country', rowGroup: true, enableRowGroup: true, enablePivot: true },
                    { field: 'year', pivot: true, enableRowGroup: true, enablePivot: true },
                    { field: 'gold', aggFunc: 'sum', enableValue: true },
                    { field: 'athlete' },
                ],
                rowData: [
                    { country: 'IE', year: 2000, gold: 1, athlete: 'A' },
                    { country: 'FR', year: 2004, gold: 2, athlete: 'B' },
                ],
                ...(sideBar ? { sideBar } : {}),
            },
            toolPanelModules
        );
        // The plain column shows only outside pivot mode, so its header tells each step has landed.
        const settle = async (on: boolean) => {
            await waitFor(() =>
                expect({
                    pivotMode: api.isPivotMode(),
                    plainColumnShown: columnHeaderCells(api).some((cell) => cell.getAttribute('col-id') === 'athlete'),
                }).toEqual({ pivotMode: on, plainColumnShown: !on })
            );
            await asyncSetTimeout(0);
        };
        await settle(false);
        const steps: PivotStep[] = [];
        for (const on of [true, false]) {
            counter.inits = 0;
            turnPivotMode(api, on);
            await settle(on);
            steps.push({ pivotMode: on, inits: counter.inits, headerRows: headerRowTexts(api) });
        }
        gridsManager.reset();
        return steps;
    };
    const setPivotMode = (api: GridApi, on: boolean) => api.setGridOption('pivotMode', on);

    test('pivot mode turned on and off by the API while the columns tool panel is shown creates as many header components as without the side bar', async () => {
        const withoutSideBar = await pivotRoundTrip(undefined, setPivotMode);
        expect(withoutSideBar[0].headerRows).not.toEqual(withoutSideBar[1].headerRows);

        const withSideBar = await pivotRoundTrip(columnsToolPanel, setPivotMode);

        expect(withSideBar).toEqual(withoutSideBar);
    });

    test.each([
        ['immediate', columnsToolPanel],
        ['deferred', deferredColumnsToolPanel],
    ] as const)(
        "pivot mode turned on and off by the %s columns tool panel's toggle shows the header and creates the header components the API gives without the side bar",
        async (mode, sideBar) => {
            const withoutSideBar = await pivotRoundTrip(undefined, setPivotMode);
            expect(withoutSideBar[0].headerRows).not.toEqual(withoutSideBar[1].headerRows);

            const withToggle = await pivotRoundTrip(sideBar, (api) => {
                const root = getGridElement(api)!;
                root.querySelector<HTMLInputElement>('.ag-pivot-mode-select input')!.click();
                if (mode === 'deferred') {
                    Array.from(root.querySelectorAll<HTMLButtonElement>('.ag-column-panel-buttons-button'))
                        .find((button) => button.textContent?.trim() === 'Apply')!
                        .click();
                }
            });

            expect(withToggle).toEqual(withoutSideBar);
        }
    );

    test('a formula cell edit starting and stopping calls no method of a custom header component beyond IHeaderComp, while the default header shows its formula reference', async () => {
        const calls: string[] = [];
        class Header implements IHeaderComp {
            private readonly eGui = document.createElement('div');
            public init(params: IHeaderParams): void {
                this.eGui.textContent = params.displayName;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return true;
            }
            // names the grid's own header component answers to
            public onCellEditingChanged(...args: unknown[]): void {
                calls.push(`onCellEditingChanged(${args.length})`);
            }
            public setFormulaRefShown(...args: unknown[]): void {
                calls.push(`setFormulaRefShown(${args.length})`);
            }
        }
        const shownColumnRefs = (gridId: string) =>
            Array.from(
                document
                    .getElementById(gridId)!
                    .querySelectorAll('.ag-header-cell[col-id] .ag-header-col-ref:not(.ag-hidden)'),
                (ref) => ref.closest('.ag-header-cell')!.getAttribute('col-id')
            );
        // the column references the grid's headers show while its cell is edited, then after
        const editing = async (api: GridApi, gridId: string) => {
            api.startEditingCell({ rowIndex: 0, colKey: 'a' });
            await waitFor(() => expect(api.getEditingCells()).toHaveLength(1));
            const whileEditing = shownColumnRefs(gridId);
            api.stopEditing();
            await waitFor(() => expect(api.getEditingCells()).toHaveLength(0));
            await asyncSetTimeout(0);
            return [whileEditing, shownColumnRefs(gridId)];
        };
        // the formula module's headers follow cell edits
        const allModules = { modules: [AllEnterpriseModule] };

        const custom = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: [{ colId: 'a', field: 'a', editable: true, allowFormula: true, headerComponent: Header }],
                rowData: [{ a: 1 }],
            },
            allModules
        );
        await waitFor(() => expect(headerCell(document.getElementById('reuse')!, 'a')).not.toBeNull());
        await editing(custom, 'reuse');

        const standard = gridsManager.createGrid(
            'default',
            { columnDefs: [{ colId: 'a', field: 'a', editable: true, allowFormula: true }], rowData: [{ a: 1 }] },
            allModules
        );
        await waitFor(() => expect(headerCell(document.getElementById('default')!, 'a')).not.toBeNull());
        const standardRefs = await editing(standard, 'default');

        expect({ standardRefs, calls }).toEqual({ standardRefs: [['a'], []], calls: [] });
    });

    test('a column group kept by an update while its header value getter gives no name shows none', async () => {
        const context: { name: string | null } = { name: 'Group' };
        const columnDefs = (headerName: string): ColGroupDef[] => [
            { groupId: 'g', headerValueGetter: 'ctx.name', headerName, children: [{ field: 'a' }, { field: 'b' }] },
        ];
        const api = gridsManager.createGrid('reuse', {
            columnDefs: columnDefs('one'),
            context,
            rowData: [{ a: 1, b: 2 }],
        });
        const root = document.getElementById('reuse')!;
        const groupCell = () => root.querySelector<HTMLElement>('.ag-header-group-cell[col-id^="g"]');
        const label = () => groupCell()?.querySelector('.ag-header-group-text')?.textContent;
        await waitFor(() => expect(label()).toBe('Group'));
        const cellBefore = groupCell();

        context.name = null;
        api.setGridOption('columnDefs', columnDefs('two'));

        await waitFor(() => expect(label()).toBe(''));
        expect(groupCell()).toBe(cellBefore);
    });

    test('the header rows keep their consecutive aria row indexes when an update adds or removes the group row above the floating filters', async () => {
        const flat: ColDef[] = [{ field: 'a' }, { field: 'b' }];
        const grouped: ColGroupDef[] = [{ groupId: 'g', headerName: 'G', children: flat }];
        const api = gridsManager.createGrid(
            'reuse',
            {
                columnDefs: flat,
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [{ a: 1, b: 2 }],
            },
            { modules: [TextFilterModule] }
        );
        const root = document.getElementById('reuse')!;
        const filterRow = () => root.querySelector<HTMLElement>('.ag-header-row-filter');
        const rows = () =>
            Array.from(root.querySelectorAll<HTMLElement>('.ag-header-row'), (row) =>
                [
                    ['group', 'ag-header-row-group'],
                    ['filter', 'ag-header-row-filter'],
                    ['column', 'ag-header-row-column'],
                ]
                    .filter(([, cls]) => row.classList.contains(cls))
                    .map(([kind]) => `${kind}:${row.getAttribute('aria-rowindex')}`)
                    .join()
            );
        await waitFor(() => expect(rows()).toEqual(['column:1', 'filter:2']));
        const filterRowBefore = filterRow();

        api.setGridOption('columnDefs', grouped);
        const withGroup = rows();
        const filterRowKeptAdding = filterRow() === filterRowBefore;

        api.setGridOption('columnDefs', flat);
        const withoutGroup = rows();

        expect({ withGroup, withoutGroup, filterRowKeptAdding }).toEqual({
            withGroup: ['group:1', 'column:2', 'filter:3'],
            withoutGroup: ['column:1', 'filter:2'],
            filterRowKeptAdding: true,
        });
    });

    test("a group column redefined from showing every row group to showing one shows that group's sort, not the mixed sort", async () => {
        const defs = (showRowGroup: string | boolean): ColDef[] => [
            { colId: 'country', field: 'country', rowGroup: true, sort: 'asc', hide: true },
            { colId: 'sport', field: 'sport', rowGroup: true, sort: 'desc', hide: true },
            { colId: 'g', headerName: 'G', showRowGroup, cellRenderer: 'agGroupCellRenderer' },
        ];
        const api = gridsManager.createGrid(
            'reuse',
            { columnDefs: defs(true), rowData: [{ country: 'IE', sport: 's' }], groupDisplayType: 'custom' },
            { modules: [RowGroupingModule] }
        );
        const root = document.getElementById('reuse')!;
        const shown = (cls: string) => {
            const icon = headerCell(root, 'g')?.querySelector(`.${cls}`);
            return icon ? !icon.classList.contains('ag-hidden') : undefined;
        };
        await waitFor(() => expect(shown('ag-sort-mixed-icon')).toBe(true));

        api.setGridOption('columnDefs', defs('country'));

        await waitFor(() =>
            expect({ mixed: shown('ag-sort-mixed-icon'), ascending: shown('ag-sort-ascending-icon') }).toEqual({
                mixed: false,
                ascending: true,
            })
        );
    });

    test('a column redefined with Show Values As disabled hides its Show Values As indicator', async () => {
        const defs = (showValuesAsDef?: null): ColDef[] => [
            {
                colId: 'amount',
                field: 'amount',
                aggFunc: 'sum',
                showValuesAs: 'percentOfGrandTotal',
                initialFlex: 1,
                initialPinned: 'left',
                showValuesAsDef,
            },
        ];
        const api = gridsManager.createGrid(
            'reuse',
            { columnDefs: defs(), rowData: [{ amount: 1 }] },
            { modules: [RowGroupingModule, ShowValuesAsModule] }
        );
        const root = document.getElementById('reuse')!;
        const indicatorShown = () => {
            const indicator = headerCell(root, 'amount')?.querySelector('.ag-show-values-as-icon');
            return indicator ? !indicator.classList.contains('ag-hidden') : undefined;
        };
        await waitFor(() => expect(indicatorShown()).toBe(true));

        api.setGridOption('columnDefs', defs(null));

        await waitFor(() => expect(indicatorShown()).toBe(false));
    });

    describe('a column group kept by a columnDefs update', () => {
        const groupModules = { modules: [AllCommunityModule] };
        const groupCell = (root: HTMLElement) =>
            root.querySelector<HTMLElement>('.ag-header-group-cell:not(.ag-header-group-cell-no-group)')!;
        const resizeShown = (root: HTMLElement) => {
            const handle = groupCell(root).querySelector('.ag-header-cell-resize');
            return !!handle && !handle.classList.contains('ag-hidden');
        };

        test.each([
            ['without', undefined],
            ['with', 'g'],
        ])(
            'a group %s groupId shows the resize handle of the columns it holds after the update',
            async (_, groupId) => {
                const group = (children: (ColDef | ColGroupDef)[]): ColGroupDef => ({
                    headerName: 'G',
                    groupId,
                    children,
                });
                const cases: [string, (ColDef | ColGroupDef)[], (ColDef | ColGroupDef)[], boolean][] = [
                    ['replaced', [{ field: 'a', resizable: false }], [{ field: 'b', resizable: true }], true],
                    ['redefined', [{ field: 'a', resizable: false }], [{ field: 'a', resizable: true }], true],
                    [
                        'removed',
                        [{ field: 'a' }, { field: 'b', resizable: false }],
                        [{ field: 'b', resizable: false }],
                        false,
                    ],
                    [
                        'replaced in a nested group',
                        [{ headerName: 'H', children: [{ field: 'a', resizable: false }] }],
                        [{ headerName: 'H', children: [{ field: 'b', resizable: true }] }],
                        true,
                    ],
                ];
                const shown: [string, boolean][] = [];
                for (const [label, before, after] of cases) {
                    const api = gridsManager.createGrid(
                        'reuse',
                        { columnDefs: [group(before), { field: 'x' }], rowData: [{ a: 1, b: 2, x: 3 }] },
                        groupModules
                    );
                    const root = document.getElementById('reuse')!;
                    await waitFor(() => expect(groupCell(root)).not.toBeNull());
                    api.setGridOption('columnDefs', [group(after), { field: 'x' }]);
                    await asyncSetTimeout(0);
                    shown.push([label, resizeShown(root)]);
                    gridsManager.reset();
                }
                expect(shown).toEqual(cases.map(([label, , , expected]) => [label, expected]));
            }
        );

        test.each([
            ['without', undefined],
            ['with', 'g'],
        ])(
            'dragging the resize handle of a group %s groupId the update made resizable resizes its columns',
            async (_, groupId) => {
                const columnDefs = (resizable: boolean): (ColDef | ColGroupDef)[] => [
                    {
                        headerName: 'G',
                        groupId,
                        children: [
                            { field: 'a', width: 100, resizable },
                            { field: 'b', width: 100, resizable },
                        ],
                    },
                    { field: 'x' },
                ];
                const api = gridsManager.createGrid(
                    'reuse',
                    { columnDefs: columnDefs(false), rowData: [{ a: 1, b: 2, x: 3 }] },
                    groupModules
                );
                const root = document.getElementById('reuse')!;
                await waitFor(() => expect(groupCell(root)).not.toBeNull());
                api.setGridOption('columnDefs', columnDefs(true));
                await asyncSetTimeout(0);

                const handle = groupCell(root).querySelector<HTMLElement>('.ag-header-cell-resize')!;
                const dispatcher = new DragEventDispatcher('mouse');
                await dispatcher.startDrag(handle, 200, 10);
                await dispatcher.movePointer(handle, 240, 10);
                await dispatcher.finishDrag();
                await asyncSetTimeout(0);

                const widths = ['a', 'b'].map((colId) => api.getColumn(colId)!.getActualWidth());
                expect(widths[0] + widths[1]).toBe(240);
            }
        );

        test.each([
            ['without', '', undefined],
            ['with', '', 'g'],
            ['without', ' in a nested group', undefined],
            ['with', ' in a nested group', 'g'],
        ])(
            'hovering a group %s groupId highlights the column it holds%s after the update',
            async (_, nested, groupId) => {
                const columnDefs = (field: string): (ColDef | ColGroupDef)[] => [
                    {
                        headerName: 'G',
                        groupId,
                        children: nested ? [{ headerName: 'H', children: [{ field }] }] : [{ field }],
                    },
                    { field: 'x' },
                ];
                const api = gridsManager.createGrid(
                    'reuse',
                    { columnHoverHighlight: true, columnDefs: columnDefs('a'), rowData: [{ a: 1, b: 2, x: 3 }] },
                    groupModules
                );
                const root = document.getElementById('reuse')!;
                await waitFor(() => expect(groupCell(root)).not.toBeNull());
                api.setGridOption('columnDefs', columnDefs('b'));
                await waitFor(() => expect(headerCell(root, 'b')).not.toBeNull());

                groupCell(root).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                groupCell(root).dispatchEvent(new MouseEvent('mouseenter'));

                expect(api.isColumnHovered(api.getColumn('b')!)).toBe(true);
            }
        );

        test.each([
            ['without', '', undefined],
            ['with', '', 'g'],
            ['without', ' of a nested group', undefined],
            ['with', ' of a nested group', 'g'],
        ])(
            'a group %s groupId is not restyled when a column the update moved out%s is pinned',
            async (_, nested, groupId) => {
                let styled = 0;
                // one function, so the update keeps the group
                const headerStyle = () => {
                    ++styled;
                    return undefined;
                };
                const columnDefs = (children: ColDef[], rest: ColDef[]): (ColDef | ColGroupDef)[] => [
                    {
                        headerName: 'G',
                        groupId,
                        headerStyle,
                        children: nested ? [{ headerName: 'H', children }] : children,
                    },
                    ...rest,
                    { field: 'x' },
                ];
                const api = gridsManager.createGrid(
                    'reuse',
                    {
                        columnDefs: columnDefs([{ field: 'a' }, { field: 'b' }], []),
                        rowData: [{ a: 1, b: 2, x: 3 }],
                    },
                    groupModules
                );
                const root = document.getElementById('reuse')!;
                await waitFor(() => expect(groupCell(root)).not.toBeNull());
                api.setGridOption('columnDefs', columnDefs([{ field: 'b' }], [{ field: 'a' }]));
                await asyncSetTimeout(0);
                styled = 0;

                api.setColumnsPinned(['a'], 'left');
                await asyncSetTimeout(0);

                expect(styled).toBe(0);
            }
        );

        test.each([
            ['without', undefined],
            ['with', 'g'],
        ])('a group %s groupId renamed by the update drags under its new name', async (_, groupId) => {
            const columnDefs = (headerName: string): (ColDef | ColGroupDef)[] => [
                { headerName, groupId, children: [{ field: 'a' }, { field: 'b' }] },
                { field: 'x' },
            ];
            const api = gridsManager.createGrid(
                'reuse',
                { columnDefs: columnDefs('Old'), rowData: [{ a: 1, b: 2, x: 3 }] },
                groupModules
            );
            const root = document.getElementById('reuse')!;
            await waitFor(() => expect(groupCell(root)?.textContent).toContain('Old'));
            const cellBefore = groupCell(root);
            api.setGridOption('columnDefs', columnDefs('New'));
            await waitFor(() => expect(groupCell(root).textContent).toContain('New'));

            const handle = groupCell(root).querySelector<HTMLElement>('.ag-header-group-cell-label')!;
            const dispatcher = new DragEventDispatcher('mouse', null, false);
            await dispatcher.startDrag(handle, 10, 10);
            await dispatcher.movePointer(handle, 60, 60);
            const ghost = await waitFor(() => document.querySelector('.ag-dnd-ghost-label')!.textContent);
            await dispatcher.finishDrag(handle);

            expect({ kept: groupCell(root) === cellBefore, ghost }).toEqual({ kept: true, ghost: 'New' });
        });

        test.each([
            ['without', undefined],
            ['with', 'g'],
        ])(
            'a group %s groupId cannot be dragged once the update makes a column it holds unmovable',
            async (_, groupId) => {
                const columnDefs = (suppressMovable: boolean): (ColDef | ColGroupDef)[] => [
                    { headerName: 'G', groupId, children: [{ field: 'a', suppressMovable }, { field: 'b' }] },
                    { field: 'x' },
                ];
                const api = gridsManager.createGrid(
                    'reuse',
                    { columnDefs: columnDefs(false), rowData: [{ a: 1, b: 2, x: 3 }] },
                    groupModules
                );
                const root = document.getElementById('reuse')!;
                await waitFor(() => expect(groupCell(root)).not.toBeNull());
                api.setGridOption('columnDefs', columnDefs(true));
                await asyncSetTimeout(0);

                const handle = groupCell(root).querySelector<HTMLElement>('.ag-header-group-cell-label')!;
                const dispatcher = new DragEventDispatcher('mouse', null, false);
                await dispatcher.startDrag(handle, 10, 10);
                await dispatcher.movePointer(handle, 60, 60);
                await asyncSetTimeout(0);
                const ghost = document.querySelector('.ag-dnd-ghost-label');
                await dispatcher.finishDrag(handle);

                expect(ghost).toBeNull();
            }
        );
    });

    test('a kept header shows the unsort icon as a column update or the grid option turns it on and off', async () => {
        enableDevValidations({ suppress: [306] }); // the deprecated unSortIcon grid option still works
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        const columnDefs = (unSortIcon: boolean): ColDef[] => [{ field: 'a', unSortIcon }];
        const api = gridsManager.createGrid('reuse', { columnDefs: columnDefs(false), rowData: [{ a: 1 }] });
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerCell(root, 'a')).not.toBeNull());
        const cellBefore = headerCell(root, 'a');
        const unsortShown = () =>
            !headerCell(root, 'a')!.querySelector('.ag-sort-none-icon')!.classList.contains('ag-hidden');
        const shown: boolean[] = [unsortShown()];
        const step = async (action: () => void) => {
            action();
            await asyncSetTimeout(0);
            shown.push(unsortShown());
        };

        await step(() => api.setGridOption('columnDefs', columnDefs(true)));
        await step(() => api.setGridOption('columnDefs', columnDefs(false)));
        await step(() => api.setGridOption('unSortIcon', true));
        await step(() => api.setGridOption('unSortIcon', false));

        expect({
            kept: headerCell(root, 'a') === cellBefore,
            shown,
            warned: warnSpy.mock.calls.map((args) => args.join(' ')),
        }).toEqual({
            kept: true,
            shown: [false, true, false, true, false],
            warned: [expect.stringContaining('warning #306 As of v33, `unSortIcon` is deprecated')],
        });
    });

    test('a kept header hides and shows its select-all checkbox as a column update or the default column turns it off and on', async () => {
        enableDevValidations({ suppress: [306] }); // the colDef checkbox reads only the legacy selection options
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        const columnDefs = (headerCheckboxSelection: boolean): ColDef[] => [{ field: 'a', headerCheckboxSelection }];
        const api = gridsManager.createGrid(
            'reuse',
            { columnDefs: columnDefs(true), rowData: [{ a: 1 }], rowSelection: 'multiple' },
            { modules: [RowSelectionModule] }
        );
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerCell(root, 'a')).not.toBeNull());
        const cellBefore = headerCell(root, 'a');
        const selectAllShown = () => {
            const box = headerCell(root, 'a')!.querySelector('.ag-header-select-all');
            return !!box && !box.classList.contains('ag-hidden');
        };
        const shown: boolean[] = [selectAllShown()];

        api.setGridOption('columnDefs', columnDefs(false));
        await asyncSetTimeout(0);
        shown.push(selectAllShown());
        api.setGridOption('columnDefs', columnDefs(true));
        await asyncSetTimeout(0);
        shown.push(selectAllShown());
        // the default column decides once the column leaves it unset
        api.updateGridOptions({ columnDefs: [{ field: 'a' }], defaultColDef: { headerCheckboxSelection: false } });
        await asyncSetTimeout(0);
        shown.push(selectAllShown());
        api.setGridOption('defaultColDef', { headerCheckboxSelection: true });
        await asyncSetTimeout(0);
        shown.push(selectAllShown());
        api.setGridOption('defaultColDef', {});
        await asyncSetTimeout(0);
        shown.push(selectAllShown());

        expect({
            kept: headerCell(root, 'a') === cellBefore,
            shown,
            warned: warnSpy.mock.calls.map((args) => args.join(' ')),
        }).toEqual({
            kept: true,
            shown: [true, false, true, false, true, false],
            warned: [
                expect.stringContaining(
                    'warning #306 As of v32.2.1, `using `rowSelection` with the values "single" or "multiple"` is deprecated'
                ),
                expect.stringContaining('warning #306 As of v32.2, `headerCheckboxSelection` is deprecated'),
            ],
        });
    });

    test('a select-all checkbox shown only on the first displayed column hides as a move takes its column away', async () => {
        enableDevValidations({ suppress: [306] }); // the colDef checkbox reads only the legacy selection options
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        const defaultColDef: ColDef = {
            headerCheckboxSelection: ({ api, column }) => api.getAllDisplayedColumns()[0] === column,
        };
        const api = gridsManager.createGrid(
            'reuse',
            {
                defaultColDef,
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                rowData: [{ a: 1, b: 2 }],
                rowSelection: 'multiple',
            },
            { modules: [RowSelectionModule] }
        );
        const root = document.getElementById('reuse')!;
        await waitFor(() => expect(headerCell(root, 'b')).not.toBeNull());
        const shownOn = () =>
            ['a', 'b'].filter((colId) => {
                const box = headerCell(root, colId)!.querySelector('.ag-header-select-all');
                return !!box && !box.classList.contains('ag-hidden');
            });
        const shown: string[][] = [shownOn()];

        api.moveColumns(['b'], 0);
        await asyncSetTimeout(0);
        shown.push(shownOn());
        api.moveColumns(['a'], 0);
        await asyncSetTimeout(0);
        shown.push(shownOn());

        expect({ shown, warned: warnSpy.mock.calls.map((args) => args.join(' ')) }).toEqual({
            shown: [['a'], [], ['a']],
            warned: [
                expect.stringContaining(
                    'warning #306 As of v32.2.1, `using `rowSelection` with the values "single" or "multiple"` is deprecated'
                ),
                expect.stringContaining('warning #306 As of v32.2, `headerCheckboxSelection` is deprecated'),
            ],
        });
    });
});
