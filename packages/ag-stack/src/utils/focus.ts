import type { UtilBeanCollection } from '../interfaces/agBeanCollection';
import { _last } from './array';
import { _getTabIndex } from './browser';
import { _getActiveDomElement, _getDocument, _getElementRootNode } from './document';
import { FOCUSABLE_EXCLUDE, FOCUSABLE_SELECTOR, _isVisible } from './dom';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const FOCUS_MANAGED_CLASS = 'ag-focus-managed';

let keyboardModeActive: boolean = false;
let instanceCount: number = 0;

function addKeyboardModeEvents(doc: Document): void {
    if (instanceCount > 0) {
        return;
    }
    doc.addEventListener('keydown', toggleKeyboardMode);
    doc.addEventListener('mousedown', toggleKeyboardMode);
}

function removeKeyboardModeEvents(doc: Document): void {
    if (instanceCount > 0) {
        return;
    }
    doc.removeEventListener('keydown', toggleKeyboardMode);
    doc.removeEventListener('mousedown', toggleKeyboardMode);
}

function toggleKeyboardMode(event: KeyboardEvent | MouseEvent | TouchEvent): void {
    const isKeyboardActive = keyboardModeActive;
    const isKeyboardEvent = event.type === 'keydown';

    if (isKeyboardEvent) {
        // the following keys should not toggle keyboard mode.
        if (event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }
    }

    if (isKeyboardActive === isKeyboardEvent) {
        return;
    }

    keyboardModeActive = isKeyboardEvent;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _registerKeyboardFocusEvents(beans: UtilBeanCollection): () => void {
    const eDocument = _getDocument(beans);
    addKeyboardModeEvents(eDocument);

    instanceCount++;
    return () => {
        instanceCount--;
        removeKeyboardModeEvents(eDocument);
    };
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _isKeyboardMode(): boolean {
    return keyboardModeActive;
}

/**
 * Returns keyboard mode to a fresh page's state: for a test runner that keeps one module graph across files.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _resetKeyboardMode(): void {
    keyboardModeActive = false;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _findFocusableElements(
    rootNode: HTMLElement,
    exclude?: string | null,
    onlyUnmanaged = false
): HTMLElement[] {
    const focusableString = FOCUSABLE_SELECTOR;
    let excludeString = FOCUSABLE_EXCLUDE;

    if (exclude) {
        excludeString += ', ' + exclude;
    }

    if (onlyUnmanaged) {
        excludeString += ', [tabindex="-1"]';
    }

    const nodes = Array.prototype.slice
        .apply(rootNode.querySelectorAll(focusableString))
        .filter((node: HTMLElement) => {
            return _isVisible(node);
        }) as HTMLElement[];
    const excludeNodes = new Set(rootNode.querySelectorAll(excludeString));
    return excludeNodes.size ? nodes.filter((element) => !excludeNodes.has(element)) : nodes;
}

/** Named radios are one Tab stop, the focused or checked radio, as managed Tab handling bypasses the browser. */
export function _removeNonTabStopRadios(
    rootNode: HTMLElement,
    elements: HTMLElement[],
    activeEl: Element | null = (rootNode.getRootNode() as Document | ShadowRoot).activeElement
): HTMLElement[] {
    const groups = new Map<HTMLFormElement | null, Map<string, HTMLInputElement>>();

    for (let i = 0, len = elements.length; i < len; ++i) {
        const radio = elements[i];
        if (!isNamedRadio(radio) || (!radio.checked && radio !== activeEl)) {
            continue;
        }

        const { form, name } = radio;
        let groupsInForm = groups.get(form);
        if (!groupsInForm) {
            groupsInForm = new Map();
            groups.set(form, groupsInForm);
        }

        if (radio === activeEl || !groupsInForm.has(name)) {
            groupsInForm.set(name, radio);
        }
    }

    return groups.size
        ? elements.filter((element) => {
              const tabStop = isNamedRadio(element) ? groups.get(element.form)?.get(element.name) : null;
              return !tabStop || tabStop === element;
          })
        : elements;
}

/**
 * The tabbable elements in `root`, in native Tab order.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _getTabOrderedElements(root: HTMLElement, activeEl?: Element | null): HTMLElement[] {
    return _removeNonTabStopRadios(
        root,
        _findFocusableElements(root).filter((element) => element.tabIndex >= 0),
        activeEl
    ).sort((a, b) => (a.tabIndex || Number.MAX_SAFE_INTEGER) - (b.tabIndex || Number.MAX_SAFE_INTEGER));
}

function isNamedRadio(element: HTMLElement): element is HTMLInputElement {
    // avoid instanceof so radios from another window are recognised too.
    return (
        element.tagName === 'INPUT' &&
        (element as HTMLInputElement).type === 'radio' &&
        !!(element as HTMLInputElement).name
    );
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _focusInto(
    rootNode: HTMLElement,
    up = false,
    onlyUnmanaged = false,
    excludeTabGuards = false
): boolean {
    const focusableElements = _removeNonTabStopRadios(
        rootNode,
        _findFocusableElements(rootNode, excludeTabGuards ? '.ag-tab-guard' : null, onlyUnmanaged)
    );
    const toFocus = up ? _last(focusableElements) : focusableElements[0];

    if (toFocus) {
        toFocus.focus({ preventScroll: true });
        return true;
    }

    return false;
}

/**
 * Focuses into `rootNode` the way native Tab would: tabbable elements win, and the target is
 * scrolled into view within `rootNode`. Elements with a negative tabindex are only eligible when a
 * managed-focus wrapper inside `rootNode` owns their keyboard handling — bare tabindex="-1" content
 * would otherwise be a keyboard dead end. `excludeOwnTabGuards` skips the guards of `rootNode`
 * itself, while guards of nested components stay eligible so those components can place focus.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _focusIntoTabbableFirst(rootNode: HTMLElement, up = false, excludeOwnTabGuards = false): boolean {
    // an unreachable checked radio must not exclude the rest of its group.
    let candidates = _findFocusableElements(rootNode, ':disabled, [inert], [inert] *');
    if (excludeOwnTabGuards) {
        candidates = candidates.filter(
            (element) => !element.classList.contains('ag-tab-guard') || isEnterableNestedTabGuard(element, rootNode)
        );
    }
    const tabbable = candidates.filter((element) => element.tabIndex >= 0);
    const pool = tabbable.length
        ? tabbable
        : candidates.filter((element) => {
              const managedRoot = element.closest(`.${FOCUS_MANAGED_CLASS}`);
              return managedRoot !== null && rootNode.contains(managedRoot);
          });
    const root = _getElementRootNode(rootNode);
    const previous = root.activeElement;
    const tabStops = _removeNonTabStopRadios(rootNode, pool, previous);
    for (let i = 0, len = tabStops.length; i < len; ++i) {
        const toFocus = tabStops[up ? len - 1 - i : i];
        // Scroll before focusing: a nested tab guard moves focus on, and its component places the new target.
        _scrollVerticallyToShow(toFocus, rootNode);
        toFocus.focus({ preventScroll: true });
        // accept a redirect, but not focus lost when a control blurs or removes itself.
        const active = root.activeElement;
        if (active === toFocus || (active && active !== previous && active !== rootNode.ownerDocument.body)) {
            return true;
        }
    }

    return false;
}

/** A guard of a component nested in `rootNode`, guarding content its component can focus. */
function isEnterableNestedTabGuard(guard: HTMLElement, rootNode: HTMLElement): boolean {
    const guardedElement = guard.parentElement;
    return (
        guardedElement !== null &&
        guardedElement !== rootNode &&
        _findFocusableElements(guardedElement, '.ag-tab-guard').length > 0
    );
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _findNextFocusableElement(params: {
    beans: UtilBeanCollection;
    rootNode: HTMLElement;
    onlyManaged?: boolean | null;
    onlyUnmanaged?: boolean;
    backwards?: boolean;
}): HTMLElement | null {
    const { beans, rootNode, onlyManaged, onlyUnmanaged, backwards } = params;
    const activeEl = _getActiveDomElement(beans) as HTMLElement;

    let focusable = _findFocusableElements(rootNode, onlyManaged ? ':not([tabindex="-1"])' : null);
    if (onlyUnmanaged) {
        focusable = focusable.filter((el) => el === activeEl || _getTabIndex(el) !== '-1');
    }
    focusable = _removeNonTabStopRadios(rootNode, focusable);

    const activeIndex = onlyManaged ? focusable.findIndex((el) => el.contains(activeEl)) : focusable.indexOf(activeEl);

    const nextIndex = activeIndex + (backwards ? -1 : 1);

    if (nextIndex < 0 || nextIndex >= focusable.length) {
        return null;
    }

    return focusable[nextIndex];
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _findTabbableParent(node: HTMLElement | null, limit: number = 5): HTMLElement | null {
    let counter = 0;

    while (node && _getTabIndex(node) === null && ++counter <= limit) {
        node = node.parentElement;
    }

    if (_getTabIndex(node) === null) {
        return null;
    }

    return node;
}

/**
 * Like Element.scrollIntoView, but only scrolls within the grid, not the page.
 *
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _scrollHorizontallyToShow(target: HTMLElement): void {
    let container: HTMLElement | null = target;
    while (container && !_canScrollHorizontally(container)) {
        const parentEl: HTMLElement | null = container.parentElement;
        container = parentEl?.className.startsWith('ag-') ? parentEl : null;
    }
    if (!container) {
        return;
    }
    if (target === _findFocusableElements(container, null, true)[0]) {
        container.scrollLeft = 0;
    }
    const c = container.getBoundingClientRect();
    const t = target.getBoundingClientRect();
    if (t.left < c.left) {
        container.scrollLeft -= c.left - t.left;
    } else if (t.right > c.right) {
        container.scrollLeft += t.right - c.right;
    }
}

function _canScrollHorizontally(el: HTMLElement): boolean {
    const overflowX = getComputedStyle(el).overflowX;
    return overflowX === 'auto' || overflowX === 'scroll';
}

/** Scrolls every vertically scrollable ancestor of `target`, up to and including `root`, to show it. */
function _scrollVerticallyToShow(target: HTMLElement, root: HTMLElement): void {
    for (let container = target.parentElement; container; container = container.parentElement) {
        const overflowY = getComputedStyle(container).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') {
            const c = container.getBoundingClientRect();
            const t = target.getBoundingClientRect();
            if (t.top < c.top) {
                container.scrollTop -= c.top - t.top;
            } else if (t.bottom > c.bottom) {
                container.scrollTop += t.bottom - c.bottom;
            }
        }
        if (container === root) {
            return;
        }
    }
}
