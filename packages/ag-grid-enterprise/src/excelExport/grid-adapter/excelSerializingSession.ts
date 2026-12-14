import { _isExpressionString, _isValidDate, _last } from 'ag-stack';

import type {
    AgColumn,
    Column,
    ColumnGroup,
    ExcelData,
    ExcelExportParams,
    ExcelImage,
    ExcelNote,
    ExcelOOXMLDataType,
    ExcelRow,
    ExcelStyle,
    GridHeaderCell,
    GridSerializingParams,
    HeaderRowAccumulator,
    IFormulaService,
    INotesService,
    Note,
    ProcessNoteForExportParams,
    RowAccumulator,
    RowNode,
} from 'ag-grid-community';
import {
    BaseGridSerializingSession,
    _addGridCommonParams,
    _getDrawnColSpan,
    _isHiddenSingleChildGroup,
    _mergeDeep,
} from 'ag-grid-community';

import type { Workbook } from '../core/workbook';
import type { WorksheetCell, WorksheetRow } from '../core/workbookTypes';
import type { WorksheetStyle } from '../core/worksheetStyle';
import type { GridExportColumn, GridWorksheet } from './excelWorksheetAdapter';
import { getExcelWorksheetOptions } from './excelWorksheetAdapter';

const EXCEL_ERRORS = new Set(['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A', '#GETTING_DATA']);
const SPANNING_HEADER_STYLE_ID = '_agSpanningHeader';
const MAX_EXCEL_COLUMNS = 16384;

function isExcelDate(value: string): boolean {
    if (typeof value !== 'string' || (value.length !== 10 && value[10] !== 'T')) {
        return false;
    }
    if (!_isValidDate(value, value.length > 10)) {
        return false;
    }
    // The Grid date parser checks local time, but does not validate the UTC offset.
    const offset = /[+-](\d{2})(?::?(\d{2}))?$/.exec(value.slice(10));
    if (!offset) {
        return true;
    }
    const hours = Number(offset[1]);
    const minutes = Number(offset[2] ?? 0);
    return (hours < 14 && minutes < 60) || (hours === 14 && minutes === 0);
}

function getNamedDataType(type?: string): ExcelOOXMLDataType | undefined {
    if (typeof type !== 'string') {
        return;
    }
    switch (type.toLowerCase()) {
        case 'formula':
            return 'f';
        case 'string':
            return 's';
        case 'number':
            return 'n';
        case 'datetime':
            return 'd';
        case 'error':
            return 'e';
        case 'boolean':
            return 'b';
    }
}

function getHeightFromProperty(rowIndex: number, height: ExcelExportParams['rowHeight']): number | undefined {
    if (!height) {
        return;
    }
    return typeof height === 'number' ? height : height({ rowIndex });
}

export interface ExcelStyleLinkerParams {
    rowType: 'HEADER_GROUPING' | 'HEADER' | 'BODY';
    rowIndex: number;
    value: string;
    column?: Column;
    columnGroup?: ColumnGroup;
    node?: RowNode;
}

interface VerticallySpannedHeaderStyle {
    styleId: string | undefined;
    remainingRows: number;
}

export interface ExcelGridSessionConfig extends ExcelExportParams, GridSerializingParams {
    formulaSvc?: IFormulaService;
    baseExcelStyles: ExcelStyle[];
    styleLinker: (params: ExcelStyleLinkerParams) => string[];
    frozenRowCount?: number;
    frozenColumnCount?: number;
    workbook: Workbook;
    headerRowCount?: number;
    notesSvc?: INotesService;
    pivotModeActive?: boolean;
}

export class ExcelSerializingSession extends BaseGridSerializingSession<ExcelRow[]> {
    public override readonly useGridHeaderLayout: boolean = true;
    private readonly config: ExcelGridSessionConfig;
    private readonly stylesByIds: { [key: string]: ExcelStyle };
    private readonly formulaSvc?: IFormulaService;
    private readonly notesSvc?: INotesService;

    private readonly mixedStyleIds = new Map<string, string>();
    private mixedStyleCounter: number = 0;

