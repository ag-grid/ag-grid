import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, GridColumns, GridRows, TestGridsManager } from 'ag-test-utils';
import { asyncSetTimeout } from 'ag-test-utils/node-utils';

import type { FindChangedEvent, GridOptions } from 'ag-grid-community';
import { PaginationModule, TextEditorModule, enableDevValidations } from 'ag-grid-community';
import { FindModule, RowGroupingModule } from 'ag-grid-enterprise';

/**
 * Tests for find options: case sensitivity, pagination, etc.
 */
describe('Find Options', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [PaginationModule, FindModule, TextEditorModule, RowGroupingModule],
    });

    afterEach(() => {
        gridMgr.reset();
    });

    describe('Case Sensitivity', () => {
        test('find is case-insensitive by default', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Apple' }, { value: 'APPLE' }, { value: 'apple' }, { value: 'aPpLe' }],
            });
            await new GridColumns(api, `find is case-insensitive by default setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `find is case-insensitive by default setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"Apple"
                ├── LEAF id:1 value:"APPLE"
                ├── LEAF id:2 value:"apple"
                └── LEAF id:3 value:"aPpLe"
            `);

            api.setGridOption('findSearchValue', 'apple');
            await new GridColumns(api, `find is case-insensitive by default after setGridOption findSearchValue`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `find is case-insensitive by default after setGridOption findSearchValue`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 value:"Apple"
                    ├── LEAF id:1 value:"APPLE"
                    ├── LEAF id:2 value:"apple"
                    └── LEAF id:3 value:"aPpLe"
                `
            );
            // All variations should match when case-insensitive
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(4));
        });

        test('caseSensitive option makes find case-sensitive', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Apple' }, { value: 'APPLE' }, { value: 'apple' }, { value: 'aPpLe' }],
                findOptions: { caseSensitive: true },
            });
            await new GridColumns(api, `caseSensitive option makes find case-sensitive setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `caseSensitive option makes find case-sensitive setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"Apple"
                ├── LEAF id:1 value:"APPLE"
                ├── LEAF id:2 value:"apple"
                └── LEAF id:3 value:"aPpLe"
            `);

            api.setGridOption('findSearchValue', 'apple');
            await new GridColumns(
                api,
                `caseSensitive option makes find case-sensitive after setGridOption findSearchValue`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `caseSensitive option makes find case-sensitive after setGridOption findSearchValue`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"Apple"
                ├── LEAF id:1 value:"APPLE"
                ├── LEAF id:2 value:"apple"
                └── LEAF id:3 value:"aPpLe"
            `);
            // Only exact case match
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

            // Verify it's the lowercase one
            api.findNext();
            const match = api.findGetActiveMatch()!;
            expect(match.node.data.value).toBe('apple');
        });

        test('caseSensitive option can be toggled dynamically', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'Apple' }, { value: 'apple' }],
            });
            await new GridColumns(api, `caseSensitive option can be toggled dynamically setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `caseSensitive option can be toggled dynamically setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"Apple"
                └── LEAF id:1 value:"apple"
            `);

            api.setGridOption('findSearchValue', 'Apple');
            await new GridColumns(
                api,
                `caseSensitive option can be toggled dynamically after setGridOption findSearchValue`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `caseSensitive option can be toggled dynamically after setGridOption findSearchValue`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"Apple"
                └── LEAF id:1 value:"apple"
            `);
            // Case-insensitive: both match
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(2));

            // Enable case sensitivity
            api.setGridOption('findOptions', { caseSensitive: true });
            await new GridColumns(
                api,
                `caseSensitive option can be toggled dynamically after setGridOption findOptions`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `caseSensitive option can be toggled dynamically after setGridOption findOptions`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 value:"Apple"
                    └── LEAF id:1 value:"apple"
                `);
            // Only exact case match
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

            // Disable case sensitivity
            api.setGridOption('findOptions', { caseSensitive: false });
            await new GridColumns(
                api,
                `caseSensitive option can be toggled dynamically after setGridOption findOptions #2`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `caseSensitive option can be toggled dynamically after setGridOption findOptions #2`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"Apple"
                └── LEAF id:1 value:"apple"
            `);
            // Both match again
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(2));
        });
    });

    describe('Pagination', () => {
        // paginationPageSize=3 is intentionally not in the default paginationPageSizeSelector,
        // which triggers warnings #94 and #95. Suppress the console output and assert they fire.
        let warnSpy: ReturnType<typeof vitest.spyOn>;
        beforeEach(() => {
            // These tests deliberately use a paginationPageSize outside the default selector (warnings #94 and #95).
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [94, 95] });
            warnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        });
        afterEach(() => {
            warnSpy.mockRestore();
        });

        test('currentPageOnly option limits find to current page', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [
                    { value: 'apple' },
                    { value: 'apple' },
                    { value: 'banana' },
                    { value: 'apple' },
                    { value: 'apple' },
                    { value: 'cherry' },
                ],
                pagination: true,
                paginationPageSize: 3,
                findOptions: { currentPageOnly: true },
            });
            await new GridColumns(api, `currentPageOnly option limits find to current page setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `currentPageOnly option limits find to current page setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                ├── LEAF id:1 value:"apple"
                ├── LEAF id:2 value:"banana"
                ├── LEAF id:3 value:"apple"
                ├── LEAF id:4 value:"apple"
                └── LEAF id:5 value:"cherry"
            `);

            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #94'),
                expect.any(String),
                expect.any(String)
            );
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #95'),
                expect.any(String),
                expect.any(String)
            );

            api.setGridOption('findSearchValue', 'apple');
            await new GridColumns(
                api,
                `currentPageOnly option limits find to current page after setGridOption findSearchValue`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `currentPageOnly option limits find to current page after setGridOption findSearchValue`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                ├── LEAF id:1 value:"apple"
                ├── LEAF id:2 value:"banana"
                ├── LEAF id:3 value:"apple"
                ├── LEAF id:4 value:"apple"
                └── LEAF id:5 value:"cherry"
            `);
            // First page has 2 apples (rows 0, 1)
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(2));

            // Navigate to second page
            api.paginationGoToPage(1);
            expect(api.paginationGetCurrentPage()).toBe(1);

            // Second page has 2 apples (rows 3, 4)
            api.findRefresh();
            expect(api.findGetTotalMatches()).toBe(2);
        });

        test('find all pages when currentPageOnly is false (default)', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [
                    { value: 'apple' },
                    { value: 'apple' },
                    { value: 'banana' },
                    { value: 'apple' },
                    { value: 'apple' },
                    { value: 'cherry' },
                ],
                pagination: true,
                paginationPageSize: 3,
            });
            await new GridColumns(api, `find all pages when currentPageOnly is false (default) setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `find all pages when currentPageOnly is false (default) setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                ├── LEAF id:1 value:"apple"
                ├── LEAF id:2 value:"banana"
                ├── LEAF id:3 value:"apple"
                ├── LEAF id:4 value:"apple"
                └── LEAF id:5 value:"cherry"
            `);

            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #94'),
                expect.any(String),
                expect.any(String)
            );
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining('warning #95'),
                expect.any(String),
                expect.any(String)
            );

            api.setGridOption('findSearchValue', 'apple');
            await new GridColumns(
                api,
                `find all pages when currentPageOnly is false (default) after setGridOption findSearchValue`
            ).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(
                api,
                `find all pages when currentPageOnly is false (default) after setGridOption findSearchValue`
            ).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                ├── LEAF id:1 value:"apple"
                ├── LEAF id:2 value:"banana"
                ├── LEAF id:3 value:"apple"
                ├── LEAF id:4 value:"apple"
                └── LEAF id:5 value:"cherry"
            `);
            // All 4 apples across all pages
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(4));
        });
    });

    describe('Boolean columns', () => {
        test('find matches no boolean cell, whose checkbox shows no text', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'flag' }, { field: 'text' }],
                rowData: [{ flag: true, text: 'true' }],
            });

            api.setGridOption('findSearchValue', 'true');

            await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));
            expect(api.findGetActiveMatch()).toBeUndefined();
            api.findNext();
            expect(api.findGetActiveMatch()?.column?.getColId()).toBe('text');
        });
    });

    describe('Search Value Changes', () => {
        test('changing search value updates matches', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'apple' }, { value: 'banana' }, { value: 'cherry' }],
            });
            await new GridColumns(api, `changing search value updates matches setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `changing search value updates matches setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                ├── LEAF id:1 value:"banana"
                └── LEAF id:2 value:"cherry"
            `);

            api.setGridOption('findSearchValue', 'apple');
            await new GridColumns(api, `changing search value updates matches after setGridOption findSearchValue`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `changing search value updates matches after setGridOption findSearchValue`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 value:"apple"
                    ├── LEAF id:1 value:"banana"
                    └── LEAF id:2 value:"cherry"
                `
            );
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

            api.setGridOption('findSearchValue', 'banana');
            await new GridColumns(api, `changing search value updates matches after setGridOption findSearchValue #2`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `changing search value updates matches after setGridOption findSearchValue #2`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 value:"apple"
                    ├── LEAF id:1 value:"banana"
                    └── LEAF id:2 value:"cherry"
                `);
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

            api.setGridOption('findSearchValue', 'a');
            await new GridColumns(api, `changing search value updates matches after setGridOption findSearchValue #3`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `changing search value updates matches after setGridOption findSearchValue #3`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 value:"apple"
                    ├── LEAF id:1 value:"banana"
                    └── LEAF id:2 value:"cherry"
                `);
            // 'apple', 'banana' contain multiple 'a's
            // apple has 1 'a', banana has 3 'a's = 4 total
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(4));
        });

        test('empty search value clears matches', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'apple' }, { value: 'banana' }],
            });
            await new GridColumns(api, `empty search value clears matches setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `empty search value clears matches setup`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                └── LEAF id:1 value:"banana"
            `);

            api.setGridOption('findSearchValue', 'a');
            await new GridColumns(api, `empty search value clears matches after setGridOption findSearchValue`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `empty search value clears matches after setGridOption findSearchValue`).check(`
                ROOT id:ROOT_NODE_ID
                ├── LEAF id:0 value:"apple"
                └── LEAF id:1 value:"banana"
            `);
            await waitFor(() => expect(api.findGetTotalMatches()).toBeGreaterThan(0));

            api.findNext();
            expect(api.findGetActiveMatch()).toBeDefined();

            // Clear search value
            api.setGridOption('findSearchValue', '');
            await new GridColumns(api, `empty search value clears matches after setGridOption findSearchValue #2`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `empty search value clears matches after setGridOption findSearchValue #2`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    ├── LEAF id:0 value:"apple"
                    └── LEAF id:1 value:"banana"
                `
            );
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(0));
            expect(api.findGetActiveMatch()).toBeUndefined();
        });

        test('undefined search value clears matches', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'value' }],
                rowData: [{ value: 'apple' }],
            });
            await new GridColumns(api, `undefined search value clears matches setup`).checkColumns(`
                CENTER
                └── value "Value" width:200
            `);
            await new GridRows(api, `undefined search value clears matches setup`).check(`
                ROOT id:ROOT_NODE_ID
                └── LEAF id:0 value:"apple"
            `);

            api.setGridOption('findSearchValue', 'apple');
            await new GridColumns(api, `undefined search value clears matches after setGridOption findSearchValue`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `undefined search value clears matches after setGridOption findSearchValue`).check(
                `
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0 value:"apple"
                `
            );
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

            api.setGridOption('findSearchValue', undefined);
            await new GridColumns(api, `undefined search value clears matches after setGridOption findSearchValue #2`)
                .checkColumns(`
                    CENTER
                    └── value "Value" width:200
                `);
            await new GridRows(api, `undefined search value clears matches after setGridOption findSearchValue #2`)
                .check(`
                    ROOT id:ROOT_NODE_ID
                    └── LEAF id:0 value:"apple"
                `);
            await waitFor(() => expect(api.findGetTotalMatches()).toBe(0));
        });
    });

    describe('Options set with columns or rows in one call', () => {
        interface OneCallRow {
            name: string;
            /** The data, columns and find options before the call; its search has one match, made active. */
            initial: GridOptions;
            update: GridOptions;
            total: number;
            activeKept: boolean;
        }
        const rows: OneCallRow[] = [
            {
                name: 'findSearchValue before columnDefs',
                initial: { columnDefs: [{ field: 'a' }], rowData: [{ a: 'xy', b: 'x' }], findSearchValue: 'y' },
                update: { findSearchValue: 'x', columnDefs: [{ field: 'a' }, { field: 'b' }] },
                total: 2,
                activeKept: false,
            },
            {
                name: 'columnDefs before findSearchValue',
                initial: { columnDefs: [{ field: 'a' }], rowData: [{ a: 'xy', b: 'x' }], findSearchValue: 'y' },
                update: { columnDefs: [{ field: 'a' }, { field: 'b' }], findSearchValue: 'x' },
                total: 2,
                activeKept: false,
            },
            {
                name: 'findOptions before columnDefs',
                initial: {
                    columnDefs: [{ field: 'a' }],
                    rowData: [{ a: 'Xx', b: 'x' }],
                    findSearchValue: 'x',
                    findOptions: { caseSensitive: true },
                },
                update: { findOptions: { caseSensitive: false }, columnDefs: [{ field: 'a' }, { field: 'b' }] },
                total: 3,
                activeKept: false,
            },
            {
                name: 'groupSuppressBlankHeader before columnDefs',
                initial: { columnDefs: [{ field: 'a' }], rowData: [{ a: 'x', b: 'x' }], findSearchValue: 'x' },
                update: { groupSuppressBlankHeader: true, columnDefs: [{ field: 'a' }, { field: 'b' }] },
                total: 2,
                activeKept: true,
            },
            {
                name: 'showOpenedGroup before columnDefs',
                initial: { columnDefs: [{ field: 'a' }], rowData: [{ a: 'x', b: 'x' }], findSearchValue: 'x' },
                update: { showOpenedGroup: true, columnDefs: [{ field: 'a' }, { field: 'b' }] },
                total: 2,
                activeKept: true,
            },
            {
                name: 'findSearchValue with a header option',
                initial: { columnDefs: [{ field: 'a' }], rowData: [{ a: 'xy' }, { a: 'x' }], findSearchValue: 'y' },
                update: { suppressMenuHide: true, findSearchValue: 'x' },
                total: 2,
                activeKept: false,
            },
            {
                name: 'findSearchValue before rowData',
                initial: { columnDefs: [{ field: 'a' }], rowData: [{ a: 'y' }], findSearchValue: 'y' },
                update: { findSearchValue: 'x', rowData: [{ a: 'x' }, { a: 'x' }] },
                total: 2,
                activeKept: false,
            },
        ];

        test.each(rows)('$name: every findChanged counts the new columns and rows', async (row) => {
            const events: FindChangedEvent[] = [];
            const api = await gridMgr.createGridAndWait('myGrid', {
                ...row.initial,
                onFindChanged: (event) => events.push(event),
            });
            api.findNext();
            expect(api.findGetTotalMatches()).toBe(1);
            await waitFor(() => expect(events.at(-1)?.activeMatch?.numOverall).toBe(1));
            events.length = 0;

            api.updateGridOptions(row.update);

            await waitFor(() => expect(events.at(-1)?.totalMatches).toBe(row.total));
            expect(events.map((event) => event.totalMatches)).toEqual(events.map(() => row.total));
            expect(events.map((event) => event.activeMatch?.numOverall)).toEqual(
                events.map(() => (row.activeKept ? 1 : undefined))
            );
            expect(api.findGetTotalMatches()).toBe(row.total);
            expect(api.findGetActiveMatch() !== undefined).toBe(row.activeKept);
        });

        test('an equal findOptions object keeps the active match, a different one clears it', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'a' }],
                rowData: [{ a: 'x' }, { a: 'X' }],
                findSearchValue: 'x',
                findOptions: { caseSensitive: true },
            });
            api.findNext();
            expect(api.findGetActiveMatch()?.numOverall).toBe(1);

            api.setGridOption('findOptions', { caseSensitive: true });
            expect(api.findGetActiveMatch()?.numOverall).toBe(1);
            expect(api.findGetTotalMatches()).toBe(1);

            api.setGridOption('findOptions', { caseSensitive: false });
            expect(api.findGetActiveMatch()).toBeUndefined();
            expect(api.findGetTotalMatches()).toBe(2);

            api.findNext();
            api.setGridOption('findOptions', { caseSensitive: false });
            expect(api.findGetActiveMatch()?.numOverall).toBe(1);
        });

        test('the group cell options set alone recount the matches', async () => {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'v', aggFunc: 'sum' },
                ],
                rowData: [
                    { country: 'IT', v: 2 },
                    { country: 'IT', v: 3 },
                ],
                groupTotalRow: 'bottom',
                groupDefaultExpanded: -1,
                findSearchValue: '5',
            });
            // the group total row alone shows the sum
            expect(api.findGetTotalMatches()).toBe(1);
            api.findNext();

            api.setGridOption('groupSuppressBlankHeader', true);
            expect(api.findGetTotalMatches()).toBe(2);
            // still the total row's match, now after the group row's
            expect(api.findGetActiveMatch()?.numOverall).toBe(2);

            // the group row and its total row
            api.setGridOption('findSearchValue', 'IT');
            expect(api.findGetTotalMatches()).toBe(2);

            // the opened group's leaves show it too
            api.setGridOption('showOpenedGroup', true);
            expect(api.findGetTotalMatches()).toBe(4);
        });

        test('an option find does not read raises no findChanged', async () => {
            const events: FindChangedEvent[] = [];
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: [{ field: 'a' }],
                rowData: [{ a: 'x' }, { a: 'y' }],
                findSearchValue: 'x',
                onFindChanged: (event) => events.push(event),
            });
            await asyncSetTimeout(0);
            events.length = 0;

            api.setGridOption('suppressMovableColumns', true);
            api.setGridOption('findSearchValue', 'y');

            await waitFor(() => expect(events.at(-1)?.findSearchValue).toBe('y'));
            expect(events.map((event) => event.findSearchValue)).toEqual(['y']);
        });
    });
});
