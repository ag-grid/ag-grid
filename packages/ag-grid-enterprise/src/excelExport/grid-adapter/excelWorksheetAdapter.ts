import type { AgColumn, ExcelImage, ExcelTableConfig } from 'ag-grid-community';

import { toArgb } from '../core/files/ooxml/styles/styleMapping';
import type { ResolvedWorksheet, WorksheetOptions } from '../core/workbookTypes';
import type { ExcelGridSessionConfig } from './excelSerializingSession';

export function getExcelWorksheetOptions(
    worksheet: ResolvedWorksheet,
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
        images,
    };
    const tabColor = config.tabColor;
    if (tabColor != null) {
        if (typeof tabColor === 'string' && /^#?[0-9a-f]{6}$/i.test(tabColor)) {
            options.tabColor = toArgb(tabColor);
        } else {
            config.log.warn(365);
        }
    }

    if (images.some((image) => !image.positioning && image.position?.colSpan)) {
        options.legacyColumnWidths = columnsToExport?.map((column) => column.getActualWidth());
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
