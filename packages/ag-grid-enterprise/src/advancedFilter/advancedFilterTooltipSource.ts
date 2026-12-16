import type { TooltipSource } from 'ag-grid-community';

export class AdvancedFilterTooltipSource implements TooltipSource {
    constructor(private readonly eGui: HTMLElement) {}

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public getLocation(): 'advancedFilter' {
        return 'advancedFilter';
    }

    public getTooltipShowDelayOverride(): number {
        return 1000;
    }
}
