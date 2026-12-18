/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface TooltipSourceEntry {
    /** The source registered before this one on the same element. */
    nextTooltipSource: TooltipSourceEntry | undefined;
    canShowTooltip(): boolean;
    /** Shows the tooltip at once for a long touch that started at `touchStart`. */
    showTooltipForTouch(touchStart: Touch): void;
}

/** A source element: each instance's latest source sits under its `tooltipSourceKey`, linked to the earlier ones. */
type TooltipSourceNode = Node & { [sourceKey: symbol]: TooltipSourceEntry | undefined };

export function _registerTooltipSource(key: symbol, element: Node, entry: TooltipSourceEntry): void {
    const node = element as TooltipSourceNode;
    entry.nextTooltipSource = node[key];
    node[key] = entry;
}

export function _unregisterTooltipSource(key: symbol, element: Node, entry: TooltipSourceEntry): void {
    const node = element as TooltipSourceNode;
    let source = node[key];
    if (source === entry) {
        node[key] = entry.nextTooltipSource;
    } else {
        while (source && source.nextTooltipSource !== entry) {
            source = source.nextTooltipSource;
        }
        if (source) {
            source.nextTooltipSource = entry.nextTooltipSource;
        }
    }
    entry.nextTooltipSource = undefined;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getTooltipSources(key: symbol, node: Node): TooltipSourceEntry | undefined {
    return (node as TooltipSourceNode)[key];
}
