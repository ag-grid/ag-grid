import { AgTabGuardFeature, _findTabbableParent, _isVisible, _setAriaLabel } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { AgEventTypeParams } from '../events';
import type { GridOptionsWithDefaults } from '../gridOptionsDefault';
import type { GridOptionsService } from '../gridOptionsService';
import { _isColumnMenuAnchoringEnabled, _isLegacyMenuEnabled } from '../gridOptionsUtils';
import type { ContainerType } from '../interfaces/iAfterGuiAttachedParams';
import type { AgGridCommon } from '../interfaces/iCommon';
import type { IMenuFactory, ShowMenuAfterButtonClickOptions } from '../interfaces/iMenuFactory';
import { _setColMenuVisible } from '../misc/menu/menuService';
import { Component } from '../widgets/component';
import { STOP_PROPAGATION_CALLBACKS } from '../widgets/managedFocusFeature';
import type { PopupService } from '../widgets/popupService';
import type { ColumnNameReader } from './columnFilterService';
import { translateColumnFilterLabel } from './filterAriaLabels';
import { FilterComp } from './filterComp';

export class FilterMenuFactory extends BeanStub implements NamedBean, IMenuFactory {
    beanName = 'filterMenuFactory' as const;

    private popupSvc?: PopupService;

    public wireBeans(beans: BeanCollection): void {
        this.popupSvc = beans.popupSvc;
    }

    private hidePopup?: () => void;
    private activeMenu?: FilterComp;

    public hideActiveMenu(): void {
        this.hidePopup?.();
    }

    public showMenuAfterMouseEvent(
        column: AgColumn | AgProvidedColumnGroup | undefined,
        mouseEvent: MouseEvent | Touch,
        containerType: ContainerType,
        onClosedCallback?: () => void,
        _filtersOnly?: boolean,
        getEventSource?: () => HTMLElement
    ): void {
        if (column && !column.isColumn) {
            // not supported
            return;
        }
        this.showPopup({
            column,
            positionCallback: (eMenu) => {
                this.popupSvc?.positionPopupUnderMouseEvent({
                    additionalParams: { column },
                    type: containerType,
                    mouseEvent,
                    ePopup: eMenu,
                });
            },
            containerType,
            eventSource: mouseEvent.target as HTMLElement,
            isLegacyMenuEnabled: _isLegacyMenuEnabled(this.gos),
            onClosedCallback,
            getEventSource,
        });
    }

    public showMenuAfterButtonClick(
        column: AgColumn | AgProvidedColumnGroup | undefined,
        eventSource: HTMLElement,
        containerType: ContainerType,
        onClosedCallback?: (event?: Event) => void,
        options?: ShowMenuAfterButtonClickOptions
    ): boolean {
        if (column && !column.isColumn) {
            // not supported
            return false;
        }
        let multiplier = -1;
        let alignSide: 'left' | 'right' = 'left';

        const isLegacyMenuEnabled = _isLegacyMenuEnabled(this.gos);
        if (!isLegacyMenuEnabled && this.gos.get('enableRtl')) {
            multiplier = 1;
            alignSide = 'right';
        }
        const nudgeX = isLegacyMenuEnabled ? undefined : 4 * multiplier;
        const nudgeY = isLegacyMenuEnabled ? undefined : 4;

        return this.showPopup({
            column,
            positionCallback: (eMenu) => {
                this.popupSvc?.positionPopupByComponent({
                    type: containerType,
                    eventSource: options?.getEventSource?.() ?? eventSource,
                    ePopup: eMenu,
                    nudgeX,
                    nudgeY,
                    alignSide,
                    keepWithinBounds: true,
                    position: 'under',
                    additionalParams: { column },
                });
            },
            containerType,
            eventSource,
            isLegacyMenuEnabled,
            onClosedCallback,
            suppressCloseOnEventSource: options?.suppressCloseOnEventSource,
            getEventSource: options?.getEventSource,
        });
    }

