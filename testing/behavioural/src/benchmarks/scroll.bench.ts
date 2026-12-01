import { suite } from 'vitest';

import type { ColDef, ColGroupDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, ScrollApiModule } from 'ag-grid-community';

import { BenchGridsManager, bench, scrollStep, sweep } from './bench-utils';

const modules = [ClientSideRowModelModule, ColumnApiModule, ScrollApiModule];

const buildCols = (count: number, pinned = 0): ColDef[] => {
    const cols: ColDef[] = [];
    for (let i = 0; i < count; ++i) {
        cols.push({
            colId: `c${i}`,
            field: `c${i}`,
            width: 120,
            pinned: i < pinned ? 'left' : undefined,
        });
    }
    return cols;
};

const buildGroupedCols = (blocks: number): (ColDef | ColGroupDef)[] => {
    const cols: (ColDef | ColGroupDef)[] = [];
    let next = 0;
    const leaves = (count: number): ColDef[] => {
        const leaves: ColDef[] = [];
        for (let i = 0; i < count; ++i, ++next) {
            leaves.push({ colId: `c${next}`, field: `c${next}`, width: 120 });
        }
        return leaves;
    };
    for (let b = 0; b < blocks; ++b) {
        cols.push(...leaves(1));
        cols.push({
            headerName: `g${b}`,
            children: [
                { headerName: `g${b}a`, children: leaves(3) },
                { headerName: `g${b}b`, children: leaves(4) },
            ],
        });
        cols.push(...leaves(2));
    }
    return cols;
};

const buildRows = (rowCount: number, colCount: number): Record<string, string>[] => {
    const rows: Record<string, string>[] = [];
    for (let r = 0; r < rowCount; ++r) {
        const row: Record<string, string> = {};
        for (let c = 0; c < colCount; ++c) {
            row[`c${c}`] = `r${r}c${c}`;
        }
        rows.push(row);
    }
    return rows;
};

// Built on first use, not at import: 200k cell values would otherwise be allocated even when the run is
// filtered to a bench in another file.
const memo = <T>(build: () => T): (() => T) => {
    let value: T | undefined;
    return () => (value ??= build());
};

const cols200 = memo(() => buildCols(200));
const cols200Pinned = memo(() => buildCols(200, 3));
const cols200Grouped = memo(() => buildGroupedCols(20));
const cols20 = memo(() => buildCols(20));
const rows1k = memo(() => buildRows(1000, 200));
const rows10k = memo(() => buildRows(10_000, 20));

suite('scroll — horizontal and vertical virtualisation', () => {
    let gridId = 0;
    const gridsManager = new BenchGridsManager({ modules });
    const benchScroll = (
        name: string,
        initial: GridOptions,
        act: (api: GridApi, viewport: HTMLElement, iter: number) => void
    ) => {
        const id = `SCROLL${++gridId}`;
        let api!: GridApi;
        let viewport!: HTMLElement;
        let iter = 0;
        bench(
            name,
            () => {
                act(api, viewport, iter++);
            },
            {
                setup: async () => {
                    await gridsManager.reset();
                    iter = 0;
                    api = gridsManager.createGrid(id, initial);
                    api.flushAllAnimationFrames();
                    viewport = document.querySelector(`#${id} .ag-grid-viewport`) as HTMLElement;
                    // The grid is built before the browser lays it out, and its widths settle on the
                    // resize observation that follows. Measuring before that measures an unsized grid.
                    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    api.flushAllAnimationFrames();
                    // Without a laid-out, overflowing viewport the browser clamps every scroll write to 0
                    // and the bench reports a fast number for doing nothing, which no assertion would catch.
                    if (
                        viewport.scrollWidth <= viewport.clientWidth &&
                        viewport.scrollHeight <= viewport.clientHeight
                    ) {
                        throw new Error('viewport is not laid out: neither axis can scroll');
                    }
                },
            }
        );
    };

    benchScroll(
        'horizontal scroll 200 cols (alternating far/near)',
        { columnDefs: cols200(), rowData: rows1k() },
        (api, viewport, i) => {
            scrollStep(viewport, i & 1 ? 0 : 12_000, 0);
            api.flushAllAnimationFrames();
        }
    );

    benchScroll(
        'horizontal scroll 200 cols, 3 pinned (alternating far/near)',
        { columnDefs: cols200Pinned(), rowData: rows1k() },
        (api, viewport, i) => {
            scrollStep(viewport, i & 1 ? 0 : 12_000, 0);
            api.flushAllAnimationFrames();
        }
    );

    /** Small steps are the common case: a wheel or trackpad gesture, not a jump to the far end. */
    benchScroll(
        'horizontal scroll 200 cols (small steps)',
        { columnDefs: cols200(), rowData: rows1k() },
        (api, viewport, i) => {
            scrollStep(viewport, 600 + sweep(i) * 120, 0);
            api.flushAllAnimationFrames();
        }
    );

    benchScroll(
        'horizontal scroll 200 grouped cols, 3 levels (small steps)',
        { columnDefs: cols200Grouped(), rowData: rows1k() },
        (api, viewport, i) => {
            scrollStep(viewport, 600 + sweep(i) * 120, 0);
            api.flushAllAnimationFrames();
        }
    );

    benchScroll(
        'vertical scroll 10k rows (alternating far/near)',
        { columnDefs: cols20(), rowData: rows10k() },
        (api, viewport, i) => {
            scrollStep(viewport, 0, i & 1 ? 0 : 100_000);
            api.flushAllAnimationFrames();
        }
    );

    benchScroll(
        'vertical scroll 10k rows (small steps)',
        { columnDefs: cols20(), rowData: rows10k() },
        (api, viewport, i) => {
            scrollStep(viewport, 0, 1000 + sweep(i) * 42);
            api.flushAllAnimationFrames();
        }
    );

    benchScroll(
        'vertical scroll 10k rows (small steps, ensureDomOrder)',
        { columnDefs: cols20(), rowData: rows10k(), ensureDomOrder: true },
        (api, viewport, i) => {
            scrollStep(viewport, 0, 1000 + sweep(i) * 42);
            api.flushAllAnimationFrames();
        }
    );

    benchScroll(
        'ensureColumnVisible across 200 cols',
        { columnDefs: cols200(), rowData: rows1k() },
        (api, _viewport, i) => {
            api.ensureColumnVisible(`c${(i * 37) % 200}`);
            api.flushAllAnimationFrames();
        }
    );
});
