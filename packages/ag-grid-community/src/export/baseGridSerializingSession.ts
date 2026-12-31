import type { ColumnModel } from '../columns/columnModel';
import type { ColumnNameService } from '../columns/columnNameService';
import type { DataTypeService } from '../columns/dataTypeService';
import type { AgColumn } from '../entities/agColumn';
import type { AgColumnGroup } from '../entities/agColumnGroup';
import type { RowNode } from '../entities/rowNode';
import type { GridOptionsService } from '../gridOptionsService';
import { _addGridCommonParams, _isFullWidthGroupRow } from '../gridOptionsUtils';
import type {
    ProcessCellForExportParams,
    ProcessGroupHeaderForExportParams,
    ProcessHeaderForExportParams,
    ProcessRowGroupForExportParams,
} from '../interfaces/exportParams';
import type { IRowGroupColsService } from '../interfaces/iColsService';
import type { CellValueResolveFrom } from '../interfaces/iEditService';
import { _isDateAggResult } from '../utils/value';
import type { LogService } from '../validation/logService';
import type { ValueService } from '../valueService/valueService';
import { _getExportDateText } from './exportDate';
import type {
    GridSerializingParams,
    GridSerializingSession,
    HeaderRowAccumulator,
    RowAccumulator,
} from './iGridSerializer';

