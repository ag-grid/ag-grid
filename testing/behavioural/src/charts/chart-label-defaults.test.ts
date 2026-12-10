import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import type { AgBarSeriesOptions, AgCartesianChartOptions, AgCategoryAxisOptions } from 'ag-charts-types';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { ChartRef, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

import { deproxy } from '../../../../packages/ag-grid-enterprise/src/charts/chartComp/utils/integration';

describe('integrated chart label defaults', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellSelectionModule, IntegratedChartsModule.with(AgChartsEnterpriseModule)],
    });

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => gridsManager.reset());

    async function createColumnChart(gridOptions: GridOptions = {}): Promise<ChartRef> {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'dept', chartDataType: 'category' },
                { field: 'revenue', chartDataType: 'series' },
            ],
            rowData: [
                { dept: 'Research and Development', revenue: 55 },
                { dept: 'Customer Support Operations', revenue: 42 },
            ],
            cellSelection: true,
            popupParent: document.body,
            ...gridOptions,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['dept', 'revenue'] },
            chartType: 'groupedColumn',
        })!;
        await chartRef.chart.waitForUpdate();
        return chartRef;
    }

    function getProcessedOptions(chartRef: ChartRef) {
        const { series, axes } = deproxy(chartRef.chart).chartOptions.processedOptions as AgCartesianChartOptions;
        const categoryAxis = Object.values(axes!).find((axis) => axis?.type === 'category') as AgCategoryAxisOptions;
        return { bar: series![0] as AgBarSeriesOptions, categoryAxis };
    }

    test('series and axis labels keep a fixed placement and are never wrapped, truncated or hidden', async () => {
        const { bar, categoryAxis } = getProcessedOptions(await createColumnChart());

        expect(bar.itemPadding).toBe(0);
        expect(bar.label).toMatchObject({
            placement: 'inside-center',
            wrapping: 'never',
            truncate: false,
            collision: {
                alwaysShow: true,
                collideWith: { axisLabels: true, crossLineLabels: true, regionLabels: true },
            },
        });
        expect(categoryAxis.label?.truncate).toBe(false);
    });

    test('chart theme overrides take precedence over the label defaults', async () => {
        const { bar } = getProcessedOptions(
            await createColumnChart({
                chartThemeOverrides: { bar: { series: { label: { placement: 'outside-end' } } } },
            })
        );

        expect(bar.label).toMatchObject({ placement: 'outside-end', wrapping: 'never' });
    });

    test('a custom chart theme takes precedence over the label defaults', async () => {
        const { bar, categoryAxis } = getProcessedOptions(
            await createColumnChart({
                chartThemes: ['my-theme'],
                customChartThemes: {
                    'my-theme': {
                        baseTheme: 'ag-default',
                        overrides: {
                            common: { axes: { category: { label: { truncate: true } } } },
                            bar: { series: { itemPadding: 4, label: { placement: 'outside-end' } } },
                        },
                    },
                },
            })
        );

        expect(bar.itemPadding).toBe(4);
        expect(bar.label).toMatchObject({ placement: 'outside-end', wrapping: 'never' });
        expect(categoryAxis.label?.truncate).toBe(true);
    });
});
