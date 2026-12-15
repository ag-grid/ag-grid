import { _hasOwn } from 'ag-stack';

import type { AgColumn, BeanCollection, ExcelExportParams, ExcelPivotTableConfig, RowNode } from 'ag-grid-community';
import { _addGridCommonParams, _getGroupAggFiltering, _isClientSideRowModel } from 'ag-grid-community';

import type {
    PivotAxisField,
    PivotAxisOrder,
    PivotCalculation,
    PivotField,
    PivotMeasure,
    PivotOptions,
    PivotReportInput,
    PivotScalar,
    PivotSummary,
    PreparedPivot,
} from '../../core/pivotTable';
import { preparePivotReport } from '../../core/pivotTable';
import { WorkbookError } from '../../core/workbookError';
import type { ExcelAdapter } from '../gridAdapterTypes';
import { excelColumnAdapter, getExcelSheetOptions, getTableName } from './excelWorksheetAdapter';
import { applyPivotCells } from './utils/excelPivotCells';

type SourceReader = (node: RowNode) => PivotScalar;
type SourceSelection = ReturnType<typeof selectSourceColumns>;
type PivotSource = ReturnType<typeof getSource>;
type Members = Map<string, { caption?: string; expanded?: boolean }>;

interface GridPivotInput {
    beans: BeanCollection;
    params: ExcelExportParams;
    target: 'workbook' | 'worksheet';
}

const calculations = new Map<string, PivotCalculation>([
    ['percentOfGrandTotal', 'percentOfTotal'],
    ['percentOfColumnTotal', 'percentOfCol'],
    ['percentOfRowTotal', 'percentOfRow'],
    ['percentOfParentColumnTotal', 'percentOfParentCol'],
    ['percentOfParentRowTotal', 'percentOfParentRow'],
]);

const summaries = new Map<string, PivotSummary>([
    ['sum', 'sum'],
    ['avg', 'average'],
    ['max', 'max'],
    ['min', 'min'],
    ['count', 'sum'],
]);

/** Prepares a native PivotTable or tells the caller to export a snapshot or cancel the export. */
export const excelPivotTableAdapter: ExcelAdapter<GridPivotInput, PreparedPivot | 'snapshot' | 'cancel'> = {
    adapt({ beans, params, target }) {
        const option = params.exportAsExcelPivotTable;
        if (!beans.colModel.pivotMode || option === undefined || option === false) {
            return 'snapshot';
        }
        try {
            if (option !== true && Object.prototype.toString.call(option) !== '[object Object]') {
                throw new UnsupportedPivot('exportAsExcelPivotTable');
            }
            const config = option === true ? {} : option;
            validateOptions(config);
            if (target === 'worksheet') {
                throw new UnsupportedPivot('getSheetDataForExcel', true);
            }
            return buildPivot(beans, params, config);
        } catch (error) {
            const issue =
                error instanceof WorkbookError && (error.reason === 'pivotData' || error.reason === 'pivot')
                    ? new UnsupportedPivot(error.state!, error.reason === 'pivotData')
                    : error;
            if (!(issue instanceof UnsupportedPivot)) {
                throw error;
            }
            // original column keys and selected leaf records cannot be reinterpreted as pivot result cells.
            const snapshot =
                issue.snapshot &&
                !params.columnKeys &&
                !params.onlySelected &&
                !params.onlySelectedAllPages &&
                option !== true &&
                option?.fallback === 'snapshot';
            beans.log.warn(367, { reason: issue.reason, snapshot });
            return snapshot ? 'snapshot' : 'cancel';
        }
    },
};

