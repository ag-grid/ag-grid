import type { AgColumn, ExcelImage } from 'ag-grid-community';

import type { ImageMarker, WorksheetImage } from '../../core/drawingTypes';
import type { WorksheetColumn, WorksheetRow } from '../../core/workbookTypes';
import type { ExcelAdapter } from '../gridAdapterTypes';

interface GridImageInput {
    image: ExcelImage;
    rowIndex: number;
    columnIndex: number;
}

interface GridImageSpans {
    images: ExcelImage[];
    rows: WorksheetRow[];
    columns: readonly (AgColumn | WorksheetColumn)[];
}

/** Snapshot the callback result at its one-based worksheet coordinates. */
export const excelImageAdapter: ExcelAdapter<GridImageInput, ExcelImage> = {
    adapt({ image, rowIndex, columnIndex }) {
        // read properties explicitly: an image or its position can have prototype getters.
        const {
            id,
            imageType,
            base64,
            altText,
            width,
            height,
            fitCell,
            positioning,
            rotation,
            transparency,
            recolor,
            position,
        } = image;
        return {
            id,
            imageType,
            base64,
            altText,
            width,
            height,
            fitCell,
            positioning,
            rotation,
            transparency,
            recolor,
            position: {
                row: position?.row || rowIndex,
                column: position?.column || columnIndex,
                offsetX: position?.offsetX,
                offsetY: position?.offsetY,
                rowSpan: position?.rowSpan,
                colSpan: position?.colSpan,
            },
        };
    },
};

/** Resolves row and column spans against Grid dimensions before the workbook calculates drawing anchors. */
export const excelImageSpanAdapter: ExcelAdapter<GridImageSpans, WorksheetImage[]> = {
    adapt({ images, rows, columns }) {
        if (!images.some((image) => !image.positioning && (image.position?.colSpan || image.position?.rowSpan))) {
            return images;
        }
        const widths = images.some((image) => !image.positioning && image.position?.colSpan)
            ? columns.map((column) => ('getActualWidth' in column ? column.getActualWidth() : column.width))
            : undefined;
        const width = (i: number) => widths?.[i];
        const height = (i: number) => Math.round(((rows[i]?.height || 20) * 96) / 72);
        return images.map((image): WorksheetImage => {
            const position = image.position;
            if (!position || image.positioning || image.fitCell || !(position.colSpan || position.rowSpan)) {
                return image;
            }
            const { column, colSpan, offsetX, row, rowSpan, offsetY } = position;
            return {
                ...image,
                endColumn: spanEnd(column, colSpan, offsetX, image.width, width),
                endRow: spanEnd(row, rowSpan, offsetY, image.height, height),
            };
        });
    },
};

// spans measure the remaining pixels against Grid widths and rounded row heights.
function spanEnd(
    coordinate: number | undefined,
    span: number | undefined,
    offset: number | undefined,
    size: number | undefined,
    cellSize: (index: number) => number | undefined
): ImageMarker | undefined {
    if (!span || span <= 1 || size == null || !Number.isFinite(size) || size <= 0) {
        return;
    }
    const start = coordinate != null && Number.isFinite(coordinate) ? Math.max(0, Math.floor(coordinate) - 1) : 0;
    let remaining = size;
    for (let i = start; i < start + span; i++) {
        const dimension = cellSize(i);
        if (dimension == null || dimension <= 0) {
            break;
        }
        if (remaining < dimension) {
            return { index: i, offset: remaining + (offset != null && Number.isFinite(offset) ? offset : 0) };
        }
        remaining -= dimension;
    }
}
