import { AgAbstractBean } from '../core/agAbstractBean';
import type { AgBeanCollection } from '../interfaces/agBeanCollection';
import type { BaseEvents } from '../interfaces/baseEvents';
import type { BaseProperties } from '../interfaces/baseProperties';
import type { ICommonSource } from '../interfaces/iEvent';
import type { IPropertiesService } from '../interfaces/iProperties';
import type { ITooltipFeature, TooltipCtrl, TooltipDetails } from '../interfaces/iTooltip';
import type { TooltipSourceEntry } from './baseTooltipService';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgTooltipFeature<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties> & ICommonSource<TCommon>,
    TTooltipCtrlParams extends TooltipDetails<TLocation>,
    TLocation extends string,
>
    extends AgAbstractBean<TBeanCollection, TProperties, TGlobalEvents, TPropertiesService>
    implements ITooltipFeature, TooltipSourceEntry<TLocation, TTooltipCtrlParams>
{
    /** The tooltip set by `setTooltipAndRefresh`, for a ctrl without `getTooltip`. */
    private tooltip = { value: undefined } as TTooltipCtrlParams;
    private nativeTitle: string | null = null;
    /** The `title` this feature may clear while the source shows it: one it set, or a control's own it restores. */
    private ownTitle: string | null = null;

    private browserTooltipActive = false;
    private removeSourceListeners: (() => void) | undefined = undefined;
    /** The element this source is registered on while it can own a tooltip. */
    private registeredElement: HTMLElement | undefined = undefined;
    public nextTooltipSource: TooltipSourceEntry<TLocation, TTooltipCtrlParams> | undefined = undefined;
    public nextFocusSource: TooltipSourceEntry<TLocation, TTooltipCtrlParams> | undefined = undefined;
    public focused = false;
    public focusDescription: TooltipSourceEntry['focusDescription'] = undefined;
    public dismissed = false;
    public refreshing = false;

    constructor(
        public readonly ctrl: TooltipCtrl<TLocation, TTooltipCtrlParams>,
        beans: TBeanCollection
    ) {
        super();
        this.preWireBeans(beans);
    }

    public postConstruct() {
        if (this.ctrl.control) {
            this.nativeTitle = this.ctrl.getGui().getAttribute('title');
            this.ownTitle = this.nativeTitle;
            this.addManagedPropertyListeners(['enableControlTooltips'], () => this.refreshTooltip());
        }
        this.refreshTooltip();
    }

    private setupSourceListeners(): void {
        if (this.removeSourceListeners || (!this.ctrl.control && !this.ctrl.getTextElement)) {
            return; // added already, on the element the source keeps for the feature's life
        }
        const source = this.ctrl.getGui();
        let observer: MutationObserver | undefined;
        const removeListeners = this.addManagedListeners(source, {
            mouseenter: () => {
                this.browserTooltipActive = true;
                this.refreshTooltip();
                if (this.ctrl.getTextElement && this.isAlive()) {
                    // Frameworks can commit text after refreshTooltip; observe only the hovered native source.
                    observer ??= new MutationObserver(() => this.refreshBrowserTooltip());
                    observer.observe(source, { childList: true, characterData: true, subtree: true });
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
        // Each callback resolving or displaying the tooltip can destroy this feature with its element.
        if (!this.isAlive()) {
            return;
        }
        const untilHovered = tooltip.requiresTruncation && !this.browserTooltipActive;
        const hidden =
            untilHovered ||
            ((this.ctrl.control || this.ctrl.getTextElement) && this.ctrl.shouldDisplayTooltip?.(tooltip) === false);
        if (!this.isAlive()) {
            return;
        }
        // An empty title also prevents a nested source from inheriting an ancestor's tooltip.
        this.setBrowserTooltip(hidden ? '' : tooltip.value, hidden || !!this.ctrl.getTextElement);
    }

    private setBrowserTooltip(tooltip: string | null, allowEmptyString?: boolean): void {
        const eGui = this.ctrl.getGui();
        const ownTitle = this.ownTitle;
        const title = eGui.getAttribute('title');
        // A title the app or a renderer set is theirs to keep; an empty one, such as an editor's, holds no text.
        const othersTitle = !!title && title !== ownTitle;
        if (tooltip != null && (tooltip !== '' || (allowEmptyString && !othersTitle))) {
            eGui.setAttribute('title', tooltip);
            this.ownTitle = eGui.getAttribute('title');
        } else if (ownTitle != null || title === '') {
            if (!othersTitle) {
                eGui.removeAttribute('title');
            }
            this.ownTitle = null;
        }
    }

    public getLatestTooltip(): TTooltipCtrlParams {
        return this.ctrl.getTooltip?.() ?? this.tooltip;
    }

    private release(): void {
        const element = this.registeredElement;
        if (element) {
            this.registeredElement = undefined;
            this.beans.tooltipSvc!.unregisterSource(element, this);
        }
    }

    private getRegisteredSvc() {
        return this.registeredElement ? this.beans.tooltipSvc : undefined;
    }

    public attemptToHideTooltip(): void {
        this.getRegisteredSvc()?.hideSourceTooltip(this);
    }

    public isTooltipShowing(): boolean {
        return !!this.tooltipManager?.isShowing();
    }

    public showTooltipOnFocus(): void {
        this.getRegisteredSvc()?.showTooltipOnFocus(this);
    }

    public setTooltipFocused(focused: boolean): void {
        this.getRegisteredSvc()?.setFocused(this, focused);
    }

    public setTooltipAndRefresh(tooltip: string | null | undefined): void {
        this.tooltip = { value: tooltip } as TTooltipCtrlParams;
        this.refreshTooltip();
    }

    public refreshTooltip(clearWithEmptyString?: boolean): void {
        const tooltipSvc = this.beans.tooltipSvc!;
        const browserTooltips = tooltipSvc.browserTooltips;
        if (browserTooltips) {
            this.setupSourceListeners();
        }

        if (this.ctrl.control && !this.gos.get('enableControlTooltips')) {
            this.setBrowserTooltip(this.nativeTitle);
            this.release();
            return;
        }

        if (browserTooltips) {
            this.release();
            this.refreshBrowserTooltip();
            return;
        }
        // A first resolve keeps an empty title that predates the feature, as one created at render did.
        if (this.registeredElement || this.ownTitle != null) {
            this.setBrowserTooltip(clearWithEmptyString ? '' : null, clearWithEmptyString);
        }
        if (this.registeredElement) {
            // Last: the tooltip callbacks it runs can destroy this feature.
            tooltipSvc.refreshSourceTooltip(this);
        } else {
            const element = this.ctrl.getGui();
            this.registeredElement = element;
            tooltipSvc.registerSource(element, this);
        }
    }

    public override destroy() {
        this.removeSourceListeners?.();
        this.setBrowserTooltip(this.ctrl.control ? this.nativeTitle : null);
        this.release();
        super.destroy();
    }
}