    private readonly excelStyles: WorksheetStyle[];
    private readonly workbook: Workbook;
    private readonly quotePrefixStyleId: string;
    private readonly spanningHeaderStyleId: string;

    private readonly rows: WorksheetRow[] = [];
    private readonly images: ExcelImage[] = [];
    private customColumnCount = 0;
    private readonly verticallySpannedHeaderStyles = new Map<number, VerticallySpannedHeaderStyle>();
    private cols: GridExportColumn[];
    private columnsToExport: AgColumn[];
    private frozenRowCount: number = 0;
    private emittedHeaderRowCount: number = 0;
    private spanningHeaderStyleRegistered = false;
    private skipFrozenRows = false;
    private frozenColumnCount: number = 0;

    constructor(config: ExcelGridSessionConfig) {
        super(config);
        this.formulaSvc = config.formulaSvc;
        this.notesSvc = config.notesSvc;
        this.config = { ...config };
        this.workbook = config.workbook;

        this.stylesByIds = Object.create(null);
        for (const style of this.config.baseExcelStyles) {
            this.stylesByIds[style.id] = style;
        }

        this.quotePrefixStyleId = this.getUniqueStyleId('_quotePrefix');
        const quotePrefixStyle = { id: this.quotePrefixStyleId, quotePrefix: 1 } as const;
        this.stylesByIds[quotePrefixStyle.id] = quotePrefixStyle;
        this.spanningHeaderStyleId = this.getUniqueStyleId(SPANNING_HEADER_STYLE_ID);
        const spanningHeaderStyle: ExcelStyle = {
            id: this.spanningHeaderStyleId,
            alignment: { vertical: 'Center' },
        };
        this.stylesByIds[spanningHeaderStyle.id] = spanningHeaderStyle;
        // registered lazily so workbooks without spanned headers keep their existing style indexes.
        this.excelStyles = [...this.config.baseExcelStyles, quotePrefixStyle];
    }

    public addCustomContent(customContent: ExcelRow[]): void {
        for (const row of customContent) {
            const rowLen = this.rows.length + 1;
            let outlineLevel: number | undefined;

            if (!this.config.suppressRowOutline && row.outlineLevel != null) {
                outlineLevel = row.outlineLevel;
            }

            let columnIndex = 0;
            const rowObj: WorksheetRow = {
                height: getHeightFromProperty(rowLen, row.height || this.config.rowHeight),
                cells: (row.cells || []).map((cell) => {
                    const image = this.addImage(rowLen, columnIndex, cell.data?.value as string);
                    const span = cell.mergeAcross ?? 0;
                    const mergeAcross =
                        Number.isInteger(span) && span > 0 && columnIndex + span < MAX_EXCEL_COLUMNS ? span : 0;
                    columnIndex += 1 + mergeAcross;

                    let excelStyles: string[] | null = null;

                    if (cell.styleId) {
                        excelStyles = typeof cell.styleId === 'string' ? [cell.styleId] : cell.styleId;
                    }

                    const excelStyleId = this.getStyleId(excelStyles);
                    const value = (image ? image.value : cell.data?.value) ?? '';
                    const type = this.getCustomCellType(cell.data?.type, value, excelStyleId);

                    if (mergeAcross) {
                        return this.createMergedCell(excelStyleId, type, value, mergeAcross, cell.note);
                    }

                    return this.createCell(excelStyleId, type, value, undefined, cell.note);
                }),
                outlineLevel,
            };

            if (row.collapsed != null) {
                rowObj.collapsed = row.collapsed;
            }
            if (row.hidden != null) {
                rowObj.hidden = row.hidden;
            }

            this.customColumnCount = Math.max(this.customColumnCount, columnIndex);
            this.rows.push(rowObj);
        }
    }

    public override isSpanColumnHeader(): boolean {
        const { exportAsExcelTable, pivotModeActive } = this.config;
        // Excel tables require an unmerged header row. Pivot exports do not create tables.
        return !exportAsExcelTable || !!pivotModeActive;
    }

    public onNewHeaderGroupingRow(): HeaderRowAccumulator {
        return this.createHeaderRow();
    }

