import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, LocaleModule, agTestIdFor, getGridElement, setupAgTestIds } from 'ag-grid-community';
import { ColumnsToolPanelModule, PivotModule, RowGroupingModule, RowGroupingPanelModule } from 'ag-grid-enterprise';

const COLUMN_DEFS = [
    { field: 'country', enableRowGroup: true, enablePivot: true },
    { field: 'year', enableRowGroup: true, enablePivot: true },
    { field: 'total', aggFunc: undefined },
];

const ROW_DATA = [
    { country: 'United States', year: 2008, total: 3 },
    { country: 'Russia', year: 2004, total: 2 },
];

function createGrid(gridsManager: TestGridsManager, options: Partial<GridOptions> = {}) {
    return gridsManager.createGrid('myGrid', {
        columnDefs: COLUMN_DEFS,
        rowData: ROW_DATA,
        rowGroupPanelShow: 'always',
        sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
        ...options,
    });
}

/**
 * Presentational-role conflict resolution discards `role="presentation"` from a labelled
 * element, leaving a generic element on which `aria-label` is prohibited.
 */
function expectNoPresentationalNameConflict(gridRoot: Element): void {
    const dropLists = Array.from(gridRoot.querySelectorAll<HTMLElement>('.ag-column-drop-list'));

    // Precondition: these are the elements the audit tool inspects.
    expect(dropLists.length).toBeGreaterThan(0);

    const offenders = dropLists
        .filter((el) => el.getAttribute('role') === 'presentation' && el.getAttribute('aria-label') != null)
        .map((el) => `${el.className} [aria-label="${el.getAttribute('aria-label')}"]`);

    expect(offenders).toEqual([]);
}

function getDropAreaTestIds(gridRoot: Element): (string | null)[] {
    return Array.from(gridRoot.querySelectorAll<HTMLElement>('.ag-column-drop')).map((el) =>
        el.getAttribute('data-testid')
    );
}

/**
 * The drop area's `data-testid` names the zone, so an unlabelled empty zone must still get a named
 * test id — otherwise every docs e2e spec targeting an empty zone silently changes test id.
 */
async function expectEmptyZonesKeepTheirTestIdName(gridRoot: Element): Promise<void> {
    await waitFor(() => {
        expect(getDropAreaTestIds(gridRoot)).toContain(agTestIdFor.columnDropArea('toolbar', 'Row Groups'));
    });

    const testIds = getDropAreaTestIds(gridRoot);

    expect(testIds).toContain(agTestIdFor.columnDropArea('panel', 'Row Groups'));
    expect(testIds).toContain(agTestIdFor.columnDropArea('panel', 'Column Labels'));
    expect(testIds).toContain(agTestIdFor.columnDropArea('toolbar', 'Values'));
}

function chipLabels(api: GridApi, zoneClass: string, orientation: 'vertical' | 'horizontal' = 'vertical'): string[] {
    return Array.from(
        getGridElement(api)!.querySelectorAll<HTMLElement>(
            `.ag-column-drop-${orientation}.${zoneClass} .ag-column-drop-cell`
        ),
        (chip) => chip.getAttribute('aria-label')!
    );
}

const ARIA_SUFFIX = 'Press ENTER to sort, press ALT+DOWN to open menu, press DELETE to remove';

describe('Column drop zone aria', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ColumnsToolPanelModule,
            PivotModule,
            RowGroupingModule,
            RowGroupingPanelModule,
        ],
    });

    beforeAll(() => {
        setupAgTestIds();
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    // Covers TC1 (Row Groups / Values, header panel + Columns tool panel) and TC2
    // (Pivot / Column Labels) — all of those zones are empty in this default state.
    test('empty drop zones do not combine role="presentation" with aria-label', async () => {
        const api = createGrid(gridsManager);
        await asyncSetTimeout(0);

        const gridRoot = getGridElement(api)!;
        expectNoPresentationalNameConflict(gridRoot);
        await expectEmptyZonesKeepTheirTestIdName(gridRoot);
    });

    test('a populated drop zone is a labelled listbox', async () => {
        const api = createGrid(gridsManager);
        api.setRowGroupColumns(['country']);
        await asyncSetTimeout(0);

        const populated = Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-column-drop-list')).filter(
            (el) => el.querySelector('.ag-column-drop-cell') != null
        );

        expect(populated.length).toBeGreaterThan(0);
        for (const el of populated) {
            expect(el.getAttribute('role')).toBe('listbox');
            expect(el.getAttribute('aria-label')).toBe('Row Groups');
        }
    });

    describe('chip instructions', () => {
        const rowGroupOptions: Partial<GridOptions> = {
            columnDefs: [
                { field: 'country', rowGroup: true, enableRowGroup: true },
                { field: 'year', enableRowGroup: true, enablePivot: true },
                { field: 'total', aggFunc: 'sum', enableValue: true },
            ],
        };

        test('a sortable, removable row group announces sort, menu and delete, with its direction once sorted', async () => {
            const api = createGrid(gridsManager, rowGroupOptions);
            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-rowgroup')).toEqual([`Country. ${ARIA_SUFFIX}`])
            );
            expect(chipLabels(api, 'ag-column-drop-rowgroup', 'horizontal')).toEqual([`Country. ${ARIA_SUFFIX}`]);

            api.applyColumnState({ state: [{ colId: 'country', sort: 'asc' }] });

            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-rowgroup')).toEqual([`Country, ascending. ${ARIA_SUFFIX}`])
            );
        });

        test('a read-only chip drops the delete instruction', async () => {
            const api = createGrid(gridsManager, { ...rowGroupOptions, functionsReadOnly: true });

            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-rowgroup')).toEqual([
                    'Country. Press ENTER to sort, press ALT+DOWN to open menu',
                ])
            );
        });

        test('rowGroupPanelSuppressSort drops the sort instruction', async () => {
            const api = createGrid(gridsManager, { ...rowGroupOptions, rowGroupPanelSuppressSort: true });

            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-rowgroup')).toEqual([
                    'Country. Press ALT+DOWN to open menu, press DELETE to remove',
                ])
            );
        });

        test('a Values chip outside pivot mode announces the aggregation and the sort instruction', async () => {
            const api = createGrid(gridsManager, rowGroupOptions);

            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-aggregation')).toEqual([`sum(Total). ${ARIA_SUFFIX}`])
            );
        });

        test('a Values chip in pivot mode has no sort instruction or direction', async () => {
            const api = createGrid(gridsManager, { ...rowGroupOptions, pivotMode: true });
            api.applyColumnState({ state: [{ colId: 'total', sort: 'desc' }] });

            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-aggregation')).toEqual([
                    'sum(Total). Press ALT+DOWN to open menu, press DELETE to remove',
                ])
            );
        });

        test('a Column Labels chip announces its pivot sort direction', async () => {
            const api = createGrid(gridsManager, {
                columnDefs: [
                    { field: 'country', rowGroup: true, enableRowGroup: true },
                    { field: 'year', pivot: true, pivotSort: 'desc', enablePivot: true },
                    { field: 'total', aggFunc: 'sum' },
                ],
                pivotMode: true,
            });

            await waitFor(() =>
                expect(chipLabels(api, 'ag-column-drop-pivot')).toEqual([`Year, descending. ${ARIA_SUFFIX}`])
            );
        });
    });
});

