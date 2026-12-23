import { waitFor } from '@testing-library/dom';
import { GridRows, TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { ColDef, GetQuickFilterTextParams, GridApi } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateEditorModule,
    QuickFilterModule,
    TextEditorModule,
    TextFilterModule,
    ValidationModule,
} from 'ag-grid-community';
import { NewFiltersToolPanelModule, PivotModule, RowGroupingModule } from 'ag-grid-enterprise';

interface Animal {
    name: string;
    habitat: string;
    lifespan: number;
}

const ROW_DATA: Animal[] = [
    { name: 'Tiger', habitat: 'Jungle', lifespan: 20 },
    { name: 'Penguin', habitat: 'Antarctic', lifespan: 15 },
    { name: 'Camel', habitat: 'Desert', lifespan: 40 },
    { name: 'Shark', habitat: 'Ocean', lifespan: 70 },
];

describe('QuickFilterService', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, QuickFilterModule],
    });

    afterEach(() => gridsManager.reset());

    test('substring match is case-insensitive', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
        });

        api.setGridOption('quickFilterText', 'tiger');
        await asyncSetTimeout(0);

        await new GridRows(api, 'lowercase "tiger" matches "Tiger"').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Tiger" habitat:"Jungle"
        `);
    });

    test('matches across any column (OR across columns)', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
        });

        api.setGridOption('quickFilterText', 'Ocean');
        await asyncSetTimeout(0);

        // 'Ocean' isn't in any name but is in Shark's habitat — row should match.
        await new GridRows(api, 'habitat "Ocean" matches Shark row').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:3 name:"Shark" habitat:"Ocean"
        `);
    });

    test('space-separated parts are treated as AND', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
        });

        // 'Shark' is the name, 'Ocean' is the habitat — both parts must match the
        // same row's aggregate text.
        api.setGridOption('quickFilterText', 'Shark Ocean');
        await asyncSetTimeout(0);

        await new GridRows(api, 'both parts match only the Shark row').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:3 name:"Shark" habitat:"Ocean"
        `);

        // 'Shark' and 'Jungle' never co-exist on a single row.
        api.setGridOption('quickFilterText', 'Shark Jungle');
        await asyncSetTimeout(0);

        await new GridRows(api, 'AND across different rows matches nothing').check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('clearing quick filter restores all rows', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
        });

        api.setGridOption('quickFilterText', 'Tiger');
        await asyncSetTimeout(0);
        expect(api.isQuickFilterPresent()).toBe(true);

        api.setGridOption('quickFilterText', '');
        await asyncSetTimeout(0);
        expect(api.isQuickFilterPresent()).toBe(false);

        await new GridRows(api, 'filter cleared').check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:0 name:"Tiger" habitat:"Jungle"
            ├── LEAF id:1 name:"Penguin" habitat:"Antarctic"
            ├── LEAF id:2 name:"Camel" habitat:"Desert"
            └── LEAF id:3 name:"Shark" habitat:"Ocean"
        `);
    });

    test('custom quickFilterParser overrides default space split', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
            // Split on commas rather than whitespace so multi-word habitat strings work.
            quickFilterParser: (text) => text.split(',').map((p) => p.trim().toUpperCase()),
        });

        // Without the custom parser, 'Tiger Penguin' would AND the two parts and match
        // nothing. The parser treats it as a single unbroken part, which matches
        // neither. Using a comma now AND-joins the two.
        api.setGridOption('quickFilterText', 'TIGER,JUNGLE');
        await asyncSetTimeout(0);

        await new GridRows(api, 'comma parser ANDs "TIGER" and "JUNGLE"').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Tiger" habitat:"Jungle"
        `);
    });

    test('custom quickFilterMatcher replaces default contains logic', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
            // Match only when the aggregate text starts with the first part.
            quickFilterMatcher: (parts, aggregate) => aggregate.startsWith(parts[0]),
        });

        // Aggregate text is 'NAME\nHABITAT' uppercased. 'TIGER' starts Tiger's aggregate.
        api.setGridOption('quickFilterText', 'TIGER');
        await asyncSetTimeout(0);

        await new GridRows(api, 'startsWith matcher only matches Tiger').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Tiger" habitat:"Jungle"
        `);

        // 'JUNGLE' is only inside Tiger's aggregate (not at the start).
        api.setGridOption('quickFilterText', 'JUNGLE');
        await asyncSetTimeout(0);

        await new GridRows(api, 'startsWith matcher rejects mid-string').check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('colDef.getQuickFilterText overrides the raw cell value', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [
                {
                    field: 'name',
                    // Expose lifespan-style text instead of the raw name.
                    getQuickFilterText: (params: GetQuickFilterTextParams<Animal>) =>
                        params.data!.lifespan >= 50 ? 'LONG_LIVED' : 'SHORT_LIVED',
                },
                { field: 'habitat' },
            ],
            rowData: ROW_DATA,
        });

        api.setGridOption('quickFilterText', 'LONG_LIVED');
        await asyncSetTimeout(0);

        // Only Shark has lifespan >= 50.
        await new GridRows(api, 'only long-lived match from getQuickFilterText').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:3 name:"Shark" habitat:"Ocean"
        `);

        // 'Tiger' is the raw name but not what getQuickFilterText returns.
        api.setGridOption('quickFilterText', 'Tiger');
        await asyncSetTimeout(0);

        await new GridRows(api, 'raw name ignored when getQuickFilterText replaces it').check(`
            ROOT id:ROOT_NODE_ID
        `);
    });

    test('rowData a getQuickFilterText callback sets while the rows filter loads after that filter, its rows filtered', async () => {
        let armed = false;
        const api: GridApi<Animal> = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [
                {
                    field: 'name',
                    getQuickFilterText: (params: GetQuickFilterTextParams<Animal>) => {
                        if (armed) {
                            armed = false;
                            api.setGridOption('rowData', [ROW_DATA[3], ROW_DATA[1]]);
                        }
                        return params.value;
                    },
                },
                { field: 'habitat' },
            ],
            rowData: ROW_DATA,
            getRowId: (params) => params.data.name,
        });

        armed = true;
        api.setGridOption('quickFilterText', 'g');
        await asyncSetTimeout(0);

        await new GridRows(api, 'only the rows loaded, those matching "g"').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:Penguin name:"Penguin" habitat:"Antarctic"
        `);
    });

    test('includeHiddenColumnsInQuickFilter toggles hidden column participation', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [
                { field: 'name' },
                { field: 'habitat', hide: true }, // hidden column
            ],
            rowData: ROW_DATA,
        });

        // Default: hidden columns are excluded from quick filter.
        api.setGridOption('quickFilterText', 'Ocean');
        await asyncSetTimeout(0);

        await new GridRows(api, 'hidden habitat column excluded by default').check(`
            ROOT id:ROOT_NODE_ID
        `);

        // Enable inclusion of hidden columns.
        api.setGridOption('includeHiddenColumnsInQuickFilter', true);
        await asyncSetTimeout(0);

        await new GridRows(api, 'hidden habitat column included after toggle').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:3 name:"Shark" habitat:"Ocean"
        `);
    });

    test('cacheQuickFilter produces the same result as uncached', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat' }],
            rowData: ROW_DATA,
            cacheQuickFilter: true,
        });

        api.setGridOption('quickFilterText', 'Desert');
        await asyncSetTimeout(0);

        await new GridRows(api, 'cached quick filter matches Camel row').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:2 name:"Camel" habitat:"Desert"
        `);

        // Changing the filter should re-evaluate using the cache without a stale result.
        api.setGridOption('quickFilterText', 'Tiger');
        await asyncSetTimeout(0);

        await new GridRows(api, 'cached quick filter re-evaluates on change').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 name:"Tiger" habitat:"Jungle"
        `);
    });

    test('cacheQuickFilter filters on the current columns and definitions once the quick filter text changes', async () => {
        interface Result {
            country: string;
            year: number;
            sport: string;
        }
        const api = await gridsManager.createGridAndWait<Result>('grid', {
            columnDefs: [{ field: 'country' }, { field: 'year' }, { field: 'sport' }],
            rowData: [
                { country: 'Ireland', year: 2000, sport: 'Golf' },
                { country: 'Spain', year: 2004, sport: 'Swim' },
                { country: 'Italy', year: 2008, sport: 'Golf' },
            ],
            cacheQuickFilter: true,
        });

        const displayedCountries = () => {
            const countries: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (!node.group) {
                    countries.push(node.data!.country);
                }
            });
            return countries;
        };

        api.setGridOption('quickFilterText', '2004');
        await waitFor(() => expect(displayedCountries()).toEqual(['Spain']));

        // no visible column holds '200' once year is hidden
        api.setColumnsVisible(['year'], false);
        expect(api.getColumn('year')!.isVisible()).toBe(false);
        api.setGridOption('quickFilterText', '200');
        await waitFor(() => expect(displayedCountries()).toEqual([]));

        api.setColumnsVisible(['year'], true);
        expect(api.getColumn('year')!.isVisible()).toBe(true);
        api.setGridOption('quickFilterText', '2008');
        await waitFor(() => expect(displayedCountries()).toEqual(['Italy']));

        api.setGridOption('columnDefs', [
            { field: 'country' },
            { field: 'year', getQuickFilterText: () => 'zzz' },
            { field: 'sport' },
        ]);
        api.setGridOption('quickFilterText', 'zzz');
        await waitFor(() => expect(displayedCountries()).toEqual(['Ireland', 'Spain', 'Italy']));

        api.setGridOption('quickFilterText', '2004');
        await waitFor(() => expect(displayedCountries()).toEqual([]));

        api.setColumnsVisible(['year'], false);
        expect(api.getColumn('year')!.isVisible()).toBe(false);
        expect(api.getGridOption('includeHiddenColumnsInQuickFilter')).toBeFalsy();
        api.setGridOption('quickFilterText', 'zz');
        await waitFor(() => expect(displayedCountries()).toEqual([]));

        api.setGridOption('includeHiddenColumnsInQuickFilter', true);
        expect(api.getGridOption('includeHiddenColumnsInQuickFilter')).toBe(true);
        api.setGridOption('quickFilterText', 'zzz');
        await waitFor(() => expect(displayedCountries()).toEqual(['Ireland', 'Spain', 'Italy']));
    });

    test('rows follow a column being hidden or shown without another filter change, cached or not, unless hidden columns are included', async () => {
        interface Result {
            country: string;
            year: number;
        }
        const rowData: Result[] = [
            { country: 'Ireland', year: 2000 },
            { country: 'Spain', year: 2004 },
            { country: 'Italy', year: 2008 },
        ];
        const columnDefs = [{ field: 'country' }, { field: 'year' }];

        const displayedCountries = (api: GridApi<Result>) => {
            const countries: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (!node.group) {
                    countries.push(node.data!.country);
                }
            });
            return countries;
        };

        // default: hidden columns are not matched, and the rows follow the visibility change
        const api = await gridsManager.createGridAndWait<Result>('default', {
            columnDefs,
            rowData,
            quickFilterText: '2004',
        });
        expect(displayedCountries(api)).toEqual(['Spain']);

        api.setColumnsVisible(['year'], false);
        expect(api.getColumn('year')!.isVisible()).toBe(false);
        await waitFor(() => expect(displayedCountries(api)).toEqual([]));

        api.setColumnsVisible(['year'], true);
        expect(api.getColumn('year')!.isVisible()).toBe(true);
        await waitFor(() => expect(displayedCountries(api)).toEqual(['Spain']));

        // hidden or shown by a column state, the rows follow as well
        api.applyColumnState({ state: [{ colId: 'year', hide: true }] });
        await waitFor(() => expect(displayedCountries(api)).toEqual([]));
        api.applyColumnState({ state: [{ colId: 'year', hide: false }] });
        await waitFor(() => expect(displayedCountries(api)).toEqual(['Spain']));

        // hidden columns included: hiding keeps the match
        const includeApi = await gridsManager.createGridAndWait<Result>('include', {
            columnDefs,
            rowData,
            includeHiddenColumnsInQuickFilter: true,
            quickFilterText: '2004',
        });
        expect(displayedCountries(includeApi)).toEqual(['Spain']);

        includeApi.setColumnsVisible(['year'], false);
        expect(includeApi.getColumn('year')!.isVisible()).toBe(false);
        await waitFor(() => expect(displayedCountries(includeApi)).toEqual(['Spain']));

        // cached quick filter text follows the visibility change too
        const cachedApi = await gridsManager.createGridAndWait<Result>('cached', {
            columnDefs,
            rowData,
            cacheQuickFilter: true,
            quickFilterText: '2004',
        });
        expect(displayedCountries(cachedApi)).toEqual(['Spain']);

        cachedApi.setColumnsVisible(['year'], false);
        expect(cachedApi.getColumn('year')!.isVisible()).toBe(false);
        await waitFor(() => expect(displayedCountries(cachedApi)).toEqual([]));

        cachedApi.setColumnsVisible(['year'], true);
        expect(cachedApi.getColumn('year')!.isVisible()).toBe(true);
        await waitFor(() => expect(displayedCountries(cachedApi)).toEqual(['Spain']));
    });

    test('with cacheQuickFilter, toggling includeHiddenColumnsInQuickFilter re-filters the rows with the quick filter text unchanged', async () => {
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs: [{ field: 'name' }, { field: 'habitat', hide: true }],
            rowData: ROW_DATA,
            cacheQuickFilter: true,
            quickFilterText: 'Jungle',
            includeHiddenColumnsInQuickFilter: true,
        });
        const displayedNames = () => {
            const names: string[] = [];
            api.forEachNodeAfterFilter((node) => {
                if (!node.group) {
                    names.push(node.data!.name);
                }
            });
            return names;
        };
        expect(displayedNames()).toEqual(['Tiger']);

        api.setGridOption('includeHiddenColumnsInQuickFilter', false);
        await waitFor(() => expect(displayedNames()).toEqual([]));

        api.setGridOption('includeHiddenColumnsInQuickFilter', true);
        await waitFor(() => expect(displayedNames()).toEqual(['Tiger']));

        api.setColumnsVisible(['habitat'], true);
        api.setGridOption('includeHiddenColumnsInQuickFilter', false);
        await asyncSetTimeout(0);
        expect(displayedNames()).toEqual(['Tiger']);
    });

    test('with cacheQuickFilter and hidden columns included, hiding a column keeps each row cached text, a columnDefs update resets it', async () => {
        let calls = 0;
        const columnDefs: ColDef<Animal>[] = [
            { field: 'name' },
            {
                field: 'habitat',
                getQuickFilterText: (params: GetQuickFilterTextParams<Animal>) => {
                    ++calls;
                    return params.value;
                },
            },
            { field: 'lifespan' },
        ];
        const api = await gridsManager.createGridAndWait<Animal>('grid', {
            columnDefs,
            rowData: ROW_DATA,
            cacheQuickFilter: true,
            includeHiddenColumnsInQuickFilter: true,
            quickFilterText: 'Jungle',
        });
        const displayedNames = () => {
            const names: string[] = [];
            api.forEachNodeAfterFilter((node) => {
                if (!node.group) {
                    names.push(node.data!.name);
                }
            });
            return names;
        };
        // the text of each row was built once
        expect({ names: displayedNames(), calls }).toEqual({ names: ['Tiger'], calls: ROW_DATA.length });

        // hidden columns are matched anyway, so the cached texts stay
        api.setColumnsVisible(['lifespan'], false);
        expect(api.getColumn('lifespan')!.isVisible()).toBe(false);
        api.onFilterChanged();
        await asyncSetTimeout(0);
        expect({ names: displayedNames(), calls }).toEqual({ names: ['Tiger'], calls: ROW_DATA.length });

        // Updating Column Definitions resets the cached texts (docs, Quick Filter Cache)
        api.setGridOption('columnDefs', [...columnDefs]);
        api.onFilterChanged();
        await asyncSetTimeout(0);
        expect({ names: displayedNames(), calls }).toEqual({ names: ['Tiger'], calls: ROW_DATA.length * 2 });
    });

    test('rows matching a column match again once it is shown, cached or not, and stay matched while it is hidden when hidden columns are included', async () => {
        interface Result {
            country: string;
            year: number;
        }
        const rowData: Result[] = [
            { country: 'Ireland', year: 2000 },
            { country: 'Spain', year: 2004 },
            { country: 'Italy', year: 2008 },
        ];
        const columnDefs = [{ field: 'country' }, { field: 'year' }];

        const displayedCountries = (api: GridApi<Result>) => {
            const countries: string[] = [];
            api.forEachNodeAfterFilterAndSort((node) => {
                if (!node.group) {
                    countries.push(node.data!.country);
                }
            });
            return countries;
        };

        // default: the rows match the column once it is shown again
        const api = await gridsManager.createGridAndWait<Result>('default', {
            columnDefs,
            rowData,
            quickFilterText: '2004',
        });
        expect(displayedCountries(api)).toEqual(['Spain']);

        api.setColumnsVisible(['year'], false);
        expect(api.getColumn('year')!.isVisible()).toBe(false);

        api.setColumnsVisible(['year'], true);
        expect(api.getColumn('year')!.isVisible()).toBe(true);
        await waitFor(() => expect(displayedCountries(api)).toEqual(['Spain']));

        // hidden columns included: hiding keeps the match
        const includeApi = await gridsManager.createGridAndWait<Result>('include', {
            columnDefs,
            rowData,
            includeHiddenColumnsInQuickFilter: true,
            quickFilterText: '2004',
        });
        expect(displayedCountries(includeApi)).toEqual(['Spain']);

        includeApi.setColumnsVisible(['year'], false);
        expect(includeApi.getColumn('year')!.isVisible()).toBe(false);
        await waitFor(() => expect(displayedCountries(includeApi)).toEqual(['Spain']));

        // cached quick filter text matches the shown column too
        const cachedApi = await gridsManager.createGridAndWait<Result>('cached', {
            columnDefs,
            rowData,
            cacheQuickFilter: true,
            quickFilterText: '2004',
        });
        expect(displayedCountries(cachedApi)).toEqual(['Spain']);

        cachedApi.setColumnsVisible(['year'], false);
        expect(cachedApi.getColumn('year')!.isVisible()).toBe(false);

        cachedApi.setColumnsVisible(['year'], true);
        expect(cachedApi.getColumn('year')!.isVisible()).toBe(true);
        await waitFor(() => expect(displayedCountries(cachedApi)).toEqual(['Spain']));
    });

    describe('events raised by a quick filter option change', () => {
        const ANIMALS: Animal[] = [
            { name: 'Tiger', habitat: 'Jungle', lifespan: 20 },
            { name: 'Shark', habitat: 'Ocean', lifespan: 70 },
        ];

        const displayedNames = (api: GridApi<Animal>) => {
            const names: string[] = [];
            api.forEachNodeAfterFilter((node) => {
                if (!node.group) {
                    names.push(node.data!.name);
                }
            });
            return names;
        };

        // createGridAndWait hangs when the quick filter hides every row, so wait one turn instead.
        const createReadyGrid = async (options: Parameters<typeof gridsManager.createGrid<Animal>>[1]) => {
            const api = gridsManager.createGrid<Animal>('grid', options);
            await asyncSetTimeout(0);
            const events: string[] = [];
            api.addEventListener('filterChanged', () => events.push('filterChanged'));
            api.addEventListener('modelUpdated', () => events.push('modelUpdated'));
            return { api, events };
        };

        const columnDefs = [{ field: 'name' }, { field: 'habitat', hide: true }];

        test('excluding hidden columns drops the rows they match and including them shows those rows again, each with one filterChanged then one modelUpdated', async () => {
            const { api, events } = await createReadyGrid({
                columnDefs,
                rowData: ANIMALS,
                quickFilterText: 'Ocean',
                includeHiddenColumnsInQuickFilter: true,
            });
            expect(displayedNames(api)).toEqual(['Shark']);

            api.setGridOption('includeHiddenColumnsInQuickFilter', false);
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(displayedNames(api)).toEqual([]);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);

            events.length = 0;
            api.setGridOption('includeHiddenColumnsInQuickFilter', true);
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(displayedNames(api)).toEqual(['Shark']);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);
        });

        test('toggling applyQuickFilterBeforePivotOrAgg without pivot keeps the rows, with one filterChanged then one modelUpdated', async () => {
            const { api, events } = await createReadyGrid({
                columnDefs: [{ field: 'name' }, { field: 'habitat' }],
                rowData: ANIMALS,
                quickFilterText: 'Ocean',
            });
            expect(displayedNames(api)).toEqual(['Shark']);

            api.setGridOption('applyQuickFilterBeforePivotOrAgg', true);
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(displayedNames(api)).toEqual(['Shark']);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);
        });

        test('one options call changing the text, the columns and the parser re-filters once, from quickFilter', async () => {
            const { api, events } = await createReadyGrid({ columnDefs, rowData: ANIMALS });
            const sources: (string | undefined)[] = [];
            api.addEventListener('filterChanged', (event) => sources.push(event.source));

            // Shark shows only with all three: its hidden habitat read, and the parser keeping the first part alone
            api.updateGridOptions({
                quickFilterText: 'Ocean Tiger',
                includeHiddenColumnsInQuickFilter: true,
                quickFilterParser: (text) => [text.split(' ')[0]],
            });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(displayedNames(api)).toEqual(['Shark']);
            expect(sources).toEqual(['quickFilter']);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);
        });

        test('moving a column raises neither filterChanged nor modelUpdated', async () => {
            const { api, events } = await createReadyGrid({
                columnDefs: [{ field: 'name' }, { field: 'habitat' }],
                rowData: ANIMALS,
                quickFilterText: 'Ocean',
            });
            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['name', 'habitat']);

            api.moveColumns(['habitat'], 0);
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(api.getAllDisplayedColumns().map((col) => col.getColId())).toEqual(['habitat', 'name']);
            expect(displayedNames(api)).toEqual(['Shark']);

            // control: the same listeners do see a filter change after the same wait
            expect(events).toEqual([]);
            api.setGridOption('quickFilterText', 'Tiger');
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);
        });

        test('a column width set through column state raises neither filterChanged nor modelUpdated', async () => {
            const { api, events } = await createReadyGrid({
                columnDefs: [{ field: 'name' }, { field: 'habitat' }],
                rowData: ANIMALS,
                quickFilterText: 'Ocean',
            });

            api.applyColumnState({ state: [{ colId: 'habitat', width: 300 }] });
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(api.getColumn('habitat')!.getActualWidth()).toBe(300);
            expect(displayedNames(api)).toEqual(['Shark']);
            expect(events).toEqual([]);

            // control: the same listeners do see a filter change after the same wait
            api.setGridOption('quickFilterText', 'Tiger');
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);
        });

        test('hiding a column with no quick filter set raises neither filterChanged nor modelUpdated', async () => {
            const { api, events } = await createReadyGrid({
                columnDefs: [{ field: 'name' }, { field: 'habitat' }],
                rowData: [{ name: 'Tiger', habitat: 'Jungle', lifespan: 20 }],
            });

            api.setColumnsVisible(['habitat'], false);
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);

            expect(api.getColumn('habitat')!.isVisible()).toBe(false);
            expect(events).toEqual([]);

            // control: the same listeners do see a filter change after the same wait
            api.setGridOption('quickFilterText', 'Tiger');
            await asyncSetTimeout(0);
            await asyncSetTimeout(0);
            expect(events).toEqual(['filterChanged', 'modelUpdated']);
        });
    });
});

describe('Quick Filter on date cell data types', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            QuickFilterModule,
            RowGroupingModule,
            PivotModule,
            NewFiltersToolPanelModule,
            TextFilterModule,
        ],
    });

    afterEach(() => gridsManager.reset());

    function createGrid(columnDefs: ColDef[], rowData: any[], defaultColDef?: ColDef): Promise<GridApi> {
        return gridsManager.createGridAndWait('grid', {
            columnDefs,
            defaultColDef,
            rowData,
            getRowId: (params) => params.data.id,
        });
    }

    function quickFilterIds(api: GridApi, text: string): string[] {
        api.setGridOption('quickFilterText', text);
        const ids: string[] = [];
        api.forEachNodeAfterFilterAndSort((node) => ids.push(node.id!));
        return ids;
    }

    test.each([
        [
            'date',
            new Date(2020, 9, 10),
            ({ value }: any) => `${value.getDate()}/${value.getMonth() + 1}/${value.getFullYear()}`,
        ],
        ['dateString', '2020-10-10', ({ value }: any) => value.split('-').reverse().join('/')],
    ] as const)(
        'a %s column with a valueFormatter searches the formatted text',
        async (cellDataType, v, valueFormatter) => {
            const api = await createGrid([{ field: 'v', cellDataType, valueFormatter }], [{ id: 'a', v }]);

            expect(quickFilterIds(api, '10/10/2020')).toEqual(['a']);
            expect(quickFilterIds(api, '2020-10-10')).toEqual([]);
        }
    );

    test.each([
        ['date', new Date(2020, 9, 10)],
        ['dateString', '2020-10-10'],
    ] as const)(
        'a %s cell with no value is searched by the text its valueFormatter displays',
        async (cellDataType, v) => {
            const valueFormatter = ({ value }: any) => (value == null ? 'Unknown' : 'A date');
            const api = await createGrid(
                [{ field: 'v', cellDataType, valueFormatter }],
                [{ id: 'set', v }, { id: 'null', v: null }, { id: 'missing' }]
            );

            expect(quickFilterIds(api, 'Unknown')).toEqual(['null', 'missing']);
        }
    );

    test('a missing value from a filterValueGetter on a date column is not searched by the formatted text', async () => {
        const api = await createGrid(
            [
                {
                    field: 'v',
                    cellDataType: 'date',
                    valueFormatter: ({ value }: any) => (value == null ? 'Unknown' : 'A date'),
                    filterValueGetter: () => null,
                },
            ],
            [{ id: 'a', v: null }]
        );

        expect(quickFilterIds(api, 'Unknown')).toEqual([]);
    });

    test('a dateString cell holding an invalid date is not searched by its raw text', async () => {
        const api = await createGrid(
            [{ field: 'v', cellDataType: 'dateString' }],
            [
                { id: 'valid', v: '2020-10-10' },
                { id: 'invalid', v: 'not a date' },
            ]
        );

        expect(quickFilterIds(api, 'not a date')).toEqual([]);
        expect(quickFilterIds(api, '2020-10-10')).toEqual(['valid']);
    });

    test('a getQuickFilterText on the defaultColDef is kept for date columns', async () => {
        const api = await createGrid([{ field: 'v', cellDataType: 'date' }], [{ id: 'a', v: new Date(2020, 9, 10) }], {
            getQuickFilterText: () => 'from default',
        });

        expect(quickFilterIds(api, 'from default')).toEqual(['a']);
        expect(quickFilterIds(api, '2020-10-10')).toEqual([]);
    });

    test.each([
        ['date', new Date(2020, 9, 10), 2020],
        ['dateString', '2020-10-10', 'Q4 2020'],
    ] as const)('a %s column searches the value a filterValueGetter returns', async (cellDataType, v, filterValue) => {
        const api = await createGrid(
            [{ field: 'v', cellDataType, filterValueGetter: () => filterValue }],
            [{ id: 'a', v }]
        );

        expect(quickFilterIds(api, String(filterValue))).toEqual(['a']);
    });

    test('a dateString column searches the value a selectable filter value getter returns', async () => {
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [
                {
                    field: 'v',
                    cellDataType: 'dateString',
                    filter: 'agSelectableColumnFilter',
                    filterParams: { filters: [{ filter: 'agTextColumnFilter', filterValueGetter: () => 'Q4 2020' }] },
                },
            ],
            rowData: [{ id: 'a', v: '2020-10-10' }],
            getRowId: (params) => params.data.id,
            enableFilterHandlers: true,
        });

        expect(quickFilterIds(api, 'Q4 2020')).toEqual(['a']);
    });

    test('in pivot mode, aggregated date values are searched as displayed', async () => {
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [
                { field: 'country', rowGroup: true },
                { field: 'sport', pivot: true },
                { colId: 'latest', field: 'v', cellDataType: 'date', aggFunc: 'max' },
                { colId: 'count', field: 'v', cellDataType: 'date', aggFunc: 'count' },
            ],
            rowData: [
                { country: 'Ireland', sport: 'Golf', v: new Date(2020, 9, 10) },
                { country: 'Ireland', sport: 'Golf', v: new Date(2020, 9, 9) },
                { country: 'Ireland', sport: 'Golf', v: new Date(2020, 9, 8) },
                { country: 'Spain', sport: 'Golf', v: new Date(2021, 0, 2) },
            ],
            pivotMode: true,
        });
        const groupIds = (text: string) => quickFilterIds(api, text).filter((id) => id.startsWith('row-group-'));

        expect(groupIds('2020-10-10')).toEqual(['row-group-country-Ireland']);
        expect(groupIds('Oct 10 2020')).toEqual([]);
        expect(groupIds('3')).toEqual(['row-group-country-Ireland']);
    });
});

describe('date cell data types without the Quick Filter module', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ValidationModule, DateEditorModule, TextEditorModule],
    });

    afterEach(() => gridsManager.reset());

    test('are not given a getQuickFilterText, so no missing module is reported', async () => {
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [
                { field: 'date', cellDataType: 'date' },
                { field: 'dateString', cellDataType: 'dateString' },
            ],
            rowData: [{ date: new Date(2020, 9, 10), dateString: '2020-10-10' }],
        });

        expect(api.getColumn('date')!.getColDef().getQuickFilterText).toBeUndefined();
        expect(api.getColumn('dateString')!.getColDef().getQuickFilterText).toBeUndefined();
    });
});
