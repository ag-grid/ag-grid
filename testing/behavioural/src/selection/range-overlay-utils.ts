import type { GridApi } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';

/** The range outline pieces in the first row, as `colIds covered:side edges`. */
export const rangeOverlays = (api: GridApi): string[] => {
    const columns = api.getAllDisplayedColumns();
    const overlays = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-row[row-index="0"] .ag-range-overlay');
    return Array.from(overlays, (overlay) => {
        const start = parseFloat(overlay.style.insetInlineStart);
        const end = start + parseFloat(overlay.style.width);
        const covered = columns.filter(
            (col) => col.getLeft()! >= start && col.getLeft()! + col.getActualWidth() <= end
        );
        const edges = ['start', 'end'].filter((edge) => overlay.classList.contains(`ag-range-overlay-${edge}`));
        return `${covered.map((col) => col.getColId()).join(',')}:${edges.join(',')}`;
    });
};
