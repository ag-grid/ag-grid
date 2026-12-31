import type { AgCartesianAxisOptions, AgTimeAxisFormattableLabelFormat } from 'ag-charts-types';
import { RefPlaceholder, _removeFromParent, _setDisplayed } from 'ag-stack';

import type {
    AgCheckboxParams,
    AgComponentSelectorType,
    AgSelectParams,
    BeanCollection,
    ElementParams,
    GridCheckbox,
    GridSelect,
    ListOption,
} from 'ag-grid-community';
import { AgCheckbox, AgSelectSelector, Component } from 'ag-grid-community';

import { AgGroupComponentSelector } from '../../../../../agStack/agGroupComponent';
import type { AgSliderParams } from '../../../../../agStack/agSlider';
import { AgSlider, AgSliderSelector } from '../../../../../agStack/agSlider';
import type {
    GridSlider,
    GroupComponent,
    GroupComponentParams,
} from '../../../../../widgets/gridEnterpriseWidgetTypes';
import type { AgAngleSelectParams } from '../../../../widgets/agAngleSelect';
import { AgAngleSelect } from '../../../../widgets/agAngleSelect';
import type { ColorPickerParams } from '../../../../widgets/colorPicker';
import { ColorPickerSelector } from '../../../../widgets/colorPicker';
import type { ChartController } from '../../../chartController';
import type { ChartOptionsProxy, ChartOptionsService } from '../../../services/chartOptionsService';
import type { ChartTranslationKey, ChartTranslationService } from '../../../services/chartTranslationService';
import { ChartMenuParamsFactory } from '../../chartMenuParamsFactory';
import type { FontPanelParams } from '../fontPanel';
import { FontPanel } from '../fontPanel';
import type { FormatPanelOptions } from '../formatPanel';
import { AxisTicksPanel } from './axisTicksPanel';
import { GridLinePanel } from './gridLinePanel';

const DEFAULT_TIME_AXIS_FORMAT = '%d %B %Y';
const DEFAULT_AUTO_ROTATION = [0, 335];

type LabelRotation = number | number[];

function fixedRotation(rotation: LabelRotation | undefined): number {
    return typeof rotation === 'number' ? rotation : 0;
}

const CartesianAxisPanelElement: ElementParams = {
    tag: 'div',
    children: [
        {
            tag: 'ag-group-component',
            ref: 'axisGroup',
            children: [
                { tag: 'ag-select', ref: 'axisTypeSelect' },
                { tag: 'ag-select', ref: 'axisTimeFormatSelect' },
                { tag: 'ag-select', ref: 'axisPositionSelect' },
                { tag: 'ag-color-picker', ref: 'axisColorInput' },
                { tag: 'ag-slider', ref: 'axisLineWidthSlider' },
            ],
        },
    ],
};

export class CartesianAxisPanel extends Component {
    private readonly axisGroup: GroupComponent = RefPlaceholder;
    private readonly axisTypeSelect: GridSelect = RefPlaceholder;
    private readonly axisPositionSelect: GridSelect = RefPlaceholder;
    private readonly axisTimeFormatSelect: GridSelect = RefPlaceholder;

