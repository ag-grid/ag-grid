import type { TooltipCtrl, TooltipDetails } from '../interfaces/iTooltip';
import { _isHorizontalScrollShowing } from '../utils/dom';

/** One per list item, so the item allocates no tooltip closures. */
export class AgListItemTooltipSource<TValue>
    implements TooltipCtrl<'listItem', TooltipDetails<'listItem'>>, TooltipDetails<'listItem'>
{
    constructor(
        private readonly eGui: HTMLElement,
        private readonly eText: HTMLElement,
        public readonly value: string,
        private readonly itemValue: TValue
    ) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getLocation(): 'listItem' {
        return 'listItem';
    }

    public getTooltip(): TooltipDetails<'listItem'> {
        return this;
    }

    public getTooltipParams(): { value: TValue; valueFormatted: string } {
        return { value: this.itemValue, valueFormatted: this.value };
    }

    /** Only an item whose text cannot be fully displayed shows a tooltip. */
    public shouldDisplayTooltip(): boolean {
        return _isHorizontalScrollShowing(this.eText);
    }
}
