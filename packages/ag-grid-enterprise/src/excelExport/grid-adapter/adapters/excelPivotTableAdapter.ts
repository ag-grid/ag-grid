import type { AgColumn, BeanCollection, ExcelExportParams, ExcelPivotTableConfig, RowNode } from 'ag-grid-community';
import { _addGridCommonParams, _isClientSideRowModel } from 'ag-grid-community';

import type {
    PivotAxisField,
    PivotCalculation,
    PivotField,
    PivotMeasure,
    PivotReportInput,
    PivotScalar,
    PivotSummary,
    PreparedPivot,
} from '../../core/pivotTable';
import { preparePivotReport } from '../../core/pivotTable';
import { WorkbookError } from '../../core/workbookError';
import type { ExcelAdapter } from '../gridAdapterTypes';
import { getExcelSheetOptions, getTableName } from './excelWorksheetAdapter';
import { applyPivotCells } from './utils/excelPivotCells';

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

class UnsupportedPivot {
    constructor(
        public readonly reason: string,
        public readonly snapshot = false
    ) {}
}

function matchGrid(option: 'match' | boolean | undefined, enabled: boolean): boolean {
    return typeof option === 'boolean' ? option : enabled;
}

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
        ].some((v) => v !== undefined && v !== 'match' && typeof v !== 'boolean') ||
        [config.sourceSheetName, config.name, config.style].some(
            (v) => v !== undefined && (typeof v !== 'string' || !v.trim())
        )
    ) {
        throw new UnsupportedPivot('exportAsExcelPivotTable');
    }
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
        if (!colModel.isPivotActive() && gos.get('suppressAggFilteredOnly') && filterManager?.isAnyFilterPresent()) {
            throw new UnsupportedPivot('suppressAggFilteredOnly');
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

function* readRecords(
    root: RowNode,
    readers: ((row: RowNode) => PivotScalar)[],
    params: ExcelExportParams,
    sourceNodes?: RowNode[]
) {
    const selected = params.onlySelected || params.onlySelectedAllPages;
    for (const node of leaves(root, params.exportedRows === 'all')) {
        if (!selected || node.isSelected()) {
            sourceNodes?.push(node);
            yield readers.map((read) => read(node));
        }
    }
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

function numberFormat(beans: BeanCollection, column: AgColumn, calculation?: PivotCalculation): string | undefined {
    const classes = column.colDef.cellClass;
    const names = typeof classes === 'string' ? [classes] : classes;
    if (Array.isArray(names)) {
        const styles = beans.gos.get('excelStyles') ?? [];
        for (let i = styles.length - 1; i >= 0; i--) {
            const style = styles[i];
            if (
                names.includes(style.id) &&
                style.numberFormat &&
                (!calculation || style.numberFormat.format.includes('%'))
            ) {
                return style.numberFormat.format;
            }
        }
    }
    if (calculation) {
        const precision = Math.max(0, Math.min(100, column.showValuesAs?.precision ?? 2));
        return precision ? '0.' + '0'.repeat(precision) + '%' : '0%';
    }
}

type Members = Map<string, { caption?: string; expanded?: boolean }>;

function getRowMembers(
    beans: BeanCollection,
    root: RowNode,
    columns: AgColumn[],
    params: ExcelExportParams
): Members[] {
    const members: Members[] = columns.map(() => new Map());
    const visit = (node: RowNode, depth: number) => {
        if (depth >= columns.length) {
            return;
        }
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
            items.set(key, { expanded });
            visit(group, depth + 1);
        }
    };
    visit(root, 0);
    return members;
}

function getColumnMembers(beans: BeanCollection, columns: AgColumn[], config: ExcelPivotTableConfig): Members[] {
    const members: Members[] = columns.map(() => new Map());
    const { colModel, gos } = beans;
    const fixed = gos.get('suppressExpandablePivotGroups');
    for (const result of colModel.getCols()) {
        const { pivotKeys, pivotTotalColumnIds, pivotValueColumn } = result.colDef;
        if (!pivotKeys || pivotTotalColumnIds || !pivotValueColumn) {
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
        if (result.showValuesAs?.type !== pivotValueColumn.getShowValuesAs()?.type && result.showValuesAs) {
            throw new UnsupportedPivot('per-item showValuesAs', true);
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
            const def = group?.getColGroupDef();
            const match = def?.pivotKeys?.length === i + 1;
            const caption = match ? def?.headerName : columns[i].colDef.refData?.[key];
            let expanded = fixed || !match || !group?.isExpandable() || group.isExpanded();
            if (config.columnGroupExpandState && config.columnGroupExpandState !== 'match') {
                expanded = config.columnGroupExpandState === 'expanded';
            }
            if (items.has(key) && items.get(key)?.expanded !== expanded) {
                expanded = true;
                beans.log.warn(368, { option: 'columnGroupExpandState' });
            }
            items.set(key, { caption: caption !== key ? caption : undefined, expanded });
            if (match && group) {
                group = group.originalParent;
            }
        }
    }
    return members;
}

function getSource(beans: BeanCollection, params: ExcelExportParams, config: ExcelPivotTableConfig, root: RowNode) {
    const { gos, colModel, valueSvc, colNames, aggFuncSvc } = beans;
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
    const source = params.columnKeys?.map((key) => colModel.getNonPivotCol(key)) ?? [...required];
    if (
        source.some((col) => !col?.isPrimary()) ||
        [...required].some((col) => !source.includes(col)) ||
        source.length !== new Set(source).size
    ) {
        throw new UnsupportedPivot('columnKeys');
    }
    const fields: PivotField[] = [];
    const sourceColumns: (AgColumn | undefined)[] = [];
    const readers: ((node: RowNode) => PivotScalar)[] = [];
    const indices = new Map<AgColumn, number>();
    const headers = new Map<AgColumn, string>();
    const filterButtons: boolean[] = [];
    const table = typeof params.exportAsExcelTable === 'object' ? params.exportAsExcelTable : undefined;
    const add = (column: AgColumn, dimension: boolean) => {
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
        fields.push({
            header: headers.get(column)!,
            width: Math.max(75, column.getActualWidth()),
            numberFormat: numberFormat(beans, column),
        });
        filterButtons.push(matchGrid(table?.showFilterButton, column.isFilterAllowed()));
        const type = beans.dataTypeSvc?.getBaseDataType(column);
        const date =
            type === 'dateString' || type === 'dateTimeString'
                ? beans.dataTypeSvc?.getDateParserFunction(column)
                : undefined;
        readers.push((node) => {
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
            if (date) {
                const parsed = date(value);
                if (!parsed) {
                    throw new UnsupportedPivot(`${colId}: date`, true);
                }
                return parsed;
            }
            if (typeof value === 'bigint' && column.aggFunc !== 'avg' && Number.isSafeInteger(Number(value))) {
                return Number(value);
            }
            return value;
        });
        return index;
    };
    for (const column of source as AgColumn[]) {
        headers.set(column, colNames.getDisplayNameForColumn(column, 'csv') || column.colId);
        if (!params.columnKeys && column.aggFunc === 'count' && !dimensions.includes(column)) {
            continue;
        }
        indices.set(column, add(column, dimensions.includes(column)));
    }
    const counted = valueCols.filter((col) => col.aggFunc === 'count');
    let countIndex: number | undefined;
    const values: PivotMeasure[] = valueCols.map((column) => {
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
            if (countIndex == null) {
                countIndex = fields.length;
                fields.push({ header: 'RecordCount', recordCount: true });
                sourceColumns.push(undefined);
                readers.push((node) => {
                    for (const col of counted) {
                        const raw = valueSvc.getValueFromData(col, node);
                        if (typeof raw?.value === 'number' && raw.value !== 1) {
                            throw new UnsupportedPivot(col.colId + ': weighted count', true);
                        }
                    }
                    return 1;
                });
                filterButtons.push(false);
            }
            field = countIndex;
        } else if (dimensions.includes(column)) {
            field = add(column, false);
        }
        const calculation = getCalculation(beans, column, summary, params);
        const header = headers.get(column)!;
        const showFunction = matchGrid(config.showAggregationFunctionInHeader, !gos.get('suppressAggFuncInHeader'));
        const caption = showFunction ? `${aggFuncSvc.getDefaultFuncLabel(aggFunc)} of ${header}` : header;
        const format = calculation ? numberFormat(beans, column, calculation) : fields[field].numberFormat;
        return { field, caption, calculation, summary, numberFormat: format };
    });

    const grouped = gos.get('groupTotalRow');
    if (typeof grouped === 'function') {
        beans.log.warn(368, { option: 'groupTotalRow' });
    }
    const rowMembers = getRowMembers(beans, root, rowCols, params);
    const rows: PivotAxisField[] = rowCols.map((column, i) => ({
        field: indices.get(column)!,
        items: rowMembers[i],
        subtotals: i < rowCols.length - 1 && matchGrid(config.showRowSubtotals, true),
        bottom: grouped === 'bottom',
    }));
    const totals = beans.pivotResultCols?.pivotCols?.some(
        (c) => c.colDef.pivotTotalColumnIds && c.colDef.pivotKeys?.length
    );
    const persistent = !!gos.get('pivotColumnGroupTotals') && !!totals;
    if (persistent && values.length > 1 && typeof config.showColumnSubtotals !== 'boolean') {
        throw new UnsupportedPivot('pivotColumnGroupTotals', true);
    }
    const colMembers = getColumnMembers(beans, pivotCols, config);
    const columns: PivotAxisField[] = pivotCols.map((column, i) => {
        const sort = column.pivotSort === undefined ? 'asc' : column.pivotSort;
        const manual = !sort || column.colDef.pivotComparator;
        const direction = sort === 'asc' ? 'ascending' : 'descending';
        return {
            field: indices.get(column)!,
            items: colMembers[i],
            sort: manual ? undefined : direction,
            expanded:
                gos.get('suppressExpandablePivotGroups') ||
                gos.get('pivotDefaultExpanded') < 0 ||
                i < gos.get('pivotDefaultExpanded'),
            subtotals: i < pivotCols.length - 1 && matchGrid(config.showColumnSubtotals, persistent),
        };
    });
    const sourceNodes: RowNode[] | undefined = gos.get('excelStyles')?.length ? [] : undefined;
    return {
        fields,
        sourceNodes,
        sourceColumns,
        rows,
        columns,
        values,
        filterButtons,
        table,
        records: readRecords(root, readers, params, sourceNodes),
    };
}

function buildPivot(beans: BeanCollection, params: ExcelExportParams, config: ExcelPivotTableConfig): PreparedPivot {
    const { gos, log } = beans;
    checkSource(beans, params);
    const root = beans.rowModel.rootNode;
    if (!root) {
        throw new UnsupportedPivot('empty source');
    }
    const { fields, sourceColumns, sourceNodes, rows, columns, values, table, filterButtons, records } = getSource(
        beans,
        params,
        config,
        root
    );
    const sheetName =
        typeof params.sheetName === 'function' ? params.sheetName(_addGridCommonParams(gos, {})) : params.sheetName;
    const sourceSheet = config.sourceSheetName ?? 'Data';
    const reportSheet = sheetName ?? 'ag-grid';
    const name = config.name ?? 'PivotTable1';
    const tableName = getTableName(table?.name);
    if (
        [sourceSheet, reportSheet].some((n) => !n || /[\\/:?*[\]]|^'|'$/.test(n) || /\p{Cc}/u.test(n)) ||
        /\p{Cc}/u.test(name) ||
        !tableName ||
        tableName.length > 255 ||
        /^(?:[a-z]{1,3}\d+|r\d+c\d+|r|c)$/i.test(tableName)
    ) {
        throw new UnsupportedPivot('worksheet / table name');
    }
    const grand = gos.get('grandTotalRow');
    const skip =
        (grand === 'pinnedTop' && params.skipPinnedTop) || (grand === 'pinnedBottom' && params.skipPinnedBottom);
    const multiple = gos.get('groupDisplayType') === 'multipleColumns' || gos.get('groupHideOpenParents');
    const defaultLayout = gos.get('groupTotalRow') === 'bottom' ? 'tabular' : 'outline';
    const layout = config.layout && config.layout !== 'auto' ? config.layout : multiple ? defaultLayout : 'compact';
    let style = config.style ?? 'PivotStyleLight16';
    if (!/^PivotStyle(?:Light(?:[1-9]|1\d|2[0-8])|Medium(?:[1-9]|1\d|2[0-8])|Dark(?:[1-9]|1\d|2[0-8]))$/.test(style)) {
        log.warn(368, { option: 'style' });
        style = 'PivotStyleLight16';
    }
    const height = (v: ExcelExportParams['rowHeight']) => (typeof v === 'number' ? v * 0.75 : undefined);
    const input: PivotReportInput = {
        name,
        tableName,
        reportSheet,
        sourceSheet,
        rows,
        columns,
        fields,
        values,
        layout,
        style,
        rowGrandTotals: matchGrid(config.showRowGrandTotals, !!gos.get('pivotRowTotals')),
        columnGrandTotals: matchGrid(config.showColumnGrandTotals, !!grand && !skip),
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
        const firstUnpinned = groups.findIndex((c) => c.getPinned() !== edge);
        const pinned = firstUnpinned === -1 ? groups.length : firstUnpinned;
        report.frozenColumnCount = Math.min(pinned, layout === 'compact' ? 1 : rows.length);
    }
    const prepared = preparePivotReport(input, records, {
        report,
        source: { rightToLeft: report.rightToLeft, protectSheet: report.protectSheet },
        table: {
            showRowStripes: table?.showRowStripes ?? true,
            showColumnStripes: table?.showColumnStripes ?? false,
            highlightFirstColumn: table?.highlightFirstColumn ?? false,
            highlightLastColumn: table?.highlightLastColumn ?? false,
            showFilterButtons: filterButtons,
        },
    });
    if (params.addImageToCell || sourceNodes) {
        applyPivotCells(beans, prepared, sourceColumns, sourceNodes, root, params.addImageToCell);
    }
    return prepared;
}

interface GridPivotInput {
    beans: BeanCollection;
    params: ExcelExportParams;
    target: 'workbook' | 'worksheet';
}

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
            // Original column keys and selected leaf records cannot be reinterpreted as pivot result cells.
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
