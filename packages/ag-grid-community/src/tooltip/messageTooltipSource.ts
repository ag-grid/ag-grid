import type { TooltipLocation } from './tooltipComponent';
import type { TooltipSource } from './tooltipFeature';

/**
 * A message its owner sets on the feature, such as a validation error, shown over `eGui`.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export class MessageTooltipSource implements TooltipSource {
    constructor(
        private readonly eGui: HTMLElement,
        private readonly location: TooltipLocation,
        private readonly showDelay: number | undefined
    ) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getLocation(): TooltipLocation {
        return this.location;
    }

    public getTooltipShowDelayOverride(): number | undefined {
        return this.showDelay;
    }
}
