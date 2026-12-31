import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { ChartType, ColDef } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

import { TO_STRING_ZONE, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what a range chart plots today for `date` and `dateTime` columns, whose values are Dates. Neither type sets
 * `chartDataType`: the x axis is a time axis because the first value is a Date.
 */

describeInTimezones('date lock-in: range chart of Date values', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [
            AllCommunityModule,
            ClientSideRowModelModule,
            CellSelectionModule,
            IntegratedChartsModule.with(AgChartsEnterpriseModule),
        ],
    });

    beforeAll(async () => {
        setupAgTestIds();
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => gridsManager.reset());

    /** Charts `when` against `gold` and returns the x axis type and each datum's `when`. */
    async function chart(colDef: ColDef, chartType: ChartType) {
        const api = await gridsManager.createGridAndWait('chart', {
            columnDefs: [{ field: 'when', ...colDef }, { field: 'gold' }],
            rowData: [
                { when: local(2020, 10, 10, 23, 30), gold: 1 },
                { when: local(2020, 10, 11), gold: 2 },
            ],
            cellSelection: true,
        });
        const ref = api.createRangeChart({ cellRange: { columns: ['when', 'gold'] }, chartType })!;
        await ref.chart.waitForUpdate();
        const options = ref.chart.getOptions() as any;
        return { xAxis: options.axes?.x?.type, when: options.data.map((datum: any) => datum.when) };
    }

    test.each(['date', 'dateTime'])('%s: a time axis plotting the original Date instants', async (cellDataType) => {
        const { xAxis, when } = await chart({ cellDataType }, 'line');

        expect(xAxis).toBe('time');
        expect(when).toEqual([local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);
    });

    test('date with chartDataType time: a pie chart gets the original Date instants', async () => {
        const { when } = await chart({ cellDataType: 'date', chartDataType: 'time' }, 'pie');

        expect(when).toEqual([local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);
    });

    test.each(['date', 'dateTime'])(
        '%s with chartDataType category: labels are Date.toString(), not the formatted value',
        async (cellDataType) => {
            const { xAxis, when } = await chart({ cellDataType, chartDataType: 'category' }, 'line');
            const zone = TO_STRING_ZONE[timezone];

            // current behaviour: the label carries the zone name instead of the cell's `yyyy-mm-dd` text.
            expect(xAxis).toBe('category');
            expect(when.map(String)).toEqual([`Sat Oct 10 2020 23:30:00 ${zone}`, `Sun Oct 11 2020 00:00:00 ${zone}`]);
            expect(when.map((category: { value: Date }) => category.value)).toEqual([
                local(2020, 10, 10, 23, 30),
                local(2020, 10, 11),
            ]);
        }
    );
});
