import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';
import { it } from 'vitest';

import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule, RowGroupingModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

describeInTimezones('date lock-in: range chart of date row groups', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            AllCommunityModule,
            ClientSideRowModelModule,
            CellSelectionModule,
            RowGroupingModule,
            IntegratedChartsModule.with(AgChartsEnterpriseModule),
        ],
    });

    beforeAll(async () => {
        setupAgTestIds();
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => gridsManager.reset());

    /** Groups by `when`, charts the group column against `gold` and returns the x axis type and each group's label. */
    async function groupedChart(cellDataType: string, values: unknown[]) {
        const api = await gridsManager.createGridAndWait('chart', {
            columnDefs: [
                { field: 'when', cellDataType, rowGroup: true, hide: true },
                { field: 'gold', aggFunc: 'sum' },
            ],
            groupDefaultExpanded: -1,
            rowData: values.map((when, index) => ({ when, gold: index + 1 })),
            cellSelection: true,
        });
        const groupColId = 'ag-Grid-AutoColumn';
        const ref = api.createRangeChart({
            cellRange: { rowStartIndex: 0, rowEndIndex: 3, columns: [groupColId, 'gold'] },
            chartType: 'groupedColumn',
        })!;
        await ref.chart.waitForUpdate();
        const options = ref.chart.getOptions() as any;
        return {
            xAxis: options.axes?.x?.type,
            labels: options.data.map((datum: any) => datum[groupColId].value),
        };
    }

    // AG-19880
    it.fails.each(['date', 'dateTime'])('%s groups: labels match the group cell text', async (type) => {
        const { xAxis, labels } = await groupedChart(type, [local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);

        expect(xAxis).toBe('grouped-category');
        expect(labels).toEqual([
            [type === 'date' ? '2020-10-10' : '2020-10-10T23:30:00', ' '],
            [type === 'date' ? '2020-10-11' : '2020-10-11T00:00:00', ' '],
        ]);
    });

    test('a date average column is a category, not a series of milliseconds', async () => {
        const api = await gridsManager.createGridAndWait('chart', {
            columnDefs: [
                { field: 'g', rowGroup: true, hide: true },
                { field: 'when', cellDataType: 'date', aggFunc: 'avg' },
                { field: 'gold', aggFunc: 'sum' },
            ],
            rowData: [
                { g: 'a', when: local(2020, 10, 9), gold: 1 },
                { g: 'b', when: local(2020, 10, 11), gold: 2 },
            ],
            cellSelection: true,
        });
        const ref = api.createRangeChart({
            cellRange: { rowStartIndex: 0, rowEndIndex: 1, columns: ['when', 'gold'] },
            chartType: 'groupedColumn',
        })!;
        await ref.chart.waitForUpdate();

        const series = (ref.chart.getOptions() as any).series;
        expect(series.map((s: any) => s.yKey)).toEqual(['gold']);
    });

    test('dateString groups: labels are the raw strings', async () => {
        const { xAxis, labels } = await groupedChart('dateString', ['2020-10-10', '2020-10-11']);

        expect(xAxis).toBe('grouped-category');
        expect(labels).toEqual([
            ['2020-10-10', ' '],
            ['2020-10-11', ' '],
        ]);
    });

    test('dateTimeString groups: labels are the raw strings', async () => {
        const { xAxis, labels } = await groupedChart('dateTimeString', [DATE_STRINGS.dateOnly, DATE_STRINGS.noOffset]);

        expect(xAxis).toBe('grouped-category');
        expect(labels).toEqual([
            ['2020-10-10', ' '],
            ['2020-10-10T23:30:00', ' '],
        ]);
    });
});
