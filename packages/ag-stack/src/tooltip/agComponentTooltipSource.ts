import type { TooltipCtrl, TooltipDetails } from '../interfaces/iTooltip';
import { _getAriaLabel } from '../utils/aria';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export abstract class AgComponentTooltipSource<
    TLocation extends string = string,
    TDetails extends TooltipDetails<TLocation> = TooltipDetails<TLocation>,
> implements TooltipCtrl<TLocation, TDetails> {
    public getAriaElement?(): HTMLElement;

    constructor(protected readonly eGui: HTMLElement) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getTooltipAccessibleName(): string | null {
        return _getAriaLabel(this.getAriaElement?.() ?? this.eGui);
    }

    public abstract getLocation(): TLocation;

    public abstract getTooltip(): TDetails;
}
