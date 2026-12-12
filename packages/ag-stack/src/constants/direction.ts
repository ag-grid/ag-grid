/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export enum Direction {
    Vertical,
    Horizontal,
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type VerticalDirection = 'up' | 'down';
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type HorizontalDirection = 'left' | 'right';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type VerticalSection = 'top' | 'bottom';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type VerticalSectionMap<T> = Record<VerticalSection, T>;
