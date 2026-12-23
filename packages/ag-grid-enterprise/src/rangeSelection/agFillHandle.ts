import { _addManagedElementListeners, _last, _toStringOrNull } from 'ag-stack';

import type {
    AgColumn,
    CellCtrl,
    CellPosition,
    CellRange,
    ElementParams,
    FillOperationParams,
    FillOperationResult,
    RowNode,
    RowPosition,
} from 'ag-grid-community';
import {
    _addGridCommonParams,
    _getFillHandle,
    _getLastRow,
    _getNormalisedMousePosition,
    _getRowAbove,
    _getRowBelow,
    _getRowNode,
    _isFiniteNumber,
    _isRowBefore,
    _isSameRow,
    _stopPropagationForAgGrid,
    isRowNumberCol,
} from 'ag-grid-community';

import { AbstractSelectionHandle, SelectionHandleType } from './abstractSelectionHandle';
import { getDateFillValue } from './dateFillSeries';
import type { OverlayRect } from './rangeRowOverlays';
import type { RangeService } from './rangeService';
import { findLineByLeastSquares } from './utils';

interface FillValues {
    position: CellPosition;
    value: any;
}

interface ValueContext {
    value: any;
    column: AgColumn;
    rowNode: RowNode;
}

/**
 * Row offset to apply to a formula being filled into `rowNode`.
 *
 * Formula refs are shifted in formula-row space (`RowNode.formulaRowIndex`) while the fill walks
 * displayed rows, and a filter makes those two spaces diverge, so measure the gap between the
 * target rows rather than counting one step per filled cell. A row outside formula-row space (a
 * pinned clone) has no index, and there a single step is the best available guess.
 */
function getFormulaRowDelta(
    direction: 'up' | 'down' | 'left' | 'right',
    rowNode: RowNode,
    previousRowNode?: RowNode
): number {
    const singleStep = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
    if (singleStep === 0) {
        return 0;
    }

    const from = previousRowNode?.formulaRowIndex;
    const to = rowNode.formulaRowIndex;
    if (from == null || to == null) {
        return singleStep;
    }

    return to - from;
}

const fillOperationResultType = Symbol('fillOperationResultType');
type FillOperationDecision =
    | { readonly [fillOperationResultType]: 'value'; readonly value: any }
    | { readonly [fillOperationResultType]: 'skip' | 'default' };

const skipCellResult: FillOperationDecision = { [fillOperationResultType]: 'skip' };
const useDefaultResult: FillOperationDecision = { [fillOperationResultType]: 'default' };

function useFillValue(value: any): FillOperationResult {
    return { [fillOperationResultType]: 'value', value } as unknown as FillOperationResult;
}

function skipFillCell(): FillOperationResult {
    return skipCellResult as unknown as FillOperationResult;
}

function useDefaultFill(): FillOperationResult {
    return useDefaultResult as unknown as FillOperationResult;
}

function getFillOperationDecision(value: any): FillOperationDecision | undefined {
    return value != null && typeof value === 'object' && fillOperationResultType in value
        ? (value as FillOperationDecision)
        : undefined;
}

type FillDirection = 'x' | 'y';
const FillHandleElement: ElementParams = {
    tag: 'div',
    cls: 'ag-fill-handle',
};
export class AgFillHandle extends AbstractSelectionHandle {
    private initialPosition: CellPosition | undefined;
    private initialXY: { x: number; y: number } | null;
    private lastCellMarked: CellPosition | undefined;
    private hasMarkedPath = false;
    private readonly cellValues: FillValues[][] = [];

    private dragAxis?: FillDirection;
    private isUp: boolean = false;
    private isLeft: boolean = false;
    private isReduce: boolean = false;

    protected type = SelectionHandleType.FILL;

    constructor() {
        super(FillHandleElement);
    }

    public override postConstruct(): void {
        super.postConstruct();

        _addManagedElementListeners(this, this.getGui(), {
            dblclick: this.onDblClick.bind(this),
        });
    }

