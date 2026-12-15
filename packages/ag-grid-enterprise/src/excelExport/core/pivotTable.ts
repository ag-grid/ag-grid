import { createPivotCacheRecords, pivotKey } from './ooxml/pivotCache';
import { WorkbookError } from './workbookError';
import type {
    OoxmlTable,
    ResolvedWorksheet,
    WorksheetCell,
    WorksheetHandle,
    WorksheetOptions,
    WorksheetRow,
} from './workbookTypes';
import type { WorksheetStyle } from './worksheetStyle';

export type PivotScalar = string | number | boolean | Date | null;
export type PivotSummary = 'sum' | 'average' | 'min' | 'max';
export type PivotCalculation =
    'percentOfRow' | 'percentOfCol' | 'percentOfTotal' | 'percentOfParentRow' | 'percentOfParentCol';

export interface PivotField {
    header: string;
    recordCount?: boolean;
    width?: number;
    numberFormat?: string;
}

export interface PivotAxisField {
    field: number;
    subtotals: boolean;
    bottom?: boolean;
    sort?: 'ascending' | 'descending';
    items?: ReadonlyMap<string, { caption?: string; expanded?: boolean }>;
    expanded?: boolean;
}

export interface PivotMeasure {
    field: number;
    caption: string;
    summary: PivotSummary;
    calculation?: PivotCalculation;
    numberFormat?: string;
}

// cache items belong to a field, but the same items can be ordered differently under each parent.
export type PivotAxisOrder = Map<string, { index: number; children?: PivotAxisOrder }>;

export interface PivotReportInput {
    name: string;
    reportSheet: string;
    sourceSheet: string;
    tableName: string;
    fields: PivotField[];
    rows: PivotAxisField[];
    rowOrder?: PivotAxisOrder;
    columns: PivotAxisField[];
    columnOrder?: PivotAxisOrder;
    values: PivotMeasure[];
    layout: 'compact' | 'outline' | 'tabular';
    rowGrandTotals: boolean;
    columnGrandTotals: boolean;
    fieldHeaders: boolean;
    drillIndicators: boolean;
    style: string;
    headerHeight?: number;
    rowHeight?: number;
    columnWidth?: number;
    freezeHeaders?: boolean;
    maxValueColumns?: number;
}

export interface PivotOptions {
    report?: Omit<WorksheetOptions, 'table'>;
    source?: Omit<WorksheetOptions, 'table'>;
    table?: Partial<
        Pick<
            OoxmlTable,
            | 'showRowStripes'
            | 'showColumnStripes'
            | 'highlightFirstColumn'
            | 'highlightLastColumn'
            | 'showFilterButtons'
        >
    >;
}

export interface CacheField {
    header: string;
    axis?: PivotAxisField;
    items: PivotScalar[];
    kind?: 'text' | 'number' | 'date' | 'boolean';
    blank?: boolean;
    min?: number;
    max?: number;
    fractional?: boolean;
    longText?: boolean;
}

export interface PivotLine {
    path: number[];
    type?: 'grand' | 'default';
    measure: number;
    display?: 'labelOnly' | 'heading' | 'subtotalAfter';
}

export interface PivotResource {
    source: WorksheetHandle;
    name: string;
    fields: CacheField[];
    config: PivotReportInput;
    records: string;
    count: number;
    rowItems: PivotLine[];
    colItems: PivotLine[];
    height: number;
    width: number;
    headerRows: number;
    headerCols: number;
    rowHeaderCaption?: string;
    colHeaderCaption?: string;
    missingAsZero: boolean;
    formats: number[];
    sourceFormats: number[];
}

interface AxisNode {
    children: Map<number, AxisNode>;
    parent?: AxisNode;
    path: number[];
}

interface Accumulator {
    value: number;
    count: number;
}

type Aggregates = Map<AxisNode, Map<AxisNode, Accumulator[]>>;

interface PivotData {
    rowRoot: AxisNode;
    colRoot: AxisNode;
    aggregates: Aggregates;
}

type ReportLayout = ReturnType<typeof getReportLayout>;
type ReportHeadings = Map<WorksheetCell, HeadingSource | undefined>;
type HeadingSource = { field: number } | { measure: number };

export type PreparedPivot = ReturnType<typeof preparePivotReport>;

