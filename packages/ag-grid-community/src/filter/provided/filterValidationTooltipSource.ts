import { _setAriaInvalid } from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { ResolvedTooltip, TooltipFeature, TooltipSource } from '../../tooltip/tooltipFeature';

const SIDE_PLACEMENT = { maxWidth: 300, minWidth: 200 };

/**
 * Shows a filter input's validation message in a tooltip beside it. The native bubble (`reportValidity`) is
 * not used: it steals focus, which resets a date segment mid-typing, and it covers the other input of a range.
 */
export class FilterValidationTooltipSource implements TooltipSource, ResolvedTooltip {
    public readonly sidePlacement = SIDE_PLACEMENT;
    public value = '';
    private tooltipFeature?: TooltipFeature;

    constructor(
        private readonly beans: BeanCollection,
        public readonly eInput: HTMLInputElement,
        /** Its parent holds the condition's inputs, which the tooltip avoids covering without room beside the input. */
        private readonly eInGroup: HTMLElement
    ) {}

    public setMessage(message: string): void {
        const eInput = this.eInput;
        const isInvalid = message.length > 0;
        const messageChanged = eInput.validationMessage !== message;
        eInput.setCustomValidity(message);
        _setAriaInvalid(eInput, isInvalid);

        if (!isInvalid) {
            this.hide();
            return;
        }

        let tooltipFeature = this.tooltipFeature;
        if (!tooltipFeature) {
            tooltipFeature = this.beans.tooltipSvc?.createTooltip(this);
            this.tooltipFeature = tooltipFeature;
        } else if (messageChanged) {
            tooltipFeature.refreshTooltip();
        }
        tooltipFeature?.showTooltipOnFocus();
    }

    public hide(): void {
        this.tooltipFeature = this.beans.context.destroyBean(this.tooltipFeature);
    }

    public getGui(): HTMLElement {
        return this.eInput;
    }

    public getLocation(): 'filterValidation' {
        return 'filterValidation';
    }

    public getPositionGroupElement(): HTMLElement | undefined {
        return this.eInGroup.parentElement ?? undefined;
    }

    public getTooltip(): ResolvedTooltip {
        this.value = this.eInput.validationMessage;
        return this;
    }

    public shouldDisplayTooltip(): boolean {
        const eInput = this.eInput;
        return eInput.isConnected && !eInput.disabled && !!eInput.validationMessage;
    }
}
