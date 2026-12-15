import {
    _getElementRootNode,
    _setAriaActiveDescendant,
    _setAriaAutoComplete,
    _setAriaControls,
    _setAriaExpanded,
    _setAriaHasPopup,
    _setAriaRole,
} from 'ag-stack';

import type { AgAutocompleteList } from './agAutocompleteList';

/** Marks the input as a collapsed combobox over a listbox popup, before any list has opened. */
export function initComboboxAria(input: Element): void {
    _setAriaRole(input, 'combobox');
    _setAriaAutoComplete(input, 'list');
    _setAriaHasPopup(input, 'listbox');
    _setAriaExpanded(input, false);
}

/** Points the input at the open list and its active option; no list means collapsed. */
export function updateComboboxAria(input: Element, list: AgAutocompleteList | null | undefined): void {
    if (!list) {
        clearComboboxAria(input);
        return;
    }

    const root = _getElementRootNode(input);
    const listId = list.getListId();
    const eList = root.getElementById(listId);
    // An id reference is only exposed while it resolves in the input's own root and is not aria-hidden:
    // a popup in another root, or a listbox sitting behind a loading message, is unreachable for AT.
    const exposedListId = eList && !eList.closest('[aria-hidden="true"]') ? listId : null;
    const activeOptionId = exposedListId ? list.getActiveOptionId() : null;
    const renderedActiveOptionId = activeOptionId && root.getElementById(activeOptionId) ? activeOptionId : null;

    _setAriaExpanded(input, true);
    _setAriaControls(input, exposedListId);
    _setAriaActiveDescendant(input, renderedActiveOptionId);
}

export function clearComboboxAria(input: Element): void {
    _setAriaExpanded(input, false);
    _setAriaControls(input, null);
    _setAriaActiveDescendant(input, null);
}
