export interface BreadcrumbTrailItem {
    name: string;
    /** Where the step links to. A step without one is shown as plain text. */
    url?: string;
    /** Plain text shown after the item, outside its link, such as the library version. */
    note?: string;
}

/**
 * Adds the library version to a docs page's trail, as `(v37.0.0)`: after the framework step, or
 * after the page itself where the trail has no framework step, as on the page that step links to.
 */
export function withDocsVersion(items: BreadcrumbTrailItem[], version?: string): BreadcrumbTrailItem[] {
    if (!version || items.length === 0) {
        return items;
    }

    // A docs trail is the site root, the framework step when there is one, then the page
    const versionIndex = items.length > 2 ? 1 : items.length - 1;
    return items.map((item, index) => (index === versionIndex ? { ...item, note: `(v${version})` } : item));
}
