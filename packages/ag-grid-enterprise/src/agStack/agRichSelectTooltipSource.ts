import type { TooltipCtrl, TooltipDetails } from 'ag-stack';

type RichSelectTooltipLocation = 'richSelectValue' | 'richSelectListItem';

interface RichSelectTooltipComp {
    getGui(): HTMLElement;
    getValue(): unknown;
}

/** The tooltip of a rich select's value or of one of its list rows. */
export class AgRichSelectTooltipSource implements TooltipCtrl<
    RichSelectTooltipLocation,
    TooltipDetails<RichSelectTooltipLocation>
> {
    public valueFormatted: string | undefined;
    public shouldDisplay: (() => boolean) | undefined;

    constructor(
        private readonly comp: RichSelectTooltipComp,
        private readonly location: RichSelectTooltipLocation
    ) {}

    public getGui(): HTMLElement {
        return this.comp.getGui();
    }

    public getLocation(): RichSelectTooltipLocation {
        return this.location;
    }

    /** A list row describes its option element, the row's parent. */
    public getAriaElement(): HTMLElement {
        const eGui = this.comp.getGui();
        return this.location === 'richSelectListItem' ? eGui.parentElement! : eGui;
    }

    /** The value and formatted value a tooltip callback gets; the tooltip text comes from `setTooltipAndRefresh`. */
    public getTooltipCallbackValues(): { value: unknown; valueFormatted: string | undefined } {
        return { value: this.comp.getValue(), valueFormatted: this.valueFormatted };
    }

    public shouldDisplayTooltip(): boolean {
        return this.shouldDisplay?.() ?? true;
    }
}
