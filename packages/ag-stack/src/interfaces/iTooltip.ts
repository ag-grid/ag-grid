import type { TooltipSidePlacement } from '../popup/tooltipPositionUtils';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ITooltipFeature {
    setTooltipAndRefresh(tooltip: string | null | undefined): void;

    /** For a source whose content may have changed: closes the tooltip on screen only when what it shows did. */
    refreshTooltip(clearWithEmptyString?: boolean): void;

    attemptToHideTooltip(): void;

    /** Shows or hides the tooltip as if its source had keyboard focus, as a list's highlighted item does. */
    setTooltipFocused(focused: boolean): void;

    destroy(): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface TooltipDetails<TLocation extends string> {
    value?: any;
    location?: TLocation;
    /** Native titles can defer layout-dependent content until the source is hovered. */
    requiresTruncation?: boolean;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface TooltipCtrl<TLocation extends string, TDetails extends TooltipDetails<TLocation>> {
    /** Identifies an opt-in built-in control tooltip. Ordinary tooltip sources leave this unset. */
    control?: string;
    /** Set on a source whose tooltip, changed by a refresh while in use, shows again at once. */
    readonly keepsVisibleOnRefresh?: boolean;
    getTooltip?(): TDetails;
    /** Fields the tooltip component and callbacks receive besides location and value, read once per use. */
    getTooltipParams?(): object | undefined;
    getGui(): HTMLElement;
    /** The grid-rendered text whose truncation controls a text preview. */
    getTextElement?(): HTMLElement | undefined;
    /** Positioning target when the pointer and focus source spans more than its label. */
    getPositionElement?(): HTMLElement | undefined;
    /** Set on a source whose tooltip sits beside the element it describes, as a validation message does. */
    readonly sidePlacement?: TooltipSidePlacement;
    /** Neighbouring content, e.g. the other inputs of a range, that a side-placed tooltip falls back to clearing. */
    getPositionGroupElement?(): HTMLElement | undefined;
    /** The container receiving keyboard focus when it is outside the pointer source. */
    getFocusElement?(): HTMLElement;
    /** The accessible owner when keyboard focus is managed outside the tooltip source. */
    getAriaElement?(): HTMLElement;
    getTooltipAccessibleName?(): string | null | undefined;
    getLocation?(): TLocation | 'UNKNOWN';

    getTooltipShowDelayOverride?(): number;
    shouldDisplayTooltip?(tooltip: TDetails): boolean;
    /**
     * Whether focus within the source should trigger the tooltip, e.g. excluding hover-driven focus in menus.
     * Checked synchronously on focusin, before scheduling tooltip display.
     */
    shouldDisplayTooltipOnFocus?(): boolean;
}
