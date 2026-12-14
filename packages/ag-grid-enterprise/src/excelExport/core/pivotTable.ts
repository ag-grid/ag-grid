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

export interface PivotReportInput {
    name: string;
    reportSheet: string;
    sourceSheet: string;
    tableName: string;
    fields: PivotField[];
    rows: PivotAxisField[];
    columns: PivotAxisField[];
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

function invalidPivot(reason: string): never {
    throw new WorkbookError('pivot', reason);
}

// The source is complete but its values cannot be represented by an Excel pivot cache.
function unsupportedData(reason: string): never {
    throw new WorkbookError('pivotData', reason);
}

export function uniquePivotName(name: string, names: Set<string>): string {
    const base = name.replace(/\p{Cc}/gu, ' ').trim() || 'Field';
    const truncate = (length: number) => base.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
    let candidate = truncate(255);
    let i = 1;
    while (names.has(candidate.toLowerCase())) {
        const suffix = '_' + ++i;
        candidate = truncate(255 - suffix.length) + suffix;
    }
    names.add(candidate.toLowerCase());
    return candidate;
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

function cell(value: PivotScalar, styleId?: string): WorksheetCell {
    if (value == null) {
        return {};
    }
    if (value instanceof Date) {
        // Excel reserves serial 60 for the fictitious 29 February 1900.
        const epoch = value.getTime() < Date.UTC(1900, 2, 1) ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
        return cell((value.getTime() - epoch) / 86400000, styleId ?? 'date');
    }
    if (typeof value === 'boolean') {
        return { data: { type: 'b', value: value ? '1' : '0' }, styleId };
    }
    return { data: { type: typeof value === 'number' ? 'n' : 's', value: String(value) }, styleId };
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

// Only accumulate intersections that have records. Prefixes supply totals and percentage denominators.
function accumulate(
    data: Aggregates,
    row: AxisNode,
    col: AxisNode,
    measures: PivotMeasure[],
    record: readonly PivotScalar[]
): void {
    for (let r: AxisNode | undefined = row; r; r = r.parent) {
        let entries = data.get(r);
        if (!entries) {
            entries = new Map();
            data.set(r, entries);
        }
        for (let c: AxisNode | undefined = col; c; c = c.parent) {
            let results = entries.get(c);
            if (!results) {
                results = measures.map(() => ({ count: 0, value: 0 }));
                entries.set(c, results);
            }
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
    }
}

function axisLines(
    root: AxisNode,
    axis: PivotAxisField[],
    fields: CacheField[],
    grand: boolean,
    measures: number,
    layout?: PivotReportInput['layout']
) {
    const lines: PivotLine[] = [];
    const nodes: AxisNode[] = [];
    const add = (node: AxisNode, type?: PivotLine['type'], display?: PivotLine['display']) => {
        if (lines.length + measures > (layout ? 1048576 : 16384)) {
            invalidPivot('report size');
        }
        for (let measure = 0; measure < measures; measure++) {
            lines.push({ path: node.path, type, measure, display });
            nodes.push(node);
        }
    };
    const visit = (parent: AxisNode) => {
        const depth = parent.path.length;
        const def = axis[depth];
        for (const index of Array.from(parent.children.keys()).sort((a, b) => a - b)) {
            const child = parent.children.get(index)!;
            const key = fields[def.field].items[index];
            const expanded = def.items?.get(String(key ?? ''))?.expanded ?? def.expanded ?? true;
            if (!child.children.size || !expanded) {
                add(child);
                continue;
            }
            const above = layout && layout !== 'tabular' && !def.bottom;
            if (above) {
                add(child, undefined, def.subtotals ? 'heading' : 'labelOnly');
            } else if (layout === 'outline' || layout === 'compact') {
                add(child, undefined, 'labelOnly');
            }
            visit(child);
            if (def.subtotals && !above) {
                add(child, 'default', 'subtotalAfter');
            }
        }
    };
    if (!axis.length) {
        add(root);
    } else {
        visit(root);
        if (grand) {
            add(root, 'grand');
        }
    }
    return { lines, nodes };
}

function getResult(
    data: Aggregates,
    rowRoot: AxisNode,
    colRoot: AxisNode,
    row: AxisNode,
    col: AxisNode,
    index: number,
    measure: PivotMeasure
): number | null {
    const read = (r: AxisNode, c: AxisNode) => {
        const entry = data.get(r)?.get(c)?.[index];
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

function caption(fields: CacheField[], axis: PivotAxisField[], depth: number, index: number): string {
    const def = axis[depth];
    const key = fields[def.field].items[index];
    return def.items?.get(String(key ?? ''))?.caption ?? String(key ?? '(blank)');
}

function renderReport(
    config: PivotReportInput,
    fields: CacheField[],
    data: Aggregates,
    rowRoot: AxisNode,
    colRoot: AxisNode
) {
    const { rows, columns, values, layout, fieldHeaders } = config;
    const multi = values.length > 1;
    const hasCount = values.some((v) => config.fields[v.field].recordCount);
    const missingAsZero = values.every((v) => config.fields[v.field].recordCount && !v.calculation);
    const row = axisLines(rowRoot, rows, fields, config.columnGrandTotals, 1, layout);
    const col = axisLines(colRoot, columns, fields, config.rowGrandTotals, values.length);
    const headerCols = !rows.length && !multi ? 1 : layout === 'compact' ? Math.min(rows.length, 1) : rows.length;
    const fieldRow = Number(fieldHeaders && columns.length > 0);
    const headerRows = Math.max(1, fieldRow + columns.length + Number(multi));
    const width = headerCols + col.lines.length;
    const height = headerRows + row.lines.length;
    if (width > 16384 || height > 1048576) {
        invalidPivot('report size');
    }
    const result: WorksheetRow[] = Array.from({ length: headerRows }, () => ({
        cells: Array.from({ length: width }, () => ({})),
        height: config.headerHeight,
    }));
    const head = (r: number, c: number, text: string) => {
        if (c < width) {
            result[r].cells[c] = cell(text, 'heading');
        }
    };
    const colHeaderCaption = fieldRow ? columns.map(({ field }) => fields[field].header).join(' / ') : undefined;
    const rowHeaderCaption =
        fieldHeaders && rows.length
            ? layout === 'compact' && rows.length > 1
                ? 'Row Labels'
                : fields[rows[0].field].header
            : undefined;
    if (colHeaderCaption) {
        if (!multi && rows.length) {
            head(0, 0, values[0].caption);
        }
        head(0, headerCols, colHeaderCaption);
    }
    if (rowHeaderCaption) {
        head(headerRows - 1, 0, rowHeaderCaption);
        for (let i = 1; i < headerCols; i++) {
            head(headerRows - 1, i, fields[rows[i].field].header);
        }
    }
    col.lines.forEach(({ path, type, measure, display }, i) => {
        const pos = headerCols + i;
        if (type === 'grand') {
            head(fieldRow, pos, multi ? 'Total ' + values[measure].caption : 'Grand Total');
            return;
        }
        for (let d = 0; d < path.length; d++) {
            if (path.slice(0, d + 1).every((key, j) => col.lines[i - 1]?.path[j] === key) && type !== 'default') {
                continue;
            }
            const suffix = display === 'subtotalAfter' && d === path.length - 1 ? ' Total' : '';
            head(fieldRow + d, pos, caption(fields, columns, d, path[d]) + suffix);
        }
        if (multi || !columns.length) {
            head(headerRows - 1, pos, values[measure].caption);
        }
    });
    // Translate only populated intersections into sheet positions, including any visible totals.
    const positions = new Map<AxisNode, number>();
    let emptyCells = 0;
    col.nodes.forEach((node, j) => {
        if (col.lines[j].measure === 0) {
            positions.set(node, j);
        }
    });
    row.lines.forEach(({ path, type, display }, i) => {
        const cells: WorksheetCell[] = Array.from({ length: headerCols }, () => ({}));
        if (!rows.length && !multi) {
            cells[0] = cell(values[0].caption, 'heading');
        }
        if (type === 'grand') {
            cells[0] = cell('Grand Total', 'heading');
        }
        for (let d = 0; d < path.length; d++) {
            const last = d === path.length - 1;
            if (
                !last &&
                (layout !== 'tabular' || path.slice(0, d + 1).every((key, j) => row.lines[i - 1]?.path[j] === key))
            ) {
                continue;
            }
            cells[layout === 'compact' ? 0 : d] = cell(
                caption(fields, rows, d, path[d]) + (display === 'subtotalAfter' ? ' Total' : ''),
                display ? 'heading' : undefined
            );
        }
        if (display !== 'labelOnly') {
            const visible: number[] = [];
            for (const node of data.get(row.nodes[i])!.keys()) {
                const start = positions.get(node);
                if (start != null) {
                    visible.push(start);
                }
            }
            // Excel's empty-cell caption applies to the whole report, never to just one measure.
            if (hasCount && visible.length !== positions.size) {
                emptyCells += (positions.size - visible.length) * values.length;
                if (!missingAsZero) {
                    unsupportedData('sparse count');
                }
                if (emptyCells > 1048576) {
                    invalidPivot('sparse count');
                }
                for (const [node, start] of positions) {
                    if (!data.get(row.nodes[i])!.has(node)) {
                        visible.push(start);
                    }
                }
            }
            for (const start of visible.sort((a, b) => a - b)) {
                values.forEach((def, measure) => {
                    const value =
                        getResult(data, rowRoot, colRoot, row.nodes[i], col.nodes[start], measure, def) ??
                        (missingAsZero ? 0 : null);
                    if (value != null) {
                        const date = fields[def.field].kind === 'date';
                        const entry = cell(date ? new Date(value) : value, 'value' + measure);
                        entry.columnIndex = headerCols + start + measure;
                        cells.push(entry);
                    }
                });
            }
        }
        result.push({ cells, height: config.rowHeight });
    });
    return {
        result,
        rowItems: row.lines,
        colItems: col.lines,
        width,
        height,
        headerRows,
        headerCols,
        rowHeaderCaption,
        colHeaderCaption,
        missingAsZero,
    };
}

export type PreparedPivot = ReturnType<typeof preparePivotReport>;

export function preparePivotReport(
    input: PivotReportInput,
    records: Iterable<readonly PivotScalar[]>,
    options: PivotOptions
) {
    const copyAxis = (axis: PivotAxisField) => ({
        ...axis,
        items: axis.items && new Map(Array.from(axis.items, ([key, state]) => [key, { ...state }] as const)),
    });
    const rows = input.rows.map(copyAxis);
    const columns = input.columns.map(copyAxis);
    const { fields, values } = input;
    const axes = [...rows, ...columns];
    const dimensions = new Set(axes.map((a) => a.field));
    if (
        !axes.length ||
        axes.length !== dimensions.size ||
        !values.length ||
        values.length > 256 ||
        fields.length > 16384 ||
        [...axes, ...values].some((a) => !fields[a.field])
    ) {
        invalidPivot('fields');
    }
    const names = new Set<string>();
    const cache: CacheField[] = fields.map((f, i) => ({
        header: uniquePivotName(f.header, names),
        axis: axes.find((a) => a.field === i),
        items: [],
    }));
    const config = {
        ...input,
        rows,
        columns,
        values: values.map((v) => ({ ...v, caption: uniquePivotName(v.caption, names) })),
    };
    const sourceRecords: PivotScalar[][] = [];
    const dictionaries = cache.map(() => new Map<string, number>());
    const rowRoot: AxisNode = { children: new Map(), path: [] };
    const colRoot: AxisNode = { children: new Map(), path: [] };
    const data: Aggregates = new Map();
    const indices: number[] = [];
    let columnCount = 0;
    for (const record of records) {
        if (record.length !== fields.length || sourceRecords.length >= 1048575) {
            invalidPivot('source size');
        }
        const valuesForRow = record.map((raw, i) => {
            const field = cache[i];
            const value = raw === '' ? null : raw instanceof Date ? new Date(raw) : raw;
            addScalar(field, value);
            if (field.axis) {
                const key = pivotKey(value);
                const dict = dictionaries[i];
                let index = dict.get(key);
                if (index == null) {
                    index = field.items.push(value) - 1;
                    dict.set(key, index);
                }
                indices[i] = index;
            }
            return value;
        });
        sourceRecords.push(valuesForRow);
        const col = addPath(colRoot, columns, indices);
        if (columns.length && !data.get(rowRoot)?.has(col)) {
            columnCount += values.length;
            if (input.maxValueColumns != null && input.maxValueColumns >= 0 && columnCount > input.maxValueColumns) {
                invalidPivot('maximum value columns');
            }
        }
        accumulate(data, addPath(rowRoot, rows, indices), col, values, valuesForRow);
    }
    const count = sourceRecords.length;
    if (!count) {
        invalidPivot('empty source');
    }
    for (const [i, field] of cache.entries()) {
        if (!field.axis) {
            continue;
        }
        const keys = Array.from(dictionaries[i].keys());
        if (new Set(keys.map((key) => key.toLowerCase())).size !== keys.length) {
            unsupportedData('case-sensitive keys');
        }
        const order = new Map<string, number>();
        field.axis.items?.forEach((_, key) => order.set(key, order.size));
        const dir = field.axis.sort === 'descending' ? -1 : 1;
        keys.sort((a, b) => {
            const diff = (order.get(a) ?? order.size) - (order.get(b) ?? order.size);
            if (diff || !field.axis?.sort) {
                return diff;
            }
            return dir * a.localeCompare(b);
        });
        const remap: number[] = [];
        field.items = keys.map((key, pos) => {
            const old = dictionaries[i].get(key)!;
            remap[old] = pos;
            dictionaries[i].set(key, pos);
            return field.items[old];
        });
        const rowDepth = rows.findIndex((axis) => axis === field.axis);
        const colDepth = columns.findIndex((axis) => axis === field.axis);
        remapAxis(rowDepth < 0 ? colRoot : rowRoot, Math.max(rowDepth, colDepth), remap);
    }
    const { result, ...layout } = renderReport(config, cache, data, rowRoot, colRoot);
    const styles: WorksheetStyle[] = [
        { id: 'heading', font: { bold: true } },
        { id: 'date', numberFormat: { format: 'yyyy-mm-dd hh:mm:ss' } },
    ];
    values.forEach(({ field, numberFormat, calculation, summary }, i) => {
        const date = cache[field].kind === 'date';
        if (date && (calculation || (summary !== 'min' && summary !== 'max'))) {
            unsupportedData('date aggregation');
        }
        const format = numberFormat ?? (date ? 'yyyy-mm-dd hh:mm:ss' : undefined);
        if (format) {
            styles.push({ id: 'value' + i, numberFormat: { format } });
            config.values[i].numberFormat = format;
        }
    });
    const report: ResolvedWorksheet = {
        name: config.reportSheet,
        table: {
            rows: result,
            columns: Array.from({ length: layout.width }, () => ({ width: config.columnWidth ?? 145 })),
        },
    };
    // Cache indices are final after sorting. Release each typed row as it becomes a worksheet row.
    const cacheRecords = createPivotCacheRecords(cache, dictionaries, sourceRecords);
    const sourceStyles = fields.map(({ numberFormat }, i) => {
        if (!numberFormat || cache[i].kind !== 'number') {
            return;
        }
        const id = 'source' + i;
        styles.push({ id, numberFormat: { format: numberFormat } });
        return id;
    });
    const sourceRows = new Array<WorksheetRow>(count + 1);
    sourceRows[0] = { cells: cache.map((f) => cell(f.header)) };
    while (sourceRecords.length) {
        sourceRows[sourceRecords.length] = {
            cells: sourceRecords.pop()!.map((value, i) => cell(value, sourceStyles[i])),
        };
    }
    const source: ResolvedWorksheet = {
        name: config.sourceSheet,
        table: { rows: sourceRows, columns: fields.map((f) => ({ width: f.width ?? 120 })) },
    };
    const table: Omit<OoxmlTable, 'name'> = {
        displayName: config.tableName,
        columns: cache.map((f) => f.header),
        rowRange: [1, count + 1],
        recordCountColumn: fields.findIndex((f) => f.recordCount),
        showFilterButtons: fields.map(() => true),
        showRowStripes: true,
        showColumnStripes: false,
        highlightFirstColumn: false,
        highlightLastColumn: false,
        ...options.table,
    };
    const resource = {
        ...layout,
        fields: cache,
        config,
        count,
        records: cacheRecords,
    };
    return { resource, styles, report, source, table, options };
}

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
