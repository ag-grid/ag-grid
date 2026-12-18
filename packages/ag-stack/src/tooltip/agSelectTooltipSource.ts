import type { TooltipCtrl, TooltipDetails } from '../interfaces/iTooltip';
import { _isHorizontalScrollShowing, _isVerticalScrollShowing } from '../utils/dom';

export class AgSelectTooltipSource implements TooltipCtrl<'select', TooltipDetails<'select'>> {
    constructor(
        private readonly select: {
            getGui(): HTMLElement;
            readonly listComponent: { getValue(): unknown; getDisplayValue(): string | null } | undefined;
        },
        private readonly eDisplayField: HTMLElement
    ) {}

    public getGui(): HTMLElement {
        return this.select.getGui();
    }

    public getLocation(): 'select' {
        return 'select';
    }

    /** The value and display value a tooltip callback receives; the tooltip text comes from `setTooltipAndRefresh`. */
    public getTooltipParams(): { value: unknown; valueFormatted: string | null | undefined } {
        const listComponent = this.select.listComponent;
        return { value: listComponent?.getValue(), valueFormatted: listComponent?.getDisplayValue() };
    }

    public shouldDisplayTooltip(): boolean {
        const eDisplayField = this.eDisplayField;
        return _isHorizontalScrollShowing(eDisplayField) || _isVerticalScrollShowing(eDisplayField);
    }
}
