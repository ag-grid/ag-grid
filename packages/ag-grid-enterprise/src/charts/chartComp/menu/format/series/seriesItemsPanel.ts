import { RefPlaceholder, _removeFromParent } from 'ag-stack';

import type {
    AgComponentSelectorType,
    AgSelectParams,
    BeanCollection,
    ElementParams,
    ListOption,
} from 'ag-grid-community';
import { AgSelectSelector, Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import { AgSlider } from '../../../../../agStack/agSlider';
import type {
    GridSlider,
    GroupComponent,
    GroupComponentParams,
} from '../../../../../widgets/gridEnterpriseWidgetTypes';
import type { ChartTranslationKey, ChartTranslationService } from '../../../services/chartTranslationService';
import type { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';
import { FontPanel } from '../fontPanel';

type SeriesItemType = 'positive' | 'negative';

const SeriesItemsPanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'seriesItemsGroup',
            children: [{ tag: 'ag-select', ref: 'seriesItemSelect' }],
        },
    ],
};

export class SeriesItemsPanel extends Component {
    private readonly seriesItemsGroup: GroupComponent = RefPlaceholder;

    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }
    private readonly activePanels: Component<any>[] = [];

    constructor(private readonly chartMenuUtils: ChartMenuParamsFactory) {
        super();
    }

    public postConstruct() {
        const seriesItemsGroupParams: GroupComponentParams = {
            cssIdentifier: 'charts-format-sub-level',
            direction: 'vertical',
            title: this.chartTranslation.translate('seriesItems'),
            enabled: true,
            suppressOpenCloseIcons: true,
            suppressEnabledCheckbox: true,
        };
        this.setTemplate(SeriesItemsPanelElement, [AgGroupComponentSelector, AgSelectSelector], {
            seriesItemsGroup: seriesItemsGroupParams,
            seriesItemSelect: this.getSeriesItemsParams(),
        });

        this.initSeriesControls();
    }

    private getSeriesItemsParams(): AgSelectParams<AgComponentSelectorType> {
        const options: ListOption<SeriesItemType>[] = [
            { value: 'positive', text: this.chartTranslation.translate('seriesItemPositive') },
            { value: 'negative', text: this.chartTranslation.translate('seriesItemNegative') },
        ];

        const seriesItemChangedCallback = (newValue: SeriesItemType) => {
            this.destroyActivePanels();
            this.initSeriesControls(newValue);
        };

        return this.chartMenuUtils.getDefaultSelectParamsWithoutValueParams(
            'seriesItemType',
            options,
            'positive',
            seriesItemChangedCallback
        );
    }

    private initSeriesControls(itemType: SeriesItemType = 'positive') {
        this.initSlider('strokeWidth', 10, `item.${itemType}.strokeWidth`);
        this.initSlider('lineDash', 30, `item.${itemType}.lineDash`, 1, true);
        this.initSlider('strokeOpacity', 1, `item.${itemType}.strokeOpacity`, 0.05, false);
        this.initSlider('fillOpacity', 1, `item.${itemType}.fillOpacity`, 0.05, false);
        this.initItemLabels(itemType);
    }

    private initSlider(
        labelKey: ChartTranslationKey,
        maxValue: number,
        seriesOptionKey: string,
        step: number = 1,
        isArray: boolean = false
    ) {
        const params = this.chartMenuUtils.getDefaultSliderParams(seriesOptionKey, labelKey, maxValue, { isArray });
        params.step = step;

        const itemSlider: GridSlider = this.seriesItemsGroup.createManagedBean(new AgSlider(params));

        this.seriesItemsGroup.addItem(itemSlider);
        this.activePanels.push(itemSlider);
    }

    private initItemLabels(itemType: 'positive' | 'negative') {
        const sectorParams = this.chartMenuUtils.getDefaultFontPanelParams(
            `item.${itemType}.label`,
            'seriesItemLabels'
        );

        const labelPanelComp = this.createBean(new FontPanel(sectorParams));
        this.seriesItemsGroup.addItem(labelPanelComp);
        this.activePanels.push(labelPanelComp);
    }

    private destroyActivePanels(): void {
        for (const panel of this.activePanels) {
            _removeFromParent(panel.getGui());
            this.destroyBean(panel);
        }
    }

    public override destroy(): void {
        this.destroyActivePanels();
        super.destroy();
    }
}
