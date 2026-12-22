import { AgAbstractBean } from '../core/agAbstractBean';
import type { AgBeanCollection } from '../interfaces/agBeanCollection';
import type { BaseEvents } from '../interfaces/baseEvents';
import type { BaseProperties } from '../interfaces/baseProperties';
import type { ICommonSource } from '../interfaces/iEvent';
import type { IPropertiesService } from '../interfaces/iProperties';
import type { ITooltipFeature, TooltipCtrl, TooltipDetails } from '../interfaces/iTooltip';
import type { BaseTooltipParams, BaseTooltipStateManager } from './baseTooltipStateManager';
import type { TooltipSourceEntry } from './tooltipSources';
import { _registerTooltipSource, _unregisterTooltipSource } from './tooltipSources';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgTooltipFeature<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties> & ICommonSource<TCommon>,
    TTooltipParams extends BaseTooltipParams<TLocation>,
    TTooltipCtrlParams extends TooltipDetails<TLocation>,
    TLocation extends string,
>
    extends AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService>
    implements ITooltipFeature, TooltipSourceEntry, EventListenerObject
{
    private tooltip: any;
    private nativeTitle: string | null = null;

    private tooltipManager:
        | BaseTooltipStateManager<
              TBeanCollection,
              TProperties,
              TGlobalEvents,
              TCommon,
              TPropertiesService,
              TTooltipParams,
              TTooltipCtrlParams,
              TLocation
          >
        | undefined;
    private browserTooltips: boolean;
    private browserTooltipActive = false;
    private eventSource?: HTMLElement;
    private removeSourceListeners?: () => void;
    /** The element this source is registered on while it can own a tooltip. */
    private registeredElement: HTMLElement | undefined;
    /** The element listened to for focus until the state manager is built. */
    private armedFocusElement: HTMLElement | undefined;
    public nextTooltipSource: TooltipSourceEntry | undefined;

    constructor(
        private readonly ctrl: TooltipCtrl<TLocation, TTooltipCtrlParams>,
        beans?: TBeanCollection
    ) {
        super();

        if (beans) {
            this.preWireBeans(beans);
        }
    }

    public postConstruct() {
        if (this.ctrl.control) {
            this.nativeTitle = this.ctrl.getGui().getAttribute('title');
        }
        this.refreshTooltip();
    }

    private setupSourceListeners(): void {
        if (!this.ctrl.control && !this.ctrl.getTextElement) {
            return;
        }
        const source = this.ctrl.getGui();
        if (this.eventSource === source && !!this.removeSourceListeners === this.browserTooltips) {
            return;
        }
        if (!this.eventSource && this.ctrl.control) {
            this.addManagedPropertyListeners(['enableControlTooltips', 'enableBrowserTooltips'], () =>
                this.refreshTooltip()
            );
        }
        this.removeSourceListeners?.();
        this.removeSourceListeners = undefined;
        this.eventSource = source;
        this.browserTooltipActive = false;
        if (!this.browserTooltips) {
            return;
        }
        let observer: MutationObserver | undefined;
        const removeListeners = this.addManagedListeners(source, {
            mouseenter: () => {
                if (this.browserTooltips) {
                    this.browserTooltipActive = true;
                    this.refreshTooltip();
                    if (this.ctrl.getTextElement) {
                        // Frameworks can commit text after refreshTooltip; observe only the hovered native source.
                        observer ??= new MutationObserver(() => this.refreshBrowserTooltip());
                        observer.observe(source, { childList: true, characterData: true, subtree: true });
                    }
                }
            },
            mouseleave: () => {
                this.browserTooltipActive = false;
                observer?.disconnect();
            },
        });
        this.removeSourceListeners = () => {
            observer?.disconnect();
            for (const remove of removeListeners) {
                remove();
            }
        };
    }

    private refreshBrowserTooltip(): void {
        const tooltip = this.getLatestTooltip();
        if (tooltip.requiresTruncation && !this.browserTooltipActive) {
            this.setBrowserTooltip('', true);
            return;
        }
        const hidden =
            (this.ctrl.control || this.ctrl.getTextElement) && this.ctrl.shouldDisplayTooltip?.(tooltip) === false;
        // An empty title also prevents a nested source from inheriting an ancestor's tooltip.
        this.setBrowserTooltip(hidden ? '' : tooltip.value, hidden || !!this.ctrl.getTextElement);
    }

    /**
     *
     * @param tooltip The tooltip value
     * @param allowEmptyString Set it to true to allow the title to be set to `''`. This is necessary
     * when the browser adds a default tooltip the element and the tooltip service will be displayed
     * next to a browser tooltip causing confusion.
     */
    private setBrowserTooltip(tooltip: string | null, allowEmptyString?: boolean): void {
        const name = 'title';
        const eGui = this.ctrl.getGui();

        if (!eGui) {
            return;
        }

        if (tooltip != null && (tooltip != '' || allowEmptyString)) {
            eGui.setAttribute(name, tooltip);
        } else {
            eGui.removeAttribute(name);
        }
    }

    private readonly getLatestTooltip = (): TTooltipCtrlParams => {
        const tooltip = { value: this.tooltip, ...this.ctrl.getTooltip?.() } as TTooltipCtrlParams;
        if (this.ctrl.control) {
            tooltip.params = { ...tooltip.params, control: this.ctrl.control };
        }
        return tooltip;
    };

    private ensureTooltipManager() {
        const existing = this.tooltipManager;
        if (existing || !this.registeredElement) {
            return existing;
        }
        this.disarm();
        const created = this.beans.registry.createDynamicBean<
            BaseTooltipStateManager<
                TBeanCollection,
                TProperties,
                TGlobalEvents,
                TCommon,
                TPropertiesService,
                TTooltipParams,
                TTooltipCtrlParams,
                TLocation
            >
        >('tooltipStateManager', true, this.ctrl, this.getLatestTooltip);
        this.tooltipManager = created ? this.createBean(created, this.beans.context) : undefined;
        return this.tooltipManager;
    }

    /** Registers the source and waits for its first pointer or focus, which builds the state manager. */
    private arm(): void {
        if (this.tooltipManager || this.registeredElement) {
            return;
        }
        const element = this.ctrl.getGui();
        this.registeredElement = element;
        _registerTooltipSource(this.beans.environment.tooltipSourceKey, element, this);
        // OPTIMIZATION: the feature is the listener, so arming a cell allocates no closure.
        const focusElement = this.ctrl.getFocusElement?.() ?? element;
        this.armedFocusElement = focusElement;
        element.addEventListener('mouseenter', this);
        focusElement.addEventListener('focusin', this);
    }

    private disarm(): void {
        const focusElement = this.armedFocusElement;
        if (!focusElement) {
            return;
        }
        this.armedFocusElement = undefined;
        this.registeredElement!.removeEventListener('mouseenter', this);
        focusElement.removeEventListener('focusin', this);
    }

    /** Unregisters the source and destroys its state manager. */
    private release(): void {
        this.disarm();
        const element = this.registeredElement;
        if (element) {
            this.registeredElement = undefined;
            _unregisterTooltipSource(this.beans.environment.tooltipSourceKey, element, this);
        }
        this.tooltipManager = this.destroyBean(this.tooltipManager, this.beans.context);
    }

    /** The source's first pointer or focus while armed builds its state manager and hands it the event. */
    public handleEvent(event: Event): void {
        const tooltipManager = this.ensureTooltipManager();
        if (event.type === 'mouseenter') {
            tooltipManager?.onMouseEnter(event as MouseEvent);
        } else {
            tooltipManager?.onFocusIn(event.target as Node | null);
        }
    }

    public showTooltipForTouch(touchStart: Touch): void {
        this.ensureTooltipManager()?.prepareToShowTooltip(touchStart, 0);
    }

    /** Builds the state manager, which owns the decision. */
    public canShowTooltip(): boolean {
        return !!this.ensureTooltipManager()?.canShowTooltip();
    }

    public attemptToShowTooltip(): void {
        this.ensureTooltipManager()?.prepareToShowTooltip();
    }

    public attemptToHideTooltip(): void {
        this.tooltipManager?.hideTooltip();
    }

    public showTooltipOnFocus(): void {
        this.ensureTooltipManager()?.showTooltipOnFocus();
    }

    protected setTooltipFocused(focused: boolean): void {
        const tooltipManager = focused ? this.ensureTooltipManager() : this.tooltipManager;
        tooltipManager?.setFocused(focused);
    }

    public setTooltipAndRefresh(tooltip: any): void {
        this.tooltip = tooltip;
        this.refreshTooltip();
    }

    public refreshTooltip(clearWithEmptyString?: boolean): void {
        this.browserTooltips = this.beans.gos.get('enableBrowserTooltips')!;
        if (!this.eventSource || this.browserTooltips || this.removeSourceListeners) {
            this.setupSourceListeners();
        }

        if (this.ctrl.control && !this.gos.get('enableControlTooltips')) {
            this.setBrowserTooltip(this.nativeTitle);
            this.release();
            return;
        }

        // a tooltip on screen renders the value, component and params it was shown with; this refresh
        // means any of them may have moved on, and none can be updated in place, so take it down
        const tooltipManager = this.tooltipManager;
        tooltipManager?.refreshTooltip();

        if (this.browserTooltips) {
            this.refreshBrowserTooltip();
            this.release();
        } else {
            this.setBrowserTooltip(clearWithEmptyString ? '' : null, clearWithEmptyString);
            this.arm();
        }
    }

    public override destroy() {
        this.removeSourceListeners?.();
        this.setBrowserTooltip(this.ctrl.control ? this.nativeTitle : null);
        this.release();
        super.destroy();
    }
}