function validateOptions(config: ExcelPivotTableConfig): void {
    const { layout = 'auto', columnGroupExpandState = 'match', fallback = 'none' } = config;
    if (
        !['auto', 'compact', 'tabular', 'outline'].includes(layout) ||
        !['match', 'expanded', 'collapsed'].includes(columnGroupExpandState) ||
        !['none', 'snapshot'].includes(fallback) ||
        (config.showFieldHeaders !== undefined && typeof config.showFieldHeaders !== 'boolean') ||
        [
            config.showRowGrandTotals,
            config.showColumnGrandTotals,
            config.showRowSubtotals,
            config.showColumnSubtotals,
            config.showAggregationFunctionInHeader,
            config.showExpandCollapseButtons,
        ].some((option) => option !== undefined && option !== 'match' && typeof option !== 'boolean') ||
        [config.sourceSheetName, config.name, config.style].some(
            (option) => option !== undefined && (typeof option !== 'string' || !option.trim())
        )
    ) {
        throw new UnsupportedPivot('exportAsExcelPivotTable');
    }
}

function buildPivot(beans: BeanCollection, params: ExcelExportParams, config: ExcelPivotTableConfig): PreparedPivot {
    checkSource(beans, params);
    const root = beans.rowModel.rootNode;
    if (!root) {
        throw new UnsupportedPivot('empty source');
    }
    const source = getSource(beans, params, config, root);
    const { sourceColumns, sourceNodes, records } = source;
    const input = getReportInput(beans, params, config, source);
    const prepared = preparePivotReport(input, records, getPivotOptions(beans, params, input, source));
    if (params.addImageToCell || sourceNodes) {
        applyPivotCells(beans, prepared, sourceColumns, sourceNodes, root, params.addImageToCell);
    }
    return prepared;
}

function checkSource(
    { gos, rowModel, filterManager, pivotResultCols, colModel, selectionSvc }: BeanCollection,
    params: ExcelExportParams
): void {
    if (!_isClientSideRowModel(gos, rowModel) || gos.get('treeData') || pivotResultCols?.suppliedColDefs) {
        throw new UnsupportedPivot('clientSide / setPivotResultColumns');
    }
    if (params.exportedRows !== 'all') {
        if (filterManager?.isAggregateFilterPresent() || filterManager?.isAggregateQuickFilterPresent()) {
            throw new UnsupportedPivot('aggregate filter');
        }
        if (!colModel.isPivotActive() && filterManager?.isAnyFilterPresent()) {
            if (_getGroupAggFiltering(gos)) {
                throw new UnsupportedPivot('groupAggFiltering');
            }
            if (gos.get('suppressAggFilteredOnly')) {
                throw new UnsupportedPivot('suppressAggFilteredOnly');
            }
        }
    }
    if (
        params.allColumns ||
        params.rowPositions ||
        ((params.onlySelected || params.onlySelectedAllPages) &&
            selectionSvc?.getSelectedNodes().some((node) => node.group)) ||
        params.shouldRowBeSkipped ||
        (params.valueFrom && params.valueFrom !== 'data')
    ) {
        throw new UnsupportedPivot('column / row selection or pending edits');
    }
    if (gos.get('getGroupRowAgg')) {
        throw new UnsupportedPivot('getGroupRowAgg', true);
    }
    const incompatible: (keyof ExcelExportParams)[] = [
        'processCellCallback',
        'processHeaderCallback',
        'processGroupHeaderCallback',
        'processRowGroupCallback',
        'skipColumnHeaders',
        'skipColumnGroupHeaders',
        'skipRowGroups',
        'exportRowNumbers',
        'autoConvertFormulas',
        'processNoteCallback',
        'prependContent',
        'appendContent',
        'getCustomContentBelowRow',
    ];
    const conflict = incompatible.find((key) => !!params[key]);
    if (conflict) {
        throw new UnsupportedPivot(conflict, true);
    }
    for (const key of ['rowHeight', 'headerRowHeight', 'columnWidth', 'freezeRows', 'freezeColumns'] as const) {
        if (typeof params[key] === 'function') {
            throw new UnsupportedPivot(key, true);
        }
    }
}

