import type { TooltipSource } from '../tooltip/tooltipFeature';

export class FilterApplyButtonTooltipSource implements TooltipSource {
    constructor(private readonly eButton: HTMLElement) {}

    public getGui(): HTMLElement {
        return this.eButton;
    }

    public getLocation(): 'filter' {
        return 'filter';
    }

    public getTooltipShowDelayOverride(): number {
        return 1000;
    }
}
