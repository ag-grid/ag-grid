/**
 * Tests for column features identified from documentation pages that aren't
 * well covered by other column test files. Covers:
 * - Column spanning (colSpan)
 * - Column sizing (flex, auto-size, sizeColumnsToFit)
 * - Column headers (headerValueGetter, tooltips, auto header height)
 * - Aligned grids (column sync)
 * - Value getters and formatters effect on column display
 * - Column definitions matching and updating
 * - defaultColDef and defaultColGroupDef
 * - Column types
 * - Cell ctrl recycling under column virtualisation, and which lane a cell renders into
 */
import { waitFor } from '@testing-library/dom';
import {
    ALL_SEVERITIES,
    DragEventDispatcher,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    mockGridLayout,
    nextAnimationFrame,
} from 'ag-test-utils';
import { triggerResizeObservers } from 'ag-test-utils/polyfills/mockResizeObserver';
import { test } from 'vitest';

import type {
    ColDef,
    ColGroupDef,
    GridApi,
    GridOptions,
    ICellRendererComp,
    ICellRendererParams,
    IHeaderComp,
    IHeaderGroupComp,
    IHeaderGroupParams,
    IHeaderParams,
    Module,
} from 'ag-grid-community';
import {
    AlignedGridsModule,
    CellStyleModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnAutoSizeModule,
    ColumnHoverModule,
    DragAndDropModule,
    GridStateModule,
    NumberFilterModule,
    RenderApiModule,
    RowAutoHeightModule,
    RowDragModule,
    ScrollApiModule,
    TextEditorModule,
    TextFilterModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import {
    BatchEditModule,
    CellSelectionModule,
    ClipboardModule,
    ColumnsToolPanelModule,
    PivotModule,
    RowGroupingModule,
    RowNumbersModule,
    SideBarModule,
} from 'ag-grid-enterprise';

import { allowLegacyTooltipProperties, resetLegacyTooltipProperties } from '../tooltip/legacyTooltipTestUtils';

/** Reads the rendered height of the (single) column header row from the grid DOM. */
function getHeaderRowHeight(api: GridApi): number {
    const gridElement = TestGridsManager.getHTMLElement(api)!;
    const headerRow = gridElement.querySelector('.ag-header-row-column') as HTMLElement | null;
    return parseFloat(headerRow!.style.height);
}

function getGroupRowHeights(api: GridApi): number[] {
    const groupRows = TestGridsManager.getHTMLElement(api)!.querySelectorAll<HTMLElement>('.ag-header-row-group');
    return Array.from(groupRows, (row) => parseFloat(row.style.height));
}

function getHeaderHeight(api: GridApi): number {
    const header = TestGridsManager.getHTMLElement(api)!.querySelector('.ag-header') as HTMLElement;
    return parseFloat(header.style.height);
}

/** Every element carrying `ag-column-hover`, as `kind:colId` (cell, header or filter), sorted. */
function columnHoverMarks(gridElement: HTMLElement): string {
    return Array.from(gridElement.querySelectorAll('.ag-column-hover'), (element) => {
        if (element.classList.contains('ag-cell')) {
            return `cell:${element.getAttribute('col-id')}`;
        }
        const kind = element.classList.contains('ag-floating-filter') ? 'filter' : 'header';
        return `${kind}:${element.closest('[col-id]')?.getAttribute('col-id') ?? element.getAttribute('col-id')}`;
    })
        .sort()
        .join(' ');
}

function ancestorsNotContaining(element: Element, other: Element | null): Element[] {
    const chain: Element[] = [];
    for (let current: Element | null = element; current && !current.contains(other); current = current.parentElement) {
        chain.push(current);
    }
    return chain;
}

/** Fires the events a browser fires when the pointer moves from `from` (null: from outside the page) onto `to`. */
function movePointer(from: Element | null, to: Element): void {
    if (from) {
        from.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: to }));
        for (const element of ancestorsNotContaining(from, to)) {
            element.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: to }));
        }
    }
    to.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: from }));
    for (const element of ancestorsNotContaining(to, from).reverse()) {
        element.dispatchEvent(new MouseEvent('mouseenter', { relatedTarget: from }));
    }
}

