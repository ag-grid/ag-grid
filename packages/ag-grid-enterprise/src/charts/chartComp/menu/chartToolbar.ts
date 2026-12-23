import { RefPlaceholder, _addManagedElementListeners, _clearElement } from 'ag-stack';

import type { BeanCollection, ChartToolbarMenuItemOptions, ElementParams, IconName } from 'ag-grid-community';
import { Component, _createElement, _createIconNoSpan } from 'ag-grid-community';

import type { ChartTranslationKey, ChartTranslationService } from '../services/chartTranslationService';

interface ChartToolbarButton {
    buttonName: ChartToolbarMenuItemOptions;
    iconName: IconName;
    callback: (eventSource: HTMLElement) => void;
}

const ChartToolbarElement: ElementParams = { tag: 'div', ref: 'eMenu', cls: 'ag-chart-menu' };

export class ChartToolbar extends Component {
    private chartTranslation: ChartTranslationService;

    public wireBeans(beans: BeanCollection): void {
        this.chartTranslation = beans.chartTranslation as ChartTranslationService;
    }

    private readonly eMenu: HTMLButtonElement = RefPlaceholder;

    private buttonListenersDestroyFuncs: ((() => null) | undefined)[] = [];

    constructor() {
        super(ChartToolbarElement);
    }

    public updateParams(params: { buttons: ChartToolbarButton[] }): void {
        const { buttons } = params;
        this.createButtons(buttons);
    }

    private createButtons(buttons: ChartToolbarButton[]): void {
        for (const func of this.buttonListenersDestroyFuncs) {
            func?.();
        }
        this.buttonListenersDestroyFuncs = [];

        const menuEl = this.eMenu;
        _clearElement(menuEl);

        for (const buttonConfig of buttons) {
            const { buttonName, iconName, callback } = buttonConfig;
            const buttonEl = this.createButton(iconName);

            const tooltipTitle = this.chartTranslation.translate(
                (buttonName + 'ToolbarTooltip') as ChartTranslationKey
            );
            if (tooltipTitle && buttonEl instanceof HTMLElement) {
                buttonEl.title = tooltipTitle;
            }

            this.buttonListenersDestroyFuncs.push(
                ..._addManagedElementListeners(this, buttonEl, {
                    click: (event: MouseEvent) => callback(event.currentTarget as HTMLElement),
                })
            );

            menuEl.appendChild(buttonEl);
        }
    }

    private createButton(iconName: IconName): Element {
        const buttonEl = _createIconNoSpan(iconName, this.beans)!;
        buttonEl.classList.add('ag-chart-menu-icon');

        const wrapperEl = _createElement({
            tag: 'button',
            attrs: { type: 'button' },
            cls: 'ag-button ag-chart-menu-toolbar-button',
        });
        wrapperEl.appendChild(buttonEl);
        return wrapperEl;
    }

    public override destroy(): void {
        this.buttonListenersDestroyFuncs = [];
        super.destroy();
    }
}
