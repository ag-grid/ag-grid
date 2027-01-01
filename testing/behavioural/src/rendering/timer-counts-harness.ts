import { asyncSetTimeout, nextAnimationFrame, printTestReport } from 'ag-test-utils';
import { mockGridLayout } from 'ag-test-utils/polyfills/mockGridLayout';

/** Large enough that a timer per row or per cell dwarfs any ceiling, small enough to stay cheap. */
export const ROW_COUNT = 100;
export const COL_COUNT = 10;
export const GROUP_COUNT = 10;

export type TimerCounts = { timeout: number; interval: number; raf: number };
export type TimerCeilings = Record<string, TimerCounts>;

export const columnFields = Array.from({ length: COL_COUNT }, (_, c) => `c${c}`);

export function makeRows(offset: number): Record<string, number>[] {
    return Array.from({ length: ROW_COUNT }, (_, r) => {
        const row: Record<string, number> = { id: r, g: r % GROUP_COUNT };
        for (let c = 0; c < COL_COUNT; ++c) {
            row[`c${c}`] = r * COL_COUNT + c + offset;
        }
        return row;
    });
}

/** Rows `updateAll` changes, and the offset `replaceRows` uses: both differ from every earlier value of a cell. */
export function updateAllRowsData(api: { forEachNode(cb: (node: any) => void): void }) {
    const updates: Record<string, number>[] = [];
    api.forEachNode((node) => {
        if (!node.data) {
            return;
        }
        const data = { ...node.data };
        for (const field of columnFields) {
            data[field] += 1;
        }
        updates.push(data);
    });
    return updates;
}

export const REPLACED_ROWS_OFFSET = 100_000;

/** Auto height measures `offsetHeight`, which is 0 without this: every cell would retry as if React had not drawn it. */
export function mockCellWrapperHeights(): () => void {
    mockGridLayout.useRealOffsetDimensions = true;
    mockGridLayout.elementHeightOverride = (el) => (el.classList.contains('ag-cell-wrapper') ? 50 : undefined);
    return () => {
        mockGridLayout.useRealOffsetDimensions = false;
        mockGridLayout.elementHeightOverride = undefined;
    };
}

/**
 * Counts calls on both `window` and `globalThis`, as the grid reaches timers through either.
 * Plain wrappers, not `vi.spyOn`: testing-library's `waitFor` takes a spied `setTimeout` for fake timers.
 */
export function trackTimers() {
    const targets: any[] = window === (globalThis as any) ? [window] : [window, globalThis];
    const names = { timeout: 'setTimeout', interval: 'setInterval', raf: 'requestAnimationFrame' } as const;
    const counts: TimerCounts = { timeout: 0, interval: 0, raf: 0 };
    const originals: [any, string, unknown][] = [];
    for (const target of targets) {
        for (const kind of Object.keys(names) as (keyof TimerCounts)[]) {
            const name = names[kind];
            const original = target[name];
            originals.push([target, name, original]);
            target[name] = function (this: unknown, ...args: unknown[]) {
                ++counts[kind];
                return original.apply(this, args);
            };
        }
    }
    return {
        read: (): TimerCounts => ({ ...counts }),
        reset: () => {
            counts.timeout = counts.interval = counts.raf = 0;
        },
        /** Takes out frames the test itself waited on, which the wrapper counted. */
        discountFrames: (frames: number) => {
            counts.raf -= frames;
        },
        stop: () => {
            for (const [target, name, original] of originals) {
                target[name] = original;
            }
        },
    };
}

const MAX_SETTLE_TICKS = 10;

/**
 * Waits in ticks of `tickMs`, each also draining a frame, until one schedules no timer, so a chain of deferred
 * callbacks lands in its own phase. A chain whose links are real delays needs a tick as long as its longest link.
 * Throws if timers are still being scheduled after `MAX_SETTLE_TICKS`.
 */
export async function settleTimers(
    tracker: { read(): TimerCounts; discountFrames(frames: number): void },
    tickMs = 0,
    phase = '',
    /** Runs one tick: React's `act` per tick lets it render between ticks, which polling portals wait for. */
    runTick: (tick: () => Promise<void>) => Promise<void> = (tick) => tick()
): Promise<void> {
    let last = '';
    for (let tick = 1; tick <= MAX_SETTLE_TICKS; ++tick) {
        const before = tracker.read();
        await runTick(async () => {
            await nextAnimationFrame();
            await asyncSetTimeout(tickMs);
        });
        const after = tracker.read();
        // The tick's own frame is the one raf call it expects.
        const quiet =
            after.timeout === before.timeout && after.interval === before.interval && after.raf === before.raf + 1;
        tracker.discountFrames(1);
        if (quiet) {
            return;
        }
        last = `+${after.timeout - before.timeout} timeouts, +${after.interval - before.interval} intervals, +${after.raf - before.raf - 1} frames`;
    }
    throw new Error(
        `${phase}: timers still being scheduled after ${MAX_SETTLE_TICKS} settle ticks (last tick ${last})`
    );
}

/**
 * Throws, listing every phase over its ceiling (or without one), so one run shows all the drift.
 * A new phase has no ceiling: its message prints the counts to copy in.
 * With `AG_TEST_REPORT` set, every count is printed first, for `timer-counts-diff.mjs`.
 */
export function checkTimerCounts(measured: Map<string, TimerCounts>, ceilings: TimerCeilings, suite: string): void {
    printTestReport(
        'timer counts',
        [...measured].map(
            ([key, c]) => `TIMERS|count|${suite}|${key}|timeout=${c.timeout} interval=${c.interval} raf=${c.raf}`
        )
    );
    const problems: string[] = [];
    for (const [key, counts] of measured) {
        const ceiling = ceilings[key];
        const actual = `timeout=${counts.timeout} interval=${counts.interval} raf=${counts.raf}`;
        if (!ceiling) {
            problems.push(`TIMERS|new|${key}|${actual}`);
            continue;
        }
        for (const kind of ['timeout', 'interval', 'raf'] as const) {
            if (counts[kind] > ceiling[kind]) {
                problems.push(`TIMERS|over|${key}|${kind} ${counts[kind]} > ${ceiling[kind]} (${actual})`);
            }
        }
    }
    if (problems.length) {
        throw new Error(`timer counts changed:\n${problems.join('\n')}`);
    }
}