describe('Column Features', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            AlignedGridsModule,
            CellStyleModule,
            ClientSideRowModelModule,
            ColumnApiModule,
            DragAndDropModule,
            RenderApiModule,
            RowAutoHeightModule,
            RowDragModule,
            RowGroupingModule,
            ScrollApiModule,
            TextEditorModule,
        ],
    });

    afterEach(() => {
        gridsManager.reset();
        resetLegacyTooltipProperties();
    });

    describe('column spanning (colSpan)', () => {
        test('column with colSpan still appears in column list', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', colSpan: () => 2 }, { colId: 'b' }, { colId: 'c' }],
                rowData: [{ a: 1, b: 2, c: 3 }],
            });

            // colSpan affects cell rendering, not column structure
            await new GridColumns(api, 'with colSpan').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
        });
    });

    describe('column sizing: fixed width with constraints', () => {
        test('width is clamped to minWidth', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', width: 50, minWidth: 100 }],
            });

            const col = api.getColumn('a')!;
            expect(col.getActualWidth()).toBeGreaterThanOrEqual(100);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                └── a width:100
            `);
        });

        test('width is clamped to maxWidth', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', width: 500, maxWidth: 200 }],
            });

            const col = api.getColumn('a')!;
            expect(col.getActualWidth()).toBeLessThanOrEqual(200);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                └── a width:200
            `);
        });
    });

    describe('column headers', () => {
        describe('header height follows header row type changes', () => {
            const rowClasses = (api: GridApi) =>
                Array.from(TestGridsManager.getHTMLElement(api)!.querySelectorAll('.ag-header-row'), (row) =>
                    ['ag-header-row-group', 'ag-header-row-column', 'ag-header-row-filter'].find((cls) =>
                        row.classList.contains(cls)
                    )
                );
            const heights = { headerHeight: 30, groupHeaderHeight: 20, floatingFiltersHeight: 40 };
            const filteredColDefs = [
                { field: 'a', filter: 'agTextColumnFilter', floatingFilter: true },
                { field: 'b', filter: 'agTextColumnFilter', floatingFilter: true },
            ];
            const groupedColDefs = [{ headerName: 'Group', children: [{ field: 'a' }, { field: 'b' }] }];

            test('[column, floating filter] -> [group, column]', async () => {
                const api = await gridsManager.createGridAndWait(
                    'myGrid',
                    { ...heights, columnDefs: filteredColDefs, rowData: [{ a: 'a1', b: 'b1' }] },
                    { modules: [TextFilterModule] }
                );
                expect(rowClasses(api)).toEqual(['ag-header-row-column', 'ag-header-row-filter']);
                // The header is sized for its rows plus the theme's header row border.
                const border = getHeaderHeight(api) - (30 + 40);
                expect(border).toBeGreaterThanOrEqual(0);

                api.setGridOption('columnDefs', groupedColDefs);

                await waitFor(() => expect(rowClasses(api)).toEqual(['ag-header-row-group', 'ag-header-row-column']));
                await waitFor(() => expect(getHeaderHeight(api)).toBe(20 + 30 + border));
            });

            test('[group, column] -> [column, floating filter]', async () => {
                const api = await gridsManager.createGridAndWait(
                    'myGrid',
                    { ...heights, columnDefs: groupedColDefs, rowData: [{ a: 'a1', b: 'b1' }] },
                    { modules: [TextFilterModule] }
                );
                expect(rowClasses(api)).toEqual(['ag-header-row-group', 'ag-header-row-column']);
                const border = getHeaderHeight(api) - (20 + 30);
                expect(border).toBeGreaterThanOrEqual(0);

                api.setGridOption('columnDefs', filteredColDefs);

                await waitFor(() => expect(rowClasses(api)).toEqual(['ag-header-row-column', 'ag-header-row-filter']));
                await waitFor(() => expect(getHeaderHeight(api)).toBe(30 + 40 + border));
            });
        });

        test('headerValueGetter overrides headerName', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        colId: 'a',
                        headerName: 'Original',
                        headerValueGetter: () => 'Dynamic Header',
                    },
                    { colId: 'b' },
                ],
            });

            // The display name should come from headerValueGetter
            const displayName = api.getDisplayNameForColumn(api.getColumn('a')!, 'header');
            expect(displayName).toBe('Dynamic Header');

            await new GridColumns(api, 'dynamic headers').checkColumns(`
                CENTER
                ├── a "Dynamic Header" width:200
                └── b width:200
            `);
        });

        describe('a headerValueGetter reading pivot mode is re-evaluated when pivotMode is toggled through the API', () => {
            const modeOf = (params: { api: GridApi }) => (params.api.isPivotMode() ? 'pivot' : 'flat');
            /** Group and column header texts, and the floating filter buttons' labels, as shown. */
            const shownHeaders = (api: GridApi) => {
                const gridElement = TestGridsManager.getHTMLElement(api)!;
                return {
                    groups: Array.from(
                        gridElement.querySelectorAll('.ag-header-group-cell .ag-header-group-text'),
                        (e) => e.textContent!.trim()
                    ),
                    columns: Array.from(
                        gridElement.querySelectorAll('.ag-header-cell[col-id] .ag-header-cell-text'),
                        (e) => e.textContent!.trim()
                    ),
                    filterButtons: Array.from(gridElement.querySelectorAll('.ag-floating-filter-button-button'), (e) =>
                        e.getAttribute('aria-label')
                    ),
                };
            };
            const valueHeaderText = (api: GridApi) =>
                TestGridsManager.getHTMLElement(api)!.querySelector(
                    '.ag-header-cell[col-id="value"] .ag-header-cell-text'
                );
            const flatHeaders = {
                groups: ['G flat'],
                columns: ['Group flat', 'Country', 'sum(V flat)', 'sum(Other)'],
                filterButtons: [
                    'Open Group flat Filter Menu',
                    'Open Country Filter Menu',
                    'Open sum(V flat) Filter Menu',
                    'Open sum(Other) Filter Menu',
                ],
            };
            const pivotHeaders = {
                groups: ['G pivot'],
                columns: ['Group pivot', 'sum(V pivot)', 'sum(Other)'],
                filterButtons: [
                    'Open Group pivot Filter Menu',
                    'Open sum(V pivot) Filter Menu',
                    'Open sum(Other) Filter Menu',
                ],
            };

            test.each([
                { name: 'without the side bar', sideBar: undefined },
                {
                    name: 'with the columns tool panel shown',
                    sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
                },
            ])('$name', async (row) => {
                const sideBar = row.sideBar;
                const api = await gridsManager.createGridAndWait(
                    'myGrid',
                    {
                        columnDefs: [
                            { field: 'country', rowGroup: true },
                            {
                                headerName: 'G',
                                headerValueGetter: (params) => 'G ' + modeOf(params),
                                children: [
                                    {
                                        field: 'value',
                                        aggFunc: 'sum',
                                        filter: 'agNumberColumnFilter',
                                        floatingFilter: true,
                                        headerValueGetter: (params) => 'V ' + modeOf(params),
                                    },
                                    { field: 'other', aggFunc: 'sum' },
                                ],
                            },
                        ],
                        autoGroupColumnDef: { headerValueGetter: (params) => 'Group ' + modeOf(params) },
                        rowData: [{ country: 'A', value: 1, other: 2 }],
                        ...(sideBar ? { sideBar } : {}),
                    },
                    { modules: [ColumnsToolPanelModule, NumberFilterModule, PivotModule, SideBarModule] }
                );
                // The row group column shows only outside pivot mode, so its header tells each toggle has landed.
                const settle = async (on: boolean) => {
                    await waitFor(() =>
                        expect({
                            pivotMode: api.isPivotMode(),
                            countryShown: shownHeaders(api).columns.includes('Country'),
                        }).toEqual({ pivotMode: on, countryShown: !on })
                    );
                    await asyncSetTimeout(0);
                };
                await settle(false);
                expect(api.isToolPanelShowing()).toBe(!!sideBar);
                expect(shownHeaders(api)).toEqual(flatHeaders);
                const valueHeaderBefore = valueHeaderText(api);

                api.setGridOption('pivotMode', true);
                await settle(true);
                expect(shownHeaders(api)).toEqual(pivotHeaders);

                api.setGridOption('pivotMode', false);
                await settle(false);
                expect(shownHeaders(api)).toEqual(flatHeaders);
                // the default header component is refreshed in place, not created again
                expect(valueHeaderText(api)).toBe(valueHeaderBefore);
            });
        });

        test('field auto-generates headerName with camelCase split', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'firstName' }, { field: 'lastUpdatedDate' }],
            });

            await new GridColumns(api, 'auto headers').checkColumns(`
                CENTER
                ├── firstName "First Name" width:200
                └── lastUpdatedDate "Last Updated Date" width:200
            `);
        });
    });

    describe('column types', () => {
        test('rightAligned column type', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'name', type: 'rightAligned' }, { colId: 'value' }],
            });

            await new GridColumns(api, 'with type').checkColumns(`
                CENTER
                ├── name width:200
                └── value width:200
            `);
        });

        test('custom column type', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnTypes: {
                    wideColumn: { width: 400 },
                    narrowColumn: { width: 80 },
                },
                columnDefs: [{ colId: 'a', type: 'wideColumn' }, { colId: 'b', type: 'narrowColumn' }, { colId: 'c' }],
            });

            await new GridColumns(api, 'custom types').checkColumns(`
                CENTER
                ├── a width:400
                ├── b width:80
                └── c width:200
            `);
        });

        test('type as array applies all listed types', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnTypes: {
                    bold: { cellClass: 'bold' },
                    italic: { cellClass: 'italic' },
                },
                columnDefs: [{ colId: 'a', type: ['bold', 'italic'] }],
            });
            await new GridColumns(api, `type as array applies all listed types setup`).checkColumns(`
                CENTER
                └── a width:200
            `);
            await new GridRows(api, `type as array applies all listed types setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const col = api.getColumn('a')!;
            expect(col.getColDef().cellClass).toBeTruthy();
            await new GridRows(api, `type as array applies all listed types final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('unknown type key in colDef without userTypes is a warn-only no-op', async () => {
            // Asserts the warn-only #36; suppress only that id so any other diagnostic still throws.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [36] });
            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', type: 'does-not-exist' }],
            });
            await new GridColumns(api, `unknown type key in colDef without userTypes is a warn-only no-op setup`)
                .checkColumns(`
                    CENTER
                    └── a width:200
                `);
            await new GridRows(api, `unknown type key in colDef without userTypes is a warn-only no-op setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );

            expect(api.getColumn('a')).toBeTruthy();
            expect(consoleWarnSpy.mock.calls[0][0]).toContain('warning #36');
            consoleWarnSpy.mockRestore();
            await new GridRows(api, `unknown type key in colDef without userTypes is a warn-only no-op final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);
        });

        test('userTypes that override a default type are rejected (warn-only)', async () => {
            // Asserts the warn-only #34; suppress only that id so any other diagnostic still throws.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [34] });
            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                // 'numericColumn' is a default — overriding should warn and be ignored
                columnTypes: { numericColumn: { cellClass: 'override' } as any },
                columnDefs: [{ colId: 'a', type: 'numericColumn' }],
            });
            await new GridColumns(api, `userTypes that override a default type are rejected (warn-only) setup`)
                .checkColumns(`
                    CENTER
                    └── a width:200
                `);
            await new GridRows(api, `userTypes that override a default type are rejected (warn-only) setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')).toBeTruthy();
            expect(consoleWarnSpy.mock.calls[0][0]).toContain('warning #34');
            consoleWarnSpy.mockRestore();
            await new GridRows(api, `userTypes that override a default type are rejected (warn-only) final state`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                `);
        });

        test('userTypes with nested `type` field is rejected (warn-only)', async () => {
            // Asserts the warn-only #35; suppress only that id so any other diagnostic still throws.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [35] });
            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnTypes: { custom: { type: 'something', cellClass: 'c' } as any },
                columnDefs: [{ colId: 'a', type: 'custom' }],
            });
            await new GridColumns(api, `userTypes with nested _type_ field is rejected (warn-only) setup`).checkColumns(
                `
                    CENTER
                    └── a width:200
                `
            );
            await new GridRows(api, `userTypes with nested _type_ field is rejected (warn-only) setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')).toBeTruthy();
            expect(consoleWarnSpy.mock.calls[0][0]).toContain('warning #35');
            consoleWarnSpy.mockRestore();
            await new GridRows(api, `userTypes with nested _type_ field is rejected (warn-only) final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('unknown type with userTypes present is a warn-only no-op', async () => {
            // Asserts the warn-only #36; suppress only that id so any other diagnostic still throws.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [36] });
            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnTypes: { custom: { cellClass: 'c' } as any },
                columnDefs: [{ colId: 'a', type: 'unknown-type' }],
            });
            await new GridColumns(api, `unknown type with userTypes present is a warn-only no-op setup`).checkColumns(
                `
                    CENTER
                    └── a width:200
                `
            );
            await new GridRows(api, `unknown type with userTypes present is a warn-only no-op setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')).toBeTruthy();
            expect(consoleWarnSpy.mock.calls[0][0]).toContain('warning #36');
            consoleWarnSpy.mockRestore();
            await new GridRows(api, `unknown type with userTypes present is a warn-only no-op final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });

        test('empty type array short-circuits the type assignment', async () => {
            // `convertColumnTypes([])` → empty array → `assignColumnTypes` early-returns on `typeKeysLen === 0`.
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', type: [] }],
            });
            await new GridColumns(api, `empty type array short-circuits the type assignment setup`).checkColumns(`
                CENTER
                └── a width:200
            `);
            await new GridRows(api, `empty type array short-circuits the type assignment setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            expect(api.getColumn('a')).toBeTruthy();
            await new GridRows(api, `empty type array short-circuits the type assignment final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });
    });

    describe('defaultColDef and defaultColGroupDef', () => {
        test('defaultColDef applies to all columns', async () => {
            const api = gridsManager.createGrid('myGrid', {
                defaultColDef: { width: 150 },
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }],
            });

            await new GridColumns(api, 'default width').checkColumns(`
                CENTER
                ├── a width:150
                ├── b width:150
                └── c width:150
            `);
        });

        test('column-specific values override defaultColDef', async () => {
            const api = gridsManager.createGrid('myGrid', {
                defaultColDef: { width: 150 },
                columnDefs: [{ colId: 'a' }, { colId: 'b', width: 300 }, { colId: 'c' }],
            });

            await new GridColumns(api, 'override default').checkColumns(`
                CENTER
                ├── a width:150
                ├── b width:300
                └── c width:150
            `);
        });

        test('defaultColGroupDef applies to all groups', async () => {
            const api = gridsManager.createGrid('myGrid', {
                defaultColGroupDef: { openByDefault: true },
                columnDefs: [
                    {
                        headerName: 'Group',
                        children: [
                            { colId: 'a' },
                            { colId: 'b', columnGroupShow: 'open' },
                            { colId: 'c', columnGroupShow: 'closed' },
                        ],
                    },
                ],
            });

            // Group should be open by default, showing 'open' columns
            await new GridColumns(api, 'open by default').checkColumns(`
                CENTER
                └─┬ "Group" GROUP open
                  ├── a width:200
                  ├── b width:200 columnGroupShow:open
                  └── c width:200 columnGroupShow:closed hidden
            `);
        });
    });

    describe('column updating definitions matching', () => {
        test('columns match by colId when field changes', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'myCol', field: 'name', width: 100 }, { colId: 'other' }],
            });

            const col1 = api.getColumn('myCol')!;

            // Update field but keep colId — should reuse same column instance
            api.setGridOption('columnDefs', [{ colId: 'myCol', field: 'fullName', width: 200 }, { colId: 'other' }]);

            const col2 = api.getColumn('myCol')!;
            expect(col2).toBe(col1); // Same instance

            await new GridColumns(api, 'field changed').checkColumns(`
                CENTER
                ├── myCol "Full Name" width:200
                └── other width:200
            `);
        });

        test('columns match by field when colId not specified', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'name' }, { field: 'age' }],
            });

            const col1 = api.getColumn('name')!;

            api.setGridOption('columnDefs', [{ field: 'name', width: 300 }, { field: 'age' }]);

            const col2 = api.getColumn('name')!;
            expect(col2).toBe(col1); // Same instance matched by field

            await new GridColumns(api, 'matched by field').checkColumns(`
                CENTER
                ├── name "Name" width:300
                └── age "Age" width:200
            `);
        });

        test('the grid states its column count as the column definitions change', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
            });
            const colCount = () => getGridElement(api)!.querySelector('[aria-colcount]')?.getAttribute('aria-colcount');
            const seen = [colCount()];

            api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'c' }]);
            seen.push(colCount());
            api.setGridOption('columnDefs', [{ field: 'a' }]);
            seen.push(colCount());

            expect(seen).toEqual(['2', '3', '1']);
        });
    });

    describe('aligned grids column sync', () => {
        test('column changes sync between aligned grids', async () => {
            const columnDefs: ColDef[] = [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }];

            // Both grids reference each other for bidirectional sync
            const api1 = gridsManager.createGrid('grid1', { columnDefs });
            const api2 = gridsManager.createGrid('grid2', { columnDefs });

            // Set up bidirectional alignment after both grids are created
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);

            // Both grids should have same columns initially
            await new GridColumns(api1, 'grid1 initial').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);
            await new GridColumns(api2, 'grid2 initial').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── c width:200
            `);

            // Hide column in grid1 — grid2 should sync
            api1.setColumnsVisible(['b'], false);

            await new GridColumns(api1, 'grid1 after hide').checkColumns(`
                CENTER
                ├── a width:200
                └── c width:200
            `);

            // Grid2 should mirror grid1's change via aligned grid sync
            await new GridColumns(api2, 'grid2 after sync').checkColumns(`
                CENTER
                ├── a width:200
                └── c width:200
            `);
        });

        test('a flex column a resize holds on its maxWidth is reported, and its width reaches the other grid where it is fixed', async () => {
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: [
                    { colId: 'a', width: 800 },
                    { colId: 'b', flex: 1, maxWidth: 300 },
                ],
            });
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: [
                    { colId: 'a', width: 800 },
                    { colId: 'b', width: 200 },
                ],
            });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const resized: string[][] = [];
            api1.addEventListener('columnResized', (e) => resized.push(e.columns!.map((col) => col.getColId())));
            const widths = (api: GridApi) => ['a', 'b'].map((id) => api.getColumn(id)!.getActualWidth());

            api1.setColumnWidths([{ key: 'a', newWidth: 600 }]);

            await waitFor(() => expect(resized).toEqual([['a', 'b']]));
            expect([widths(api1), widths(api2)]).toEqual([
                [600, 300],
                [600, 300],
            ]);
        });

        test("a width outside the other grid's bounds lands on its bound there, and the rest of the change still lands", async () => {
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: [
                    { colId: 'a', width: 100, minWidth: 50 },
                    { colId: 'b', width: 100 },
                ],
            });
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: [
                    { colId: 'a', width: 100, minWidth: 80 },
                    { colId: 'b', width: 100 },
                ],
            });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);
            let resizedInGrid2 = 0;
            api2.addEventListener('columnResized', () => ++resizedInGrid2);

            api1.setColumnWidths([
                { key: 'a', newWidth: 60 },
                { key: 'b', newWidth: 200 },
            ]);

            expect(['a', 'b'].map((id) => api2.getColumn(id)!.getActualWidth())).toEqual([80, 200]);
            // listeners hear `columnResized` a tick later
            await asyncSetTimeout(0);
            expect(resizedInGrid2).toBe(1);

            // mid-drag, a further move past this grid's bound changes nothing here, so raises nothing
            api1.setColumnWidths([{ key: 'a', newWidth: 55 }], false);
            await asyncSetTimeout(0);
            expect(resizedInGrid2).toBe(1);
        });

        test("the other grid copies a resize exactly under its own colResizeDefault 'shift'", () => {
            const columnDefs: ColDef[] = ['a', 'b', 'c'].map((colId) => ({ colId, width: 100 }));
            const api1 = gridsManager.createGrid('grid1', { columnDefs });
            const api2 = gridsManager.createGrid('grid2', { columnDefs, colResizeDefault: 'shift' });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);

            api1.setColumnWidths([{ key: 'a', newWidth: 250 }]);

            expect(['a', 'b', 'c'].map((id) => api2.getColumn(id)!.getActualWidth())).toEqual([250, 100, 100]);
        });

        test('the other grid takes a resized width but re-flexes its own flex columns to its own space', () => {
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: [
                    { colId: 'a', width: 200 },
                    { colId: 'b', flex: 1 },
                ],
            });
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: [
                    { colId: 'a', width: 200 },
                    { colId: 'z', width: 100 },
                    { colId: 'b', flex: 1 },
                ],
            });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const width = (api: GridApi, colId: string) => api.getColumn(colId)!.getActualWidth();

            api1.setColumnWidths([{ key: 'a', newWidth: 300 }]);

            expect([width(api1, 'a'), width(api1, 'b')]).toEqual([300, 700]);
            // `z` takes 100 of grid2's space, so its `b` flexes to 600, not to grid1's 700
            expect([width(api2, 'a'), width(api2, 'b')]).toEqual([300, 600]);
        });

        test.each([
            { where: 'after', colId: 'a', widths: [300, 500, 200] },
            { where: 'before', colId: 'c', widths: [200, 500, 300] },
        ])(
            'a column state width keeps a flex column $where it flexed in the other grid, and the grids aligned',
            ({ colId, widths }) => {
                const gridOptions = {
                    columnDefs: [
                        { colId: 'a', width: 200 },
                        { colId: 'b', flex: 1 },
                        { colId: 'c', width: 200 },
                    ],
                };
                const api1 = gridsManager.createGrid('grid1', gridOptions);
                const api2 = gridsManager.createGrid('grid2', gridOptions);
                api1.setGridOption('alignedGrids', [{ api: api2 }]);
                const layout = (api: GridApi) => ({
                    widths: ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getActualWidth()),
                    flex: api.getColumn('b')!.getFlex(),
                });

                api1.applyColumnState({ state: [{ colId, width: 300 }] });

                expect([layout(api1), layout(api2)]).toEqual([
                    { widths, flex: 1 },
                    { widths, flex: 1 },
                ]);
            }
        );

        test('a viewport resize in one grid leaves the flex columns of the other grid flexing', async () => {
            const originalGridWidth = mockGridLayout.gridWidth;
            try {
                const api1 = gridsManager.createGrid('grid1', {
                    columnDefs: ['a', 'b', 'c'].map((colId) => ({ colId, flex: 1 })),
                });
                const api2 = gridsManager.createGrid('grid2', {
                    columnDefs: [
                        { colId: 'a', flex: 1 },
                        { colId: 'b', width: 300 },
                        { colId: 'c', flex: 1 },
                    ],
                });
                api1.setGridOption('alignedGrids', [{ api: api2 }]);
                const flexes = () => [api2.getColumn('a')!.getFlex(), api2.getColumn('c')!.getFlex()];

                mockGridLayout.gridWidth = 1100;
                triggerResizeObservers();
                await waitFor(() => expect(api1.getColumn('b')!.getActualWidth()).toBe(366));

                expect(flexes()).toEqual([1, 1]);
                expect(api2.getColumn('b')!.getActualWidth()).toBe(366);
            } finally {
                mockGridLayout.gridWidth = originalGridWidth;
            }
        });

        test('a flex: 0 column is aligned as a column with no flex', () => {
            const api1 = gridsManager.createGrid('grid1', { columnDefs: [{ colId: 'x', flex: 0, width: 100 }] });
            const api2 = gridsManager.createGrid('grid2', { columnDefs: [{ colId: 'x', flex: 0, width: 200 }] });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);

            // refused below its min width, the resize still reports its column, at the width it keeps
            api1.setColumnWidths([{ key: 'x', newWidth: 5 }]);

            expect(api2.getColumn('x')!.getActualWidth()).toBe(100);
        });

        test('flex columns stay aligned as a column hides and a column group opens and closes', () => {
            const gridOptions: GridOptions = {
                defaultColDef: { flex: 1 },
                columnDefs: [
                    { colId: 'athlete' },
                    { colId: 'age' },
                    {
                        headerName: 'Medals',
                        groupId: 'medals',
                        children: [
                            { colId: 'total', columnGroupShow: 'closed' },
                            { colId: 'gold', columnGroupShow: 'open' },
                            { colId: 'silver', columnGroupShow: 'open' },
                        ],
                    },
                ],
            };
            const api1 = gridsManager.createGrid('grid1', gridOptions);
            const api2 = gridsManager.createGrid('grid2', gridOptions);
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);
            const widths = (api: GridApi) =>
                api.getAllDisplayedColumns().map((col) => `${col.getColId()}:${col.getActualWidth()}`);
            const seen: string[][][] = [];

            api1.setColumnsVisible(['age'], false);
            seen.push([widths(api1), widths(api2)]);
            api1.setColumnGroupOpened('medals', true);
            seen.push([widths(api1), widths(api2)]);
            api1.setColumnGroupOpened('medals', false);
            seen.push([widths(api1), widths(api2)]);

            const hidden = ['athlete:500', 'total:500'];
            const opened = ['athlete:333', 'gold:334', 'silver:333'];
            expect(seen).toEqual([
                [hidden, hidden],
                [opened, opened],
                [hidden, hidden],
            ]);
        });

        test('a flex changed in one grid passes the widths it gives to the other grid', () => {
            const gridOptions = {
                columnDefs: [
                    { colId: 'a', width: 200 },
                    { colId: 'b', flex: 1 },
                    { colId: 'c', flex: 1 },
                ],
            };
            const api1 = gridsManager.createGrid('grid1', gridOptions);
            const api2 = gridsManager.createGrid('grid2', gridOptions);
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const widths = (api: GridApi) => ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getActualWidth());

            api1.applyColumnState({ state: [{ colId: 'b', flex: 3 }] });

            expect([widths(api1), widths(api2)]).toEqual([
                [200, 600, 200],
                [200, 600, 200],
            ]);
            expect(api2.getColumn('c')!.getFlex()).toBe(1);
        });

        test('a resize or a viewport resize in one grid leaves a column flexing differently in the other grid flexing there', async () => {
            const originalGridWidth = mockGridLayout.gridWidth;
            try {
                const columnDefs = (flex: number) => [
                    { colId: 'a', width: 200 },
                    { colId: 'b', flex },
                ];
                const api1 = gridsManager.createGrid('grid1', { columnDefs: columnDefs(1) });
                const api2 = gridsManager.createGrid('grid2', { columnDefs: columnDefs(2) });
                api1.setGridOption('alignedGrids', [{ api: api2 }]);
                const state = () => [api2.getColumn('a')!.getActualWidth(), api2.getColumn('b')!.getFlex()];

                api1.setColumnWidths([{ key: 'a', newWidth: 300 }]);
                const resized = state();
                mockGridLayout.gridWidth = 1100;
                triggerResizeObservers();
                await waitFor(() => expect(api1.getColumn('b')!.getActualWidth()).toBe(800));

                expect([resized, state()]).toEqual([
                    [300, 2],
                    [300, 2],
                ]);
            } finally {
                mockGridLayout.gridWidth = originalGridWidth;
            }
        });

        test('a resize in one grid passes a flexed width to a flex column pinned in the other grid, which takes it as a fixed width', () => {
            const columnDefs = (pinned: 'left' | null) => [
                { colId: 'a', width: 200 },
                { colId: 'b', flex: 1, pinned },
            ];
            const api1 = gridsManager.createGrid('grid1', { columnDefs: columnDefs(null) });
            const api2 = gridsManager.createGrid('grid2', { columnDefs: columnDefs('left') });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);

            api1.setColumnWidths([{ key: 'a', newWidth: 300 }]);

            expect(api2.getColumn('b')!.getActualWidth()).toBe(api1.getColumn('b')!.getActualWidth());
            expect([api1.getColumn('b')!.getFlex(), api2.getColumn('b')!.getFlex()]).toEqual([1, null]);
        });

        test('a resize in one grid ends the flex of the column in the other grid whose width it already had', () => {
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: ['a', 'b'].map((colId) => ({ colId, flex: 1 })),
            });
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: [
                    { colId: 'a', flex: 1 },
                    { colId: 'z', width: 200 },
                    { colId: 'b', flex: 1 },
                ],
            });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const columns = (api: GridApi) =>
                ['a', 'b'].map((id) => {
                    const col = api.getColumn(id)!;
                    return `${id}:${col.getActualWidth()}:${col.getFlex()}`;
                });

            // grid2's `a` already flexes to 400
            api1.setColumnWidths([{ key: 'a', newWidth: 400 }]);
            api2.setColumnsVisible(['z'], false);

            expect([columns(api1), columns(api2)]).toEqual([
                ['a:400:null', 'b:600:1'],
                ['a:400:null', 'b:600:1'],
            ]);
        });

        test('a resize in one grid leaving a flex column at its width leaves it flexing in the other grid', () => {
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: ['a', 'b'].map((colId) => ({ colId, flex: 1 })),
            });
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: [
                    { colId: 'a', flex: 1 },
                    { colId: 'z', width: 200 },
                    { colId: 'b', flex: 1 },
                ],
            });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const columns = (api: GridApi) =>
                ['a', 'b'].map((id) => {
                    const col = api.getColumn(id)!;
                    return `${id}:${col.getActualWidth()}:${col.getFlex()}`;
                });

            // as a drag released where it started: a finished resize naming `a`, whose width does not change
            api1.setColumnWidths([{ key: 'a', newWidth: 500 }]);

            expect([columns(api1), columns(api2)]).toEqual([
                ['a:500:1', 'b:500:1'],
                ['a:400:1', 'b:400:1'],
            ]);
        });

        test('a resize refused in one grid leaves a column flexing differently in the other grid flexing there', () => {
            const columnDefs = (flex: number) => [
                { colId: 'a', width: 200 },
                { colId: 'b', flex, minWidth: 50 },
            ];
            const api1 = gridsManager.createGrid('grid1', { columnDefs: columnDefs(1) });
            const api2 = gridsManager.createGrid('grid2', { columnDefs: columnDefs(2) });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);

            api1.setColumnWidths([{ key: 'b', newWidth: 10 }]);

            expect([api1.getColumn('b')!.getFlex(), api2.getColumn('b')!.getFlex()]).toEqual([1, 2]);
        });

        test('a resize in one grid flexes the other grid around its own resized columns, not a column flexing only there', () => {
            const api1 = gridsManager.createGrid('grid1', {
                columnDefs: [{ colId: 'a', width: 200 }, ...['b', 'c', 'd'].map((colId) => ({ colId, flex: 1 }))],
            });
            const api2 = gridsManager.createGrid('grid2', {
                columnDefs: [
                    { colId: 'a', width: 200 },
                    { colId: 'b', flex: 1 },
                    { colId: 'c', width: 300 },
                    { colId: 'd', flex: 1 },
                ],
            });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const columns = (api: GridApi) =>
                ['a', 'b', 'c', 'd'].map((id) => {
                    const col = api.getColumn(id)!;
                    return `${id}:${col.getActualWidth()}:${col.getFlex()}`;
                });

            api1.setColumnWidths([{ key: 'a', newWidth: 300 }]);

            expect([columns(api1), columns(api2)]).toEqual([
                ['a:300:null', 'b:233:1', 'c:234:1', 'd:233:1'],
                ['a:300:null', 'b:233:1', 'c:234:null', 'd:233:1'],
            ]);
        });

        test('an auto-size in one grid re-flexes every flex column in the other grid, as it did in its own', async () => {
            const gridOptions = {
                columnDefs: [
                    { colId: 'b', flex: 1 },
                    { colId: 'a', field: 'a', width: 300 },
                ],
                rowData: [{ a: 'x' }],
            };
            const api1 = gridsManager.createGrid('grid1', gridOptions, { modules: [ColumnAutoSizeModule] });
            const api2 = gridsManager.createGrid('grid2', gridOptions, { modules: [ColumnAutoSizeModule] });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const widths = (api: GridApi) => ['b', 'a'].map((id) => api.getColumn(id)!.getActualWidth());

            api1.autoSizeColumns(['a']);

            // the auto-size announces its widths once measured
            await waitFor(() => expect(widths(api2)[1]).toBe(widths(api1)[1]));
            expect(widths(api1)[1]).not.toBe(300);
            expect(widths(api2)).toEqual(widths(api1));
        });

        test.each([
            ['fixed', { width: 150 }],
            ['flexing with another factor', { flex: 2 }],
        ])(
            'an auto-size in one grid gives a column it re-flexed, %s in the other grid, its width, fixed',
            async (_kind, colDefB) => {
                const columnDefs = (b: ColDef) => [
                    { colId: 'b', ...b },
                    { colId: 'a', field: 'a', width: 300 },
                ];
                const rowData = [{ a: 'x' }];
                const api1 = gridsManager.createGrid(
                    'grid1',
                    { columnDefs: columnDefs({ flex: 1 }), rowData },
                    { modules: [ColumnAutoSizeModule] }
                );
                const api2 = gridsManager.createGrid(
                    'grid2',
                    { columnDefs: columnDefs(colDefB), rowData },
                    { modules: [ColumnAutoSizeModule] }
                );
                api1.setGridOption('alignedGrids', [{ api: api2 }]);
                const widths = (api: GridApi) => ['b', 'a'].map((id) => api.getColumn(id)!.getActualWidth());

                api1.autoSizeColumns(['a']);

                await waitFor(() => expect(widths(api2)[1]).not.toBe(300));
                expect(widths(api2)).toEqual(widths(api1));
                expect([api1.getColumn('b')!.getFlex(), api2.getColumn('b')!.getFlex()]).toEqual([1, null]);
            }
        );

        test('a group fit in one grid re-flexes every flex column in the other grid, those before the group too', async () => {
            const measured = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
                this: HTMLElement
            ) {
                return this.tagName === 'FORM' ? 300 : 0;
            });
            try {
                const columnDefs = (x: ColDef) => [
                    { colId: 'x', ...x },
                    {
                        headerName: 'g',
                        groupId: 'g',
                        children: [{ colId: 'a', field: 'a', width: 200, suppressAutoSize: true }],
                    },
                    { colId: 'y', flex: 1 },
                ];
                const gridOptions = (x: ColDef) => ({ columnDefs: columnDefs(x), autoSizePadding: 0, rowData: [{}] });
                const modules = { modules: [ColumnAutoSizeModule] };
                const api1 = gridsManager.createGrid('grid1', gridOptions({ width: 200 }), modules);
                const api2 = gridsManager.createGrid('grid2', gridOptions({ flex: 1 }), modules);
                api1.setGridOption('alignedGrids', [{ api: api2 }]);
                const widths = (api: GridApi) => ['x', 'a', 'y'].map((id) => api.getColumn(id)!.getActualWidth());
                const bar = TestGridsManager.getHTMLElement(api1)!.querySelector<HTMLElement>(
                    '.ag-header-group-cell .ag-header-cell-resize'
                )!;

                bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
                await asyncSetTimeout(0);

                expect([widths(api1), widths(api2)]).toEqual([
                    [200, 300, 500],
                    [350, 300, 350],
                ]);
            } finally {
                measured.mockRestore();
            }
        });

        test('a group fit in one grid lands the same widths in the other, its flex columns re-flexing in both', async () => {
            const measured = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
                this: HTMLElement
            ) {
                return this.tagName === 'FORM' ? 600 : 0;
            });
            try {
                const gridOptions = () => ({
                    columnDefs: [
                        {
                            headerName: 'g',
                            groupId: 'g',
                            children: [
                                { colId: 'a', field: 'a', width: 100, suppressAutoSize: true },
                                { colId: 'b', field: 'b', flex: 1, resizable: false, suppressAutoSize: true },
                            ],
                        },
                        { colId: 'e', flex: 1 },
                    ],
                    autoSizePadding: 0,
                    rowData: [{}],
                });
                const modules = { modules: [ColumnAutoSizeModule] };
                const api1 = gridsManager.createGrid('grid1', gridOptions(), modules);
                const api2 = gridsManager.createGrid('grid2', gridOptions(), modules);
                api1.setGridOption('alignedGrids', [{ api: api2 }]);
                const widths = (api: GridApi) => ['a', 'b', 'e'].map((id) => api.getColumn(id)!.getActualWidth());
                const bar = TestGridsManager.getHTMLElement(api1)!.querySelector<HTMLElement>(
                    '.ag-header-group-cell .ag-header-cell-resize'
                )!;

                bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
                await asyncSetTimeout(0);

                // `a` takes the fit's 50px; `b`, left at its width, keeps its flex and shares the rest with `e`
                expect([widths(api1), widths(api2)]).toEqual([
                    [150, 425, 425],
                    [150, 425, 425],
                ]);
            } finally {
                measured.mockRestore();
            }
        });

        test('a group drag in one grid that leaves a flex column on its bound lands the same widths in the other', async () => {
            const gridOptions = () => ({
                columnDefs: [
                    {
                        headerName: 'g',
                        groupId: 'g',
                        children: [
                            { colId: 'a', field: 'a', width: 100 },
                            { colId: 'b', field: 'b', flex: 1, maxWidth: 450 },
                        ],
                    },
                    { colId: 'e', flex: 1 },
                ],
            });
            const api1 = gridsManager.createGrid('grid1', gridOptions());
            const api2 = gridsManager.createGrid('grid2', gridOptions());
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const widths = (api: GridApi) => ['a', 'b', 'e'].map((id) => api.getColumn(id)!.getActualWidth());
            expect(widths(api1)).toEqual([100, 450, 450]);
            const bar = TestGridsManager.getHTMLElement(api1)!.querySelector<HTMLElement>(
                '.ag-header-group-cell .ag-header-cell-resize'
            )!;

            // `b` is on its maxWidth, so `a` takes the 100px and `b` keeps flexing at its width, bounding the pass
            const dispatcher = new DragEventDispatcher('mouse');
            await dispatcher.startDrag(bar, 500, 10);
            await dispatcher.movePointer(bar, 600, 10);
            await dispatcher.finishDrag();
            await asyncSetTimeout(0);

            expect([widths(api1), widths(api2)]).toEqual([
                [200, 450, 350],
                [200, 450, 350],
            ]);
        });

        test('a column flexed again in one grid passes its width to the other grid, where it no longer flexes', () => {
            const gridOptions = {
                columnDefs: [
                    { colId: 'a', width: 200 },
                    { colId: 'b', flex: 1 },
                    { colId: 'c', width: 200 },
                ],
            };
            const api1 = gridsManager.createGrid('grid1', gridOptions);
            const api2 = gridsManager.createGrid('grid2', gridOptions);
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const widths = (api: GridApi) => ['a', 'b', 'c'].map((id) => api.getColumn(id)!.getActualWidth());
            api1.setColumnWidths([{ key: 'b', newWidth: 300 }]);

            api1.resetColumnState();

            expect([widths(api1), widths(api2)]).toEqual([
                [200, 600, 200],
                [200, 600, 200],
            ]);
            expect(api2.getColumn('b')!.getFlex()).toBeNull();
        });

        test('a grid destroyed by another aligned grid replaying a change is not sent it', () => {
            const gridOptions = { columnDefs: ['a', 'b'].map((colId) => ({ colId, width: 100 })) };
            const api1 = gridsManager.createGrid('grid1', gridOptions);
            const api2 = gridsManager.createGrid('grid2', gridOptions);
            const api3 = gridsManager.createGrid('grid3', gridOptions);
            api1.setGridOption('alignedGrids', [{ api: api2 }, { api: api3 }]);
            api2.getColumn('a')!.addEventListener('widthChanged', () => api3.destroy());

            api1.setColumnWidths([{ key: 'a', newWidth: 150 }]);

            expect([api2.getColumn('a')!.getActualWidth(), api3.isDestroyed()]).toEqual([150, true]);
        });

        test('a listener throwing on a replayed change stops neither grid telling the other its later changes', () => {
            const columnDefs = ['a', 'b'].map((colId) => ({ colId, width: 100 }));
            const api1 = gridsManager.createGrid('grid1', { columnDefs });
            const api2 = gridsManager.createGrid('grid2', { columnDefs });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);
            let throwNext = true;
            api2.getColumn('a')!.addEventListener('widthChanged', () => {
                if (throwNext) {
                    throwNext = false;
                    throw new Error('listener failed');
                }
            });
            const widths = (api: GridApi) => api.getAllDisplayedColumns().map((col) => col.getActualWidth());

            expect(() => api1.setColumnWidths([{ key: 'a', newWidth: 150 }])).toThrow('listener failed');
            expect([throwNext, widths(api2)]).toEqual([false, [150, 100]]);

            // the receiving grid's own change goes first, as a replay completing would reset what the throw left
            api2.setColumnWidths([{ key: 'b', newWidth: 120 }]);
            api1.setColumnWidths([{ key: 'a', newWidth: 160 }]);

            expect([widths(api1), widths(api2)]).toEqual([
                [160, 120],
                [160, 120],
            ]);
        });

        test("colResizeDefault 'shift': the other grid takes the widths a shift resize sets, adjacent column included", () => {
            const columnDefs = ['a', 'b', 'c', 'd'].map((colId) => ({ colId, width: 100 }));
            const api1 = gridsManager.createGrid('grid1', { columnDefs, colResizeDefault: 'shift' });
            // a replay takes nothing from a neighbour, so grid2 changes only the widths it is sent
            const api2 = gridsManager.createGrid('grid2', { columnDefs });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);
            const widths = (api: GridApi) => api.getAllDisplayedColumns().map((col) => col.getActualWidth());

            api1.setColumnWidths([{ key: 'a', newWidth: 150 }]);

            expect([widths(api1), widths(api2)]).toEqual([
                [150, 50, 100, 100],
                [150, 50, 100, 100],
            ]);
        });

        test("a grid taking another's column change gives it its vertical scrollbar", () => {
            const columnDefs = ['a', 'b'].map((colId) => ({ colId, width: 100 }));
            const api1 = gridsManager.createGrid('grid1', { columnDefs });
            const api2 = gridsManager.createGrid('grid2', { columnDefs, alwaysShowVerticalScroll: true });
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            api2.setGridOption('alignedGrids', [{ api: api1 }]);

            api1.setColumnWidths([{ key: 'a', newWidth: 150 }]);
            expect(api1.getGridOption('alwaysShowVerticalScroll')).toBe(true);

            // already given, so a second change leaves it
            api1.setColumnWidths([{ key: 'a', newWidth: 160 }]);
            expect(api1.getGridOption('alwaysShowVerticalScroll')).toBe(true);
        });

        test('a grid aligned through a callback of refs follows column changes and horizontal scrolls', async () => {
            const columnDefs = Array.from({ length: 10 }, (_, i) => ({ colId: `c${i}`, width: 200 }));
            const api1 = gridsManager.createGrid('grid1', { columnDefs, rowData: [{}] });
            const api2 = gridsManager.createGrid('grid2', { columnDefs, rowData: [{}] });
            const destroyed = gridsManager.createGrid('grid3', { columnDefs, rowData: [{}] });
            destroyed.destroy();
            // an unset ref and a destroyed grid are skipped, and a grid with no aligned grids of its own tells none back
            api1.setGridOption('alignedGrids', () => [{ current: { api: api2 } }, { current: null }, destroyed]);
            await asyncSetTimeout(0);

            api1.setColumnWidths([{ key: 'c0', newWidth: 300 }]);
            expect(api2.getColumn('c0')!.getActualWidth()).toBe(300);

            // only a destroyed grid left: nothing to tell
            api1.setGridOption('alignedGrids', [destroyed]);
            api1.setColumnWidths([{ key: 'c0', newWidth: 250 }]);
            expect(api2.getColumn('c0')!.getActualWidth()).toBe(300);
            api1.setGridOption('alignedGrids', () => [{ current: { api: api2 } }]);

            const viewport = (api: GridApi) =>
                TestGridsManager.getHTMLElement(api)!.querySelector<HTMLElement>('.ag-grid-viewport')!;
            viewport(api1).scrollLeft = 400;
            viewport(api1).dispatchEvent(new Event('scroll'));
            await waitFor(() => expect(viewport(api2).scrollLeft).toBe(400));
        });

        test('a flex column given the other grid width keeps its width and turns fixed, in its column state and in the grid state', () => {
            const api1 = gridsManager.createGrid('grid1', { columnDefs: [{ colId: 'a', width: 200 }] });
            const api2 = gridsManager.createGrid(
                'grid2',
                { columnDefs: [{ colId: 'a', flex: 1, minWidth: 300, maxWidth: 300 }] },
                { modules: [GridStateModule] }
            );
            api1.setGridOption('alignedGrids', [{ api: api2 }]);
            const sizing = () => api2.getState().columnSizing?.columnSizingModel.find((col) => col.colId === 'a');
            expect(api2.getColumn('a')!.getActualWidth()).toBe(300);
            expect(sizing()?.flex).toBe(1);

            api1.setColumnWidths([{ key: 'a', newWidth: 300 }]);

            expect(api2.getColumn('a')!.getActualWidth()).toBe(300);
            expect(api2.getColumnState().find((col) => col.colId === 'a')).toMatchObject({ flex: null, width: 300 });
            expect(sizing()).toEqual({ colId: 'a', width: 300 });
        });

        test('an aligned grid entry with no grid is reported, and the others are still told', () => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [18, 19, 20] });
            const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const columnDefs = [{ colId: 'a', width: 100 }];
                const api1 = gridsManager.createGrid('grid1', { columnDefs });
                const api2 = gridsManager.createGrid('grid2', { columnDefs });
                const reported = (): string[] =>
                    errors.mock.calls.flatMap((args) => String(args.join(' ')).match(/#(18|19|20)\b/g) ?? []);

                // from a callback, an empty entry is only reported as one
                api1.setGridOption('alignedGrids', () => [null, { api: api2 }]);
                api1.setColumnWidths([{ key: 'a', newWidth: 150 }]);
                expect(api2.getColumn('a')!.getActualWidth()).toBe(150);
                expect(reported()).toEqual(['#18']);

                // each message is logged once, so #18 is not repeated
                errors.mockClear();
                api1.setGridOption('alignedGrids', [null, { api: null }, { api: api2 }]);
                api1.setColumnWidths([{ key: 'a', newWidth: 160 }]);
                expect(api2.getColumn('a')!.getActualWidth()).toBe(160);
                expect(reported()).toEqual(['#20', '#19']);
            } finally {
                errors.mockRestore();
            }
        });
    });

    describe('value getters and formatters', () => {
        test('valueGetter column has correct header', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        colId: 'fullName',
                        headerName: 'Full Name',
                        valueGetter: (p: any) => p.data?.first + ' ' + p.data?.last,
                    },
                    { field: 'age' },
                ],
                rowData: [{ first: 'John', last: 'Doe', age: 30 }],
            });

            await new GridColumns(api, 'value getter col').checkColumns(`
                CENTER
                ├── fullName "Full Name" width:200
                └── age "Age" width:200
            `);
        });
    });

    describe('suppressMovable and lockPosition', () => {
        test('Shift+Arrow on a focused header moves its column, without Alt, which resizes', async () => {
            const api = gridsManager.createGrid('keyboardMove', {
                columnDefs: ['a', 'b', 'c'].map((colId) => ({ colId, width: 100 })),
                rowData: [{}],
            });
            await asyncSetTimeout(0);
            const order = () => api.getAllDisplayedColumns().map((col) => col.getColId());
            const press = (key: string): void => {
                api.setFocusedHeader('b');
                const header = document.activeElement as HTMLElement;
                // the mock layout puts every header at 0; the move aims past the header's own rect
                const left = api.getColumn('b')!.getLeft()!;
                const rect = vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({
                    left,
                    right: left + 100,
                    top: 0,
                    bottom: 20,
                    width: 100,
                    height: 20,
                    x: left,
                    y: 0,
                } as DOMRect);
                header.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true }));
                rect.mockRestore();
            };

            press('ArrowRight');
            expect(order()).toEqual(['a', 'c', 'b']);
            press('ArrowLeft');
            expect(order()).toEqual(['a', 'b', 'c']);
            expect(api.getColumn('b')!.getActualWidth()).toBe(100);
        });

        test('Shift+Arrow on the header of a suppressMovable column leaves the order, as suppressMovableColumns does, while another column still moves', async () => {
            const columnDefs = (suppressMovable: boolean) =>
                ['a', 'b', 'c', 'd'].map((colId) => ({
                    colId,
                    width: 100,
                    suppressMovable: suppressMovable && colId === 'b',
                }));
            const press = async (api: GridApi, colId: string, key: string): Promise<string[]> => {
                api.setFocusedHeader(colId);
                const header = document.activeElement;
                if (!(header instanceof HTMLElement)) {
                    throw new Error('no focused header');
                }
                const left = api.getColumn(colId)!.getLeft()!;
                // the mock layout puts every header at 0; the move aims past the header's own rect
                const rect = vi.spyOn(header, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, 0, 100, 20));
                header.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true }));
                rect.mockRestore();
                await asyncSetTimeout(0);
                return api.getAllDisplayedColumns().map((col) => col.getColId());
            };
            const create = async (id: string, options: GridOptions) => {
                const api = gridsManager.createGrid(id, { rowData: [{}], ...options });
                await asyncSetTimeout(0);
                return api;
            };

            const control = await create('movable', { columnDefs: columnDefs(false) });
            const controlOrder = await press(control, 'b', 'ArrowRight');
            const column = await create('suppressMovable', { columnDefs: columnDefs(true) });
            const suppressedOrder = await press(column, 'b', 'ArrowRight');
            const otherOrder = await press(column, 'd', 'ArrowLeft');
            const grid = await create('suppressMovableColumns', {
                columnDefs: columnDefs(false),
                suppressMovableColumns: true,
            });
            const gridOrder = await press(grid, 'b', 'ArrowRight');

            expect({ controlOrder, suppressedOrder, otherOrder, gridOrder }).toEqual({
                controlOrder: ['a', 'c', 'b', 'd'],
                suppressedOrder: ['a', 'b', 'c', 'd'],
                otherOrder: ['a', 'b', 'd', 'c'],
                gridOrder: ['a', 'b', 'c', 'd'],
            });
        });

        test('suppressHeaderKeyboardEvent returning true stops keyboard moves, resizes and copies on a column or group', async () => {
            const suppress = () => true;
            let copied = 0;
            const api = gridsManager.createGrid(
                'keyboardSuppressed',
                {
                    columnDefs: [
                        {
                            headerName: 'G',
                            groupId: 'g',
                            suppressHeaderKeyboardEvent: suppress,
                            children: [{ colId: 'a', width: 100, suppressHeaderKeyboardEvent: suppress }],
                        },
                        { colId: 'b', width: 100 },
                    ],
                    rowData: [{}],
                    cellSelection: true,
                    sendToClipboard: () => copied++,
                },
                { modules: [CellSelectionModule, ClipboardModule] }
            );
            await asyncSetTimeout(0);
            api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columns: ['a'] });
            const press = (code: string, modifier: 'shiftKey' | 'altKey' | 'ctrlKey'): void => {
                const key = code === 'KeyC' ? 'c' : code;
                const header = document.activeElement as HTMLElement;
                // the mock layout puts every header at 0; a move aims past the header's own rect
                const rect = vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({
                    left: 0,
                    right: 100,
                    top: 0,
                    bottom: 20,
                    width: 100,
                    height: 20,
                    x: 0,
                    y: 0,
                } as DOMRect);
                header.dispatchEvent(new KeyboardEvent('keydown', { key, code, [modifier]: true, bubbles: true }));
                header.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
                rect.mockRestore();
            };

            for (const headerId of ['a', 'g']) {
                api.setFocusedHeader(headerId);
                press('ArrowRight', 'shiftKey');
                press('ArrowRight', 'ctrlKey');
                press('ArrowRight', 'altKey');
                press('KeyC', 'ctrlKey');
            }
            const copiedWhileSuppressed = copied;
            // the same copy from a header that does not suppress it
            api.setFocusedHeader('b');
            press('KeyC', 'ctrlKey');
            await asyncSetTimeout(0);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['a', 'b']);
            expect(api.getColumn('a')!.getActualWidth()).toBe(100);
            expect([copiedWhileSuppressed, copied]).toEqual([0, 1]);
        });

        test('a header comp key listener on eGridHeader receives the keys the grid resizes with, on a column or group', async () => {
            const seen: string[] = [];
            class Header implements IHeaderComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderParams): void {
                    params.eGridHeader.addEventListener('keydown', () => seen.push('column'));
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            class GroupHeader implements IHeaderGroupComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderGroupParams): void {
                    params.eGridHeader.addEventListener('keydown', () => seen.push('group'));
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
            }
            const api = gridsManager.createGrid('headerCompKeys', {
                columnDefs: [
                    { headerName: 'G', groupId: 'g', headerGroupComponent: GroupHeader, children: [{ colId: 'a' }] },
                    { colId: 'b' },
                ],
                defaultColDef: { width: 100, headerComponent: Header },
            });
            await asyncSetTimeout(0);

            const root = TestGridsManager.getHTMLElement(api)!;
            for (const selector of ['.ag-header-cell[col-id="a"]', '.ag-header-group-cell']) {
                const header = root.querySelector<HTMLElement>(selector)!;
                header.focus();
                header.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
                header.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
            }

            expect(seen).toEqual(['column', 'group']);
            expect(api.getColumn('a')!.getActualWidth()).toBeGreaterThan(100);
        });

        test('suppressHeaderKeyboardEvent stops a keyboard resize on a header whose comp listener prevents the key', async () => {
            class Header implements IHeaderComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderParams): void {
                    params.eGridHeader.addEventListener('keydown', (e) => e.preventDefault());
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            class GroupHeader implements IHeaderGroupComp {
                private readonly eGui = document.createElement('div');
                public init(params: IHeaderGroupParams): void {
                    params.eGridHeader.addEventListener('keydown', (e) => e.preventDefault());
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
            }
            const suppress = () => true;
            const api = gridsManager.createGrid('headerCompPrevented', {
                columnDefs: [
                    {
                        headerName: 'G',
                        groupId: 'g',
                        headerGroupComponent: GroupHeader,
                        suppressHeaderKeyboardEvent: suppress,
                        children: [{ colId: 'a', suppressHeaderKeyboardEvent: suppress }],
                    },
                    { colId: 'b' },
                ],
                defaultColDef: { width: 100, headerComponent: Header },
            });
            await asyncSetTimeout(0);

            const root = TestGridsManager.getHTMLElement(api)!;
            for (const selector of ['.ag-header-cell[col-id="a"]', '.ag-header-group-cell']) {
                const header = root.querySelector<HTMLElement>(selector)!;
                header.focus();
                header.dispatchEvent(
                    new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true })
                );
                header.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
            }

            expect(api.getColumn('a')!.getActualWidth()).toBe(100);
        });

        test('suppressMovable prevents column movement', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'fixed', suppressMovable: true }, { colId: 'movable' }],
            });

            // Column structure should be normal
            await new GridColumns(api, 'with suppressMovable').checkColumns(`
                CENTER
                ├── fixed width:200 suppressMovable
                └── movable width:200
            `);
        });

        test('lockPosition=left keeps column at start', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'locked', lockPosition: 'left' }, { colId: 'b' }],
            });

            await new GridColumns(api, 'lockPosition left').checkColumns(`
                CENTER
                ├── locked width:200 lockPosition:left
                ├── a width:200
                └── b width:200
            `);
        });

        test('lockPosition=right keeps column at end', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'locked', lockPosition: 'right' }, { colId: 'b' }],
            });

            await new GridColumns(api, 'lockPosition right').checkColumns(`
                CENTER
                ├── a width:200
                ├── b width:200
                └── locked width:200 lockPosition:right
            `);
        });

        test.skip('a move made after an earlier animation ended animates for its whole transition', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a' }, { colId: 'b' }, { colId: 'c' }, { colId: 'd' }],
            });
            await asyncSetTimeout(0);
            const moving = () => api.getGridElement()!.querySelector('.ag-column-moving') !== null;
            vi.useFakeTimers();
            try {
                api.moveColumns(['a'], 1);
                vi.advanceTimersByTime(100);
                // joins the first move's animation, which ends 200ms after that move
                api.moveColumns(['a'], 2);
                vi.advanceTimersByTime(150);
                const seen = [moving()];
                api.moveColumns(['a'], 3);
                vi.advanceTimersByTime(100);
                seen.push(moving());
                vi.advanceTimersByTime(100);
                seen.push(moving());

                expect(seen).toEqual([false, true, false]);
            } finally {
                vi.useRealTimers();
            }
        });
    });

    describe('lockVisible', () => {
        test('lockVisible does not prevent API-based hiding (only prevents UI hiding)', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', lockVisible: true }, { colId: 'b' }],
            });

            // lockVisible only prevents hiding via UI (tool panel, menu) — API can still hide
            api.setColumnsVisible(['a'], false);

            // Column a IS hidden because lockVisible doesn't block the API
            await new GridColumns(api, 'a hidden via API despite lockVisible').checkColumns(`
                CENTER
                └── b width:200
            `);

            // But the colDef still has lockVisible set
            expect(api.getColumn('a')!.getColDef().lockVisible).toBe(true);
        });
    });

    describe('column group state', () => {
        test('getColumnGroupState returns expansion state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        groupId: 'myGroup',
                        headerName: 'My Group',
                        openByDefault: true,
                        children: [
                            { colId: 'a' },
                            { colId: 'b', columnGroupShow: 'open' },
                            { colId: 'c', columnGroupShow: 'closed' },
                        ],
                    },
                ],
            });

            const groupState = api.getColumnGroupState();
            expect(groupState).toBeDefined();
            expect(groupState.length).toBeGreaterThan(0);
            const myGroupState = groupState.find((g: any) => g.groupId === 'myGroup');
            expect(myGroupState?.open).toBe(true);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                └─┬ "My Group" GROUP open
                  ├── a width:200
                  ├── b width:200 columnGroupShow:open
                  └── c width:200 columnGroupShow:closed hidden
            `);
        });

        test('setColumnGroupState restores expansion state', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        groupId: 'myGroup',
                        headerName: 'My Group',
                        openByDefault: true,
                        children: [
                            { colId: 'a' },
                            { colId: 'b', columnGroupShow: 'open' },
                            { colId: 'c', columnGroupShow: 'closed' },
                        ],
                    },
                ],
            });

            // Save state
            const savedState = api.getColumnGroupState();

            // Close the group
            api.setColumnGroupOpened('myGroup', false);

            await new GridColumns(api, 'closed').checkColumns(`
                CENTER
                └─┬ "My Group" GROUP closed
                  ├── a width:200
                  ├── b width:200 columnGroupShow:open hidden
                  └── c width:200 columnGroupShow:closed
            `);

            // Restore state
            api.setColumnGroupState(savedState);

            await new GridColumns(api, 'restored').checkColumns(`
                CENTER
                └─┬ "My Group" GROUP open
                  ├── a width:200
                  ├── b width:200 columnGroupShow:open
                  └── c width:200 columnGroupShow:closed hidden
            `);
        });
    });

    describe('suppressColumnsToolPanel', () => {
        test('suppressColumnsToolPanel does not affect column structure', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', suppressColumnsToolPanel: true }, { colId: 'b' }],
            });

            // Column is still displayed in the grid
            await new GridColumns(api, 'with suppressed tool panel').checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200
            `);
        });
    });

    describe('editable columns', () => {
        test('editable flag shown in diagram', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', editable: true }, { colId: 'b', editable: false }, { colId: 'c' }],
            });

            await new GridColumns(api, 'editable columns').checkColumns(`
                CENTER
                ├── a width:200 editable
                ├── b width:200
                └── c width:200
            `);
        });
    });

    describe('resizable columns', () => {
        test('resizable=false column', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', resizable: false }, { colId: 'b' }],
            });

            expect(api.getColumn('a')!.isResizable()).toBe(false);
            expect(api.getColumn('b')!.isResizable()).toBe(true);

            await new GridColumns(api, 'columns').checkColumns(`
                CENTER
                ├── a width:200 !resizable
                └── b width:200
            `);
        });
    });

    describe('autoHeight', () => {
        test('hiding the taller of two auto-height columns shrinks the row to the other', async () => {
            const cellHeights = new Map([
                ['tall', 120],
                ['short', 60],
            ]);
            mockGridLayout.useRealOffsetDimensions = true;
            mockGridLayout.elementHeightOverride = (el) =>
                el.classList.contains('ag-cell-wrapper')
                    ? cellHeights.get(el.closest('.ag-cell')?.getAttribute('col-id') ?? '')
                    : undefined;
            try {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [
                        { colId: 'tall', autoHeight: true },
                        { colId: 'short', autoHeight: true },
                    ],
                    rowData: [{ id: 'r0' }],
                    getRowId: (params) => params.data.id,
                });
                const row = api.getRowNode('r0')!;
                await waitFor(() => expect(row.rowHeight).toBe(120));

                api.setGridOption('columnDefs', [
                    { colId: 'tall', autoHeight: true, hide: true },
                    { colId: 'short', autoHeight: true },
                ]);
                await waitFor(() => expect(row.rowHeight).toBe(60));
            } finally {
                mockGridLayout.useRealOffsetDimensions = false;
                mockGridLayout.elementHeightOverride = undefined;
            }
        });

        test('colDef.colSpan + colDef.autoHeight on same grid draws the span and sets the auto-height cell up', () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', autoHeight: true }, { colId: 'b', colSpan: () => 2 }, { colId: 'c' }],
                rowData: [{ a: 1, b: 2, c: 3 }],
            });

            const cells = TestGridsManager.getHTMLElement(api)!.querySelectorAll<HTMLElement>(
                '.ag-row[row-index="0"] .ag-cell'
            );
            expect(
                Array.from(cells, (cell) => ({
                    colId: cell.getAttribute('col-id'),
                    width: cell.style.width,
                    autoHeight: cell.classList.contains('ag-cell-auto-height'),
                }))
            ).toEqual([
                { colId: 'a', width: '200px', autoHeight: true },
                { colId: 'b', width: '400px', autoHeight: false },
            ]);
        });
    });

    describe('initialSort', () => {
        test('initialSort populates the column state sort field', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', initialSort: 'asc' }, { colId: 'b' }],
            });
            await new GridColumns(api, `initialSort populates the column state sort field setup`).checkColumns(`
                CENTER
                ├── a width:200 sort:asc
                └── b width:200
            `);
            await new GridRows(api, `initialSort populates the column state sort field setup`).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const state = api.getColumnState();
            expect(state.find((s) => s.colId === 'a')!.sort).toBe('asc');
            await new GridRows(api, `initialSort populates the column state sort field final state`).check(`
                ROOT id:ROOT_NODE_ID
            `);
        });
    });

    describe('Column public-interface getters', () => {
        test('reflect colDef-driven flags (resizable / sortable / minWidth / maxWidth / fieldDots / tooltip / dndSource / rowDrag / isCellCheckboxSelection)', async () => {
            // Retains compatibility coverage for the legacy tooltip-field Column getters.
            allowLegacyTooltipProperties();
            // Single fixture exercising the bulk of Column public-interface getters that flip from
            // colDef properties. Each assertion is independent — combined to avoid N grid setups.
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        colId: 'a',
                        field: 'nested.value',
                        resizable: true,
                        sortable: true,
                        minWidth: 75,
                        maxWidth: 200,
                        tooltipField: 'nested.tip',
                        dndSource: true,
                        rowDrag: true,
                    },
                    {
                        colId: 'b',
                        field: 'flat',
                        resizable: false,
                        sortable: false,
                        tooltipValueGetter: () => 'tip',
                    },
                    { colId: 'c', tooltipField: 'flat' },
                    { colId: 'd' },
                ],
                rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
            });
            await new GridColumns(
                api,
                `reflect colDef-driven flags (resizable / sortable / minWidth / maxWidth / fieldD setup`
            ).checkColumns(`
                CENTER
                ├── a "Nested Value" width:200
                ├── b "Flat" width:200 !resizable !sortable
                ├── c width:200
                └── d width:200
            `);
            await new GridRows(
                api,
                `reflect colDef-driven flags (resizable / sortable / minWidth / maxWidth / fieldD setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);

            const a = api.getColumn('a')!;
            const b = api.getColumn('b')!;
            const c = api.getColumn('c')!;
            const d = api.getColumn('d')!;
            const node = api.getDisplayedRowAtIndex(0)!;

            // Resizable / sortable / sizes
            expect(a.isResizable()).toBe(true);
            expect(a.isSortable()).toBe(true);
            expect(a.getMinWidth()).toBe(75);
            expect(a.isGreaterThanMax(150)).toBe(false);
            expect(a.isGreaterThanMax(250)).toBe(true);
            expect(b.isResizable()).toBe(false);
            expect(b.isSortable()).toBe(false);

            // Field-dot flags
            expect(a.isFieldContainsDots()).toBe(true);
            expect(b.isFieldContainsDots()).toBe(false);

            // Tooltip flags
            expect(a.isTooltipEnabled()).toBe(true);
            expect(b.isTooltipEnabled()).toBe(true);
            expect(c.isTooltipEnabled()).toBe(true);
            expect(d.isTooltipEnabled()).toBe(false);
            expect(a.isTooltipFieldContainsDots()).toBe(true);
            expect(c.isTooltipFieldContainsDots()).toBe(false);

            // Per-row callback-driven flags
            expect(a.isDndSource(node)).toBe(true);
            expect(a.isRowDrag(node)).toBe(true);
            expect(b.isDndSource(node)).toBe(false);
            expect(b.isRowDrag(node)).toBe(false);
            // No selection service wired — always false
            expect(a.isCellCheckboxSelection(node)).toBe(false);
            await new GridRows(
                api,
                `reflect colDef-driven flags (resizable / sortable / minWidth / maxWidth / fieldD final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);
        });

        test('reflect colDef-driven aggregation/function flags + auto-header + parent', async () => {
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        groupId: 'g',
                        children: [
                            {
                                colId: 'all',
                                suppressFillHandle: true,
                                suppressPaste: true,
                                autoHeaderHeight: true,
                            },
                        ],
                    },
                    { colId: 'none' },
                ],
                rowData: [{ all: 1, none: 2 }],
            });
            await new GridColumns(api, `reflect colDef-driven aggregation/function flags + auto-header + parent setup`)
                .checkColumns(`
                    CENTER
                    ├─┬ GROUP
                    │ └── all width:200
                    └── none width:200
                `);
            await new GridRows(api, `reflect colDef-driven aggregation/function flags + auto-header + parent setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0
                `);

            const allCol = api.getColumn('all')!;
            const noneCol = api.getColumn('none')!;
            const node = api.getDisplayedRowAtIndex(0)!;

            // Function-active flags: with no row-group / value / pivot configured, all false.
            expect(allCol.isValueActive()).toBe(false);
            expect(allCol.isPivotActive()).toBe(false);
            expect(allCol.isRowGroupActive()).toBe(false);
            expect(allCol.isAnyFunctionActive()).toBe(false);

            // Allowed flags from colDef.
            expect(allCol.isAllowValue()).toBe(false);
            expect(allCol.isAllowRowGroup()).toBe(false);
            expect(allCol.isAllowPivot()).toBe(false);
            expect(allCol.isAllowFormula()).toBe(false);
            expect(allCol.isAnyFunctionAllowed()).toBe(false);

            // Fill / paste / nav / edit guards — no selection/edit/nav modules wired.
            expect(allCol.isSuppressFillHandle()).toBe(true);
            expect(noneCol.isSuppressFillHandle()).toBe(false);
            expect(allCol.isSuppressPaste(node)).toBe(true);
            expect(allCol.isSuppressNavigable(node)).toBe(false);
            expect(allCol.isCellEditable(node)).toBe(false);

            // Auto header height
            expect(allCol.isAutoHeaderHeight()).toBe(true);
            expect(allCol.getAutoHeaderHeight()).toBeNull();
            expect(noneCol.isAutoHeaderHeight()).toBe(false);

            // Original parent reflects the group the col was originally defined under.
            // Use boolean assertions to avoid pretty-print walking the circular column-tree.
            const allParent = allCol.getOriginalParent();
            expect(allParent != null).toBe(true);
            expect(allParent?.getGroupId()).toBe('g');
            await new GridRows(
                api,
                `reflect colDef-driven aggregation/function flags + auto-header + parent final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);
        });

        test('autoHeaderHeight: measurement runs and lands on the column when DOM offsets are available', async () => {
            mockGridLayout.useRealOffsetDimensions = true;
            try {
                const api = gridsManager.createGrid('autoHeaderHeight', {
                    columnDefs: [{ colId: 'auto', autoHeaderHeight: true, headerName: 'Auto' }, { colId: 'normal' }],
                    rowData: [{ auto: 1, normal: 2 }],
                });

                const autoCol = api.getColumn('auto')!;
                const normalCol = api.getColumn('normal')!;
                expect(autoCol.isAutoHeaderHeight()).toBe(true);
                expect(normalCol.isAutoHeaderHeight()).toBe(false);

                // After measurement (driven by animation frames), the auto-header col has a non-null height.
                await waitFor(() => expect(autoCol.getAutoHeaderHeight()).not.toBeNull());
                // Non-auto col is never measured.
                expect(normalCol.getAutoHeaderHeight()).toBeNull();
            } finally {
                mockGridLayout.useRealOffsetDimensions = false;
            }
        });

        test('autoHeaderHeight: measured height is cleared when autoHeaderHeight is toggled off', async () => {
            mockGridLayout.useRealOffsetDimensions = true;
            try {
                // headerHeight below the measured auto height so the auto column widens the header row,
                // making the contraction observable in the rendered header-row height.
                const api = gridsManager.createGrid('autoHeaderHeight', {
                    headerHeight: 10,
                    columnDefs: [{ colId: 'auto', autoHeaderHeight: true, headerName: 'Auto' }, { colId: 'normal' }],
                    rowData: [{ auto: 1, normal: 2 }],
                });

                const autoCol = api.getColumn('auto')!;
                expect(autoCol.isAutoHeaderHeight()).toBe(true);

                // Measurement is driven by animation frames: poll until it lands on the column.
                const measured = await waitFor(() => {
                    const height = autoCol.getAutoHeaderHeight();
                    expect(height).not.toBeNull();
                    return height!;
                });
                // Auto measurement has widened the rendered header beyond the configured headerHeight.
                expect(getHeaderRowHeight(api)).toBe(measured);

                // Toggle autoHeaderHeight off via columnDefs.
                api.setGridOption('columnDefs', [{ colId: 'auto', headerName: 'Auto' }, { colId: 'normal' }]);

                expect(autoCol.isAutoHeaderHeight()).toBe(false);
                // Stale measured height is cleared and the rendered header contracts to headerHeight.
                await waitFor(() => expect(getHeaderRowHeight(api)).toBe(10));
                expect(autoCol.getAutoHeaderHeight()).toBeNull();

                // With autoHeaderHeight off, neither a resize nor a rename measures the header
                triggerResizeObservers();
                await nextAnimationFrame();
                api.setGridOption('columnDefs', [{ colId: 'auto', headerName: 'Renamed' }, { colId: 'normal' }]);
                await nextAnimationFrame();
                await nextAnimationFrame();
                expect({ measured: autoCol.getAutoHeaderHeight(), rowHeight: getHeaderRowHeight(api) }).toEqual({
                    measured: null,
                    rowHeight: 10,
                });
            } finally {
                mockGridLayout.useRealOffsetDimensions = false;
            }
        });

        test('autoHeaderHeight: a hidden column stops sizing the header, keeping its measured height for when it is shown', async () => {
            mockGridLayout.useRealOffsetDimensions = true;
            try {
                // The auto column sits a group level above its neighbour, so the grid pads it with a group.
                const api = gridsManager.createGrid('autoHeaderHeight', {
                    headerHeight: 10,
                    groupHeaderHeight: 10,
                    columnDefs: [
                        {
                            groupId: 'tall',
                            headerName: 'Tall',
                            autoHeaderHeight: true,
                            children: [{ colId: 'auto', autoHeaderHeight: true, headerName: 'Auto' }],
                        },
                        { groupId: 'outer', children: [{ groupId: 'inner', children: [{ colId: 'normal' }] }] },
                    ],
                    rowData: [{ auto: 1, normal: 2 }],
                });

                const autoCol = api.getColumn('auto')!;
                const measured = await waitFor(() => {
                    const height = autoCol.getAutoHeaderHeight();
                    expect(height).not.toBeNull();
                    return height!;
                });
                expect(measured).toBeGreaterThan(10);
                expect(getHeaderRowHeight(api)).toBe(measured);
                await waitFor(() => expect(getGroupRowHeights(api)[0]).toBeGreaterThan(10));
                const groupRowHeightsWithAuto = getGroupRowHeights(api);
                const headerHeightWithAuto = getHeaderHeight(api);

                api.setColumnsVisible(['auto'], false);
                await waitFor(() => expect(getHeaderRowHeight(api)).toBe(10));
                await waitFor(() => expect(getGroupRowHeights(api)).toEqual([10, 10]));
                expect(getHeaderHeight(api)).toBe(
                    headerHeightWithAuto - (measured - 10) - (groupRowHeightsWithAuto[0] - 10)
                );
                // The column is still auto-height: its measured height stays for when it is shown again.
                for (let i = 0; i < 8; ++i) {
                    // eslint-disable-next-line no-restricted-syntax -- drains the animation-frame window in which an (incorrect) auto-header-height clear would land after hiding the column
                    await asyncSetTimeout(20);
                }
                expect(autoCol.isAutoHeaderHeight()).toBe(true);
                expect(autoCol.getAutoHeaderHeight()).toBe(measured);

                api.setColumnsVisible(['auto'], true);
                await waitFor(() => expect(getHeaderRowHeight(api)).toBe(measured));
                await waitFor(() => expect(getGroupRowHeights(api)).toEqual(groupRowHeightsWithAuto));
                await waitFor(() => expect(getHeaderHeight(api)).toBe(headerHeightWithAuto));
            } finally {
                mockGridLayout.useRealOffsetDimensions = false;
            }
        });

        // The header set is the rendered-row set plus the columns the rows filtered out that still have to
        // be measured, and it is what the group header rows are built from. So a group whose leaves are
        // all outside the rendered window is still rendered when one of them has auto header height.
        test('autoHeaderHeight: keeps the group of an unrendered column in the header rows', async () => {
            const columnDefs: (ColDef | ColGroupDef)[] = [];
            for (let i = 0; i < 28; ++i) {
                columnDefs.push({ colId: `c${i}`, width: 100 });
            }
            // Two equally distant groups, differing only in whether a leaf is auto-header-height.
            columnDefs.push({
                groupId: 'withAuto',
                headerName: 'With auto',
                children: [{ colId: 'auto', width: 100, autoHeaderHeight: true }],
            });
            columnDefs.push({
                groupId: 'withoutAuto',
                headerName: 'Without auto',
                children: [{ colId: 'plain', width: 100 }],
            });

            const api = gridsManager.createGrid('autoHeaderOutsideViewport', {
                columnDefs,
                rowData: [{ c0: 1 }],
                suppressColumnVirtualisation: false,
            });
            await asyncSetTimeout(0);

            // Without this the window is every column and the rest of the test proves nothing.
            const rendered = api.getAllDisplayedVirtualColumns().map((col) => col.getColId());
            expect(rendered).not.toContain('auto');
            expect(rendered).not.toContain('plain');

            const renderedGroups = Array.from(document.querySelectorAll('.ag-header-group-cell'), (cell) =>
                cell.getAttribute('col-id')
            );
            // The auto-header column pulls its group in; its twin with no auto-header leaf stays out.
            expect(renderedGroups).toContain('withAuto_0');
            expect(renderedGroups).not.toContain('withoutAuto_0');
        });

        test('isColumnFunc invokes function with column params; clamps boolean false', async () => {
            // Function-driven colDef callbacks route through `createColumnFunctionCallbackParams`
            // which is otherwise only reached via internal cell-editable / dnd-source paths.
            let receivedColId: string | undefined;
            let receivedData: any = undefined;
            let receivedHasNode = false;
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    {
                        colId: 'fn',
                        rowDrag: (params: any) => {
                            receivedColId = params.column.getColId();
                            receivedData = params.data;
                            receivedHasNode = !!params.node;
                            return true;
                        },
                    },
                ],
                rowData: [{ fn: 1 }],
            });
            await new GridColumns(api, `isColumnFunc invokes function with column params; clamps boolean false setup`)
                .checkColumns(`
                    CENTER
                    └── fn width:200
                `);
            await new GridRows(api, `isColumnFunc invokes function with column params; clamps boolean false setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0
                `);

            const col = api.getColumn('fn')!;
            const node = api.getDisplayedRowAtIndex(0)!;
            expect(col.isRowDrag(node)).toBe(true);
            expect(receivedColId).toBe('fn');
            expect(receivedData).toEqual({ fn: 1 });
            expect(receivedHasNode).toBe(true);
            await new GridRows(
                api,
                `isColumnFunc invokes function with column params; clamps boolean false final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);
        });

        test('colSpan and rowSpan callbacks clamped min 1 and rounded down; default 1 when no callback', async () => {
            // rowSpan without suppressRowTransform legitimately warns (#319); this test only checks
            // callback clamping, not row-span rendering. Suppress that id and silence the console noise.
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [319] });
            const consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a' },
                    { colId: 'b', colSpan: () => 3, rowSpan: () => 2.5 },
                    { colId: 'c', colSpan: () => 0, rowSpan: () => NaN },
                    { colId: 'd', rowSpan: () => 1.5 },
                ],
                rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
            });
            await new GridColumns(api, `colSpan and rowSpan callbacks clamped min 1; default 1 when no callback setup`)
                .checkColumns(`
                    CENTER
                    ├── a width:200
                    ├── b width:200
                    ├── c width:200
                    └── d width:200
                `);
            await new GridRows(api, `colSpan and rowSpan callbacks clamped min 1; default 1 when no callback setup`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0
                `);
            consoleWarnSpy.mockRestore();

            const node = api.getDisplayedRowAtIndex(0)!;
            expect(api.getColumn('a')!.getColSpan(node)).toBe(1);
            expect(api.getColumn('a')!.getRowSpan(node)).toBe(1);
            expect(api.getColumn('b')!.getColSpan(node)).toBe(3);
            expect(api.getColumn('b')!.getRowSpan(node)).toBe(2);
            // Clamped from 0 and NaN → 1
            expect(api.getColumn('c')!.getColSpan(node)).toBe(1);
            expect(api.getColumn('c')!.getRowSpan(node)).toBe(1);
            expect(api.getColumn('d')!.getRowSpan(node)).toBe(1);
            await new GridRows(
                api,
                `colSpan and rowSpan callbacks clamped min 1; default 1 when no callback final state`
            ).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0
            `);
        });

        test('user resize clears flex; event-listener round-trip on widthChanged', async () => {
            // Combined: a resize fires `widthChanged` AND clears the flex flag — same single grid.
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [{ colId: 'a', flex: 1 }, { colId: 'b' }],
            });
            await new GridColumns(api, `user resize clears flex; event-listener round-trip on widthChanged setup`)
                .checkColumns(`
                    CENTER
                    ├── a width:800 flex:1
                    └── b width:200
                `);
            await new GridRows(api, `user resize clears flex; event-listener round-trip on widthChanged setup`).check(
                `
                    ROOT id:ROOT_NODE_ID
                `
            );

            const a = api.getColumn('a')!;
            let fired = 0;
            const listener = () => {
                fired++;
            };
            a.addEventListener('widthChanged', listener);
            api.setColumnWidths([{ key: 'a', newWidth: 150 }]);
            await new GridColumns(
                api,
                `user resize clears flex; event-listener round-trip on widthChanged after setColumnWidths`
            ).checkColumns(`
                CENTER
                ├── a width:150
                └── b width:200
            `);

            // Resize cleared flex + fired widthChanged
            const stateA = api.getColumnState().find((s) => s.colId === 'a')!;
            expect(stateA.flex).toBeNull();
            expect(stateA.width).toBe(150);
            const firedAfterFirstResize = fired;
            expect(firedAfterFirstResize).toBeGreaterThan(0);

            // Remove + resize again → no further dispatch
            a.removeEventListener('widthChanged', listener);
            api.setColumnWidths([{ key: 'a', newWidth: 180 }]);
            await new GridColumns(
                api,
                `user resize clears flex; event-listener round-trip on widthChanged after setColumnWidths #2`
            ).checkColumns(`
                CENTER
                ├── a width:180
                └── b width:200
            `);
            expect(fired).toBe(firedAfterFirstResize);
        });

        test('deprecated sort helpers reflect current sort + absolute-sort initialSort exercises absolute sort-types path', async () => {
            // Combined: cycling sort through asc/desc on a regular col covers isSortNone/Ascending/
            // Descending/Sorting. A second col with `initialSort: { type: 'absolute' }` exercises
            // the DEFAULT_ABSOLUTE_SORTING_ORDER selection in getSortingOrder.
            const api = gridsManager.createGrid('myGrid', {
                columnDefs: [
                    { colId: 'a', sortable: true },
                    { colId: 'b', sortable: true, initialSort: { type: 'absolute', direction: 'asc' } as any },
                ],
            });
            await new GridColumns(
                api,
                `deprecated sort helpers reflect current sort + absolute-sort initialSort exercis setup`
            ).checkColumns(`
                CENTER
                ├── a width:200
                └── b width:200 sort:asc
            `);
            await new GridRows(
                api,
                `deprecated sort helpers reflect current sort + absolute-sort initialSort exercis setup`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);

            const a = api.getColumn('a')!;
            expect(a.isSortNone()).toBe(true);
            expect(a.isSorting()).toBe(false);
            expect(a.isSortAscending()).toBe(false);
            expect(a.isSortDescending()).toBe(false);

            api.applyColumnState({ state: [{ colId: 'a', sort: 'asc' }] });
            await new GridColumns(
                api,
                `deprecated sort helpers reflect current sort + absolute-sort initialSort exercis after applyColumnState`
            ).checkColumns(`
                CENTER
                ├── a width:200 sort:asc sortIndex:0
                └── b width:200 sort:asc sortIndex:1
            `);
            await new GridRows(
                api,
                `deprecated sort helpers reflect current sort + absolute-sort initialSort exercis after applyColumnState`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            expect(a.isSortAscending()).toBe(true);
            expect(a.isSorting()).toBe(true);

            api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
            await new GridColumns(
                api,
                `deprecated sort helpers reflect current sort + absolute-sort initialSort exercis after applyColumnState #2`
            ).checkColumns(`
                CENTER
                ├── a width:200 sort:desc sortIndex:0
                └── b width:200 sort:asc sortIndex:1
            `);
            await new GridRows(
                api,
                `deprecated sort helpers reflect current sort + absolute-sort initialSort exercis after applyColumnState #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
            `);
            expect(a.isSortDescending()).toBe(true);

            // Absolute-sort initial state surfaces in column state
            const bState = api.getColumnState().find((s) => s.colId === 'b')!;
            expect(bState.sort).toBe('asc');
            expect((bState as any).sortType).toBe('absolute');
        });
    });

    // The row rebuilds its cell ctrls whenever the rendered column set changes, recycling by column
    // identity and deliberately keeping cells the viewport no longer covers.
    describe('cell ctrl recycling and render lanes', () => {
        const virtualisedCols = (count: number): ColDef[] => {
            const cols: ColDef[] = [];
            for (let i = 0; i < count; ++i) {
                cols.push({ colId: `c${i}`, field: `c${i}`, width: 120, editable: true });
            }
            return cols;
        };

        const virtualisedRow = (count: number): Record<string, string> => {
            const row: Record<string, string> = {};
            for (let i = 0; i < count; ++i) {
                row[`c${i}`] = `v${i}`;
            }
            return row;
        };

        const gridRoot = (api: GridApi): HTMLElement => TestGridsManager.getHTMLElement(api)!;

        const renderedCells = (api: GridApi): HTMLElement[] =>
            Array.from(gridRoot(api).querySelectorAll<HTMLElement>('.ag-cell'));

        const cellFor = (api: GridApi, colId: string): HTMLElement | null =>
            gridRoot(api).querySelector<HTMLElement>(`.ag-cell[col-id="${colId}"]`);

        const cellsFor = (api: GridApi, colId: string): HTMLElement[] =>
            Array.from(gridRoot(api).querySelectorAll<HTMLElement>(`.ag-cell[col-id="${colId}"]`));

        const createVirtualisedGrid = (modules: Module[] = []): GridApi =>
            gridsManager.createGrid(
                'virtualisedCells',
                {
                    columnDefs: virtualisedCols(120),
                    rowData: [virtualisedRow(120)],
                    suppressColumnVirtualisation: false,
                },
                { modules }
            );

        const renderedColIds = (api: GridApi): string[] =>
            renderedCells(api).map((cell) => cell.getAttribute('col-id')!);

        const virtualColIds = (api: GridApi): string[] =>
            api.getAllDisplayedVirtualColumns().map((col) => col.getColId());

        // A cell's element lives in its lane's container, so the lane a cell is rendered into has to
        // track its column's pinning rather than wherever the cell was first built.
        const laneOfCell = (cell: HTMLElement): string | null => {
            if (cell.closest('.ag-grid-pinned-left-cells')) {
                return 'left';
            }
            return cell.closest('.ag-grid-pinned-right-cells') ? 'right' : null;
        };

        const laneOfRenderedCell = (api: GridApi, colId: string): string | null | undefined => {
            const cell = cellFor(api, colId);
            return cell ? laneOfCell(cell) : undefined;
        };

        const browserFocusedColId = (): string | null =>
            (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.ag-cell')?.getAttribute('col-id') ??
            null;

        /** Every rendered cell of every row, judged on the element itself so a second row cannot hide. */
        const expectLanesConsistent = (api: GridApi) => {
            const cells = renderedCells(api);
            expect(cells.length).toBeGreaterThan(0);
            for (const cell of cells) {
                const colId = cell.getAttribute('col-id')!;
                const rowId = cell.closest<HTMLElement>('.ag-row')?.getAttribute('row-id');
                expect({ rowId, colId, lane: laneOfCell(cell) }).toEqual({
                    rowId,
                    colId,
                    lane: api.getColumn(colId)?.getPinned() ?? null,
                });
            }
        };

        // `true` is the legacy spelling of left-pinned, normalised on the way in; the rendered lane has
        // to follow the normalised value.
        test('a focused cell keeps its ctrl across both a short and a long scroll out of the viewport', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setFocusedCell(0, 'c0');
            await asyncSetTimeout(0);

            // A short scroll moves the viewport by a few columns; a long one replaces it outright.
            for (const colId of ['c12', 'c60']) {
                api.ensureColumnVisible(colId);
                await asyncSetTimeout(0);

                expect(virtualColIds(api)).not.toContain('c0');
                // Destroying it would lose the focus position, which is what breaks keyboard navigation.
                expect(cellFor(api, 'c0')).not.toBeNull();
                expect(api.getFocusedCell()?.column.getColId()).toBe('c0');
            }
        });

        test('a focused cell kept after a scroll or a column move takes it out of the viewport is removed once focus moves on', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setFocusedCell(0, 'c0');
            api.ensureColumnVisible('c60');
            await asyncSetTimeout(0);
            expect(cellFor(api, 'c0')).not.toBeNull();

            api.setFocusedCell(0, 'c60');
            await waitFor(() => expect(cellFor(api, 'c0')).toBeNull());

            api.ensureColumnVisible('c0');
            api.setFocusedCell(0, 'c0');
            const order = api.getColumns()!.map((col) => ({ colId: col.getColId() }));
            api.applyColumnState({ state: [...order.slice(1), order[0]], applyOrder: true });
            await asyncSetTimeout(0);
            expect(cellFor(api, 'c0')).not.toBeNull();

            api.setFocusedCell(0, 'c1');
            await waitFor(() => expect(cellFor(api, 'c0')).toBeNull());
        });

        test('an unfocused cell is removed when its column scrolls out of the viewport', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.ensureColumnVisible('c60');
            await asyncSetTimeout(0);
            expect(cellFor(api, 'c60')).not.toBeNull();

            api.ensureColumnVisible('c0');
            await asyncSetTimeout(0);

            expect(cellFor(api, 'c60')).toBeNull();
        });

        test('an editing cell keeps its ctrl when its column scrolls out of the viewport', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.ensureColumnVisible('c60');
            await asyncSetTimeout(0);
            api.startEditingCell({ rowIndex: 0, colKey: 'c60' });
            await asyncSetTimeout(0);
            expect(api.getEditingCells().map((cell) => cell.colId)).toEqual(['c60']);

            api.ensureColumnVisible('c0');
            await asyncSetTimeout(0);

            expect(cellFor(api, 'c60')).not.toBeNull();
            expect(api.getEditingCells().map((cell) => cell.colId)).toEqual(['c60']);
        });

        test('a cell with a pending batch edit kept out of the viewport is removed once the batch is cancelled or commits', async () => {
            const api = createVirtualisedGrid([BatchEditModule]);
            await asyncSetTimeout(0);

            const keepPendingEdit = async (step: string) => {
                api.ensureColumnVisible('c60');
                await asyncSetTimeout(0);
                api.startBatchEdit();
                api.startEditingCell({ rowIndex: 0, colKey: 'c60' });
                await asyncSetTimeout(0);
                api.stopEditing();
                api.ensureColumnVisible('c0');
                api.setFocusedCell(0, 'c0');
                await asyncSetTimeout(0);
                expect({ step, kept: cellFor(api, 'c60') !== null }).toEqual({ step, kept: true });
            };

            await keepPendingEdit('before cancel');
            api.cancelBatchEdit();
            await waitFor(() =>
                expect({ step: 'cancel', kept: cellFor(api, 'c60') !== null }).toEqual({ step: 'cancel', kept: false })
            );

            await keepPendingEdit('before commit');
            api.commitBatchEdit();
            await waitFor(() =>
                expect({ step: 'commit', kept: cellFor(api, 'c60') !== null }).toEqual({ step: 'commit', kept: false })
            );
        });

        test('a row that moves off the focused index drops the cell it kept for focus', async () => {
            const rows = [
                { ...virtualisedRow(120), id: 'r0' },
                { ...virtualisedRow(120), id: 'r1' },
            ];
            const api = gridsManager.createGrid('virtualisedCells', {
                columnDefs: virtualisedCols(120),
                rowData: rows,
                getRowId: (params) => params.data.id,
                suppressColumnVirtualisation: false,
            });
            const keptCell = () => gridRoot(api).querySelector('.ag-row[row-id="r0"] .ag-cell[col-id="c0"]');
            await asyncSetTimeout(0);

            api.setFocusedCell(0, 'c0');
            api.ensureColumnVisible('c60');
            await asyncSetTimeout(0);
            expect(keptCell()).not.toBeNull();

            api.setGridOption('rowData', [rows[1], rows[0]]);
            await waitFor(() => expect(keptCell()).toBeNull());
        });

        // A short scroll changes the viewport by only a few columns, which is where a row is most likely
        // to keep a cell it should have dropped.
        test('a short scroll leaves the rendered cells matching the virtual columns', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            for (const colId of ['c12', 'c18', 'c90', 'c12', 'c6', 'c0']) {
                api.ensureColumnVisible(colId);
                await asyncSetTimeout(0);

                // A cell added twice, or dropped without its DOM, leaves the two out of step.
                expect(renderedColIds(api)).toEqual(virtualColIds(api));
            }
        });

        // With ordering off the cells are not re-sorted after a change, so the rendered set is all that
        // is promised — and it must still be exactly the virtual columns, with nothing rendered twice.
        test('a short scroll with ensureDomOrder off still renders exactly the virtual columns', async () => {
            const api = gridsManager.createGrid('virtualisedCells', {
                columnDefs: virtualisedCols(120),
                rowData: [virtualisedRow(120)],
                suppressColumnVirtualisation: false,
                ensureDomOrder: false,
            });
            await asyncSetTimeout(0);

            for (const colId of ['c12', 'c18', 'c6']) {
                api.ensureColumnVisible(colId);
                await asyncSetTimeout(0);

                const rendered = renderedColIds(api);
                expect(rendered.slice().sort()).toEqual(virtualColIds(api).slice().sort());
                expect(new Set(rendered).size).toBe(rendered.length);
            }
        });

        // A cell is kept past its column leaving the viewport only while it is focused, so once focus
        // moves on the next change has to drop it.
        test('a retained cell is dropped once it stops being focused', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setFocusedCell(0, 'c0');
            await asyncSetTimeout(0);

            api.ensureColumnVisible('c12');
            await asyncSetTimeout(0);
            expect(cellFor(api, 'c0')).not.toBeNull();

            // Cleared rather than moved: focusing another column would retain that one in turn, which is
            // correct but would hide whether c0 was dropped.
            api.clearFocusedCell();
            await asyncSetTimeout(0);

            api.ensureColumnVisible('c16');
            await asyncSetTimeout(0);

            expect(virtualColIds(api)).not.toContain('c0');
            expect(cellFor(api, 'c0')).toBeNull();
            expect(renderedColIds(api).slice().sort()).toEqual(virtualColIds(api).slice().sort());
        });

        // A move leaves the column set alone and changes only its order, so a row that tracks only which
        // columns it renders would miss it entirely.
        test('a column move after a short scroll still reorders the rendered cells', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.ensureColumnVisible('c12');
            await asyncSetTimeout(0);

            const moved = virtualColIds(api)[1];
            const movedIndex = api.getAllDisplayedColumns().findIndex((col) => col.getColId() === moved);
            api.moveColumnByIndex(movedIndex, 0);
            await asyncSetTimeout(0);

            expect(api.getAllDisplayedColumns()[0].getColId()).toBe(moved);
            expect(renderedColIds(api)).toEqual(virtualColIds(api));
        });

        // Pinning moves a column out of the centre and into a lane, so the cell has to change container
        // as well as stay rendered.
        test('pinning a column after a short scroll keeps the rendered cells correct', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.ensureColumnVisible('c12');
            await asyncSetTimeout(0);

            const toPin = virtualColIds(api)[2];
            api.setColumnsPinned([toPin], 'left');
            await asyncSetTimeout(0);

            expect(cellFor(api, toPin)).not.toBeNull();
            expect(renderedColIds(api).slice().sort()).toEqual(virtualColIds(api).slice().sort());
        });

        test('a column pinned with `true` renders in the left lane', async () => {
            const cols = virtualisedCols(6);
            cols[1] = { ...cols[1], pinned: true };
            const api = gridsManager.createGrid('truePinnedLane', {
                columnDefs: cols,
                rowData: [virtualisedRow(6)],
            });
            await asyncSetTimeout(0);

            expect(api.getColumn('c1')?.getPinned()).toBe('left');
            expect(laneOfRenderedCell(api, 'c1')).toBe('left');
            expectLanesConsistent(api);
            await new GridColumns(api).checkColumns(`
                LEFT
                └── c1 "C1" width:120 editable
                CENTER
                ├── c0 "C0" width:120 editable
                ├── c2 "C2" width:120 editable
                ├── c3 "C3" width:120 editable
                ├── c4 "C4" width:120 editable
                └── c5 "C5" width:120 editable
            `);
        });

        // Print layout has no pinned lanes. Pinning cannot be changed under it (warning 37), so a
        // colDef is the only way to reach this.
        test('print layout renders a pinned column in the centre lane', async () => {
            const cols = virtualisedCols(6);
            cols[1] = { ...cols[1], pinned: 'left' };
            const api = gridsManager.createGrid('printLayoutLanes', {
                columnDefs: cols,
                rowData: [virtualisedRow(6)],
                domLayout: 'print',
            });
            await asyncSetTimeout(0);

            expect(api.getColumn('c1')?.getPinned()).toBe('left');
            expect(cellFor(api, 'c1')).not.toBeNull();
            expect(laneOfRenderedCell(api, 'c1')).toBeNull();
        });

        // A displayed column group instance is reused across rebuilds, so re-pinning a grouped column has
        // to re-lane the surviving group as well as the column.
        test('re-pinning a grouped column re-lanes its group header', async () => {
            const columnDefs: (ColDef | ColGroupDef)[] = [
                { headerName: 'G', groupId: 'g', children: [{ colId: 'a', field: 'a' }] },
                { colId: 'b', field: 'b' },
            ];
            const api = gridsManager.createGrid('groupedLanes', {
                columnDefs,
                rowData: [{ a: 'a1', b: 'b1' }],
            });
            await asyncSetTimeout(0);

            const groupHeaderLane = (): string | null | undefined => {
                const header = gridRoot(api).querySelector<HTMLElement>('.ag-header .ag-header-group-cell');
                return header ? laneOfCell(header) : undefined;
            };

            expect(groupHeaderLane()).toBeNull();

            api.setColumnsPinned(['a'], 'right');
            await asyncSetTimeout(0);

            expect(laneOfRenderedCell(api, 'a')).toBe('right');
            expect(groupHeaderLane()).toBe('right');
            expectLanesConsistent(api);

            api.setColumnsPinned(['a'], null);
            await asyncSetTimeout(0);

            expect(laneOfRenderedCell(api, 'a')).toBeNull();
            expect(groupHeaderLane()).toBeNull();
            expectLanesConsistent(api);
        });

        // A cell is rebuilt when its lane changes, so each operation can leave a later one placing a cell
        // in the wrong container. A single operation cannot show that; a sequence can.
        test('lanes stay consistent across a sequence of pin, move, scroll and toggle', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setColumnsPinned(['c0'], 'left');
            await asyncSetTimeout(0);
            expectLanesConsistent(api);

            api.setColumnsPinned(['c2'], 'right');
            await asyncSetTimeout(0);
            expectLanesConsistent(api);

            api.ensureColumnVisible('c12');
            await asyncSetTimeout(0);
            expectLanesConsistent(api);

            api.moveColumnByIndex(3, 5);
            await asyncSetTimeout(0);
            expectLanesConsistent(api);

            api.setColumnsVisible(['c4'], false);
            await asyncSetTimeout(0);
            expectLanesConsistent(api);

            api.setColumnsPinned(['c0'], null);
            await asyncSetTimeout(0);
            expectLanesConsistent(api);

            api.ensureColumnVisible('c0');
            await asyncSetTimeout(0);
            expectLanesConsistent(api);
        });

        // Adding `rowDrag` gives the cell a handle the existing element cannot absorb, so it is destroyed
        // and rebuilt — and a pinned cell has to be rebuilt back into the lane it came from.
        test('a pinned cell rebuilt by a colDef change keeps its lane and is rendered once', async () => {
            const cols = virtualisedCols(8);
            const api = gridsManager.createGrid('recreateLanes', {
                columnDefs: cols,
                rowData: [virtualisedRow(8)],
                suppressColumnVirtualisation: false,
            });
            await asyncSetTimeout(0);

            api.setColumnsPinned(['c1'], 'left');
            await asyncSetTimeout(0);
            expect(laneOfRenderedCell(api, 'c1')).toBe('left');
            const beforeRebuild = cellFor(api, 'c1');
            expect(beforeRebuild).not.toBeNull();

            api.setGridOption(
                'columnDefs',
                cols.map((col) => (col.colId === 'c1' ? { ...col, pinned: 'left' as const, rowDrag: true } : col))
            );
            await asyncSetTimeout(0);
            api.refreshCells({ force: true });
            await asyncSetTimeout(0);

            expect(cellFor(api, 'c1')).not.toBe(beforeRebuild);
            expect(cellsFor(api, 'c1').length).toBe(1);
            expect(laneOfRenderedCell(api, 'c1')).toBe('left');
            expectLanesConsistent(api);
        });

        // Column spanning gives each row its own column set, so a lane has to be decided per row rather
        // than once for the grid. Only the marked row spans, so the two rows genuinely disagree.
        test('a scroll with column spanning renders each row consistently', async () => {
            const spanIfMarked: ColDef['colSpan'] = (params) => (params.data?.c0 === 'span' ? 2 : 1);
            const cols = virtualisedCols(40).map((col, i) => (i === 3 ? { ...col, colSpan: spanIfMarked } : col));
            cols[1] = { ...cols[1], pinned: 'left' };
            const api = gridsManager.createGrid('spanLanes', {
                columnDefs: cols,
                rowData: [{ ...virtualisedRow(40), c0: 'span' }, virtualisedRow(40)],
                suppressColumnVirtualisation: false,
            });
            await asyncSetTimeout(0);

            for (const colId of ['c10', 'c20', 'c4', 'c0']) {
                api.ensureColumnVisible(colId);
                await asyncSetTimeout(0);
                expectLanesConsistent(api);
            }

            // c3 swallows c4 in the spanning row only, so the two rows must not render the same columns.
            const rows = Array.from(gridRoot(api).querySelectorAll<HTMLElement>('.ag-row'));
            const colIdsOf = (row: HTMLElement): string[] =>
                Array.from(row.querySelectorAll<HTMLElement>('.ag-cell')).map((cell) => cell.getAttribute('col-id')!);
            expect(rows.length).toBe(2);
            expect(colIdsOf(rows[0])).toContain('c3');
            expect(colIdsOf(rows[0])).not.toContain('c4');
            expect(colIdsOf(rows[1])).toContain('c4');
        });

        // Recycling is by column identity, so a reorder must not rebuild a cell that is still rendered.
        test('a column move recycles the rendered cells rather than rebuilding them', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            const before = cellFor(api, 'c1');
            expect(before).not.toBeNull();

            api.moveColumnByIndex(0, 3);
            await asyncSetTimeout(0);

            expect(api.getAllDisplayedColumns()[3].getColId()).toBe('c0');
            expect(cellFor(api, 'c1')).toBe(before);
        });

        test('moving a left-pinned column past another keeps both pinned cells', async () => {
            const api = gridsManager.createGrid('virtualisedCells', {
                columnDefs: virtualisedCols(120),
                rowData: [virtualisedRow(120)],
                suppressColumnVirtualisation: false,
                suppressAnimationFrame: true,
            });
            await asyncSetTimeout(0);
            api.setColumnsPinned(['c0', 'c1'], 'left');
            await asyncSetTimeout(0);
            const c0 = cellFor(api, 'c0');
            const c1 = cellFor(api, 'c1');

            api.moveColumns(['c1'], 0);
            await asyncSetTimeout(0);

            expect(renderedColIds(api).slice(0, 2)).toEqual(['c1', 'c0']);
            expect(cellFor(api, 'c0')).toBe(c0);
            expect(cellFor(api, 'c1')).toBe(c1);
        });

        // A retained cell keeps its element and so its container. Unpinning a cell held only by focus is
        // the one way to re-lane it while it is in no lane's column list, where nothing else would notice.
        test('a cell retained by focus is rebuilt when its column is unpinned out of view', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setColumnsPinned(['c0'], 'left');
            api.setFocusedCell(0, 'c0');
            await asyncSetTimeout(0);
            expect(laneOfRenderedCell(api, 'c0')).toBe('left');

            api.ensureColumnVisible('c40');
            await asyncSetTimeout(0);
            expect(laneOfRenderedCell(api, 'c0')).toBe('left');

            api.setColumnsPinned(['c0'], null);
            await asyncSetTimeout(0);

            expect(virtualColIds(api)).not.toContain('c0');
            expect(api.getFocusedCell()?.column.getColId()).toBe('c0');
            expect(cellsFor(api, 'c0').length).toBe(1);
            expect(laneOfRenderedCell(api, 'c0')).toBeNull();
            expectLanesConsistent(api);
        });

        test('a cell drawn for a focus set outside the viewport takes a colDef change', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            const drawnBefore = renderedCells(api);
            api.setFocusedCell(0, 'c60');
            await asyncSetTimeout(0);
            expect(virtualColIds(api)).not.toContain('c60');
            expect(renderedColIds(api)).toEqual([...virtualColIds(api), 'c60']);
            // the cells already drawn are kept, not drawn again
            const drawnAfter = renderedCells(api);
            for (let i = 0, len = drawnBefore.length; i < len; ++i) {
                expect(drawnAfter[i]).toBe(drawnBefore[i]);
            }

            api.setGridOption(
                'columnDefs',
                virtualisedCols(120).map((colDef) => (colDef.colId === 'c60' ? { ...colDef, wrapText: true } : colDef))
            );
            await asyncSetTimeout(0);

            expect(cellFor(api, 'c60')?.classList.contains('ag-cell-wrap-text')).toBe(true);
        });

        test('a column unpinned from the right draws one cell in its new lane, which takes a colDef change', async () => {
            let rendererCount = 0;
            class CountingRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');
                public init(params: ICellRendererParams): void {
                    ++rendererCount;
                    this.eGui.textContent = String(params.value);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return true;
                }
            }
            const columnDefs = virtualisedCols(120).map((colDef) =>
                colDef.colId === 'c1' ? { ...colDef, cellRenderer: CountingRenderer } : colDef
            );
            const api = gridsManager.createGrid('virtualisedCells', {
                columnDefs,
                rowData: [virtualisedRow(120)],
                suppressColumnVirtualisation: false,
            });
            await asyncSetTimeout(0);

            api.setColumnsPinned(['c1'], 'right');
            await asyncSetTimeout(0);
            expect(laneOfRenderedCell(api, 'c1')).toBe('right');

            const rendererCountPinned = rendererCount;
            api.setColumnsPinned(['c1'], null);
            await asyncSetTimeout(0);
            expect(laneOfRenderedCell(api, 'c1')).toBeNull();

            api.setGridOption(
                'columnDefs',
                columnDefs.map((colDef) => (colDef.colId === 'c1' ? { ...colDef, wrapText: true } : colDef))
            );
            await asyncSetTimeout(0);

            expect(cellFor(api, 'c1')?.classList.contains('ag-cell-wrap-text')).toBe(true);
            expect(rendererCount - rendererCountPinned).toBe(1);
        });

        // A retained cell is re-ordered inside its own container, which is still a DOM move, so this is the
        // control for the lane case below: same lane, same element, focus expected to survive.
        test('a focused cell keeps browser focus when a scroll retains it in its own lane', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setFocusedCell(0, 'c2');
            await asyncSetTimeout(0);
            expect(browserFocusedColId()).toBe('c2');

            api.ensureColumnVisible('c40');
            await asyncSetTimeout(0);

            expect(laneOfRenderedCell(api, 'c2')).toBeNull();
            expect(api.getFocusedCell()?.column.getColId()).toBe('c2');
            expect(browserFocusedColId()).toBe('c2');
        });

        // A lane change cannot keep the element, because the lanes are separate containers, so the cell is
        // destroyed and rebuilt. Browser focus has to come back with it rather than falling to the body.
        test('a focused cell keeps browser focus when its column changes lane', async () => {
            const api = createVirtualisedGrid();
            await asyncSetTimeout(0);

            api.setFocusedCell(0, 'c2');
            await asyncSetTimeout(0);
            expect(browserFocusedColId()).toBe('c2');

            api.setColumnsPinned(['c2'], 'left');
            await asyncSetTimeout(0);

            expect(laneOfRenderedCell(api, 'c2')).toBe('left');
            expect(api.getFocusedCell()?.column.getColId()).toBe('c2');
            expect(browserFocusedColId()).toBe('c2');
        });

        // Full-row editing makes every cell of the row worth retaining, so a scroll that takes them all out
        // of the viewport retains the whole row at once.
        test('a full-row edit retains every cell in order across a scroll', async () => {
            const api = gridsManager.createGrid('fullRowRetention', {
                columnDefs: virtualisedCols(120),
                rowData: [virtualisedRow(120)],
                suppressColumnVirtualisation: false,
                editType: 'fullRow',
            });
            await asyncSetTimeout(0);

            api.startEditingCell({ rowIndex: 0, colKey: 'c0' });
            await asyncSetTimeout(0);
            expect(api.getEditingCells().length).toBeGreaterThan(1);

            const renderedBefore = renderedColIds(api);
            api.ensureColumnVisible('c60');
            await asyncSetTimeout(0);

            const rendered = renderedColIds(api);
            // Every cell the edit held on to is still there, exactly once, alongside the new viewport.
            expect(new Set(rendered).size).toBe(rendered.length);
            for (const colId of renderedBefore) {
                expect(rendered).toContain(colId);
            }
            expect(rendered).toContain('c60');

            // The retained cells are placed by position, not appended in the order they were retained.
            const lefts = rendered.map((colId) => api.getColumn(colId)!.getLeft()!);
            expect(lefts.slice().sort((a, b) => a - b)).toEqual(lefts);
            expectLanesConsistent(api);
        });
    });

    describe('column hover', () => {
        const hoverGridsManager = new TestGridsManager({
            modules: [ClientSideRowModelModule, ColumnHoverModule, TextFilterModule, RowNumbersModule],
        });

        afterEach(() => {
            hoverGridsManager.reset();
        });

        test('the cells, header and floating filter of the hovered column are marked, and only while it is hovered', async () => {
            const api = hoverGridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [
                    { a: 'a1', b: 'b1' },
                    { a: 'a2', b: 'b2' },
                ],
                columnHoverHighlight: true,
            });
            await asyncSetTimeout(0);
            const gridElement = TestGridsManager.getHTMLElement(api)!;
            const hovered = () =>
                Array.from(gridElement.querySelectorAll('.ag-column-hover'), (element) => {
                    if (element.classList.contains('ag-cell')) {
                        return `cell:${element.getAttribute('col-id')}`;
                    }
                    const kind = element.classList.contains('ag-floating-filter') ? 'filter' : 'header';
                    return `${kind}:${element.closest('[col-id]')?.getAttribute('col-id') ?? element.getAttribute('col-id')}`;
                })
                    .sort()
                    .join(' ');
            const cell = (rowIndex: number, colId: string) =>
                gridElement.querySelector(`.ag-row[row-index="${rowIndex}"] .ag-cell[col-id="${colId}"]`)!;
            const seen: string[] = [hovered()];

            cell(0, 'a').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            seen.push(hovered());

            cell(0, 'a').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
            cell(1, 'b').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            seen.push(hovered());

            cell(1, 'b').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
            seen.push(hovered());

            cell(0, 'a').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            api.setGridOption('columnHoverHighlight', false);
            seen.push(hovered());

            cell(0, 'a').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
            cell(1, 'b').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            seen.push(hovered());

            expect(seen).toEqual([
                '',
                'cell:a cell:a filter:a header:a',
                'cell:b cell:b filter:b header:b',
                '',
                '',
                '',
            ]);
        });

        test('hovering a row number cell or header does not mark the row numbers column as hovered', async () => {
            const api = hoverGridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }],
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [{ a: 'a1' }, { a: 'a2' }],
                rowNumbers: true,
                columnHoverHighlight: true,
            });
            await asyncSetTimeout(0);
            const gridElement = TestGridsManager.getHTMLElement(api)!;
            const rowNumbersCol = api.getColumn('ag-Grid-RowNumbersColumn')!;
            const hovered = () =>
                Array.from(
                    gridElement.querySelectorAll('.ag-column-hover'),
                    (element) => element.closest('[col-id]')?.getAttribute('col-id') ?? element.getAttribute('col-id')
                ).join(' ');
            const rowNumberCell = gridElement.querySelector('.ag-row[row-index="0"] .ag-row-number-cell')!;
            const rowNumberHeader = gridElement.querySelector('.ag-row-number-header')!;

            rowNumberCell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            expect(hovered()).toBe('');
            expect(api.isColumnHovered(rowNumbersCol)).toBe(false);
            rowNumberCell.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));

            rowNumberHeader.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            expect(hovered()).toBe('');
            expect(api.isColumnHovered(rowNumbersCol)).toBe(false);
        });

        test('moving down a hovered column keeps it marked and hovered; moving to the next column moves both', async () => {
            const api = hoverGridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [
                    { a: 'a1', b: 'b1' },
                    { a: 'a2', b: 'b2' },
                    { a: 'a3', b: 'b3' },
                ],
                columnHoverHighlight: true,
            });
            await asyncSetTimeout(0);
            const gridElement = TestGridsManager.getHTMLElement(api)!;
            const colA = api.getColumn('a')!;
            const colB = api.getColumn('b')!;
            const cell = (rowIndex: number, colId: string) =>
                gridElement.querySelector(`.ag-row[row-index="${rowIndex}"] .ag-cell[col-id="${colId}"]`)!;
            const state = () => ({
                marks: columnHoverMarks(gridElement),
                aHovered: api.isColumnHovered(colA),
                bHovered: api.isColumnHovered(colB),
            });
            const seen = [state()];

            movePointer(null, cell(0, 'a'));
            seen.push(state());
            await asyncSetTimeout(0);
            movePointer(cell(0, 'a'), cell(1, 'a'));
            seen.push(state());
            await asyncSetTimeout(0);
            movePointer(cell(1, 'a'), cell(2, 'b'));
            seen.push(state());
            await asyncSetTimeout(0);

            expect(seen).toEqual([
                { marks: '', aHovered: false, bHovered: false },
                { marks: 'cell:a cell:a cell:a filter:a header:a', aHovered: true, bHovered: false },
                { marks: 'cell:a cell:a cell:a filter:a header:a', aHovered: true, bHovered: false },
                { marks: 'cell:b cell:b cell:b filter:b header:b', aHovered: false, bHovered: true },
            ]);
        });

        test('with columnHoverHighlight off nothing is marked or hovered; turning it on reads the column under the pointer as hovered and marks it at the next move', async () => {
            const api = hoverGridsManager.createGrid('myGrid', {
                columnDefs: [{ field: 'a' }, { field: 'b' }],
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [
                    { a: 'a1', b: 'b1' },
                    { a: 'a2', b: 'b2' },
                    { a: 'a3', b: 'b3' },
                ],
            });
            await asyncSetTimeout(0);
            const gridElement = TestGridsManager.getHTMLElement(api)!;
            const colA = api.getColumn('a')!;
            const colB = api.getColumn('b')!;
            const cell = (rowIndex: number, colId: string) =>
                gridElement.querySelector(`.ag-row[row-index="${rowIndex}"] .ag-cell[col-id="${colId}"]`)!;
            const state = () => ({
                marks: columnHoverMarks(gridElement),
                aHovered: api.isColumnHovered(colA),
                bHovered: api.isColumnHovered(colB),
            });
            const seen: ReturnType<typeof state>[] = [];

            movePointer(null, cell(0, 'a'));
            seen.push(state());
            movePointer(cell(0, 'a'), cell(0, 'b'));
            seen.push(state());
            movePointer(cell(0, 'b'), cell(1, 'a'));
            api.setGridOption('columnHoverHighlight', true);
            seen.push(state());
            movePointer(cell(1, 'a'), cell(2, 'a'));
            seen.push(state());

            expect(seen).toEqual([
                { marks: '', aHovered: false, bHovered: false },
                { marks: '', aHovered: false, bHovered: false },
                { marks: '', aHovered: true, bHovered: false },
                { marks: 'cell:a cell:a cell:a filter:a header:a', aHovered: true, bHovered: false },
            ]);
        });

        test('hovering a column group header marks the cells of every column in the group', async () => {
            const api = hoverGridsManager.createGrid('myGrid', {
                columnDefs: [
                    { field: 'a' },
                    { field: 'b' },
                    { groupId: 'G', headerName: 'G', children: [{ field: 'c' }, { field: 'd' }] },
                ],
                defaultColDef: { filter: 'agTextColumnFilter', floatingFilter: true },
                rowData: [
                    { a: 'a1', b: 'b1', c: 'c1', d: 'd1' },
                    { a: 'a2', b: 'b2', c: 'c2', d: 'd2' },
                    { a: 'a3', b: 'b3', c: 'c3', d: 'd3' },
                ],
                columnHoverHighlight: true,
            });
            await asyncSetTimeout(0);
            const gridElement = TestGridsManager.getHTMLElement(api)!;
            const groupText = Array.from(
                gridElement.querySelectorAll('.ag-header-group-cell .ag-header-group-text')
            ).find((element) => element.textContent === 'G')!;
            const cellMarks = () =>
                columnHoverMarks(gridElement)
                    .split(' ')
                    .filter((mark) => mark.startsWith('cell:'))
                    .join(' ');
            const seen = [cellMarks()];

            movePointer(null, groupText);
            seen.push(cellMarks());

            expect(seen).toEqual(['', 'cell:c cell:c cell:c cell:d cell:d cell:d']);
        });
    });
});
