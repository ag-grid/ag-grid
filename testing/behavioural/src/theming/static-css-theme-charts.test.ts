import { waitFor } from '@testing-library/dom';
import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import type { AgSparklineOptions, IntegratedModule } from 'ag-charts-types';
import { TestGridsManager, canvasPolyfill } from 'ag-test-utils';
import { ALL_SEVERITIES } from 'ag-test-utils/dev-validations';
import type { MockInstance } from 'vitest';

import type { GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, enableDevValidations, staticCssTheme, themeQuartz } from 'ag-grid-community';
import { CellSelectionModule, IntegratedChartsModule, SparklinesModule } from 'ag-grid-enterprise';

// Sparklines render no style elements in this environment, so their tests check the options the grid passes instead.
const createSparkline = vitest.fn((options: AgSparklineOptions) => AgChartsEnterpriseModule.createSparkline(options));
const sparklineChartsModule: IntegratedModule = Object.assign(Object.create(AgChartsEnterpriseModule), {
    createSparkline,
});

const THEMES: [string, GridOptions['theme'], boolean][] = [
    ['a static CSS theme', staticCssTheme(), false],
    ['a Theming API theme', themeQuartz, true],
    ['legacy themes', 'legacy', true],
];

describe('charts hosted by a grid with a static CSS theme', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            CellSelectionModule,
            IntegratedChartsModule.with(AgChartsEnterpriseModule),
            SparklinesModule.with(sparklineChartsModule),
        ],
    });
    let consoleWarnSpy: MockInstance;
    let eHost: HTMLElement;
    let eGridDiv: HTMLElement;

    // Charts tracks the styles it has added to document.head for the life of the page, so each test hosts
    // its grid in a fresh shadow root, which charts tracks separately.
    const chartStyles = () => eHost.shadowRoot!.querySelectorAll('style[data-ag-charts]');

    beforeAll(async () => {
        await canvasPolyfill.init();
    });
    afterAll(() => canvasPolyfill.reset());

    beforeEach(() => {
        // #306: theme: 'legacy' is deprecated. #350: the grid's static CSS isn't loaded, which these tests don't need.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306, 350] });
        // with injectStyles: false and no AG Charts stylesheet linked, charts warns that it is unstyled
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
        createSparkline.mockClear();
        eHost = document.createElement('div');
        document.body.appendChild(eHost);
        eGridDiv = document.createElement('div');
        eHost.attachShadow({ mode: 'open' }).appendChild(eGridDiv);
    });

    afterEach(() => {
        gridsManager.reset();
        eHost.remove();
        consoleWarnSpy.mockRestore();
    });

    const createRangeChart = async (gridOptions: GridOptions) => {
        const api = await gridsManager.createGridAndWait(eGridDiv, {
            columnDefs: [
                { field: 'country', chartDataType: 'category' },
                { field: 'gold', chartDataType: 'series' },
            ],
            rowData: [
                { country: 'USA', gold: 4 },
                { country: 'UK', gold: 5 },
            ],
            cellSelection: true,
            popupParent: eGridDiv,
            ...gridOptions,
        });
        const chartRef = api.createRangeChart({
            cellRange: { columns: ['country', 'gold'] },
            chartType: 'groupedColumn',
        })!;
        await chartRef.chart.waitForUpdate();
    };

    /** The `injectStyles` option the grid creates the sparkline with. */
    const sparklineInjectStyles = async (gridOptions: GridOptions, sparklineOptions = {}) => {
        await gridsManager.createGridAndWait(eGridDiv, {
            columnDefs: [
                {
                    field: 'values',
                    cellRenderer: 'agSparklineCellRenderer',
                    cellRendererParams: { sparklineOptions },
                },
            ],
            rowData: [{ values: [1, 3, 2] }],
            ...gridOptions,
        });
        await waitFor(() => expect(createSparkline).toHaveBeenCalledTimes(1));
        return createSparkline.mock.calls[0][0].injectStyles;
    };

    test.each(THEMES)('Integrated Charts with %s inject styles: %s', async (_, theme, injects) => {
        await createRangeChart({ theme });

        expect(chartStyles().length > 0).toBe(injects);
    });

    test('Integrated Charts follow injectStyles set in chartThemeOverrides', async () => {
        await createRangeChart({
            theme: staticCssTheme(),
            chartThemeOverrides: { common: { injectStyles: true } },
        });

        expect(chartStyles().length).toBeGreaterThan(0);
    });

    test.each(THEMES)('sparklines with %s inject styles: %s', async (_, theme, injects) => {
        expect(await sparklineInjectStyles({ theme })).toBe(injects ? undefined : false);
    });

    test('sparklines follow injectStyles set in sparklineOptions', async () => {
        expect(await sparklineInjectStyles({ theme: staticCssTheme() }, { injectStyles: true })).toBe(true);
    });
});