    private onDblClick(e: MouseEvent) {
        // Stop propagation here, we don't want other services (e.g. editing) reacting to this event
        _stopPropagationForAgGrid(e);

        const { cellRange: initialRange, rangeStartRow, beans } = this;
        const { rangeSvc, visibleCols } = beans;
        const lastRow = _getLastRow(beans);

        if (!lastRow) {
            return;
        }

        const fillHandleDirection = this.getFillHandleDirection();
        this.dragAxis = fillHandleDirection === 'xy' ? 'y' : fillHandleDirection;

        const finalRange = rangeSvc?.createCellRangeFromCellRangeParams({
            rowStartIndex: rangeStartRow.rowIndex,
            rowStartPinned: rangeStartRow.rowPinned,
            columnStart: initialRange.columns[0],
            rowEndIndex: this.dragAxis === 'x' ? (initialRange.endRow?.rowIndex ?? null) : lastRow.rowIndex,
            rowEndPinned: this.dragAxis === 'x' ? initialRange.endRow?.rowPinned : lastRow.rowPinned,
            columnEnd: this.dragAxis === 'x' ? _last(visibleCols.allCols) : _last(initialRange.columns),
        });

        this.isUp = false;
        this.isLeft = false;

        if (finalRange) {
            this.performFill({
                event: e,
                initialRange,
                finalRange,
            });
        }
        this.dragAxis = undefined;
    }

    protected override updateValuesOnMove(e: MouseEvent) {
        super.updateValuesOnMove(e);

        this.initialXY ??= _getNormalisedMousePosition(this.beans, e);

        const { x, y } = this.initialXY;
        const { x: newX, y: newY } = _getNormalisedMousePosition(this.beans, e);
        const diffX = Math.abs(x - newX);
        const diffY = Math.abs(y - newY);
        const allowedDirection = this.getFillHandleDirection();
        let direction: FillDirection;

        if (allowedDirection === 'xy') {
            direction = diffX > diffY ? 'x' : 'y';
        } else {
            direction = allowedDirection;
        }

        if (direction !== this.dragAxis) {
            this.dragAxis = direction;
            this.changedCalculatedValues = true;
        }
    }

    protected override shouldSkipCell(cell: CellPosition): boolean {
        return isRowNumberCol(cell.column);
    }

    protected onDrag(_: MouseEvent) {
        if (!this.initialPosition) {
            const cellCtrl = this.cellCtrl;
            if (!cellCtrl) {
                return;
            }

            this.initialPosition = cellCtrl.cellPosition;
        }

        const lastCellHovered = this.getLastCellHovered();

        if (lastCellHovered) {
            this.markPathFrom(this.initialPosition, lastCellHovered);
        }
    }

    protected onDragEnd(e: MouseEvent) {
        this.initialXY = null;
        if (!this.hasMarkedPath) {
            return;
        }

        const isX = this.dragAxis === 'x';
        const {
            cellRange: initialRange,
            rangeStartRow,
            rangeEndRow,
            beans: { rangeSvc },
        } = this;
        const colLen = initialRange.columns.length;

        let finalRange: CellRange | undefined;

        if (!this.isUp && !this.isLeft) {
            finalRange = rangeSvc!.createCellRangeFromCellRangeParams({
                rowStartIndex: rangeStartRow.rowIndex,
                rowStartPinned: rangeStartRow.rowPinned,
                columnStart: initialRange.columns[0],
                rowEndIndex: isX ? rangeEndRow.rowIndex : this.lastCellMarked!.rowIndex,
                rowEndPinned: isX ? rangeEndRow.rowPinned : this.lastCellMarked!.rowPinned,
                columnEnd: isX ? this.lastCellMarked!.column : initialRange.columns[colLen - 1],
            });
        } else {
            const startRow = isX ? rangeStartRow : this.lastCellMarked;

            finalRange = rangeSvc!.createCellRangeFromCellRangeParams({
                rowStartIndex: startRow!.rowIndex,
                rowStartPinned: startRow!.rowPinned,
                columnStart: isX ? this.lastCellMarked!.column : initialRange.columns[0],
                rowEndIndex: rangeEndRow.rowIndex,
                rowEndPinned: rangeEndRow.rowPinned,
                columnEnd: initialRange.columns[colLen - 1],
            });
        }

        if (finalRange) {
            // raising fill events for undo / redo
            this.performFill({
                event: e,
                initialRange,
                finalRange,
                shouldUpdateRange: true,
            });
        }
    }

