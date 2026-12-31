import type { AgColumn, BeanCollection, ExcelExportParams, ExcelImage, RowNode } from 'ag-grid-community';

import { dateFromExcelSerial } from '../../../core/assets/excelUtils';
import type { CacheField, PivotLine, PivotScalar, PreparedPivot } from '../../../core/pivotTable';
import type { WorksheetCell } from '../../../core/workbookTypes';
import { excelImageAdapter, excelImageSpanAdapter } from '../excelImageAdapter';
import { createPivotStyles } from './excelPivotStyles';

/** Applies Grid styles and image callbacks to the prepared report and source sheet without replacing their values. */
export function applyPivotCells(
    beans: BeanCollection,
    prepared: PreparedPivot,
    sourceColumns: (AgColumn | undefined)[],
    sourceNodes: RowNode[] | undefined,
    root: RowNode,
    callback: ExcelExportParams['addImageToCell']
): void {
    const styles = sourceNodes && createPivotStyles(beans, prepared);
    const reportImages: ExcelImage[] = [];
    const sourceImages: ExcelImage[] = [];
    applyReportCells(
        beans,
        prepared,
        sourceColumns,
        root,
        styles,
        callback && createImageCollector(callback, reportImages)
    );
    applySourceCells(
        beans,
        prepared,
        sourceColumns,
        sourceNodes,
        styles,
        callback && createImageCollector(callback, sourceImages)
    );
    attachImages(prepared, reportImages, sourceImages);
}

function applyReportCells(
    beans: BeanCollection,
    prepared: PreparedPivot,
    sourceColumns: (AgColumn | undefined)[],
    root: RowNode,
    styles?: ReturnType<typeof createPivotStyles>,
    addImage?: ReturnType<typeof createImageCollector>
): void {
    const { report, resource } = prepared;
    const { config, fields, headerRows, headerCols, rowItems, colItems } = resource;
    const resultColumns = getResultColumns(beans, prepared);
    const childGroup = createGroupLookup();

    function member(line: PivotLine, depth: number, row: number, col: number, field: number, node?: RowNode) {
        const target = report.table.rows[row].cells[col];
        const column = sourceColumns[field];
        if (!column || !target?.data || line.display === 'subtotalAfter') {
            return;
        }
        const key = fields[field].items[line.path[depth]];
        if (node) {
            styles?.body(target, column, node, row + 1, key);
        }
        addImage?.(row, col, column, key);
    }

    if (styles) {
        for (const [cell, owner] of prepared.headings) {
            const column =
                owner && ('measure' in owner ? beans.valueColsSvc!.columns[owner.measure] : sourceColumns[owner.field]);
            styles.header(cell, column);
        }
    }
    if (addImage) {
        for (let i = 0, len = colItems.length; i < len; i++) {
            const line = colItems[i];
            for (let j = 0, depth = line.path.length; j < depth; j++) {
                const row = Number(config.fieldHeaders) + j;
                member(line, j, row, headerCols + i, config.columns[j].field);
            }
        }
    }
    for (let i = 0, len = rowItems.length; i < len; i++) {
        const line = rowItems[i];
        const row = headerRows + i;
        let node = root;
        for (let j = 0, depth = line.path.length; j < depth; j++) {
            const field = config.rows[j].field;
            if (styles) {
                node = childGroup(node, String(fields[field].items[line.path[j]] ?? ''));
            }
            if (config.layout === 'compact' && j !== depth - 1) {
                continue;
            }
            member(line, j, row, config.layout === 'compact' ? 0 : j, field, node);
        }
        for (const cell of report.table.rows[row].cells) {
            if (cell.columnIndex == null || cell.data?.value == null) {
                continue;
            }
            const col = cell.columnIndex;
            const resultIndex = col - headerCols;
            const measure = colItems[resultIndex].measure;
            const field = config.values[measure].field;
            const column = resultColumns[resultIndex] ?? beans.valueColsSvc!.columns[measure];
            const value = cellValue(beans, column, cell, fields[field]);
            styles?.body(cell, column, node, row + 1, value, field, measure);
            addImage?.(row, col, column, value);
        }
    }
}

