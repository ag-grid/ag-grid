import { waitFor } from '@testing-library/dom';

import type { GridApi, GridOptions } from 'ag-grid-community';

import { openSettingsPanel, setupMiniChartsSuite } from './settingsPanelMiniCharts';

/**
 * Themes set sizes as well as colours (the accessible theme has larger fonts), so the format panel has to
 * show what the newly selected theme resolves rather than what the previous one did.
 */
describe('chart format panel after a theme change', () => {
    const gridsManager = setupMiniChartsSuite();
    const toolPanels: GridOptions = { chartToolPanelsDef: { panels: ['settings', 'format'] } };

    /** The value every font size control in the format panel shows, in panel order. */
    function formatPanelFontSizes(): string[] {
        return Array.from(
            document.querySelectorAll<HTMLElement>(
                '.ag-chart-format-wrapper .ag-charts-font-size-color .ag-select .ag-picker-field-display'
            )
        ).map((el) => el.textContent!);
    }

    async function fontSizesOnOpen(chartThemeName: string): Promise<string[]> {
        const api = await gridsManager.createGridAndWait('fresh', {
            ...toolPanels,
            columnDefs: [
                { field: 'country', chartDataType: 'category' },
                { field: 'gold', chartDataType: 'series' },
                { field: 'silver', chartDataType: 'series' },
                { field: 'bronze', chartDataType: 'series' },
            ],
            rowData: [{ country: 'Russia', gold: 3, silver: 1, bronze: 5 }],
            cellSelection: true,
            popupParent: document.body,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['country', 'gold', 'silver', 'bronze'] },
            chartType: 'groupedColumn',
            chartThemeName,
        })!;
        await chartRef.chart.waitForUpdate();
        api.openChartToolPanel({ chartId: chartRef.chartId, panel: 'format' });
        const sizes = await waitFor(() => {
            const shown = formatPanelFontSizes();
            expect(shown.length).toBeGreaterThan(0);
            return shown;
        });
        chartRef.destroyChart();
        gridsManager.reset();
        return sizes;
    }

    /** Selects a theme in the settings panel, then switches to the format panel. */
    async function selectTheme(api: GridApi, button: 'prev' | 'next', chartThemeName: string): Promise<void> {
        const { chartId } = api.getChartModels()![0];
        api.openChartToolPanel({ chartId, panel: 'settings' });
        // the carousel ignores clicks while the previous palette is still sliding
        await waitFor(() => expect(document.querySelector('.ag-chart-settings-mini-wrapper.ag-animating')).toBeNull());
        document.querySelector<HTMLElement>(`.ag-chart-settings-${button}-button`)!.click();
        await waitFor(() => expect(api.getChartModels()![0].chartThemeName).toBe(chartThemeName));
        await api.getChartRef(chartId)!.chart.waitForUpdate();
        api.openChartToolPanel({ chartId, panel: 'format' });
    }

    test('font sizes follow the selected theme there and back', async () => {
        const defaultSizes = await fontSizesOnOpen('ag-default');
        const accessibleSizes = await fontSizesOnOpen('ag-accessible');
        expect(accessibleSizes).not.toEqual(defaultSizes);

        const api = await openSettingsPanel(gridsManager, { gridOptions: toolPanels });

        await selectTheme(api, 'prev', 'ag-accessible');
        await waitFor(() => expect(formatPanelFontSizes()).toEqual(accessibleSizes));

        await selectTheme(api, 'next', 'ag-default');
        await waitFor(() => expect(formatPanelFontSizes()).toEqual(defaultSizes));
    });
});
