import { AgAbstractBean } from '../core/agAbstractBean';
import type { AgBeanCollection } from '../interfaces/agBeanCollection';
import type { BaseEvents } from '../interfaces/baseEvents';
import type { BaseProperties } from '../interfaces/baseProperties';
import type { IComponent } from '../interfaces/iComponent';
import type { ICommonSource, WithoutCommon } from '../interfaces/iEvent';
import type { IPropertiesService } from '../interfaces/iProperties';
import type { TooltipCtrl, TooltipDetails } from '../interfaces/iTooltip';
import { getTooltipSourceRect, isSourceClipped, positionPopupForTooltip } from '../popup/tooltipPopupPositioning';
import type { TooltipPosition } from '../popup/tooltipPositionUtils';
import { _getAriaDescribedBy, _setAriaDescribedBy, _setAriaHidden, _setAriaRole } from '../utils/aria';
import { _getDocument, _getShadowHost } from '../utils/document';
import { _observeResize, _throttleToFrame } from '../utils/dom';
import { _addManagedElementListeners, _isElementOnListenerPath, _isPointInside } from '../utils/event';
import { _findFocusableElements } from '../utils/focus';
import { AgListItemTooltipSource } from './agListItemTooltipSource';
import { AgSelectTooltipSource } from './agSelectTooltipSource';
import { AgTooltipFeature } from './agTooltipFeature';
import { isPointInTooltipGap } from './tooltipHoverGap';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface BaseTooltipParams<TLocation extends string, TValue = any> {
    location: TLocation;
    /** The value to be rendered by the tooltip. */
    value?: TValue | null;
    /** A callback function that hides the tooltip */
    hideTooltipCallback?: () => void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface TooltipSourceEntry<
    TLocation extends string = any,
    TTooltip extends TooltipDetails<TLocation> = TooltipDetails<TLocation>,
> {
    /** The source registered before this one on the same element. */
    nextTooltipSource: TooltipSourceEntry<TLocation, TTooltip> | undefined;
    /** The source registered before this one on the same separate focus element. */
    nextFocusSource: TooltipSourceEntry<TLocation, TTooltip> | undefined;
    /** Whether keyboard focus or a list highlight is on it; both can be at once, as a list's own input keeps focus. */
    focused: boolean;
    /** The hidden text its aria element is described by while focused. */
    focusDescription: { element: HTMLElement; source: HTMLElement } | undefined;
    /** Whether a click or key dismissed its tooltip, until the pointer or focus comes back to it. */
    dismissed: boolean;
    /** Whether the service is refreshing it, so a refresh its tooltip callbacks start does nothing. */
    refreshing: boolean;
    readonly ctrl: TooltipCtrl<TLocation, TTooltip>;
    getLatestTooltip(): TTooltip;
    isAlive(): boolean;
}

type SourceChain = 'nextTooltipSource' | 'nextFocusSource';

/** A source element: each instance's latest source sits under its service's key, linked to the earlier ones. */
type TooltipSourceNode = Node & { [sourceKey: symbol]: TooltipSourceEntry | undefined };
type RoutedEvent = Event & { [routedKey: symbol]: Node | undefined };

const SHOW_SWITCH_TOOLTIP_DIFF = 1000;
const FADE_OUT_TOOLTIP_TIMEOUT = 1000;
const TOOLTIP_LEAVE_DELAY = 100;
/** Captured, as `mouseenter` and `mouseleave` do not bubble and a click dismisses a control before its handlers run. */
const SOURCE_EVENTS = ['mouseenter', 'mouseleave', 'mousemove', 'mousedown', 'keydown', 'click', 'focusin', 'focusout'];
let tooltipIdSequence = 0;

/**
 * Shows the instance's one tooltip at a time. Sources are entries stored on their elements; listeners on the root
 * and on each detached styled root route pointer, keyboard and focus events to them.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export abstract class BaseTooltipService<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties> & ICommonSource<TCommon>,
    TTooltipParams extends BaseTooltipParams<TLocation>,
    TTooltip extends TooltipDetails<TLocation>,
    TLocation extends string,
> extends AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService> {
    public readonly beanName = 'tooltipSvc' as const;
    public readonly AgSelectTooltipSource = AgSelectTooltipSource;
    public readonly AgListItemTooltipSource = AgListItemTooltipSource;
    private readonly key = Symbol('agTooltipSource');
    /** Sources whose keyboard focus lands on an element outside them are also found from that element. */
    private readonly focusKey = Symbol('agTooltipFocusSource');
    /** Marks an event with the innermost node it was routed from; per instance, so a nested grid routes its own. */
    private readonly routedKey = Symbol('agTooltipRouted');

    /** The source whose tooltip is waiting or showing. */
    protected owner: TooltipSourceEntry<TLocation, TTooltip> | undefined;
    /** What the owner's tooltip shows, its component maybe still being created; none while it waits to show. */
    private shownParams: TTooltipParams | undefined;
    /** The source's params `shownParams` was built from. */
    protected shownSourceParams: Readonly<Record<string, unknown>> | undefined;
    private shownDefinition: unknown;
    /** Sources under the pointer, outermost first. */
    private readonly hovered: TooltipSourceEntry<TLocation, TTooltip>[] = [];
    /** A source the pointer crossed on its way to the tooltip, shown if the pointer stays. */
    private graceSource: TooltipSourceEntry<TLocation, TTooltip> | undefined;
    private graceTimeout: number | undefined;

    private lastHideTime: number | undefined;
    private lastMouseX: number | undefined;
    private lastMouseY: number | undefined;
    private lastMouseEvent: MouseEvent | Touch | undefined = undefined;
    private interactionEnabled = false;
    private tooltipHovered = false;
    private gapDeparture: { x: number; y: number; fromTooltip: boolean } | undefined;
    private showTimeout: number | undefined;
    private showDelay = 0;
    private scrollResumeDelay: number | undefined;
    private hideTimeout: number | undefined;
    private leaveTimeout: number | undefined;
    private shown: ShownTooltip<TTooltipParams> | undefined;
    private readonly queuePositionTooltip = _throttleToFrame(
        this,
        () => this.beans,
        () => {
            const shown = this.shown;
            if (shown?.positionQueued) {
                shown.positionQueued = false;
                this.positionTooltip(shown);
            }
        }
    );
    private tooltipInstanceCount = 0;
    /** Removers of the listeners kept while a tooltip waits or shows, whichever source owns it. */
    private readonly ownerListeners: (() => void)[] = [];
    /** `enableBrowserTooltips`, read once as it is initial-only. */
    public browserTooltips = false;
    private readonly onShowTimeout = (): void => this.showTooltip();
    /** Scrolling moves the source under a stationary pointer, so a scroll-deferred show re-checks the landing. */
    private readonly onScrollResumeTimeout = (): void => {
        const ctrl = this.owner!.ctrl;
        const lastMouseEvent = this.lastMouseEvent;
        if (lastMouseEvent && !_isPointInside(lastMouseEvent, this.getTooltipSourceRect(ctrl, ctrl.getGui()))) {
            this.hideTooltip(true);
        } else {
            this.showTooltip();
        }
    };
    private readonly onHideTimeout = (): void => this.hideTooltip();

    public postConstruct(): void {
        this.browserTooltips = !!this.gos.get('enableBrowserTooltips');
        this.addDestroyFunc(this.listenIn(this.beans.eRootDiv));
    }

    public override destroy(): void {
        this.dismissTooltip();
        super.destroy();
    }

    /** Routes events from `container`, the root or a styled root mounted on its own; returns the remover. */
    public listenIn(container: HTMLElement): () => void {
        // A listener per call, as the DOM merges one added again and another holder's remover would drop it.
        const listener = (event: Event): void => this.handleEvent(event);
        for (const type of SOURCE_EVENTS) {
            container.addEventListener(type, listener, true);
        }
        return () => {
            for (const type of SOURCE_EVENTS) {
                container.removeEventListener(type, listener, true);
            }
        };
    }

    /** Routes events from `element` when outside the root; returns the remover, else undefined. */
    public listenOutsideRoot(element: HTMLElement): (() => void) | undefined {
        return this.beans.eRootDiv.contains(element) ? undefined : this.listenIn(element);
    }

    protected getLocation(ctrl: TooltipCtrl<TLocation, TTooltip>, tooltip: TTooltip): TLocation | 'UNKNOWN' {
        return tooltip.location ?? ctrl.getLocation?.() ?? 'UNKNOWN';
    }

    /** An uninitialised feature showing `ctrl`'s tooltip, for its owner to create as a bean. */
    public createTooltipFeature(
        ctrl: TooltipCtrl<TLocation, TTooltip>
    ): AgTooltipFeature<TBeanCollection, TProperties, TGlobalEvents, TCommon, TPropertiesService, TTooltip, TLocation> {
        return new AgTooltipFeature(ctrl, this.beans);
    }

    /** `ctrl`'s tooltip, destroyed with `owner`. */
    public addTooltip(
        owner: AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService, any, any, any>,
        ctrl: TooltipCtrl<TLocation, TTooltip>
    ) {
        return owner.createManagedBean(this.createTooltipFeature(ctrl));
    }

    /** `ctrl`'s tooltip, which its holder destroys. */
    public createTooltip(ctrl: TooltipCtrl<TLocation, TTooltip>) {
        return this.beans.context.createBean(this.createTooltipFeature(ctrl));
    }

    public registerSource(element: Node, entry: TooltipSourceEntry<TLocation, TTooltip>): void {
        linkSource(element, this.key, 'nextTooltipSource', entry);
        const focusElement = entry.ctrl.getFocusElement?.();
        if (focusElement && focusElement !== element) {
            linkSource(focusElement, this.focusKey, 'nextFocusSource', entry);
        }
    }

    public unregisterSource(element: Node, entry: TooltipSourceEntry<TLocation, TTooltip>): void {
        unlinkSource(element, this.key, 'nextTooltipSource', entry);
        const focusElement = entry.ctrl.getFocusElement?.();
        if (focusElement && focusElement !== element) {
            unlinkSource(focusElement, this.focusKey, 'nextFocusSource', entry);
        }
        this.hideSourceTooltip(entry, true);
        entry.focused = false;
        entry.dismissed = false;
        disconnectFocusAria(entry);
        const hovered = this.hovered;
        const index = hovered.indexOf(entry);
        if (index >= 0) {
            hovered.splice(index, 1);
        }
    }

    protected findShowableSource(node: Node): TooltipSourceEntry<TLocation, TTooltip> | undefined {
        let source = this.getSources(node);
        while (source && !this.canShowTooltip(source)) {
            source = source.nextTooltipSource;
        }
        return source;
    }

    /** The latest source on `node`, linked to the earlier ones. */
    protected getSources(node: Node): TooltipSourceEntry<TLocation, TTooltip> | undefined {
        return this.readSources(node);
    }

    public handleEvent(event: Event): void {
        const type = event.type;
        if (type === 'mousemove') {
            this.onMouseMove(event as MouseEvent);
            return;
        }
        const target = event.target as Node;
        // Nested containers hear an event once each; one in a shadow root hears the target hidden from the outer.
        const routedKey = this.routedKey;
        if ((event as RoutedEvent)[routedKey] === target) {
            return;
        }
        (event as RoutedEvent)[routedKey] = target;
        switch (type) {
            case 'mouseenter':
                this.routeOldestFirst(this.getSources(target), event, target, 'nextTooltipSource');
                break;
            case 'mouseleave':
                this.onElementLeave(event as MouseEvent);
                break;
            default: {
                const focusIn = type === 'focusin';
                const isFocus = focusIn || type === 'focusout';
                const container = event.currentTarget;
                for (let node: Node | null = target; node; node = node.parentNode) {
                    const entry = focusIn ? this.getSources(node) : this.readSources(node);
                    this.routeOldestFirst(entry, event, node, 'nextTooltipSource');
                    if (isFocus) {
                        const focusEntry = (node as TooltipSourceNode)[this.focusKey] as
                            TooltipSourceEntry<TLocation, TTooltip> | undefined;
                        this.routeOldestFirst(focusEntry, event, node, 'nextFocusSource');
                    }
                    if (node === container) {
                        break;
                    }
                }
            }
        }
    }

    /** Registration order, as listeners on the element would run: the latest source decides last. */
    private routeOldestFirst(
        entry: TooltipSourceEntry<TLocation, TTooltip> | undefined,
        event: Event,
        element: Node,
        chain: SourceChain
    ): void {
        if (!entry) {
            return;
        }
        this.routeOldestFirst(entry[chain], event, element, chain);
        switch (event.type) {
            case 'mouseenter':
                this.onSourceEnter(entry, event as MouseEvent);
                break;
            case 'focusin':
            case 'focusout':
                if ((entry.ctrl.getFocusElement?.() ?? element) === element) {
                    this.onSourceFocusEvent(entry, event as FocusEvent);
                }
                break;
            default:
                this.onSourceInputEvent(entry, event);
        }
    }

    protected abstract createTooltipComp(
        ctrl: TooltipCtrl<TLocation, TTooltip>,
        params: TTooltipParams,
        tooltip: TTooltip,
        callback: (comp: IComponent<TTooltipParams>) => void
    ): void;

    protected getPopupPositionParams(_position: TooltipPosition, _params: TTooltipParams): unknown {
        return undefined;
    }

    protected getTooltipPosition(
        _ctrl: TooltipCtrl<TLocation, TTooltip>,
        _tooltip: TTooltip,
        _sourceParams: object | undefined,
        _trigger: 'hover' | 'focus'
    ): TooltipPosition {
        return 'top-start';
    }

    /** A tooltip describing its element: shown on focus at once and never following the pointer. */
    private isAnchoredToElement(ctrl: TooltipCtrl<TLocation, TTooltip>): boolean {
        return !!(ctrl.control || ctrl.sidePlacement);
    }

    private getTooltipTrigger(ctrl: TooltipCtrl<TLocation, TTooltip>) {
        if (this.isAnchoredToElement(ctrl)) {
            return 'hoverOrFocus';
        }
        const trigger = this.gos.get('tooltipTrigger');
        return trigger === 'focus' || trigger === 'hoverOrFocus' ? trigger : 'hover';
    }

    private isTooltipMouseTracking(ctrl: TooltipCtrl<TLocation, TTooltip>): boolean {
        return !this.isAnchoredToElement(ctrl) && !!this.gos.get('tooltipMouseTrack');
    }

    private isTooltipPointerAnchored(ctrl: TooltipCtrl<TLocation, TTooltip>): boolean {
        return (
            this.isTooltipMouseTracking(ctrl) ||
            (!this.isAnchoredToElement(ctrl) && this.gos.get('tooltipAnchor') === 'pointer')
        );
    }

    /** Without `tooltip`, the source has not been resolved for this show yet. */
    protected getTooltipInteraction(
        _entry: TooltipSourceEntry<TLocation, TTooltip>,
        _tooltip?: TTooltip,
        _sourceParams?: object
    ): boolean {
        return this.gos.get('tooltipInteraction') === true;
    }

    protected isTooltipAllowed(_ctrl: TooltipCtrl<TLocation, TTooltip>): boolean {
        return true;
    }

    /** Whether a mouse event on the source is one a browser synthesised for a touch. */
    protected isCompatibilityMouseEvent(_source: HTMLElement): boolean {
        return false;
    }

    /** Same value, location, definition and source params as shown; never for a control, named by its state. */
    protected isTooltipUnchanged(
        ctrl: TooltipCtrl<TLocation, TTooltip>,
        tooltip: TTooltip,
        shownParams: TTooltipParams
    ): boolean {
        return (
            !ctrl.control &&
            Object.is(tooltip.value, shownParams.value) &&
            this.getLocation(ctrl, tooltip) === shownParams.location &&
            this.getTooltipDefinition(ctrl) === this.shownDefinition &&
            haveSameParams(ctrl, this.shownSourceParams, ctrl.getTooltipParams?.())
        );
    }

    /** What the subclass builds the source's tooltip component from; a refresh compares it by identity. */
    protected getTooltipDefinition(_ctrl: TooltipCtrl<TLocation, TTooltip>): unknown {
        return undefined;
    }

    protected getAriaDescription(_ctrl: TooltipCtrl<TLocation, TTooltip>, tooltip: TTooltip): string | undefined {
        const value = tooltip.value;
        return value != null && typeof value !== 'object' && typeof value !== 'function' ? String(value) : undefined;
    }

    protected getTooltipSourceRect(
        _ctrl: TooltipCtrl<TLocation, TTooltip>,
        eventSource: HTMLElement
    ): { top: number; right: number; bottom: number; left: number } {
        return getTooltipSourceRect(eventSource);
    }

    private getTooltipFocusShowDelay(ctrl: TooltipCtrl<TLocation, TTooltip>): number | undefined {
        return this.isAnchoredToElement(ctrl) ? 0 : this.getTooltipDelay(ctrl, 'Show');
    }

    private getTooltipDelay(
        ctrl: TooltipCtrl<TLocation, TTooltip>,
        type: 'Show' | 'Hide' | 'SwitchShow'
    ): number | undefined {
        return (
            (type === 'Show' ? ctrl.getTooltipShowDelayOverride?.() : undefined) ?? this.gos.get(`tooltip${type}Delay`)
        );
    }

    /** An ancestor scroll has no settle event to resume from, so it dismisses rather than suspends. */
    protected onAncestorScroll(_event: Event): void {
        this.hideTooltip(true);
    }

    private canShowTooltip(entry: TooltipSourceEntry<TLocation, TTooltip>): boolean {
        return this.isTooltipAllowed(entry.ctrl) && this.getTooltipDetails(entry) != null;
    }

    /** Hides the source's tooltip; without `forceHide`, not while the user interacts with it. */
    public hideSourceTooltip(
        entry: TooltipSourceEntry<TLocation, TTooltip>,
        forceHide = false,
        immediate = false
    ): void {
        if (this.owner === entry) {
            this.hideTooltip(forceHide, immediate);
        } else if (this.graceSource === entry) {
            this.clearGrace();
        }
    }

    public showTooltipOnFocus(entry: TooltipSourceEntry<TLocation, TTooltip>): void {
        if (!isFocusWithin(getFocusElement(entry.ctrl))) {
            return;
        }
        this.setFocused(entry, true);
        if (entry.focused) {
            this.prepareToShowTooltip(entry);
        }
    }

    /** Re-decides which sources focused through the element focused in `node`'s tree show, as their display changed. */
    public refreshFocusedSources(node: Node): void {
        const active = getActiveElement(node) as TooltipSourceNode | null;
        let entry = active?.[this.focusKey] as TooltipSourceEntry<TLocation, TTooltip> | undefined;
        for (; entry; entry = entry.nextFocusSource) {
            const display = entry.ctrl.shouldDisplayTooltipOnFocus?.();
            if (display != null) {
                this.setFocused(entry, display);
            }
        }
    }

    /** A tooltip on screen is never updated, so a refresh the service does not find unchanged takes it down. */
    public refreshSourceTooltip(entry: TooltipSourceEntry<TLocation, TTooltip>): void {
        if (entry.refreshing) {
            return;
        }
        entry.refreshing = true;
        try {
            const shownParams = this.owner === entry ? this.shownParams : undefined;
            const tooltip = shownParams && this.getTooltipDetails(entry);
            // An app callback resolving the tooltip can have destroyed the source, taking its tooltip down.
            if (!entry.isAlive()) {
                return;
            }
            if (shownParams && !(tooltip && this.isTooltipUnchanged(entry.ctrl, tooltip, shownParams))) {
                const keepVisible = entry.ctrl.keepsVisibleOnRefresh;
                if (keepVisible && this.isHeld(entry)) {
                    this.takeDownTooltip(true);
                    this.showTimeout = window.setTimeout(this.onShowTimeout);
                } else {
                    this.hideSourceTooltip(entry, true, keepVisible);
                }
            }
            if (entry.focused) {
                this.refreshFocusAria(entry, shownParams ? tooltip : this.getTooltipDetails(entry));
            }
        } finally {
            entry.refreshing = false;
        }
    }

    public setFocused(entry: TooltipSourceEntry<TLocation, TTooltip>, focused: boolean): void {
        const ctrl = entry.ctrl;
        focused = focused && this.isFocusEligible(ctrl);
        if (this.getTooltipTrigger(ctrl) === 'hover' || entry.focused === focused) {
            return;
        }
        entry.focused = focused;
        if (focused) {
            if (
                this.owner === entry &&
                !this.shownParams &&
                this.lastMouseEvent &&
                this.showDelay > 0 &&
                this.getTooltipFocusShowDelay(ctrl) === 0
            ) {
                this.hideTooltip(true);
            }
            this.refreshFocusAria(entry, this.getTooltipDetails(entry));
            this.prepareToShowTooltip(entry);
            return;
        }
        disconnectFocusAria(entry);
        if (this.owner !== entry) {
            return;
        }
        this.connectOwnerAria(entry);
        this.hideWhenInactive(true);
    }

    public prepareToShowTooltip(
        entry: TooltipSourceEntry<TLocation, TTooltip>,
        mouseEvent?: MouseEvent | Touch,
        showDelayOverride?: number
    ): void {
        const owner = this.owner;
        if (owner === entry) {
            this.clearLeaveTimeout();
            return;
        }
        const ctrl = entry.ctrl;
        // An app callback run on the way here can have destroyed the source.
        if (entry.dismissed || !entry.isAlive() || !this.isTooltipAllowed(ctrl)) {
            return;
        }
        if (this.graceSource === entry) {
            this.clearGrace();
        }
        const source = ctrl.getGui();
        // An empty control or nested source must not displace a tooltip; any other is asked as it shows.
        if (owner) {
            if (
                (mouseEvent && this.isPointerInGap(mouseEvent)) ||
                this.isTooltipFocused() ||
                this.isOwnerActiveWithin(owner, source) ||
                // Yield to a later owner on this element while it can show, as findShowableSource prefers the latest.
                (isLaterOnElement(owner, entry) && this.canShowTooltip(owner)) ||
                ((ctrl.control || owner.ctrl.getGui().contains(source)) && !this.canShowTooltip(entry))
            ) {
                return;
            }
        }
        // The checks above run app callbacks, which can destroy either source and release the owner.
        if (!entry.isAlive()) {
            return;
        }
        const previousOwner = this.owner;
        if (previousOwner) {
            this.releaseOwner(false);
        }
        this.owner = entry;

        const lastHide = this.lastHideTime;
        const showType = lastHide != null && Date.now() - lastHide < SHOW_SWITCH_TOOLTIP_DIFF ? 'SwitchShow' : 'Show';
        const delay =
            showDelayOverride ??
            (mouseEvent ? this.getTooltipDelay(ctrl, showType) : this.getTooltipFocusShowDelay(ctrl));
        this.lastMouseEvent = mouseEvent;
        this.showDelay = Math.max(0, delay ?? 0);
        this.showTimeout = window.setTimeout(this.onShowTimeout, this.showDelay);
        if (!previousOwner) {
            this.addOwnerListeners();
        }
    }

    private addOwnerListeners(): void {
        const listeners = this.ownerListeners;
        listeners.push(
            ...this.addManagedEventListeners({ bodyScroll: this.onBodyScroll, bodyScrollEnd: this.onBodyScrollEnd })
        );
        const doc = _getDocument(this.beans);
        const keydown = this.onDocumentKeyDown;
        // Dismiss before the same Escape can cancel editing or close the source menu.
        doc.addEventListener('keydown', keydown, true);
        listeners.push(
            () => doc.removeEventListener('keydown', keydown, true),
            ..._addManagedElementListeners(this, doc, { touchstart: this.onDocumentTouchStart })
        );
    }

    private readonly onBodyScroll = (): void => {
        const owner = this.owner;
        if (this.shownParams) {
            if (!this.lastMouseEvent || this.isTooltipFocused()) {
                this.hideTooltip(true);
            } else {
                this.suspendForScroll(this.getTooltipDelay(owner!.ctrl, 'SwitchShow') ?? 0);
            }
        } else if (owner && !owner.focused && this.scrollResumeDelay == null) {
            // Focus scrolls its off-screen source into view; a hover attempt waits out the scroll instead.
            this.suspendForScroll(this.showDelay);
        }
    };

    private readonly onBodyScrollEnd = (): void => {
        const resumeDelay = this.scrollResumeDelay;
        if (resumeDelay != null) {
            this.scrollResumeDelay = undefined;
            this.showTimeout = window.setTimeout(this.onScrollResumeTimeout, resumeDelay);
        }
    };

    private readonly onDocumentTouchStart = (event: TouchEvent | undefined): void => {
        const eGui = this.shown?.eGui;
        if (event && (!eGui || !isEventInside(event, event.changedTouches[0], eGui))) {
            this.hideTooltip(true);
        }
    };

    private onSourceEnter(entry: TooltipSourceEntry<TLocation, TTooltip>, event: MouseEvent): void {
        const ctrl = entry.ctrl;
        if (this.getTooltipTrigger(ctrl) === 'focus' || this.isCompatibilityMouseEvent(ctrl.getGui())) {
            return;
        }
        const fromTouch = (event as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
            .sourceCapabilities?.firesTouchEvents;
        if (fromTouch) {
            return;
        }
        entry.dismissed = false;
        const hovered = this.hovered;
        if (!hovered.includes(entry)) {
            hovered.push(entry);
        }
        const owner = this.owner;
        if (owner === entry) {
            this.clearLeaveTimeout();
            this.gapDeparture = undefined;
            return;
        }
        const moved = this.updateMousePosition(event);
        // Removing a tooltip beneath a stationary pointer can synthesise mouseenter on the old source.
        if (owner?.focused && !moved && !this.lastMouseEvent) {
            return;
        }
        if (owner && this.isTooltipHoveredOrLeaving()) {
            // Allow the pointer to cross other sources on its way to the current tooltip.
            window.clearTimeout(this.graceTimeout);
            this.graceSource ??= entry;
            this.graceTimeout = window.setTimeout(() => {
                // Enter the crossed sources in order, as without a grace, so an empty nested one keeps its container's.
                const hovered = this.hovered;
                const crossed = hovered.slice(hovered.indexOf(this.graceSource!));
                this.clearGrace();
                for (let i = 0, len = crossed.length; i < len; ++i) {
                    this.prepareToShowTooltip(crossed[i], event);
                }
            }, TOOLTIP_LEAVE_DELAY);
        } else {
            this.prepareToShowTooltip(entry, event);
        }
    }

    private onElementLeave(event: MouseEvent): void {
        const element = event.target as Node;
        const related = event.relatedTarget as Node | null;
        let entry = this.readSources(element);
        // Chrome can report leaving an element for its own descendant, though the pointer is still on it.
        if (!entry || element.contains(related)) {
            return;
        }
        const hovered = this.hovered;
        for (; entry; entry = entry.nextTooltipSource) {
            const index = hovered.indexOf(entry);
            if (index < 0) {
                continue;
            }
            hovered.splice(index, 1);
            if (this.graceSource === entry) {
                this.clearGrace();
            }
            if (this.owner === entry) {
                this.startGapCrossing(event, false);
            }
        }
        // Returning from a nested tooltip fires no mouseenter on the source containing it.
        for (let i = hovered.length - 1; i >= 0; --i) {
            const outer = hovered[i];
            if (
                outer !== this.owner &&
                outer.ctrl.getGui().contains(related) &&
                !this.hasNestedSource(outer, related) &&
                this.findShowableSource(element)
            ) {
                this.onSourceEnter(outer, event);
            }
        }
    }

    private onMouseMove(event: MouseEvent): void {
        const hovered = this.hovered;
        const inner = hovered.at(-1);
        if (!inner) {
            return;
        }
        // Only the innermost source can claim a move from another source's tooltip.
        let owner = this.owner;
        if (
            this.updateMousePosition(event) &&
            !this.graceSource &&
            owner &&
            owner !== inner &&
            ((owner.focused && !this.lastMouseEvent) || this.isTooltipHoveredOrLeaving())
        ) {
            this.prepareToShowTooltip(inner, event);
            owner = this.owner;
        }
        if (owner && this.lastMouseEvent && hovered.includes(owner)) {
            this.lastMouseEvent = event;
            const shown = this.shown;
            if (shown && this.isTooltipMouseTracking(owner.ctrl)) {
                shown.positionQueued = true;
                this.queuePositionTooltip();
            }
        }
    }

    private onSourceFocusEvent(entry: TooltipSourceEntry<TLocation, TTooltip>, event: FocusEvent): void {
        const ctrl = entry.ctrl;
        if (this.getTooltipTrigger(ctrl) === 'hover') {
            return;
        }
        if (event.type === 'focusin') {
            const eligible = this.isFocusEligible(ctrl);
            if (eligible) {
                entry.dismissed = false;
            }
            this.setFocused(
                entry,
                eligible &&
                    !this.hasNestedSource(entry, event.target as Node | null) &&
                    ctrl.shouldDisplayTooltipOnFocus?.() !== false
            );
            return;
        }
        const related = event.relatedTarget as Node | null;
        if (!getFocusElement(ctrl).contains(related) || this.hasNestedSource(entry, related)) {
            this.setFocused(entry, false);
        }
    }

    private onSourceInputEvent(entry: TooltipSourceEntry<TLocation, TTooltip>, event: Event): void {
        const ctrl = entry.ctrl;
        const type = event.type;
        if (type === 'click') {
            if (ctrl.control) {
                this.dismissControlTooltip(entry);
            }
            return;
        }
        const hoverOnly = this.getTooltipTrigger(ctrl) === 'hover';
        if (type === 'mousedown') {
            if (hoverOnly && !this.isInteractionEnabled(entry)) {
                this.hideSourceTooltip(entry);
            }
            return;
        }
        const key = (event as KeyboardEvent).key;
        if (ctrl.control && (key === 'Enter' || key === ' ')) {
            this.dismissControlTooltip(entry);
        }
        if (hoverOnly && key !== 'Tab' && key !== 'Escape') {
            this.hideSourceTooltip(entry);
        }
    }

    private isInteractionEnabled(entry: TooltipSourceEntry<TLocation, TTooltip>): boolean {
        if (this.owner !== entry) {
            return this.gos.get('tooltipInteraction') === true;
        }
        return this.shownParams ? this.interactionEnabled : this.getTooltipInteraction(entry);
    }

    private dismissControlTooltip(entry: TooltipSourceEntry<TLocation, TTooltip>): void {
        entry.dismissed = true;
        this.hideSourceTooltip(entry, true, true);
        this.setFocused(entry, entry.focused);
    }

    /** The sources on `node`, without creating any. */
    protected readSources(node: Node): TooltipSourceEntry<TLocation, TTooltip> | undefined {
        return (node as TooltipSourceNode)[this.key] as TooltipSourceEntry<TLocation, TTooltip> | undefined;
    }

    private isFocusEligible(ctrl: TooltipCtrl<TLocation, TTooltip>): boolean {
        return !ctrl.control || !!getActiveElement(getFocusElement(ctrl))?.matches(':focus-visible');
    }

    private hasNestedSource(entry: TooltipSourceEntry<TLocation, TTooltip>, target: Node | null): boolean {
        const source = entry.ctrl.getGui();
        if (!target || !source.contains(target)) {
            return false;
        }
        while (target && target !== source) {
            if (this.findShowableSource(target)) {
                return true;
            }
            target = target.parentNode;
        }
        return false;
    }

    private updateMousePosition({ clientX, clientY }: MouseEvent): boolean {
        const moved = this.lastMouseX !== clientX || this.lastMouseY !== clientY;
        this.lastMouseX = clientX;
        this.lastMouseY = clientY;
        return moved;
    }

    private clearGrace(): void {
        window.clearTimeout(this.graceTimeout);
        this.graceSource = undefined;
    }

    /** Hides any visible tooltip for the scroll's duration; bodyScrollEnd re-attempts and revalidates the pointer. */
    private suspendForScroll(resumeDelay: number): void {
        this.takeDownTooltip(true);
        this.tooltipHovered = false;
        this.scrollResumeDelay = resumeDelay;
    }

    protected getTooltipDetails(entry: TooltipSourceEntry<TLocation, TTooltip>): TTooltip | undefined {
        const tooltip = entry.getLatestTooltip();
        const value = tooltip.value;
        // Each callback resolving it can destroy the source, leaving nothing to ask or read params from.
        if (
            value == null ||
            value === '' ||
            !entry.isAlive() ||
            entry.ctrl.shouldDisplayTooltip?.(tooltip) === false ||
            !entry.isAlive()
        ) {
            return;
        }
        return tooltip;
    }

    /** A new object on each call, as each goes to user code. */
    protected getParams(
        ctrl: TooltipCtrl<TLocation, TTooltip>,
        tooltip: TTooltip,
        sourceParams: object | undefined
    ): TTooltipParams {
        const params: Record<string, unknown> = {
            ...sourceParams,
            location: this.getLocation(ctrl, tooltip),
            value: tooltip.value,
        };
        const control = ctrl.control;
        if (control) {
            params.control = control;
        }
        // TTooltipParams is a subclass's type: only its fields, built here, make it.
        return this.gos.addCommon<TCommon & TTooltipParams>(
            params as unknown as WithoutCommon<TCommon, TCommon & TTooltipParams>
        );
    }

    private showTooltip(): void {
        // Releasing the owner or destroying the service clears the show timeout.
        const owner = this.owner!;
        const ctrl = owner.ctrl;
        const instance = ++this.tooltipInstanceCount;
        const tooltip = this.getTooltipDetails(owner);
        const sourceParams = tooltip && ctrl.getTooltipParams?.();
        if (instance !== this.tooltipInstanceCount) {
            return;
        }
        if (!tooltip || (owner.focused && isSourceClipped(ctrl.getGui()))) {
            this.hideTooltip(true);
            return;
        }
        const params = this.getParams(ctrl, tooltip, sourceParams);
        this.shownParams = params;
        this.shownSourceParams = sourceParams;
        this.shownDefinition = this.getTooltipDefinition(ctrl);
        const position = this.getTooltipPosition(ctrl, tooltip, sourceParams, this.lastMouseEvent ? 'hover' : 'focus');
        if (instance !== this.tooltipInstanceCount) {
            return;
        }
        this.interactionEnabled = this.getTooltipInteraction(owner, tooltip, sourceParams);
        if (instance !== this.tooltipInstanceCount) {
            return;
        }
        const hideTooltipCallback = () => {
            if (instance !== this.tooltipInstanceCount) {
                return;
            }
            this.hideTooltip(true);
        };
        this.createTooltipComp(ctrl, { ...params, hideTooltipCallback }, tooltip, (comp) => {
            if (instance !== this.tooltipInstanceCount) {
                this.destroyBean(comp);
                return;
            }
            if (owner.focused && isSourceClipped(ctrl.getGui())) {
                this.hideTooltip(true);
                this.destroyBean(comp);
                return;
            }
            this.showComponent(owner, comp, params, position);
        });
    }

    private showComponent(
        owner: TooltipSourceEntry<TLocation, TTooltip>,
        comp: IComponent<TTooltipParams>,
        params: TTooltipParams,
        position: TooltipPosition
    ): void {
        const interactionEnabled = this.interactionEnabled;
        const ariaLabel = interactionEnabled ? this.getLocaleTextFunc()('ariaLabelTooltip', 'Tooltip') : undefined;
        // The application's locale text can hide the tooltip.
        if (this.shownParams !== params) {
            this.destroyBean(comp);
            return;
        }
        const ctrl = owner.ctrl;
        const eGui = comp.getGui();
        eGui.id ||= `ag-tooltip-${++tooltipIdSequence}`;
        const shown = new ShownTooltip(comp, eGui, position);
        this.shown = shown;
        if (!eGui.classList.contains('ag-tooltip')) {
            eGui.classList.add('ag-tooltip-custom');
        }
        if (this.lastMouseEvent) {
            eGui.classList.add('ag-tooltip-animate');
        }
        if (interactionEnabled) {
            eGui.classList.add('ag-tooltip-interactive');
        }
        if (!eGui.hasAttribute('role')) {
            _setAriaRole(eGui, interactionEnabled ? 'dialog' : 'tooltip');
        }
        const popup = this.beans.popupSvc?.addPopup({
            eChild: eGui,
            // Showing a tooltip must not reorder the focused dialog underneath it.
            alwaysOnTop: true,
            ariaLabel,
            withoutTooltipSources: true,
        });
        shown.destroyPopup = popup?.hideFunc;
        this.positionTooltip(shown);
        if (!owner.focused) {
            this.connectOwnerAria(owner);
        } else if (!owner.focusDescription) {
            this.refreshFocusAria(owner, this.getTooltipDetails(owner));
        }
        // The callbacks run by both can hide the tooltip.
        if (this.shown !== shown) {
            return;
        }

        const ancestors = new Set<Node>();
        const onScroll = (event: Event) => this.onAncestorScroll(event);
        for (const element of [ctrl.getGui(), eGui]) {
            let parent = element.parentNode;
            // Scroll does not bubble or cross shadow roots.
            while (parent && !ancestors.has(parent)) {
                ancestors.add(parent);
                shown.listeners.push(...this.addManagedListeners(parent, { scroll: onScroll }));
                parent = parent.parentNode ?? _getShadowHost(parent) ?? null;
            }
        }
        shown.listeners.push(
            _observeResize(this.beans, eGui, () => {
                const size = shown.size;
                if (this.shown !== shown || (size?.width === eGui.offsetWidth && size?.height === eGui.offsetHeight)) {
                    return;
                }
                this.positionTooltip(shown);
            }),
            ..._addManagedElementListeners(this, eGui, {
                mouseenter: () => {
                    this.tooltipHovered = true;
                    this.gapDeparture = undefined;
                    this.clearLeaveTimeout();
                },
                mouseleave: (event: MouseEvent) => {
                    this.tooltipHovered = false;
                    this.startGapCrossing(event, true);
                },
                focusin: () => this.clearLeaveTimeout(),
                focusout: (event: FocusEvent) => {
                    const next = event.relatedTarget as Node;
                    if (!eGui.contains(next) && !getFocusElement(ctrl).contains(next)) {
                        this.hideWhenInactive(true);
                    }
                    this.startHideTimeout();
                },
            }),
            ..._addManagedElementListeners(this, _getDocument(this.beans), {
                mousemove: (event: MouseEvent) => {
                    // Refreshed content can shrink out from under a stationary pointer.
                    if (this.tooltipHovered && !isEventInside(event, event, eGui)) {
                        this.tooltipHovered = false;
                        this.startGapCrossing(event, true);
                    } else if (this.gapDeparture && !this.isPointerInGap(event)) {
                        this.gapDeparture = undefined;
                        this.hideWhenInactive(true);
                    }
                },
            })
        );
        shown.showDispatched = true;
        this.eventSvc.dispatchEvent({ type: 'tooltipShow', tooltipGui: eGui, parentGui: ctrl.getGui() });
        this.startHideTimeout();
    }

    private isTooltipFocused(): boolean {
        const shown = this.shown;
        return this.interactionEnabled && !!shown && isFocusWithin(shown.eGui);
    }

    /** A containing source's attempt must not displace a nested owner that is focused or under the pointer. */
    private isOwnerActiveWithin(owner: TooltipSourceEntry<TLocation, TTooltip>, element: HTMLElement): boolean {
        const ctrl = owner.ctrl;
        const focusElement = owner.focused ? getFocusElement(ctrl) : undefined;
        const gui = this.hovered.includes(owner) ? ctrl.getGui() : undefined;
        return (
            ((!!focusElement && focusElement !== element && element.contains(focusElement)) ||
                (!!gui && gui !== element && element.contains(gui))) &&
            this.canShowTooltip(owner)
        );
    }

    private isTooltipHoveredOrLeaving(): boolean {
        return !!this.shown && (this.tooltipHovered || !!this.gapDeparture || this.leaveTimeout != null);
    }

    /** Records where the pointer left for the gap between source and tooltip, then hides once nothing holds it. */
    private startGapCrossing(event: MouseEvent, fromTooltip: boolean): void {
        this.gapDeparture = { x: event.clientX, y: event.clientY, fromTooltip };
        if (!this.isPointerInGap(event)) {
            this.gapDeparture = undefined;
        }
        this.hideWhenInactive(true);
    }

    private isPointerInGap(event: MouseEvent | Touch): boolean {
        const departure = this.gapDeparture;
        const shown = this.shown;
        const ctrl = this.owner?.ctrl;
        return (
            !!departure &&
            !!shown &&
            !!ctrl &&
            isPointInTooltipGap(
                event.clientX,
                event.clientY,
                departure,
                this.getTooltipSourceRect(ctrl, ctrl.getGui()),
                shown.eGui.getBoundingClientRect(),
                shown.position.startsWith('top') || shown.position.startsWith('bottom')
            )
        );
    }

    private hideWhenInactive(delayed = false): void {
        this.clearLeaveTimeout();
        const owner = this.owner;
        if (delayed && this.shown) {
            this.leaveTimeout = window.setTimeout(() => this.hideWhenInactive(), TOOLTIP_LEAVE_DELAY);
        } else if (owner && !this.isHeld(owner) && !this.isTooltipFocused()) {
            this.hideTooltip();
        }
    }

    private isHeld(owner: TooltipSourceEntry<TLocation, TTooltip>): boolean {
        return owner.focused || this.hovered.includes(owner) || this.tooltipHovered || !!this.gapDeparture;
    }

    /** Hides the tooltip at the user's request, and the source crossed on the way to it stays hidden too. */
    protected dismissTooltip(): void {
        this.clearGrace();
        this.hideTooltip(true);
    }

    /** Hides the waiting or showing tooltip; without `forceHide`, not while the user interacts with it. */
    protected hideTooltip(forceHide?: boolean, immediate = false): void {
        if (!this.owner || (!forceHide && this.isTooltipFocused())) {
            return;
        }
        this.releaseOwner(immediate);
        for (const removeListener of this.ownerListeners.splice(0)) {
            removeListener();
        }
    }

    /** Takes down the owner's tooltip and clears what tracks it, keeping the owner listeners. */
    private releaseOwner(immediate: boolean): void {
        this.takeDownTooltip(immediate);
        this.lastMouseEvent = undefined;
        this.scrollResumeDelay = undefined;
        this.tooltipHovered = false;
        this.gapDeparture = undefined;
        this.clearLeaveTimeout();
        this.owner = undefined;
    }

    /** Takes the owner's tooltip off screen, leaving what tracks the pointer and the owner to the caller. */
    private takeDownTooltip(immediate: boolean): void {
        this.tooltipInstanceCount++;
        const shown = this.shown;
        if (shown) {
            this.shown = undefined;
            this.lastHideTime = Date.now();
            shown.undescribe();
            const listeners = shown.listeners;
            for (let i = 0, len = listeners.length; i < len; ++i) {
                listeners[i]();
            }
            const { comp, eGui } = shown;
            eGui.classList.add('ag-tooltip-hiding');
            _setAriaHidden(eGui, true);
            if (immediate) {
                eGui.style.display = 'none';
            }
            const context = this.beans.context;
            window.setTimeout(
                () => {
                    // Read late: the popup handle arrives after a tooltip hidden while it was being attached.
                    shown.destroyPopup?.();
                    context.destroyBean(comp);
                },
                !immediate && this.lastMouseEvent ? FADE_OUT_TOOLTIP_TIMEOUT : 0
            );
        }
        window.clearTimeout(this.showTimeout);
        window.clearTimeout(this.hideTimeout);
        this.shownParams = undefined;
        this.shownSourceParams = undefined;
        this.shownDefinition = undefined;
        if (shown?.showDispatched) {
            this.eventSvc.dispatchEvent({ type: 'tooltipHide', parentGui: this.owner!.ctrl.getGui() });
        }
    }

    private readonly onDocumentKeyDown = (event: KeyboardEvent): void => {
        const owner = this.owner;
        if (!owner) {
            return;
        }
        const source = getFocusElement(owner.ctrl);
        const shown = this.shown;
        if (event.key === 'Escape') {
            if (shown) {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (this.isTooltipFocused() && source.isConnected) {
                    source.focus({ preventScroll: true });
                }
            }
            this.dismissTooltip();
        } else if (event.key === 'Tab' && this.interactionEnabled && shown && isFocusWithin(source)) {
            const elements = _findFocusableElements(shown.eGui);
            const next = event.shiftKey ? elements.at(-1) : elements[0];
            if (next) {
                event.preventDefault();
                event.stopPropagation();
                next.focus();
            }
        }
    };

    private refreshFocusAria(entry: TooltipSourceEntry<TLocation, TTooltip>, tooltip: TTooltip | undefined): void {
        const ctrl = entry.ctrl;
        if (this.owner === entry) {
            this.shown?.undescribe();
        }
        const text = tooltip ? this.getAriaDescription(ctrl, tooltip) : undefined;
        const description = entry.focusDescription;
        // The aria description callback above can destroy the source.
        if (!text || !entry.isAlive() || text === ctrl.getTooltipAccessibleName?.()) {
            disconnectFocusAria(entry);
            return;
        }
        const source = ctrl.getAriaElement?.() ?? ctrl.getGui();
        if (description?.source === source) {
            description.element.textContent = text;
            return;
        }
        disconnectFocusAria(entry);
        const gui = ctrl.getGui();
        const element = gui.ownerDocument.createElement('div');
        element.id = `ag-tooltip-${++tooltipIdSequence}`;
        element.hidden = true;
        element.textContent = text;
        // Keep the description in the source's tree, including when the grid is in a shadow root.
        const root = gui.getRootNode();
        (root === gui.ownerDocument ? gui.ownerDocument.body : root).appendChild(element);
        addAriaDescribedBy(source, element.id);
        entry.focusDescription = { element, source };
    }

    private connectOwnerAria(owner: TooltipSourceEntry<TLocation, TTooltip>): void {
        const shown = this.shown;
        if (shown && shown.eGui.textContent !== owner.ctrl.getTooltipAccessibleName?.()) {
            const ctrl = owner.ctrl;
            const source = ctrl.getAriaElement?.() ?? ctrl.getGui();
            addAriaDescribedBy(source, shown.eGui.id);
            shown.describedSource = source;
        }
    }

    private positionTooltip(shown: ShownTooltip<TTooltipParams>): void {
        const popupSvc = this.beans.popupSvc;
        const owner = this.owner;
        if (!popupSvc || !owner) {
            return;
        }
        const { gos, lastMouseEvent } = this;
        const ctrl = owner.ctrl;
        const eventSource = ctrl.getGui();
        const ePopup = shown.eGui;
        // `shownParams` is set before `shown` exists and cleared with it.
        const params = this.shownParams!;
        shown.size = positionPopupForTooltip(popupSvc, {
            ePopup,
            pointer: lastMouseEvent && this.isTooltipPointerAnchored(ctrl) ? lastMouseEvent : undefined,
            position: shown.position,
            offset: gos.get('tooltipOffset'),
            enableRtl: !!gos.get('enableRtl'),
            getSourceRect: () => this.getTooltipSourceRect(ctrl, ctrl.getPositionElement?.() ?? eventSource),
            sidePlacement: ctrl.sidePlacement,
            getGroupRect: () => {
                const group = ctrl.getPositionGroupElement?.();
                return group && this.getTooltipSourceRect(ctrl, group);
            },
            postProcessCallback: (position) =>
                popupSvc.callPostProcessPopup(
                    this.getPopupPositionParams(position, params),
                    'tooltip',
                    ePopup,
                    eventSource,
                    lastMouseEvent
                ),
        });
    }

    private startHideTimeout(): void {
        window.clearTimeout(this.hideTimeout);
        const owner = this.owner;
        const delay = owner ? this.getTooltipDelay(owner.ctrl, 'Hide') : undefined;
        this.hideTimeout = delay == null ? undefined : window.setTimeout(this.onHideTimeout, Math.max(0, delay));
    }

    private clearLeaveTimeout(): void {
        window.clearTimeout(this.leaveTimeout);
        this.leaveTimeout = undefined;
    }
}

/** The tooltip on screen: what it shows and what it holds until it is taken down. */
class ShownTooltip<TParams> {
    public readonly listeners: (() => void)[] = [];
    public destroyPopup: (() => void) | undefined = undefined;
    public size: { width: number; height: number } | undefined = undefined;
    /** The element whose aria-describedby names the tooltip. */
    public describedSource: HTMLElement | undefined = undefined;
    public positionQueued = false;
    public showDispatched = false;

    constructor(
        public readonly comp: IComponent<TParams>,
        public readonly eGui: HTMLElement,
        public readonly position: TooltipPosition
    ) {}

    public undescribe(): void {
        const source = this.describedSource;
        if (source) {
            this.describedSource = undefined;
            removeAriaDescribedBy(source, this.eGui.id);
        }
    }
}

function linkSource(element: Node, key: symbol, chain: SourceChain, entry: TooltipSourceEntry): void {
    const node = element as TooltipSourceNode;
    entry[chain] = node[key];
    node[key] = entry;
}

function unlinkSource(element: Node, key: symbol, chain: SourceChain, entry: TooltipSourceEntry): void {
    const node = element as TooltipSourceNode;
    let source = node[key];
    if (source === entry) {
        node[key] = entry[chain];
    } else {
        while (source && source[chain] !== entry) {
            source = source[chain];
        }
        if (source) {
            source[chain] = entry[chain];
        }
    }
    entry[chain] = undefined;
}

function disconnectFocusAria(entry: TooltipSourceEntry): void {
    const description = entry.focusDescription;
    if (description) {
        entry.focusDescription = undefined;
        removeAriaDescribedBy(description.source, description.element.id);
        description.element.remove();
    }
}

/** Whether focus is on `element` or inside it. */
function isFocusWithin(element: HTMLElement): boolean {
    return element.contains(getActiveElement(element));
}

/** The element focused in `node`'s own tree, which can be a shadow root inside the grid. */
function getActiveElement(node: Node): Element | null {
    return (node.getRootNode() as Document | ShadowRoot).activeElement;
}

function getFocusElement(ctrl: TooltipCtrl<any, any>): HTMLElement {
    return ctrl.getFocusElement?.() ?? ctrl.getGui();
}

/** By containment, so an overflow counts; past a retargeting shadow root, as the listener sees the event's path. */
function isEventInside(event: Event, point: MouseEvent | Touch, element: HTMLElement): boolean {
    return element.contains(event.target as Node) || _isElementOnListenerPath(element, event, point);
}

function addAriaDescribedBy(source: HTMLElement, id: string): void {
    const ids = _getAriaDescribedBy(source);
    _setAriaDescribedBy(source, ids ? `${ids} ${id}` : id);
}

/** Whether `latest` holds exactly the params `shown` holds, `value` as `ctrl` compares it; both absent are the same. */
function haveSameParams(
    ctrl: TooltipCtrl<any, any>,
    shown: Readonly<Record<string, unknown>> | undefined,
    latest: Readonly<Record<string, unknown>> | undefined
): boolean {
    if (shown === latest) {
        return true;
    }
    if (!shown || !latest) {
        return false;
    }
    const keys = Object.keys(shown);
    if (keys.length !== Object.keys(latest).length) {
        return false;
    }
    for (let i = 0, len = keys.length; i < len; ++i) {
        const key = keys[i];
        const shownValue = shown[key];
        const latestValue = latest[key];
        if (
            !(key in latest) ||
            (!Object.is(shownValue, latestValue) &&
                !(key === 'value' && ctrl.isValueParamUnchanged?.(shownValue, latestValue)))
        ) {
            return false;
        }
    }
    return true;
}

function isLaterOnElement(later: TooltipSourceEntry, earlier: TooltipSourceEntry): boolean {
    let entry = later.nextTooltipSource;
    while (entry && entry !== earlier) {
        entry = entry.nextTooltipSource;
    }
    return entry === earlier;
}

function removeAriaDescribedBy(source: HTMLElement, id: string): void {
    const ids = _getAriaDescribedBy(source)?.split(/\s+/).filter(Boolean);
    if (ids?.includes(id)) {
        _setAriaDescribedBy(source, ids.filter((other) => other !== id).join(' '));
    }
}
