import type { TooltipCallbackValues, TooltipSource } from 'ag-grid-community';

import type { AgRichSelect } from './agRichSelect';
import type { RichSelectRow } from './agRichSelectRow';

/** The tooltip of a rich select's value or of one of its list rows. */
export class RichSelectTooltipSource<TValue> implements TooltipSource {
    public valueFormatted: string | undefined;
    public shouldDisplay: (() => boolean) | undefined;

    constructor(
        private readonly comp: AgRichSelect<TValue> | RichSelectRow<TValue>,
        private readonly location: 'richSelectValue' | 'richSelectListItem'
    ) {}

    public getGui(): HTMLElement {
        return this.comp.getGui();
    }

    public getLocation(): 'richSelectValue' | 'richSelectListItem' {
        return this.location;
    }

    /** A list row describes its option element, the row's parent. */
    public getAriaElement(): HTMLElement {
        const eGui = this.comp.getGui();
        return this.location === 'richSelectListItem' ? eGui.parentElement! : eGui;
    }

    /** The value and formatted value a tooltip callback gets; the tooltip text comes from `setTooltipAndRefresh`. */
    public getTooltipCallbackValues(): TooltipCallbackValues {
        return { value: this.comp.getValue(), valueFormatted: this.valueFormatted };
    }

    public shouldDisplayTooltip(): boolean {
        return this.shouldDisplay?.() ?? true;
    }
}