    protected onDragCancel(): void {
        this.initialXY = null;
        if (!this.hasMarkedPath) {
            return;
        }

        this.clearMarkedPath();
    }

    private performFill({
        event,
        initialRange,
        finalRange,
        shouldUpdateRange,
    }: {
        event: MouseEvent;
        initialRange: CellRange;
        finalRange: CellRange;
        shouldUpdateRange?: boolean;
    }): void {
        const { eventSvc, rangeSvc } = this.beans;

        eventSvc.dispatchEvent({ type: 'fillStart' });

        this.handleValueChanged(initialRange, finalRange, event);

        if (shouldUpdateRange) {
            rangeSvc!.setCellRanges([finalRange]);
        }

        eventSvc.dispatchEvent({
            type: 'fillEnd',
            initialRange,
            finalRange,
        });
    }

    private getFillHandleDirection(): 'x' | 'y' | 'xy' {
        const direction = _getFillHandle(this.gos)?.direction;

        if (!direction) {
            return 'xy';
        }

        if (direction !== 'x' && direction !== 'y' && direction !== 'xy') {
            this.beans.log.warn(177);
            return 'xy';
        }

        return direction;
    }

    private handleValueChanged(initialRange: CellRange, finalRange: CellRange, e: MouseEvent) {
        const { beans } = this;
        const { rangeSvc, gos, valueSvc } = beans;
        const initialRangeEndRow = rangeSvc!.getRangeEndRow(initialRange);
        const initialRangeStartRow = rangeSvc!.getRangeStartRow(initialRange);
        const finalRangeEndRow = rangeSvc!.getRangeEndRow(finalRange);
        const finalRangeStartRow = rangeSvc!.getRangeStartRow(finalRange);
        const isVertical = this.dragAxis === 'y';

        // if the range is being reduced in size, all we need to do is
        // clear the cells that are no longer part of the range
        if (this.isReduce && !_getFillHandle(gos)?.suppressClearOnFillReduction) {
            const columns = (
                isVertical
                    ? initialRange.columns
                    : initialRange.columns.filter((col) => finalRange.columns.indexOf(col) < 0)
            ) as AgColumn[];

            const startRow = isVertical ? _getRowBelow(beans, finalRangeEndRow) : finalRangeStartRow;

            if (startRow) {
                this.clearCellsInRange(startRow, initialRangeEndRow, columns);
            }
            return;
        }

        const values: ValueContext[] = [];
        const initialValues: any[] = [];
        const initialNonAggregatedValues: any[] = [];
        const initialFormattedValues: any[] = [];

        let withinInitialRange = true;
        let idx = 0;
        // The row of the last value pushed to `values` - formula row offsets are measured between
        // target rows, not counted per filled cell.
        let previousRowNode: RowNode | undefined;

        const resetValues = () => {
            values.length = 0;
            initialValues.length = 0;
            initialNonAggregatedValues.length = 0;
            initialFormattedValues.length = 0;
            idx = 0;
            previousRowNode = undefined;
        };

        const iterateAcrossCells = (column?: AgColumn, columns?: AgColumn[]) => {
            let currentRow: RowPosition | undefined | null = this.isUp ? initialRangeEndRow : initialRangeStartRow;
            let finished = false;

            if (isVertical) {
                withinInitialRange = true;
                resetValues();
            }

            while (!finished && currentRow) {
                const rowNode = _getRowNode(beans, currentRow);
                if (!rowNode) {
                    break;
                }

                if (isVertical && column) {
                    fillValues(
                        values,
                        column,
                        rowNode,
                        () => !_isSameRow(currentRow!, this.isUp ? initialRangeStartRow : initialRangeEndRow)
                    );
                } else if (columns) {
                    withinInitialRange = true;
                    resetValues();
                    for (const col of columns) {
                        fillValues(
                            values,
                            col,
                            rowNode,
                            () => col !== (this.isLeft ? initialRange.columns[0] : _last(initialRange.columns))
                        );
                    }
                }

                finished = _isSameRow(currentRow, this.isUp ? finalRangeStartRow : finalRangeEndRow);

                currentRow = this.isUp ? _getRowAbove(this.beans, currentRow) : _getRowBelow(beans, currentRow);
            }
        };

        const fillValues = (
            currentValues: ValueContext[],
            col: AgColumn,
            rowNode: RowNode,
            updateInitialSet: () => boolean
        ) => {
            let currentValue: any;
            let skipValue: boolean = false;
            // ValueContext entries feed the cyclic source lookup in processValues, so a filled
            // cell must record the cell its value originated from, not the cell being written.
            let valueSourceCol: AgColumn = col;
            let valueSourceRowNode: RowNode = rowNode;

            if (withinInitialRange) {
                currentValue = valueSvc.getValue(col, rowNode, 'edit');
                initialValues.push(currentValue);
                initialNonAggregatedValues.push(valueSvc.getValue(col, rowNode, 'edit', true));
                initialFormattedValues.push(
                    valueSvc.getValueForDisplay({ column: col, node: rowNode, from: 'edit' }).valueFormatted
                );
                withinInitialRange = updateInitialSet();
            } else {
                const {
                    value,
                    fromUserFunction,
                    typedValue,
                    sourceCol,
                    sourceRowNode,
                    includeUnchangedValue,
                    skipCell,
                } = this.processValues({
                    event: e,
                    values: currentValues,
                    initialValues,
                    initialNonAggregatedValues,
                    initialFormattedValues,
                    col,
                    rowNode,
                    previousRowNode,
                    idx: idx++,
                });

                valueSourceCol = sourceCol ?? col;
                valueSourceRowNode = sourceRowNode ?? rowNode;

                currentValue = value;
                skipValue = skipCell ?? false;
                if (!skipValue && col.isCellEditable(rowNode)) {
                    const cellValue = valueSvc.getValue(col, rowNode, 'edit');

                    const dateToCopy =
                        sourceCol && !fromUserFunction && !typedValue
                            ? this.getDateToCopy(col, sourceCol, sourceRowNode!)
                            : undefined;
                    if (dateToCopy) {
                        currentValue = dateToCopy;
                    } else if (!fromUserFunction && !typedValue) {
                        if (sourceCol) {
                            const sourceColDef = sourceCol.colDef;
                            if (sourceColDef.useValueFormatterForExport !== false && sourceColDef.valueFormatter) {
                                const formattedValue = valueSvc.getValueForDisplay({
                                    column: sourceCol,
                                    node: sourceRowNode!,
                                    includeValueFormatted: true,
                                    from: 'edit',
                                }).valueFormatted;

                                if (formattedValue != null) {
                                    currentValue = formattedValue;
                                }
                            }
                        }
                        if (col.colDef.useValueParserForImport !== false) {
                            currentValue = valueSvc.parseValue(
                                col,
                                rowNode,
                                // if no sourceCol, then currentValue is a number
                                sourceCol ? currentValue : _toStringOrNull(currentValue),
                                cellValue
                            );
                        }
                    }
                    const isUnchangedUserValue = fromUserFunction && cellValue === currentValue;
                    if (isUnchangedUserValue) {
                        skipValue = !includeUnchangedValue;
                    } else {
                        rowNode.setDataValue(col, currentValue, 'rangeSvc');
                    }
                }
            }

            if (!skipValue) {
                // Tracks the row of the value the next formula shift is measured from, so the base
                // formula and the row gap stay in the same frame when a cell is skipped.
                previousRowNode = rowNode;
                currentValues.push({
                    value: currentValue,
                    column: valueSourceCol,
                    rowNode: valueSourceRowNode,
                });
            }
        };

        const { changeDetectionSvc, editSvc } = this.beans;
        editSvc?.beginBulkWrite();
        try {
            changeDetectionSvc?.beginDeferred();
            if (isVertical) {
                initialRange.columns.forEach((col: AgColumn) => {
                    iterateAcrossCells(col);
                });
            } else {
                const columns = (this.isLeft ? [...finalRange.columns].reverse() : finalRange.columns) as AgColumn[];
                iterateAcrossCells(undefined, columns);
            }
            // Stop the editor inside the deferred block so the commit (if any) is included
            // in the same doAggregate pass as the fill writes.
            editSvc?.stopEditing(undefined, { source: 'fillHandle' });
        } finally {
            changeDetectionSvc?.endDeferred();
            editSvc?.endBulkWrite();
        }
    }