/** Reserves a case-insensitive name in the supplied set, allowing room for a numeric suffix within 255 characters. */
export function uniquePivotName(name: string, names: Set<string>): string {
    const base = name.replace(/\p{Cc}/gu, ' ').trim() || 'Field';
    const truncate = (length: number) => base.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
    let candidate = truncate(255);
    let suffixNumber = 1;
    while (names.has(candidate.toLowerCase())) {
        const suffix = '_' + ++suffixNumber;
        candidate = truncate(255 - suffix.length) + suffix;
    }
    names.add(candidate.toLowerCase());
    return candidate;
}

/** Consumes the source records once to build the report, source sheet and cache before workbook registration. */
export function preparePivotReport(
    input: PivotReportInput,
    records: Iterable<readonly PivotScalar[]>,
    options: PivotOptions
) {
    const { config, cache } = preparePivotFields(input);
    const { sourceRecords, dictionaries, data } = collectPivotRecords(config, cache, records);
    sortCacheFields(config, cache, dictionaries, data);

    const { reportRows, headings, ...layout } = renderReport(config, cache, data);
    const styles = createPivotStyles(config, cache);
    const report: ResolvedWorksheet = {
        name: config.reportSheet,
        table: {
            rows: reportRows,
            columns: Array.from({ length: layout.width }, () => ({ width: config.columnWidth ?? 145 })),
        },
    };

    // write cache indices after sorting, before the source sheet consumes the typed records.
    const count = sourceRecords.length;
    const cacheRecords = createPivotCacheRecords(cache, dictionaries, sourceRecords);
    const source = createSourceSheet(config, cache, sourceRecords, styles);
    const table = createSourceTable(config, cache, count, options.table);
    const resource = {
        ...layout,
        fields: cache,
        config,
        count,
        records: cacheRecords,
    };
    return { resource, styles, report, headings, source, table, options };
}

function preparePivotFields(input: PivotReportInput) {
    const copyAxis = (axis: PivotAxisField) => ({
        ...axis,
        items: axis.items && new Map(Array.from(axis.items, ([key, state]) => [key, { ...state }] as const)),
    });
    const rows = input.rows.map(copyAxis);
    const columns = input.columns.map(copyAxis);
    const { fields, values } = input;
    const axes = [...rows, ...columns];
    const axesByField = new Map(axes.map((axis) => [axis.field, axis]));
    if (
        !axes.length ||
        axes.length !== axesByField.size ||
        !values.length ||
        values.length > 256 ||
        fields.length > 16384 ||
        [...axes, ...values].some(({ field }) => !fields[field])
    ) {
        invalidPivot('fields');
    }
    const names = new Set<string>();
    const cache: CacheField[] = fields.map(({ header }, fieldIndex) => ({
        header: uniquePivotName(header, names),
        axis: axesByField.get(fieldIndex),
        items: [],
    }));
    const config = {
        ...input,
        rows,
        columns,
        values: values.map((measure) => ({ ...measure, caption: uniquePivotName(measure.caption, names) })),
    };
    return { config, cache };
}

function collectPivotRecords(config: PivotReportInput, cache: CacheField[], records: Iterable<readonly PivotScalar[]>) {
    const { rows, columns, values, maxValueColumns } = config;
    const sourceRecords: PivotScalar[][] = [];
    const dictionaries = cache.map(() => new Map<string, number>());
    const rowRoot: AxisNode = { children: new Map(), path: [] };
    const colRoot: AxisNode = { children: new Map(), path: [] };
    const aggregates: Aggregates = new Map();
    const indices: number[] = [];
    let columnCount = 0;
    for (const record of records) {
        if (record.length !== cache.length || sourceRecords.length >= 1048575) {
            invalidPivot('source size');
        }
        const valuesForRow = record.map((raw, fieldIndex) => {
            const field = cache[fieldIndex];
            const value = raw === '' ? null : raw instanceof Date ? new Date(raw) : raw;
            addScalar(field, value);
            if (field.axis) {
                const key = pivotKey(value);
                const dictionary = dictionaries[fieldIndex];
                let index = dictionary.get(key);
                if (index == null) {
                    index = field.items.push(value) - 1;
                    dictionary.set(key, index);
                }
                indices[fieldIndex] = index;
            }
            return value;
        });
        sourceRecords.push(valuesForRow);
        const columnNode = addPath(colRoot, columns, indices);
        if (columns.length && !aggregates.get(rowRoot)?.has(columnNode)) {
            columnCount += values.length;
            if (maxValueColumns != null && maxValueColumns >= 0 && columnCount > maxValueColumns) {
                invalidPivot('maximum value columns');
            }
        }
        accumulate(aggregates, addPath(rowRoot, rows, indices), columnNode, values, valuesForRow);
    }
    if (!sourceRecords.length) {
        invalidPivot('empty source');
    }
    return { sourceRecords, dictionaries, data: { rowRoot, colRoot, aggregates } };
}