    public onNewHeaderRow(): HeaderRowAccumulator {
        return this.createHeaderRow();
    }

    private createHeaderRow(): HeaderRowAccumulator {
        const currentCells: WorksheetCell[] = [];
        const { freezeRows, headerRowHeight } = this.config;
        this.emittedHeaderRowCount += 1;

        this.rows.push({
            cells: currentCells,
            height: getHeightFromProperty(this.rows.length + 1, headerRowHeight),
        });

        if (freezeRows) {
            this.frozenRowCount++;
        }

        return {
            onCell: (cell: GridHeaderCell) => {
                const { columnSpan, rowSpan } = cell;
                if (cell.type === 'covered') {
                    const spanningStyle = this.verticallySpannedHeaderStyles.get(cell.columnIndex);
                    currentCells.push({
                        styleId: spanningStyle?.styleId,
                        data: { type: 'empty', value: null },
                    });
                    if (spanningStyle) {
                        spanningStyle.remainingRows -= 1;
                        if (!spanningStyle.remainingRows) {
                            this.verticallySpannedHeaderStyles.delete(cell.columnIndex);
                        }
                    }
                    return;
                }

                if (cell.type === 'column') {
                    const column = cell.column;
                    const header = this.extractHeaderValue(column);
                    const styleIds = this.config.styleLinker({
                        rowType: 'HEADER',
                        rowIndex: this.rows.length,
                        value: header,
                        column,
                    });
                    if (rowSpan > 1) {
                        this.registerSpanningHeaderStyle();
                    }
                    const resolvedStyleIds = rowSpan > 1 ? [this.spanningHeaderStyleId, ...styleIds] : styleIds;
                    const styleId = this.getStyleId(resolvedStyleIds) ?? undefined;
                    currentCells.push({
                        ...this.createCell(styleId, 's', header),
                        mergeDown: rowSpan > 1 ? rowSpan - 1 : undefined,
                    });
                    if (rowSpan > 1) {
                        this.verticallySpannedHeaderStyles.set(cell.columnIndex, {
                            styleId,
                            remainingRows: rowSpan - 1,
                        });
                    }
                    return;
                }

                const columnGroup = cell.column;
                const header = columnGroup ? this.extractGroupHeaderValue(columnGroup) : '';
                const styleIds: string[] = this.config.styleLinker({
                    rowType: 'HEADER_GROUPING',
                    rowIndex: 1,
                    value: `grouping-${header}`,
                    columnGroup,
                });
                currentCells.push({
                    ...this.createMergedCell(this.getStyleId(styleIds), 's', header, columnSpan - 1),
                    collapsibleRanges: cell.collapsibleGroupRanges,
                });
            },
        };
    }

    public onNewBodyRow(node?: RowNode): RowAccumulator {
        const { freezeRows, rowHeight } = this.config;

        if (!this.skipFrozenRows) {
            if (freezeRows === 'headersAndPinnedRows' && node?.rowPinned === 'top') {
                this.frozenRowCount++;
            } else if (typeof freezeRows === 'function') {
                if (freezeRows(_addGridCommonParams(this.gos, { node: node! }))) {
                    this.frozenRowCount++;
                } else {
                    this.skipFrozenRows = true;
                }
            } else {
                this.skipFrozenRows = true;
            }
        }

        const rowAccumulator = this.onNewRow(this.onNewBodyColumn, rowHeight);

        if (node) {
            this.addRowOutlineIfNecessary(node);
        }

        return rowAccumulator;
    }

    public override prepare(columnsToExport: AgColumn[]): void {
        super.prepare(columnsToExport);
        this.emittedHeaderRowCount = 0;
        this.columnsToExport = [...columnsToExport];
        this.cols = columnsToExport.map((col, i) => this.convertColumnToExcel(col, i));
        this.frozenColumnCount = this.countFrozenColumns(columnsToExport);
    }

