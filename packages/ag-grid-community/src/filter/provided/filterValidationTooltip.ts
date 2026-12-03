import { _setAriaInvalid } from 'ag-stack';

import type { BeanCollection } from '../../context/context';
import type { TooltipFeature } from '../../tooltip/tooltipFeature';

/**
 * Shows a filter input's validation message in a tooltip beside it. The native bubble (`reportValidity`) is
 * not used: it steals focus, which resets a date segment mid-typing, and it covers the other input of a range.
 */
export class FilterValidationTooltip {
    private tooltip?: TooltipFeature;

    constructor(
        private readonly beans: BeanCollection,
        private readonly eInput: HTMLInputElement,
        /** The inputs of the condition, which the tooltip avoids covering when there is no room beside the input. */
        private readonly getGroupElement: () => HTMLElement | undefined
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

        if (!this.tooltip) {
            const tooltip = this.beans.tooltipSvc?.createTooltip({
                getGui: () => eInput,
                getLocation: () => 'filterValidation',
                getPositionGroupElement: this.getGroupElement,
                getTooltip: () => ({ value: eInput.validationMessage }),
                shouldDisplayTooltip: () => eInput.isConnected && !eInput.disabled && !!eInput.validationMessage,
            });
            if (tooltip) {
                this.tooltip = this.beans.context.createBean(tooltip);
            }
        } else if (messageChanged) {
            this.tooltip.refreshTooltip();
        }
        this.tooltip?.showTooltipOnFocus();
    }

    public hide(): void {
        this.tooltip = this.beans.context.destroyBean(this.tooltip);
    }
}