    /** A copy of the source `Date` for a `date`/`dateTime` target, which the formatter round trip would truncate. */
    private getDateToCopy(col: AgColumn, sourceCol: AgColumn, sourceRowNode: RowNode): Date | undefined {
        const { dataTypeSvc, valueSvc } = this.beans;
        const baseDataType = dataTypeSvc?.getBaseDataType(col);
        if (baseDataType !== 'date' && baseDataType !== 'dateTime') {
            return undefined;
        }
        // `values` holds converted values; the source cell keeps the original.
        const sourceValue = valueSvc.getValue(sourceCol, sourceRowNode, 'edit');
        return sourceValue instanceof Date && !Number.isNaN(sourceValue.getTime()) ? new Date(sourceValue) : undefined;
    }

    private clearCellsInRange(startRow: RowPosition, endRow: RowPosition, columns: AgColumn[]) {
        const cellRange: CellRange = {
            startRow,
            endRow,
            columns,
            startColumn: columns[0],
        };
        this.beans.rangeSvc!.clearCellRangeCellValues({ cellRanges: [cellRange], restoreSourceInBatch: true });
    }

    private processValues(params: {
        event: MouseEvent;
        values: ValueContext[];
        initialValues: any[];
        initialNonAggregatedValues: any[];
        initialFormattedValues: any[];
        col: AgColumn;
        rowNode: RowNode;
        previousRowNode?: RowNode;
        idx: number;
    }): {
        value: any;
        fromUserFunction: boolean;
        /** The value already has the column's type, so it is written without the format/parse round trip. */
        typedValue?: boolean;
        sourceCol?: AgColumn;
        sourceRowNode?: RowNode;
        includeUnchangedValue?: boolean;
        skipCell?: boolean;
    } {
        const { formula, valueSvc, dataTypeSvc } = this.beans;
        const {
            event,
            values,
            initialValues,
            initialNonAggregatedValues,
            initialFormattedValues,
            col,
            rowNode,
            previousRowNode,
            idx,
        } = params;

        const userFillOperation = _getFillHandle(this.gos)?.setFillValue;
        const isVertical = this.dragAxis === 'y';
        let direction: 'up' | 'down' | 'left' | 'right';

        if (isVertical) {
            direction = this.isUp ? 'up' : 'down';
        } else {
            direction = this.isLeft ? 'left' : 'right';
        }

        if (userFillOperation) {
            const currentCellValue = valueSvc.getValue(col, rowNode, 'edit');
            const callbackParams = _addGridCommonParams<FillOperationParams>(this.gos, {
                event,
                values: values.map(({ value }) => value),
                initialValues,
                initialNonAggregatedValues,
                initialFormattedValues,
                currentIndex: idx,
                currentCellValue,
                direction,
                column: col,
                rowNode: rowNode,
                useValue: useFillValue,
                skipCell: skipFillCell,
                useDefault: useDefaultFill,
            });
            const userResult = userFillOperation(callbackParams);
            const decision = getFillOperationDecision(userResult);

            if (decision) {
                const decisionType = decision[fillOperationResultType];
                if (decisionType === 'value') {
                    return { value: decision.value, fromUserFunction: true, includeUnchangedValue: true };
                }

                if (decisionType === 'skip') {
                    return { value: currentCellValue, fromUserFunction: true, skipCell: true };
                }
            } else if (userResult !== false) {
                return { value: userResult, fromUserFunction: true };
            }
        }

        const step = this.isUp || this.isLeft ? -1 : 1;
        const dateValue = getDateFillValue({
            dataTypeSvc,
            column: col,
            values,
            sourceCount: initialValues.length,
            altStep: event.altKey ? step : undefined,
        });
        if (dateValue !== undefined) {
            return { value: dateValue, fromUserFunction: false, typedValue: true };
        }

        const isNumeric = (v: any) =>
            _isFiniteNumber(v) || (typeof v === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(v.trim()));
        const allNumbers = values.every(({ value }) => isNumeric(value));

        // values should be copied in order if the alt key is pressed
        // or if the values contain strings and numbers
        // However, if we only have one initial value selected, and that
        // value is a number and we are also pressing alt, then we should
        // increment or decrement the value by 1 based on direction.
        if (event.altKey || !allNumbers) {
            // Use the last selected value as the candidate for numeric series and formula shifting
            const valueForFunctions = String(_last(values)?.value ?? '');

            // ALT + single numeric source: increment/decrement last value by 1
            if (allNumbers && initialValues.length === 1) {
                const multiplier = this.isUp || this.isLeft ? -1 : 1;
                return {
                    value: Number.parseFloat(valueForFunctions) + 1 * multiplier,
                    fromUserFunction: false,
                };
            }

            // Compute the cyclic source for this target cell (fallback when not using a formula)
            const { value: cyclicValue, column: sourceCol, rowNode: sourceRowNode } = values[idx % values.length];

            let processedValue: any;
            const fromFormula = sourceCol.allowFormula && formula?.isFormula(valueForFunctions);

            if (fromFormula) {
                // Compute the row and column delta based on drag direction
                const rowDelta = getFormulaRowDelta(direction, rowNode, previousRowNode);
                const columnDelta = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
                processedValue = formula!.updateFormulaByOffset({ value: valueForFunctions, rowDelta, columnDelta });
            } else {
                processedValue = cyclicValue;
            }

            return {
                value: processedValue,
                fromUserFunction: false,
                sourceCol: fromFormula ? undefined : sourceCol,
                sourceRowNode,
            };
        }

        return {
            value: _last(findLineByLeastSquares(values.map(({ value }) => Number(value)))),
            fromUserFunction: false,
        };
    }