    /** Leading columns `freezeColumns` freezes; counted on the columns, since a body cell can span several. */
    private countFrozenColumns(columnsToExport: AgColumn[]): number {
        const { freezeColumns, rightToLeft } = this.config;
        if (!freezeColumns) {
            return 0;
        }
        const frozenLane = rightToLeft ? 2 : 0;
        const len = columnsToExport.length;
        for (let i = 0; i < len; ++i) {
            const column = columnsToExport[i];
            const frozen =
                freezeColumns === 'pinned'
                    ? column.pinnedLane === frozenLane
                    : typeof freezeColumns === 'function' && freezeColumns(_addGridCommonParams(this.gos, { column }));
            if (!frozen) {
                return i;
            }
        }
        return len;
    }

    private registerSpanningHeaderStyle(): void {
        if (!this.spanningHeaderStyleRegistered) {
            this.excelStyles.push(this.stylesByIds[this.spanningHeaderStyleId]);
            this.spanningHeaderStyleRegistered = true;
        }
    }

    public parse(): string {
        // hand the emitted count to the workbook factory in one place, after all rows exist.
        this.config.headerRowCount = this.emittedHeaderRowCount;
        // adding custom content might have made some rows wider than the grid, so add new columns
        while (this.cols.length < this.customColumnCount) {
            this.cols.push(this.convertColumnToExcel(null, this.cols.length));
        }

        const worksheet = this.createWorksheet();
        return this.addWorksheetToWorkbook(worksheet);
    }

    private createWorksheet(): GridWorksheet {
        const { sheetName } = this.config;

        let name: string;
        if (sheetName != null) {
            const sheetNameValue =
                typeof sheetName === 'function' ? sheetName(_addGridCommonParams(this.gos, {})) : sheetName;

            name = String(sheetNameValue);
        } else {
            name = 'ag-grid';
        }

        return {
            name,
            table: {
                columns: this.cols,
                rows: this.rows,
            },
        };
    }

    private addRowOutlineIfNecessary(node: RowNode): void {
        const { gos, suppressRowOutline, rowGroupExpandState = 'expanded' } = this.config;
        const isGroupHideOpenParents = gos.get('groupHideOpenParents');

        if (isGroupHideOpenParents || suppressRowOutline || node.level == null) {
            return;
        }

        // group footers sit one level deeper so they fold with the group's children (grand totals have no group)
        const padding = node.footer && node.level !== -1 ? 1 : 0;
        const currentRow = _last(this.rows);

        // Excel only supports up to 7 levels of outline
        currentRow.outlineLevel = Math.min(this.getExportedLevel(node) + padding, 7);

        if (rowGroupExpandState === 'expanded') {
            return;
        }

        const collapseAll = rowGroupExpandState === 'collapsed';

        if (node.isExpandable()) {
            const isExpanded = !collapseAll && node.expanded;
            currentRow.collapsed = !isExpanded;
        }

        currentRow.hidden =
            // always show the node if there is no parent to be expanded
            !!node.parent &&
            // or if it is a child of the root node
            node.parent.level !== -1 &&
            (collapseAll || this.isAnyParentCollapsed(node.parent));
    }

    /**
     * Depth counting only ancestor group rows that are exported (parents hidden by
     * `groupHideParentOfSingleChild` are skipped, matching the serializer's row skipping).
     * `uiLevel` cannot be used here: it is only maintained for currently displayed rows,
     * so it is stale for rows inside collapsed groups.
     */
    private getExportedLevel(node: RowNode): number {
        const gos = this.gos;
        let level = 0;
        let pointer = node.parent;

        while (pointer && pointer.level !== -1) {
            if (!_isHiddenSingleChildGroup(gos, pointer)) {
                level++;
            }
            pointer = pointer.parent;
        }

        return level;
    }

    private isAnyParentCollapsed(node?: RowNode | null): boolean {
        while (node && node.level !== -1) {
            if (!node.expanded) {
                return true;
            }

            node = node.parent;
        }

        return false;
    }

