import { _addManagedElementListeners } from 'ag-stack';
import type { AgBeanCollection, AgComponentSelector, BaseEvents, BaseProperties, IPropertiesService } from 'ag-stack';

import type { AgInputFieldParams, _AgWidgetSelectorType } from 'ag-grid-community';
import { AgAbstractInputField } from 'ag-grid-community';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgInputRangeParams<
    TComponentSelectorType extends string,
> extends AgInputFieldParams<TComponentSelectorType> {
    min?: number;
    max?: number;
    step?: number;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgInputRange<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
> extends AgAbstractInputField<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    HTMLInputElement,
    string,
    AgInputRangeParams<TComponentSelectorType>
> {
    private min: number;
    private max: number;

    constructor(config?: AgInputRangeParams<TComponentSelectorType>) {
        super(config, 'ag-range-field', 'range');
    }

    public override postConstruct() {
        super.postConstruct();

        const { min, max, step } = this.config;

        if (min != null) {
            this.setMinValue(min);
        }

        if (max != null) {
            this.setMaxValue(max);
        }

        this.setStep(step || 1);
    }

    protected override addInputListeners() {
        _addManagedElementListeners(this, this.eInput, {
            input: (e: any) => {
                const value = e.target.value;

                this.setValue(value);
            },
        });
    }

    public setMinValue(value: number): this {
        this.min = value;

        this.eInput.setAttribute('min', value.toString());

        return this;
    }

    public setMaxValue(value: number): this {
        this.max = value;

        this.eInput.setAttribute('max', value.toString());

        return this;
    }

    public setStep(value: number): this {
        this.eInput.setAttribute('step', value.toString());

        return this;
    }

    public override setValue(value: string, silent?: boolean): this {
        if (this.min != null) {
            value = Math.max(Number.parseFloat(value), this.min).toString();
        }

        if (this.max != null) {
            value = Math.min(Number.parseFloat(value), this.max).toString();
        }

        const ret = super.setValue(value, silent);

        this.eInput.value = value;

        return ret;
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const AgInputRangeSelector: AgComponentSelector<_AgWidgetSelectorType> = {
    selector: 'AG-INPUT-RANGE',
    component: AgInputRange,
};
