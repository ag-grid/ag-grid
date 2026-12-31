// The show delay outlasts each sweep, so no tooltip shows: this measures hovering before a tooltip.
import { suite } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllCommunityModule } from 'ag-grid-community';

import { BenchGridsManager, bench, untimedPrepare } from './bench-utils';

const ROW_COUNT = 2000;
const COL_COUNT = 10;

const buildCols = (): ColDef[] => {
    const cols: ColDef[] = [];
    for (let i = 0; i < COL_COUNT; ++i) {
        cols.push({ colId: `c${i}`, field: `c${i}`, tooltipValueGetter: (params) => `Tip ${params.value}` });
    }
    return cols;
};

const buildData = (): any[] => {
    const rows: any[] = [];
    for (let r = 0; r < ROW_COUNT; ++r) {
        const row: any = { id: `${r}` };
        for (let c = 0; c < COL_COUNT; ++c) {
            row[`c${c}`] = `r${r}c${c}`;
        }
        rows.push(row);
    }
    return rows;
};

const fire = (target: Element, type: string, bubbles: boolean, related: Element | null, x: number): void => {
    target.dispatchEvent(
        new MouseEvent(type, { bubbles, composed: true, relatedTarget: related, clientX: x, clientY: x })
    );
};

/** Moves the pointer through every rendered cell, with the events a browser fires for the cell and its value. */
const sweepCells = (gridElement: HTMLElement): void => {
    const cells = gridElement.querySelectorAll('.ag-cell');
    let prev: Element | null = null;
    for (let i = 0, len = cells.length; i < len; ++i) {
        const cell = cells[i];
        const inner = cell.firstElementChild;
        if (prev) {
            const prevInner = prev.firstElementChild;
            fire(prevInner ?? prev, 'mouseout', true, cell, i);
            if (prevInner) {
                fire(prevInner, 'mouseleave', false, cell, i);
            }
            fire(prev, 'mouseleave', false, cell, i);
        }
        fire(inner ?? cell, 'mouseover', true, prev, i);
        fire(cell, 'mouseenter', false, prev, i);
        if (inner) {
            fire(inner, 'mouseenter', false, prev, i);
        }
        fire(inner ?? cell, 'mousemove', true, null, i + 0.5);
        prev = cell;
    }
    if (prev) {
        fire(prev, 'mouseout', true, null, 0);
        fire(prev, 'mouseleave', false, null, 0);
    }
};

suite('tooltip hover — pointer sweeps over cells with tooltips', () => {
    const gridsManager = new BenchGridsManager({ modules: [AllCommunityModule] });
    const data = buildData();
    const options: GridOptions = { columnDefs: buildCols(), tooltipShowDelay: 2000 };
    let gridSeq = 0;

    const benchSweep = (name: string, freshCells: boolean) => {
        const id = `tooltip-hover-${++gridSeq}`;
        let api!: GridApi;
        let gridElement!: HTMLElement;
        const measure = () => sweepCells(gridElement);
        bench(
            name,
            freshCells
                ? untimedPrepare(() => {
                      api.setGridOption('rowData', []);
                      api.flushAllAnimationFrames();
                      api.setGridOption('rowData', data);
                      api.flushAllAnimationFrames();
                  }, measure)
                : measure,
            {
                setup: async () => {
                    await gridsManager.reset();
                    api = gridsManager.createGrid(id, { ...options, rowData: data });
                    api.flushAllAnimationFrames();
                    gridElement = document.getElementById(id)!;
                    sweepCells(gridElement);
                },
            }
        );
    };

    benchSweep('sweep — cells never hovered', true);
    benchSweep('sweep — cells hovered before', false);
});
