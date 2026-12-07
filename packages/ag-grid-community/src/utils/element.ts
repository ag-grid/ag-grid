import type { AgElementParams } from 'ag-stack';
import { _createAgElement } from 'ag-stack';

import type { AgComponentSelectorType } from '../widgets/component';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type ElementParams = AgElementParams<AgComponentSelectorType>;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _createElement<T extends HTMLElement = HTMLElement>(
    params: AgElementParams<AgComponentSelectorType>
): T {
    return _createAgElement(params);
}

/**
 * Puts `ordered`, children of `eContainer`, in that order, moving the fewest: those outside the longest run already in
 * order. The child holding `eActive` is never moved, as moving it would blur it.
 */
export function _setChildOrderKeepingFocus(
    eContainer: HTMLElement,
    ordered: readonly HTMLElement[],
    eActive: Element | null
): void {
    const len = ordered.length;
    let inOrder = true;
    for (let i = 1; inOrder && i < len; ++i) {
        inOrder = ordered[i - 1].nextElementSibling === ordered[i];
    }
    if (inOrder) {
        return;
    }

    const placeOf = new Map<Element, number>();
    const children = eContainer.children;
    for (let i = 0, n = children.length; i < n; ++i) {
        placeOf.set(children[i], i);
    }
    const places = ordered.map((el) => placeOf.get(el) ?? -1);

    let eFocused = eActive;
    while (eFocused && eFocused.parentElement !== eContainer) {
        eFocused = eFocused.parentElement;
    }
    const keep = eFocused ? ordered.indexOf(eFocused as HTMLElement) : -1;
    const stays = new Array<boolean>(len).fill(false);
    if (keep < 0) {
        markLongestRun(places, 0, len, -1, Infinity, stays);
    } else {
        // the focused child stays, so the run is made of the children on its side of it
        stays[keep] = true;
        markLongestRun(places, 0, keep, -1, places[keep], stays);
        markLongestRun(places, keep + 1, len, places[keep], Infinity, stays);
    }

    // back to front, each child that moves goes in before the one after it, the last after the last that stays
    let eLastStaying: HTMLElement | null = null;
    for (let i = len - 1; i >= 0 && !eLastStaying; --i) {
        if (stays[i]) {
            eLastStaying = ordered[i];
        }
    }
    for (let i = len - 1; i >= 0; --i) {
        if (stays[i]) {
            continue;
        }
        const el = ordered[i];
        if (i + 1 < len) {
            ordered[i + 1].before(el);
        } else if (eLastStaying) {
            eLastStaying.after(el);
        } else {
            eContainer.appendChild(el);
        }
    }
}

/** Marks in `stays` the longest run of `places[from..to)` that increases and lies between `low` and `high`. */
function markLongestRun(places: number[], from: number, to: number, low: number, high: number, stays: boolean[]): void {
    // `tails[n]` is the index ending the run of length n + 1 that ends on the lowest place; `before` links each run
    const tails: number[] = [];
    const before = new Array<number>(to - from);
    for (let i = from; i < to; ++i) {
        const place = places[i];
        if (place <= low || place >= high) {
            continue;
        }
        let lo = 0;
        let hi = tails.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (places[tails[mid]] < place) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        before[i - from] = lo > 0 ? tails[lo - 1] : -1;
        tails[lo] = i;
    }
    for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = before[i - from]) {
        stays[i] = true;
    }
}
