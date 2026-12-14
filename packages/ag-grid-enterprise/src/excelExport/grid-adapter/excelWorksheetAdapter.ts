import type { AgColumn, ExcelImage, ExcelTableConfig } from 'ag-grid-community';

import type { ImageMarker, WorksheetImage } from '../core/drawingTypes';
import type { WorksheetColumn, WorksheetOptions, WorksheetRow } from '../core/workbookTypes';
import type { ExcelGridSessionConfig } from './excelSerializingSession';

export interface GridWorksheet {
    name: string;
    table: { columns: GridExportColumn[]; rows: WorksheetRow[] };
}

export interface GridExportColumn extends WorksheetColumn {
    displayName: string;
    filterAllowed: boolean;
}

// Spans measure the remaining pixels against Grid widths and rounded row heights.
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
    for (let index = start; index < start + span; ++index) {
        const dimension = cellSize(index);
        if (dimension == null || dimension <= 0) {
            break;
        }
        if (remaining < dimension) {
            return { index, offset: remaining + (offset != null && Number.isFinite(offset) ? offset : 0) };
        }
        remaining -= dimension;
    }
}

function resolveSpans(images: ExcelImage[], rows: WorksheetRow[], columns?: AgColumn[]): WorksheetImage[] {
    if (!images.some((image) => !image.positioning && (image.position?.colSpan || image.position?.rowSpan))) {
        return images;
    }
    const widths = images.some((image) => !image.positioning && image.position?.colSpan)
        ? columns?.map((column) => column.getActualWidth())
        : undefined;
    const width = (i: number) => widths?.[i];
    const height = (i: number) => Math.round(((rows[i]?.height || 20) * 96) / 72);
    for (let i = 0, len = images.length; i < len; ++i) {
        const image = images[i];
        const position = image.position;
        if (!position || image.positioning || image.fitCell || !(position.colSpan || position.rowSpan)) {
            continue;
        }
        const { column, colSpan, offsetX, row, rowSpan, offsetY } = position;
        const placement: WorksheetImage = image;
        placement.endColumn = spanEnd(column, colSpan, offsetX, image.width, width);
        placement.endRow = spanEnd(row, rowSpan, offsetY, image.height, height);
    }
    return images;
}

export function getExcelWorksheetOptions(
    worksheet: GridWorksheet,
    config: ExcelGridSessionConfig,
    images: ExcelImage[],
    columnsToExport?: AgColumn[]
): WorksheetOptions {
    const options: WorksheetOptions = {
        margins: config.margins,
        pageSetup: config.pageSetup,
        headerFooterConfig: config.headerFooterConfig,
        suppressColumnOutline: config.suppressColumnOutline,
        rightToLeft: config.rightToLeft,
        frozenRowCount: config.frozenRowCount,
        frozenColumnCount: config.frozenColumnCount,
        protectSheet: config.protectSheet,
        images: resolveSpans(images, worksheet.table.rows, columnsToExport),
    };
    const tabColor = config.tabColor;
    if (tabColor != null) {
        if (typeof tabColor === 'string' && /^#?[0-9a-f]{6}$/i.test(tabColor)) {
            options.tabColor = tabColor;
        } else {
            config.log.warn(365);
        }
    }

    const { exportAsExcelTable, prependContent, appendContent, headerRowCount = 0 } = config;
    if (!exportAsExcelTable) {
        return options;
    }
    if (config.pivotModeActive) {
        config.log.warn(163, { featureName: 'pivot mode' });
        return options;
    }

    const tableConfig: Partial<ExcelTableConfig> = typeof exportAsExcelTable === 'boolean' ? {} : exportAsExcelTable;
    const { name, showColumnStripes, showRowStripes, showFilterButton, highlightFirstColumn, highlightLastColumn } =
        tableConfig;
    const { rows, columns: sheetColumns } = worksheet.table;
    // Custom rows can extend past the grid, but only exported grid columns have table headers.
    const columns =
        columnsToExport && columnsToExport.length < sheetColumns.length
            ? sheetColumns.slice(0, columnsToExport.length)
            : sheetColumns;
    const tableName = (name || 'AG-GRID-TABLE')
        .replace(/^[^a-zA-Z_]+/, '_')
        .replace(/\s/g, '_')
        .replace(/[^a-zA-Z0-9_]/g, '_');
    if (!columns.length || !rows.length || !tableName) {
        config.log.warn(165);
        return options;
    }

    options.table = {
        displayName: tableName,
        columns: columns.map((column) => column.displayName || ''),
        showFilterButtons: columns.map((column) =>
            showFilterButton === 'match' || showFilterButton === undefined
                ? (column.filterAllowed ?? false)
                : showFilterButton
        ),
        rowRange: [headerRowCount + (prependContent?.length ?? 0), rows.length - (appendContent?.length ?? 0)],
        showRowStripes: showRowStripes ?? true,
        showColumnStripes: showColumnStripes ?? false,
        highlightFirstColumn: highlightFirstColumn ?? false,
        highlightLastColumn: highlightLastColumn ?? false,
    };
    return options;
}
