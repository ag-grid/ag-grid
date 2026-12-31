import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { ChartType, ColDef } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what a range chart plots today for `dateString` and `dateTimeString` columns. By default the raw strings are
 * categories; with `chartDataType: 'time'` they are parsed as local wall-clock time.
 */

describeInTimezones('date lock-in: range chart of date strings', () => {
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
    async function chart(colDef: ColDef, values: string[], chartType: ChartType) {
        const api = await gridsManager.createGridAndWait('chart', {
            columnDefs: [{ field: 'when', ...colDef }, { field: 'gold' }],
            rowData: values.map((when, index) => ({ when, gold: index + 1 })),
            cellSelection: true,
        });
        const ref = api.createRangeChart({ cellRange: { columns: ['when', 'gold'] }, chartType })!;
        await ref.chart.waitForUpdate();
        const options = ref.chart.getOptions() as any;
        return { xAxis: options.axes?.x?.type, when: options.data.map((datum: any) => datum.when) };
    }

    test('dateString: a category axis of the raw strings', async () => {
        const { xAxis, when } = await chart({ cellDataType: 'dateString' }, ['2020-10-10', '2020-10-11'], 'line');

        expect(xAxis).toBe('category');
        expect(when.map((category: { value: string }) => [String(category), category.value])).toEqual([
            ['2020-10-10', '2020-10-10'],
            ['2020-10-11', '2020-10-11'],
        ]);
    });

    test('dateTimeString: a category axis of the raw strings, offsets kept', async () => {
        const values = Object.values(DATE_STRINGS);
        const { xAxis, when } = await chart({ cellDataType: 'dateTimeString' }, values, 'line');

        expect(xAxis).toBe('category');
        expect(when.map(String)).toEqual([
            '2020-10-10',
            '2020-10-10T23:30:00',
            '2020-10-10 23:30:00',
            '2020-10-10T23:30:00Z',
            '2020-10-10T23:30:00.123Z',
            '2020-10-10T23:30:00+05:00',
            '2020-10-10T23:30:00-07:00',
            '2020-10-10T23:30:00+05',
        ]);
    });

    test('dateString with chartDataType time: a time axis at local midnight', async () => {
        const { xAxis, when } = await chart(
            { cellDataType: 'dateString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11'],
            'line'
        );

        expect(xAxis).toBe('time');
        expect(when).toEqual([local(2020, 10, 10), local(2020, 10, 11)]);
    });

    test('dateTimeString with chartDataType time: every string is read as local wall-clock time', async () => {
        const values = Object.values(DATE_STRINGS);
        const { xAxis, when } = await chart({ cellDataType: 'dateTimeString', chartDataType: 'time' }, values, 'line');

        // current behaviour: `Z`, milliseconds and every offset are dropped, so all seven times plot at local 23:30.
        expect(xAxis).toBe('time');
        expect(when).toEqual([local(2020, 10, 10), ...Array(7).fill(local(2020, 10, 10, 23, 30))]);
    });

    test('dateString with chartDataType time: a pie chart gets the raw strings', async () => {
        const { when } = await chart(
            { cellDataType: 'dateString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11'],
            'pie'
        );

        expect(when).toEqual(['2020-10-10', '2020-10-11']);
    });
});
