import { _last } from 'ag-stack';

import type {
    AgColumn,
    ExcelExportParams,
    ExcelImage,
    ExcelNote,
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
} from 'ag-grid-community';

import { WorkbookError } from '../../core/workbookError';
import type { WorksheetCell, WorksheetRow } from '../../core/workbookTypes';
import type { ExcelCellInput } from '../adapters/excelCellAdapter';
import { ExcelCellAdapter } from '../adapters/excelCellAdapter';
import { excelImageAdapter } from '../adapters/excelImageAdapter';
import type { GridStyleAdapter } from '../adapters/excelStyleAdapter';
import type { GridExportColumn, GridWorksheetConfig, PreparedExcelWorksheet } from '../adapters/excelWorksheetAdapter';
import { excelColumnAdapter, excelWorksheetAdapter } from '../adapters/excelWorksheetAdapter';
import { ExcelSheetStyles } from '../adapters/utils/excelSheetStyles';
import type { ExcelSession } from '../gridAdapterTypes';

const MAX_EXCEL_COLUMNS = 16384;

function getHeightFromProperty(rowIndex: number, height: ExcelExportParams['rowHeight']): number | undefined {
    if (!height) {
        return;
    }
    return typeof height === 'number' ? height : height({ rowIndex });
}

interface VerticallySpannedHeaderStyle {
    styleId: string | undefined;
    remainingRows: number;
}

export interface ExcelGridSessionConfig extends GridWorksheetConfig, GridSerializingParams {
    formulaSvc?: IFormulaService;
    notesSvc?: INotesService;
    baseExcelStyles: ExcelStyle[];
    styleAdapter: GridStyleAdapter;
}

