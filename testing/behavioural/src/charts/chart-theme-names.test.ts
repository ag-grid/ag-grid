import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import type { AgChartTheme, AgChartThemeName } from 'ag-charts-types';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';

import type { ChartModel, ChartRef, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule } from 'ag-grid-enterprise';

describe('renamed stock chart themes', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CellSelectionModule, IntegratedChartsModule.with(AgChartsEnterpriseModule)],
    });

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());
    afterEach(() => gridsManager.reset());

    function createGrid(gridOptions: GridOptions) {
        return gridsManager.createGridAndWait('grid1', {
            columnDefs: [
                { field: 'country', chartDataType: 'category' },
                { field: 'gold', chartDataType: 'series' },
            ],
            rowData: [
                { country: 'USA', gold: 4 },
                { country: 'UK', gold: 5 },
            ],
            cellSelection: true,
            popupParent: document.body,
            ...gridOptions,
        });
    }

    /** The stock theme at the root of the theme chain the grid hands AG Charts. */
    function stockThemeName(chartRef: ChartRef): AgChartThemeName | undefined {
        let theme = chartRef.chart.getOptions().theme as AgChartTheme | AgChartThemeName | undefined;
        while (theme != null && typeof theme === 'object') {
            theme = theme.baseTheme as AgChartTheme | AgChartThemeName | undefined;
        }
        return theme;
    }

    test('chartThemes and chartThemeName naming an old stock theme use its new name', async () => {
        const api = await createGrid({ chartThemes: ['ag-default', 'ag-accessible-dark'] });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['country', 'gold'] },
            chartType: 'groupedColumn',
            chartThemeName: 'ag-accessible-dark',
        })!;
        await chartRef.chart.waitForUpdate();

        expect(stockThemeName(chartRef)).toBe('ag-opal-dark');
        expect(api.getChartModels()![0].chartThemeName).toBe('ag-opal-dark');
    });

    test('a saved model naming an old stock theme restores with its new name', async () => {
        const api = await createGrid({ chartThemes: ['ag-default', 'ag-opal'] });
        const model: ChartModel = {
            version: '36.2.0',
            modelType: 'range',
            chartId: 'saved-1',
            chartType: 'groupedColumn',
            cellRange: { rowStartIndex: 0, rowEndIndex: 1, columns: ['country', 'gold'] },
            chartThemeName: 'ag-accessible',
            chartOptions: {},
        };

        const chartRef = api.restoreChart(model)!;
        await chartRef.chart.waitForUpdate();

        expect(stockThemeName(chartRef)).toBe('ag-opal');
        expect(api.getChartModels()![0].chartThemeName).toBe('ag-opal');
    });
});