    private convertColumnToExcel(column: AgColumn | null, index: number): GridExportColumn {
        const columnWidth = this.config.columnWidth;
        const headerValue = column ? this.extractHeaderValue(column) : undefined;
        const displayName = headerValue ?? '';
        const filterAllowed = column ? column.isFilterAllowed() : false;
        if (columnWidth) {
            if (typeof columnWidth === 'number') {
                return { width: columnWidth, displayName, filterAllowed };
            }

            return { width: columnWidth({ column, index }), displayName, filterAllowed };
        }

        if (column) {
            const smallestUsefulWidth = 75;
            return { width: Math.max(column.getActualWidth(), smallestUsefulWidth), displayName, filterAllowed };
        }

        return {
            displayName,
            filterAllowed,
        };
    }

    private onNewBodyColumn(
        rowIndex: number,
        currentCells: WorksheetCell[]
    ): (column: AgColumn, index: number, node: RowNode) => void {
        let skipCols = 0;
        return (column, index, node) => {
            if (skipCols > 0) {
                skipCols -= 1;
                return;
            }

            const { value: valueForCell, valueFormatted } = this.extractRowCellValue({
                column,
                node,
                currentColumnIndex: index,
                accumulatedRowIndex: rowIndex,
                type: 'excel',
                useRawFormula: true,
            });
            const rawValueForCell = valueForCell;
            const valueForCellString =
                typeof rawValueForCell === 'bigint' ? rawValueForCell.toString() : rawValueForCell;
            const styleIds: string[] = this.config.styleLinker({
                rowType: 'BODY',
                rowIndex,
                value: rawValueForCell,
                column,
                node,
            });
            const excelStyleId: string | null = this.getStyleId(styleIds);
            const colSpan = _getDrawnColSpan(this.columnsToExport, index, node);
            const addedImage = this.addImage(rowIndex, index, valueForCellString);
            const note = this.resolveBodyCellNote({
                accumulatedRowIndex: rowIndex,
                column,
                node,
            });

            // A "Show Values As" cell shows a presentation string (e.g. `25.00%`, or `#N/A` when dormant): export
            // that displayed text, like CSV, not the raw number (which Excel would render as a bare decimal). The
            // cheap `column.showValuesAs` check (null for every ordinary column) short-circuits before the group
            // node's expansion is evaluated — mirroring `getValueForDisplay`'s gate.
            const showValuesAsText =
                !addedImage &&
                this.transformValues &&
                column.showValuesAs != null &&
                (!node.group || !this.valueSvc.displayIgnoresAggData(node));

            if (addedImage) {
                currentCells.push(
                    this.createCell(
                        excelStyleId,
                        this.getDataTypeForValue(addedImage.value),
                        addedImage.value ?? '',
                        undefined,
                        note
                    )
                );
            } else if (colSpan > 1) {
                skipCols = colSpan - 1;
                currentCells.push(
                    this.createMergedCell(
                        excelStyleId,
                        showValuesAsText ? 's' : this.getDataTypeForValue(rawValueForCell),
                        showValuesAsText ? (valueFormatted ?? valueForCellString) : valueForCellString,
                        colSpan - 1,
                        note
                    )
                );
            } else {
                const isFormula =
                    !showValuesAsText && column.allowFormula && this.formulaSvc?.isFormula(valueForCellString);
                const dataType = showValuesAsText ? 's' : this.getDataTypeForValue(rawValueForCell);
                let cellValue = valueForCellString;
                if (isFormula) {
                    cellValue = this.formulaSvc?.updateFormulaByOffset({
                        value: valueForCellString,
                        rowDelta: rowIndex - (node.formulaRowIndex! + 1),
                        useRefFormat: false,
                    });
                } else if (showValuesAsText) {
                    // The presentation text, like the merged-cell path — a cell style's dataType would otherwise
                    // bypass createCell's valueFormatted substitution and leak the raw transformed value.
                    cellValue = valueFormatted ?? valueForCellString;
                }
                const cell = this.createCell(excelStyleId, isFormula ? 'f' : dataType, cellValue, valueFormatted, note);

                currentCells.push(cell);
            }
        };
    }

