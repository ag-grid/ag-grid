import type { TooltipCtrl, TooltipDetails } from 'ag-stack';

import type { AgMenuItemComponent } from './agMenuItemComponent';

export class MenuItemTooltipSource implements TooltipCtrl<'menu', TooltipDetails<'menu'>>, TooltipDetails<'menu'> {
    constructor(
        private readonly menuItem: AgMenuItemComponent<any, any, any, any, any, any, any>,
        public readonly value: string,
        private readonly shouldDisplay: (() => boolean) | undefined,
        private readonly shouldDisplayOnFocus: (() => boolean) | undefined
    ) {}

    public getGui(): HTMLElement {
        return this.menuItem.getGui();
    }

    public getTooltip(): TooltipDetails<'menu'> {
        return this;
    }

    public getLocation(): 'menu' {
        return 'menu';
    }

    public shouldDisplayTooltip(): boolean {
        return this.shouldDisplay?.() !== false;
    }

    public shouldDisplayTooltipOnFocus(): boolean {
        return !this.menuItem.isMouseActivation && this.shouldDisplayOnFocus?.() !== false;
    }
}
