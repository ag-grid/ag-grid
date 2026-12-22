import type { DrawingImage, ImageMarker, WorksheetImage } from '../drawingTypes';
import type { ResolvedWorksheet } from '../workbookTypes';
import { DEFAULT_BASE_COLUMN_WIDTH, DEFAULT_ROW_HEIGHT } from './excelConstants';
import { getExcelColumnWidth, pixelsToEMU } from './excelUtils';

/** Resolves one-based image placements against the final worksheet dimensions and returns drawing anchors in EMUs. */
export function resolveExcelImages(images: WorksheetImage[], worksheet: ResolvedWorksheet): DrawingImage[] {
    if (!images.length) {
        return [];
    }

    const { columns, rows } = worksheet.table;
    // keep nominal sizes for hidden cells, so their images reappear when the outline is expanded.
    const horizontal = createAxis(
        columns.map((column) => columnWidthToEMU(column.width)),
        // unlike col@width, sheetFormatPr@baseColWidth excludes the five-pixel padding.
        pixelsToEMU(DEFAULT_BASE_COLUMN_WIDTH * 7 + 5)
    );
    const vertical = createAxis(
        rows.map((row) => pointsToEMU(Math.max(0, finite(row.height, DEFAULT_ROW_HEIGHT)))),
        pointsToEMU(DEFAULT_ROW_HEIGHT)
    );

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
            image.endColumn
        );
        const y = resolveAxis(
            vertical,
            row,
            finite(position.offsetY, 0),
            fitCell ? undefined : image.height,
            image.endRow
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

function createAxis(sizes: number[], defaultSize: number) {
    const positions = [0];
    for (let i = 0, len = sizes.length; i < len; i++) {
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

            // resolve offsets across cells without rescanning preceding rows for every image.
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

function resolveAxis(
    axis: ReturnType<typeof createAxis>,
    index: number,
    offset: number,
    size: number | undefined,
    endMarker?: ImageMarker
) {
    const start = axis.position(index);
    const end = axis.position(index + 1);
    let origin = Math.max(0, start + pixelsToEMU(offset));
    if (size === undefined && origin >= end) {
        origin = start;
    }
    // consecutive zero-height rows share a coordinate but not an anchor.
    const from = origin === start ? { index, offset: 0 } : axis.marker(origin);
    const limit = size === undefined ? end : origin + pixelsToEMU(size);
    let to = limit === end ? { index: index + 1, offset: 0 } : axis.marker(limit);

    if (size !== undefined && endMarker && from.index === index) {
        const target = endMarker.index;
        const residual = pixelsToEMU(endMarker.offset);
        if (residual >= 0 && residual < axis.position(target + 1) - axis.position(target)) {
            to = { index: target, offset: residual };
        }
    }
    return { origin, size: limit - origin, from, to };
}

// the OOXML column width includes padding. For integer widths and a seven-pixel digit,
// the pixel formula reduces to width * 7 without another five pixels of padding.
const columnWidthToEMU = (width?: number): number => pixelsToEMU(getExcelColumnWidth(width) * 7);
const pointsToEMU = (points: number): number => Math.round(points * 12700);

const finite = (value: number | undefined, fallback: number): number =>
    value != null && Number.isFinite(value) ? value : fallback;