    private onNewRow(
        onNewColumnAccumulator: (
            rowIndex: number,
            currentCells: WorksheetCell[]
        ) => (column: AgColumn, index: number, node: RowNode) => void,
        height?: ExcelExportParams['rowHeight']
    ): RowAccumulator {
        const currentCells: WorksheetCell[] = [];
        this.rows.push({
            cells: currentCells,
            height: getHeightFromProperty(this.rows.length + 1, height),
        });
        return {
            onColumn: onNewColumnAccumulator.bind(this, this.rows.length, currentCells)(),
        };
    }

    private addWorksheetToWorkbook(worksheet: GridWorksheet): string {
        const { excelStyles, config } = this;

        if (this.frozenColumnCount) {
            config.frozenColumnCount = this.frozenColumnCount;
        }

        if (this.frozenRowCount) {
            config.frozenRowCount = this.frozenRowCount;
        }

        return this.workbook.addOwnedWorksheet(
            excelStyles,
            worksheet,
            getExcelWorksheetOptions(worksheet, config, this.images, this.columnsToExport)
        ).xml;
    }

    private getDataTypeForValue(valueForCell?: any): ExcelOOXMLDataType {
        if (valueForCell === undefined) {
            return 'empty';
        }
        if (typeof valueForCell === 'number') {
            return Number.isFinite(valueForCell) ? 'n' : 's';
        }

        let dataType: ExcelOOXMLDataType = 's';
        try {
            if (this.isNumerical(valueForCell)) {
                dataType = 'n';
            }
        } catch {
            // no need to handle - error thrown to avoid type conversion
        }
        return dataType;
    }

    private getCustomCellType(
        declaredType: ExcelData['type'] | undefined,
        value: string,
        styleId: string | null
    ): ExcelOOXMLDataType {
        if (value === '') {
            return 'empty';
        }

        if (declaredType == null) {
            return this.getDataTypeForValue(value);
        }
        const type = getNamedDataType(declaredType) ?? declaredType;
        switch (type) {
            case 's':
            case 'str':
            case 'inlineStr':
            case 'f':
                return type;
            case 'n':
                if (this.isNumerical(value)) {
                    return type;
                }
                break;
            case 'b':
                if (/^(?:0|1|true|false)$/i.test(value)) {
                    return type;
                }
                break;
            case 'd':
                if (isExcelDate(value)) {
                    return type;
                }
                break;
            case 'e':
                if (EXCEL_ERRORS.has(value)) {
                    return type;
                }
                break;
            case 'empty':
                break;
            default:
                return this.getDataTypeForValue(value);
        }

        // A style or automatic formula conversion can supersede an incompatible declaration.
        if (!this.isFormula(value) && !getNamedDataType(this.getStyleById(styleId)?.dataType)) {
            this.log.warn(364, { dataType: declaredType });
        }
        return 's';
    }

    private getTypeFromStyle(style: ExcelStyle | null, value: string | null): ExcelOOXMLDataType | null {
        if (this.isFormula(value)) {
            return 'f';
        }

        if (style?.dataType) {
            const type = getNamedDataType(style.dataType);
            if (type) {
                return type;
            }
            this.log.warn(162, { id: style.id, dataType: style.dataType });
        }

        return null;
    }

