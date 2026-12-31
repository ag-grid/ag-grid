import { RefPlaceholder } from 'ag-stack';

import type { BeanCollection, ElementParams } from 'ag-grid-community';
import { Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import { AgSliderSelector } from '../../../../../agStack/agSlider';
import type { GridSlider, GroupComponentParams } from '../../../../../widgets/gridEnterpriseWidgetTypes';
import { ColorPickerSelector } from '../../../../widgets/colorPicker';
import type { ChartTranslationService } from '../../../services/chartTranslationService';
import type { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';

const AxisTicksPanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'axisTicksGroup',
            children: [
                { tag: 'ag-color-picker', ref: 'axisTicksColorPicker' },
                { tag: 'ag-slider', ref: 'axisTicksWidthSlider' },
                { tag: 'ag-slider', ref: 'axisTicksSizeSlider' },
            ],
        },
    ],
};

export class AxisTicksPanel extends Component {
    private chartTranslation: ChartTranslationService;
    private readonly axisTicksSizeSlider: GridSlider = RefPlaceholder;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }

    constructor(private readonly chartMenuUtils: ChartMenuParamsFactory) {
        super();
    }

    public postConstruct() {
        const { chartMenuUtils } = this;
        const axisTicksGroupParams = chartMenuUtils.addEnableParams<GroupComponentParams>('tick.enabled', {
            cssIdentifier: 'charts-format-sub-level',
            direction: 'vertical',
            suppressOpenCloseIcons: true,
            title: this.chartTranslation.translate('ticks'),
            suppressEnabledCheckbox: true,
            useToggle: true,
        });
        const axisTicksColorPickerParams = chartMenuUtils.getDefaultColorPickerParams('tick.stroke');
        const axisTicksWidthSliderParams = chartMenuUtils.getDefaultSliderParams('tick.width', 'width', 10);
        const axisTicksSizeSliderParams = chartMenuUtils.getDefaultSliderParams('tick.size', 'length', 30);
        this.setTemplate(AxisTicksPanelElement, [AgGroupComponentSelector, ColorPickerSelector, AgSliderSelector], {
            axisTicksGroup: axisTicksGroupParams,
            axisTicksColorPicker: axisTicksColorPickerParams,
            axisTicksWidthSlider: axisTicksWidthSliderParams,
            axisTicksSizeSlider: axisTicksSizeSliderParams,
        });
    }

    public setTickSizeSliderDisplayed(displayed: boolean): void {
        this.axisTicksSizeSlider.setDisplayed(displayed);
    }
}
