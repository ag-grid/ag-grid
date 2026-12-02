import type { AgChartThemeOverrides } from 'ag-charts-types';

import { AgAngleSelect } from '../../../../packages/ag-grid-enterprise/src/charts/widgets/agAngleSelect';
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

    test.each([
        { chartType: 'groupedColumn', style: 'insideStyle' },
        { chartType: 'line', style: 'outsideStyle' },
    ] as const)('$chartType series label colour shows its preferred placement style', async ({ chartType, style }) => {
        const { shown, options } = await openFormatPanel(chartType, {
            read: [series('label.placement'), series(`label.${style}.color`)],
        });

        expect(options.get(series('label.placement'))).toEqual(expect.any(Array));
        expect(options.get(series('label.color'))).toBeUndefined();
        expect(options.get(series(`label.${style}.color`))).toEqual(expect.stringMatching(/^#/));
        expect(shown.get(series('label.color'))).toBe(options.get(series(`label.${style}.color`)));
    });

    test('range bar label placement select shows the first preference of a placement list', async () => {
        const { shown, options } = await openFormatPanel('rangeBar');

        expect(options.get(series('label.placement'))).toEqual(['inside', 'outside']);
        expect(shown.get(series('label.placement'))).toBe('inside');
    });

    test('a solid line dash shows as 0', async () => {
        const { shown, options } = await openFormatPanel('line');

        expect(options.get(series('lineDash'))).toEqual([]);
        expect(shown.get(series('lineDash'))).toBe('0');
    });

    // Each axis binds the angle select, then the auto-rotate checkbox, to the one `rotation` option.
    const axisRotation = (axis: string) => `getCartesianAxisThemeOverridesProxy(${axis}) -> label.rotation`;
    const AUTO_ROTATE_CHECKBOX = 1;
    const fixedNumberAxisRotation: AgChartThemeOverrides = { bar: { axes: { number: { label: { rotation: 30 } } } } };

    test('axis label rotation shows auto-rotation on a category axis and the fixed angle on a number axis', async () => {
        const { shownEach, options } = await openFormatPanel('groupedColumn', {
            chartThemeOverrides: fixedNumberAxisRotation,
        });

        expect(options.get(axisRotation('xAxis'))).toEqual([0, 335]);
        expect(shownEach.get(axisRotation('xAxis'))).toEqual([0, true]);
        expect(options.get(axisRotation('yAxis'))).toBe(30);
        expect(shownEach.get(axisRotation('yAxis'))).toEqual([30, false]);
    });

    test('auto-rotate switches a fixed angle to a rotation list and back', async () => {
        const yRotation = axisRotation('yAxis');
        const written: unknown[] = [];
        const { rejected } = await openFormatPanel('groupedColumn', {
            chartThemeOverrides: fixedNumberAxisRotation,
            interact: async ({ change, read, refreshChart }) => {
                await change(yRotation, AUTO_ROTATE_CHECKBOX, true);
                // Refreshing the panels from the chart must not write the hidden angle back over the list.
                await refreshChart();
                written.push(read(yRotation));
                await change(yRotation, AUTO_ROTATE_CHECKBOX, false);
                written.push(read(yRotation));
            },
        });

        expect(written).toEqual([[0, 335], 30]);
        expect(rejected).toEqual([]);
    });

    test('angle input number follows a silent refresh of its dial', async () => {
        const angleSelects: AgAngleSelect[] = [];
        const { postConstruct } = AgAngleSelect.prototype;
        AgAngleSelect.prototype.postConstruct = function (this: AgAngleSelect) {
            postConstruct.call(this);
            angleSelects.push(this);
        };
        let dialAndInput: [number, string] | undefined;
        try {
            await openFormatPanel('groupedColumn', {
                interact: async () => {
                    const select = angleSelects.find((angleSelect) => angleSelect.isAlive())!;
                    // Silent, as the panel refreshes it from the chart without writing back.
                    select.setValue(45, false, true);
                    dialAndInput = [select.getValue(), select.getGui().querySelector('input')!.value];
                },
            });
        } finally {
            AgAngleSelect.prototype.postConstruct = postConstruct;
        }

        expect(dialAndInput).toEqual([45, '45']);
    });

    test.each(['funnel', 'coneFunnel'] as const)(
        '%s stage labels toggle reflects the category axis',
        async (chartType) => {
            const { shown, options } = await openFormatPanel(chartType);

            // The theme clones the unset `stageLabel` onto the category axis label, which is enabled by default.
            expect(options.has(series('stageLabel.enabled'))).toBe(true);
            expect(options.get(series('stageLabel.enabled'))).toBeUndefined();
            expect(shown.get(series('stageLabel.enabled'))).toBe(true);
            expect(shown.get(series('stageLabel.fontSize'))).toEqual(expect.any(Number));
        }
    );
});
