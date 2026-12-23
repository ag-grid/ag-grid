import type { BeanCollection, ElementParams } from 'ag-grid-community';
import { Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import type { AgSliderParams } from '../../../../../agStack/agSlider';
import { AgSliderSelector } from '../../../../../agStack/agSlider';
import type { GroupComponentParams } from '../../../../../widgets/gridEnterpriseWidgetTypes';
import type { ChartTranslationKey, ChartTranslationService } from '../../../services/chartTranslationService';
import type { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';

const TileSpacingPanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'groupSpacing',
            children: [
                { tag: 'ag-slider', ref: 'groupPaddingSlider' },
                { tag: 'ag-slider', ref: 'groupSpacingSlider' },
            ],
        },
        {
            tag: 'ag-group-component',
            ref: 'tileSpacing',
            children: [
                { tag: 'ag-slider', ref: 'tilePaddingSlider' },
                { tag: 'ag-slider', ref: 'tileSpacingSlider' },
            ],
        },
    ],
};

export class TileSpacingPanel extends Component {
    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }
    constructor(private readonly chartMenuUtils: ChartMenuParamsFactory) {
        super();
    }

    public postConstruct() {
        const groupParams: GroupComponentParams = {
            cssIdentifier: 'charts-format-sub-level',
            direction: 'vertical',
            enabled: true,
            suppressOpenCloseIcons: true,
            suppressEnabledCheckbox: true,
        };
        this.setTemplate(TileSpacingPanelElement, [AgGroupComponentSelector, AgSliderSelector], {
            groupSpacing: { ...groupParams, title: this.chartTranslation.translate('group') },
            tileSpacing: { ...groupParams, title: this.chartTranslation.translate('tile') },
            groupPaddingSlider: this.getSliderParams('padding', 'group.padding'),
            groupSpacingSlider: this.getSliderParams('spacing', 'group.gap'),
            tilePaddingSlider: this.getSliderParams('padding', 'tile.itemPadding'),
            tileSpacingSlider: this.getSliderParams('spacing', 'tile.gap'),
        });
    }

    private getSliderParams(labelKey: ChartTranslationKey, key: string): AgSliderParams {
        return this.chartMenuUtils.getDefaultSliderParams(key, labelKey, 10);
    }
}
