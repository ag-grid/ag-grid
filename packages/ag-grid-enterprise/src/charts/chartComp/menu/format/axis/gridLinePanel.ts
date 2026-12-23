import type { AgAxisGridLineOptions } from 'ag-charts-types';

import type { BeanCollection, ElementParams } from 'ag-grid-community';
import { Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import type { AgSliderParams } from '../../../../../agStack/agSlider';
import { AgSliderSelector } from '../../../../../agStack/agSlider';
import type { GroupComponentParams } from '../../../../../widgets/gridEnterpriseWidgetTypes';
import type { ColorPickerParams } from '../../../../widgets/colorPicker';
import { ColorPickerSelector } from '../../../../widgets/colorPicker';
import type { ChartOptionsProxy } from '../../../services/chartOptionsService';
import type { ChartTranslationKey, ChartTranslationService } from '../../../services/chartTranslationService';
import type { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';

const GridLinePanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'gridLineGroup',
            children: [
                { tag: 'ag-color-picker', ref: 'gridLineColorPicker' },
                { tag: 'ag-slider', ref: 'gridLineWidthSlider' },
                { tag: 'ag-slider', ref: 'gridLineLineDashSlider' },
            ],
        },
    ],
};

export class GridLinePanel extends Component {
    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }
    private readonly chartOptions: ChartOptionsProxy;

    constructor(private readonly chartMenuUtils: ChartMenuParamsFactory) {
        super();
        this.chartOptions = chartMenuUtils.getChartOptions();
    }

    public postConstruct() {
        const gridLineGroupParams = this.chartMenuUtils.addEnableParams<GroupComponentParams>('gridLine.enabled', {
            cssIdentifier: 'charts-format-sub-level',
            direction: 'vertical',
            suppressOpenCloseIcons: true,
            title: this.chartTranslation.translate('gridLines'),
            suppressEnabledCheckbox: true,
            useToggle: true,
        });
        const gridLineColorPickerParams = this.getGridLineColorPickerParams('color');
        const gridLineWidthSliderParams = this.getGridLineWidthSliderParams('thickness');
        const gridLineLineDashSliderParams = this.getGridLineDashSliderParams('lineDash');
        this.setTemplate(GridLinePanelElement, [AgGroupComponentSelector, ColorPickerSelector, AgSliderSelector], {
            gridLineGroup: gridLineGroupParams,
            gridLineColorPicker: gridLineColorPickerParams,
            gridLineWidthSlider: gridLineWidthSliderParams,
            gridLineLineDashSlider: gridLineLineDashSliderParams,
        });
    }

    private getGridLineColorPickerParams(labelKey: ChartTranslationKey): ColorPickerParams {
        return this.chartMenuUtils.getDefaultColorPickerParams('gridLine.style', labelKey, {
            formatInputValue: (value: AgAxisGridLineOptions['style']) => {
                return value?.[0]?.stroke;
            },
            parseInputValue: (value: string) => {
                const styles = this.chartOptions.getValue<AgAxisGridLineOptions['style']>('gridLine.style') ?? [];
                if (styles.length === 0) {
                    return [{ stroke: value, lineDash: [] }];
                }
                return [{ ...styles[0], stroke: value }];
            },
        });
    }

    private getGridLineWidthSliderParams(labelKey: ChartTranslationKey) {
        return this.chartMenuUtils.getDefaultSliderParams('gridLine.width', labelKey, 10);
    }

    private getGridLineDashSliderParams(labelKey: ChartTranslationKey): AgSliderParams {
        const initialStyles = this.chartOptions.getValue<AgAxisGridLineOptions['style']>('gridLine.style');
        const lineDash = initialStyles?.[0]?.lineDash;
        // `lineDash` may be a named stock pattern (e.g. 'dash'), which the slider cannot represent.
        const initialValue = Array.isArray(lineDash) ? lineDash[0] : undefined;
        const params = this.chartMenuUtils.getDefaultSliderParamsWithoutValueParams(initialValue ?? 0, labelKey, 30);
        params.onValueChange = (value: number): void => {
            const stroke = this.chartOptions.getValue('gridLine.style.0.stroke');
            this.chartOptions.setValue<AgAxisGridLineOptions['style']>('gridLine.style', [
                { lineDash: [value], stroke },
            ]);
        };
        return params;
    }
}
