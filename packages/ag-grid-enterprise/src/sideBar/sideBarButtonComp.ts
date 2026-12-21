import { RefPlaceholder, _addManagedElementListeners, _setAriaExpanded, _setAriaLabel } from 'ag-stack';

import type { ControlTooltipHost, ElementParams, IconName, ToolPanelDef, TooltipLocation } from 'ag-grid-community';
import { Component, _createIconNoSpan } from 'ag-grid-community';

type SideBarButtonCompEvent = 'toggleButtonClicked';
const SideBarButtonElement: ElementParams = {
    tag: 'div',
    cls: 'ag-side-button',
    role: 'presentation',
    children: [
        {
            tag: 'button',
            ref: 'eToggleButton',
            cls: 'ag-button ag-side-button-button',
            role: 'tab',
            attrs: { type: 'button', tabindex: '-1', 'aria-expanded': 'false' },
            children: [
                {
                    tag: 'div',
                    ref: 'eIconWrapper',
                    cls: 'ag-side-button-icon-wrapper',
                    attrs: { 'aria-hidden': 'true' },
                },
                { tag: 'span', ref: 'eLabel', cls: 'ag-side-button-label' },
            ],
        },
    ],
};
export class SideBarButtonComp extends Component<SideBarButtonCompEvent> implements ControlTooltipHost {
    public readonly eToggleButton: HTMLButtonElement = RefPlaceholder;
    private readonly eIconWrapper: HTMLElement = RefPlaceholder;
    private readonly eLabel: HTMLElement = RefPlaceholder;

    constructor(private readonly toolPanelDef: ToolPanelDef) {
        super();
    }

    public getToolPanelId(): string {
        return this.toolPanelDef.id;
    }

    public postConstruct(): void {
        this.setTemplate(SideBarButtonElement, []);
        this.setLabel();
        this.setIcon();
        const { tooltipKey, tooltipDefault } = this.toolPanelDef;
        if (tooltipKey != null || tooltipDefault != null) {
            this.beans.tooltipSourceSvc?.addControlTooltip(this, this.eToggleButton, 'toolPanel');
        }
        _addManagedElementListeners(this, this.eToggleButton, { click: this.onButtonPressed.bind(this) });
        this.eToggleButton.setAttribute('id', `ag-${this.getCompId()}-button`);
    }

    public getTooltipLocation(): TooltipLocation {
        return 'sideBar';
    }

    public getControlTooltip(): string | undefined {
        const { tooltipKey, tooltipDefault } = this.toolPanelDef;
        return tooltipKey ? this.getLocaleTextFunc()(tooltipKey, tooltipDefault ?? '') : tooltipDefault;
    }

    private setLabel(): void {
        const def = this.toolPanelDef;
        const label = this.getLocaleTextFunc()(def.labelKey, def.labelDefault);

        this.eLabel.textContent = label;
        _setAriaLabel(this.eToggleButton, label);
    }

    private setIcon(): void {
        this.eIconWrapper.insertAdjacentElement(
            'afterbegin',
            _createIconNoSpan(this.toolPanelDef.iconKey as IconName, this.beans)!
        );
    }

    private onButtonPressed(): void {
        this.dispatchLocalEvent({ type: 'toggleButtonClicked' });
    }

    public setSelected(selected: boolean): void {
        this.toggleCss('ag-selected', selected);
        _setAriaExpanded(this.eToggleButton, selected);
    }

    public override destroy(): void {
        this.beans.tooltipSourceSvc?.removeTooltip(this.eToggleButton);
        super.destroy();
    }
}