function addScalar(field: CacheField, value: PivotScalar): void {
    if (value == null) {
        field.blank = true;
        return;
    }
    let kind: CacheField['kind'] = 'text';
    if (typeof value === 'number' || value instanceof Date) {
        const number = Number(value);
        if (
            !Number.isFinite(number) ||
            Math.abs(number) >= 1e15 ||
            (value instanceof Date && (value.getUTCFullYear() < 1900 || value.getUTCFullYear() > 9999))
        ) {
            unsupportedData('numeric range');
        }
        kind = typeof value === 'number' ? 'number' : 'date';
        field.min = Math.min(field.min ?? number, number);
        field.max = Math.max(field.max ?? number, number);
        field.fractional ||= !Number.isInteger(number);
    } else if (typeof value === 'boolean') {
        kind = 'boolean';
    } else if (typeof value !== 'string' || value.length > 32767) {
        unsupportedData('source value');
    } else {
        field.longText ||= value.length > 255;
    }
    if (field.kind && field.kind !== kind) {
        unsupportedData('mixed field types');
    }
    field.kind = kind;
}

function addPath(root: AxisNode, axis: PivotAxisField[], indices: number[]): AxisNode {
    let node = root;
    for (const { field } of axis) {
        const key = indices[field];
        let child = node.children.get(key);
        if (!child) {
            child = { path: [...node.path, key], parent: node, children: new Map() };
            node.children.set(key, child);
        }
        node = child;
    }
    return node;
}

// only accumulate intersections that have records. Prefixes supply totals and percentage denominators.
function accumulate(
    data: Aggregates,
    row: AxisNode,
    col: AxisNode,
    measures: PivotMeasure[],
    record: readonly PivotScalar[]
): void {
    for (let rowNode: AxisNode | undefined = row; rowNode; rowNode = rowNode.parent) {
        let entries = data.get(rowNode);
        if (!entries) {
            entries = new Map();
            data.set(rowNode, entries);
        }
        for (let columnNode: AxisNode | undefined = col; columnNode; columnNode = columnNode.parent) {
            let results = entries.get(columnNode);
            if (!results) {
                results = measures.map(() => ({ count: 0, value: 0 }));
                entries.set(columnNode, results);
            }
            accumulateMeasures(results, measures, record);
        }
    }
}

function accumulateMeasures(results: Accumulator[], measures: PivotMeasure[], record: readonly PivotScalar[]): void {
    for (let i = 0; i < measures.length; i++) {
        const { field, summary } = measures[i];
        const raw = record[field];
        if (raw == null) {
            continue;
        }
        if (typeof raw !== 'number' && !(raw instanceof Date)) {
            unsupportedData('non-numeric measure');
        }
        const value = Number(raw);
        const result = results[i];
        if (!result.count) {
            result.value = value;
        } else if (summary === 'min') {
            result.value = Math.min(result.value, value);
        } else if (summary === 'max') {
            result.value = Math.max(result.value, value);
        } else {
            result.value += value;
        }
        result.count++;
    }
}

function sortCacheFields(
    { rows, columns }: PivotReportInput,
    cache: CacheField[],
    dictionaries: Map<string, number>[],
    { rowRoot, colRoot }: PivotData
): void {
    for (let i = 0, len = cache.length; i < len; i++) {
        const field = cache[i];
        if (!field.axis) {
            continue;
        }
        const dictionary = dictionaries[i];
        const keys = Array.from(dictionary.keys());
        if (new Set(keys.map((key) => key.toLowerCase())).size !== keys.length) {
            unsupportedData('case-sensitive keys');
        }
        const order = new Map<string, number>();
        const captions = new Set<string>();
        for (const [key, item] of field.axis.items ?? []) {
            order.set(key, order.size);
            if (item.caption && dictionary.has(key)) {
                const captionKey = item.caption.toLowerCase();
                if (captions.has(captionKey)) {
                    unsupportedData('duplicate pivot captions');
                }
                captions.add(captionKey);
            }
        }
        const direction = field.axis.sort === 'descending' ? -1 : 1;
        keys.sort((left, right) => {
            const orderDifference = (order.get(left) ?? order.size) - (order.get(right) ?? order.size);
            if (orderDifference || !field.axis?.sort) {
                return orderDifference;
            }
            return direction * left.localeCompare(right);
        });
        const remap: number[] = [];
        field.items = keys.map((key, newIndex) => {
            const oldIndex = dictionary.get(key)!;
            remap[oldIndex] = newIndex;
            dictionary.set(key, newIndex);
            return field.items[oldIndex];
        });
        const rowDepth = rows.indexOf(field.axis);
        const colDepth = columns.indexOf(field.axis);
        remapAxis(rowDepth < 0 ? colRoot : rowRoot, Math.max(rowDepth, colDepth), remap);
    }
}

