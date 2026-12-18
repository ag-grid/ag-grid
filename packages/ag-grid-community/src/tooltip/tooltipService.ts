import { BaseTooltipService, _isTooltipPosition } from 'ag-stack';
import type { IComponent, TooltipSourceEntry } from 'ag-stack';

import { _getTooltipCompDetails } from '../components/framework/userCompUtils';
import type { NamedBean } from '../context/bean';
import type { BeanCollection } from '../context/context';
import { isColumn } from '../entities/agColumn';
import type { ColDef, ColGroupDef } from '../entities/colDef';
import type { AgEventTypeParams } from '../events';
import type { GridOptionsWithDefaults } from '../gridOptionsDefault';
import type { GridOptionsService } from '../gridOptionsService';
import { _getDomData } from '../gridOptionsUtils';
import type { AbstractHeaderCellCtrl } from '../headerRendering/cells/abstractCell/abstractHeaderCellCtrl';
import { DOM_DATA_KEY_HEADER_CTRL } from '../headerRendering/cells/abstractCell/abstractHeaderCellCtrl';
import type { AgGridCommon, WithoutGridCommon } from '../interfaces/iCommon';
import type { PopupPositionParams } from '../interfaces/iPopupPositionParams';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import {
    DOM_DATA_KEY_CELL_CTRL,
    _getCellCtrlForEventTarget,
    _getRowCtrlForEventTarget,
} from '../rendering/renderUtils';
import type { LongTapEvent } from '../widgets/touchListener';
import { TouchListener } from '../widgets/touchListener';
import { CellMessageTooltipSource } from './cellMessageTooltipSource';
import type {
    BuiltInTooltipControl,
    ITooltipParams,
    TooltipCallbackParams,
    TooltipLocation,
    TooltipPosition,
    TooltipPositionParams,
} from './tooltipComponent';
import type { ResolvedTooltip, TooltipSource, TooltipSourceParams } from './tooltipFeature';

const COMPATIBILITY_MOUSE_EVENT_WINDOW_MS = 800;

