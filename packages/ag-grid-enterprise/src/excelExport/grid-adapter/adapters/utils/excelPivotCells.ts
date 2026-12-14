import type { AgColumn, BeanCollection, ExcelExportParams, ExcelImage, RowNode } from 'ag-grid-community';

import { dateFromExcelSerial } from '../../../core/assets/excelUtils';
import type { CacheField, PivotLine, PivotScalar, PreparedPivot } from '../../../core/pivotTable';
import type { WorksheetCell } from '../../../core/workbookTypes';
import { excelImageAdapter, excelImageSpanAdapter } from '../excelImageAdapter';
import { createPivotStyles } from './excelPivotStyles';

function cellValue({ data }: WorksheetCell, field: CacheField): PivotScalar {
    if (data?.value == null) {
        return null;
    }
    if (field.kind === 'date') {
        return dateFromExcelSerial(Number(data.value));
    }
    if (data.type === 'b') {
        return data.value === '1';
    }
    return data.type === 'n' ? Number(data.value) : data.value;
}

// A generated result column is identified by the entire pivot path and the measure, not its caption.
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

export function applyPivotCells(
    beans: BeanCollection,
    prepared: PreparedPivot,
    sourceColumns: (AgColumn | undefined)[],
    sourceNodes: RowNode[] | undefined,
    root: RowNode,
    callback: ExcelExportParams['addImageToCell']
): void {
    const { report, source, resource, options } = prepared;
    const { config, fields, headerRows, headerCols, rowItems, colItems } = resource;
    const reportImages: ExcelImage[] = [];
    const sourceImages: ExcelImage[] = [];
    const styles = sourceNodes && createPivotStyles(beans, prepared);
    const resultColumns = getResultColumns(beans, prepared);
    const groups = new Map<RowNode, Map<string, RowNode>>();

    // Resolve each level under its parent: the same label can appear in several branches.
    function childGroup(parent: RowNode, key: string) {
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
    }

    // Only the drawing is taken from the callback. Replacing a cell would invalidate the cache or report.
    function addImage(
        images: ExcelImage[],
        row: number,
        col: number,
        column: AgColumn | undefined,
        value: PivotScalar
    ) {
        if (!column || !callback) {
            return;
        }
        const added = callback(row + 1, column, value instanceof Date ? value.toISOString() : String(value ?? ''));
        if (!added) {
            return;
        }
        const image = excelImageAdapter.adapt({ image: added.image, rowIndex: row + 1, columnIndex: col + 1 });
        images.push(image);
    }

    function member(line: PivotLine, depth: number, row: number, col: number, field: number, node: RowNode) {
        const target = report.table.rows[row].cells[col];
        const column = sourceColumns[field];
        if (column && target?.data && line.display !== 'subtotalAfter') {
            const key = fields[field].items[line.path[depth]];
            styles?.body(target, column, node, row + 1, key);
            addImage(reportImages, row, col, column, key);
        }
    }

    // Only member labels have a source field. Measure captions and synthetic totals do not.
    for (const [i, line] of colItems.entries()) {
        for (let depth = 0; depth < line.path.length; depth++) {
            const row = Number(config.fieldHeaders) + depth;
            member(line, depth, row, headerCols + i, config.columns[depth].field, root);
        }
    }
    for (const [i, line] of rowItems.entries()) {
        const row = headerRows + i;
        let node = root;
        for (let depth = 0; depth < line.path.length; depth++) {
            const field = config.rows[depth].field;
            if (styles) {
                node = childGroup(node, String(fields[field].items[line.path[depth]] ?? ''));
            }
            if (config.layout === 'compact' && depth !== line.path.length - 1) {
                continue;
            }
            member(line, depth, row, config.layout === 'compact' ? 0 : depth, field, node);
        }
        for (const cell of report.table.rows[row].cells) {
            if (cell.columnIndex != null && cell.data?.value != null) {
                const col = cell.columnIndex;
                const index = col - headerCols;
                const measure = colItems[index].measure;
                const field = config.values[measure].field;
                const value = cellValue(cell, fields[field]);
                const column = resultColumns[index] ?? beans.valueColsSvc!.columns[measure];
                styles?.body(cell, column, node, row + 1, value, field, measure);
                addImage(reportImages, row, col, resultColumns[index], value);
            }
        }
    }

    if (styles) {
        sourceColumns.forEach((column, i) => {
            if (column) {
                styles.header(source.table.rows[0].cells[i], column);
            }
        });
    }
    for (let row = 1; row < source.table.rows.length; row++) {
        const cells = source.table.rows[row].cells;
        for (let col = 0; col < cells.length; col++) {
            const column = sourceColumns[col];
            if (column) {
                const value = cellValue(cells[col], fields[col]);
                if (sourceNodes) {
                    styles?.body(cells[col], column, sourceNodes[row - 1], row + 1, value, col);
                }
                addImage(sourceImages, row, col, column, value);
            }
        }
    }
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
        rows[0].height = config.headerHeight;
        if (config.rowHeight != null) {
            for (let i = 1; i < rows.length; i++) {
                rows[i].height = config.rowHeight;
            }
        }
        options.source = {
            ...options.source,
            images: excelImageSpanAdapter.adapt({ images: sourceImages, rows, columns }),
        };
    }
}
