import type { BaseCoreProperties } from '../interfaces/baseCoreProperties';
import { _hasOwn } from '../utils/generic';
import type { Alignment, Rect } from './popupPositionUtils';
import { findBestPlacement, getEffectivePlacements } from './popupPositionUtils';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

export type TooltipPosition = TooltipSide | `${TooltipSide}-${'start' | 'end'}`;

const ALIGNMENTS: Record<TooltipPosition, Alignment> = {
    top: 'bc-tc',
    'top-start': 'bl-tl',
    'top-end': 'br-tr',
    bottom: 'tc-bc',
    'bottom-start': 'tl-bl',
    'bottom-end': 'tr-br',
    left: 'r-l',
    'left-start': 'tr-tl',
    'left-end': 'br-bl',
    right: 'l-r',
    'right-start': 'tl-tr',
    'right-end': 'bl-br',
};
const OPPOSITE: Record<TooltipSide, TooltipSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const TOOLTIP_POSITIONS = Object.keys(ALIGNMENTS);

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function isTooltipPosition(value: unknown): value is TooltipPosition {
    return typeof value === 'string' && _hasOwn(ALIGNMENTS, value);
}

export function findTooltipPosition(
    reference: { top: number; left: number; right: number; bottom: number },
    size: { width: number; height: number } | ((position: TooltipPosition) => { width: number; height: number }),
    bounds: { width: number; height: number },
    options: {
        position: TooltipPosition;
        offset: BaseCoreProperties['tooltipOffset'];
        enableRtl: boolean;
        arrowPadding: number;
    }
): { x: number; y: number; position: TooltipPosition; arrowOffset: number } {
    const { position, offset, enableRtl, arrowPadding } = options;
    const [side, align] = position.split('-') as [TooltipSide, 'start' | 'end' | undefined];
    const vertical = side === 'top' || side === 'bottom';
    const verticalOffset = normaliseOffset(typeof offset === 'object' && offset ? offset.vertical : offset);
    const horizontalOffset = normaliseOffset(typeof offset === 'object' && offset ? offset.horizontal : offset);
    const gap = vertical ? verticalOffset : horizontalOffset;
    const crossOffset = vertical ? horizontalOffset : verticalOffset;
    const fromEnd = (align === 'end') !== (vertical && enableRtl);
    const inset = align ? crossOffset * (fromEnd ? -1 : 1) : 0;
    const alignedReference = vertical
        ? { ...reference, left: reference.left + inset, right: reference.right + inset }
        : { ...reference, top: reference.top + inset, bottom: reference.bottom + inset };
    const opposite = (align ? `${OPPOSITE[side]}-${align}` : OPPOSITE[side]) as TooltipPosition;
    const placements = getEffectivePlacements([ALIGNMENTS[position], ALIGNMENTS[opposite]], enableRtl && vertical);
    const preferredSize = typeof size === 'function' ? size(position) : size;
    let oppositeSize = preferredSize;
    const result = findBestPlacement(
        alignedReference,
        (alignment) => {
            if (alignment === placements[0]) {
                return preferredSize;
            }
            oppositeSize = typeof size === 'function' ? size(opposite) : size;
            return oppositeSize;
        },
        bounds,
        placements,
        { gap, fallback: 'leastOverflow' }
    );
    const preferred = result.alignment === placements[0];
    const resolvedSize = preferred ? preferredSize : oppositeSize;
    const start = vertical ? reference.left : reference.top;
    const end = vertical ? reference.right : reference.bottom;
    let point = (start + end) / 2;
    if (align) {
        const arrowInset = Math.min(15 + crossOffset, (end - start) / 2);
        point = fromEnd ? end - arrowInset : start + arrowInset;
    }
    const length = vertical ? resolvedSize.width : resolvedSize.height;
    const padding = Math.min(arrowPadding, length / 2);
    return {
        x: result.x,
        y: result.y,
        position: preferred ? position : opposite,
        arrowOffset: Math.max(padding, Math.min(point - (vertical ? result.x : result.y), length - padding)),
    };
}

/**
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 *
 * Keeps a tooltip beside its source where it fits, so it does not cover the source's neighbours.
 */
export interface TooltipSidePlacement {
    /** The widest the tooltip may grow. */
    maxWidth: number;
    /** The narrowest a wrapping tooltip may be squeezed beside the source before another side is tried. */
    minWidth: number;
    /** Neighbouring content the above / below fallback must clear, e.g. the other inputs of a range. */
    getGroupRect?: () => Rect;
}

/**
 * Tries the preferred side, then the opposite side, then above or below the group, whichever edge of
 * the group the source is nearest. A side is used when the tooltip fits unwrapped in the space there,
 * or when that space is at least `minWidth` to wrap into.
 */
export function findTooltipSidePlacement(
    reference: Rect,
    group: Rect,
    boundsWidth: number,
    options: {
        position: 'left' | 'right';
        offset: BaseCoreProperties['tooltipOffset'];
        placement: Pick<TooltipSidePlacement, 'maxWidth' | 'minWidth'>;
        measureWidth: (maxWidth: number, position: TooltipPosition) => number;
    }
): { position: TooltipPosition; reference: Rect; maxWidth: number } {
    const { position, offset, placement, measureWidth } = options;
    const gap = normaliseOffset(typeof offset === 'object' && offset ? offset.horizontal : offset);
    const maxWidth = Math.min(placement.maxWidth, boundsWidth);
    for (const side of [position, OPPOSITE[position]] as const) {
        const space = Math.floor((side === 'right' ? boundsWidth - reference.right : reference.left) - gap);
        const width = Math.min(maxWidth, space);
        if (
            width > 0 &&
            (width >= placement.minWidth || measureWidth(maxWidth, side) <= width) &&
            measureWidth(width, side) <= space
        ) {
            return { position: side, reference, maxWidth: width };
        }
    }
    const above = reference.top - group.top <= group.bottom - reference.bottom;
    return {
        position: above ? 'top-start' : 'bottom-start',
        // Clear the whole group vertically, but keep the arrow on the source.
        reference: { left: reference.left, right: reference.right, top: group.top, bottom: group.bottom },
        maxWidth,
    };
}

function normaliseOffset(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 6;
}
