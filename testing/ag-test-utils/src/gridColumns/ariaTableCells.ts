const CELL_SELECTOR = '[role="row"], [role="columnheader"], [role="gridcell"], [role="rowheader"]';

/** Hidden from assistive technology by ARIA, or by theme `display: none` rules that happy-dom does not apply. */
export const isHiddenFromAt = (el: Element): boolean =>
    el.closest('[aria-hidden="true"], .ag-hidden, .ag-header-group-cell-no-group.ag-header-span-height') != null;

/** The cells a browser places in `row`, in DOM order: its outermost ARIA cells not hidden from assistive technology. */
export const accessibleRowCells = (row: Element): Element[] =>
    Array.from(row.querySelectorAll('[role="columnheader"], [role="gridcell"], [role="rowheader"]')).filter(
        (cell) => cell.parentElement!.closest(CELL_SELECTOR) === row && !isHiddenFromAt(cell)
    );