describe('Values pill accessible name contains its visible text (WCAG 2.5.3 Label in Name)', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            ColumnsToolPanelModule,
            LocaleModule,
            PivotModule,
            RowGroupingModule,
            RowGroupingPanelModule,
        ],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const normalise = (text: string) =>
        text
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();

    function createValuesGrid(options: Partial<GridOptions> = {}) {
        return gridsManager.createGrid('myGrid', {
            columnDefs: [
                { field: 'country', rowGroup: true, enableRowGroup: true },
                { field: 'gold', enableValue: true, aggFunc: 'sum' },
            ],
            rowData: [{ country: 'Russia', gold: 2 }],
            rowGroupPanelShow: 'always',
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
            ...options,
        });
    }

    function getValuePills(api: ReturnType<typeof createValuesGrid>): { text: string; label: string }[] {
        const pills = getGridElement(api)!.querySelectorAll<HTMLElement>(
            '.ag-column-drop-aggregation .ag-column-drop-cell'
        );
        return Array.from(pills).map((pill) => ({
            text: pill.querySelector('.ag-column-drop-cell-text')!.textContent!,
            label: pill.getAttribute('aria-label')!,
        }));
    }

    async function expectValuePillsNamedByVisibleText(api: ReturnType<typeof createValuesGrid>, visibleText: string) {
        await waitFor(() => {
            const texts = getValuePills(api).map(({ text }) => text);
            expect(texts.length).toBeGreaterThan(0);
            expect(new Set(texts)).toEqual(new Set([visibleText]));
        });

        for (const { text, label } of getValuePills(api)) {
            const visibleWords = normalise(text);
            expect(normalise(label).slice(0, visibleWords.length)).toBe(visibleWords);
        }
    }

    test('default configuration: the aria-label starts with the visible text', async () => {
        const api = createValuesGrid();

        await expectValuePillsNamedByVisibleText(api, 'sum(Gold)');
        expect(getValuePills(api)[0].label).toBe(`sum(Gold). ${ARIA_SUFFIX}`);
    });

    test('localised pill text: the accessible name starts with the localised visible text', async () => {
        const api = createValuesGrid({ localeText: { sum: 'Summe', aggFuncColumnName: '${column} [${aggFunc}]' } });

        await expectValuePillsNamedByVisibleText(api, 'Gold [Summe]');
    });

    test('functionsReadOnly: the accessible name still starts with the visible text', async () => {
        const api = createValuesGrid({ functionsReadOnly: true });

        await expectValuePillsNamedByVisibleText(api, 'sum(Gold)');
        expect(getValuePills(api)[0].label).toBe('sum(Gold). Press ENTER to sort, press ALT+DOWN to open menu');
    });

    test('the accessible name follows an aggregation change', async () => {
        const api = createValuesGrid();
        await expectValuePillsNamedByVisibleText(api, 'sum(Gold)');

        api.setColumnAggFunc('gold', 'avg');

        await expectValuePillsNamedByVisibleText(api, 'avg(Gold)');
    });

    test('a function aggFunc: the accessible name starts with the visible text', async () => {
        const api = createValuesGrid({
            columnDefs: [
                { field: 'country', rowGroup: true, enableRowGroup: true },
                { field: 'gold', enableValue: true, aggFunc: (params) => params.values.length },
            ],
        });

        await expectValuePillsNamedByVisibleText(api, 'agg(Gold)');
    });
});