function getSource(beans: BeanCollection, params: ExcelExportParams, config: ExcelPivotTableConfig, root: RowNode) {
    const selection = selectSourceColumns(beans, params);
    const sourceFields = createSourceFields(beans, params, selection);
    const { fields, readers, sourceColumns, filterButtons, table, indices } = sourceFields;
    const values = getMeasures(beans, params, config, selection, sourceFields);
    const axes = getAxes(beans, params, config, root, selection, indices);
    const sourceNodes: RowNode[] | undefined = beans.gos.get('excelStyles')?.length ? [] : undefined;
    return {
        fields,
        sourceNodes,
        sourceColumns,
        ...axes,
        values,
        filterButtons,
        table,
        records: readRecords(root, readers, params, sourceNodes),
    };
}

function selectSourceColumns(beans: BeanCollection, params: ExcelExportParams) {
    const rowCols = beans.rowGroupColsSvc?.columns ?? [];
    const pivotCols = beans.pivotColsSvc?.columns ?? [];
    const valueCols = beans.valueColsSvc?.columns ?? [];
    const dimensions = [...rowCols, ...pivotCols];
    if (!dimensions.length || !valueCols.length) {
        throw new UnsupportedPivot('no dimensions or values', true);
    }
    if (pivotCols.length && !beans.pivotResultCols?.pivotCols?.length) {
        throw new UnsupportedPivot('no pivot results / pivotMaxGeneratedColumns');
    }

    const required = new Set([...dimensions, ...valueCols]);
    const source = params.columnKeys?.map((key) => beans.colModel.getNonPivotCol(key)) ?? [...required];
    if (
        source.some((col) => !col?.isPrimary()) ||
        [...required].some((col) => !source.includes(col)) ||
        source.length !== new Set(source).size
    ) {
        throw new UnsupportedPivot('columnKeys');
    }
    return { rowCols, pivotCols, valueCols, dimensions, source: source as AgColumn[] };
}

function createSourceFields(beans: BeanCollection, params: ExcelExportParams, { source, dimensions }: SourceSelection) {
    const { colNames, valueSvc } = beans;
    const fields: PivotField[] = [];
    const sourceColumns: (AgColumn | undefined)[] = [];
    const readers: SourceReader[] = [];
    const indices = new Map<AgColumn, number>();
    const headers = new Map<AgColumn, string>();
    const filterButtons: boolean[] = [];
    const table = typeof params.exportAsExcelTable === 'object' ? params.exportAsExcelTable : undefined;
    const addColumn = (column: AgColumn, dimension: boolean) => {
        const { colDef, colId } = column;
        if (
            colDef.useValueFormatterForExport !== false &&
            colDef.valueFormatter &&
            !beans.dataTypeSvc?.isDefaultValueFormatter(column)
        ) {
            throw new UnsupportedPivot(`${colId}: valueFormatter`, true);
        }
        const index = fields.length;
        sourceColumns.push(column);
        const { displayName, width, filterAllowed } = excelColumnAdapter.adapt({
            column,
            index,
            displayName: headers.get(column)!,
            columnWidth: params.columnWidth,
        });
        fields.push({ header: displayName, width });
        filterButtons.push(matchGrid(table?.showFilterButton, filterAllowed));
        readers.push(createSourceReader(beans, column, dimension));
        return index;
    };

    // sum a column of ones so Excel counts records even when the original field is blank.
    const addRecordCount = (counted: AgColumn[]) => {
        const countIndex = fields.length;
        fields.push({ header: 'RecordCount', recordCount: true });
        sourceColumns.push(undefined);
        readers.push((node) => {
            for (const column of counted) {
                const raw = valueSvc.getValueFromData(column, node);
                if (typeof raw?.value === 'number' && raw.value !== 1) {
                    throw new UnsupportedPivot(column.colId + ': weighted count', true);
                }
            }
            return 1;
        });
        filterButtons.push(false);
        return countIndex;
    };

    for (const column of source) {
        headers.set(column, colNames.getDisplayNameForColumn(column, 'csv') || column.colId);
        if (!params.columnKeys && column.aggFunc === 'count' && !dimensions.includes(column)) {
            continue;
        }
        indices.set(column, addColumn(column, dimensions.includes(column)));
    }
    return { fields, readers, sourceColumns, filterButtons, table, indices, headers, addColumn, addRecordCount };
}