/** A group's date average as its `Date`, so that it exports as other dates do. */
const unwrapDateAggResult = (value: unknown): unknown => (_isDateAggResult(value) ? value.toDate() : value);

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export abstract class BaseGridSerializingSession<T> implements GridSerializingSession<T> {
    public readonly useGridHeaderLayout: boolean = false;
    public colModel: ColumnModel;
    private readonly colNames: ColumnNameService;
    public rowGroupColsSvc?: IRowGroupColsService;
    public valueSvc: ValueService;
    private readonly dataTypeSvc?: DataTypeService;
    public gos: GridOptionsService;
    public readonly log: LogService;
    private readonly formatCellText?: GridSerializingParams['formatCellText'];
    public processCellCallback?: (params: ProcessCellForExportParams) => string;
    public processHeaderCallback?: (params: ProcessHeaderForExportParams) => string;
    public processGroupHeaderCallback?: (params: ProcessGroupHeaderForExportParams) => string;
    public processRowGroupCallback?: (params: ProcessRowGroupForExportParams) => string;
    public valueFrom: CellValueResolveFrom;
    /** Apply the Show Values As transform on top of the `valueFrom` base. */
    public transformValues: boolean;

    constructor(config: GridSerializingParams) {
        const {
            colModel,
            rowGroupColsSvc,
            colNames,
            valueSvc,
            dataTypeSvc,
            gos,
            log,
            formatCellText,
            processCellCallback,
            processHeaderCallback,
            processGroupHeaderCallback,
            processRowGroupCallback,
            valueFrom,
            transformValues,
        } = config;

        this.colModel = colModel;
        this.rowGroupColsSvc = rowGroupColsSvc;
        this.colNames = colNames;
        this.valueSvc = valueSvc;
        this.dataTypeSvc = dataTypeSvc;
        this.gos = gos;
        this.log = log;
        this.formatCellText = formatCellText;
        this.processCellCallback = processCellCallback;
        this.processHeaderCallback = processHeaderCallback;
        this.processGroupHeaderCallback = processGroupHeaderCallback;
        this.processRowGroupCallback = processRowGroupCallback;
        this.valueFrom = valueFrom || 'data';
        // Exports default to the displayed (Show Values As transformed) value.
        this.transformValues = transformValues ?? true;
    }

    abstract addCustomContent(customContent: T): void;
    abstract onNewHeaderGroupingRow(): HeaderRowAccumulator;
    abstract onNewHeaderRow(): HeaderRowAccumulator;
    abstract onNewBodyRow(node?: RowNode): RowAccumulator;
    abstract parse(): string;

    public isSpanColumnHeader(): boolean {
        return this.useGridHeaderLayout;
    }

    public prepare(_columnsToExport: AgColumn[]): void {}

    public extractHeaderValue(column: AgColumn): string {
        const value = this.getHeaderName(this.processHeaderCallback, column);
        return value ?? '';
    }

    public extractGroupHeaderValue(columnGroup: AgColumnGroup): string {
        const value = this.processGroupHeaderCallback
            ? this.processGroupHeaderCallback(_addGridCommonParams(this.gos, { columnGroup }))
            : this.colNames.getDisplayNameForColumnGroup(columnGroup, 'header');
        return value ?? '';
    }

    public extractRowCellValue(params: {
        column: AgColumn;
        node: RowNode;
        currentColumnIndex: number;
        accumulatedRowIndex: number;
        type: string;
        useRawFormula: boolean;
    }): { value: any; valueFormatted?: string | null } {
        const { column, node, currentColumnIndex, accumulatedRowIndex, type, useRawFormula } = params;
        const isFullWidthGroup = this.isFullWidthGroupCell(node, currentColumnIndex);
        const groupColumn = isFullWidthGroup ? undefined : column; // full width group doesn't have a column
        if (
            this.processRowGroupCallback &&
            (this.gos.get('treeData') || node.group) &&
            (column.isRowGroupDisplayed(node.rowGroupColumn?.colId ?? '') || isFullWidthGroup)
        ) {
            const groupValue: unknown =
                this.processRowGroupCallback(_addGridCommonParams(this.gos, { column, node })) ?? '';
            return {
                value: groupValue,
                valueFormatted: this.formatUnformattedDate(groupValue, null, groupColumn, node),
            };
        }

        const valueSvc = this.valueSvc;
        if (this.processCellCallback) {
            const valueFrom = this.valueFrom;
            const result = unwrapDateAggResult(
                this.processCellCallback(
                    _addGridCommonParams(this.gos, {
                        accumulatedRowIndex,
                        column,
                        node,
                        value: valueSvc.getDisplayValue(column, node, valueFrom, this.transformValues),
                        type,
                        parseValue: (valueToParse: string) =>
                            valueSvc.parseValue(column, node, valueToParse, valueSvc.getValue(column, node, valueFrom)),
                        formatValue: (valueToFormat: any) =>
                            (this.transformValues
                                ? valueSvc.formatTransformedValue(column, node, valueToFormat)
                                : undefined) ??
                            valueSvc.formatValue(column, node, valueToFormat) ??
                            valueToFormat,
                    })
                ) ?? ''
            );
            return {
                value: result,
                valueFormatted: this.formatUnformattedDate(result, null, column, node),
            };
        }

        const isTreeData = this.gos.get('treeData');

        const isGrandTotalRow = node.level === -1 && node.footer;
        const isMultiAutoCol = column.showRowGroup === true && (node.group || isTreeData);
        // when using single auto group column or group row, create arrow separated string of group vals
        if (!isGrandTotalRow && (isFullWidthGroup || isMultiAutoCol)) {
            let concatenatedGroupValue: string = '';
            let pointer: RowNode | null = node;
            while (pointer && pointer.level !== -1) {
                const { value, valueFormatted } = this.getExportValue(groupColumn, pointer);
                const text = valueFormatted ?? value;
                concatenatedGroupValue = ` -> ${text ?? ''}${concatenatedGroupValue}`;
                pointer = pointer.parent;
            }

            return {
                value: concatenatedGroupValue, // don't return the unformatted value; as if the grid detects number it'll not use the concatenated string
                valueFormatted: concatenatedGroupValue,
            };
        }

        const { value, valueFormatted } = this.getExportValue(column, node, useRawFormula);
        return {
            value: value ?? '',
            valueFormatted: this.formatCellText ? this.formatCellText(column, value, valueFormatted) : valueFormatted,
        };
    }

    protected isFullWidthGroupCell(node: RowNode, currentColumnIndex: number): boolean {
        return currentColumnIndex === 0 && _isFullWidthGroupRow(this.gos, node, this.colModel.pivotMode);
    }

    /** The display value for export, with an unformatted Date given its export text. */
    protected getExportValue(
        column: AgColumn | undefined,
        node: RowNode,
        useRawFormula?: boolean
    ): { value: any; valueFormatted: string | null } {
        const { value: displayValue, valueFormatted } = this.valueSvc.getValueForDisplay({
            column,
            node,
            includeValueFormatted: true,
            exporting: true,
            useRawFormula,
            from: this.valueFrom,
            transformValues: this.transformValues,
        });
        const value = unwrapDateAggResult(displayValue);
        return { value, valueFormatted: this.formatUnformattedDate(value, valueFormatted, column, node) };
    }

    private formatUnformattedDate(
        value: unknown,
        valueFormatted: string | null,
        column: AgColumn | undefined,
        node: RowNode
    ): string | null {
        return valueFormatted == null && value instanceof Date
            ? this.serialiseDate(value, column, node)
            : valueFormatted;
    }

    /** Local `yyyy-mm-ddThh:mm:ss` text for a Date, date-only for `date` columns; `null` for an Invalid Date. */
    protected serialiseDate(value: Date, column: AgColumn | undefined, node: RowNode): string | null {
        return _getExportDateText(this.dataTypeSvc, value, this.getDateTypeColumn(column, node));
    }

    /** The column whose value the cell shows: the grouped column for a group value, otherwise the column itself. */
    private getDateTypeColumn(column: AgColumn | undefined, node: RowNode): AgColumn | undefined {
        if (column && !column.showRowGroup) {
            return column;
        }
        const { displayedNode } = this.valueSvc.getValueForDisplay({ column, node, from: this.valueFrom });
        const groupedColumn = displayedNode?.rowGroupColumn as AgColumn | null | undefined;
        const showsGroupValue = groupedColumn && (!column || column.isRowGroupDisplayed(groupedColumn.colId));
        return showsGroupValue ? groupedColumn : column;
    }

    private getHeaderName(
        callback: ((params: ProcessHeaderForExportParams) => string) | undefined,
        column: AgColumn
    ): string | null {
        if (callback) {
            return callback(_addGridCommonParams(this.gos, { column }));
        }

        return this.colNames.getDisplayNameForColumn(column, 'csv', true);
    }
}
