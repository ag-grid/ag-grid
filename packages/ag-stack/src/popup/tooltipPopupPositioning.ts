import type { BaseCoreProperties } from '../interfaces/baseCoreProperties';
import type { IPopupService } from '../interfaces/iPopupService';
import type { Rect } from './popupPositionUtils';
import { toRelativeRect } from './popupPositionUtils';
import type { TooltipPosition, TooltipSidePlacement } from './tooltipPositionUtils';
import { findTooltipPosition, findTooltipSidePlacement } from './tooltipPositionUtils';

export interface TooltipPopupPositionParams {
    ePopup: HTMLElement;
    pointer?: MouseEvent | Touch;
    position: TooltipPosition;
    offset: BaseCoreProperties['tooltipOffset'];
    enableRtl: boolean;
    getSourceRect: () => Rect;
    /** Applies when `position` is `left` or `right` and the tooltip is not anchored to the pointer. */
    sidePlacement?: TooltipSidePlacement;
    /** Neighbouring content a side placement's above / below fallback must clear. */
    getGroupRect: () => Rect | undefined;
    postProcessCallback: (position: TooltipPosition) => void;
}

export function positionPopupForTooltip<T>(
    popupSvc: IPopupService<T>,
    params: TooltipPopupPositionParams
): { width: number; height: number } {
    const { ePopup, enableRtl, sidePlacement } = params;
    const { boundsSize, offset, toReference, sourceRect } = getTooltipGeometry(popupSvc.getPopupParent(), params);
    let { position } = params;
    let reference = toReference(sourceRect);
    let maxWidth = boundsSize.width;
    if (sidePlacement && !params.pointer && (position === 'left' || position === 'right')) {
        const groupRect = params.getGroupRect();
        ({ position, reference, maxWidth } = findTooltipSidePlacement(
            reference,
            groupRect ? toReference(groupRect) : reference,
            boundsSize.width,
            {
                position,
                offset: params.offset,
                placement: sidePlacement,
                measureWidth: (width, placement) => measureTooltip(ePopup, placement, width).width,
            }
        ));
    }
    const metrics = measureTooltip(ePopup, position, maxWidth);
    let candidateMetrics = metrics;
    const size = ePopup.classList.contains('ag-tooltip')
        ? metrics
        : (placement: TooltipPosition) => {
              if (placement === position) {
                  return metrics;
              }
              candidateMetrics = measureTooltip(ePopup, placement, maxWidth);
              return candidateMetrics;
          };
    const result = findTooltipPosition(reference, size, boundsSize, {
        position,
        offset: params.offset,
        enableRtl,
        arrowPadding: metrics.arrowPadding,
    });
    const positionClass = `ag-tooltip-position-${result.position}`;
    if (positionClass !== candidateMetrics.positionClass) {
        ePopup.classList.replace(candidateMetrics.positionClass, positionClass);
    }
    const resolvedMetrics = result.position === position ? metrics : candidateMetrics;
    const border =
        result.position.startsWith('top') || result.position.startsWith('bottom')
            ? resolvedMetrics.borderLeft
            : resolvedMetrics.borderTop;
    setTooltipStyle(ePopup, '--ag-tooltip-arrow-offset', `${result.arrowOffset - border}px`);

    popupSvc.positionPopup({
        ePopup,
        // The tooltip owns resize observation for its full visible lifetime.
        skipObserver: true,
        updatePosition: () => ({ x: result.x + offset.x, y: result.y + offset.y }),
        postProcessCallback: () => {
            if (!ePopup.classList.contains('ag-tooltip-hiding')) {
                params.postProcessCallback(result.position);
            }
        },
    });

    // The size the solver placed, before postProcessPopup could mutate the popup.
    return { width: resolvedMetrics.width, height: resolvedMetrics.height };
}

export function getTooltipSourceRect(eventSource: HTMLElement): Rect {
    return getClippedRect(eventSource, eventSource.getBoundingClientRect());
}

