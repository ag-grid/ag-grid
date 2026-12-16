import {
    AgComponentTooltipSource,
    _getActiveDomElement,
    _isHorizontalScrollShowing,
    _isVerticalScrollShowing,
    _isVisible,
} from 'ag-stack';
import type { ITooltipFeature } from 'ag-stack';

import type { BeanCollection } from '../../../context/context';
import type { AgColumn } from '../../../entities/agColumn';
import type { Column } from '../../../interfaces/iColumn';
import type { TooltipLocation } from '../../../tooltip/tooltipComponent';
import type { ResolvedTooltip, TooltipSource, TooltipSourceParams } from '../../../tooltip/tooltipFeature';
import type { Component } from '../../../widgets/component';
import type { GridInputTextField } from '../../../widgets/gridWidgetTypes';

/** A floating filter, or its text field, whose input, possibly replaced over its life, shows the value. */
export type FloatingFilterValueOwner = (Component | GridInputTextField) & {
    getInputElement(): HTMLInputElement | null | undefined;
};

/** The tooltip of a floating filter's value while its input truncates it.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class FloatingFilterValueTooltipSource
    extends AgComponentTooltipSource<TooltipLocation, ResolvedTooltip>
    implements TooltipSource, ResolvedTooltip
{
    public value: string | null | undefined = null;
    public readonly requiresTruncation = true;
    private readonly header: HTMLElement | undefined;
    private readonly tooltipFeature: ITooltipFeature;
    /** The full value, read only while truncated. */
    private fullValue: string | null | undefined;
    private prevInput: HTMLInputElement | null | undefined;
    private prevValue: string;

    /** `readValue` reads a model summary's full text, which its owner can change without changing the input. */
    constructor(
        private readonly owner: FloatingFilterValueOwner,
        private readonly beans: BeanCollection,
        private readonly column: Column,
        private readonly readValue?: () => string | null | undefined
    ) {
        super(owner.getGui());
        this.header = beans.ctrlsSvc
            .getHeaderRowContainerCtrl()
            ?.getFloatingFilterCtrlForColumn(column as AgColumn)?.eGui;
        const input = owner.getInputElement();
        this.prevInput = input;
        this.prevValue = input?.value ?? '';
        this.tooltipFeature = beans.tooltipSourceSvc!.addTooltip(owner, this);
    }

    public getLocation(): TooltipLocation {
        return 'floatingFilter';
    }

    public getTextElement(): HTMLElement {
        return this.owner.getInputElement() ?? this.eGui;
    }

    public getFocusElement(): HTMLElement {
        return this.header ?? this.eGui;
    }

    /** A read-only summary is described from its header cell, which keyboard focus reaches before the input. */
    public override getAriaElement(): HTMLElement {
        const header = this.header;
        return this.owner.getInputElement()?.readOnly && header ? header : this.getTextElement();
    }

    /** A multi floating filter's hidden children share its header as their focus element. */
    public shouldDisplayTooltipOnFocus(): boolean {
        return _getActiveDomElement(this.beans) === this.getAriaElement() && _isVisible(this.getTextElement());
    }

    public getTooltip(): ResolvedTooltip {
        const element = this.getTextElement();
        const truncated = _isHorizontalScrollShowing(element) || _isVerticalScrollShowing(element);
        if (truncated) {
            const readValue = this.readValue;
            this.fullValue ??= readValue ? readValue() : this.owner.getInputElement()?.value;
        }
        this.value = truncated ? this.fullValue : null;
        return this;
    }

    public getTooltipParams(): TooltipSourceParams {
        return { column: this.column };
    }

    /** Refreshes the tooltip when the input or its text changed; always for a model, which can change under a text. */
    public refresh(): void {
        const currentInput = this.owner.getInputElement();
        const value = currentInput?.value ?? '';
        if (this.readValue || this.prevInput !== currentInput || this.prevValue !== value) {
            this.prevInput = currentInput;
            this.prevValue = value;
            this.fullValue = undefined;
            this.tooltipFeature.refreshTooltip();
        }
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _isFloatingFilterValueTooltipEnabled(beans: BeanCollection): boolean {
    return !!beans.tooltipSourceSvc && beans.gos.get('tooltipShowMode') === 'auto';
}