    protected override clearValues() {
        this.clearMarkedPath();
        this.clearCellValues();

        this.lastCellMarked = undefined;

        super.clearValues();
    }

    private clearMarkedPath() {
        this.setFillPreview(null);
        this.resetPathDirection();
    }

    private resetPathDirection() {
        this.isUp = false;
        this.isLeft = false;
        this.isReduce = false;
    }

    private clearCellValues() {
        this.cellValues.length = 0;
    }

    private markPathFrom(initialPosition: CellPosition, currentPosition: CellPosition) {
        this.resetPathDirection();
        this.clearCellValues();

        if (this.dragAxis === 'y') {
            if (_isSameRow(currentPosition, initialPosition)) {
                this.setFillPreview(null);
                return;
            }

            const isBefore = _isRowBefore(currentPosition, initialPosition);
            const { rangeStartRow, rangeEndRow } = this;

            if (
                isBefore &&
                ((currentPosition.rowPinned == rangeStartRow.rowPinned &&
                    currentPosition.rowIndex >= rangeStartRow.rowIndex) ||
                    (rangeStartRow.rowPinned != rangeEndRow.rowPinned &&
                        currentPosition.rowPinned == rangeEndRow.rowPinned &&
                        currentPosition.rowIndex <= rangeEndRow.rowIndex))
            ) {
                this.reduceVertical(currentPosition);
                this.isReduce = true;
            } else {
                this.extendVertical(currentPosition, isBefore);
                this.isReduce = false;
            }
        } else {
            const initialColumn = initialPosition.column as AgColumn;
            const currentColumn = currentPosition.column as AgColumn;

            if (initialColumn === currentColumn) {
                this.setFillPreview(null);
                return;
            }
            const initialIndex = initialColumn.allColsIndex;
            const currentIndex = currentColumn.allColsIndex;

            if (currentIndex <= initialIndex && currentIndex >= (this.cellRange.columns[0] as AgColumn).allColsIndex) {
                this.reduceHorizontal(currentPosition);
                this.isReduce = true;
            } else {
                this.extendHorizontal(initialPosition, currentPosition, currentIndex < initialIndex);
                this.isReduce = false;
            }
        }
        this.lastCellMarked = currentPosition;
    }

