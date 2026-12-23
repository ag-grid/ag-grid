import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import { TestGridsManager, asyncSetTimeout, canvasPolyfill } from 'ag-test-utils';

import type {
    ColDef,
    CrossFilterChartType,
    DataTypeDefinition,
    GridApi,
    GridOptions,
    KeyCreatorParams,
    SetFilterModel,
} from 'ag-grid-community';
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

    async function crossFilterChart(
        colDef: ColDef,
        values: string[],
        chartType: CrossFilterChartType,
        gridOptions: GridOptions = {}
    ) {
        const api: GridApi = await gridsManager.createGridAndWait('chart', {
            columnDefs: [{ field: 'when', filter: 'agSetColumnFilter', ...colDef }, { field: 'gold' }],
            rowData: values.map((when, index) => ({ when, gold: index + 1 })),
            ...gridOptions,
        });
        const ref = api.createCrossFilterChart({
            cellRange: { columns: ['when', 'gold'] },
            chartType,
            aggFunc: 'sum',
        })!;
        await ref.chart.waitForUpdate();
        const options = ref.chart.getOptions() as any;
        const keyProp = chartType === 'pie' || chartType === 'donut' ? 'calloutLabelKey' : 'xKey';
        const clickPoint = (index: number, ctrlKey = false) =>
            options.series[0].listeners.seriesNodeClick({
                [keyProp]: 'when',
                datum: options.data[index],
                event: { ctrlKey },
            });
        return {
            api,
            clickPoint,
            clickFirstPoint: () => clickPoint(0),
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

    test('dateString with chartDataType time, line chart: clicking a point filters on the date', async () => {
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

    test('dateTimeString with chartDataType time, column chart: selects the clicked date', async () => {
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

    function filterValues(api: GridApi): SetFilterModel['values'] | undefined {
        return (api.getFilterModel().when as SetFilterModel | undefined)?.values;
    }

    test('dateTimeString with chartDataType time, line chart: filters on the raw string', async () => {
        const { api, clickFirstPoint } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11'],
            'line'
        );
        clickFirstPoint();
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['2020-10-10']);
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateTimeString with chartDataType time, column chart: selects every string of the clicked time', async () => {
        const { api, clickPoint } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            dateTimeStrings(),
            'column'
        );
        clickPoint(1);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual([DATE_STRINGS.noOffset, DATE_STRINGS.spaceSeparator]);
        expect(displayedRowCount(api)).toBe(2);
    });

    test('dateTimeString with chartDataType time, column chart: matches strings with milliseconds and offsets', async () => {
        const values = ['2020-10-10T10:00:00.123Z', '2020-10-11T11:00:00+05:00'];
        const { api, clickPoint } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            values,
            'column'
        );
        for (let i = 0; i < values.length; i++) {
            clickPoint(i);
            await asyncSetTimeout(0);

            expect(filterValues(api)).toEqual([values[i]]);
            expect(displayedRowCount(api)).toBe(1);
        }
    });

    test('custom type based on dateTimeString with chartDataType time, column chart: selects the clicked date', async () => {
        const { api, clickPoint } = await crossFilterChart(
            { cellDataType: 'customDateTime', chartDataType: 'time' },
            ['2020-10-10T10:00:00', '2020-10-11T10:00:00'],
            'column',
            {
                dataTypeDefinitions: {
                    customDateTime: { extendsDataType: 'dateTimeString', baseDataType: 'dateTimeString' },
                },
            }
        );
        clickPoint(1);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['2020-10-11T10:00:00']);
        expect(displayedRowCount(api)).toBe(1);
    });

    test.each([
        ['a custom type based on dateString', 'dayMonthYear', 'dateString'],
        ['a custom type based on dateTimeString', 'dayMonthYear', 'dateTimeString'],
        ['an override of dateTimeString', 'dateTimeString', 'dateTimeString'],
    ] as const)(
        '%s with a non-ISO dateParser and chartDataType time, column chart: selects the clicked date',
        async (_, cellDataType, base) => {
            const { api, clickPoint, when } = await crossFilterChart(
                { cellDataType, chartDataType: 'time' },
                ['25/12/2020', '26/12/2020'],
                'column',
                {
                    dataTypeDefinitions: {
                        [cellDataType]: {
                            extendsDataType: base,
                            baseDataType: base,
                            dateParser: (value: string | undefined) => {
                                const [day, month, year] = (value ?? '').split('/').map(Number);
                                return year ? new Date(year, month - 1, day) : undefined;
                            },
                            dateFormatter: (value: Date | undefined) => value?.toLocaleDateString('en-GB'),
                            valueFormatter: ({ value }) => value ?? '',
                        } as DataTypeDefinition,
                    },
                }
            );
            clickPoint(1);
            await asyncSetTimeout(0);

            expect(when).toEqual([local(2020, 12, 25), local(2020, 12, 26)]);
            expect(filterValues(api)).toEqual(['26/12/2020']);
            expect(displayedRowCount(api)).toBe(1);
        }
    );

    test('dateTimeString with chartDataType time and a keyCreator, column chart: selects the clicked row key', async () => {
        const { api, clickPoint } = await crossFilterChart(
            {
                cellDataType: 'dateTimeString',
                chartDataType: 'time',
                filterParams: { keyCreator: (params: KeyCreatorParams) => `key-${params.value}` },
            },
            ['2020-10-10T10:00:00', '2020-10-11T10:00:00'],
            'column'
        );
        clickPoint(1);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['key-2020-10-11T10:00:00']);
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateTimeString with chartDataType time, column chart: ctrl-click adds and removes the clicked date', async () => {
        const { api, clickPoint } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11', '2020-10-12'],
            'column'
        );
        clickPoint(0);
        await asyncSetTimeout(0);
        clickPoint(1, true);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['2020-10-10', '2020-10-11']);
        expect(displayedRowCount(api)).toBe(2);

        clickPoint(1, true);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['2020-10-10']);
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateTimeString with chartDataType time, column chart: ctrl-click removes a date with a key hidden by another filter', async () => {
        const { api, clickPoint } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            [...dateTimeStrings(), '2020-10-11'],
            'column',
            { defaultColDef: { filter: 'agNumberColumnFilter' } }
        );
        api.setFilterModel({
            gold: { filterType: 'number', type: 'lessThan', filter: 3 },
            when: { filterType: 'set', values: [DATE_STRINGS.dateOnly] },
        });
        await asyncSetTimeout(0);

        clickPoint(1, true);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual([DATE_STRINGS.dateOnly, DATE_STRINGS.noOffset, DATE_STRINGS.spaceSeparator]);

        clickPoint(1, true);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual([DATE_STRINGS.dateOnly]);
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateString with chartDataType time, pie chart: filters on the raw string', async () => {
        const { api, clickFirstPoint } = await crossFilterChart(
            { cellDataType: 'dateString', chartDataType: 'time' },
            ['2020-10-10', '2020-10-11'],
            'pie'
        );
        clickFirstPoint();
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['2020-10-10']);
        expect(displayedRowCount(api)).toBe(1);
    });

    test('dateTimeString with chartDataType time, column chart: selects a date hidden by another filter', async () => {
        const { api, clickPoint } = await crossFilterChart(
            { cellDataType: 'dateTimeString', chartDataType: 'time' },
            ['2020-10-10T10:00:00', '2020-10-11T10:00:00', '2020-10-12T10:00:00'],
            'column',
            { defaultColDef: { filter: 'agNumberColumnFilter' } }
        );
        api.setFilterModel({ gold: { filterType: 'number', type: 'lessThan', filter: 2 } });
        await asyncSetTimeout(0);

        clickPoint(1);
        await asyncSetTimeout(0);

        expect(filterValues(api)).toEqual(['2020-10-11T10:00:00']);
        expect(displayedRowCount(api)).toBe(1);
    });
});
