import type { IEnvironment } from '../interfaces/iEnvironment';
import { _createAgElement } from '../utils/dom';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _initDetachedStyledRoot(
    env: IEnvironment,
    child: HTMLElement
): [element: HTMLElement, destroy: () => void] {
    return initStyledRootElements(env, child);
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _initStyledRoot(
    env: IEnvironment,
    parent: HTMLElement | ShadowRoot,
    child: HTMLElement,
    withoutTooltipSources?: boolean
): () => void {
    const [outer, destroy] = initStyledRootElements(env, child, parent, withoutTooltipSources);
    return () => {
        destroy();
        outer.remove();
    };
}

function initStyledRootElements(
    env: IEnvironment,
    child: HTMLElement,
    parent?: HTMLElement | ShadowRoot,
    withoutTooltipSources?: boolean
): [element: HTMLElement, destroy: () => void] {
    const [outer, inner] = _createStyledRootElements();
    inner.appendChild(child);
    const removeTheme = _initStyledRootFromInnerOfThreeElements(env, inner);
    // Classed before attached, so a custom element connects themed; routed after, as one inside the root needs none.
    parent?.appendChild(outer);
    const removeRoute = withoutTooltipSources ? undefined : env.addDetachedRoot(outer);
    if (!removeRoute) {
        return [outer, removeTheme];
    }
    return [
        outer,
        () => {
            removeRoute();
            removeTheme();
        },
    ];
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
