import type { ExcelImage, ExcelWorksheet } from 'ag-grid-community';

import type { DrawingImage } from '../drawingTypes';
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

/** Resolve placements from document dimensions, without Grid columns or application callbacks. */
export function resolveExcelImages(images: ExcelImage[] = [], worksheet: ExcelWorksheet): DrawingImage[] {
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

    return images.map((image) => {
        const position = image.position ?? {};
        const column = Math.max(0, Math.floor(finite(position.column, 1)) - 1);
        const row = Math.max(0, Math.floor(finite(position.row, 1)) - 1);
        const x = Math.max(0, horizontal.position(column) + pixelsToEMU(finite(position.offsetX, 0)));
        const y = Math.max(0, vertical.position(row) + pixelsToEMU(finite(position.offsetY, 0)));
        const fitCell = image.fitCell || !(finite(image.width, 0) > 0 && finite(image.height, 0) > 0);
        const right = fitCell ? Math.max(x, horizontal.position(column + 1)) : x + pixelsToEMU(image.width!);
        const bottom = fitCell ? Math.max(y, vertical.position(row + 1)) : y + pixelsToEMU(image.height!);
        const fromColumn = horizontal.marker(x);
        const fromRow = vertical.marker(y);
        const toColumn = horizontal.marker(right);
        const toRow = vertical.marker(bottom);

        return {
            ...image,
            position: { ...position },
            box: {
                from: {
                    col: fromColumn.index,
                    row: fromRow.index,
                    offsetX: fromColumn.offset,
                    offsetY: fromRow.offset,
                },
                to: { col: toColumn.index, row: toRow.index, offsetX: toColumn.offset, offsetY: toRow.offset },
                x,
                y,
                width: right - x,
                height: bottom - y,
            },
        };
    });
}
