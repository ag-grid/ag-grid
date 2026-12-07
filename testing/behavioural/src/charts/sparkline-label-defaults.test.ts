import { waitFor } from '@testing-library/dom';
import { AgChartsCommunityModule } from 'ag-charts-community';
import type {
    AgBarSeriesOptions,
    AgCartesianChartOptions,
    AgChartInstance,
    AgLineSeriesOptions,
    AgSparklineOptions,
    IntegratedModule,
} from 'ag-charts-types';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';
import { SparklinesModule } from 'ag-grid-enterprise';

import { deproxy } from '../../../../packages/ag-grid-enterprise/src/charts/chartComp/utils/integration';

const createSparkline = vitest.fn((options: AgSparklineOptions) => AgChartsCommunityModule.createSparkline(options));
const sparklineChartsModule: IntegratedModule = Object.assign(Object.create(AgChartsCommunityModule), {
    createSparkline,
});

describe('sparkline label and highlight defaults', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, SparklinesModule.with(sparklineChartsModule)],
    });

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    beforeEach(() => {
        createSparkline.mockClear();
    });
    afterEach(() => gridsManager.reset());

    async function getProcessedSeries<T>(sparklineOptions: AgSparklineOptions): Promise<T> {
        await gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                {
                    field: 'values',
                    cellRenderer: 'agSparklineCellRenderer',
                    cellRendererParams: { sparklineOptions },
                },
            ],
            rowData: [{ values: [10, 30, 20, 40] }],
        });
        await waitFor(() => expect(createSparkline).toHaveBeenCalledTimes(1));
        const sparkline: AgChartInstance<any> = createSparkline.mock.results[0].value;
        await sparkline.waitForUpdate();
        const { series } = deproxy(sparkline).chartOptions.processedOptions as AgCartesianChartOptions;
        return series![0] as T;
    }

    test('bar labels are never wrapped, truncated or hidden, and other bars dim on hover', async () => {
        const bar = await getProcessedSeries<AgBarSeriesOptions>({
            type: 'bar',
            label: { enabled: true, placement: 'outside-end' },
        });

        expect(bar.itemPadding).toBe(0);
        expect(bar.label).toMatchObject({
            placement: 'outside-end',
            wrapping: 'never',
            truncate: false,
            collision: {
                alwaysShow: true,
                collideWith: { axisLabels: true, crossLineLabels: true, regionLabels: true },
            },
        });
        expect(bar.highlight?.unhighlightedItem?.opacity).toBe(0.6);
    });

    test.each(['bar', 'line'] as const)('%s labels stay hidden unless configured', async (type) => {
        const series = await getProcessedSeries<AgBarSeriesOptions | AgLineSeriesOptions>({ type });

        expect(series.label?.enabled).toBe(false);
        expect(series.itemPadding).toBe(0);
    });

    test('line labels keep a fixed placement and may extend outside the series area', async () => {
        const line = await getProcessedSeries<AgLineSeriesOptions>({ type: 'line', label: { enabled: true } });

        expect(line.itemPadding).toBe(0);
        expect(line.label).toMatchObject({
            placement: 'top',
            wrapping: 'never',
            truncate: false,
            collision: { alwaysShow: true, collideWith: { seriesArea: true } },
        });
    });

    test('sparkline options take precedence over the defaults', async () => {
        const formatter = () => 'label';
        const bar = await getProcessedSeries<AgBarSeriesOptions>({
            type: 'bar',
            itemPadding: 3,
            label: { enabled: true, formatter, collision: { alwaysShow: false } },
            highlight: { unhighlightedItem: { opacity: 1 } },
        });

        expect(bar.itemPadding).toBe(3);
        expect(bar.label).toMatchObject({ wrapping: 'never', collision: { alwaysShow: false } });
        expect(bar.highlight?.unhighlightedItem?.opacity).toBe(1);
        expect(createSparkline.mock.calls[0][0].label?.formatter).toBe(formatter);
    });

    const unconfiguredGlow: AgSparklineOptions[] = [{ type: 'bar' }, { type: 'area', marker: { enabled: true } }];
    test.each(unconfiguredGlow)('hovered item does not glow: %j', async (sparklineOptions) => {
        const series = await getProcessedSeries<AgBarSeriesOptions>(sparklineOptions);

        expect(series.highlight?.highlightedItem?.glow?.enabled).toBe(false);
    });

    const configuredGlow: AgSparklineOptions[] = [
        { type: 'bar', glow: { enabled: true } },
        { type: 'line', marker: { enabled: true, glow: { enabled: true } } },
        { type: 'area', highlight: { highlightedItem: { glow: { enabled: true } } } },
    ];
    test.each(configuredGlow)('configured glow keeps the hover glow: %j', async (sparklineOptions) => {
        const series = await getProcessedSeries<AgBarSeriesOptions>(sparklineOptions);

        expect(series.highlight?.highlightedItem?.glow?.enabled).toBe(true);
    });
});