    /** The rows beyond the range up to the hovered row, open on the side that joins the range. */
    private extendVertical(endPosition: CellPosition, isMovingUp: boolean) {
        const { beans, rangeStartRow, rangeEndRow } = this;
        const nearRow = isMovingUp ? _getRowAbove(beans, rangeStartRow) : _getRowBelow(beans, rangeEndRow);
        if (!nearRow) {
            this.setFillPreview(null);
            return;
        }
        this.isUp = isMovingUp;
        this.setFillPreview({
            columns: this.cellRange.columns as AgColumn[],
            startRow: isMovingUp ? endPosition : nearRow,
            endRow: isMovingUp ? nearRow : endPosition,
            top: isMovingUp,
            bottom: !isMovingUp,
            start: true,
            end: true,
        });
    }

    /** A line under the hovered row, the range's new bottom edge. */
    private reduceVertical(endPosition: CellPosition) {
        this.setFillPreview({
            columns: this.cellRange.columns as AgColumn[],
            startRow: endPosition,
            endRow: endPosition,
            top: false,
            bottom: true,
            start: false,
            end: false,
        });
    }

    /** The columns beyond the range up to the hovered column, open on the side that joins the range. */
    private extendHorizontal(initialPosition: CellPosition, endPosition: CellPosition, isMovingLeft: boolean) {
        const allCols = this.beans.visibleCols.allCols;
        const startCol = ((isMovingLeft ? endPosition.column : initialPosition.column) as AgColumn).allColsIndex;
        const endCol = ((isMovingLeft ? this.cellRange.columns[0] : endPosition.column) as AgColumn).allColsIndex;
        const offset = isMovingLeft ? 0 : 1;
        this.isLeft = isMovingLeft;
        this.setFillPreview({
            columns: allCols.slice(startCol + offset, endCol + offset),
            startRow: this.rangeStartRow,
            endRow: this.rangeEndRow,
            top: true,
            bottom: true,
            start: isMovingLeft,
            end: !isMovingLeft,
        });
    }

    /** A line at the end of the hovered column, the range's new end edge. */
    private reduceHorizontal(endPosition: CellPosition) {
        this.setFillPreview({
            columns: [endPosition.column as AgColumn],
            startRow: this.rangeStartRow,
            endRow: this.rangeEndRow,
            top: false,
            bottom: false,
            start: false,
            end: true,
        });
    }

    private setFillPreview(fillPreview: OverlayRect | null): void {
        this.hasMarkedPath = fillPreview !== null;
        (this.beans.rangeSvc as RangeService).rowOverlays.setFillPreview(fillPreview);
    }

    public override refresh(cellCtrl: CellCtrl, cellRange?: CellRange) {
        const cellRangeToUse = cellRange ?? this.beans.rangeSvc!.getCellRanges()[0];
        const isColumnRange = !cellRangeToUse.startRow || !cellRangeToUse.endRow;

        if (isColumnRange) {
            this.destroy();
            return;
        }

        super.refresh(cellCtrl, cellRangeToUse);
    }
}
