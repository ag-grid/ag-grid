import type { IEnvironment } from '../interfaces/iEnvironment';
import { _createAgElement } from '../utils/dom';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _initDetachedStyledRoot(
    env: IEnvironment,
    child: HTMLElement
): [element: HTMLElement, destroy: () => void] {
    const [outer, inner] = _createStyledRootElements();
    inner.appendChild(child);
    return [outer, initStyledRootElements(env, outer, inner)];
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _initStyledRoot(env: IEnvironment, parent: HTMLElement | ShadowRoot, child: HTMLElement): () => void {
    const [outer, inner] = _createStyledRootElements();
    inner.appendChild(child);
    // Attached first, as one inside the root needs no event routing of its own.
    parent.appendChild(outer);
    const destroy = initStyledRootElements(env, outer, inner);
    return () => {
        destroy();
        outer.remove();
    };
}

function initStyledRootElements(env: IEnvironment, outer: HTMLElement, inner: HTMLElement): () => void {
    const removeRoute = env.addDetachedRoot(outer);
    const removeTheme = _initStyledRootFromInnerOfThreeElements(env, inner);
    if (!removeRoute) {
        return removeTheme;
    }
    return () => {
        removeRoute();
        removeTheme();
    };
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _createStyledRootElements(): [outer: HTMLElement, inner: HTMLElement] {
    const el = { tag: 'div', cls: 'ag-styled-root' } as const;
    const outer = _createAgElement({ ...el, children: [{ ...el, children: [el] }] });
    return [outer, outer.firstElementChild!.firstElementChild as HTMLElement];
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _initStyledRootFromInnerOfThreeElements(
    env: IEnvironment,
    inner: HTMLElement,
    postApplyClasses?: () => void,
    hasAncestorStyledRoot?: boolean,
    legacyThemeClassesInherited?: boolean
): () => void {
    const middle = inner.parentElement!;
    const outer = middle.parentElement!;
    const applyClasses = () => {
        const [inheritClass, applyClass, directionClass] = env.getStyledRootClasses(
            hasAncestorStyledRoot,
            legacyThemeClassesInherited
        );
        outer.className = ['ag-styled-root', inheritClass].join(' ');
        middle.className = ['ag-styled-root', applyClass].join(' ');
        inner.className = ['ag-styled-root', directionClass].join(' ');
        postApplyClasses?.();
    };
    applyClasses();
    return env.onThemeChanged(applyClasses);
}
