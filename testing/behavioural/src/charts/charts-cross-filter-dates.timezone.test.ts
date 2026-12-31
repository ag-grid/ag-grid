import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, asyncSetTimeout, canvasPolyfill } from 'ag-test-utils';

import type { ColDef, CrossFilterChartType, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { IntegratedChartsModule, RowGroupingModule, SetFilterModule } from 'ag-grid-enterprise';

import { local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in the set filter model a cross-filter chart sets today when its first point is clicked, for `date` and
 * `dateTime` columns. The model holds the formatted local date (or date and time) in every zone.
 */

describeInTimezones('date lock-in: cross-filter chart of Date values', () => {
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

    /** Creates a cross-filter chart of `when` against `gold`, clicks its first point and returns what it plotted. */
    async function clickFirstPoint(colDef: ColDef, chartType: CrossFilterChartType) {
        const api: GridApi = await gridsManager.createGridAndWait('chart', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', ...colDef }, { field: 'gold' }],
            rowData: [
                { when: local(2020, 10, 10, 23, 30), gold: 1 },
                { when: local(2020, 10, 11), gold: 2 },
            ],
        });
        const ref = api.createCrossFilterChart({
            cellRange: { columns: ['when', 'gold'] },
            chartType,
            aggFunc: 'sum',
        })!;
        await ref.chart.waitForUpdate();
        const options = ref.chart.getOptions() as any;
        options.series[0].listeners.seriesNodeClick({ xKey: 'when', datum: options.data[0], event: {} });
        await asyncSetTimeout(0);
        return { api, xAxis: options.axes?.x?.type, when: options.data.map((datum: any) => datum.when) };
    }

    function displayedRowCount(api: GridApi): number {
        let count = 0;
        api.forEachNodeAfterFilter(() => count++);
        return count;
    }

    test('date: filters on the local date', async () => {
        const { api, xAxis, when } = await clickFirstPoint({ cellDataType: 'date' }, 'line');

        expect(xAxis).toBe('time');
        expect(when).toEqual([local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });

    test('date with chartDataType time, column chart: filters on the local date', async () => {
        const { api, xAxis } = await clickFirstPoint({ cellDataType: 'date', chartDataType: 'time' }, 'column');

        expect(xAxis).toBe('time');
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10'] } });
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateTime, column chart: filters on the local date and time', async () => {
        const { api, xAxis, when } = await clickFirstPoint({ cellDataType: 'dateTime' }, 'column');

        expect(xAxis).toBe('time');
        expect(when).toEqual([local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);
        expect(api.getFilterModel()).toEqual({ when: { filterType: 'set', values: ['2020-10-10T23:30:00'] } });
        expect(displayedRowCount(api)).toBe(1);
    });
});
