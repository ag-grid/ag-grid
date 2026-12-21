import type { Framework } from '@ag-grid-types';

/**
 * Events a framework has no binding for, so their reference entries show no framework name there.
 */
const UNBOUND_EVENTS: Partial<Record<Framework, string[]>> = {
    // Only fires for bound property changes, which plain JavaScript does not have.
    javascript: ['componentStateChanged'],
    // The Angular component has no output for it: Grid Lifecycle says to set `onGridPreDestroyed` in `gridOptions`.
    angular: ['gridPreDestroyed'],
};

export const kebabCase = (str: string) => str.replace(/\B([A-Z])/g, '-$1').toLowerCase();

const isPrefixedEventHandler = (name: string) => /^on[A-Z]/.test(name);

/**
 * How a grid event is bound in the given framework, e.g. `cellClicked` is `onCellClicked` in React and
 * JavaScript, `(cellClicked)` in Angular and `@cell-clicked` in Vue. Returns undefined for anything that
 * is not an unprefixed event name, and for events the framework has no binding for.
 */
export function getFrameworkEventName({
    name,
    framework,
    isEvent,
}: {
    name: string;
    framework: Framework;
    isEvent?: boolean;
}): string | undefined {
    if (!isEvent || isPrefixedEventHandler(name) || UNBOUND_EVENTS[framework]?.includes(name)) {
        return undefined;
    }

    switch (framework) {
        case 'angular':
            return `(${name})`;
        case 'vue':
            return `@${kebabCase(name)}`;
        case 'react':
        case 'javascript':
            return `on${name[0].toUpperCase()}${name.slice(1)}`;
    }
}