// sorting a cache field changes both the parent's lookup keys and every descendant's path.
function remapAxis(node: AxisNode, depth: number, remap: number[]): void {
    if (node.path.length > depth) {
        node.path[depth] = remap[node.path[depth]];
    }
    if (node.path.length === depth) {
        const children = new Map<number, AxisNode>();
        node.children.forEach((child, index) => children.set(remap[index], child));
        node.children = children;
    }
    node.children.forEach((child) => remapAxis(child, depth, remap));
}

function renderReport(config: PivotReportInput, fields: CacheField[], data: PivotData) {
    const layout = getReportLayout(config, fields, data);
    const headings: ReportHeadings = new Map();
    const reportRows = createReportHeaders(config, fields, layout, headings);
    appendReportRows(config, fields, data, layout, headings, reportRows);

    return {
        reportRows,
        headings,
        rowItems: layout.rowAxis.lines,
        colItems: layout.columnAxis.lines,
        ...layout.dimensions,
    };
}

function getReportLayout(config: PivotReportInput, fields: CacheField[], { rowRoot, colRoot, aggregates }: PivotData) {
    const { rows, columns, values, layout, fieldHeaders } = config;
    const multipleMeasures = values.length > 1;
    const hasCount = values.some((measure) => config.fields[measure.field].recordCount);
    const missingAsZero = values.every((measure) => config.fields[measure.field].recordCount && !measure.calculation);
    // Excel has a single empty-cell caption for every measure, including groups expanded after export.
    if (hasCount && !missingAsZero) {
        const allColumns = aggregates.get(rowRoot)!.size;
        for (const entries of aggregates.values()) {
            if (entries.size !== allColumns) {
                unsupportedData('sparse count');
            }
        }
    }
    const rowAxis = axisLines(rowRoot, rows, fields, config.columnGrandTotals, 1, config.rowOrder, layout);
    const columnAxis = axisLines(colRoot, columns, fields, config.rowGrandTotals, values.length, config.columnOrder);
    const headerCols =
        !rows.length && !multipleMeasures ? 1 : layout === 'compact' ? Math.min(rows.length, 1) : rows.length;
    const fieldRow = Number(fieldHeaders && columns.length > 0);
    const headerRows = Math.max(1, fieldRow + columns.length + Number(multipleMeasures));
    const width = headerCols + columnAxis.lines.length;
    const height = headerRows + rowAxis.lines.length;
    if (width > 16384 || height > 1048576) {
        invalidPivot('report size');
    }
    const colHeaderCaption = fieldRow ? columns.map(({ field }) => fields[field].header).join(' / ') : undefined;
    const combinedRows = layout === 'compact' && rows.length > 1;
    const rowHeaderCaption =
        fieldHeaders && rows.length ? (combinedRows ? 'Row Labels' : fields[rows[0].field].header) : undefined;
    return {
        rowAxis,
        columnAxis,
        fieldRow,
        combinedRows,
        multipleMeasures,
        dimensions: { width, height, headerRows, headerCols, rowHeaderCaption, colHeaderCaption, missingAsZero },
    };
}

