import { _setDisplayed } from 'ag-stack';

import { _getDateCompDetails } from '../../../components/framework/userCompUtils';
import type { BeanCollection } from '../../../context/context';
import type { ColDef } from '../../../entities/colDef';
import type { IDateComp, IDateParams } from '../../../interfaces/dateComponent';
import type { IAfterGuiAttachedParams } from '../../../interfaces/iAfterGuiAttachedParams';
import { FilterValidationTooltip } from '../filterValidationTooltip';

const CLASS_INPUT_FIELD = '.ag-input-field-input';

/** Provides sync access to async component. Date component can be lazy created - this class encapsulates
 * this by keeping value locally until DateComp has loaded, then passing DateComp the value. */
export class DateCompWrapper {
    private dateComp: IDateComp | null | undefined;
    private tempValue: Date | null;
    private disabled: boolean | null;
    private alive = true;
    private validation?: FilterValidationTooltip;
    private afterGuiAttachedParams?: IAfterGuiAttachedParams;

    constructor(
        private readonly beans: BeanCollection,
        colDef: ColDef,
        dateComponentParams: IDateParams,
        private readonly eParent: HTMLElement,
        onReady?: (comp: DateCompWrapper) => void
    ) {
        const { context, userCompFactory } = beans;
        const compDetails = _getDateCompDetails(userCompFactory, colDef, dateComponentParams);

        compDetails?.newAgStackInstance().then((dateComp) => {
            // because async, check the filter still exists after component comes back
            if (!this.alive) {
                context.destroyBean(dateComp);
                return;
            }

            this.dateComp = dateComp;

            if (!dateComp) {
                return;
            }

            eParent.appendChild(dateComp.getGui());

            dateComp.afterGuiAttached?.(
                this.afterGuiAttachedParams ?? { suppressFocus: dateComponentParams.location === 'filter' }
            );

            const { tempValue, disabled } = this;
            if (tempValue) {
                dateComp.setDate(tempValue);
            }
            if (disabled != null) {
                dateComp.setDisabled?.(disabled);
            }

            onReady?.(this);
        });
    }

    public destroy(): void {
        this.alive = false;
        this.hideValidationTooltip();
        this.dateComp = this.beans.context.destroyBean(this.dateComp);
    }

    public getDate(): Date | null {
        return this.dateComp ? this.dateComp.getDate() : this.tempValue;
    }

    public setDate(value: Date | null): void {
        const dateComp = this.dateComp;
        if (dateComp) {
            dateComp.setDate(value);
        } else {
            this.tempValue = value;
        }
    }

    public setDisabled(disabled: boolean): void {
        if (disabled) {
            this.hideValidationTooltip();
        }
        const dateComp = this.dateComp;
        if (dateComp) {
            dateComp.setDisabled?.(disabled);
        } else {
            this.disabled = disabled;
        }
    }

    public setDisplayed(displayed: boolean) {
        if (!displayed) {
            this.hideValidationTooltip();
        }
        _setDisplayed(this.eParent, displayed);
    }

    public setInputPlaceholder(placeholder: string): void {
        this.dateComp?.setInputPlaceholder?.(placeholder);
    }

    public setInputAriaLabel(label: string): void {
        this.dateComp?.setInputAriaLabel?.(label);
    }

    public afterGuiAttached(params?: IAfterGuiAttachedParams): void {
        this.afterGuiAttachedParams = params;
        this.dateComp?.afterGuiAttached?.(params);
    }

    public updateParams(params: IDateParams): void {
        this.hideValidationTooltip();
        this.dateComp?.refresh?.(params);
    }

    public setCustomValidity(message: string): void {
        const eInput = this.dateComp?.getGui().querySelector<HTMLInputElement>(CLASS_INPUT_FIELD);

        if (eInput && 'setCustomValidity' in eInput) {
            // A custom date component can replace its input, so the helper follows the one it renders now.
            if (this.validation?.eInput !== eInput) {
                this.validation?.hide();
                this.validation = new FilterValidationTooltip(
                    this.beans,
                    eInput,
                    () => this.eParent.parentElement ?? undefined
                );
            }
            this.validation.setMessage(message);
        }
    }

    public hideValidationTooltip(): void {
        this.validation?.hide();
    }

    public getValidity(): ValidityState | undefined {
        return this.dateComp?.getGui().querySelector<HTMLInputElement>(CLASS_INPUT_FIELD)?.validity;
    }
}
