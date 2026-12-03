import type { AgChartThemeOverrides } from 'ag-charts-types';

import { AgAngleSelect } from '../../../../packages/ag-grid-enterprise/src/charts/widgets/agAngleSelect';
import { setupFormatPanelSuite } from './formatPanelOptions';

/** Pins what each axis control shows to the value the chart draws with; series controls have their own suite. */
describe('chart tool panel options - inherited axis values', () => {
    const openFormatPanel = setupFormatPanelSuite();
    const series = (expression: string) => `getSeriesOptionsProxy() -> ${expression}`;

    // Each axis binds the angle select, then the auto-rotate checkbox, to the one `rotation` option.
    const axisRotation = (axis: string) => `getCartesianAxisThemeOverridesProxy(${axis}) -> label.rotation`;
    const AUTO_ROTATE_CHECKBOX = 1;
    const fixedNumberAxisRotation: AgChartThemeOverrides = { bar: { axes: { number: { label: { rotation: 30 } } } } };

    test('axis label rotation shows auto-rotation on a category axis and the fixed angle on a number axis, and auto-rotate switches that angle to a rotation list and back', async () => {
        const yRotation = axisRotation('yAxis');
        const written: unknown[] = [];
        const { shownEach, options, rejected } = await openFormatPanel('groupedColumn', {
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

        // What the panel showed as it opened, before the interaction.
        expect(options.get(axisRotation('xAxis'))).toEqual([0, 335]);
        expect(shownEach.get(axisRotation('xAxis'))).toEqual([0, true]);
        expect(options.get(yRotation)).toBe(30);
        expect(shownEach.get(yRotation)).toEqual([30, false]);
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
