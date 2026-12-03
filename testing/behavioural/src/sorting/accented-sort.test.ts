import { ALL_SEVERITIES, GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { test } from 'vitest';

import type { AccentedSortOptions, ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { RowGroupingModule, TreeDataModule } from 'ag-grid-enterprise';

describe('accentedSort locale and collator options', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowGroupingModule, TreeDataModule],
    });

    // without the row grouping modules the grid sorts its rows through the community sort stage
    const communityGridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule] });

    afterEach(() => {
        gridMgr.reset();
        communityGridMgr.reset();
        vi.restoreAllMocks();
    });

    const names = ['Zoe', 'Åsa', 'Anna', 'Örjan', 'Ola'];

    /** Values of `colId` in display order, after sorting `colId` in `direction`. */
    function sortedValues(api: GridApi, colId: string, direction: 'asc' | 'desc' = 'asc'): unknown[] {
        api.applyColumnState({ state: [{ colId, sort: direction }], defaultState: { sort: null } });
        const values: unknown[] = [];
        api.forEachNodeAfterFilterAndSort((node) => values.push(api.getCellValue({ rowNode: node, colKey: colId })));
        return values;
    }

    function createGrid(id: string, options: GridOptions): GridApi {
        return gridMgr.createGrid(id, options);
    }

    test('`true` keeps sorting with localeCompare and the default locale', () => {
        const values = ['b', 'B', 'à', 'a', 'A', 'z'];
        const api = createGrid('accented-true', {
            columnDefs: [{ field: 'value' }],
            rowData: values.map((value) => ({ value })),
            accentedSort: true,
        });

        expect(sortedValues(api, 'value')).toEqual([...values].sort((a, b) => a.localeCompare(b)));
    });

    test('`locales` sorts using the rules of that locale', () => {
        const rowData = names.map((name) => ({ name }));

        const swedishApi = createGrid('accented-sv', {
            columnDefs: [{ field: 'name' }],
            rowData,
            accentedSort: { locales: 'sv' },
        });
        // Swedish sorts å, ä and ö as separate letters after z.
        expect(sortedValues(swedishApi, 'name')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);

        const germanApi = createGrid('accented-de', {
            columnDefs: [{ field: 'name' }],
            rowData,
            accentedSort: { locales: 'de' },
        });
        // German sorts å and ö with a and o.
        expect(sortedValues(germanApi, 'name')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
    });

    test("`sensitivity: 'accent'` ignores case, keeping the original order of values that differ only in case", async () => {
        const api = createGrid('accented-sensitivity', {
            columnDefs: [{ field: 'code' }],
            rowData: [
                { id: '1', code: 'b' },
                { id: '2', code: 'AA' },
                { id: '3', code: 'az' },
                { id: '4', code: 'aa' },
                { id: '5', code: 'B' },
                { id: '6', code: 'Aa' },
            ],
            getRowId: (params) => params.data.id,
            accentedSort: { options: { sensitivity: 'accent' } },
        });

        api.applyColumnState({ state: [{ colId: 'code', sort: 'asc' }] });
        await new GridRows(api, 'ascending').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:2 code:"AA"
            ├── LEAF id:4 code:"aa"
            ├── LEAF id:6 code:"Aa"
            ├── LEAF id:3 code:"az"
            ├── LEAF id:1 code:"b"
            └── LEAF id:5 code:"B"
        `);

        api.applyColumnState({ state: [{ colId: 'code', sort: 'desc' }] });
        await new GridRows(api, 'descending').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 code:"b"
            ├── LEAF id:5 code:"B"
            ├── LEAF id:3 code:"az"
            ├── LEAF id:2 code:"AA"
            ├── LEAF id:4 code:"aa"
            └── LEAF id:6 code:"Aa"
        `);
    });

    test("case-insensitive sorting with `sensitivity: 'accent'`: aa sorts before AZ, and AA / aa keep their original order", async () => {
        const api = createGrid('accented-case-insensitive', {
            columnDefs: [{ field: 'code' }],
            rowData: [
                { id: '1', code: 'AZ' },
                { id: '2', code: 'aa' },
                { id: '3', code: 'az' },
                { id: '4', code: 'AA' },
            ],
            getRowId: (params) => params.data.id,
            accentedSort: { options: { sensitivity: 'accent' } },
        });

        api.applyColumnState({ state: [{ colId: 'code', sort: 'asc' }] });
        await new GridRows(api, 'case-insensitive ascending').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:2 code:"aa"
            ├── LEAF id:4 code:"AA"
            ├── LEAF id:1 code:"AZ"
            └── LEAF id:3 code:"az"
        `);

        api.applyColumnState({ state: [{ colId: 'code', sort: 'desc' }] });
        await new GridRows(api, 'case-insensitive descending').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 code:"AZ"
            ├── LEAF id:3 code:"az"
            ├── LEAF id:2 code:"aa"
            └── LEAF id:4 code:"AA"
        `);
    });

    test('`numeric: true` compares digits by their numeric value', () => {
        const api = createGrid('accented-numeric', {
            columnDefs: [{ field: 'code' }],
            rowData: ['item10', 'item2', 'item1', 'item20'].map((code) => ({ code })),
            accentedSort: { options: { numeric: true } },
        });

        expect(sortedValues(api, 'code')).toEqual(['item1', 'item2', 'item10', 'item20']);
        expect(sortedValues(api, 'code', 'desc')).toEqual(['item20', 'item10', 'item2', 'item1']);
    });

    test('the collator is only used when both values are strings', () => {
        const api = createGrid('accented-non-strings', {
            columnDefs: [{ field: 'amount' }, { field: 'date' }],
            rowData: [
                { amount: 10, date: new Date(2024, 0, 10) },
                { amount: 2, date: new Date(2024, 0, 2) },
                { amount: 1, date: new Date(2023, 11, 31) },
            ],
            accentedSort: { locales: 'sv', options: { numeric: true } },
        });

        expect(sortedValues(api, 'amount')).toEqual([1, 2, 10]);
        expect((sortedValues(api, 'date') as Date[]).map((date) => date.getTime())).toEqual([
            new Date(2023, 11, 31).getTime(),
            new Date(2024, 0, 2).getTime(),
            new Date(2024, 0, 10).getTime(),
        ]);
    });

    test('a string and a non-string compare the same whichever comes first', () => {
        // Strings are compared with the collator only against other strings; a string and a number are equal both
        // ways, so each grid keeps its own row data order, whatever accentedSort is set to.
        for (const accentedSort of [true, { locales: 'sv' }] as const) {
            for (const values of [
                ['b', 5],
                [5, 'b'],
            ]) {
                const api = createGrid(`accented-mixed-${values.join()}-${JSON.stringify(accentedSort)}`, {
                    columnDefs: [{ field: 'value' }],
                    rowData: values.map((value) => ({ value })),
                    accentedSort,
                });
                expect(sortedValues(api, 'value')).toEqual(values);
                expect(sortedValues(api, 'value', 'desc')).toEqual(values);
            }
        }
    });

    test('changing the grid option at runtime sorts again', () => {
        const api = createGrid('accented-runtime', {
            columnDefs: [{ field: 'name', sort: 'asc' }],
            rowData: names.map((name) => ({ name })),
        });
        const displayed = () => {
            const values: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => values.push(node.data.name));
            return values;
        };

        // Without accentedSort, strings are in Unicode order.
        expect(displayed()).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);

        api.setGridOption('accentedSort', { locales: 'de' });
        expect(displayed()).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);

        api.setGridOption('accentedSort', { locales: 'de', options: { sensitivity: 'base' } });
        expect(displayed()).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);

        api.setGridOption('accentedSort', false);
        expect(displayed()).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
    });

    test.skip('a new accentedSort, of the autoGroupColumnDef or the grid, re-sorts tree data once and animated like a sort change', async () => {
        let sorts = 0;
        const animated: boolean[] = [];
        const api = createGrid('accented-tree-auto-col', {
            columnDefs: [{ field: 'v' }],
            treeData: true,
            getDataPath: (data) => data.path,
            autoGroupColumnDef: { sort: 'asc' },
            rowData: ['z', 'é', 'f', 'e'].map((key) => ({ path: [key], v: 1 })),
            animateRows: true,
            ensureDomOrder: false,
            postSortRows: () => {
                sorts++;
            },
            onModelUpdated: (event) => {
                animated.push(!!event.animate);
            },
        });
        const displayedAfter = async (action: () => void) => {
            await asyncSetTimeout(0);
            sorts = 0;
            animated.length = 0;
            action();
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => keys.push(String(node.key)));
            await asyncSetTimeout(0);
            return { keys, sorts, animated: [...animated] };
        };

        // With accentedSort, an accented letter sorts beside its base letter.
        expect(
            await displayedAfter(() => api.setGridOption('autoGroupColumnDef', { sort: 'asc', accentedSort: true }))
        ).toEqual({
            keys: ['e', 'é', 'f', 'z'],
            sorts: 1,
            animated: [true],
        });
        expect(await displayedAfter(() => api.setGridOption('autoGroupColumnDef', { sort: 'asc' }))).toEqual({
            keys: ['e', 'f', 'z', 'é'],
            sorts: 1,
            animated: [true],
        });
        expect(
            await displayedAfter(() => api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'desc' }] }))
        ).toEqual({
            keys: ['é', 'z', 'f', 'e'],
            sorts: 1,
            animated: [true],
        });
        expect(await displayedAfter(() => api.setGridOption('accentedSort', true))).toEqual({
            keys: ['z', 'f', 'é', 'e'],
            sorts: 1,
            animated: [true],
        });
    });

    test.skip('a new accentedSort, of the autoGroupColumnDef or the grid, refreshes no rows of tree data while nothing is sorted', async () => {
        let sorts = 0;
        let modelUpdates = 0;
        const api = createGrid('accented-tree-unsorted', {
            columnDefs: [{ field: 'v' }],
            treeData: true,
            getDataPath: (data) => data.path,
            rowData: ['z', 'é', 'f', 'e'].map((key) => ({ path: [key], v: 1 })),
            postSortRows: () => {
                sorts++;
            },
            onModelUpdated: () => {
                modelUpdates++;
            },
        });
        const displayedAfter = async (action: () => void) => {
            await asyncSetTimeout(0);
            sorts = 0;
            modelUpdates = 0;
            action();
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => keys.push(String(node.key)));
            await asyncSetTimeout(0);
            return { keys, sorts, modelUpdates };
        };

        expect(await displayedAfter(() => api.setGridOption('autoGroupColumnDef', { accentedSort: true }))).toEqual({
            keys: ['z', 'é', 'f', 'e'],
            sorts: 0,
            modelUpdates: 0,
        });
        expect(await displayedAfter(() => api.setGridOption('accentedSort', true))).toEqual({
            keys: ['z', 'é', 'f', 'e'],
            sorts: 0,
            modelUpdates: 0,
        });
        // the comparator just set sorts the rows once the group column is sorted
        expect(
            await displayedAfter(() => api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'asc' }] }))
        ).toEqual({ keys: ['e', 'é', 'f', 'z'], sorts: 1, modelUpdates: 1 });
    });

    test.skip('without row grouping, a new accentedSort grid option refreshes no rows while nothing is sorted, and re-sorts a sorted grid once, animated like a sort change, unless the value is equal', async () => {
        let sorts = 0;
        const animated: boolean[] = [];
        const api = communityGridMgr.createGrid('accented-community-option', {
            columnDefs: [{ field: 'name' }],
            rowData: names.map((name) => ({ name })),
            animateRows: true,
            ensureDomOrder: false,
            postSortRows: () => {
                sorts++;
            },
            onModelUpdated: (event) => {
                animated.push(!!event.animate);
            },
        });
        const displayedAfter = async (action: () => void) => {
            await asyncSetTimeout(0);
            sorts = 0;
            animated.length = 0;
            action();
            const values: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => values.push(node.data.name));
            await asyncSetTimeout(0);
            return { values, sorts, animated: [...animated] };
        };

        expect(await displayedAfter(() => api.setGridOption('accentedSort', { locales: 'de' }))).toEqual({
            values: names,
            sorts: 0,
            animated: [],
        });
        // the comparator set while nothing sorted orders the rows once the column is sorted
        expect(await displayedAfter(() => api.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] }))).toEqual({
            values: ['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe'],
            sorts: 1,
            animated: [true],
        });
        // an equal value, as a framework re-creates it, keeps the comparator
        expect(await displayedAfter(() => api.setGridOption('accentedSort', { locales: 'de' }))).toEqual({
            values: ['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe'],
            sorts: 0,
            animated: [],
        });
        expect(await displayedAfter(() => api.setGridOption('accentedSort', false))).toEqual({
            values: ['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan'],
            sorts: 1,
            animated: [true],
        });
    });

    test('a new autoGroupColumnDef accentedSort refreshes no rows while nothing is sorted', async () => {
        let sorts = 0;
        let modelUpdates = 0;
        const api = createGrid('accented-tree-unsorted', {
            columnDefs: [{ field: 'v' }],
            treeData: true,
            getDataPath: (data) => data.path,
            rowData: ['z', 'é', 'f', 'e'].map((key) => ({ path: [key], v: 1 })),
            postSortRows: () => {
                sorts++;
            },
            onModelUpdated: () => {
                modelUpdates++;
            },
        });
        const displayedAfter = async (action: () => void) => {
            await asyncSetTimeout(0);
            sorts = 0;
            modelUpdates = 0;
            action();
            const keys: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => keys.push(String(node.key)));
            await asyncSetTimeout(0);
            return { keys, sorts, modelUpdates };
        };

        expect(await displayedAfter(() => api.setGridOption('autoGroupColumnDef', { accentedSort: true }))).toEqual({
            keys: ['z', 'é', 'f', 'e'],
            sorts: 0,
            modelUpdates: 0,
        });
        // the comparator just set sorts the rows once the group column is sorted
        expect(
            await displayedAfter(() => api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'asc' }] }))
        ).toEqual({ keys: ['e', 'é', 'f', 'z'], sorts: 1, modelUpdates: 1 });
    });

    test('changing only caseInsensitiveSort or accentedSort of a sorted autoGroupColumnDef sorts again, unless its comparator orders the rows', async () => {
        let sorts = 0;
        const api = createGrid('accented-auto-col-settings', {
            columnDefs: [{ field: 'v' }],
            treeData: true,
            getDataPath: (data) => data.path,
            autoGroupColumnDef: { field: 'name' },
            rowData: ['b', 'é', 'C', 'f', 'e'].map((name) => ({ path: [name], name, v: 1 })),
            postSortRows: () => {
                sorts++;
            },
        });
        api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'asc' }] });
        const displayedAfter = async (autoGroupColumnDef: GridOptions['autoGroupColumnDef']) => {
            await asyncSetTimeout(0);
            sorts = 0;
            api.setGridOption('autoGroupColumnDef', autoGroupColumnDef);
            await asyncSetTimeout(0);
            const names: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => names.push(node.data.name));
            return { names, sorts };
        };
        // every name is one UTF-16 code unit
        const codePointOrder = (a: string, b: string) => a.charCodeAt(0) - b.charCodeAt(0);

        expect(await displayedAfter({ field: 'name', caseInsensitiveSort: true })).toEqual({
            names: ['b', 'C', 'e', 'f', 'é'],
            sorts: 1,
        });
        expect(await displayedAfter({ field: 'name', caseInsensitiveSort: true, accentedSort: true })).toEqual({
            names: ['b', 'C', 'e', 'é', 'f'],
            sorts: 1,
        });
        expect(
            await displayedAfter({
                field: 'name',
                caseInsensitiveSort: true,
                accentedSort: true,
                comparator: codePointOrder,
            })
        ).toEqual({ names: ['C', 'b', 'e', 'f', 'é'], sorts: 1 });
        // the comparator orders the strings, so neither setting changes the rows
        expect(await displayedAfter({ field: 'name', accentedSort: true, comparator: codePointOrder })).toEqual({
            names: ['C', 'b', 'e', 'f', 'é'],
            sorts: 0,
        });
    });

    test('changing only accentedSort of a sorted autoGroupColumnDef with a comparator dictionary sorts again only when no entry serves the sort type', async () => {
        let sorts = 0;
        // every name is one UTF-16 code unit
        const codePointOrder = (a: string, b: string) => a.charCodeAt(0) - b.charCodeAt(0);
        const api = createGrid('accented-auto-col-comparator-dict', {
            columnDefs: [{ field: 'v' }],
            treeData: true,
            getDataPath: (data) => data.path,
            autoGroupColumnDef: { field: 'name', comparator: { default: codePointOrder } },
            rowData: ['b', 'é', 'C', 'f', 'e'].map((name) => ({ path: [name], name, v: 1 })),
            postSortRows: () => {
                sorts++;
            },
        });
        api.applyColumnState({ state: [{ colId: 'ag-Grid-AutoColumn', sort: 'asc' }] });
        const displayedAfter = async (autoGroupColumnDef: GridOptions['autoGroupColumnDef']) => {
            await asyncSetTimeout(0);
            sorts = 0;
            api.setGridOption('autoGroupColumnDef', autoGroupColumnDef);
            await asyncSetTimeout(0);
            const names: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => names.push(node.data.name));
            return { names, sorts };
        };

        // the default entry orders the strings of a default sort, so the setting changes no rows
        expect(
            await displayedAfter({ field: 'name', comparator: { default: codePointOrder }, accentedSort: true })
        ).toEqual({ names: ['C', 'b', 'e', 'f', 'é'], sorts: 0 });
        expect(await displayedAfter({ field: 'name', comparator: { absolute: codePointOrder } })).toEqual({
            names: ['C', 'b', 'e', 'f', 'é'],
            sorts: 1,
        });
        // no entry for a default sort, so the strings sort by the setting
        expect(
            await displayedAfter({ field: 'name', comparator: { absolute: codePointOrder }, accentedSort: true })
        ).toEqual({ names: ['b', 'C', 'e', 'é', 'f'], sorts: 1 });
    });

    test.each([
        ['accentedSort first', (columnDefs: ColDef[]): GridOptions => ({ accentedSort: true, columnDefs })],
        ['columnDefs first', (columnDefs: ColDef[]): GridOptions => ({ columnDefs, accentedSort: true })],
    ])('one updateGridOptions changing accentedSort and columnDefs sorts as a new grid would, %s', (_label, update) => {
        const accentedA = String.fromCharCode(225);
        const rowData = ['b', accentedA, 'a'].map((name) => ({ name }));
        const api = createGrid('accented-update-with-coldefs', {
            columnDefs: [{ field: 'name', sort: 'asc' }],
            rowData,
        });
        const displayed = () => {
            const values: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => values.push(node.data.name));
            return values;
        };

        // Without accentedSort, strings are in Unicode order.
        expect(displayed()).toEqual(['a', 'b', accentedA]);

        api.updateGridOptions(update([{ field: 'name', sort: 'asc' }, { field: 'other' }]));

        expect(displayed()).toEqual(['a', accentedA, 'b']);
    });

    test('an equal options object, as from a framework re-render, reuses the collator', () => {
        // Counts the collators the grid sorts with; validation builds its own to check the options.
        const RealCollator = Intl.Collator;
        let built = 0;
        vi.spyOn(Intl, 'Collator').mockImplementation(function (
            locales?: string | string[],
            options?: Intl.CollatorOptions
        ) {
            if (!new Error().stack?.includes('validateAccentedSort')) {
                built++;
            }
            return new RealCollator(locales, options);
        } as any);
        const columnDefs = (): ColDef[] => [{ field: 'name' }, { field: 'german', accentedSort: { locales: 'de' } }];
        const api = createGrid('accented-equal-options', {
            columnDefs: columnDefs(),
            rowData: names.map((name) => ({ name, german: name })),
            accentedSort: { locales: 'sv', options: { sensitivity: 'base' } },
        });

        expect(sortedValues(api, 'name')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
        expect(sortedValues(api, 'german')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
        const builtInitially = built;
        expect(builtInitially).toBeGreaterThan(0);

        api.setGridOption('accentedSort', { locales: 'sv', options: { sensitivity: 'base' } });
        api.setGridOption('columnDefs', columnDefs());
        expect(sortedValues(api, 'name')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
        expect(sortedValues(api, 'german')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
        expect(built).toBe(builtInitially);

        api.setGridOption('accentedSort', { locales: 'de', options: { sensitivity: 'base' } });
        expect(sortedValues(api, 'name')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
        expect(built).toBe(builtInitially + 1);
    });

    test('columns using the grid option share one collator, and an equal colDef accentedSort keeps its own', () => {
        const RealCollator = Intl.Collator;
        let built = 0;
        vi.spyOn(Intl, 'Collator').mockImplementation(function (
            locales?: string | string[],
            options?: Intl.CollatorOptions
        ) {
            if (!new Error().stack?.includes('validateAccentedSort')) {
                built++;
            }
            return new RealCollator(locales, options);
        } as any);
        const columnDefs = (own: AccentedSortOptions) => [
            { field: 'a' },
            { field: 'b' },
            { field: 'own', accentedSort: own },
        ];
        const api = createGrid('accented-shared-collator', {
            columnDefs: columnDefs({ locales: 'sv', options: { numeric: true, sensitivity: 'base' } }),
            rowData: names.map((name) => ({ a: name, b: name, own: name })),
            accentedSort: { locales: 'sv', options: { numeric: true, sensitivity: 'base' } },
        });

        for (const colId of ['a', 'b', 'own']) {
            expect(sortedValues(api, colId)).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
        }
        expect(built).toBe(2);

        api.setGridOption('columnDefs', columnDefs({ options: { sensitivity: 'base', numeric: true }, locales: 'sv' }));
        expect(sortedValues(api, 'own')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
        expect(built).toBe(2);
    });

    test('colDef.accentedSort overrides the grid option for that column', () => {
        const rowData = names.map((name) => ({ inherit: name, off: name, german: name }));
        const api = createGrid('accented-coldef', {
            columnDefs: [
                { field: 'inherit' },
                { field: 'off', accentedSort: false },
                { field: 'german', accentedSort: { locales: 'de' } },
            ],
            rowData,
            accentedSort: { locales: 'sv' },
        });

        expect(sortedValues(api, 'inherit')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
        expect(sortedValues(api, 'off')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
        expect(sortedValues(api, 'german')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
    });

    test('colDef.accentedSort applies when the grid option is not set, and updates with the column definitions', () => {
        const columnDefs = (accentedSort: ColDef['accentedSort']): ColDef[] => [{ field: 'name', accentedSort }];
        const api = createGrid('accented-coldef-update', {
            columnDefs: columnDefs({ locales: 'de' }),
            rowData: names.map((name) => ({ name })),
        });

        expect(sortedValues(api, 'name')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);

        api.setGridOption('columnDefs', columnDefs({ locales: 'sv' }));
        expect(sortedValues(api, 'name')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);

        api.setGridOption('columnDefs', columnDefs(undefined));
        expect(sortedValues(api, 'name')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
    });

    test('defaultColDef.accentedSort applies to all columns, and a column can turn it off', () => {
        const api = createGrid('accented-default-coldef', {
            columnDefs: [{ field: 'first' }, { field: 'second' }, { field: 'off', accentedSort: false }],
            defaultColDef: { accentedSort: { locales: 'de' } },
            rowData: names.map((name) => ({ first: name, second: name, off: name })),
        });

        expect(sortedValues(api, 'first')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
        expect(sortedValues(api, 'second')).toEqual(['Anna', 'Åsa', 'Ola', 'Örjan', 'Zoe']);
        expect(sortedValues(api, 'off')).toEqual(['Anna', 'Ola', 'Zoe', 'Åsa', 'Örjan']);
    });

    test('group rows sort using the accentedSort of the row group column', async () => {
        const api = createGrid('accented-group', {
            columnDefs: [{ field: 'name', rowGroup: true, hide: true }],
            defaultColDef: { accentedSort: { locales: 'sv' } },
            autoGroupColumnDef: { sort: 'asc' },
            rowData: ['Örjan', 'Anna', 'Åsa', 'Zoe'].map((name) => ({ name })),
            groupDefaultExpanded: 0,
        });

        await new GridRows(api, 'swedish groups').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-name-Anna ag-Grid-AutoColumn:"Anna"
            │ └── LEAF hidden id:1 name:"Anna"
            ├─┬ LEAF_GROUP collapsed id:row-group-name-Zoe ag-Grid-AutoColumn:"Zoe"
            │ └── LEAF hidden id:3 name:"Zoe"
            ├─┬ LEAF_GROUP collapsed id:"row-group-name-Åsa" ag-Grid-AutoColumn:"Åsa"
            │ └── LEAF hidden id:2 name:"Åsa"
            └─┬ LEAF_GROUP collapsed id:"row-group-name-Örjan" ag-Grid-AutoColumn:"Örjan"
            · └── LEAF hidden id:0 name:"Örjan"
        `);

        // The auto group column's sort is coupled to the row group column, whose values are compared.
        api.setGridOption('columnDefs', [
            { field: 'name', rowGroup: true, hide: true, accentedSort: { locales: 'de' } },
        ]);
        await new GridRows(api, 'german groups').check(`
            ROOT id:ROOT_NODE_ID
            ├─┬ LEAF_GROUP collapsed id:row-group-name-Anna ag-Grid-AutoColumn:"Anna"
            │ └── LEAF hidden id:1 name:"Anna"
            ├─┬ LEAF_GROUP collapsed id:"row-group-name-Åsa" ag-Grid-AutoColumn:"Åsa"
            │ └── LEAF hidden id:2 name:"Åsa"
            ├─┬ LEAF_GROUP collapsed id:"row-group-name-Örjan" ag-Grid-AutoColumn:"Örjan"
            │ └── LEAF hidden id:0 name:"Örjan"
            └─┬ LEAF_GROUP collapsed id:row-group-name-Zoe ag-Grid-AutoColumn:"Zoe"
            · └── LEAF hidden id:3 name:"Zoe"
        `);
    });

    test('an invalid locale tag is reported by validation', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(() =>
            createGrid('accented-invalid-validation', {
                columnDefs: [{ field: 'name' }],
                rowData: [{ name: 'a' }],
                accentedSort: { locales: 'not a locale!' },
            })
        ).toThrow(/warning #322 accentedSort could not create an `Intl.Collator`/);
        expect(warn.mock.calls.flat().join(' ')).toContain('warning #322');
    });

    test('an invalid locale tag falls back to the default locale instead of throwing', () => {
        // Validation reports the invalid tag (see above); suppress it to check the sort itself falls back.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [322] });
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api = createGrid('accented-invalid', {
            columnDefs: [{ field: 'name' }],
            rowData: ['b', 'à', 'a'].map((name) => ({ name })),
            accentedSort: { locales: 'not a locale!' },
        });

        expect(sortedValues(api, 'name')).toEqual(['a', 'à', 'b']);
    });

    test('an invalid locale tag keeps the collator options', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [322] });
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api = createGrid('accented-invalid-options', {
            columnDefs: [{ field: 'name' }],
            rowData: ['item10', 'item2', 'item1'].map((name) => ({ name })),
            accentedSort: { locales: 'not a locale!', options: { numeric: true } },
        });

        expect(sortedValues(api, 'name')).toEqual(['item1', 'item2', 'item10']);
    });

    test('invalid collator options fall back to the default locale comparison', () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [322] });
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const api = createGrid('accented-invalid-option-value', {
            columnDefs: [{ field: 'name' }],
            rowData: ['b', 'à', 'a'].map((name) => ({ name })),
            accentedSort: {
                locales: 'sv',
                options: { sensitivity: 'not a sensitivity' as Intl.CollatorOptions['sensitivity'] },
            },
        });

        expect(sortedValues(api, 'name')).toEqual(['a', 'à', 'b']);
    });
});
