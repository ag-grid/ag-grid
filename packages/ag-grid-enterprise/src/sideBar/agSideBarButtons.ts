import { _addManagedElementListeners, _clearElement } from 'ag-stack';

import type { AgEvent, ComponentSelector, ElementParams, ToolPanelDef } from 'ag-grid-community';
import { Component } from 'ag-grid-community';

import { SideBarButtonComp } from './sideBarButtonComp';

export interface SideBarButtonClickedEvent extends AgEvent<'sideBarButtonClicked'> {
    toolPanelId: string;
}

type AgSideBarButtonsEvent = 'sideBarButtonClicked';

const SideBarElement: ElementParams = { tag: 'div', cls: 'ag-side-buttons', role: 'tablist' };
export class AgSideBarButtons extends Component<AgSideBarButtonsEvent> {
    private buttonComps: SideBarButtonComp[] = [];

    constructor() {
        super(SideBarElement);
    }

    public postConstruct(): void {
        _addManagedElementListeners(this, this.getFocusableElement(), {
            focusin: (event) => {
                const focused = this.buttonComps.find((comp) => comp.eToggleButton === event.target);
                if (focused) {
                    this.setTabStop(focused);
                }
            },
        });
    }

    private setTabStop(tabStop: SideBarButtonComp): void {
        for (const comp of this.buttonComps) {
            comp.eToggleButton.tabIndex = comp === tabStop ? this.gos.get('tabIndex') : -1;
        }
    }

    public setActiveButton(id: string | undefined): void {
        for (const comp of this.buttonComps) {
            const selected = id === comp.getToolPanelId();
            comp.setSelected(selected);
            if (selected) {
                this.setTabStop(comp);
            }
        }
    }

    public addButtonComp(def: ToolPanelDef): SideBarButtonComp {
        const buttonComp = this.createBean(new SideBarButtonComp(def));
        this.buttonComps.push(buttonComp);
        this.appendChild(buttonComp);
        if (this.buttonComps.length === 1) {
            this.setTabStop(buttonComp);
        }

        buttonComp.addEventListener('toggleButtonClicked', () => {
            this.dispatchLocalEvent({
                type: 'sideBarButtonClicked',
                toolPanelId: def.id,
            });
        });

        return buttonComp;
    }

    public clearButtons(): void {
        this.buttonComps = this.destroyBeans(this.buttonComps);
        _clearElement(this.getGui());
    }

    public override destroy(): void {
        this.clearButtons();
        super.destroy();
    }
}

export const AgSideBarButtonsSelector: ComponentSelector = {
    selector: 'AG-SIDE-BAR-BUTTONS',
    component: AgSideBarButtons,
};
