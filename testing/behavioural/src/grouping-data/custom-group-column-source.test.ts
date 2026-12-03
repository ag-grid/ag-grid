import { TestGridsManager, clickMenuOption } from 'ag-test-utils';
import { test } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule } from 'ag-grid-community';
import { ColumnMenuModule, RowGroupingModule } from 'ag-grid-enterprise';

// `showRowGroup` names the grouped column by its colId, else by its field, as other column keys resolve
describe('custom group column naming its grouped column', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ColumnApiModule, ColumnMenuModule, RowGroupingModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const rowData = [
        { id: '1', country: 'Spain', nation: 'ES', year: 2000, gold: 1 },
        { id: '2', country: 'Italy', nation: 'IT', year: 2001, gold: 2 },
        { id: '3', country: 'Spain', nation: 'ES', year: 2001, gold: 4 },
    ];

    const groupCol = (showRowGroup: string): ColDef => ({
        colId: 'g',
        showRowGroup,
        cellRenderer: 'agGroupCellRenderer',
    });

    const countryCol: ColDef = { colId: 'cc', field: 'country', rowGroup: true, hide: true };

    const createGrid = (options: GridOptions): GridApi =>
        gridsManager.createGrid('myGrid', {
            groupDisplayType: 'custom',
            groupDefaultExpanded: -1,
            animateRows: false,
            rowData,
            getRowId: (params) => params.data.id,
            ...options,
        });

    /** Each displayed row as its id and the group column's formatted value. */
    const displayed = (api: GridApi): string[] => {
        const rows: string[] = [];
        for (let i = 0, count = api.getDisplayedRowCount(); i < count; ++i) {
            const rowNode = api.getDisplayedRowAtIndex(i)!;
            const value = api.getCellValue({ rowNode, colKey: 'g', useFormatter: true });
            rows.push(`${rowNode.id} ${value ?? ''}`.trim());
        }
        return rows;
    };

    test.skip('a group column naming the grouped column by field shows, totals and sorts its groups', () => {
        const api = createGrid({
            columnDefs: [groupCol('country'), countryCol, { field: 'gold', aggFunc: 'sum' }],
            groupTotalRow: 'bottom',
        });

        expect(displayed(api)).toEqual([
            'row-group-cc-Spain Spain',
            '1',
            '3',
            'rowGroupFooter_row-group-cc-Spain Total Spain',
            'row-group-cc-Italy Italy',
            '2',
            'rowGroupFooter_row-group-cc-Italy Total Italy',
        ]);

        api.applyColumnState({ state: [{ colId: 'g', sort: 'asc' }] });

        expect(displayed(api)).toEqual([
            'row-group-cc-Italy Italy',
            '2',
            'rowGroupFooter_row-group-cc-Italy Total Italy',
            'row-group-cc-Spain Spain',
            '1',
            '3',
            'rowGroupFooter_row-group-cc-Spain Total Spain',
        ]);
    });

    test.skip('a group column naming the grouped column by field shows the opened group on its leaf rows', () => {
        const api = createGrid({
            columnDefs: [groupCol('country'), countryCol, { field: 'year' }],
            showOpenedGroup: true,
        });

        expect(displayed(api)).toEqual([
            'row-group-cc-Spain Spain',
            '1 Spain',
            '3 Spain',
            'row-group-cc-Italy Italy',
            '2 Italy',
        ]);
    });

    test.each([
        { option: 'showOpenedGroup', groupDisplayType: 'custom' },
        { option: 'groupHideOpenParents', groupDisplayType: 'multipleColumns' },
    ] as const)(
        'a group column naming no grouped column shows no opened group on its leaf rows with $option',
        (testCase) => {
            // `country` is displayed by the other group column only: no grouped column reads it
            const api = createGrid({
                columnDefs: [groupCol('country'), { colId: 'nn', field: 'nation', rowGroup: true, hide: true }],
                groupDisplayType: testCase.groupDisplayType,
                [testCase.option]: true,
            });

            const leafValues: [string | undefined, unknown][] = [];
            api.forEachNode((rowNode) => {
                if (!rowNode.group) {
                    leafValues.push([rowNode.id, api.getCellValue({ rowNode, colKey: 'g', useFormatter: true })]);
                }
            });

            expect(leafValues).toEqual([
                ['1', null],
                ['3', null],
                ['2', null],
            ]);
        }
    );

    test('a column whose colId is the name wins over one whose field is', () => {
        const api = createGrid({
            columnDefs: [
                groupCol('country'),
                { colId: 'country', field: 'year', rowGroup: true, hide: true },
                countryCol,
            ],
        });

        expect(displayed(api)).toEqual([
            'row-group-country-2000 2000',
            'row-group-country-2000-cc-Spain',
            '1',
            'row-group-country-2001 2001',
            'row-group-country-2001-cc-Italy',
            '2',
            'row-group-country-2001-cc-Spain',
            '3',
        ]);
    });

    test.skip('the group column follows the field of the grouped column as column definitions change it', () => {
        const api = createGrid({ columnDefs: [groupCol('country'), countryCol] });

        expect(displayed(api)).toEqual(['row-group-cc-Spain Spain', '1', '3', 'row-group-cc-Italy Italy', '2']);

        // `country` names no column once cc reads `nation`
        api.setGridOption('columnDefs', [groupCol('country'), { ...countryCol, field: 'nation' }]);

        expect(displayed(api)).toEqual(['row-group-cc-ES', '1', '3', 'row-group-cc-IT', '2']);

        api.setGridOption('columnDefs', [groupCol('country'), countryCol]);

        expect(displayed(api)).toEqual(['row-group-cc-Spain Spain', '1', '3', 'row-group-cc-Italy Italy', '2']);
    });

    test("the group column's menu ungroups the column it names by field", async () => {
        const api = createGrid({ columnDefs: [groupCol('country'), countryCol] });

        api.showColumnMenu('g');
        await clickMenuOption('Un-Group by Country');

        expect(api.getRowGroupColumns()).toEqual([]);
    });
});
