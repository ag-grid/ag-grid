import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';
import { it } from 'vitest';

import type { ChartType, ColDef, GridOptions } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule, RowGroupingModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const GROUP_COL_ID = 'ag-Grid-AutoColumn';
const COLLAPSED: GridOptions = { groupDefaultExpanded: 0 };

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

    /** Charts `columns` from every displayed row and returns the chart options. */
    async function chartOptions(gridOptions: GridOptions, columns: string[], chartType: ChartType = 'groupedColumn') {
        const api = await gridsManager.createGridAndWait('chart', { cellSelection: true, ...gridOptions });
        const ref = api.createRangeChart({
            cellRange: { rowStartIndex: 0, rowEndIndex: api.getDisplayedRowCount() - 1, columns },
            chartType,
        })!;
        await ref.chart.waitForUpdate();
        return ref.chart.getOptions() as any;
    }

    /** Charts `columns` and returns the x axis type and each datum's label for the first (category) column. */
    async function chartLabels(gridOptions: GridOptions, columns: string[]) {
        const options = await chartOptions(gridOptions, columns);
        return {
            xAxis: options.axes?.x?.type,
            labels: options.data.map((datum: any) => datum[columns[0]].value),
        };
    }

    /** Groups by `when`, charts the group column against `gold` and returns the x axis type and each group's label. */
    function groupedChart(
        cellDataType: string,
        values: unknown[],
        whenColDef: ColDef = {},
        gridOptions: GridOptions = {}
    ) {
        return chartLabels(
            {
                columnDefs: [
                    { field: 'when', cellDataType, rowGroup: true, hide: true, ...whenColDef },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: values.map((when, index) => ({ when, gold: index + 1 })),
                groupDefaultExpanded: -1,
                ...gridOptions,
            },
            [GROUP_COL_ID, 'gold']
        );
    }

    it.each(['date', 'dateTime'])('%s groups: labels match the group cell text', async (type) => {
        const { xAxis, labels } = await groupedChart(type, [local(2020, 10, 10, 23, 30), local(2020, 10, 11)]);

        expect(xAxis).toBe('grouped-category');
        expect(labels).toEqual([
            [type === 'date' ? '2020-10-10' : '2020-10-10T23:30:00', ' '],
            [type === 'date' ? '2020-10-11' : '2020-10-11T00:00:00', ' '],
        ]);
    });

    test('a date average column is a date category, not a series of milliseconds', async () => {
        const { series, axes, data } = await chartOptions(
            {
                columnDefs: [
                    { field: 'g', rowGroup: true, hide: true },
                    { field: 'when', cellDataType: 'date', aggFunc: 'avg' },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                rowData: [
                    { g: 'a', when: local(2020, 10, 9), gold: 1 },
                    { g: 'b', when: local(2020, 10, 11), gold: 2 },
                ],
            },
            ['when', 'gold']
        );

        expect(series.map((s: any) => s.yKey)).toEqual(['gold']);
        expect(axes.x.type).toBe('time');
        expect(data.map((datum: any) => datum.when)).toEqual([local(2020, 10, 9), local(2020, 10, 11)]);
    });

    it.each(['date', 'dateTime'])('collapsed %s groups: labels match the group cell text', async (type) => {
        const { labels } = await groupedChart(type, [local(2020, 10, 10, 23, 30), local(2020, 10, 11)], {}, COLLAPSED);

        expect(labels).toEqual(
            type === 'date' ? [['2020-10-10'], ['2020-10-11']] : [['2020-10-10T23:30:00'], ['2020-10-11T00:00:00']]
        );
    });

    test('one date group expanded beside a collapsed one: only the expanded group row is removed', async () => {
        const { labels } = await groupedChart(
            'date',
            [local(2020, 10, 10), local(2020, 10, 11)],
            {},
            {
                ...COLLAPSED,
                isGroupOpenByDefault: ({ key }) => key === '2020-10-10',
            }
        );

        expect(labels).toEqual([
            ['2020-10-10', ' '],
            ['2020-10-11', ''],
        ]);
    });

    test('nested text > date groups: the parent date label is formatted', async () => {
        const { labels } = await chartLabels(
            {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true },
                    { field: 'when', cellDataType: 'date', rowGroup: true, hide: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                groupDefaultExpanded: -1,
                rowData: [
                    { country: 'Ireland', when: local(2020, 10, 10), gold: 1 },
                    { country: 'Ireland', when: local(2020, 10, 11), gold: 2 },
                ],
            },
            [GROUP_COL_ID, 'gold']
        );

        expect(labels).toEqual([
            ['Ireland', '2020-10-10', ' '],
            ['Ireland', '2020-10-11', ' '],
        ]);
    });

    test('multipleColumns group display: labels match the group cell text', async () => {
        const { labels } = await chartLabels(
            {
                columnDefs: [
                    { field: 'when', cellDataType: 'date', rowGroup: true, hide: true },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                groupDisplayType: 'multipleColumns',
                rowData: [
                    { when: local(2020, 10, 10), gold: 1 },
                    { when: local(2020, 10, 11), gold: 2 },
                ],
            },
            [`${GROUP_COL_ID}-when`, 'gold']
        );

        expect(labels).toEqual([['2020-10-10'], ['2020-10-11']]);
    });

    test('treemap with a plain date column beside the group column: its labels are formatted', async () => {
        const { data } = await chartOptions(
            {
                columnDefs: [
                    { field: 'when', cellDataType: 'date', rowGroup: true, hide: true },
                    { field: 'other', cellDataType: 'date' },
                    { field: 'gold', aggFunc: 'sum' },
                ],
                groupDefaultExpanded: -1,
                rowData: [{ when: local(2020, 10, 10), other: local(2021, 1, 1), gold: 1 }],
            },
            [GROUP_COL_ID, 'other', 'gold'],
            'treemap'
        );

        expect(data[0].children[0].other.value).toEqual(['2020-10-10', '2021-01-01']);
    });

    it.each(['first', 'avg'])(
        'treemap of collapsed groups with a date column aggregated by %s: its labels are formatted',
        async (aggFunc) => {
            const { data } = await chartOptions(
                {
                    columnDefs: [
                        { field: 'when', cellDataType: 'date', rowGroup: true, hide: true },
                        { field: 'other', cellDataType: 'date', aggFunc },
                        { field: 'gold', aggFunc: 'sum' },
                    ],
                    ...COLLAPSED,
                    rowData: [{ when: local(2020, 10, 10), other: local(2021, 1, 1), gold: 1 }],
                },
                [GROUP_COL_ID, 'other', 'gold'],
                'treemap'
            );

            expect(data[0].other.value).toEqual(['2021-01-01']);
        }
    );

    test('custom valueFormatter on the date row group column: labels use it, as the group cell does', async () => {
        const { labels } = await groupedChart(
            'date',
            [local(2020, 10, 10), local(2020, 10, 11)],
            { valueFormatter: ({ value }) => (value ? `day ${value.getDate()}` : '') },
            COLLAPSED
        );

        expect(labels).toEqual([['day 10'], ['day 11']]);
    });

    test('custom valueFormatter returning an empty string for a date: label is blank', async () => {
        const { labels } = await groupedChart(
            'date',
            [local(2020, 10, 10), local(2020, 10, 11)],
            {
                valueFormatter: ({ value }) => (value?.getDate() === 10 ? 'day 10' : ''),
                keyCreator: ({ value }) => (value ? String(value.getDate()) : ''),
            },
            COLLAPSED
        );

        expect(labels).toEqual([['day 10'], [' ']]);
    });

    test('two expanded date groups formatted alike: both group rows are removed', async () => {
        const { labels } = await groupedChart('date', [local(2020, 10, 10), local(2020, 10, 11)], {
            valueFormatter: ({ value }) => (value ? `${value.getFullYear()}-${value.getMonth() + 1}` : ''),
            keyCreator: ({ value }) => (value ? String(value.getDate()) : ''),
        });

        expect(labels).toEqual([
            ['2020-10', ' '],
            ['2020-10', ' '],
        ]);
    });

    test('blank date group: label stays blank', async () => {
        const { labels } = await groupedChart('date', [local(2020, 10, 10), null], {}, COLLAPSED);

        expect(labels).toEqual([['2020-10-10'], [' ']]);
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
