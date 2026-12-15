import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { ALL_SEVERITIES, TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { ChartType, ColDef, RowGroupingDisplayType } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule, RowGroupingModule } from 'ag-grid-enterprise';

describe('a defined column holding the auto group column id', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            CellSelectionModule,
            RowGroupingModule,
            IntegratedChartsModule.with(AgChartsEnterpriseModule),
        ],
    });

    const rowData = [
        { country: 'Italy', year: 2008, gold: 3, note: 'n1' },
        { country: 'Italy', year: 2012, gold: 4, note: 'n2' },
        { country: 'USA', year: 2008, gold: 5, note: 'n3' },
    ];

    beforeAll(async () => {
        setupAgTestIds();
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
        enableDevValidations({ throwOn: ALL_SEVERITIES });
    });

    /** The data of a chart of the grouped rows by the group column, the group column's key renamed `AUTO`. */
    async function chartData(
        groupBy: string[],
        colDef: ColDef,
        chartType: ChartType,
        groupDisplayType?: RowGroupingDisplayType
    ) {
        const api = await gridsManager.createGridAndWait('grid', {
            columnDefs: [
                ...groupBy.map((field) => ({ field, rowGroup: true, hide: true })),
                { field: 'gold', aggFunc: 'sum' },
                colDef,
            ],
            rowData,
            groupDisplayType,
            groupDefaultExpanded: -1,
            cellSelection: true,
        });
        const autoColId = api
            .getAllDisplayedColumns()
            .find((col) => col.getColDef().showRowGroup)!
            .getColId();
        const chartRef = api.createRangeChart({
            cellRange: { rowStartIndex: 0, rowEndIndex: 6, columns: [autoColId, 'gold'] },
            chartType,
        })!;
        await chartRef.chart.waitForUpdate();
        const json = JSON.stringify(chartRef.chart.getOptions().data, (key, value) =>
            key === 'node' ? undefined : value
        );
        gridsManager.reset();
        return { autoColId, data: JSON.parse(json.split(JSON.stringify(autoColId)).join('"AUTO"')) };
    }

    /** Each bar's top group and value, or the treemap's top groups: expanded groups give way to their rows. */
    const summary = (data: any[]) =>
        data.map((item) => (item.AUTO ? [item.AUTO.value[0], item.gold] : item['AG-GRID-DEFAULT-LABEL-KEY']));

    test.each([
        {
            groupBy: ['country', 'year'],
            chartType: 'groupedColumn',
            charted: [
                ['Italy', 3],
                ['Italy', 4],
                ['USA', 5],
            ],
        },
        { groupBy: ['country', 'year'], chartType: 'treemap', charted: ['Italy', 'USA'] },
        {
            groupBy: ['year'],
            chartType: 'groupedColumn',
            charted: [
                ['2008', 3],
                ['2008', 5],
                ['2012', 4],
            ],
        },
    ] as const)(
        'a $chartType chart of rows grouped by $groupBy is the chart with no such column',
        async ({ groupBy, chartType, charted }) => {
            enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [273] });
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

            const expected = await chartData([...groupBy], { field: 'note' }, chartType);
            const held = await chartData([...groupBy], { colId: 'ag-Grid-AutoColumn', field: 'note' }, chartType);

            expect(warn.mock.calls.flat().join(' ')).toContain('warning #273');
            expect(held.autoColId).toBe('ag-Grid-AutoColumn_1');
            expect(summary(expected.data)).toEqual(charted);
            expect(held.data).toEqual(expected.data);
        }
    );

    test.each([
        {
            chartType: 'groupedColumn',
            charted: [
                ['Italy', 3],
                ['Italy', 4],
                ['USA', 5],
            ],
        },
        { chartType: 'treemap', charted: ['Italy', 'USA'] },
    ] as const)('a custom group column holding the id groups a $chartType chart', async ({ chartType, charted }) => {
        const groupColDef = { colId: 'ag-Grid-AutoColumn', showRowGroup: true, cellRenderer: 'agGroupCellRenderer' };
        const data = (await chartData(['country', 'year'], groupColDef, chartType, 'custom')).data;

        expect(summary(data)).toEqual(charted);
    });

    test('a multipleColumns group column does not group a treemap', async () => {
        const { autoColId, data } = await chartData(['country'], { field: 'note' }, 'treemap', 'multipleColumns');

        expect(autoColId).toBe('ag-Grid-AutoColumn-country');
        expect(data.some((item: object) => 'children' in item)).toBe(false);
    });
});
