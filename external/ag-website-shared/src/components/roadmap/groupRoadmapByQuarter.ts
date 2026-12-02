import type { RoadmapItem } from './types';

/** Order cards take within a quarter: shipped work first, then in progress, then planned. */
const STATUS_ORDER: readonly string[] = ['shipped', 'in-progress', 'planned'] satisfies RoadmapItem['status'][];

function statusRank(status: string): number {
    const rank = STATUS_ORDER.indexOf(status);
    return rank === -1 ? STATUS_ORDER.length : rank;
}

export interface RoadmapQuarter<T> {
    quarter: number;
    year: number;
    items: T[];
}

/**
 * Group roadmap items into quarters of a year, in the order quarters first appear, with each quarter's
 * items ordered by status. The sort is stable, so items sharing a status keep their JSON order.
 *
 * Shared by `RoadmapBoard` and the markdown twin so both list items identically.
 */
export function groupRoadmapByQuarter<T extends Pick<RoadmapItem, 'q' | 'year'> & { status: string }>(
    items: T[]
): RoadmapQuarter<T>[] {
    const byQuarter = new Map<string, RoadmapQuarter<T>>();
    for (const item of items) {
        const key = `${item.year}-${item.q}`;
        const group = byQuarter.get(key) ?? { quarter: item.q, year: item.year, items: [] };
        group.items.push(item);
        byQuarter.set(key, group);
    }

    return [...byQuarter.values()].map((group) => ({
        ...group,
        items: group.items.sort((a, b) => statusRank(a.status) - statusRank(b.status)),
    }));
}