function createSourceReader(
    { valueSvc, dataTypeSvc }: BeanCollection,
    column: AgColumn,
    dimension: boolean
): SourceReader {
    const { colDef, colId } = column;
    const type = dataTypeSvc?.getBaseDataType(column);
    const parseDate =
        type === 'dateString' || type === 'dateTimeString' ? dataTypeSvc?.getDateParserFunction(column) : undefined;
    return (node) => {
        if (dimension) {
            const key = colDef.keyCreator
                ? valueSvc.getKeyForNode(column, node)
                : valueSvc.getValueFromData(column, node);
            if (typeof key === 'number' || typeof key === 'boolean') {
                return key;
            }
            return key == null || key === '' ? null : String(key);
        }
        const value = valueSvc.getValueFromData(column, node, false, true);
        if (value == null || value === '') {
            return null;
        }
        if (parseDate) {
            const parsed = parseDate(value);
            if (!parsed) {
                throw new UnsupportedPivot(`${colId}: date`, true);
            }
            return excelDate(parsed);
        }
        if (value instanceof Date) {
            return excelDate(value);
        }
        if (typeof value === 'bigint' && column.aggFunc !== 'avg' && Number.isSafeInteger(Number(value))) {
            return Number(value);
        }
        return value;
    };
}

// the grid displays local date components, while the workbook encodes timezone-free dates using UTC.
function excelDate(value: Date): Date {
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000);
}

function getMeasures(
    beans: BeanCollection,
    params: ExcelExportParams,
    config: ExcelPivotTableConfig,
    { valueCols, pivotCols, dimensions }: SourceSelection,
    { headers, indices, addColumn, addRecordCount }: ReturnType<typeof createSourceFields>
): PivotMeasure[] {
    const { gos, aggFuncSvc } = beans;
    const counted = valueCols.filter((col) => col.aggFunc === 'count');
    let countIndex: number | undefined;
    return valueCols.map((column) => {
        const { aggFunc, colId } = column;
        const summary = typeof aggFunc === 'string' ? summaries.get(aggFunc) : undefined;
        if (
            typeof aggFunc !== 'string' ||
            !summary ||
            !aggFuncSvc?.isBuiltIn(aggFunc) ||
            (!pivotCols.length && column.aggValueGetter)
        ) {
            const reason = typeof aggFunc === 'string' ? aggFunc : 'aggFunc';
            throw new UnsupportedPivot(`${colId}: ${reason}`, true);
        }
        let field = indices.get(column)!;
        if (aggFunc === 'count') {
            countIndex ??= addRecordCount(counted);
            field = countIndex;
        } else if (dimensions.includes(column)) {
            field = addColumn(column, false);
        }
        const calculation = getCalculation(beans, column, summary, params);
        const header = headers.get(column)!;
        const showFunction = matchGrid(config.showAggregationFunctionInHeader, !gos.get('suppressAggFuncInHeader'));
        const caption = showFunction ? `${aggFuncSvc.getDefaultFuncLabel(aggFunc)} of ${header}` : header;
        const numberFormat = calculation ? percentageFormat(column) : undefined;
        return { field, caption, calculation, summary, numberFormat };
    });
}

function getCalculation(beans: BeanCollection, column: AgColumn, summary: PivotSummary, params: ExcelExportParams) {
    const mode = column.showValuesAs;
    if (params.transformValues === false || !mode) {
        return;
    }
    const calculation = calculations.get(mode.type);
    const override = column.colDef.showValuesAsDef?.modes?.[mode.type];
    const custom = typeof override === 'function' || (override && typeof override === 'object' && override.transform);
    const additive = calculation === 'percentOfRow' || calculation === 'percentOfTotal';
    if (
        !calculation ||
        custom ||
        !beans.showValuesAsSvc?.isApplying(column) ||
        (additive && beans.colModel.isPivotActive() && summary !== 'sum')
    ) {
        throw new UnsupportedPivot(`${column.colId}: showValuesAs (${mode.type})`, true);
    }
    if (calculation === 'percentOfParentCol') {
        const results = beans.pivotResultCols;
        const missing = results?.pivotCols?.some((col) => {
            const { pivotKeys, pivotTotalColumnIds, pivotValueColumn } = col.colDef;
            return (
                pivotValueColumn === column &&
                !pivotTotalColumnIds &&
                pivotKeys?.length &&
                !results.lookupPivotResultCol(pivotKeys.slice(0, -1), column)
            );
        });
        if (missing) {
            throw new UnsupportedPivot(`${column.colId}: parent pivot total`, true);
        }
    }
    return calculation;
}

