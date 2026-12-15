import type {
    AgColumn,
    ExcelExportParams,
    ExcelImage,
    ExcelTableConfig,
    ExcelWorksheetConfigParams,
    GridSerializingParams,
} from 'ag-grid-community';
import { _addGridCommonParams } from 'ag-grid-community';

import type { ResolvedWorksheet, WorksheetColumn, WorksheetOptions, WorksheetRow } from '../../core/workbookTypes';
import type { WorksheetStyle } from '../../core/worksheetStyle';
import type { ExcelAdapter } from '../gridAdapterTypes';
import { excelImageSpanAdapter } from './excelImageAdapter';

export interface GridExportColumn extends WorksheetColumn {
    displayName: string;
    filterAllowed: boolean;
}

export interface GridWorksheetConfig extends ExcelExportParams, Pick<GridSerializingParams, 'gos' | 'log'> {
    pivotModeActive?: boolean;
}

interface GridWorksheetData {
    config: GridWorksheetConfig;
    columns: GridExportColumn[];
    columnsToExport: AgColumn[];
    rows: WorksheetRow[];
    images: ExcelImage[];
    styles: WorksheetStyle[];
    headerRowCount: number;
    frozenRowCount: number;
    frozenColumnCount: number;
}

/** Only workbook inputs cross this boundary. Rows and cells transfer without a second copy. */
export interface PreparedExcelWorksheet {
    worksheet: ResolvedWorksheet;
    styles: readonly WorksheetStyle[];
    options: WorksheetOptions;
}

interface GridColumnInput {
    column: AgColumn | null;
    index: number;
    displayName: string;
    columnWidth: ExcelExportParams['columnWidth'];
}

export const excelColumnAdapter: ExcelAdapter<GridColumnInput, GridExportColumn> = {
    adapt({ column, index, displayName, columnWidth }) {
        const filterAllowed = column?.isFilterAllowed() ?? false;
        let width: number | undefined;
        if (columnWidth) {
            width = typeof columnWidth === 'number' ? columnWidth : columnWidth({ column, index });
        } else if (column) {
            width = Math.max(column.getActualWidth(), 75);
        }
        return { width, displayName, filterAllowed };
    },
};

export const excelWorksheetAdapter: ExcelAdapter<GridWorksheetData, PreparedExcelWorksheet> = {
    adapt(data) {
        const { config } = data;
        const { sheetName, gos, log } = config;
        const name =
            typeof sheetName === 'function' ? sheetName(_addGridCommonParams(gos, {})) : (sheetName ?? 'ag-grid');
        const { rows, columns, styles, images, columnsToExport, frozenRowCount, frozenColumnCount } = data;
        return {
            worksheet: {
                name: String(name),
                table: { rows, columns: columns.map(({ width, outlineLevel }) => ({ width, outlineLevel })) },
            },
            styles,
            options: {
                ...getExcelSheetOptions(config, log),
                frozenRowCount: frozenRowCount || undefined,
                frozenColumnCount: frozenColumnCount || undefined,
                images: excelImageSpanAdapter.adapt({ images, rows, columns: columnsToExport }),
                table: getExcelTable(data),
            },
        };
    },
};

export function getExcelSheetOptions(
    config: ExcelWorksheetConfigParams,
    log: GridSerializingParams['log']
): WorksheetOptions {
    const options: WorksheetOptions = {
        margins: config.margins,
        pageSetup: config.pageSetup,
        headerFooterConfig: config.headerFooterConfig,
        suppressColumnOutline: config.suppressColumnOutline,
        rightToLeft: config.rightToLeft,
        protectSheet: config.protectSheet,
    };
    const tabColor = config.tabColor;
    if (tabColor != null) {
        if (typeof tabColor === 'string' && /^#?[0-9a-f]{6}$/i.test(tabColor)) {
            options.tabColor = tabColor;
        } else {
            log.warn(365);
        }
    }

    return options;
}

/** Normalises a requested table name before the workbook assigns its numeric suffix. */
export function getTableName(name?: string): string {
    return (name || 'AG-GRID-TABLE')
        .replace(/^[^a-zA-Z_]+/, '_')
        .replace(/\s/g, '_')
        .replace(/[^a-zA-Z0-9_]/g, '_');
}

function getExcelTable(data: GridWorksheetData): WorksheetOptions['table'] {
    const { config } = data;
    const { exportAsExcelTable, prependContent, appendContent } = config;
    if (!exportAsExcelTable) {
        return;
    }
    if (config.pivotModeActive) {
        config.log.warn(163, { featureName: 'pivot mode' });
        return;
    }

    const tableConfig: Partial<ExcelTableConfig> = typeof exportAsExcelTable === 'boolean' ? {} : exportAsExcelTable;
    const { name, showColumnStripes, showRowStripes, showFilterButton, highlightFirstColumn, highlightLastColumn } =
        tableConfig;
    const { rows, columns: sheetColumns, columnsToExport, headerRowCount } = data;
    // custom rows can extend past the grid, but only exported grid columns have table headers.
    const columns =
        columnsToExport.length < sheetColumns.length ? sheetColumns.slice(0, columnsToExport.length) : sheetColumns;
    const tableName = getTableName(name);
    if (!columns.length || !rows.length || !tableName) {
        config.log.warn(165);
        return;
    }

    return {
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
}