    private showPopup({
        column,
        positionCallback,
        containerType,
        eventSource,
        isLegacyMenuEnabled,
        onClosedCallback,
        suppressCloseOnEventSource,
        getEventSource,
    }: {
        column: AgColumn | undefined;
        positionCallback: (eMenu: HTMLElement) => void;
        containerType: ContainerType;
        eventSource: HTMLElement;
        isLegacyMenuEnabled: boolean;
        onClosedCallback?: (event?: Event) => void;
        suppressCloseOnEventSource?: boolean;
        getEventSource?: () => HTMLElement;
    }): boolean {
        const comp = column ? this.createBean(new FilterComp(column, 'COLUMN_MENU')) : undefined;
        if (!comp?.hasFilter() || !column) {
            this.destroyBean(comp);
            this.error(57);
            return false;
        }

        const menu = comp.createManagedBean(
            new Component({
                tag: 'div',
                cls: `ag-menu${!isLegacyMenuEnabled ? ' ag-filter-menu' : ''}`,
                role: 'presentation',
            })
        );
        const eMenu = menu.getGui();

        const eFilter = comp.getGui();
        eMenu.appendChild(eFilter);
        const tabGuard = menu.createManagedBean(
            new AgTabGuardFeature<
                BeanCollection,
                GridOptionsWithDefaults,
                AgEventTypeParams,
                AgGridCommon<any, any>,
                GridOptionsService
            >(menu, STOP_PROPAGATION_CALLBACKS)
        );
        tabGuard.initialiseTabGuard({
            focusTrapActive: 'native',
        });

        let hidePopup: () => void;

        const afterGuiDetached = () => comp?.afterGuiDetached();

        const resolveEventSource = getEventSource ?? (eventSource ? () => eventSource : undefined);
        const anchorToElement = _isColumnMenuAnchoringEnabled(this.gos)
            ? (resolveEventSource ?? this.beans.ctrlsSvc.getGridBodyCtrl().eGridBody)
            : undefined;
        const closedCallback = (e: MouseEvent | TouchEvent | KeyboardEvent) => {
            _setColMenuVisible(column, false, 'contextMenu');
            const isKeyboardEvent = e instanceof KeyboardEvent;

            const focusSource = isKeyboardEvent ? resolveEventSource?.() : undefined;
            if (focusSource && _isVisible(focusSource)) {
                const focusableEl = _findTabbableParent(focusSource);
                focusableEl?.focus({ preventScroll: true });
            }
            afterGuiDetached();
            this.destroyBean(comp);
            if (this.activeMenu === comp) {
                this.activeMenu = undefined;
                this.hidePopup = undefined;
            }
            this.dispatchVisibleChangedEvent(false, containerType, column);
            onClosedCallback?.(e);
        };

        const translate = this.getLocaleTextFunc();

        const isColumnMenu = isLegacyMenuEnabled && containerType !== 'columnFilter';
        const getColumnFilterLabel = () => translateColumnFilterLabel(this.beans, column, translate, 'columnFilter');
        const ariaLabel = isColumnMenu ? translate('ariaLabelColumnMenu', 'Column Menu') : getColumnFilterLabel();

        const addPopupRes = this.popupSvc?.addPopup({
            modal: true,
            eChild: eMenu,
            closeOnEsc: true,
            closedCallback,
            positionCallback: () => positionCallback(eMenu),
            anchorToElement,
            eventSourceToIgnore: suppressCloseOnEventSource ? resolveEventSource : undefined,
            ariaLabel,
        });

        if (!addPopupRes) {
            this.destroyBean(comp);
            return false;
        }

        // the filter module registers the column filter service with this factory
        const columnNameReaders = this.beans.colFilter!.columnNameReaders;
        if (!isColumnMenu) {
            const nameReader: ColumnNameReader = {
                refreshColumnName: (namesMayDiffer) => {
                    if (!namesMayDiffer && !column.isHeaderChanged()) {
                        return;
                    }
                    _setAriaLabel(eMenu, getColumnFilterLabel());
                },
            };
            columnNameReaders.add(nameReader);
            comp.addDestroyFunc(() => columnNameReaders.delete(nameReader));
        }

        this.activeMenu = comp;
        this.hidePopup = hidePopup = addPopupRes.hideFunc;

        comp.afterInit().then(() => {
            // need to make sure the filter is present before positioning, as only
            // after filter it is visible can we find out what the width of it is
            positionCallback(eMenu);

            comp.afterGuiAttached({ container: containerType, hidePopup });
        });

        _setColMenuVisible(column, true, 'contextMenu');

        this.dispatchVisibleChangedEvent(true, containerType, column);
        return true;
    }

    private dispatchVisibleChangedEvent(visible: boolean, containerType: ContainerType, column?: AgColumn): void {
        this.eventSvc.dispatchEvent({
            type: 'columnMenuVisibleChanged',
            visible,
            switchingTab: false,
            key: containerType as 'columnMenu' | 'columnFilter' | 'floatingFilter',
            column: column ?? null,
            columnGroup: null,
        });
    }

    public isMenuEnabled(column: AgColumn): boolean {
        // for standard, we show menu if filter is enabled, and the menu is not suppressed by passing an empty array
        return column.isFilterAllowed() && (column.colDef.menuTabs ?? ['filterMenuTab']).includes('filterMenuTab');
    }

    public showMenuAfterContextMenuEvent(): void {
        // not supported in standard menu
    }

    public override destroy(): void {
        this.destroyBean(this.activeMenu);
        super.destroy();
    }
}