    private addImage(
        rowIndex: number,
        columnIndex: number,
        value: string
    ): { image: ExcelImage; value?: string } | undefined {
        if (!this.config.addImageToCell) {
            return;
        }

        const addedImage = this.config.addImageToCell(rowIndex, this.columnsToExport[columnIndex], value);

        if (!addedImage) {
            return;
        }

        // Read properties explicitly: an image or its position can have prototype getters.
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
        } = addedImage.image;
        this.images.push({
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
                column: position?.column || columnIndex + 1,
                offsetX: position?.offsetX,
                offsetY: position?.offsetY,
                rowSpan: position?.rowSpan,
                colSpan: position?.colSpan,
            },
        });

        return addedImage;
    }

    private createCell(
        styleId: string | null | undefined,
        type: ExcelOOXMLDataType,
        value: string,
        valueFormatted?: string | null,
        note?: ExcelNote
    ): WorksheetCell {
        const actualStyle: ExcelStyle | null = this.getStyleById(styleId);
        if (!actualStyle?.dataType && type === 's' && valueFormatted != null) {
            value = valueFormatted;
        }
        const processedType = this.getTypeFromStyle(actualStyle, value) || type;

        const { type: processedCellType, value: processedValue, escaped } = this.getCellValue(processedType, value);
        styleId = actualStyle ? styleId : undefined;
        if (escaped) {
            styleId = styleId == null ? this.quotePrefixStyleId : this.getStyleId([styleId, this.quotePrefixStyleId]);
        }

        return {
            styleId: styleId || undefined,
            data: {
                type: processedCellType,
                value: processedValue,
            },
            note: note?.text ? note : undefined,
        };
    }

    private createMergedCell(
        styleId: string | null,
        type: ExcelOOXMLDataType,
        value: string,
        numOfCells: number,
        note?: ExcelNote
    ): WorksheetCell {
        const actualStyle = this.getStyleById(styleId);
        const valueToUse = value ?? '';
        const processedType = this.getTypeFromStyle(actualStyle, valueToUse) || type;
        const { type: processedCellType, value: processedValue } = this.getCellValue(processedType, valueToUse);

        return {
            styleId: actualStyle ? styleId! : undefined,
            data: {
                type: processedCellType,
                value: processedValue,
            },
            mergeAcross: numOfCells,
            note: note?.text ? note : undefined,
        };
    }

    private resolveBodyCellNote(params: {
        accumulatedRowIndex: number;
        column: AgColumn;
        node: RowNode;
    }): ExcelNote | undefined {
        const { processNoteCallback, suppressGridNotesExport } = this.config;
        const shouldAutoExportGridNotes = !suppressGridNotesExport && !!this.notesSvc?.hasDataSource();
        const shouldFetchGridNote = !!this.notesSvc && (shouldAutoExportGridNotes || !!processNoteCallback);

        const gridNote = shouldFetchGridNote
            ? this.notesSvc?.getNote({ rowNode: params.node, column: params.column, location: 'cell' })
            : undefined;

        let excelNote: ExcelNote | undefined;
        if (shouldAutoExportGridNotes && gridNote?.text != null && gridNote.text !== '') {
            excelNote = { text: gridNote.text, author: gridNote.author };
        }

        if (!processNoteCallback) {
            return excelNote;
        }

        const callbackResult = processNoteCallback(this.getCellNoteExportParams(params, gridNote, excelNote));

        if (callbackResult === undefined) {
            return excelNote;
        }

        if (callbackResult?.text == null || callbackResult.text === '') {
            return undefined;
        }

        return { text: callbackResult.text, author: callbackResult.author };
    }

    private getCellNoteExportParams(
        params: {
            accumulatedRowIndex: number;
            column: AgColumn;
            node: RowNode;
        },
        gridNote: Note | undefined,
        excelNote: ExcelNote | undefined
    ): ProcessNoteForExportParams {
        const { column, node, accumulatedRowIndex } = params;
        const valueSvc = this.valueSvc;
        const valueFrom = this.valueFrom;
        const value = valueSvc.getDisplayValue(column, node, valueFrom, this.transformValues);

        return _addGridCommonParams(this.gos, {
            accumulatedRowIndex,
            column,
            node,
            value,
            type: 'excel',
            parseValue: (valueToParse: string) =>
                valueSvc.parseValue(column, node, valueToParse, valueSvc.getValue(column, node, valueFrom)),
            formatValue: (valueToFormat: any) =>
                (this.transformValues ? valueSvc.formatTransformedValue(column, node, valueToFormat) : undefined) ??
                valueSvc.formatValue(column, node, valueToFormat) ??
                valueToFormat,
            gridNote,
            excelNote,
        });
    }

    private getCellValue(
        type: ExcelOOXMLDataType,
        value: string | null
    ): {
        type: ExcelOOXMLDataType;
        value: string | null;
        escaped?: boolean;
    } {
        let escaped = false;

        if (value == null || value === '' || type === 'empty') {
            return { type: 'empty', value: null, escaped: false };
        }

        if (type === 's') {
            value = String(value);

            if (value[0] === "'") {
                escaped = true;
                value = value.slice(1);

                if (value === '') {
                    return { type: 'empty', value: null, escaped: false };
                }
            }
        } else if (type === 'f') {
            const formula = String(value);
            value = this.addXlfnPrefix(formula.startsWith('=') ? formula.slice(1) : formula);
        } else if (type === 'b') {
            const booleanValue = String(value).toLowerCase();
            if (booleanValue === 'true') {
                value = '1';
            } else if (booleanValue === 'false') {
                value = '0';
            }
        } else if (type === 'n') {
            const numberValue = Number(value);

            if (Number.isNaN(numberValue)) {
                return { type: 'empty', value: null, escaped: false };
            } else {
                value = numberValue.toString();
            }
        }

        return { type, value, escaped };
    }

    private addXlfnPrefix(value: string): string {
        if (!value || !/CONCAT\s*\(/i.test(value)) {
            return value;
        }

        let quote = '';
        let brackets = 0;
        let escaped = -1;
        const tokens = /['"[\]]|(?<![A-Z0-9._])CONCAT(?=\s*\()/gi;
        return value.replace(tokens, (token, offset: number) => {
            if (offset === escaped) {
                return token;
            }
            if (quote) {
                if (token === quote) {
                    quote = '';
                }
            } else if (token === '[') {
                brackets++;
            } else if (brackets) {
                // Inside a structured reference, an apostrophe escapes the next character.
                if (token === "'") {
                    escaped = offset + 1;
                } else if (token === ']') {
                    brackets--;
                }
            } else if (token === '"' || token === "'") {
                quote = token;
            } else if (token !== ']') {
                return '_xlfn.' + token;
            }
            return token;
        });
    }

    private getUniqueStyleId(prefix: string): string {
        let id = prefix;
        let suffix = 0;
        while (this.stylesByIds[id] != null) {
            id = `${prefix}_${++suffix}`;
        }
        return id;
    }

    private getStyleId(styleIds?: string[] | null): string | null {
        if (!styleIds?.length) {
            return null;
        }

        let firstStyleId: string | null = null;
        let filteredStyleIds: string[] | undefined;
        const stylesByIds = this.stylesByIds;
        for (let i = 0, len = styleIds.length; i < len; ++i) {
            const styleId = styleIds[i];
            if (stylesByIds[styleId] == null) {
                continue;
            }
            if (firstStyleId === null) {
                firstStyleId = styleId;
            } else {
                filteredStyleIds ??= [firstStyleId];
                filteredStyleIds.push(styleId);
            }
        }
        if (!filteredStyleIds) {
            return firstStyleId;
        }

        const key = JSON.stringify(filteredStyleIds);
        return this.mixedStyleIds.get(key) ?? this.addNewMixedStyle(filteredStyleIds, key);
    }

    private addNewMixedStyle(styleIds: string[], key: string): string {
        let excelId: string;
        do {
            excelId = `mixedStyle${++this.mixedStyleCounter}`;
        } while (this.stylesByIds[excelId] != null);
        const resultantStyle: ExcelStyle = {} as ExcelStyle;

        for (const styleId of styleIds) {
            const excelStyle = this.stylesByIds[styleId];
            if (excelStyle) {
                _mergeDeep(resultantStyle, excelStyle, true, true);
            }
        }

        resultantStyle.id = excelId;
        this.mixedStyleIds.set(key, excelId);
        this.excelStyles.push(resultantStyle);
        this.stylesByIds[excelId] = resultantStyle;
        return excelId;
    }

    private isFormula(value: string | null) {
        if (!this.config.autoConvertFormulas || value == null) {
            return false;
        }
        return _isExpressionString(String(value));
    }

    private isNumerical(value: any): boolean {
        if (typeof value === 'bigint') {
            return false;
        }
        return Number.isFinite(Number(value)) && value !== '' && !Number.isNaN(Number.parseFloat(value));
    }

    private getStyleById(styleId?: string | null): ExcelStyle | null {
        if (styleId == null) {
            return null;
        }
        return this.stylesByIds[styleId] || null;
    }
}