function axisLines(
    root: AxisNode,
    axis: PivotAxisField[],
    fields: CacheField[],
    grand: boolean,
    measures: number,
    axisOrder?: PivotAxisOrder,
    layout?: PivotReportInput['layout']
) {
    const lines: PivotLine[] = [];
    const nodes: AxisNode[] = [];
    const add = (node: AxisNode, type?: PivotLine['type'], display?: PivotLine['display']) => {
        if (lines.length + measures > (layout ? 1048576 : 16384)) {
            invalidPivot('report size');
        }
        for (let i = 0; i < measures; i++) {
            lines.push({ path: node.path, type, measure: i, display });
            nodes.push(node);
        }
    };
    const visit = (parent: AxisNode, order?: PivotAxisOrder) => {
        const depth = parent.path.length;
        const axisField = axis[depth];
        const items = fields[axisField.field].items;
        const indices = Array.from(parent.children.keys());
        if (order && depth > 0) {
            const rank = (index: number) => order.get(pivotKey(items[index]))?.index ?? order.size;
            indices.sort((left, right) => rank(left) - rank(right) || left - right);
        } else {
            indices.sort((left, right) => left - right);
        }
        for (const index of indices) {
            const child = parent.children.get(index)!;
            const key = pivotKey(items[index]);
            const expanded = axisField.items?.get(key)?.expanded ?? axisField.expanded ?? true;
            if (!child.children.size || !expanded) {
                add(child);
                continue;
            }
            const above = layout && layout !== 'tabular' && !axisField.bottom;
            if (above) {
                add(child, undefined, axisField.subtotals ? 'heading' : 'labelOnly');
            } else if (layout === 'outline' || layout === 'compact') {
                add(child, undefined, 'labelOnly');
            }
            visit(child, order?.get(key)?.children);
            if (axisField.subtotals && !above) {
                add(child, 'default', 'subtotalAfter');
            }
        }
    };
    if (!axis.length) {
        add(root);
    } else {
        visit(root, axisOrder);
        if (grand) {
            add(root, 'grand');
        }
    }
    return { lines, nodes };
}

function createReportHeaders(
    config: PivotReportInput,
    fields: CacheField[],
    layout: ReportLayout,
    headings: ReportHeadings
): WorksheetRow[] {
    const { rows, columns, values } = config;
    const { columnAxis, fieldRow, multipleMeasures, combinedRows } = layout;
    const { width, headerRows, headerCols, colHeaderCaption, rowHeaderCaption } = layout.dimensions;
    const reportRows: WorksheetRow[] = Array.from({ length: headerRows }, () => ({
        cells: Array.from({ length: width }, () => ({})),
        height: config.headerHeight,
    }));
    const setHeading = (rowIndex: number, columnIndex: number, text: string, source?: HeadingSource) => {
        if (columnIndex >= width) {
            return;
        }
        reportRows[rowIndex].cells[columnIndex] = createHeading(headings, text, source);
    };
    if (colHeaderCaption) {
        if (!multipleMeasures && rows.length) {
            setHeading(0, 0, values[0].caption, { measure: 0 });
        }
        setHeading(0, headerCols, colHeaderCaption, columns.length === 1 ? columns[0] : undefined);
    }
    if (rowHeaderCaption) {
        setHeading(headerRows - 1, 0, rowHeaderCaption, combinedRows ? undefined : rows[0]);
        for (let i = 1; i < headerCols; i++) {
            setHeading(headerRows - 1, i, fields[rows[i].field].header, rows[i]);
        }
    }
    const lines = columnAxis.lines;
    for (let i = 0, len = lines.length; i < len; i++) {
        const { path, type, measure, display } = lines[i];
        const reportColumn = headerCols + i;
        if (type === 'grand') {
            setHeading(
                fieldRow,
                reportColumn,
                multipleMeasures ? 'Total ' + values[measure].caption : 'Grand Total',
                multipleMeasures ? { measure } : undefined
            );
            continue;
        }
        for (let j = 0, depth = path.length; j < depth; j++) {
            if (isRepeatedLabel(path, lines[i - 1], j) && type !== 'default') {
                continue;
            }
            const suffix = display === 'subtotalAfter' && j === depth - 1 ? ' Total' : '';
            setHeading(fieldRow + j, reportColumn, caption(fields, columns, j, path[j]) + suffix, columns[j]);
        }
        if (multipleMeasures || !columns.length) {
            setHeading(headerRows - 1, reportColumn, values[measure].caption, { measure });
        }
    }
    return reportRows;
}

