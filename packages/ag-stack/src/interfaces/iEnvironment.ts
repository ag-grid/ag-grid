export interface IEnvironment {
    readonly beanName: 'environment';

    addGlobalCSS(css: string, debugId: string): void;

    getDefaultListItemHeight(): number;

    /**
     * Returns `[inheritClass, applyClass, directionClass]` for the three styled-root levels.
     * Pass `legacyThemeClassesInherited` for styled roots nested inside the legacy theme
     * element (i.e. the grid's own root), where the theme classes already apply and must not
     * be copied; detached styled roots (popups etc.) can be mounted outside it and omit it.
     */
    getStyledRootClasses(
        hasAncestorStyledRoot?: boolean,
        legacyThemeClassesInherited?: boolean
    ): [inheritClass: string, applyClass: string, directionClass: string];

    /** Subscribes to theme-change events. Returns an unsubscribe fn. */
    onThemeChanged(handler: () => void): () => void;

    /**
     * Has the tooltip service hear the events of `element`, a styled root mounted on its own; returns the remover, or
     * `undefined` when `element` is in the root's own tree, not a shadow root under it, or no tooltip service is
     * registered.
     */
    addDetachedRoot(element: HTMLElement): (() => void) | undefined;

    /** Tags `element` as belonging to this instance. */
    setInstanceDomData(element: HTMLElement): void;

    isElementInThisInstance(element: Element): boolean;
}
