import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule, RowGroupingModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, TO_STRING_ZONE, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in the category labels a range chart gets today from a row group column grouped by a date. The chart plots the
 * auto group column on a grouped category axis.
 */

describeInTimezones('date lock-in: range chart of date row groups', (timezone) => {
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

    test.each(['date', 'dateTime'])('%s groups: labels are Date.toString(), not the group cell text', async (type) => {
        const { xAxis, labels } = await groupedChart(type, [local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);
        const zone = TO_STRING_ZONE[timezone];

        // current behaviour: the label carries the zone name.
        expect(xAxis).toBe('grouped-category');
        expect(labels).toEqual([
            [`Sat Oct 10 2020 23:30:00 ${zone}`, ' '],
            [`Sun Oct 11 2020 00:00:00 ${zone}`, ' '],
        ]);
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
