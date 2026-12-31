import { RefPlaceholder } from 'ag-stack';

import type { BeanCollection, ElementParams, GridSelect, GridToggleButton, IChartService } from 'ag-grid-community';
import { AgSelect, AgToggleButton, Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../agStack/agGroupComponent';
import type { GroupComponent, GroupComponentParams } from '../../../../widgets/gridEnterpriseWidgetTypes';
import type { ChartTranslationService } from '../../services/chartTranslationService';
import {
    SERIES_GROUP_TYPES,
    canSwitchDirection,
    getFullChartNameTranslationKey,
    getSeriesType,
} from '../../utils/seriesTypeMapper';
import type { ChartMenuContext } from '../chartMenuContext';
import { ChartMenuParamsFactory } from '../chartMenuParamsFactory';

const ChartSpecificDataPanelElement: ElementParams = {
    tag: 'div',
    attrs: { id: 'chartSpecificGroup' },
    children: [{ tag: 'ag-group-component', ref: 'chartSpecificGroup' }],
};

export class ChartSpecificDataPanel extends Component {
    private chartTranslation: ChartTranslationService;
    private chartSvc: IChartService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
        this.chartSvc = beans.chartSvc!;
    }

    private readonly chartSpecificGroup: GroupComponent = RefPlaceholder;

    private directionSelect?: GridSelect;
    private reverseToggle?: GridToggleButton;
    private groupTypeSelect?: GridSelect;
    private hasContent = false;

    constructor(
        private readonly chartMenuContext: ChartMenuContext,
        private readonly isOpen?: boolean
    ) {
        super();
    }

    public postConstruct(): void {
        const title = this.getTitle();
        const chartSpecificGroupParams: GroupComponentParams = {
            title,
            enabled: true,
            suppressEnabledCheckbox: true,
            suppressOpenCloseIcons: false,
            cssIdentifier: 'charts-data',
            expanded: this.isOpen,
            items: [...this.createDirectionSelect(), this.createReverseSelect(), this.createGroupTypeSelect()],
        };
        this.setTemplate(ChartSpecificDataPanelElement, [AgGroupComponentSelector], {
            chartSpecificGroup: chartSpecificGroupParams,
        });
        this.setDisplayed(this.hasContent);
    }

    public refresh(): void {
        this.hasContent = false;
        this.chartSpecificGroup.setTitle(this.getTitle());
        this.updateDirectionSelect();
        this.updateReverseSelect();
        this.updateGroupTypeSelect();
        this.setDisplayed(this.hasContent);
    }

    private getTitle(): string {
        const chartType = this.chartMenuContext.chartController.getChartType();
        return this.chartTranslation.translate(getFullChartNameTranslationKey(chartType));
    }

    private createDirectionSelect(): GridSelect[] {
        if (!this.chartSvc.isEnterprise()) {
            return [];
        }
        const { chartOptionsService, chartController } = this.chartMenuContext;
        const chartOptionsSeriesProxy = chartOptionsService.getSeriesOptionsProxy(() =>
            getSeriesType(chartController.getChartType())
        );
        const chartSeriesMenuParamsFactory = this.createManagedBean(
            new ChartMenuParamsFactory(chartOptionsSeriesProxy)
        );
        const options = (['horizontal', 'vertical'] as const).map((value) => ({
            value,
            text: this.chartTranslation.translate(value),
        }));
        const params = chartSeriesMenuParamsFactory.getDefaultSelectParams('direction', 'direction', options);
        const onValueChange = params.onValueChange;
        params.onValueChange = (value) => {
            onValueChange!(value);
            // series and axes configuration are based on direction
            chartController.raiseChartModelUpdateEvent();
        };
        this.directionSelect = this.createManagedBean(new AgSelect(params));
        this.updateDirectionSelect();
        return [this.directionSelect];
    }

    private createReverseSelect(): GridToggleButton {
        const { chartMenuParamsFactory } = this.chartMenuContext;
        const params = chartMenuParamsFactory.getDefaultToggleParams('series.reverse', 'reverse');
        this.reverseToggle = this.createManagedBean(new AgToggleButton(params));
        this.updateReverseSelect();
        return this.reverseToggle;
    }

    private updateReverseSelect(): void {
        const isDisplayed = this.chartMenuContext.chartController.getChartType() === 'pyramid';
        this.updateDisplayed(this.reverseToggle, isDisplayed);
    }

    private updateDirectionSelect(): void {
        const isDisplayed = canSwitchDirection(this.chartMenuContext.chartController.getChartType());
        this.updateDisplayed(this.directionSelect, isDisplayed);
    }

    private createGroupTypeSelect(): GridSelect {
        const { chartController, chartMenuParamsFactory } = this.chartMenuContext;
        this.groupTypeSelect = this.createManagedBean(
            new AgSelect(
                chartMenuParamsFactory.getDefaultSelectParamsWithoutValueParams(
                    'seriesGroupType',
                    SERIES_GROUP_TYPES.map((value) => ({
                        value,
                        text: this.chartTranslation.translate(`${value}SeriesGroupType`),
                    })),
                    chartController.getSeriesGroupType(),
                    (value) => chartController.setSeriesGroupType(value)
                )
            )
        );
        this.updateGroupTypeSelect();
        return this.groupTypeSelect;
    }

    private updateGroupTypeSelect(): void {
        const isDisplayed = ['radialColumn', 'radialBar', 'nightingale'].includes(
            this.chartMenuContext.chartController.getChartType()
        );
        this.updateDisplayed(this.groupTypeSelect, isDisplayed);
    }

    private updateDisplayed(select: GridSelect | GridToggleButton | undefined, isDisplayed: boolean): void {
        select?.setDisplayed(isDisplayed);
        if (select) {
            this.hasContent = this.hasContent || isDisplayed;
        }
    }
}