    private chartTranslation: ChartTranslationService;
    private readonly chartOptionsService: ChartOptionsService;
    private readonly chartController: ChartController;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }
    private readonly chartOptionsSeriesProxy: ChartOptionsProxy;

    private readonly activePanels: Component[] = [];
    private readonly updateFuncs: ((...args: any[]) => any)[] = [];

    private prevRotation: number | undefined;
    private prevAutoRotation: number[] | undefined;

    constructor(
        private readonly axisType: 'xAxis' | 'yAxis',
        private readonly options: FormatPanelOptions
    ) {
        super();

        const { chartOptionsService, seriesType, chartController } = options;
        this.chartOptionsService = chartOptionsService;
        this.chartController = chartController;
        this.chartOptionsSeriesProxy = chartOptionsService.getSeriesOptionsProxy(() => seriesType);
    }

    public postConstruct() {
        const { isExpandedOnInit: expanded, chartOptionsService, registerGroupComponent } = this.options;
        const labelKey: ChartTranslationKey = this.axisType;
        const axisGroupParams: GroupComponentParams = {
            cssIdentifier: 'charts-format-top-level',
            direction: 'vertical',
            title: this.translate(labelKey),
            expanded,
            suppressEnabledCheckbox: true,
        };

        const chartAxisOptionsProxy = chartOptionsService.getCartesianAxisOptionsProxy(this.axisType);
        const chartAxisOptions = this.createManagedBean(new ChartMenuParamsFactory(chartAxisOptionsProxy));
        const chartAxisThemeOverrides = this.createManagedBean(
            new ChartMenuParamsFactory(chartOptionsService.getCartesianAxisThemeOverridesProxy(this.axisType))
        );

        const axisTypeSelectParams = this.getAxisTypeSelectParams(
            chartAxisOptions,
            chartOptionsService.getCartesianAxisAppliedThemeOverridesProxy(this.axisType)
        );
        const axisPositionSelectParams = this.getAxisPositionSelectParams(chartAxisOptions);
        const axisTimeFormatSelectParams = this.getAxisTimeFormatSelectParams(chartAxisOptions);
        const axisColorInputParams = this.getAxisColorInputParams(chartAxisThemeOverrides);
        const axisLineWidthSliderParams = this.getAxisLineWidthSliderParams(chartAxisThemeOverrides);

        this.setTemplate(
            CartesianAxisPanelElement,
            [AgGroupComponentSelector, AgSelectSelector, ColorPickerSelector, AgSliderSelector],
            {
                axisGroup: axisGroupParams,
                axisTypeSelect: axisTypeSelectParams ?? undefined,
                axisPositionSelect: axisPositionSelectParams ?? undefined,
                axisTimeFormatSelect: axisTimeFormatSelectParams ?? undefined,
                axisColorInput: axisColorInputParams,
                axisLineWidthSlider: axisLineWidthSliderParams,
            }
        );
        registerGroupComponent(this.axisGroup);

        this.axisTypeSelect.setDisplayed(!!axisTypeSelectParams.options?.length);
        if (!axisPositionSelectParams) {
            this.removeTemplateComponent(this.axisPositionSelect);
        }
        const updateTimeFormatVisibility = () => {
            const isTimeAxis = chartAxisOptionsProxy.getValue('type') === 'time';
            _setDisplayed(this.axisTimeFormatSelect.getGui(), isTimeAxis);
        };
        if (!axisTimeFormatSelectParams) {
            this.removeTemplateComponent(this.axisTimeFormatSelect);
        } else {
            // Conditionally hide the time format input based on the currently selected axis type
            updateTimeFormatVisibility();
            // Update the visibility whenever the axis type changes
            this.addManagedEventListeners({
                chartOptionsChanged: () => {
                    updateTimeFormatVisibility();
                },
            });
        }

        this.initGridLines(chartAxisThemeOverrides);
        this.initAxisTicks(chartAxisThemeOverrides);
        this.initAxisLabels(chartAxisThemeOverrides);

        const updateFns = () => {
            for (const func of this.updateFuncs) {
                func();
            }
        };
        this.addManagedListeners(this.chartController, {
            chartUpdated: updateFns,
            chartModelUpdate: () =>
                setTimeout(() => {
                    if (!this.isAlive()) {
                        return;
                    }
                    // make sure this runs after the actual chart update has happened
                    this.refreshAxisTypeSelect(chartAxisOptions);
                    updateTimeFormatVisibility();
                }),
        });
    }

    private getAxisTypeSelectParams(
        chartAxisOptions: ChartMenuParamsFactory,
        chartAxisAppliedThemeOverrides: ChartOptionsProxy
    ): AgSelectParams<AgComponentSelectorType> {
        const chartOptions = chartAxisOptions.getChartOptions();
        const axisTypeSelectOptions = this.getAxisTypeSelectOptions();
        const params = chartAxisOptions.getDefaultSelectParams('type', 'axisType', axisTypeSelectOptions);
        params.onValueChange = (value: AgCartesianAxisOptions['type']): void => {
            const previousAxisType = chartOptions.getValue<AgCartesianAxisOptions['type']>('type');
            if (value === previousAxisType) {
                return;
            }
            // If the axis type is changed, we need to carry over all the accumulated theme overrides
            // that have been applied to the existing axis type so far
            const previousAxisThemeOverrides = chartAxisAppliedThemeOverrides.getValue<AgCartesianAxisOptions>('*');
            // Optionally update the axis label format when switching between time and non-time axes
            const previousAxisIsTimeAxis = previousAxisType === 'time';
            const updatedAxisIsTimeAxis = value === 'time';
            const labelFormatForUpdatedAxis = updatedAxisIsTimeAxis ? DEFAULT_TIME_AXIS_FORMAT : undefined;
            const updatedLabelFormat =
                previousAxisIsTimeAxis === updatedAxisIsTimeAxis ? null : labelFormatForUpdatedAxis;
            // Update the axis type (and label format if necessary)
            if (updatedLabelFormat === undefined) {
                // clear before update to avoid validation errors
                chartOptions.clearValue?.('label', 'format');
            }
            this.chartOptionsService.setCartesianCategoryAxisType(this.axisType, value);
            if (updatedLabelFormat != null) {
                // set after update to avoid validation errors
                chartOptions.setValue<AgTimeAxisFormattableLabelFormat>('label.format', updatedLabelFormat!);
            }
            // Reapply the previous theme overrides to the new axis type
            chartAxisAppliedThemeOverrides.setValue<AgCartesianAxisOptions>('*', previousAxisThemeOverrides);
        };
        return params;
    }

    private refreshAxisTypeSelect(chartAxisOptions: ChartMenuParamsFactory): void {
        const options = this.getAxisTypeSelectOptions();
        const hasOptions = !!options.length;
        this.axisTypeSelect.setDisplayed(hasOptions);

        if (!hasOptions) {
            return;
        }

        this.axisTypeSelect
            .clearOptions()
            .addOptions(options)
            .setValue(chartAxisOptions.getChartOptions().getValue('type'));
    }

    private getAxisTypeSelectOptions(): ListOption[] {
        const controller = this.chartController;
        const chartType = controller.getChartType();
        const supportsNumericalAxis = () => {
            const testDatum = controller.getChartData()[0];
            if (!testDatum) {
                return false;
            }
            return controller
                .getSelectedDimensions()
                .every((col) => !Number.isNaN(Number.parseFloat(testDatum[col.colId])));
        };
        if (
            ['heatmap', 'histogram', 'boxPlot', 'rangeBar', 'scatter', 'bubble'].includes(chartType) ||
            controller.isGrouping() ||
            !this.isCategoryAxis() ||
            controller.isCategorySeriesSwitched() ||
            !supportsNumericalAxis()
        ) {
            return [];
        }

        return ['category', 'number', 'time'].map((value: 'category' | 'number' | 'time') => ({
            value,
            text: this.translate(value),
        }));
    }

    private isCategoryAxis(): boolean {
        const isHorizontal = this.chartOptionsSeriesProxy.getValue('direction') === 'horizontal';
        return (isHorizontal && this.axisType === 'yAxis') || (!isHorizontal && this.axisType === 'xAxis');
    }

    private getAxisPositionSelectParams(
        chartAxisOptions: ChartMenuParamsFactory
    ): AgSelectParams<AgComponentSelectorType> | null {
        const axisPositionSelectOptions = ((chartType, axisType) => {
            // Some chart types do not support configuring the axis position
            if (chartType === 'heatmap') {
                return null;
            }
            if (axisType === 'xAxis') {
                // Horizontal axis position can be changed between top and bottom
                return [
                    { value: 'top', text: this.translate('top') },
                    { value: 'bottom', text: this.translate('bottom') },
                ];
            }
            if (axisType === 'yAxis') {
                // Vertical axis position can be changed between left and right
                return [
                    { value: 'left', text: this.translate('left') },
                    { value: 'right', text: this.translate('right') },
                ];
            }
        })(this.chartController.getChartType(), this.axisType);
        if (!axisPositionSelectOptions) {
            return null;
        }
        return chartAxisOptions.getDefaultSelectParams('position', 'position', axisPositionSelectOptions);
    }

    private getAxisTimeFormatSelectParams(
        chartAxisOptions: ChartMenuParamsFactory
    ): AgSelectParams<AgComponentSelectorType> | null {
        if (!this.isCategoryAxis()) {
            return null;
        }

        const axisTimeFormatSelectOptions = [
            { value: '%d/%m/%Y', text: this.translate('timeFormatSlashesDDMMYYYY') },
            { value: '%m/%d/%Y', text: this.translate('timeFormatSlashesMMDDYYYY') },
            { value: '%d/%m/%y', text: this.translate('timeFormatSlashesDDMMYY') },
            { value: '%m/%d/%y', text: this.translate('timeFormatSlashesMMDDYY') },
            { value: '%d.%e.%y', text: this.translate('timeFormatDotsDDMYY') },
            { value: '%e.%d.%y', text: this.translate('timeFormatDotsMDDYY') },
            { value: '%Y-%m-%d', text: this.translate('timeFormatDashesYYYYMMDD') },
            { value: '%d %B %Y', text: this.translate('timeFormatSpacesDDMMMMYYYY') },
            { value: '%H:%M:%S', text: this.translate('timeFormatHHMMSS') },
            { value: '%I:%M:%S %p', text: this.translate('timeFormatHHMMSSAmPm') },
        ];

        return chartAxisOptions.getDefaultSelectParams('label.format', 'timeFormat', axisTimeFormatSelectOptions);
    }

    private getAxisColorInputParams(chartAxisThemeOverrides: ChartMenuParamsFactory): ColorPickerParams {
        return chartAxisThemeOverrides.getDefaultColorPickerParams('line.stroke');
    }

    private getAxisLineWidthSliderParams(chartAxisThemeOverrides: ChartMenuParamsFactory): AgSliderParams {
        const chartOptions = chartAxisThemeOverrides.getChartOptions();
        // Note that there is no separate checkbox for enabling/disabling the axis line. Whenever the line width is
        // changed, the value for `line.enabled` is inferred based on the whether the `line.strokeWidth` value is
        // non-zero.
        const getAxisLineWidth = (): number | null => {
            const isAxisLineEnabled = chartOptions.getValue<boolean>('line.enabled');
            if (!isAxisLineEnabled) {
                return null;
            }
            return chartOptions.getValue<number>('line.strokeWidth');
        };
        const setAxisLineWidth = (value: number | null): void => {
            chartOptions.setValues<number | boolean>([
                { expression: 'line.enabled', value: value != null },
                { expression: 'line.strokeWidth', value: value ?? 0 },
            ]);
        };
        const axisLineWidthSliderParams = chartAxisThemeOverrides.getDefaultSliderParamsWithoutValueParams(
            getAxisLineWidth() ?? 0,
            'thickness',
            10
        );
        axisLineWidthSliderParams.onValueChange = (newValue) => {
            setAxisLineWidth(newValue === 0 ? null : newValue);
        };
        return axisLineWidthSliderParams;
    }

    private initGridLines(chartAxisThemeOverrides: ChartMenuParamsFactory) {
        const chartType = this.chartController.getChartType();

        // Some chart types do not support configuring grid lines
        if (chartType === 'heatmap') {
            return;
        }

        const gridLineComp = this.createBean(new GridLinePanel(chartAxisThemeOverrides));
        this.axisGroup.addItem(gridLineComp);
        this.activePanels.push(gridLineComp);
    }

    private initAxisTicks(chartAxisThemeOverrides: ChartMenuParamsFactory) {
        if (!this.hasConfigurableAxisTicks()) {
            return;
        }
        const axisTicksComp = this.createBean(new AxisTicksPanel(chartAxisThemeOverrides));
        this.axisGroup.addItem(axisTicksComp);
        this.activePanels.push(axisTicksComp);

        const updateTickFn = () => axisTicksComp.setTickSizeSliderDisplayed(this.isGroupedCategoryAxis());

        this.updateFuncs.push(updateTickFn);

        updateTickFn();
    }

    private hasConfigurableAxisTicks(): boolean {
        // Axis ticks are disabled for some chart types
        const chartType = this.chartController.getChartType();
        switch (chartType) {
            case 'radarLine':
            case 'radarArea':
            case 'rangeBar':
            case 'boxPlot':
            case 'waterfall':
                return false;
            default:
                return true;
        }
    }

    private initAxisLabels(chartAxisThemeOverrides: ChartMenuParamsFactory) {
        const params: FontPanelParams = {
            name: this.translate('labels'),
            enabled: true,
            suppressEnabledCheckbox: true,
            chartMenuParamsFactory: chartAxisThemeOverrides,
            keyMapper: (key) => `label.${key}`,
        };

        const labelPanelComp = this.createBean(new FontPanel(params));
        this.axisGroup.addItem(labelPanelComp);
        this.activePanels.push(labelPanelComp);

        this.addAdditionalLabelComps(labelPanelComp, chartAxisThemeOverrides);
    }

    private addAdditionalLabelComps(labelPanelComp: FontPanel, chartAxisThemeOverrides: ChartMenuParamsFactory) {
        this.addLabelPadding(labelPanelComp, chartAxisThemeOverrides);

        const rotationComp = this.createRotationWidget('labelRotation', chartAxisThemeOverrides);
        const autoRotateCb = this.initLabelRotation(rotationComp, chartAxisThemeOverrides);

        labelPanelComp.addItem(autoRotateCb);
        labelPanelComp.addItem(rotationComp);
    }

    private initLabelRotation(rotationComp: AgAngleSelect, chartAxisThemeOverrides: ChartMenuParamsFactory) {
        const chartOptions = chartAxisThemeOverrides.getChartOptions();
        const getRotation = () => chartOptions.getValue<LabelRotation | undefined>('label.rotation');

        // A rotation list is what makes AG Charts pick the first angle at which the labels fit.
        const params = chartAxisThemeOverrides.addValueParams<AgCheckboxParams<AgComponentSelectorType>>(
            'label.rotation',
            { label: this.translate('autoRotate') },
            {
                formatInputValue: (rotation: LabelRotation | undefined) => Array.isArray(rotation),
                parseInputValue: (autoRotate: boolean) => this.toggleAutoRotation(autoRotate, getRotation()),
            }
        );
        const autoRotateCheckbox = this.createBean<GridCheckbox>(new AgCheckbox(params));
        autoRotateCheckbox.onValueChange((autoRotate) => rotationComp.setDisplayed(!autoRotate));

        const autoRotateUpdateFn = () => {
            const autoRotate = Array.isArray(getRotation());
            autoRotateCheckbox.setValue(autoRotate, true);
            autoRotateCheckbox.setDisplayed(this.isGroupedCategoryAxis());
            rotationComp.setDisplayed(!autoRotate);
        };

        this.updateFuncs.push(autoRotateUpdateFn);

        autoRotateUpdateFn();

        return autoRotateCheckbox;
    }

    private toggleAutoRotation(autoRotate: boolean, rotation: LabelRotation | undefined): LabelRotation {
        if (Array.isArray(rotation)) {
            this.prevAutoRotation = rotation;
        } else if (typeof rotation === 'number') {
            this.prevRotation = rotation;
        }
        return autoRotate ? (this.prevAutoRotation ?? DEFAULT_AUTO_ROTATION) : (this.prevRotation ?? 0);
    }

    private createRotationWidget(labelKey: ChartTranslationKey, chartAxisThemeOverrides: ChartMenuParamsFactory) {
        const chartOptions = chartAxisThemeOverrides.getChartOptions();

        const label = this.chartTranslation.translate('labelInDegrees', {
            label: this.chartTranslation.translate(labelKey),
        });
        const angleSelect = new AgAngleSelect(
            chartAxisThemeOverrides.addValueParams<AgAngleSelectParams>(
                'label.rotation',
                { label, labelWidth: 'flex' },
                { formatInputValue: fixedRotation }
            )
        );

        // the axis label rotation needs to be updated when the default category changes in the data panel
        this.updateFuncs.push(() => {
            const rotation = chartOptions.getValue<LabelRotation | undefined>('label.rotation');
            // Silent: a refresh must not write the hidden angle back over an auto-rotation list.
            angleSelect.setValue(fixedRotation(rotation), false, true);
        });

        return this.createBean(angleSelect);
    }

    private isGroupedCategoryAxis(): boolean {
        const axisOptionsType = this.chartOptionsService.getCartesianAxisOptionsProxy(this.axisType).getValue('type');

        if (axisOptionsType === 'grouped-category') {
            return !this.isCategoryAxis();
        }

        return true;
    }

    private addLabelPadding(labelPanelComp: FontPanel, chartAxisThemeOverrides: ChartMenuParamsFactory) {
        const labelPaddingSlider = this.createBean<GridSlider>(
            new AgSlider(chartAxisThemeOverrides.getDefaultSliderParams('label.spacing', 'padding', 30))
        );

        labelPanelComp.addItem(labelPaddingSlider);
    }

    private translate(key: ChartTranslationKey) {
        return this.chartTranslation.translate(key);
    }

    private removeTemplateComponent(component: Component<any>): void {
        _removeFromParent(component.getGui());
        this.destroyBean(component);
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
