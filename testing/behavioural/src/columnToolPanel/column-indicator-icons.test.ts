import { fireEvent, waitFor } from '@testing-library/dom';
import { TestGridsManager, getVisibleTooltips } from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations, getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule, ColumnsToolPanelModule, RowGroupingModule, ShowValuesAsModule } from 'ag-grid-enterprise';

/**
 * The Columns Tool Panel list and every column chip mirror the header's column-type indicators: ƒx before the
 * column name for calculated columns, Show Values As after it whenever the header shows it.
 */
describe('column indicator icons in the Columns Tool Panel and chips', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });
    const noTooltipGridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnsToolPanelModule, RowGroupingModule, ShowValuesAsModule],
    });

    afterEach(() => {
        gridMgr.reset();
        noTooltipGridMgr.reset();
    });

    const rowData = [
        { country: 'Ireland', year: 2000, gold: 1, silver: 2 },
        { country: 'France', year: 2004, gold: 3, silver: 4 },
    ];

    function createGrid(columnDefs: ColDef[], options: GridOptions = {}): GridApi {
        return gridMgr.createGrid('column-indicator-icons', {
            columnDefs,
            rowData,
            calculatedColumns: true,
            sideBar: 'columns',
            rowGroupPanelShow: 'always',
            pivotPanelShow: 'always',
            ...options,
        });
    }

    /** jsdom gives the virtual list no height, so the viewport needs one before it renders any row. */
    function renderVirtualList(root: ParentNode): void {
        const viewport = root.querySelector('.ag-column-select-virtual-list-viewport') as HTMLElement;
        Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));
    }

    function listItem(api: GridApi, name: string): HTMLElement {
        const root = getGridElement(api)!;
        renderVirtualList(root);
        const labels = Array.from(root.querySelectorAll<HTMLElement>('.ag-column-select-column-label'));
        const label = labels.find((el) => el.textContent === name);
        expect(label).toBeDefined();
        return label!.closest<HTMLElement>('.ag-column-select-column')!;
    }

    function chipIn(api: GridApi, zone: 'header' | 'toolPanel', text: string): HTMLElement {
        const container = zone === 'header' ? '.ag-column-drop-wrapper' : '.ag-column-panel';
        const chip = Array.from(
            getGridElement(api)!.querySelectorAll<HTMLElement>(`${container} .ag-column-drop-cell`)
        ).find((el) => el.querySelector('.ag-column-drop-cell-text')?.textContent === text);
        expect(chip).toBeDefined();
        return chip!;
    }

    function nameEl(host: HTMLElement): HTMLElement {
        return host.querySelector<HTMLElement>('.ag-column-select-column-label, .ag-column-drop-cell-text')!;
    }

    function calcIcon(host: HTMLElement): HTMLElement | null {
        return visibleIcon(host, 'ag-calculated-column-icon');
    }

    function duplicateIcon(host: HTMLElement): HTMLElement | null {
        return visibleIcon(host, 'ag-duplicate-column-icon');
    }

    function showValuesAsIcon(host: HTMLElement): HTMLElement | null {
        return visibleIcon(host, 'ag-show-values-as-icon');
    }

    function visibleIcon(host: HTMLElement, cls: string): HTMLElement | null {
        const icon = host.querySelector<HTMLElement>(`.${cls}`);
        return icon && !icon.classList.contains('ag-hidden') ? icon : null;
    }

    function expectCalcIconBeforeName(host: HTMLElement): void {
        const icon = calcIcon(host);
        expect(icon).not.toBeNull();
        expect(icon!.nextElementSibling?.contains(nameEl(host))).toBe(true);
    }

    function expectShowValuesAsIconAfterName(host: HTMLElement, dormant = false): void {
        const icon = showValuesAsIcon(host);
        expect(icon).not.toBeNull();
        expect(icon!.classList.contains('ag-show-values-as-dormant')).toBe(dormant);
        expect(icon!.previousElementSibling).toBe(nameEl(host));
    }

    const calcDef: ColDef = { colId: 'profit', headerName: 'Profit', calculatedExpression: '[gold] * 2' };

    test('calculated column shows ƒx before its name in the list; standard columns show no icon', async () => {
        const api = createGrid([{ field: 'country' }, { field: 'gold' }, calcDef]);

        await waitFor(() => expectCalcIconBeforeName(listItem(api, 'Profit')));
        expect(calcIcon(listItem(api, 'Country'))).toBeNull();
    });

    test('calculated column chip shows ƒx before its name in Row Groups (tool panel + header) and Values', async () => {
        const api = createGrid([
            { field: 'country' },
            { ...calcDef, colId: 'profitGroup', headerName: 'Profit Group', rowGroup: true },
            { ...calcDef, aggFunc: 'sum' },
        ]);

        await waitFor(() => {
            expectCalcIconBeforeName(chipIn(api, 'header', 'Profit Group'));
            expectCalcIconBeforeName(chipIn(api, 'toolPanel', 'Profit Group'));
            expectCalcIconBeforeName(chipIn(api, 'toolPanel', 'sum(Profit)'));
        });
    });

    test('pivot mode: ƒx shows in Column Labels chips (tool panel + header)', async () => {
        const api = createGrid(
            [
                { field: 'country', rowGroup: true },
                { ...calcDef, colId: 'profitPivot', headerName: 'Profit Pivot', pivot: true },
                { ...calcDef, aggFunc: 'sum' },
            ],
            { pivotMode: true }
        );

        await waitFor(() => {
            expectCalcIconBeforeName(chipIn(api, 'header', 'Profit Pivot'));
            expectCalcIconBeforeName(chipIn(api, 'toolPanel', 'Profit Pivot'));
        });
        expect(calcIcon(chipIn(api, 'header', 'Country'))).toBeNull();
    });

    test('a duplicate shows the duplicate icon before its name in the list and chips; a created calculated column shows only ƒx', async () => {
        const api = createGrid([{ field: 'country' }, { field: 'gold', enableDuplicate: true }, calcDef], {
            initialState: {
                userColumns: [
                    { colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' },
                    {
                        colId: 'calculated_1',
                        created: true,
                        properties: [
                            { property: 'calculatedExpression', value: '[gold] * 2' },
                            { property: 'headerName', value: 'Profit Copy' },
                        ],
                    },
                ],
            },
        });
        api.applyColumnState({ state: [{ colId: 'duplicate_1', rowGroup: true }] });
        const iconBeforeName = (host: HTMLElement) => {
            const icon = duplicateIcon(host);
            return icon === null ? null : icon.nextElementSibling?.contains(nameEl(host)) === true;
        };

        await waitFor(() => expectCalcIconBeforeName(listItem(api, 'Profit Copy')));
        listItem(api, 'Gold');
        const goldItems = Array.from(
            getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-column-select-column')
        ).filter((el) => nameEl(el).textContent === 'Gold');
        expect({
            gold: goldItems.map(iconBeforeName),
            chip: iconBeforeName(chipIn(api, 'header', 'Gold')),
            calculatedCopy: iconBeforeName(listItem(api, 'Profit Copy')),
            country: iconBeforeName(listItem(api, 'Country')),
        }).toEqual({ gold: [null, true], chip: true, calculatedCopy: null, country: null });
    });

    test('Show Values As icon shows after the name in the list and Values chip, and not when the header hides it', async () => {
        const api = createGrid([
            { field: 'country' },
            { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' },
            {
                field: 'silver',
                aggFunc: 'sum',
                showValuesAs: 'percentOfGrandTotal',
                showValuesAsDef: { suppressHeaderIndicator: true },
            },
        ]);

        await waitFor(() => {
            expectShowValuesAsIconAfterName(listItem(api, 'Gold'));
            expectShowValuesAsIconAfterName(chipIn(api, 'toolPanel', 'sum(Gold)'));
        });
        expect(showValuesAsIcon(listItem(api, 'Silver'))).toBeNull();
        expect(showValuesAsIcon(chipIn(api, 'toolPanel', 'sum(Silver)'))).toBeNull();
        expect(showValuesAsIcon(listItem(api, 'Country'))).toBeNull();
    });

    test('Show Values As icon follows mode and dormant changes on the same list item and chip', async () => {
        const api = createGrid([
            { field: 'country', enableRowGroup: true },
            { field: 'gold', aggFunc: 'sum' },
        ]);

        let item!: HTMLElement;
        let chip!: HTMLElement;
        await waitFor(() => {
            item = listItem(api, 'Gold');
            chip = chipIn(api, 'toolPanel', 'sum(Gold)');
        });
        expect(showValuesAsIcon(item)).toBeNull();
        expect(showValuesAsIcon(chip)).toBeNull();

        api.applyColumnState({ state: [{ colId: 'gold', showValuesAs: 'percentOfGrandTotal' }] });
        expect(listItem(api, 'Gold')).toBe(item);
        expect(chipIn(api, 'toolPanel', 'sum(Gold)')).toBe(chip);
        expectShowValuesAsIconAfterName(item);
        expectShowValuesAsIconAfterName(chip);

        // Parent-row total has no hierarchy on a flat grid, so the mode is dormant until a row group is added.
        api.applyColumnState({ state: [{ colId: 'gold', showValuesAs: 'percentOfParentRowTotal' }] });
        expectShowValuesAsIconAfterName(item, true);
        expectShowValuesAsIconAfterName(chip, true);

        api.applyColumnState({ state: [{ colId: 'gold', showValuesAs: null }] });
        expect(showValuesAsIcon(item)).toBeNull();
        expect(showValuesAsIcon(chip)).toBeNull();
    });

    test('clicking an indicator icon in a list item toggles the column, like clicking its name', async () => {
        const api = createGrid([
            { field: 'country' },
            calcDef,
            { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' },
        ]);

        await waitFor(() => expectShowValuesAsIconAfterName(listItem(api, 'Gold')));
        calcIcon(listItem(api, 'Profit'))!.click();
        showValuesAsIcon(listItem(api, 'Gold'))!.click();

        await waitFor(() => {
            expect(api.getColumn('profit')!.isVisible()).toBe(false);
            expect(api.getColumn('gold')!.isVisible()).toBe(false);
        });
        expect(api.getColumn('country')!.isVisible()).toBe(true);
    });

    test('ƒx follows a colDef change on the same column', async () => {
        const api = createGrid([{ field: 'country' }, { colId: 'profit', headerName: 'Profit', field: 'gold' }]);

        let item!: HTMLElement;
        await waitFor(() => {
            item = listItem(api, 'Profit');
        });
        expect(calcIcon(item)).toBeNull();

        api.setGridOption('columnDefs', [{ field: 'country' }, calcDef]);
        await waitFor(() => expectCalcIconBeforeName(listItem(api, 'Profit')));

        api.setGridOption('columnDefs', [
            { field: 'country' },
            { colId: 'profit', headerName: 'Profit', field: 'gold' },
        ]);
        await waitFor(() => expect(calcIcon(listItem(api, 'Profit'))).toBeNull());
    });

    test('ƒx follows the calculatedColumns grid option', async () => {
        const api = createGrid([{ field: 'country' }, { ...calcDef, aggFunc: 'sum' }]);

        await waitFor(() => expectCalcIconBeforeName(chipIn(api, 'toolPanel', 'sum(Profit)')));

        // Turning the option off leaves `calculatedExpression` on the colDef, which warns.
        enableDevValidations({ suppress: [319] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        api.setGridOption('calculatedColumns', false);
        await waitFor(() => {
            expect(calcIcon(listItem(api, 'Profit'))).toBeNull();
            expect(calcIcon(chipIn(api, 'toolPanel', 'sum(Profit)'))).toBeNull();
        });
        expect(warnSpy.mock.calls.map((args) => args.join(' '))).toEqual([
            expect.stringContaining(
                'warning #319 `colDef.calculatedExpression` requires `gridOptions.calculatedColumns`'
            ),
        ]);
    });

    const tooltipColDefs: ColDef[] = [
        { field: 'country' },
        { field: 'gold' },
        { ...calcDef, aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' },
    ];

    function headerIcon(api: GridApi, colId: string, cls: string): HTMLElement {
        return getGridElement(api)!.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"] .${cls}`)!;
    }

    test('ƒx shows the formula and Show Values As its mode as tooltips, in the list, chips and header', async () => {
        const api = createGrid(tooltipColDefs, { tooltipShowDelay: 0, tooltipSwitchShowDelay: 0 });

        await waitFor(() => expectShowValuesAsIconAfterName(chipIn(api, 'toolPanel', 'sum(Profit)')));
        const cases: [HTMLElement, string][] = [
            [calcIcon(listItem(api, 'Profit'))!, 'Expression: [Gold] * 2'],
            [showValuesAsIcon(chipIn(api, 'toolPanel', 'sum(Profit)'))!, 'Grand Total'],
            [headerIcon(api, 'profit', 'ag-calculated-column-icon'), 'Expression: [Gold] * 2'],
            [headerIcon(api, 'profit', 'ag-show-values-as-icon'), 'Grand Total'],
        ];
        for (const [icon, text] of cases) {
            fireEvent.mouseEnter(icon);
            await waitFor(() => {
                const tooltips = getVisibleTooltips();
                expect(tooltips).toHaveLength(1);
                expect(tooltips[0].textContent).toContain(text);
            });
            fireEvent.mouseLeave(icon);
        }
    });

    test('indicator tooltips give tooltip callbacks their own location and the column', async () => {
        const tooltipInteraction = vi.fn(() => false);
        const api = createGrid(tooltipColDefs, { tooltipShowDelay: 0, tooltipSwitchShowDelay: 0, tooltipInteraction });

        await waitFor(() => expectShowValuesAsIconAfterName(chipIn(api, 'toolPanel', 'sum(Profit)')));
        const cases: [HTMLElement, string][] = [
            [headerIcon(api, 'profit', 'ag-calculated-column-icon'), 'calculatedColumnIndicator'],
            [showValuesAsIcon(chipIn(api, 'toolPanel', 'sum(Profit)'))!, 'showValuesAsIndicator'],
        ];
        for (const [icon, location] of cases) {
            fireEvent.mouseEnter(icon);
            await waitFor(() =>
                expect(tooltipInteraction).toHaveBeenCalledWith(
                    expect.objectContaining({ location, column: api.getColumn('profit') })
                )
            );
            fireEvent.mouseLeave(icon);
        }
    });

    test('a duplicate shows the column it copies as a tooltip, in the list and header, following renames', async () => {
        const api = createGrid([{ field: 'country' }, { field: 'gold', enableDuplicate: true }], {
            enableBrowserTooltips: true,
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
        });
        const expectTitles = (text: string) => {
            listItem(api, 'Gold');
            const listIcons = Array.from(
                getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-column-select-column .ag-duplicate-column-icon')
            );
            expect(headerIcon(api, 'duplicate_1', 'ag-duplicate-column-icon').title).toBe(text);
            expect(listIcons.map((icon) => icon.title)).toEqual([text]);
        };

        await waitFor(() => expectTitles('Duplicate of Gold'));
        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });
        await waitFor(() => expectTitles('Duplicate of Medals'));
    });

    test('the duplicate tooltip gives tooltip callbacks their own location and the column', async () => {
        const tooltipInteraction = vi.fn(() => false);
        const api = createGrid([{ field: 'country' }, { field: 'gold', enableDuplicate: true }], {
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            tooltipInteraction,
            initialState: {
                userColumns: [{ colId: 'duplicate_1', type: 'duplicate', created: true, sourceColId: 'gold' }],
            },
        });

        const icon = headerIcon(api, 'duplicate_1', 'ag-duplicate-column-icon');
        fireEvent.mouseEnter(icon);
        await waitFor(() =>
            expect(tooltipInteraction).toHaveBeenCalledWith(
                expect.objectContaining({ location: 'duplicateColumnIndicator', column: api.getColumn('duplicate_1') })
            )
        );
    });

    test('browser formula tooltips follow renames of the columns they reference', async () => {
        const api = createGrid(tooltipColDefs, { enableBrowserTooltips: true });
        const expectTitles = (text: string) => {
            expect(calcIcon(listItem(api, 'Profit'))!.title).toBe(text);
            expect(headerIcon(api, 'profit', 'ag-calculated-column-icon').title).toBe(text);
        };

        await waitFor(() => expectTitles('Expression: [Gold] * 2'));
        api.setGridOption('columnDefs', [tooltipColDefs[0], { field: 'gold', headerName: 'Au' }, tooltipColDefs[2]]);
        await waitFor(() => expectTitles('Expression: [Au] * 2'));
        api.applyColumnState({ state: [{ colId: 'gold', headerName: 'Medals' }] });
        await waitFor(() => expectTitles('Expression: [Medals] * 2'));
    });

    // Calculated columns depend on the tooltip module, so only Show Values As can run without it.
    test('without the tooltip module, Show Values As shows its mode as the browser title', async () => {
        const api = noTooltipGridMgr.createGrid('column-indicator-icons', {
            columnDefs: [{ field: 'country' }, { field: 'gold', aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' }],
            rowData,
            sideBar: 'columns',
        });

        await waitFor(() => expect(showValuesAsIcon(listItem(api, 'Gold'))?.title).toContain('Grand Total'));
        expect(headerIcon(api, 'gold', 'ag-show-values-as-icon').title).toContain('Grand Total');
    });

    test('icons replaced through the icons grid option are used in the list and chips', async () => {
        const api = createGrid(
            [{ field: 'country' }, { ...calcDef, aggFunc: 'sum', showValuesAs: 'percentOfGrandTotal' }],
            {
                icons: {
                    calculatedColumnsHeader: '<span class="custom-fx"></span>',
                    showValuesAs: '<span class="custom-sva"></span>',
                },
            }
        );

        await waitFor(() => {
            const item = listItem(api, 'Profit');
            const chip = chipIn(api, 'toolPanel', 'sum(Profit)');
            for (const host of [item, chip]) {
                expect(host.querySelector('.ag-calculated-column-icon .custom-fx')).not.toBeNull();
                expect(host.querySelector('.ag-show-values-as-icon .custom-sva')).not.toBeNull();
            }
        });
    });
});