export function isSourceClipped(source: HTMLElement): boolean {
    const rect = source.getBoundingClientRect();
    const win = source.ownerDocument.defaultView!;
    let parent: Element | null = source.parentElement;
    while (parent) {
        const { overflowX, overflowY } = win.getComputedStyle(parent);
        const bounds = parent.getBoundingClientRect();
        if (
            (overflowX && overflowX !== 'visible' && (rect.right <= bounds.left || rect.left >= bounds.right)) ||
            (overflowY && overflowY !== 'visible' && (rect.bottom <= bounds.top || rect.top >= bounds.bottom))
        ) {
            return true;
        }
        parent = parent.parentElement ?? (parent.getRootNode() as ShadowRoot).host ?? null;
    }
    return false;
}

function getTooltipContainingBlock(ePopup: HTMLElement): HTMLElement {
    const doc = ePopup.ownerDocument;
    const parent = ePopup.offsetParent as HTMLElement | null;
    if (parent === doc.body) {
        // offsetParent falls back to body even when the initial containing block positions the popup.
        const style = doc.defaultView!.getComputedStyle(parent);
        const transformed = [
            'transform',
            'translate',
            'rotate',
            'scale',
            'perspective',
            'filter',
            'backdrop-filter',
        ].some((property) => {
            const value = style.getPropertyValue(property);
            return !!value && value !== 'none';
        });
        if (
            style.position === 'static' &&
            !transformed &&
            !/layout|paint|strict|content/.test(style.contain) &&
            !/transform|translate|rotate|scale|perspective|filter|contain/.test(style.willChange) &&
            style.contentVisibility !== 'auto'
        ) {
            return doc.documentElement;
        }
    }
    return parent ?? doc.documentElement;
}

function getTooltipCoordinateSpace(ePopup: HTMLElement) {
    const parent = getTooltipContainingBlock(ePopup);
    const rect = parent.getBoundingClientRect();
    const scaleX = parent.offsetWidth ? rect.width / parent.offsetWidth : 1;
    const scaleY = parent.offsetHeight ? rect.height / parent.offsetHeight : 1;
    // CSS zoom can change below the containing block without establishing a new one.
    const zoom = getRelativeZoom(ePopup, parent);
    const documentScroll = parent === parent.ownerDocument.scrollingElement;
    // Document scrolling is already reflected in its bounding rect.
    const scrollX = documentScroll ? 0 : parent.scrollLeft;
    const scrollY = documentScroll ? 0 : parent.scrollTop;
    return {
        scaleX: scaleX * zoom,
        scaleY: scaleY * zoom,
        left: rect.left + (parent.clientLeft - scrollX) * scaleX,
        top: rect.top + (parent.clientTop - scrollY) * scaleY,
    };
}

function getRelativeZoom(element: HTMLElement, ancestor: HTMLElement): number {
    const effectiveZoom = element.currentCSSZoom;
    if (effectiveZoom != null) {
        return effectiveZoom / ancestor.currentCSSZoom;
    }
    const win = element.ownerDocument.defaultView!;
    let zoom = 1;
    let current: Element | null = element;
    while (current && current !== ancestor) {
        zoom *= Number.parseFloat(win.getComputedStyle(current).zoom) || 1;
        current = current.parentElement ?? (current.getRootNode() as ShadowRoot).host ?? null;
    }
    return zoom;
}

function getTooltipGeometry(popupParent: HTMLElement, { ePopup, pointer, getSourceRect }: TooltipPopupPositionParams) {
    const doc = popupParent.ownerDocument;
    const win = doc.defaultView!;
    const { scaleX, scaleY, left, top } = getTooltipCoordinateSpace(ePopup);
    const viewport = {
        top: 0,
        left: 0,
        right: doc.documentElement.clientWidth || win.innerWidth,
        bottom: doc.documentElement.clientHeight || win.innerHeight,
    };
    let bounds = viewport;
    if (popupParent !== doc.body && popupParent !== doc.documentElement) {
        const rect = getClientRect(popupParent);
        bounds = {
            top: Math.max(0, rect.top),
            left: Math.max(0, rect.left),
            right: Math.min(viewport.right, rect.right),
            bottom: Math.min(viewport.bottom, rect.bottom),
        };
    }
    bounds = getClippedRect(popupParent, bounds);
    const sourceRect = pointer
        ? { top: pointer.clientY, bottom: pointer.clientY, left: pointer.clientX, right: pointer.clientX }
        : getSourceRect();
    if (!pointer) {
        sourceRect.left = Math.max(sourceRect.left, viewport.left);
        sourceRect.right = Math.min(sourceRect.right, viewport.right);
        sourceRect.top = Math.max(sourceRect.top, viewport.top);
        sourceRect.bottom = Math.min(sourceRect.bottom, viewport.bottom);
    }
    // The placement solver uses local CSS pixels, including the popup size, gap and arrow padding.
    const toReference = (rect: Rect): Rect => {
        const { top, left, right, bottom } = toRelativeRect(rect, bounds);
        return { top: top / scaleY, left: left / scaleX, right: right / scaleX, bottom: bottom / scaleY };
    };
    return {
        sourceRect,
        toReference,
        boundsSize: {
            width: Math.max(0, bounds.right - bounds.left) / scaleX,
            height: Math.max(0, bounds.bottom - bounds.top) / scaleY,
        },
        offset: { x: (bounds.left - left) / scaleX, y: (bounds.top - top) / scaleY },
    };
}