function appendReportRows(
    config: PivotReportInput,
    fields: CacheField[],
    data: PivotData,
    layout: ReportLayout,
    headings: ReportHeadings,
    reportRows: WorksheetRow[]
): void {
    const {
        rowAxis,
        columnAxis,
        dimensions: { headerCols, missingAsZero },
    } = layout;
    const measures = config.values;
    const measureCount = measures.length;
    const visibleColumns = createColumnLookup(layout, measureCount);
    const { lines, nodes } = rowAxis;
    for (let i = 0, len = lines.length; i < len; i++) {
        const cells = createRowLabels(config, fields, layout, headings, i);
        reportRows.push({ cells, height: config.rowHeight });
        if (lines[i].display === 'labelOnly') {
            continue;
        }
        const row = nodes[i];
        for (const start of visibleColumns(data.aggregates.get(row)!)) {
            const column = columnAxis.nodes[start];
            for (let j = 0; j < measureCount; j++) {
                const measure = measures[j];
                const value = getResult(data, row, column, j, measure) ?? (missingAsZero ? 0 : null);
                if (value == null) {
                    continue;
                }
                const date = fields[measure.field].kind === 'date';
                const entry = cell(date ? new Date(value) : value, 'value' + j);
                entry.columnIndex = headerCols + start + j;
                cells.push(entry);
            }
        }
    }
}

// map populated intersections to sheet positions without allocating a dense matrix.
function createColumnLookup({ columnAxis, dimensions: { missingAsZero } }: ReportLayout, measureCount: number) {
    const positions = new Map<AxisNode, number>();
    let emptyCells = 0;
    const { nodes, lines } = columnAxis;
    for (let i = 0, len = nodes.length; i < len; i++) {
        if (lines[i].measure !== 0) {
            continue;
        }
        positions.set(nodes[i], i);
    }

    return (entries: Map<AxisNode, Accumulator[]>) => {
        const visible: number[] = [];
        for (const node of entries.keys()) {
            const start = positions.get(node);
            if (start != null) {
                visible.push(start);
            }
        }
        if (missingAsZero && visible.length !== positions.size) {
            emptyCells += (positions.size - visible.length) * measureCount;
            if (emptyCells > 1048576) {
                invalidPivot('sparse count');
            }
            for (const [node, start] of positions) {
                if (!entries.has(node)) {
                    visible.push(start);
                }
            }
        }
        return visible.sort((left, right) => left - right);
    };
}

function createRowLabels(
    config: PivotReportInput,
    fields: CacheField[],
    report: ReportLayout,
    headings: ReportHeadings,
    rowIndex: number
): WorksheetCell[] {
    const { rows, values, layout } = config;
    const {
        rowAxis,
        multipleMeasures,
        dimensions: { headerCols },
    } = report;
    const { path, type, display } = rowAxis.lines[rowIndex];
    const previousLine = rowAxis.lines[rowIndex - 1];
    const cells: WorksheetCell[] = Array.from({ length: headerCols }, () => ({}));
    if (!rows.length && !multipleMeasures) {
        cells[0] = createHeading(headings, values[0].caption, { measure: 0 });
    }
    if (type === 'grand') {
        cells[0] = createHeading(headings, 'Grand Total');
    }
    for (let i = 0; i < path.length; i++) {
        const last = i === path.length - 1;
        if (!last && (layout !== 'tabular' || isRepeatedLabel(path, previousLine, i))) {
            continue;
        }
        cells[layout === 'compact' ? 0 : i] = cell(
            caption(fields, rows, i, path[i]) + (display === 'subtotalAfter' ? ' Total' : ''),
            display ? 'heading' : undefined
        );
    }
    return cells;
}

function getResult(
    { aggregates, rowRoot, colRoot }: PivotData,
    row: AxisNode,
    col: AxisNode,
    index: number,
    measure: PivotMeasure
): number | null {
    const read = (rowNode: AxisNode, columnNode: AxisNode) => {
        const entry = aggregates.get(rowNode)?.get(columnNode)?.[index];
        if (!entry?.count) {
            return null;
        }
        return measure.summary === 'average' ? entry.value / entry.count : entry.value;
    };
    const value = read(row, col);
    if (!measure.calculation || value == null) {
        return value;
    }
    let denominator: number | null;
    switch (measure.calculation) {
        case 'percentOfCol':
            denominator = read(rowRoot, col);
            break;
        case 'percentOfRow':
            denominator = read(row, colRoot);
            break;
        case 'percentOfTotal':
            denominator = read(rowRoot, colRoot);
            break;
        case 'percentOfParentRow':
            denominator = read(row.parent ?? row, col);
            break;
        case 'percentOfParentCol':
            denominator = read(row, col.parent ?? col);
            break;
    }
    return denominator ? value / denominator : null;
}

