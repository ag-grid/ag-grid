import { waitFor } from '@testing-library/dom';
import {
    FilterDom,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { ColDef, ColGroupDef, IFiltersToolPanel } from 'ag-grid-community';
import { ClientSideRowModelModule, NumberFilterModule, TextFilterModule, setupAgTestIds } from 'ag-grid-community';
import type { SetFilterUi } from 'ag-grid-enterprise';
import { FiltersToolPanelModule, SetFilterModule } from 'ag-grid-enterprise';

import { FILTERS_SIDEBAR, openFiltersPanel } from './toolPanelHarness';

/**
 * Black-box coverage for the enterprise Filters Tool Panel structure: column list, expand/collapse,
 * search, expand-all, and suppressFiltersToolPanel / suppressFilterSearch / suppressExpandAll config.
 */

function expectNameAndState(button: HTMLElement, name: string, expanded: string): void {
    expect(button.getAttribute('aria-label')).toBe(name);
    expect(button.getAttribute('aria-expanded')).toBe(expanded);
}

describe('Filters Tool Panel', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            TextFilterModule,
            NumberFilterModule,
            SetFilterModule,
            FiltersToolPanelModule,
            ClientSideRowModelModule,
        ],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('lists only filterable columns, collapsed, with no active indicators', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } },
                { field: 'country', filter: false },
            ],
            rowData: [{ name: 'Alice', age: 30, country: 'IE' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        // `country` has filter:false, so it is absent from the list.
        expect(panel.columnTitles()).toEqual(['Name', 'Age']);
        expect(panel.serialize()).toMatchInlineSnapshot(`
          "FILTERS TOOL PANEL
          ▸ Name
          ▸ Age"
        `);
    });

    test('expanding a column reveals its filter body; collapsing removes it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
            rowData: [{ name: 'Alice' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        await panel.expandGroup('Name');
        expect(document.querySelector('.ag-filter-toolpanel-instance-body .ag-filter-wrapper')).not.toBeNull();
        expect(panel.serialize()).toMatchInlineSnapshot(`
          "FILTERS TOOL PANEL
          ▾ Name
            operator: "Contains"
            input: """
        `);

        await panel.collapseGroup('Name');
        // Collapsing destroys the filter element (body is emptied).
        expect(document.querySelector('.ag-filter-toolpanel-instance-body .ag-filter-wrapper')).toBeNull();
        expect(panel.serialize()).toMatchInlineSnapshot(`
          "FILTERS TOOL PANEL
          ▸ Name"
        `);
    });

    test('the search box filters the column list and restores it when cleared', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } },
                { field: 'country', filter: 'agSetColumnFilter' },
            ],
            rowData: [{ name: 'Alice', age: 30, country: 'IE' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        expect(panel.isSearchPresent()).toBe(true);

        await panel.search('age');
        expect(panel.columnTitles()).toEqual(['Age']);
        expect(panel.serialize()).toMatchInlineSnapshot(`
              "FILTERS TOOL PANEL
              ▸ Age"
            `);

        await panel.search('');
        expect(panel.columnTitles()).toEqual(['Name', 'Age', 'Country']);
    });

    test('a search matching no columns shows and announces "No matches", and clearing it hides the message', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ],
            rowData: [{ name: 'Alice', age: 30 }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        expect(panel.isSearchNoMatchesShown()).toBe(false);

        await panel.search('zzz');
        expect(panel.columnTitles()).toEqual([]);
        expect(panel.isSearchNoMatchesShown()).toBe(true);
        await waitFor(() => expect(panel.announcement()).toBe('No matches'));

        await panel.search('');
        expect(panel.columnTitles()).toEqual(['Name', 'Age']);
        expect(panel.isSearchNoMatchesShown()).toBe(false);
    });

    test('a set filter mini-filter matching no values announces "No matches"', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Ireland' }, { country: 'France' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Country');

        await panel.setMiniFilter('Country', 'zz');
        expect(panel.isNoMatchesShown('Country')).toBe(true);
        await waitFor(() => expect(panel.announcement()).toBe('No matches'));
    });

    test('a column change that leaves a search with no matches shows "No matches" without announcing it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ],
            rowData: [{ name: 'Alice', age: 30 }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.search('nam');

        api.setGridOption('columnDefs', [{ field: 'age', filter: 'agNumberColumnFilter' }]);
        await waitFor(() => expect(panel.isSearchNoMatchesShown()).toBe(true));
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');

        await panel.search('namx');
        await waitFor(() => expect(panel.announcement()).toBe('No matches'));
    });

    test('a data change that leaves a set filter mini-filter with no matches does not announce it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Ireland' }, { country: 'France' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Country');
        await panel.setMiniFilter('Country', 'Ire');
        expect(panel.isNoMatchesShown('Country')).toBe(false);

        api.setGridOption('rowData', [{ country: 'France' }]);
        await waitFor(() => expect(panel.isNoMatchesShown('Country')).toBe(true));
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');
    });

    test('setMiniFilter through the API shows "No matches" without announcing it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Ireland' }, { country: 'France' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Country');
        const setFilter = await api.getColumnFilterInstance<SetFilterUi>('country');

        setFilter!.setMiniFilter('zz');
        await waitFor(() => expect(panel.isNoMatchesShown('Country')).toBe(true));
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');
    });

    test('a mini-filter corrected before "No matches" is announced does not announce it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Ireland' }, { country: 'France' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Country');

        // Not awaited: the correction must land before the announcement's timers run.
        const typingNoMatch = panel.setMiniFilter('Country', 'zz');
        await panel.setMiniFilter('Country', 'Ire');
        await typingNoMatch;
        expect(panel.isNoMatchesShown('Country')).toBe(false);
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');
    });

    test('a mini-filter collapsed before "No matches" is announced does not announce it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Ireland' }, { country: 'France' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Country');

        // Not awaited: the collapse must land before the announcement's timers run.
        const typingNoMatch = panel.setMiniFilter('Country', 'zz');
        await panel.collapseGroup('Country');
        await typingNoMatch;
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');
    });

    test('a search that finds no matches after the tool panel closes does not announce it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter' },
                { field: 'age', filter: 'agNumberColumnFilter' },
            ],
            rowData: [{ name: 'Alice', age: 30 }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        panel.startSearch('zzz');
        api.closeToolPanel();
        await waitFor(() => expect(panel.isSearchNoMatchesShown()).toBe(true));
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');
    });

    test('a mini-filter whose side bar is hidden before "No matches" is announced does not announce it', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'country', filter: 'agSetColumnFilter' }],
            rowData: [{ country: 'Ireland' }, { country: 'France' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        await panel.expandGroup('Country');

        // Not awaited: the side bar must hide before the announcement's timers run.
        const typingNoMatch = panel.setMiniFilter('Country', 'zz');
        api.setSideBarVisible(false);
        await typingNoMatch;
        await asyncSetTimeout(0);
        await asyncSetTimeout(0);
        expect(panel.announcement()).not.toContain('No matches');
    });

    test('expand-all / collapse-all toggles column-group expansion', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    headerName: 'Person',
                    children: [
                        { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                        { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } },
                    ],
                },
            ],
            rowData: [{ name: 'Alice', age: 30 }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        // The expand-all header button only shows when a column group is present; the group starts expanded.
        expect(panel.isExpandAllPresent()).toBe(true);
        expect(panel.isGroupExpandedByTitle('Person')).toBe(true);
        expect(panel.serialize()).toMatchInlineSnapshot(`
          "FILTERS TOOL PANEL
          ▾ Person
            ▸ Name
            ▸ Age"
        `);
        // Nested column group: FilterDom renders the same header-visible instance rows.
        await new FilterDom(api, 'column group panel via FilterDom', { mode: 'filters-tool-panel' }).checkFilterDom(`
            FILTERS TOOL PANEL
            ▾ Person
              ▸ Name
              ▸ Age
        `);

        // First click collapses (current state is expanded).
        await panel.clickExpandAll();
        expect(panel.isGroupExpandedByTitle('Person')).toBe(false);
        expect(panel.serialize()).toMatchInlineSnapshot(`
          "FILTERS TOOL PANEL
          ▸ Person"
        `);

        // Second click expands again (back to the initial state, hence no duplicate snapshot).
        await panel.clickExpandAll();
        expect(panel.isGroupExpandedByTitle('Person')).toBe(true);
    });

    test('expand-all is a button named for its action that reports whether every group is expanded', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { headerName: 'Person', groupId: 'person', children: [{ field: 'name', filter: true }] },
                { headerName: 'Place', groupId: 'place', children: [{ field: 'city', filter: true }] },
            ],
            rowData: [{ name: 'Alice', age: 30, city: 'Cork' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        const button = panel.expandAllButton()!;

        expect(button.tagName).toBe('BUTTON');
        expectNameAndState(button, 'Collapse All Filter Groups', 'true');

        api.getToolPanelInstance<IFiltersToolPanel>('filters')!.collapseFilterGroups(['place']);
        expectNameAndState(button, 'Expand All Filter Groups', 'false');

        await panel.clickExpandAll();
        expect(panel.isGroupExpandedByTitle('Place')).toBe(true);
        expectNameAndState(button, 'Collapse All Filter Groups', 'true');

        await panel.clickExpandAll();
        expectNameAndState(button, 'Expand All Filter Groups', 'false');
    });

    test.each<[string, (ColDef | ColGroupDef)[]]>([
        [
            'its group is suppressed',
            [
                { headerName: 'Hidden', suppressFiltersToolPanel: true, children: [{ field: 'name', filter: true }] },
                { field: 'age', filter: true },
            ],
        ],
        [
            'its only child is suppressed',
            [
                { headerName: 'Hidden', children: [{ field: 'name', filter: true, suppressFiltersToolPanel: true }] },
                { field: 'age', filter: true },
            ],
        ],
        [
            'its only child has no filter',
            [
                { headerName: 'Hidden', children: [{ field: 'name', filter: false }] },
                { field: 'age', filter: true },
            ],
        ],
    ])('expand-all is absent when a column group is not shown because %s', async (_, columnDefs) => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs,
            rowData: [{ name: 'Alice', age: 30, city: 'Cork' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        expect(panel.columnTitles()).toEqual(['Age']);
        expect(panel.isExpandAllPresent()).toBe(false);
    });

    test('expand-all follows the groups a custom layout shows, not the grid columns', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: true },
                { field: 'age', filter: true },
            ],
            rowData: [{ name: 'Alice', age: 30, city: 'Cork' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        const toolPanel = api.getToolPanelInstance<IFiltersToolPanel>('filters')!;
        expect(panel.isExpandAllPresent()).toBe(false);

        const groupedLayout = [{ headerName: 'Person', children: [{ field: 'name' }, { field: 'age' }] }];
        toolPanel.setFilterLayout(groupedLayout);
        expect(panel.isExpandAllPresent()).toBe(true);

        toolPanel.setFilterLayout([{ field: 'name' }, { field: 'age' }]);
        expect(panel.isExpandAllPresent()).toBe(false);
    });

    test('a group shows the active-filter indicator while any of its columns is filtered', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    headerName: 'Person',
                    children: [
                        { field: 'name', filter: 'agTextColumnFilter' },
                        { field: 'age', filter: 'agNumberColumnFilter' },
                        { field: 'city', filter: 'agTextColumnFilter' },
                    ],
                },
            ],
            rowData: [{ name: 'Alice', age: 30, city: 'Dublin' }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);
        const name = { filterType: 'text', type: 'contains', filter: 'A' };
        const age = { filterType: 'number', type: 'greaterThan', filter: 1 };

        api.setFilterModel({ name, age });
        await asyncSetTimeout(0);
        expect(panel.isActive('Person')).toBe(true);

        api.setFilterModel({ age });
        await asyncSetTimeout(0);
        expect(panel.isActive('Person')).toBe(true);

        api.setFilterModel({ name });
        await asyncSetTimeout(0);
        expect(panel.isActive('Person')).toBe(true);

        api.setFilterModel(null);
        await asyncSetTimeout(0);
        expect(panel.isActive('Person')).toBe(false);
    });

    test('group title bars are disclosure buttons wired to the container they expand', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    headerName: 'Person',
                    children: [
                        { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                        { field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } },
                    ],
                },
            ],
            rowData: [{ name: 'Alice', age: 30 }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        // The list container carries the panel's label, which only names it under a role that
        // permits naming (a bare div's aria-label is ignored).
        const listPanel = document.querySelector('.ag-filter-list-panel');
        expect(listPanel?.getAttribute('role')).toBe('group');
        expect(listPanel?.getAttribute('aria-label')).toMatch(/^Filter List \d+ Filters$/);

        // An expandable group's title bar is a disclosure button: focusable, announcing its state,
        // and wired via aria-controls to the container it shows/hides.
        const titleBar = document.querySelector('.ag-filter-toolpanel-group-wrapper .ag-group-title-bar');
        expect(titleBar?.getAttribute('role')).toBe('button');
        expect(titleBar?.getAttribute('tabindex')).toBe('0');
        expect(titleBar?.getAttribute('aria-expanded')).toBe('true');

        const container = document.getElementById(titleBar?.getAttribute('aria-controls') ?? '');
        expect(container?.classList.contains('ag-group-container')).toBe(true);
        expect(container?.querySelector('.ag-filter-toolpanel-instance')).not.toBeNull();

        const groupName = (el: Element | null | undefined) =>
            document.getElementById(el?.getAttribute('aria-labelledby') ?? '')?.textContent?.trim();

        // The group name comes from the title text alone, so the "Filter Active" icon never joins it.
        api.setFilterModel({ name: { filterType: 'text', type: 'contains', filter: 'A' } });
        await asyncSetTimeout(0);
        expect(panel.isActive('Person')).toBe(true);
        expect(container?.getAttribute('role')).toBe('group');
        expect(groupName(container)).toBe('Person');

        await panel.collapseGroup('Person');
        expect(titleBar?.getAttribute('aria-expanded')).toBe('false');

        // Space re-expands it on release, as button semantics promise.
        titleBar?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
        expect(titleBar?.getAttribute('aria-expanded')).toBe('false');
        titleBar?.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true }));
        expect(titleBar?.getAttribute('aria-expanded')).toBe('true');
        expect(panel.isGroupExpandedByTitle('Person')).toBe(true);
    });

    test('holding Space on a column header expands its filter once, when Space is released', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [{ field: 'name', filter: 'agTextColumnFilter' }],
            rowData: [{ name: 'Alice' }],
            sideBar: FILTERS_SIDEBAR,
        });
        await openFiltersPanel(api);
        const header = document.querySelector<HTMLElement>('.ag-filter-toolpanel-instance-header')!;
        const dispatchSpace = (type: 'keydown' | 'keyup', repeat = false) =>
            header.dispatchEvent(new KeyboardEvent(type, { key: ' ', repeat, bubbles: true, cancelable: true }));
        expect(header.getAttribute('aria-expanded')).toBe('false');

        dispatchSpace('keydown');
        dispatchSpace('keydown', true);
        dispatchSpace('keydown', true);
        expect(header.getAttribute('aria-expanded')).toBe('false');

        dispatchSpace('keyup');
        expect(header.getAttribute('aria-expanded')).toBe('true');
    });

    test('column suppressFiltersToolPanel hides the column from the panel but keeps it filterable', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                {
                    field: 'age',
                    filter: 'agNumberColumnFilter',
                    filterParams: { debounceMs: 0 },
                    suppressFiltersToolPanel: true,
                },
            ],
            rowData: [
                { name: 'Alice', age: 30 },
                { name: 'Bob', age: 40 },
            ],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        expect(panel.columnTitles()).toEqual(['Name']);
        expect(panel.serialize()).toMatchInlineSnapshot(`
                  "FILTERS TOOL PANEL
                  ▸ Name"
                `);

        // Still filterable via the API even though it is hidden from the panel.
        await api.setColumnFilterModel('age', { filterType: 'number', type: 'greaterThan', filter: 35 });
        api.onFilterChanged();
        await asyncSetTimeout(0);
        await new GridRows(api, 'suppressed column still filterable').check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:1 name:"Bob" age:40
        `);
    });

    test('group suppressFiltersToolPanel hides the whole group from the panel', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } },
                {
                    headerName: 'Numbers',
                    suppressFiltersToolPanel: true,
                    children: [{ field: 'age', filter: 'agNumberColumnFilter', filterParams: { debounceMs: 0 } }],
                },
            ],
            rowData: [{ name: 'Alice', age: 30 }],
            sideBar: FILTERS_SIDEBAR,
        });
        const panel = await openFiltersPanel(api);

        expect(panel.columnTitles()).toEqual(['Name']);
        expect(panel.serialize()).toMatchInlineSnapshot(`
                  "FILTERS TOOL PANEL
                  ▸ Name"
                `);
    });

    test('suppressFilterSearch + suppressExpandAll remove the panel header controls', async () => {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    headerName: 'Person',
                    children: [{ field: 'name', filter: 'agTextColumnFilter', filterParams: { debounceMs: 0 } }],
                },
            ],
            rowData: [{ name: 'Alice' }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'filters',
                        labelKey: 'filters',
                        labelDefault: 'Filters',
                        iconKey: 'filter',
                        toolPanel: 'agFiltersToolPanel',
                        toolPanelParams: { suppressFilterSearch: true, suppressExpandAll: true },
                    },
                ],
                defaultToolPanel: 'filters',
            },
        });
        const panel = await openFiltersPanel(api);

        expect(panel.isSearchPresent()).toBe(false);
        expect(panel.isExpandAllPresent()).toBe(false);
    });
});
