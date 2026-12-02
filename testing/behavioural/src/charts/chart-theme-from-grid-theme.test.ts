import { waitFor } from '@testing-library/dom';

import type { ChartType, GridApi, GridOptions } from 'ag-grid-community';
import { colorSchemeDark, themeQuartz } from 'ag-grid-community';

import { COLUMN_DEFS, ROW_DATA, openSettingsPanel, setupMiniChartsSuite } from './settingsPanelMiniCharts';

describe('integrated charts default theme from the grid theme', () => {
    const gridsManager = setupMiniChartsSuite();

    afterEach(() => {
        document.body.removeAttribute('data-ag-theme-mode');
        document.documentElement.removeAttribute('data-ag-theme-mode');
        vi.restoreAllMocks();
    });

    async function createChart(
        gridOptions: GridOptions,
        chartThemeName?: string,
        chartType: ChartType = 'groupedColumn'
    ): Promise<GridApi> {
        const api = await gridsManager.createGridAndWait('grid1', {
            columnDefs: COLUMN_DEFS,
            rowData: ROW_DATA,
            cellSelection: true,
            popupParent: document.body,
            ...gridOptions,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['country', 'gold', 'silver', 'bronze'] },
            chartType,
            chartThemeName,
        })!;
        await chartRef.chart.waitForUpdate();
        return api;
    }

    const themeName = (api: GridApi) => api.getChartModels()![0].chartThemeName;

    type RenderedTheme = { baseTheme?: unknown; palette?: { fills?: string[] } };

    function renderedThemes(api: GridApi): RenderedTheme[] {
        const themes: RenderedTheme[] = [];
        let theme: unknown = api.getChartRef(api.getChartModels()![0].chartId)!.chart.getOptions().theme;
        while (typeof theme === 'object' && theme !== null) {
            themes.push(theme as RenderedTheme);
            theme = (theme as RenderedTheme).baseTheme;
        }
        return themes;
    }

    const renderedBaseTheme = (api: GridApi) => renderedThemes(api).at(-1)?.baseTheme;
    const renderedFills = (api: GridApi) => renderedThemes(api).find((theme) => theme.palette)?.palette?.fills;

    const accessible = () => themeQuartz.withChartTheme('ag-accessible');

    function navBarDisplayed(): boolean {
        return !document.querySelector('.ag-chart-settings-nav-bar')!.classList.contains('ag-hidden');
    }

    test('a dark colour scheme defaults to ag-default-dark', async () => {
        const api = await createChart({ theme: themeQuartz.withPart(colorSchemeDark) });
        expect(themeName(api)).toBe('ag-default-dark');
    });

    test('the dark-blue theme mode defaults to ag-default-dark', async () => {
        document.body.setAttribute('data-ag-theme-mode', 'dark-blue');
        expect(themeName(await createChart({ theme: themeQuartz }))).toBe('ag-default-dark');
    });

    test('an accessible chart theme hides the settings panel nav bar and follows the dark mode', async () => {
        const light = await openSettingsPanel(gridsManager, { gridOptions: { theme: accessible() } });
        expect(themeName(light)).toBe('ag-accessible');
        expect(navBarDisplayed()).toBe(false);
        gridsManager.reset();

        document.body.setAttribute('data-ag-theme-mode', 'dark');
        expect(themeName(await createChart({ theme: accessible() }))).toBe('ag-accessible-dark');
    });

    test('chartThemes wins over an accessible chart theme', async () => {
        const api = await openSettingsPanel(gridsManager, {
            gridOptions: { theme: accessible(), chartThemes: ['ag-vivid', 'ag-default'] },
        });
        expect(themeName(api)).toBe('ag-vivid');
        expect(navBarDisplayed()).toBe(true);
    });

    test('a requested stock theme maps to its dark variant on a dark theme', async () => {
        const api = await createChart({ theme: themeQuartz.withPart(colorSchemeDark) }, 'ag-vivid');
        expect(themeName(api)).toBe('ag-vivid-dark');
    });

    test('a withChartTheme stock theme follows a dark colour scheme when no theme mode is set', async () => {
        const api = await createChart({ theme: themeQuartz.withPart(colorSchemeDark).withChartTheme('ag-vivid') });
        expect(themeName(api)).toBe('ag-vivid-dark');
    });

    test('a chart theme object is recorded under a synthetic name without a warning', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const api = await createChart({
            theme: themeQuartz.withChartTheme({
                baseTheme: 'ag-vivid',
                palette: { fills: ['red'], strokes: ['blue'] },
            }),
        });
        expect(themeName(api)).toBe('ag-grid-theme-chart-theme');
        expect(warn).not.toHaveBeenCalled();
    });

    test('changing the grid theme moves a chart on the default theme to the new default', async () => {
        const api = await createChart({ theme: themeQuartz });
        expect(themeName(api)).toBe('ag-default');

        api.setGridOption('theme', themeQuartz.withPart(colorSchemeDark));

        await waitFor(() => expect(renderedBaseTheme(api)).toBe('ag-default-dark'));
        expect(themeName(api)).toBe('ag-default-dark');
    });

    test('an open chart follows changes to the theme mode attribute', async () => {
        const api = await createChart({ theme: themeQuartz });
        expect(themeName(api)).toBe('ag-default');

        document.documentElement.setAttribute('data-ag-theme-mode', 'dark-blue');
        await waitFor(() => expect(renderedBaseTheme(api)).toBe('ag-default-dark'));
        expect(themeName(api)).toBe('ag-default-dark');

        document.documentElement.setAttribute('data-ag-theme-mode', 'light');
        await waitFor(() => expect(renderedBaseTheme(api)).toBe('ag-default'));
        expect(themeName(api)).toBe('ag-default');
    });

    test('with conflicting theme modes on its ancestors, the chart follows the mode whose grid CSS applies', async () => {
        document.documentElement.setAttribute('data-ag-theme-mode', 'dark-blue');
        document.body.setAttribute('data-ag-theme-mode', 'light');
        expect(themeName(await createChart({ theme: themeQuartz }))).toBe('ag-default-dark');
    });

    test('a theme mode that sets no chart theme does not mask the colour scheme mode of another ancestor', async () => {
        document.documentElement.setAttribute('data-ag-theme-mode', 'dark-blue');
        document.body.setAttribute('data-ag-theme-mode', 'brand');
        const theme = themeQuartz.withParams({ accentColor: 'red' }, 'brand');
        expect(themeName(await createChart({ theme }))).toBe('ag-default-dark');
    });

    test('an open chart on an accessible chart theme object follows a switch to dark mode', async () => {
        const theme = themeQuartz.withChartTheme({
            baseTheme: 'ag-accessible',
            palette: { fills: ['red'], strokes: ['blue'] },
        });
        const api = await createChart({ theme });
        expect(renderedBaseTheme(api)).toBe('ag-accessible');

        document.documentElement.setAttribute('data-ag-theme-mode', 'dark-blue');
        await waitFor(() => expect(renderedBaseTheme(api)).toBe('ag-accessible-dark'));
        expect(renderedFills(api)).toEqual(['red']);
    });

    test('a chart theme object without a base theme follows switches between light and dark modes', async () => {
        document.documentElement.setAttribute('data-ag-theme-mode', 'dark-blue');
        const api = await createChart({
            theme: themeQuartz.withChartTheme({ palette: { fills: ['red'], strokes: ['blue'] } }),
        });
        expect(renderedBaseTheme(api)).toBe('ag-default-dark');
        expect(renderedFills(api)).toEqual(['red']);

        document.documentElement.setAttribute('data-ag-theme-mode', 'light');
        await waitFor(() => expect(renderedBaseTheme(api)).toBeUndefined());
        expect(renderedFills(api)).toEqual(['red']);
    });

    test('an open chart in a shadow root follows its ag-theme-mode ancestor', async () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const modeElement = document.createElement('div');
        modeElement.className = 'ag-theme-mode';
        modeElement.setAttribute('data-ag-theme-mode', 'light');
        const gridDiv = document.createElement('div');
        modeElement.appendChild(gridDiv);
        host.attachShadow({ mode: 'open' }).appendChild(modeElement);

        const api = await gridsManager.createGridAndWait(gridDiv, {
            columnDefs: COLUMN_DEFS,
            rowData: ROW_DATA,
            cellSelection: true,
            popupParent: document.body,
            theme: themeQuartz,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['country', 'gold', 'silver', 'bronze'] },
            chartType: 'groupedColumn',
        })!;
        await chartRef.chart.waitForUpdate();
        expect(themeName(api)).toBe('ag-default');

        modeElement.setAttribute('data-ag-theme-mode', 'dark-blue');
        await waitFor(() => expect(renderedBaseTheme(api)).toBe('ag-default-dark'));
        host.remove();
    });

    test('replacing the grid theme chart theme object re-renders the chart with the new palette', async () => {
        const withPalette = (fill: string) =>
            themeQuartz.withChartTheme({ baseTheme: 'ag-vivid', palette: { fills: [fill], strokes: ['blue'] } });
        const api = await createChart({ theme: withPalette('red') });
        expect(renderedFills(api)).toEqual(['red']);

        api.setGridOption('theme', withPalette('green'));

        await waitFor(() => expect(renderedFills(api)).toEqual(['green']));
    });

    test('a picked stock theme maps to its dark variant when the grid theme turns dark', async () => {
        const api = await createChart({ theme: themeQuartz }, 'ag-vivid');

        api.setGridOption('theme', themeQuartz.withPart(colorSchemeDark));

        await waitFor(() => expect(renderedBaseTheme(api)).toBe('ag-vivid-dark'));
        expect(themeName(api)).toBe('ag-vivid-dark');
    });

    test('a light theme name passed to updateChart on a dark theme opens in the settings panel as its dark variant', async () => {
        const api = await openSettingsPanel(gridsManager, {
            gridOptions: { theme: themeQuartz.withPart(colorSchemeDark) },
        });
        const { chartId } = api.getChartModels()![0];

        api.updateChart({ type: 'rangeChartUpdate', chartId, chartThemeName: 'ag-vivid' });
        api.openChartToolPanel({ chartId, panel: 'settings' });

        await waitFor(() => expect(themeName(api)).toBe('ag-vivid-dark'));
        expect(document.querySelectorAll('.ag-chart-settings-card-item.ag-selected')).toHaveLength(1);
    });
});
