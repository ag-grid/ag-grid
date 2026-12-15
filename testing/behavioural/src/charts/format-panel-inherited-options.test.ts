import type { AgChartThemeOverrides } from 'ag-charts-types';

import type { ChartType } from 'ag-grid-community';

import { setupFormatPanelSuite } from './formatPanelOptions';

/**
 * The sibling suites only prove these bindings resolve to *something*; this one pins *what* the panel
 * shows to the value the chart draws with, so a fallback wired to the wrong option cannot pass as resolved.
 */
describe('chart tool panel options - inherited values', () => {
    const openFormatPanel = setupFormatPanelSuite();
    const series = (expression: string) => `getSeriesOptionsProxy() -> ${expression}`;

    /** Sliders show their number as text, and an array-valued option (line dash) by its first entry. */
    const asSliderText = (value: unknown) => `${Array.isArray(value) ? value[0] : value}`;

    test('box plot whiskers show the series stroke styling they inherit', async () => {
        // Not every inherited option has a series-level control of its own, so ask for them directly.
        const inherited = ['stroke', 'strokeWidth', 'strokeOpacity', 'lineDash', 'lineDashOffset'];
        const { shown, options } = await openFormatPanel('boxPlot', {
            read: inherited.map(series),
            // The theme's solid dash is the same 0 an unresolved slider masks with, so pin a visible one.
            chartThemeOverrides: { 'box-plot': { series: { lineDash: [4, 2], lineDashOffset: 3 } } },
        });

        // The theme leaves `whisker` unset, so the controls must show the series' own stroke values.
        expect(options.get(series('stroke'))).toEqual(expect.stringMatching(/^#/));
        expect(shown.get(series('whisker.stroke'))).toBe(options.get(series('stroke')));
        for (const key of inherited.slice(1)) {
            const value = options.get(series(key));
            expect(value).toBeDefined();
            expect(asSliderText(value)).not.toBe('0');
            expect(shown.get(series(`whisker.${key}`))).toBe(asSliderText(value));
        }
    });

    test.each<{
        chartType: ChartType;
        style: 'insideStyle' | 'outsideStyle';
        chartThemeOverrides: AgChartThemeOverrides;
    }>([
        {
            chartType: 'groupedColumn',
            style: 'insideStyle',
            chartThemeOverrides: { bar: { series: { label: { placement: ['inside-center', 'outside-end'] } } } },
        },
        {
            chartType: 'line',
            style: 'outsideStyle',
            chartThemeOverrides: { line: { series: { label: { placement: ['top', 'bottom'] } } } },
        },
    ])(
        '$chartType series label colour shows its preferred placement style',
        async ({ chartType, style, chartThemeOverrides }) => {
            const { shown, options } = await openFormatPanel(chartType, {
                read: [series('label.placement'), series(`label.${style}.color`)],
                chartThemeOverrides,
            });

            expect(options.get(series('label.placement'))).toEqual(expect.any(Array));
            expect(options.get(series('label.color'))).toBeUndefined();
            expect(options.get(series(`label.${style}.color`))).toEqual(expect.stringMatching(/^#/));
            expect(shown.get(series('label.color'))).toBe(options.get(series(`label.${style}.color`)));
        }
    );

    test('range bar label placement select shows the first preference of a placement list', async () => {
        const { shown, options } = await openFormatPanel('rangeBar', {
            chartThemeOverrides: { 'range-bar': { series: { label: { placement: ['inside', 'outside'] } } } },
        });

        expect(options.get(series('label.placement'))).toEqual(['inside', 'outside']);
        expect(shown.get(series('label.placement'))).toBe('inside');
    });

    test('treemap tile padding slider shows and writes the tile itemPadding', async () => {
        const itemPadding = series('tile.itemPadding');
        let written: unknown;
        const { shown, options } = await openFormatPanel('treemap', {
            chartThemeOverrides: { treemap: { series: { tile: { itemPadding: 7 } } } },
            interact: async (panel) => {
                await panel.change(itemPadding, 0, 9);
                written = panel.read(itemPadding);
            },
        });

        expect(options.get(itemPadding)).toBe(7);
        expect(shown.get(itemPadding)).toBe('7');
        expect(written).toBe(9);
    });

    test('a solid line dash shows as 0', async () => {
        const { shown, options } = await openFormatPanel('line');

        expect(options.get(series('lineDash'))).toEqual([]);
        expect(shown.get(series('lineDash'))).toBe('0');
    });
});
