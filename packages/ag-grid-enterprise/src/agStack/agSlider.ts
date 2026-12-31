import type {
    AgBeanCollection,
    AgComponentSelector,
    AgElementParams,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
} from 'ag-stack';
import { RefPlaceholder, _setAriaLabelledBy } from 'ag-stack';

import type { AgInputNumberField, AgLabelParams, LabelAlignment, _AgWidgetSelectorType } from 'ag-grid-community';
import { AgAbstractLabel, AgInputNumberFieldSelector } from 'ag-grid-community';

import type { AgInputRange } from './agInputRange';
import { AgInputRangeSelector } from './agInputRange';
import agSliderCSS from './agSlider.css';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgSliderParams extends AgLabelParams {
    minValue?: number;
    maxValue?: number;
    textFieldWidth?: number;
    step?: number;
    value?: string;
    onValueChange?: (newValue: number) => void;
}

type AgSliderEvent = 'fieldValueChanged';

const AgSliderElement: AgElementParams<_AgWidgetSelectorType> = {
    tag: 'div',
    cls: 'ag-slider',
    children: [
        { tag: 'label', ref: 'eLabel' },
        {
            tag: 'div',
            cls: 'ag-wrapper ag-slider-wrapper',
            children: [
                { tag: 'ag-input-range', ref: 'eSlider' },
                { tag: 'ag-input-number-field', ref: 'eText' },
            ],
        },
    ],
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgSlider<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
> extends AgAbstractLabel<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    AgSliderParams,
    AgSliderEvent
> {
    protected readonly eLabel: HTMLElement = RefPlaceholder;
    private readonly eSlider: AgInputRange<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType
    > = RefPlaceholder;
    private readonly eText: AgInputNumberField<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType
    > = RefPlaceholder;

    protected override labelAlignment: LabelAlignment = 'top';

    constructor(config?: AgSliderParams) {
        super(
            config,
            AgSliderElement as AgElementParams<TComponentSelectorType>,
            [AgInputRangeSelector, AgInputNumberFieldSelector] as AgComponentSelector<TComponentSelectorType>[]
        );
        this.registerCSS(agSliderCSS);
    }

    public override postConstruct() {
        super.postConstruct();
        this.eSlider.addCss('ag-slider-field');
        const { minValue, maxValue, textFieldWidth, step, value, onValueChange } = this.config;
        if (minValue != null) {
            this.setMinValue(minValue);
        }
        if (maxValue != null) {
            this.setMaxValue(maxValue);
        }
        if (textFieldWidth != null) {
            this.setTextFieldWidth(textFieldWidth);
        }
        if (step != null) {
            this.setStep(step);
        }
        if (value != null) {
            this.setValue(value);
        }
        if (onValueChange != null) {
            this.onValueChange(onValueChange);
        }
    }

    public override setLabel(label: HTMLElement | string): this {
        super.setLabel(label);
        this.refreshInputsLabelledBy();

        return this;
    }

    private refreshInputsLabelledBy(): void {
        const label = this.getLabel();
        const labelledBy = label === '' ? '' : this.getLabelId();

        _setAriaLabelledBy(this.eSlider.getInputElement(), labelledBy);
        _setAriaLabelledBy(this.eText.getInputElement(), labelledBy);
    }

    public onValueChange(callbackFn: (newValue: number) => void) {
        this.addManagedListeners(this.eText, {
            fieldValueChanged: () => {
                const textValue = Number.parseFloat(this.eText.getValue()!);
                this.eSlider.setValue(textValue.toString(), true);
                callbackFn(textValue || 0);
            },
        });

        this.addManagedListeners(this.eSlider, {
            fieldValueChanged: () => {
                const sliderValue = this.eSlider.getValue()!;
                this.eText.setValue(sliderValue, true);
                callbackFn(Number.parseFloat(sliderValue));
            },
        });

        return this;
    }

    public setSliderWidth(width: number): this {
        this.eSlider.setWidth(width);
        return this;
    }

    public setTextFieldWidth(width: number): this {
        this.eText.setWidth(width);
        return this;
    }

    public setMinValue(minValue: number): this {
        this.eSlider.setMinValue(minValue);
        this.eText.setMin(minValue);

        return this;
    }

    public setMaxValue(maxValue: number): this {
        this.eSlider.setMaxValue(maxValue);
        this.eText.setMax(maxValue);
        return this;
    }

    public getValue(): string | null | undefined {
        return this.eText.getValue();
    }

    public setValue(value: string, silent?: boolean): this {
        if (this.getValue() === value) {
            return this;
        }

        this.eText.setValue(value, true);
        this.eSlider.setValue(value, true);

        if (!silent) {
            this.dispatchLocalEvent({ type: 'fieldValueChanged' });
        }

        return this;
    }

    public setStep(step: number): this {
        this.eSlider.setStep(step);
        this.eText.setStep(step);
        return this;
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const AgSliderSelector: AgComponentSelector<_AgWidgetSelectorType> = {
    selector: 'AG-SLIDER',
    component: AgSlider,
};
