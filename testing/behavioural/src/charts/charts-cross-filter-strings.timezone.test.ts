import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, asyncSetTimeout, canvasPolyfill } from 'ag-test-utils';
import { it } from 'vitest';

import type { ColDef, CrossFilterChartType, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { IntegratedChartsModule, RowGroupingModule, SetFilterModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

describeInTimezones('date lock-in: cross-filter chart of date strings', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            AllCommunityModule,
            ClientSideRowModelModule,
            RowGroupingModule,
            SetFilterModule,
            IntegratedChartsModule.with(AgChartsEnterpriseModule),
        ],
    });

    beforeAll(async () => {
        setupAgTestIds();
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => gridsManager.reset());

    async function crossFilterChart(colDef: ColDef, values: string[], chartType: CrossFilterChartType) {
        const api: GridApi = await gridsManager.createGridAndWait('chart', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', ...colDef }, { field: 'gold' }],
            rowData: values.map((when, index) => ({ when, gold: index + 1 })),
        });
        const ref = api.createCrossFilterChart({
            cellRange: { columns: ['when', 'gold'] },
            chartType,
            aggFunc: 'sum',
        })!;
        await ref.chart.waitForUpdate();
        const options = ref.chart.getOptions() as any;
        const clickFirstPoint = () =>
            options.series[0].listeners.seriesNodeClick({ xKey: 'when', datum: options.data[0], event: {} });
        return {
            api,
            clickFirstPoint,
            xAxis: options.axes?.x?.type,
            when: options.data.map((datum: any) => datum.when),
        };
    }

    function displayedRowCount(api: GridApi): number {
        let count = 0;
        api.forEachNodeAfterFilter(() => count++);
        return count;
    }

    const dateTimeStrings = () => [DATE_STRINGS.dateOnly, DATE_STRINGS.noOffset, DATE_STRINGS.spaceSeparator];

    test('dateString, column chart: filters on the raw string', async () => {
        const { api, clickFirstPoint, xAxis } = await crossFilterChart(
            { cellDataType: 'dateString' },
            ['2020-10-10', '2020-10-11'],
            'column'
        );
        clickFirstPoint();
        await asyncSetTimeout(0);

        expect(xAxis).toBe('category');
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });

    // AG-19879
    it.fails('dateString with chartDataType time, line chart: clicking a point filters on the date', async () => {
        const { api, clickFirstPoint, xAxis } = await crossFilterChart(
            { cellDataType: 'dateString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11'],
            'line'
        );

        expect(xAxis).toBe('time');
        clickFirstPoint();
        await asyncSetTimeout(0);
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateString with chartDataType time, column chart: filters on the local date', async () => {
        const { api, clickFirstPoint, when } = await crossFilterChart(
            { cellDataType: 'dateString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11'],
            'column'
        );
        clickFirstPoint();
        await asyncSetTimeout(0);

        expect(when).toEqual([local(2020, 10, 10), local(2020, 10, 11)]);
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateTimeString, line chart: filters on the raw string', async () => {
        const { api, clickFirstPoint, xAxis } = await crossFilterChart(
            { cellDataType: 'dateTimeString' },
            dateTimeStrings(),
            'line'
        );
        clickFirstPoint();
        await asyncSetTimeout(0);

        expect(xAxis).toBe('category');
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });

    // AG-19879
    it.fails('dateTimeString with chartDataType time, column chart: selects the clicked date', async () => {
        const { api, clickFirstPoint, when } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            dateTimeStrings(),
            'column'
        );
        clickFirstPoint();
        await asyncSetTimeout(0);

        expect(when).toEqual([local(2020, 10, 10), local(2020, 10, 10, 23, 30), local(2020, 10, 10, 23, 30)]);
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });
});
