import type { Framework, MenuItem } from '@ag-grid-types';
import { getPageNameFromPath } from '@components/docs/utils/urlPaths';

export function getMenuItemFromPageName({
    menuItems,
    pageName,
}: {
    menuItems: MenuItem[];
    pageName: string;
}): MenuItem | undefined {
    return menuItems.reduce<MenuItem | undefined>((foundItem, section) => {
        if (foundItem) {
            return foundItem;
        } else if (section.path === pageName) {
            return section;
        } else if (section.children) {
            return getMenuItemFromPageName({ menuItems: section.children, pageName });
        }
    }, undefined);
}

/**
 * The frameworks the docs nav item for the page at `path` is restricted to, if any.
 *
 * Resolved at build time, so a page hands the framework selector this list rather than the whole
 * docs nav, which would otherwise be serialised into every page a second time.
 */
export function getNavItemFrameworks({
    menuItems,
    path,
}: {
    menuItems: MenuItem[];
    path: string;
}): Framework[] | undefined {
    return getMenuItemFromPageName({ menuItems, pageName: getPageNameFromPath(path) })?.frameworks;
}
