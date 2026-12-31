import { _getAriaLabel } from 'ag-stack';

import type { TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSource } from './tooltipFeature';

/** A tooltip source on a component's element, named by its aria label. */
export abstract class ComponentTooltipSource implements TooltipSource {
    public getAriaElement?(): HTMLElement;

    constructor(protected readonly eGui: HTMLElement) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getTooltipAccessibleName(): string | null {
        return _getAriaLabel(this.getAriaElement?.() ?? this.eGui);
    }

    public abstract getLocation(): TooltipLocation;

    public abstract getTooltip(): ResolvedTooltip;
}
