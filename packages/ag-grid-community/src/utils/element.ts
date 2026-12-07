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
 * Puts the first `ordered.length` children of `eContainer`, which are `ordered`, in that order. The child holding
 * `eActive` is never moved, as moving it would blur it: the others go around it.
 */
export function _setChildOrderKeepingFocus(
    eContainer: HTMLElement,
    ordered: readonly HTMLElement[],
    eActive: Element | null
): void {
    let eFocused = eActive;
    while (eFocused && eFocused.parentElement !== eContainer) {
        eFocused = eFocused.parentElement;
    }
    const len = ordered.length;
    const keep = eFocused ? ordered.indexOf(eFocused as HTMLElement) : -1;
    const end = keep < 0 ? len : keep;
    // each child before the kept one goes in at its index, so the kept one is never the child moved
    for (let i = 0; i < end; ++i) {
        const eActual = eContainer.children[i] ?? null;
        if (eActual !== ordered[i]) {
            eContainer.insertBefore(ordered[i], eActual);
        }
    }
    // each child after it goes in after the one before
    for (let i = end + 1; i < len; ++i) {
        const ePrev = ordered[i - 1];
        if (ePrev.nextElementSibling !== ordered[i]) {
            ePrev.after(ordered[i]);
        }
    }
}