/** Shows the grid's tooltips on hover, focus or long touch. */
export class TooltipService
    extends BaseTooltipService<
        BeanCollection,
        GridOptionsWithDefaults,
        AgEventTypeParams,
        AgGridCommon<any, any>,
        GridOptionsService,
        ITooltipParams,
        ResolvedTooltip,
        TooltipLocation
    >
    implements NamedBean
{
    private isContextMenuOpen = false;

    private lastTouchEventTime = 0;
    private lastTouchPath: EventTarget[] | undefined;

    public override postConstruct(): void {
        super.postConstruct();
        this.addManagedEventListeners({
            columnMoved: () => this.dismissTooltip(),
            contextMenuVisibleChanged: ({ visible }) => {
                this.isContextMenuOpen = visible;
                if (!visible) {
                    return;
                }
                if (this.owner?.ctrl.getLocation?.() !== 'menu') {
                    this.hideTooltip(true, true);
                }
                // A tooltip still fading out must not show over the menu.
                for (const popup of this.beans.popupSvc!.getActivePopups()) {
                    if (popup.classList.contains('ag-tooltip-hiding')) {
                        popup.style.display = 'none';
                    }
                }
            },
        });
    }

    /** Routes `container`'s long presses too. */
    public override listenIn(container: HTMLElement): () => void {
        const stopListening = super.listenIn(container);
        let touchPath: EventTarget[] = [];
        let pressed: TooltipSourceEntry<TooltipLocation, ResolvedTooltip> | undefined;
        const touchListener = new TouchListener(container, {
            capture: true,
            // Tooltips must not steal the long press from context menu / column menu listeners.
            yieldsLongTap: true,
            shouldTrackTouch: (event) => {
                // A long press yielded to another listener is never consumed.
                pressed = undefined;
                const path = this.recordTouch(event);
                if (!path) {
                    return false;
                }
                // composedPath is only available during dispatch, not when the long-press timer runs.
                touchPath = path;
                return true;
            },
            getLongTapTarget: () => {
                for (const element of touchPath as Element[]) {
                    pressed = this.findShowableSource(element);
                    if (pressed) {
                        return element;
                    }
                }
                return undefined;
            },
        });
        touchListener.addEventListener('longTap', (event: LongTapEvent) => {
            const entry = pressed;
            pressed = undefined;
            if (entry) {
                this.prepareToShowTooltip(entry, event.touchStart, 0);
            }
        });
        // A listener per call, as the DOM merges one added again and another holder's remover would drop it.
        const recordTouch = (event: TouchEvent): void => {
            this.recordTouch(event);
        };
        const options = { capture: true, passive: true };
        container.addEventListener('touchend', recordTouch, options);
        container.addEventListener('touchcancel', recordTouch, options);
        return () => {
            stopListening();
            touchListener.destroy();
            container.removeEventListener('touchend', recordTouch, true);
            container.removeEventListener('touchcancel', recordTouch, true);
        };
    }

    /** Records a touch on a source for the compatibility mouse events after it; its path, else undefined. */
    private readonly recordTouch = (event: TouchEvent): EventTarget[] | undefined => {
        if (this.gos.get('suppressTouch')) {
            return undefined;
        }
        const path = event.composedPath();
        const environment = this.beans.environment;
        // A nested grid owns its touches; a container mounted outside the grid root carries no instance.
        if (
            environment.isElementInThisInstance(event.currentTarget as HTMLElement) &&
            !environment.isElementInThisInstance(path[0] as HTMLElement)
        ) {
            return undefined;
        }
        const len = path.length;
        let i = 0;
        while (i < len && !this.getSources(path[i] as Node)) {
            ++i;
        }
        if (i === len) {
            return undefined;
        }
        this.lastTouchEventTime = Date.now();
        this.lastTouchPath = path;
        return path;
    };

    /** A recent touch's compatibility mouse event on the touched element; a real hover elsewhere still shows. */
    protected override isCompatibilityMouseEvent(sourceElement: HTMLElement): boolean {
        const path = this.lastTouchPath;
        if (!path) {
            return false;
        }
        if (Date.now() - this.lastTouchEventTime >= COMPATIBILITY_MOUSE_EVENT_WINDOW_MS) {
            // An expired path must not keep the touched DOM alive.
            this.lastTouchPath = undefined;
            return false;
        }
        const target = path[0];
        return path.includes(sourceElement) || (target instanceof Node && target.contains(sourceElement));
    }

    /** Cell, header, control and deferred item tooltip features are created here, on a first hover, focus or touch. */
    protected override getSources(node: Node): TooltipSourceEntry<TooltipLocation, ResolvedTooltip> | undefined {
        const sources = this.readSources(node);
        if (sources) {
            return sources;
        }
        const tooltipSourceSvc = this.beans.tooltipSourceSvc;
        const created = tooltipSourceSvc ? tooltipSourceSvc.createFeatureFor(node) : this.addCellMessageTooltip(node);
        return created ? this.readSources(node) : undefined;
    }

    /** Without the default tooltips, a cell still shows its formula and validation errors. */
    private addCellMessageTooltip(node: Node): boolean {
        const ctrl: CellCtrl | null | undefined = _getDomData(this.gos, node, DOM_DATA_KEY_CELL_CTRL);
        if (!ctrl || ctrl.tooltipFeature) {
            return false;
        }
        ctrl.tooltipFeature = this.createTooltip(new CellMessageTooltipSource(this.beans, ctrl, ctrl.eGui));
        return true;
    }

    protected override isTooltipAllowed(ctrl: TooltipSource): boolean {
        return !this.isContextMenuOpen || ctrl.getLocation?.() === 'menu';
    }

    protected override getTooltipPosition(
        ctrl: TooltipSource,
        tooltip: ResolvedTooltip,
        sourceParams: TooltipSourceParams | undefined,
        trigger: 'hover' | 'focus'
    ): TooltipPosition {
        const gos = this.gos;
        const configured = gos.get('tooltipPosition');
        let position = configured;
        if (typeof configured === 'function') {
            const params = this.getCallbackParams(ctrl, tooltip, sourceParams) as TooltipPositionParams;
            params.trigger = trigger;
            position = configured(params);
        }
        if (_isTooltipPosition(position)) {
            return position;
        }
        const defaultPosition = ctrl.getDefaultTooltipPosition?.();
        if (defaultPosition) {
            return defaultPosition;
        }
        if (ctrl.sidePlacement) {
            return gos.get('enableRtl') ? 'left' : 'right';
        }
        return super.getTooltipPosition(ctrl, tooltip, sourceParams, trigger);
    }

    protected override getTooltipInteraction(
        entry: TooltipSourceEntry<TooltipLocation, ResolvedTooltip>,
        tooltip?: ResolvedTooltip,
        sourceParams?: TooltipSourceParams
    ): boolean {
        const ctrl = entry.ctrl;
        // A side-placed tooltip is plain text.
        if (ctrl.sidePlacement) {
            return false;
        }
        const configured = this.gos.get('tooltipInteraction');
        if (typeof configured !== 'function') {
            return !!configured;
        }
        if (!tooltip) {
            tooltip = this.getTooltipDetails(entry);
            sourceParams = tooltip && ctrl.getTooltipParams?.();
        }
        return !!tooltip && configured(this.getCallbackParams(ctrl, tooltip, sourceParams));
    }

    /** A new object per call, as it goes to user code. */
    private getCallbackParams(
        ctrl: TooltipSource,
        tooltip: ResolvedTooltip,
        sourceParams: TooltipSourceParams | undefined
    ): TooltipCallbackParams {
        const params: WithoutGridCommon<TooltipCallbackParams> = {
            location: this.getLocation(ctrl, tooltip),
            value: tooltip.value,
            ...sourceParams,
            ...ctrl.getTooltipCallbackValues?.(),
        };
        const control = ctrl.control as BuiltInTooltipControl | undefined;
        if (control) {
            params.control = control;
        }
        return this.gos.addCommon(params);
    }

    protected override onAncestorScroll(event: Event): void {
        // The grid viewport's own scrolling suspends and resumes through bodyScroll / bodyScrollEnd instead.
        if (event.target !== this.beans.ctrlsSvc.getGridBodyCtrl()?.eGridViewport) {
            super.onAncestorScroll(event);
        }
    }

    protected override getAriaDescription(ctrl: TooltipSource, tooltip: ResolvedTooltip): string | undefined {
        const getDescription = this.gos.get('getTooltipAriaDescription');
        const description = getDescription?.(this.getParams(ctrl, tooltip, ctrl.getTooltipParams?.()));
        return description === undefined ? super.getAriaDescription(ctrl, tooltip) : (description ?? undefined);
    }

    protected override getTooltipDefinition(ctrl: TooltipSource): ColDef | ColGroupDef | undefined {
        return ctrl.getTooltipComponentDefinition?.();
    }

    protected override createTooltipComp(
        ctrl: TooltipSource,
        params: ITooltipParams<any, any, any>,
        _tooltip: ResolvedTooltip,
        callback: (comp: IComponent<ITooltipParams<any, any, any>>) => void
    ): void {
        if (ctrl.createTooltipComp) {
            ctrl.createTooltipComp(params, callback);
            return;
        }
        const userDetails = _getTooltipCompDetails(this.beans.userCompFactory, params, this.getTooltipDefinition(ctrl));
        userDetails?.newAgStackInstance().then(callback);
    }

    protected override getPopupPositionParams(position: TooltipPosition, params: ITooltipParams): PopupPositionParams {
        const column = params.column;
        return {
            column: column && isColumn(column) ? column : undefined,
            rowNode: params.node,
            tooltipLocation: params.location,
            tooltipPosition: position,
        };
    }

    protected override getTooltipSourceRect(ctrl: TooltipSource, eventSource: HTMLElement) {
        const rect = super.getTooltipSourceRect(ctrl, eventSource);
        const beans = this.beans;
        const gos = beans.gos;
        const headerCtrl = _getDomData(gos, eventSource, DOM_DATA_KEY_HEADER_CTRL) as
            AbstractHeaderCellCtrl | undefined;
        const column = headerCtrl?.column ?? _getCellCtrlForEventTarget(gos, eventSource)?.column;
        const rowNode = _getRowCtrlForEventTarget(gos, eventSource)?.rowNode;
        const scrollingColumn = column && !column.pinned;
        const scrollingRow = rowNode && !rowNode.rowPinned && !rowNode.sticky;
        if (!scrollingColumn && !scrollingRow) {
            return rect;
        }
        const bodyCtrl = beans.ctrlsSvc.getGridBodyCtrl();
        const viewport = bodyCtrl.eGridViewport;
        const bounds = viewport.getBoundingClientRect();
        // Pinned columns and pinned or sticky rows occlude scrolling sources without clipping their DOM ancestors.
        if (scrollingColumn) {
            const scale = viewport.offsetWidth ? bounds.width / viewport.offsetWidth : 1;
            const left = bounds.left + viewport.clientLeft * scale;
            rect.left = Math.max(rect.left, left + beans.visibleCols.leftWidth * scale);
            rect.right = Math.min(rect.right, left + (viewport.clientWidth - beans.visibleCols.rightWidth) * scale);
        }
        if (scrollingRow) {
            const scale = viewport.offsetHeight ? bounds.height / viewport.offsetHeight : 1;
            const top = bounds.top + viewport.clientTop * scale;
            rect.top = Math.max(rect.top, top + (bodyCtrl.getTopPinnedRowsOffset() + bodyCtrl.stickyTopHeight) * scale);
            rect.bottom = Math.min(
                rect.bottom,
                top +
                    (viewport.clientHeight - bodyCtrl.getBottomPinnedRowsOffset() - bodyCtrl.stickyBottomHeight) * scale
            );
        }
        return rect;
    }
}
