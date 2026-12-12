/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(value, max));
}