function measureTooltip(ePopup: HTMLElement, position: TooltipPosition, maxWidth: number) {
    const isDefaultTooltip = ePopup.classList.contains('ag-tooltip');
    if (isDefaultTooltip) {
        setTooltipStyle(ePopup, '--ag-internal-tooltip-max-width', `${maxWidth}px`);
    }
    let positionClass: string | undefined;
    for (const cls of ePopup.classList) {
        if (cls.startsWith('ag-tooltip-position-')) {
            positionClass = cls;
            break;
        }
    }
    if (!positionClass) {
        positionClass = `ag-tooltip-position-${position}`;
        ePopup.classList.add(positionClass);
    } else if (!isDefaultTooltip && positionClass !== `ag-tooltip-position-${position}`) {
        ePopup.classList.replace(positionClass, `ag-tooltip-position-${position}`);
        positionClass = `ag-tooltip-position-${position}`;
    }
    let arrowPadding = 0;
    if (isDefaultTooltip) {
        const win = ePopup.ownerDocument.defaultView!;
        const style = win.getComputedStyle(ePopup);
        const arrowStyle = win.getComputedStyle(ePopup, '::after');
        // Custom components clamp their own arrows; only the built-in arrow has a known shape.
        arrowPadding =
            (Number.parseFloat(style.borderRadius) || 0) + (Number.parseFloat(arrowStyle.width) / Math.SQRT2 || 0);
    }
    return {
        width: ePopup.offsetWidth,
        height: ePopup.offsetHeight,
        borderLeft: ePopup.clientLeft,
        borderTop: ePopup.clientTop,
        arrowPadding,
        positionClass,
    };
}

function setTooltipStyle(ePopup: HTMLElement, property: string, value: string): void {
    if (ePopup.style.getPropertyValue(property) !== value) {
        ePopup.style.setProperty(property, value);
    }
}

function getClientRect(element: HTMLElement): Rect {
    const rect = element.getBoundingClientRect();
    const scaleX = element.offsetWidth ? rect.width / element.offsetWidth : 1;
    const scaleY = element.offsetHeight ? rect.height / element.offsetHeight : 1;
    const left = rect.left + element.clientLeft * scaleX;
    const top = rect.top + element.clientTop * scaleY;
    return { left, top, right: left + element.clientWidth * scaleX, bottom: top + element.clientHeight * scaleY };
}

function getClippedRect(element: HTMLElement, rect: Rect): Rect {
    let { top, right, bottom, left } = rect;
    const doc = element.ownerDocument;
    const win = doc.defaultView!;
    let parent = element.parentElement ?? ((element.getRootNode() as ShadowRoot).host as HTMLElement | null);
    // Viewport bounds are applied separately; the scroll root's rect moves with the page.
    while (parent && parent !== doc.scrollingElement) {
        const { overflowX, overflowY } = win.getComputedStyle(parent);
        if (overflowX !== 'visible' || overflowY !== 'visible') {
            const rect = getClientRect(parent);
            if (overflowX && overflowX !== 'visible') {
                left = Math.max(left, rect.left);
                right = Math.min(right, rect.right);
            }
            if (overflowY && overflowY !== 'visible') {
                top = Math.max(top, rect.top);
                bottom = Math.min(bottom, rect.bottom);
            }
        }
        parent = parent.parentElement ?? ((parent.getRootNode() as ShadowRoot).host as HTMLElement | null);
    }
    return { top, right, bottom, left };
}
