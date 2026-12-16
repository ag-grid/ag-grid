import { _isHorizontalScrollShowing } from 'ag-stack';

import type { ResolvedTooltip, TooltipSource } from 'ag-grid-community';

export class CalculatedColumnAutocompleteRowTooltipSource implements TooltipSource, ResolvedTooltip {
    public value: string | null = null;

    constructor(private readonly eGui: HTMLElement) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getAriaElement(): HTMLElement {
        return this.eGui.parentElement!;
    }

    public getTooltip(): ResolvedTooltip {
        return this;
    }

    public getLocation(): 'calculatedColumnAutocomplete' {
        return 'calculatedColumnAutocomplete';
    }

    /** Mirrors AgListItem: a tooltip that only shows when the row text is truncated. */
    public shouldDisplayTooltip(): boolean {
        const label = this.eGui.lastElementChild as HTMLElement;
        const segments = label.children;
        let truncated = _isHorizontalScrollShowing(label);
        for (let i = 0, len = segments.length; !truncated && i < len; ++i) {
            truncated = _isHorizontalScrollShowing(segments[i] as HTMLElement);
        }
        return truncated;
    }
}