function percentageFormat(column: AgColumn): string {
    const precision = Math.max(0, Math.min(100, column.showValuesAs?.precision ?? 2));
    return precision ? '0.' + '0'.repeat(precision) + '%' : '0%';
}

function getAxes(
    beans: BeanCollection,
    params: ExcelExportParams,
    config: ExcelPivotTableConfig,
    root: RowNode,
    { rowCols, pivotCols, valueCols }: SourceSelection,
    indices: Map<AgColumn, number>
) {
    const { gos } = beans;
    const grouped = gos.get('groupTotalRow');
    if (typeof grouped === 'function') {
        beans.log.warn(368, { option: 'groupTotalRow' });
    }
    const { members: rowMembers, rowOrder } = getRowMembers(beans, root, rowCols, params);
    const rows: PivotAxisField[] = rowCols.map((column, depth) => ({
        field: indices.get(column)!,
        items: rowMembers[depth],
        subtotals: depth < rowCols.length - 1 && matchGrid(config.showRowSubtotals, true),
        bottom: grouped === 'bottom',
    }));
    const totals = beans.pivotResultCols?.pivotCols?.some(
        (column) => column.colDef.pivotTotalColumnIds && column.colDef.pivotKeys?.length
    );
    const persistentSubtotals = !!gos.get('pivotColumnGroupTotals') && !!totals;
    if (persistentSubtotals && valueCols.length > 1 && typeof config.showColumnSubtotals !== 'boolean') {
        throw new UnsupportedPivot('pivotColumnGroupTotals', true);
    }
    const { members: colMembers, columnOrder } = getColumnMembers(
        beans,
        pivotCols,
        config,
        params.transformValues !== false
    );
    const columns: PivotAxisField[] = pivotCols.map((column, depth) => {
        const sort = column.pivotSort === undefined ? 'asc' : column.pivotSort;
        const manual = !sort || column.colDef.pivotComparator;
        const direction = sort === 'asc' ? 'ascending' : 'descending';
        return {
            field: indices.get(column)!,
            items: colMembers[depth],
            sort: manual ? undefined : direction,
            expanded:
                gos.get('suppressExpandablePivotGroups') ||
                gos.get('pivotDefaultExpanded') < 0 ||
                depth < gos.get('pivotDefaultExpanded'),
            subtotals: depth < pivotCols.length - 1 && matchGrid(config.showColumnSubtotals, persistentSubtotals),
        };
    });
    return { rows, rowOrder, columns, columnOrder };
}

function getRowMembers(beans: BeanCollection, root: RowNode, columns: AgColumn[], params: ExcelExportParams) {
    const members: Members[] = columns.map(() => new Map());
    const visit = (node: RowNode, depth: number): PivotAxisOrder | undefined => {
        if (depth >= columns.length) {
            return;
        }
        const { refData, useValueFormatterForExport } = columns[depth].colDef;
        const order: PivotAxisOrder | undefined = columns.length > 1 ? new Map() : undefined;
        const children = params.exportedRows === 'all' ? node.childrenAfterGroup : node.childrenAfterSort;
        for (const group of children ?? []) {
            if (!group.group || group.footer) {
                continue;
            }
            const key = group.key ?? '';
            const items = members[depth];
            const previous = items.get(key);
            const match = !params.rowGroupExpandState || params.rowGroupExpandState === 'match';
            let expanded = match ? group.expanded : params.rowGroupExpandState === 'expanded';
            if (previous && previous.expanded !== expanded) {
                beans.log.warn(368, { option: 'rowGroupExpandState' });
                expanded = true;
            }
            const label =
                useValueFormatterForExport !== false && refData && _hasOwn(refData, key) ? refData[key] : null;
            const caption = label == null ? undefined : String(label);
            items.set(key, { caption: caption && caption !== key ? caption : undefined, expanded });
            const nested = visit(group, depth + 1);
            order?.set(key, { index: order.size, children: nested });
        }
        return order;
    };
    const rowOrder = visit(root, 0);
    return { members, rowOrder };
}

