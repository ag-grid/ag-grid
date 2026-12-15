import type { Rect } from '../popup/popupPositionUtils';

const POINTER_TOLERANCE = 2;

export function isPointInTooltipGap(
    x: number,
    y: number,
    departure: { x: number; y: number; fromTooltip: boolean },
    source: Rect,
    tooltip: Rect,
    vertical: boolean
): boolean {
    if (
        source.right <= source.left ||
        source.bottom <= source.top ||
        tooltip.right <= tooltip.left ||
        tooltip.bottom <= tooltip.top
    ) {
        return false;
    }
    let sourceEdge: number;
    let tooltipEdge: number;
    if (vertical && tooltip.bottom < source.top) {
        sourceEdge = source.top;
        tooltipEdge = tooltip.bottom;
    } else if (vertical && tooltip.top > source.bottom) {
        sourceEdge = source.bottom;
        tooltipEdge = tooltip.top;
    } else if (!vertical && tooltip.right < source.left) {
        sourceEdge = source.left;
        tooltipEdge = tooltip.right;
    } else if (!vertical && tooltip.left > source.right) {
        sourceEdge = source.right;
        tooltipEdge = tooltip.left;
    } else {
        return false;
    }
    const progress = ((vertical ? departure.y : departure.x) - sourceEdge) / (tooltipEdge - sourceEdge);
    if (progress < 0 || progress > 1) {
        return false;
    }
    const from = departure.fromTooltip ? tooltip : source;
    const cross = vertical ? departure.x : departure.y;
    if (
        cross < (vertical ? from.left : from.top) - POINTER_TOLERANCE ||
        cross > (vertical ? from.right : from.bottom) + POINTER_TOLERANCE
    ) {
        return false;
    }
    const target = departure.fromTooltip ? source : tooltip;
    const corners = [
        { x: target.left, y: target.top },
        { x: target.right, y: target.top },
        { x: target.right, y: target.bottom },
        { x: target.left, y: target.bottom },
    ];
    const point = { x, y };
    // A diagonal route can enter the popup's side after passing its nearest edge.
    for (let i = 0; i < corners.length; ++i) {
        if (isInTriangle(point, departure, corners[i], corners[(i + 1) % corners.length])) {
            return true;
        }
    }
    return false;
}

type Point = { x: number; y: number };

function crossProduct(a: Point, b: Point, c: Point): number {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function isInTriangle(point: Point, a: Point, b: Point, c: Point): boolean {
    if (
        point.x < Math.min(a.x, b.x, c.x) - POINTER_TOLERANCE ||
        point.x > Math.max(a.x, b.x, c.x) + POINTER_TOLERANCE ||
        point.y < Math.min(a.y, b.y, c.y) - POINTER_TOLERANCE ||
        point.y > Math.max(a.y, b.y, c.y) + POINTER_TOLERANCE
    ) {
        return false;
    }
    const direction = Math.sign(crossProduct(a, b, c));
    if (!direction) {
        return false;
    }
    const corners = [a, b, c];
    for (let i = 0; i < corners.length; ++i) {
        const start = corners[i];
        const end = corners[(i + 1) % corners.length];
        if (
            direction * crossProduct(start, end, point) <
            -POINTER_TOLERANCE * Math.hypot(end.x - start.x, end.y - start.y)
        ) {
            return false;
        }
    }
    return true;
}