export class ExcelSerializingSession
    extends BaseGridSerializingSession<ExcelRow[]>
    implements ExcelSession<AgColumn[], PreparedExcelWorksheet>
{
    public override readonly useGridHeaderLayout: boolean = true;
    private readonly sheetStyles: ExcelSheetStyles;
    private readonly cellAdapter: ExcelCellAdapter;
    private state: 'new' | 'collecting' | 'finished' = 'new';
    private readonly rows: WorksheetRow[] = [];
    private readonly images: ExcelImage[] = [];
    private customColumnCount = 0;
    private readonly verticallySpannedHeaderStyles = new Map<number, VerticallySpannedHeaderStyle>();
    private cols: GridExportColumn[];
    private columnsToExport: AgColumn[];
    private frozenRowCount: number = 0;
    private emittedHeaderRowCount: number = 0;
    private skipFrozenRows = false;
    private frozenColumnCount: number = 0;

    constructor(
        private readonly config: ExcelGridSessionConfig,
        private readonly registerSheet: (sheet: PreparedExcelWorksheet) => string
    ) {
        super(config);
        this.cellAdapter = new ExcelCellAdapter(config);
        this.sheetStyles = new ExcelSheetStyles(config.baseExcelStyles);
    }

    public addCustomContent(customContent: ExcelRow[]): void {
        this.assertCollecting();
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

                    const styleId = this.sheetStyles.getStyleId(excelStyles);
                    const value = (image ? image.value : cell.data?.value) ?? '';
                    return this.createCell(
                        {
                            source: 'custom',
                            value,
                            declaredType: cell.data?.type,
                            style: this.sheetStyles.getStyleById(styleId),
                        },
                        cell.note,
                        mergeAcross || undefined
                    );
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
        this.assertCollecting();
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
                    const styleIds = this.config.styleAdapter.adapt({
                        rowType: 'HEADER',
                        column,
                    });
                    const styleId = this.sheetStyles.getHeaderStyleId(styleIds, rowSpan);
                    currentCells.push({
                        ...this.createCell({
                            source: 'grid',
                            type: 's',
                            value: header,
                            style: this.sheetStyles.getStyleById(styleId),
                        }),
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
                const styleIds: string[] = this.config.styleAdapter.adapt({
                    rowType: 'HEADER_GROUPING',
                    columnGroup,
                });
                currentCells.push({
                    ...this.createCell(
                        {
                            source: 'grid',
                            type: 's',
                            value: header,
                            style: this.sheetStyles.getStyleById(this.sheetStyles.getStyleId(styleIds)),
                        },
                        undefined,
                        columnSpan - 1
                    ),
                    collapsibleRanges: cell.collapsibleGroupRanges,
                });
            },
        };
    }

    public onNewBodyRow(node?: RowNode): RowAccumulator {
        this.assertCollecting();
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

        const cells: WorksheetCell[] = [];
        const rowIndex = this.rows.length + 1;
        this.rows.push({ cells, height: getHeightFromProperty(rowIndex, rowHeight) });

        if (node) {
            this.addRowOutlineIfNecessary(node);
        }

        return { onColumn: this.onNewBodyColumn(rowIndex, cells) };
    }

    public override prepare(columnsToExport: AgColumn[]): void {
        if (this.state !== 'new') {
            throw new WorkbookError('state', this.state);
        }
        this.state = 'collecting';
        super.prepare(columnsToExport);
        this.columnsToExport = [...columnsToExport];
        this.cols = columnsToExport.map((column, index) =>
            excelColumnAdapter.adapt({
                column,
                index,
                displayName: this.extractHeaderValue(column),
                columnWidth: this.config.columnWidth,
            })
        );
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

    public parse(): string {
        return this.registerSheet(this.finish());
    }

    private assertCollecting(): void {
        if (this.state !== 'collecting') {
            throw new WorkbookError('state', this.state);
        }
    }

    public finish(): PreparedExcelWorksheet {
        this.assertCollecting();
        // Mark the rows as consumed before invoking any remaining user callbacks.
        this.state = 'finished';
        // Custom content can extend beyond the exported Grid columns.
        while (this.cols.length < this.customColumnCount) {
            this.cols.push(
                excelColumnAdapter.adapt({
                    column: null,
                    index: this.cols.length,
                    displayName: '',
                    columnWidth: this.config.columnWidth,
                })
            );
        }
        return excelWorksheetAdapter.adapt({
            config: this.config,
            columns: this.cols,
            columnsToExport: this.columnsToExport,
            rows: this.rows,
            images: this.images,
            styles: this.sheetStyles.styles,
            headerRowCount: this.emittedHeaderRowCount,
            frozenColumnCount: this.frozenColumnCount,
            frozenRowCount: this.frozenRowCount,
        });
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
            const styleIds: string[] = this.config.styleAdapter.adapt({
                rowType: 'BODY',
                rowIndex,
                value: rawValueForCell,
                column,
                node,
            });
            const excelStyleId: string | null = this.sheetStyles.getStyleId(styleIds);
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

            const style = this.sheetStyles.getStyleById(excelStyleId);
            if (addedImage) {
                currentCells.push(
                    this.createCell(
                        {
                            source: 'grid',
                            style,
                            rawValue: addedImage.value,
                            value: addedImage.value ?? '',
                        },
                        note
                    )
                );
                return;
            }

            const merged = colSpan > 1;
            if (merged) {
                skipCols = colSpan - 1;
            }
            const isFormula =
                !merged &&
                !showValuesAsText &&
                column.allowFormula &&
                this.config.formulaSvc?.isFormula(valueForCellString);
            let value = valueForCellString;
            if (isFormula) {
                value = this.config.formulaSvc?.updateFormulaByOffset({
                    value: valueForCellString,
                    rowDelta: rowIndex - (node.formulaRowIndex! + 1),
                    useRefFormat: false,
                });
            } else if (showValuesAsText) {
                // A style's dataType can otherwise bypass the formatted value.
                value = valueFormatted ?? valueForCellString;
            }

            currentCells.push(
                this.createCell(
                    {
                        source: 'grid',
                        style,
                        value: merged ? (value ?? '') : value,
                        rawValue: rawValueForCell,
                        type: isFormula ? 'f' : showValuesAsText ? 's' : undefined,
                        valueFormatted: merged ? undefined : valueFormatted,
                    },
                    note,
                    merged ? colSpan - 1 : undefined
                )
            );
        };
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

        this.images.push(excelImageAdapter.adapt({ image: addedImage.image, rowIndex, columnIndex: columnIndex + 1 }));
        return addedImage;
    }

    private createCell(input: ExcelCellInput, note?: ExcelNote, mergeAcross?: number): WorksheetCell {
        const { type, value, escaped } = this.cellAdapter.adapt(input);
        const styleId = input.style?.id;
        const cell: WorksheetCell = {
            styleId: styleId || undefined,
            data: { type, value },
            note: note?.text ? note : undefined,
        };
        if (mergeAcross != null) {
            cell.mergeAcross = mergeAcross;
        } else if (escaped) {
            cell.styleId = this.sheetStyles.withQuotePrefix(styleId) ?? undefined;
        }
        return cell;
    }

    private resolveBodyCellNote(params: {
        accumulatedRowIndex: number;
        column: AgColumn;
        node: RowNode;
    }): ExcelNote | undefined {
        const { processNoteCallback, suppressGridNotesExport } = this.config;
        const shouldAutoExportGridNotes = !suppressGridNotesExport && !!this.config.notesSvc?.hasDataSource();
        const shouldFetchGridNote = !!this.config.notesSvc && (shouldAutoExportGridNotes || !!processNoteCallback);

        const gridNote = shouldFetchGridNote
            ? this.config.notesSvc?.getNote({ rowNode: params.node, column: params.column, location: 'cell' })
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
}