function getColumnMembers(
    beans: BeanCollection,
    columns: AgColumn[],
    config: ExcelPivotTableConfig,
    transformValues: boolean
) {
    const members: Members[] = columns.map(() => new Map());
    const columnOrder: PivotAxisOrder | undefined = columns.length > 1 ? new Map() : undefined;
    const { colModel, gos } = beans;
    const fixed = gos.get('suppressExpandablePivotGroups');
    const valueCount = beans.valueColsSvc!.columns.length;
    const compactHeaders = gos.get('removePivotHeaderRowWhenSingleValueColumn') && valueCount === 1;
    const measuresByPath = gos.get('processPivotResultColGroupDef') ? new Map<string, Set<string>>() : undefined;
    for (const result of colModel.getCols()) {
        const { pivotKeys, pivotTotalColumnIds, pivotValueColumn } = result.colDef;
        if (!pivotKeys || !pivotValueColumn) {
            continue;
        }
        if (transformValues) {
            validateResultCalculation(beans, result);
        }
        if (pivotTotalColumnIds) {
            continue;
        }
        if (!result.isVisible()) {
            throw new UnsupportedPivot('hidden pivot result');
        }
        if (
            result.colDef.useValueFormatterForExport !== false &&
            result.colDef.valueFormatter &&
            result.colDef.valueFormatter !== pivotValueColumn.getColDef().valueFormatter &&
            !beans.dataTypeSvc?.isDefaultValueFormatter(result)
        ) {
            throw new UnsupportedPivot('pivot result valueFormatter', true);
        }
        if (measuresByPath) {
            const path = JSON.stringify(pivotKeys);
            const measures = measuresByPath.get(path) ?? new Set<string>();
            measures.add(pivotValueColumn.getColId());
            measuresByPath.set(path, measures);
        }
        if (columnOrder) {
            recordColumnOrder(columnOrder, pivotKeys);
        }
        let group = result.originalParent;
        for (let i = pivotKeys.length - 1; i >= 0; i--) {
            const key = pivotKeys[i];
            const items = members[i];
            if (!items) {
                throw new UnsupportedPivot('pivotKeys');
            }
            while (group && !group.getColGroupDef()?.pivotKeys) {
                group = group.originalParent;
            }
            const groupDefinition = group?.getColGroupDef();
            const match = groupDefinition?.pivotKeys?.length === i + 1;
            const label =
                compactHeaders && i === pivotKeys.length - 1
                    ? result.colDef.headerName
                    : match
                      ? groupDefinition.headerName
                      : undefined;
            const caption = label == null || label === key ? undefined : label;
            const previous = items.get(key);
            // a native field item has a single caption across all parent groups.
            if (previous && previous.caption !== caption) {
                throw new UnsupportedPivot('conflicting pivot column captions', true);
            }
            let expanded = fixed || !match || !group?.isExpandable() || group.isExpanded();
            if (config.columnGroupExpandState && config.columnGroupExpandState !== 'match') {
                expanded = config.columnGroupExpandState === 'expanded';
            }
            if (previous && previous.expanded !== expanded) {
                expanded = true;
                beans.log.warn(368, { option: 'columnGroupExpandState' });
            }
            items.set(key, { caption, expanded });
            if (match && group) {
                group = group.originalParent;
            }
        }
    }
    // removing a measure from a group must not put its source values back into the workbook.
    if (measuresByPath && columns.length) {
        validatePivotGroups(beans.rowModel.rootNode!, measuresByPath, valueCount);
    }
    return { members, columnOrder };
}