function createHeading(headings: ReportHeadings, text: string, source?: HeadingSource): WorksheetCell {
    const entry = cell(text, 'heading');
    headings.set(entry, source);
    return entry;
}

function caption(fields: CacheField[], axis: PivotAxisField[], depth: number, index: number): string {
    const axisField = axis[depth];
    const key = fields[axisField.field].items[index];
    return axisField.items?.get(String(key ?? ''))?.caption ?? String(key ?? '(blank)');
}

// suppress a repeated label only when its ancestors also match the preceding line.
function isRepeatedLabel(path: number[], previous: PivotLine | undefined, depth: number): boolean {
    for (let i = 0; i <= depth; i++) {
        if (previous?.path[i] !== path[i]) {
            return false;
        }
    }
    return true;
}

function createPivotStyles(config: PivotReportInput, cache: CacheField[]): WorksheetStyle[] {
    const styles: WorksheetStyle[] = [
        { id: 'heading', font: { bold: true } },
        { id: 'date', numberFormat: { format: 'yyyy-mm-dd hh:mm:ss' } },
    ];
    const measures = config.values;
    for (let i = 0, len = measures.length; i < len; i++) {
        const measure = measures[i];
        const { field, numberFormat, calculation, summary } = measure;
        const date = cache[field].kind === 'date';
        if (date && (calculation || (summary !== 'min' && summary !== 'max'))) {
            unsupportedData('date aggregation');
        }
        const format = numberFormat ?? (date ? 'yyyy-mm-dd hh:mm:ss' : undefined);
        if (format) {
            styles.push({ id: 'value' + i, numberFormat: { format } });
            measure.numberFormat = format;
        }
    }
    return styles;
}

function createSourceSheet(
    config: PivotReportInput,
    cache: CacheField[],
    sourceRecords: PivotScalar[][],
    styles: WorksheetStyle[]
): ResolvedWorksheet {
    const { fields } = config;
    const sourceStyles = fields.map(({ numberFormat }, fieldIndex) => {
        if (!numberFormat || cache[fieldIndex].kind !== 'number') {
            return;
        }
        const id = 'source' + fieldIndex;
        styles.push({ id, numberFormat: { format: numberFormat } });
        return id;
    });
    const sourceRows = new Array<WorksheetRow>(sourceRecords.length + 1);
    sourceRows[0] = { cells: cache.map((field) => cell(field.header)), height: config.headerHeight };
    while (sourceRecords.length) {
        sourceRows[sourceRecords.length] = {
            cells: sourceRecords.pop()!.map((value, fieldIndex) => cell(value, sourceStyles[fieldIndex])),
            height: config.rowHeight,
        };
    }
    return {
        name: config.sourceSheet,
        table: {
            rows: sourceRows,
            columns: fields.map((field) => ({ width: config.columnWidth ?? field.width ?? 120 })),
        },
    };
}

function createSourceTable(
    config: PivotReportInput,
    cache: CacheField[],
    count: number,
    options: PivotOptions['table']
): Omit<OoxmlTable, 'name'> {
    return {
        displayName: config.tableName,
        columns: cache.map((field) => field.header),
        rowRange: [1, count + 1],
        recordCountColumn: config.fields.findIndex((field) => field.recordCount),
        showFilterButtons: config.fields.map(() => true),
        showRowStripes: true,
        showColumnStripes: false,
        highlightFirstColumn: false,
        highlightLastColumn: false,
        ...options,
    };
}

function cell(value: PivotScalar, styleId?: string): WorksheetCell {
    if (value == null) {
        return {};
    }
    if (value instanceof Date) {
        // skip serial 60, which Excel reserves for the fictitious 29 February 1900.
        const epoch = value.getTime() < Date.UTC(1900, 2, 1) ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
        return cell((value.getTime() - epoch) / 86400000, styleId ?? 'date');
    }
    if (typeof value === 'boolean') {
        return { data: { type: 'b', value: value ? '1' : '0' }, styleId };
    }
    return { data: { type: typeof value === 'number' ? 'n' : 's', value: String(value) }, styleId };
}

function invalidPivot(reason: string): never {
    throw new WorkbookError('pivot', reason);
}

// the source is complete but its values cannot be represented by an Excel pivot cache.
function unsupportedData(reason: string): never {
    throw new WorkbookError('pivotData', reason);
}