// a generated result column is identified by the entire pivot path and the measure, not its caption.
function getResultColumns({ pivotResultCols, valueColsSvc }: BeanCollection, { resource }: PreparedPivot) {
    const { config, fields, colItems } = resource;
    const values = valueColsSvc!.columns;
    if (!config.columns.length) {
        return values;
    }
    const results = new Map<string, AgColumn>();
    for (const column of pivotResultCols?.pivotCols ?? []) {
        const { pivotKeys } = column.colDef;
        if (column.primaryColumn && pivotKeys) {
            results.set(JSON.stringify([column.primaryColumn.colId, ...pivotKeys]), column);
        }
    }
    return colItems.map(({ path, measure }) => {
        const keys = path.map((item, depth) => String(fields[config.columns[depth].field].items[item] ?? ''));
        return results.get(JSON.stringify([values[measure].colId, ...keys]));
    });
}

function createGroupLookup() {
    const groups = new Map<RowNode, Map<string, RowNode>>();

    // resolve each level under its parent: the same label can appear in several branches.
    return (parent: RowNode, key: string) => {
        let children = groups.get(parent);
        if (!children) {
            children = new Map();
            for (const child of parent.childrenAfterGroup ?? []) {
                if (child.group && !child.footer) {
                    children.set(child.key ?? '', child);
                }
            }
            groups.set(parent, children);
        }
        return children.get(key) ?? parent;
    };
}

function applySourceCells(
    beans: BeanCollection,
    { source, resource: { fields } }: PreparedPivot,
    sourceColumns: (AgColumn | undefined)[],
    sourceNodes: RowNode[] | undefined,
    styles?: ReturnType<typeof createPivotStyles>,
    addImage?: ReturnType<typeof createImageCollector>
): void {
    if (styles) {
        const headers = source.table.rows[0].cells;
        for (let i = 0, len = sourceColumns.length; i < len; i++) {
            const column = sourceColumns[i];
            if (!column) {
                continue;
            }
            styles.header(headers[i], column);
        }
    }
    for (let i = 1; i < source.table.rows.length; i++) {
        const cells = source.table.rows[i].cells;
        for (let j = 0; j < cells.length; j++) {
            const column = sourceColumns[j];
            if (!column) {
                continue;
            }
            const value = cellValue(beans, column, cells[j], fields[j]);
            if (sourceNodes) {
                styles?.body(cells[j], column, sourceNodes[i - 1], i + 1, value, j);
            }
            addImage?.(i, j, column, value);
        }
    }
}

function cellValue(
    { dataTypeSvc }: BeanCollection,
    column: AgColumn,
    { data }: WorksheetCell,
    field: CacheField
): PivotScalar {
    if (data?.value == null) {
        return null;
    }
    if (field.kind === 'date') {
        const date = dateFromExcelSerial(Number(data.value));
        const localDate = new Date(
            date.getUTCFullYear(),
            date.getUTCMonth(),
            date.getUTCDate(),
            date.getUTCHours(),
            date.getUTCMinutes(),
            date.getUTCSeconds(),
            date.getUTCMilliseconds()
        );
        const source = column.pivotValueColumn ?? column;
        const type = dataTypeSvc?.getBaseDataType(source);
        return type === 'dateString' || type === 'dateTimeString'
            ? (dataTypeSvc!.getDateFormatterFunction(source)(localDate) ?? null)
            : localDate;
    }
    if (data.type === 'b') {
        return data.value === '1';
    }
    return data.type === 'n' ? Number(data.value) : data.value;
}

function createImageCollector(callback: NonNullable<ExcelExportParams['addImageToCell']>, images: ExcelImage[]) {
    // only the drawing is taken from the callback. Replacing a cell would invalidate the cache or report.
    return (row: number, col: number, column: AgColumn, value: PivotScalar) => {
        const added = callback(row + 1, column, value instanceof Date ? value.toISOString() : String(value ?? ''));
        if (!added) {
            return;
        }
        const image = excelImageAdapter.adapt({ image: added.image, rowIndex: row + 1, columnIndex: col + 1 });
        images.push(image);
    };
}

function attachImages(
    { report, source, options }: PreparedPivot,
    reportImages: ExcelImage[],
    sourceImages: ExcelImage[]
): void {
    if (reportImages.length) {
        options.report = {
            ...options.report,
            images: excelImageSpanAdapter.adapt({
                images: reportImages,
                rows: report.table.rows,
                columns: report.table.columns,
            }),
        };
    }
    if (sourceImages.length) {
        const { rows, columns } = source.table;
        options.source = {
            ...options.source,
            images: excelImageSpanAdapter.adapt({ images: sourceImages, rows, columns }),
        };
    }
}