// a native measure has one calculation across all pivot results, including totals.
function validateResultCalculation(beans: BeanCollection, result: AgColumn): void {
    const primary = result.pivotValueColumn?.showValuesAs;
    const mode = result.showValuesAs;
    if (
        mode?.type === primary?.type &&
        mode?.def.transform === primary?.def.transform &&
        (!mode || beans.showValuesAsSvc?.isApplying(result))
    ) {
        return;
    }
    throw new UnsupportedPivot('per-item showValuesAs', true);
}

// siblings follow the grid's result order, even when an earlier parent has only some of the keys.
function recordColumnOrder(order: PivotAxisOrder, keys: string[]): void {
    for (let i = 0, len = keys.length; i < len; i++) {
        const key = keys[i];
        let member = order.get(key);
        if (!member) {
            member = { index: order.size };
            order.set(key, member);
        }
        if (i < len - 1) {
            member.children ??= new Map();
            order = member.children;
        }
    }
}

// compare against the grid's filtered buckets, not the export selection: 'all' can include extra paths.
function validatePivotGroups(root: RowNode, measures: Map<string, Set<string>>, valueCount: number): void {
    const path: string[] = [];
    const checkBucket = (bucket: Record<string, unknown>) => {
        for (const key of Object.keys(bucket)) {
            path.push(key);
            const child = bucket[key];
            if (!Array.isArray(child)) {
                checkBucket(child as Record<string, unknown>);
            } else if (measures.get(JSON.stringify(path))?.size !== valueCount) {
                throw new UnsupportedPivot('incomplete pivot results', true);
            }
            path.pop();
        }
    };
    const visit = (node: RowNode) => {
        if (node.leafGroup) {
            if (node.childrenMapped) {
                checkBucket(node.childrenMapped);
            }
            return;
        }
        for (const child of node.childrenAfterFilter ?? []) {
            visit(child);
        }
    };
    visit(root);
}

function* readRecords(root: RowNode, readers: SourceReader[], params: ExcelExportParams, sourceNodes?: RowNode[]) {
    const selected = params.onlySelected || params.onlySelectedAllPages;
    for (const node of leaves(root, params.exportedRows === 'all')) {
        if (!selected || node.isSelected()) {
            sourceNodes?.push(node);
            yield readers.map((read) => read(node));
        }
    }
}

function* leaves(node: RowNode, all: boolean): Iterable<RowNode> {
    if (all) {
        yield* node._leafs ?? [];
        return;
    }
    for (const child of node.childrenAfterFilter ?? []) {
        if (child.group) {
            yield* leaves(child, false);
        } else if (!child.footer) {
            yield child;
        }
    }
}

function getReportInput(
    beans: BeanCollection,
    params: ExcelExportParams,
    config: ExcelPivotTableConfig,
    source: PivotSource
): PivotReportInput {
    const { gos, log } = beans;
    const { rows, columns, rowOrder, columnOrder, fields, values, table } = source;
    const names = getPivotNames(beans, params, config, table);
    const grandTotalRow = gos.get('grandTotalRow');
    const skipGrandTotal =
        (grandTotalRow === 'pinnedTop' && params.skipPinnedTop) ||
        (grandTotalRow === 'pinnedBottom' && params.skipPinnedBottom);
    const multipleGroupColumns = gos.get('groupDisplayType') === 'multipleColumns' || gos.get('groupHideOpenParents');
    const defaultLayout = gos.get('groupTotalRow') === 'bottom' ? 'tabular' : 'outline';
    const layout =
        config.layout && config.layout !== 'auto' ? config.layout : multipleGroupColumns ? defaultLayout : 'compact';
    let style = config.style ?? 'PivotStyleLight16';
    if (!/^PivotStyle(?:Light(?:[1-9]|1\d|2[0-8])|Medium(?:[1-9]|1\d|2[0-8])|Dark(?:[1-9]|1\d|2[0-8]))$/.test(style)) {
        log.warn(368, { option: 'style' });
        style = 'PivotStyleLight16';
    }
    const height = (option: ExcelExportParams['rowHeight']) => (typeof option === 'number' ? option * 0.75 : undefined);
    return {
        ...names,
        rows,
        rowOrder,
        columns,
        columnOrder,
        fields,
        values,
        layout,
        style,
        rowGrandTotals: matchGrid(config.showRowGrandTotals, !!gos.get('pivotRowTotals')),
        columnGrandTotals: matchGrid(config.showColumnGrandTotals, !!grandTotalRow && !skipGrandTotal),
        fieldHeaders: config.showFieldHeaders ?? true,
        drillIndicators: matchGrid(
            config.showExpandCollapseButtons,
            rows.length > 1 || (columns.length > 1 && !gos.get('suppressExpandablePivotGroups'))
        ),
        rowHeight: height(params.rowHeight),
        headerHeight: height(params.headerRowHeight ?? params.rowHeight),
        columnWidth: typeof params.columnWidth === 'number' ? params.columnWidth : undefined,
        freezeHeaders: !!params.freezeRows,
        maxValueColumns: gos.get('pivotMaxGeneratedColumns'),
    };
}

