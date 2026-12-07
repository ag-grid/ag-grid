import { _getTooltipSources } from 'ag-stack';
import type { TooltipSourceEntry } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { LongTapEvent } from '../widgets/touchListener';
import { TouchListener } from '../widgets/touchListener';

const COMPATIBILITY_MOUSE_EVENT_WINDOW_MS = 800;

export class TooltipTouchCoordinator extends BeanStub implements NamedBean {
    beanName = 'tooltipTouchSvc' as const;

    /** The elements along the touch's path holding tooltip sources, innermost first. */
    private touchCandidates: Node[] = [];
    private selectedSource: TooltipSourceEntry | undefined;
    private lastTouchEventTime = 0;
    private lastTouchPath: EventTarget[] | undefined;

    public postConstruct(): void {
        const doc = this.beans.eRootDiv.ownerDocument;
        const touchListener = new TouchListener(doc, {
            capture: true,
            // Tooltips must not steal the long press from context menu / column menu listeners.
            yieldsLongTap: true,
            shouldTrackTouch: (event) => this.startTracking(event),
            getLongTapTarget: () => this.resolveLongTapTarget(),
        });
        touchListener.addEventListener('longTap', ({ touchStart }: LongTapEvent) => {
            const source = this.selectedSource;
            this.selectedSource = undefined;
            source?.showTooltipForTouch(touchStart);
        });

        const recordTouch = (event: TouchEvent) => {
            if (!this.gos.get('suppressTouch') && this.getCandidates(event).length) {
                this.recordTouchAt(event);
            }
        };
        const options = { capture: true, passive: true };
        doc.addEventListener('touchend', recordTouch, options);
        doc.addEventListener('touchcancel', recordTouch, options);
        this.addDestroyFunc(() => {
            touchListener.destroy();
            doc.removeEventListener('touchend', recordTouch, true);
            doc.removeEventListener('touchcancel', recordTouch, true);
        });
    }

    /**
     * Whether a mouse event on the given element is the compatibility event synthesised for a recent
     * touch. Scoped to the touched element so a real mouse hover elsewhere on a hybrid device still shows.
     */
    public isCompatibilityMouseEvent(sourceElement: HTMLElement): boolean {
        const path = this.lastTouchPath;
        if (!path || Date.now() - this.lastTouchEventTime >= COMPATIBILITY_MOUSE_EVENT_WINDOW_MS) {
            return false;
        }
        const target = path[0];
        return path.includes(sourceElement) || (target instanceof Node && target.contains(sourceElement));
    }

    private recordTouchAt(event: Event): void {
        this.lastTouchEventTime = Date.now();
        this.lastTouchPath = event.composedPath();
    }

    private startTracking(event: TouchEvent): boolean {
        this.selectedSource = undefined;
        if (this.gos.get('suppressTouch')) {
            return false;
        }
        // composedPath is only available during dispatch, not when the long-press timer runs.
        this.touchCandidates = this.getCandidates(event);
        const hasTarget = this.touchCandidates.length > 0;
        if (hasTarget) {
            this.recordTouchAt(event);
        }
        return hasTarget;
    }

    private resolveLongTapTarget(): Element | undefined {
        const candidates = this.touchCandidates;
        const sourceKey = this.beans.environment.tooltipSourceKey;
        for (let i = 0, len = candidates.length; i < len; ++i) {
            const element = candidates[i];
            let source = _getTooltipSources(sourceKey, element);
            while (source) {
                if (source.canShowTooltip()) {
                    this.selectedSource = source;
                    return element as Element;
                }
                source = source.nextTooltipSource;
            }
        }
        this.selectedSource = undefined;
        return undefined;
    }

    private getCandidates(event: Event): Node[] {
        const path = event.composedPath();
        // Use the original element, not the shadow host exposed to the document listener.
        if (!this.beans.environment.isElementInThisInstance(path[0] as HTMLElement)) {
            return [];
        }
        const sourceKey = this.beans.environment.tooltipSourceKey;
        const candidates: Node[] = [];
        for (let i = 0, len = path.length; i < len; ++i) {
            const element = path[i] as Node;
            if (_getTooltipSources(sourceKey, element)) {
                candidates.push(element);
            }
        }
        return candidates;
    }

    public override destroy(): void {
        this.touchCandidates = [];
        this.selectedSource = undefined;
        this.lastTouchPath = undefined;
        super.destroy();
    }
}
