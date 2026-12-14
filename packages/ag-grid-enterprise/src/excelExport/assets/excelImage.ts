import type { ExcelImage } from 'ag-grid-community';

import type { DrawingImage } from '../drawingTypes';
import type { ResolvedWorksheet } from '../workbookTypes';
import { DEFAULT_BASE_COLUMN_WIDTH, DEFAULT_ROW_HEIGHT } from './excelConstants';
import { getExcelColumnWidth, pixelsToEMU } from './excelUtils';

// OOXML col@width already includes padding; it is not Excel's displayed character count.
// With the writer's integer widths and seven-pixel digit width, the OOXML pixel formula
// trunc(((256 * width + trunc(128 / 7)) / 256) * 7) simplifies to width * 7. Do not add 5.
const columnWidthToEMU = (width?: number): number => pixelsToEMU(getExcelColumnWidth(width) * 7);
const pointsToEMU = (points: number): number => Math.round(points * 12700);

function createAxis(sizes: number[], defaultSize: number) {
    const positions = [0];
    for (let i = 0, len = sizes.length; i < len; ++i) {
        positions.push(positions[i] + sizes[i]);
    }
    const count = sizes.length;
    const end = positions[count];

    return {
        position(index: number): number {
            return index <= count ? positions[index] : end + (index - count) * defaultSize;
        },
        marker(position: number): { index: number; offset: number } {
            if (position >= end) {
                const extraCells = Math.floor((position - end) / defaultSize);
                return { index: count + extraCells, offset: position - end - extraCells * defaultSize };
            }

            // Resolve offsets across cells without rescanning preceding rows for every image.
            let low = 0;
            let high = count;
            while (low < high) {
                const mid = Math.ceil((low + high) / 2);
                if (positions[mid] <= position) {
                    low = mid;
                } else {
                    high = mid - 1;
                }
            }
            return { index: low, offset: position - positions[low] };
        },
    };
}

const finite = (value: number | undefined, fallback: number): number =>
    value != null && Number.isFinite(value) ? value : fallback;

function resolveAxis(
    axis: ReturnType<typeof createAxis>,
    index: number,
    offset: number,
    size: number | undefined,
    span: number | undefined,
    legacySize: (index: number) => number | undefined
) {
    const start = axis.position(index);
    const end = axis.position(index + 1);
    let origin = Math.max(0, start + pixelsToEMU(offset));
    if (size === undefined && origin >= end) {
        origin = start;
    }
    // Consecutive zero-height rows share a coordinate but not an anchor.
    const from = origin === start ? { index, offset: 0 } : axis.marker(origin);
    const limit = size === undefined ? end : origin + pixelsToEMU(size);
    let to = limit === end ? { index: index + 1, offset: 0 } : axis.marker(limit);

    // Legacy spans measured the residual offset against Grid widths and rounded row heights.
    // Keep valid legacy anchors, but normalise offsets outside the exported cell.
    if (size !== undefined && span && span > 1 && from.index === index) {
        let remaining = size;
        for (let i = index; i < index + span; ++i) {
            const cellSize = legacySize(i);
            if (cellSize == null || cellSize <= 0) {
                break;
            }
            if (remaining < cellSize) {
                const residual = pixelsToEMU(remaining + offset);
                if (residual >= 0 && residual < axis.position(i + 1) - axis.position(i)) {
                    to = { index: i, offset: residual };
                }
                break;
            }
            remaining -= cellSize;
        }
    }
    return { origin, size: limit - origin, from, to };
}

/** Resolve placements from document dimensions, without Grid columns or application callbacks. */
export function resolveExcelImages(
    images: ExcelImage[] = [],
    worksheet: ResolvedWorksheet,
    legacyColumnWidths?: number[]
): DrawingImage[] {
    if (!images.length) {
        return [];
    }

    const { columns, rows } = worksheet.table;
    // Keep nominal sizes for hidden cells, so their images reappear when the outline is expanded.
    const horizontal = createAxis(
        columns.map((column) => columnWidthToEMU(column.width)),
        // Unlike col@width, sheetFormatPr@baseColWidth excludes the five-pixel padding.
        pixelsToEMU(DEFAULT_BASE_COLUMN_WIDTH * 7 + 5)
    );
    const vertical = createAxis(
        rows.map((row) => pointsToEMU(Math.max(0, finite(row.height, DEFAULT_ROW_HEIGHT)))),
        pointsToEMU(DEFAULT_ROW_HEIGHT)
    );

    const legacyWidth = (i: number) => legacyColumnWidths?.[i];
    const legacyHeight = (i: number) => Math.round(((rows[i]?.height || 20) * 96) / 72);
    return images.map((image) => {
        const position = image.position ?? {};
        const column = Math.max(0, Math.floor(finite(position.column, 1)) - 1);
        const row = Math.max(0, Math.floor(finite(position.row, 1)) - 1);
        const fitCell = image.fitCell || !(finite(image.width, 0) > 0 && finite(image.height, 0) > 0);
        const x = resolveAxis(
            horizontal,
            column,
            finite(position.offsetX, 0),
            fitCell ? undefined : image.width,
            image.positioning ? undefined : position.colSpan,
            legacyWidth
        );
        const y = resolveAxis(
            vertical,
            row,
            finite(position.offsetY, 0),
            fitCell ? undefined : image.height,
            image.positioning ? undefined : position.rowSpan,
            legacyHeight
        );

        return {
            ...image,
            position: { ...position },
            box: {
                from: { col: x.from.index, row: y.from.index, offsetX: x.from.offset, offsetY: y.from.offset },
                to: { col: x.to.index, row: y.to.index, offsetX: x.to.offset, offsetY: y.to.offset },
                x: x.origin,
                y: y.origin,
                width: x.size,
                height: y.size,
            },
        };
    });
}
