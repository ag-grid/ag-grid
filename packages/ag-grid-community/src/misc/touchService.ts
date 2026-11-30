import { _isEventFromThisInstance, _isEventSupported, _isIOSUserAgent } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { GridBodyCtrl } from '../gridBodyComp/gridBodyCtrl';
import type { RowContainerEventsFeature } from '../gridBodyComp/rowContainer/rowContainerEventsFeature';
import { _isLegacyMenuEnabled } from '../gridOptionsUtils';
import type { AgColumnHeader } from '../headerRendering/cells/column/agColumnHeader';
import type { AgColumnGroupHeader } from '../headerRendering/cells/columnGroup/agColumnGroupHeader';
import type { GridHeaderCtrl } from '../headerRendering/gridHeaderCtrl';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import { _onCellDoubleClicked } from '../rendering/cell/cellMouseListenerFeature';
import type { LongTapEvent, TapEvent, TouchListenerOptions } from '../widgets/touchListener';
import { TouchListener } from '../widgets/touchListener';

const _shouldOpenHeaderMenuOnLongTap = (
    enableMenu: boolean,
    isHeaderContextMenuEnabled: boolean,
    isLegacyMenuEnabled: boolean
): boolean => isHeaderContextMenuEnabled || (enableMenu && isLegacyMenuEnabled);

export class TouchService extends BeanStub implements NamedBean {
    beanName = 'touchSvc' as const;

    public mockBodyContextMenu(
        ctrl: GridBodyCtrl,
        listener: (mouseListener?: MouseEvent, touch?: Touch, touchEvent?: TouchEvent) => void
    ): void {
        this.mockContextMenu(ctrl, ctrl.eGridViewport, listener, {
            shouldHandleLongTap: () => this.isBodyContextMenuEnabled(),
        });
    }

    public mockHeaderContextMenu(
        ctrl: GridHeaderCtrl,
        listener: (mouseListener?: MouseEvent, touch?: Touch, touchEvent?: TouchEvent) => void
    ): void {
        this.mockContextMenu(ctrl, ctrl.eGui, listener, {
            shouldHandleLongTap: () => !!this.beans.menuSvc?.isHeaderContextMenuEnabled(),
        });
    }

    public mockRowContextMenu(ctrl: RowContainerEventsFeature): void {
        const listener = (mouseListener?: MouseEvent, touch?: Touch, touchEvent?: TouchEvent) => {
            const { rowCtrl, cellCtrl } = ctrl.getControlsForEventTarget(touch?.target ?? null);
            this.beans.contextMenuSvc?.handleContextMenuMouseEvent(undefined, touchEvent, rowCtrl, cellCtrl);
        };
        this.mockContextMenu(ctrl, ctrl.element, listener, {
            shouldHandleLongTap: () => this.isBodyContextMenuEnabled(),
            onLongTapDetected: ({ touchStart, touchEvent }) => {
                ctrl.confirmPendingTouchDown(touchStart.target);
                const { cellCtrl } = ctrl.getControlsForEventTarget(touchStart.target);
                if (cellCtrl?.column) {
                    cellCtrl.dispatchCellContextMenuEvent(touchEvent);
                }
            },
        });
    }

    public handleCellDoubleClick(ctrl: CellCtrl, mouseEvent: MouseEvent): boolean {
        const isDoubleClickOnIPad = () => {
            if (!_isIOSUserAgent() || _isEventSupported('dblclick')) {
                return false;
            }

            const nowMillis = Date.now();
            const res = nowMillis - ctrl.lastIPadMouseClickEvent < 200;
            ctrl.lastIPadMouseClickEvent = nowMillis;

            return res;
        };
        if (isDoubleClickOnIPad()) {
            _onCellDoubleClicked(this.beans, ctrl, mouseEvent);
            mouseEvent.preventDefault(); // if we don't do this, then iPad zooms in

            return true;
        }
        return false;
    }

    public setupForHeader(comp: AgColumnHeader): void {
        const { gos, sortSvc, menuSvc } = this.beans;

        if (gos.get('suppressTouch')) {
            return;
        }
        const { params, eMenu, eFilterButton } = comp;

        // read at the tap: a reused header's column definition can have changed since it was set up
        const shouldHandleLongTap = () =>
            _shouldOpenHeaderMenuOnLongTap(
                comp.params.enableMenu,
                !!menuSvc?.isHeaderContextMenuEnabled(comp.params.column as AgColumn),
                _isLegacyMenuEnabled(gos)
            );
        // a header handling neither gesture leaves the touch, and its click, to the content
        const touchListener = new TouchListener(comp.getGui(), {
            preventClick: true,
            shouldHandleLongTap,
            shouldTrackTouch: () => !!comp.params.enableSorting || shouldHandleLongTap(),
        });
        comp.addDestroyFunc(() => touchListener.destroy());

        const suppressMenuHide = comp.shouldSuppressMenuHide();

        comp.addManagedListeners(touchListener, {
            longTap: (event: LongTapEvent) => comp.params.showColumnMenuAfterMouseClick(event.touchStart),
        });

        if (params.enableSorting) {
            const tapListener = (event: TapEvent) => {
                const target = event.touchStart.target as HTMLElement;
                // When suppressMenuHide is true, a tap on the menu icon or filter button will bubble up
                // to the header container, in that case we should not sort
                if (suppressMenuHide && (eMenu?.contains(target) || eFilterButton?.contains(target))) {
                    return;
                }

                sortSvc.progressSort(params.column as AgColumn, false, 'uiColumnSorted');
            };

            comp.addManagedListeners(touchListener, { tap: tapListener });
        }
    }

    public setupForHeaderGroup(comp: AgColumnGroupHeader): void {
        const params = comp.params;
        if (
            this.beans.menuSvc?.isHeaderContextMenuEnabled(
                params.columnGroup.getProvidedColumnGroup() as AgProvidedColumnGroup
            )
        ) {
            const touchListener = new TouchListener(params.eGridHeader, true);
            const showMenuFn = (event: LongTapEvent) => params.showColumnMenuAfterMouseClick(event.touchStart);
            comp.addManagedListeners(touchListener, { longTap: showMenuFn });
            comp.addDestroyFunc(() => touchListener.destroy());
        }
    }

    public setupForHeaderGroupElement(
        comp: AgColumnGroupHeader,
        eElement: HTMLElement,
        action: (event: MouseEvent) => void
    ): void {
        const touchListener = new TouchListener(eElement, true);

        comp.addManagedListeners(touchListener, { tap: action });
        comp.addDestroyFunc(() => touchListener.destroy());
    }

    private isBodyContextMenuEnabled(): boolean {
        return !!this.beans.contextMenuSvc && !this.gos.get('suppressContextMenu');
    }

    private mockContextMenu(
        ctrl: BeanStub,
        element: HTMLElement,
        listener: (mouseListener?: MouseEvent, touch?: Touch, touchEvent?: TouchEvent) => void,
        options: TouchListenerOptions
    ): void {
        if (this.gos.get('suppressTouch')) {
            return;
        }

        const touchListener = new TouchListener(element, {
            ...options,
            // Preserve iOS's synthetic cell event; elsewhere only claim gestures with an available menu.
            shouldTrackTouch: (event) =>
                (_isIOSUserAgent() || options.shouldHandleLongTap?.() !== false) &&
                _isEventFromThisInstance(this.beans, event),
        });
        const longTapListener = (event: LongTapEvent) => {
            listener(undefined, event.touchStart, event.touchEvent);
        };

        ctrl.addManagedListeners(touchListener, { longTap: longTapListener });
        ctrl.addDestroyFunc(() => touchListener.destroy());
    }
}
