import type { BeanCollection, ElementParams } from 'ag-grid-community';
import { AgSelectSelector, Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import { AgSliderSelector } from '../../../../../agStack/agSlider';
import type { GroupComponentParams } from '../../../../../widgets/gridEnterpriseWidgetTypes';
import type { ChartTranslationService } from '../../../services/chartTranslationService';
import type { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';
import { getShapeSelectOptions } from './seriesUtils';

const MarkersPanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'seriesMarkersGroup',
            children: [
                { tag: 'ag-select', ref: 'seriesMarkerShapeSelect' },
                { tag: 'ag-slider', ref: 'seriesMarkerSizeSlider' },
                { tag: 'ag-slider', ref: 'seriesMarkerStrokeWidthSlider' },
            ],
        },
    ],
};

export class MarkersPanel extends Component {
    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }
    constructor(private readonly chartMenuUtils: ChartMenuParamsFactory) {
        super();
    }

    public postConstruct() {
        const seriesMarkersGroupParams = this.chartMenuUtils.addEnableParams<GroupComponentParams>('marker.enabled', {
            cssIdentifier: 'charts-format-sub-level',
            direction: 'vertical',
            title: this.chartTranslation.translate('markers'),
            suppressEnabledCheckbox: true,
            useToggle: true,
            suppressOpenCloseIcons: true,
        });

        this.setTemplate(MarkersPanelElement, [AgGroupComponentSelector, AgSelectSelector, AgSliderSelector], {
            seriesMarkersGroup: seriesMarkersGroupParams,
            seriesMarkerShapeSelect: this.chartMenuUtils.getDefaultSelectParams(
                'marker.shape',
                'shape',
                getShapeSelectOptions(this.chartTranslation)
            ),
            seriesMarkerSizeSlider: this.chartMenuUtils.getDefaultSliderParams('marker.size', 'size', 60),
            seriesMarkerStrokeWidthSlider: this.chartMenuUtils.getDefaultSliderParams(
                'marker.strokeWidth',
                'strokeWidth',
                10
            ),
        });
    }
}
