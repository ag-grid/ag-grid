import type { BeanCollection, ElementParams } from 'ag-grid-community';
import { Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import { AgSliderSelector } from '../../../../../agStack/agSlider';
import type { GroupComponentParams } from '../../../../../widgets/gridEnterpriseWidgetTypes';
import { ColorPickerSelector } from '../../../../widgets/colorPicker';
import type { ChartTranslationService } from '../../../services/chartTranslationService';
import type { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';

const WhiskersPanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'whiskersGroup',
            children: [
                { tag: 'ag-color-picker', ref: 'whiskerColorPicker' },
                { tag: 'ag-slider', ref: 'whiskerThicknessSlider' },
                { tag: 'ag-slider', ref: 'whiskerOpacitySlider' },
                { tag: 'ag-slider', ref: 'whiskerLineDashSlider' },
                { tag: 'ag-slider', ref: 'whiskerLineDashOffsetSlider' },
            ],
        },
    ],
};

export class WhiskersPanel extends Component {
    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }
    constructor(private readonly chartMenuUtils: ChartMenuParamsFactory) {
        super();
    }

    public postConstruct() {
        // A whisker option left unset inherits the series' own stroke styling.
        const seriesOptions = this.chartMenuUtils.getChartOptions();
        const inherited = (expression: string) => () => seriesOptions.getValue<any>(expression);
        const whiskersGroupParams: GroupComponentParams = {
            cssIdentifier: 'charts-format-sub-level',
            direction: 'vertical',
            title: this.chartTranslation.translate('whisker'),
            enabled: true,
            suppressOpenCloseIcons: true,
            suppressEnabledCheckbox: true,
        };
        this.setTemplate(WhiskersPanelElement, [AgGroupComponentSelector, ColorPickerSelector, AgSliderSelector], {
            whiskersGroup: whiskersGroupParams,
            whiskerColorPicker: this.chartMenuUtils.getDefaultColorPickerParams('whisker.stroke', undefined, {
                valueWhenUnset: inherited('stroke'),
            }),
            whiskerThicknessSlider: this.chartMenuUtils.getDefaultSliderParams(
                'whisker.strokeWidth',
                'strokeWidth',
                10,
                { valueWhenUnset: inherited('strokeWidth') }
            ),
            whiskerOpacitySlider: this.chartMenuUtils.getDefaultSliderParams(
                'whisker.strokeOpacity',
                'strokeOpacity',
                1,
                { valueWhenUnset: inherited('strokeOpacity') }
            ),
            whiskerLineDashSlider: this.chartMenuUtils.getDefaultSliderParams('whisker.lineDash', 'lineDash', 30, {
                isArray: true,
                valueWhenUnset: inherited('lineDash'),
            }),
            whiskerLineDashOffsetSlider: this.chartMenuUtils.getDefaultSliderParams(
                'whisker.lineDashOffset',
                'lineDashOffset',
                30,
                { valueWhenUnset: inherited('lineDashOffset') }
            ),
        });
    }
}