function getPivotNames(
    { gos }: BeanCollection,
    params: ExcelExportParams,
    config: ExcelPivotTableConfig,
    table: PivotSource['table']
) {
    const sheetName =
        typeof params.sheetName === 'function' ? params.sheetName(_addGridCommonParams(gos, {})) : params.sheetName;
    const sourceSheet = config.sourceSheetName ?? 'Data';
    const reportSheet = sheetName ?? 'ag-grid';
    const name = config.name ?? 'PivotTable1';
    const tableName = getTableName(table?.name);
    if (
        [sourceSheet, reportSheet].some(
            (sheet) => !sheet || /[\\/:?*[\]]|^'|'$/.test(sheet) || /\p{Cc}/u.test(sheet)
        ) ||
        /\p{Cc}/u.test(name) ||
        !tableName ||
        tableName.length > 255 ||
        /^(?:[a-z]{1,3}\d+|r\d+c\d+|r|c)$/i.test(tableName)
    ) {
        throw new UnsupportedPivot('worksheet / table name');
    }
    return { name, tableName, reportSheet, sourceSheet };
}

function getPivotOptions(
    beans: BeanCollection,
    params: ExcelExportParams,
    { layout, rows }: PivotReportInput,
    { table, filterButtons }: PivotSource
): PivotOptions {
    const { gos, log } = beans;
    const report = getExcelSheetOptions(params, log);
    report.rightToLeft ??= gos.get('enableRtl');
    if (params.protectSheet && (params.protectSheet === true || !params.protectSheet.pivotTables)) {
        log.warn(368, { option: 'protectSheet.pivotTables' });
    }
    if (!params.suppressGridNotesExport && beans.notesSvc?.hasDataSource()) {
        log.warn(368, { option: 'cell notes' });
    }
    if (params.freezeColumns === 'pinned') {
        const edge = report.rightToLeft ? 'right' : 'left';
        const groups = beans.rowGroupColsSvc?.columns ?? [];
        const firstUnpinned = groups.findIndex((column) => column.getPinned() !== edge);
        const pinned = firstUnpinned === -1 ? groups.length : firstUnpinned;
        report.frozenColumnCount = Math.min(pinned, layout === 'compact' ? 1 : rows.length);
    }
    return {
        report,
        source: { rightToLeft: report.rightToLeft, protectSheet: report.protectSheet },
        table: {
            showRowStripes: table?.showRowStripes ?? true,
            showColumnStripes: table?.showColumnStripes ?? false,
            highlightFirstColumn: table?.highlightFirstColumn ?? false,
            highlightLastColumn: table?.highlightLastColumn ?? false,
            showFilterButtons: filterButtons,
        },
    };
}

function matchGrid(option: 'match' | boolean | undefined, enabled: boolean): boolean {
    return typeof option === 'boolean' ? option : enabled;
}

class UnsupportedPivot {
    constructor(
        public readonly reason: string,
        public readonly snapshot = false
    ) {}
}
