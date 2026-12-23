import { _isHorizontalScrollShowing, _isVerticalScrollShowing } from 'ag-stack';

import type { BeanCollection } from '../context/context';
import type { ResolvedTooltip, TooltipSource } from './tooltipFeature';

const TOOLTIP_DISPLAY_ALWAYS = 0;
const TOOLTIP_DISPLAY_NEVER = 1;
const TOOLTIP_DISPLAY_IF_TRUNCATED = 2;
/** Preserve configured tooltips in `whenTruncated` mode when a custom component cannot measure its text. */
const TOOLTIP_DISPLAY_IF_TRUNCATED_OR_UNMEASURED = 3;
type TooltipDisplay =
    | typeof TOOLTIP_DISPLAY_ALWAYS
    | typeof TOOLTIP_DISPLAY_NEVER
    | typeof TOOLTIP_DISPLAY_IF_TRUNCATED
    | typeof TOOLTIP_DISPLAY_IF_TRUNCATED_OR_UNMEASURED;

/**
 * A text tooltip, shown as `tooltipShowMode` decides. It is its own resolved tooltip, rewritten by each resolution.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export abstract class TextTooltipSource implements TooltipSource, ResolvedTooltip {
    public value: any = undefined;
    public requiresTruncation = false;
    private display: TooltipDisplay = TOOLTIP_DISPLAY_ALWAYS;

    constructor(protected readonly beans: BeanCollection) {}

    public abstract getGui(): HTMLElement;

    public abstract getTooltip(): ResolvedTooltip;

    /** A single text label, when available. Native titles use this method's presence to defer measurement. */
    public getTextElement(): HTMLElement | undefined {
        return undefined;
    }

    /** What an `auto` or `whenDifferent` tooltip previews or compares its value with. */
    public getTooltipSourceValue?(): any;

    /** A renderer's own check, replacing the show mode's: any answer but false shows the tooltip. */
    public getTooltipDisplayOverride?(): (() => boolean | undefined) | undefined;

    /** Shows `value` whatever the mode. */
    protected setValue(value: any): this {
        this.value = value;
        this.display = TOOLTIP_DISPLAY_ALWAYS;
        this.requiresTruncation = false;
        return this;
    }

    /** Sets the value and display by `tooltipShowMode`; `automatic`, configured by nobody, shows only with `auto`. */
    protected resolveText(value: any, automatic: boolean): this {
        const mode = this.beans.gos.get('tooltipShowMode');
        const comparesSource = mode === 'auto' || mode === 'whenDifferent';
        const sourceValue = comparesSource ? this.getTooltipSourceValue?.() : undefined;
        if (automatic) {
            value = mode === 'auto' ? sourceValue : undefined;
        }
        this.value = value;
        let display: TooltipDisplay = TOOLTIP_DISPLAY_ALWAYS;
        if (mode === 'whenTruncated') {
            display = TOOLTIP_DISPLAY_IF_TRUNCATED_OR_UNMEASURED;
        } else if (comparesSource) {
            const isText = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
            const matchesSource = isText && sourceValue != null && String(value) === String(sourceValue);
            if (mode === 'whenDifferent') {
                display = matchesSource ? TOOLTIP_DISPLAY_NEVER : TOOLTIP_DISPLAY_ALWAYS;
            } else if (automatic || matchesSource) {
                display = TOOLTIP_DISPLAY_IF_TRUNCATED;
            }
        }
        this.display = display;
        this.requiresTruncation = display >= TOOLTIP_DISPLAY_IF_TRUNCATED;
        return this;
    }

    public shouldDisplayTooltip(): boolean {
        const displayOverride = this.getTooltipDisplayOverride?.();
        if (displayOverride) {
            return displayOverride() !== false;
        }
        const display = this.display;
        if (display < TOOLTIP_DISPLAY_IF_TRUNCATED) {
            return display === TOOLTIP_DISPLAY_ALWAYS;
        }
        // native titles can reach this check even when there is no tooltip to show
        if (this.value == null || this.value === '') {
            return false;
        }
        return this.isTextTruncated() ?? display === TOOLTIP_DISPLAY_IF_TRUNCATED_OR_UNMEASURED;
    }

    /** Composite sources measure their own content. Undefined means the grid cannot measure it. */
    protected isTextTruncated(): boolean | undefined {
        const element = this.getTextElement();
        return element && (_isHorizontalScrollShowing(element) || _isVerticalScrollShowing(element));
    }
}
