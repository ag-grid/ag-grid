import {
    KeyCode,
    _areEqual,
    _compareDateTimeInstants,
    _defaultComparator,
    _isValidDate,
    _isValidDateTime,
    _parseBigIntOrNull,
    _parseDateTimeFromString,
    _parseDateTimeInstant,
    _serialiseDate,
    _toStringOrNull,
} from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type {
    ColDef,
    GetQuickFilterText,
    SortComparatorFn,
    SuppressKeyboardEventParams,
    ValueFormatterFunc,
    ValueFormatterParams,
    ValueGetterFunc,
} from '../entities/colDef';
import type {
    BaseCellDataType,
    CoreDataTypeDefinition,
    DataTypeDefinition,
    DataTypeFormatValueFunc,
    DateStringDataTypeDefinition,
    ValueFormatterLiteParams,
    ValueParserLiteParams,
} from '../entities/dataType';
import type { ColumnEventType } from '../events';
import type { GridOptionsService } from '../gridOptionsService';
import { _isClientSideRowModel } from '../gridOptionsUtils';
import type { IClientSideRowModel } from '../interfaces/iClientSideRowModel';
import type { IRowNode } from '../interfaces/iRowNode';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import { _markBuiltInSortComparator } from '../sort/sortOptionUtils';
import { _mergedEqual } from '../utils/mergeDeep';
import { _getValueUsingDotPath, _isDateAggResult, _isProtoField } from '../utils/value';
import type { LogService } from '../validation/logService';
import { _addColumnDefaultAndTypes } from './colDefUtils';
import type { ColumnModel } from './columnModel';
import type { ColumnState, ColumnStateParams } from './columnStateUtils';
import { _applyColumnState, getColumnStateFromColDef } from './columnStateUtils';
import { convertColumnTypes } from './columnUtils';

interface GroupSafeValueFormatter {
    groupSafeValueFormatter?: ValueFormatterFunc;
}

type DataTypeDefinitionMap = {
    [cellDataType: BaseCellDataType | string]: (DataTypeDefinition | CoreDataTypeDefinition) & GroupSafeValueFormatter;
};

type CoreDataTypeDefMap = { [K in BaseCellDataType]: CoreDataTypeDefinition & { baseDataType: K } };

interface DataTypeMatcher {
    cellDataType: string;
    matches: ((value: any) => boolean) | undefined;
}

/**
 *  We are missing object and dateTime here.
 *  This is because dateTime has a lower priority than date and gives us no way to distinguish between the two, and
 *  object type is the default type for all other types.
 *
 *  dateTimeString has higher priority than dateString, since it includes serialized time and isValidDate() considers datetime a valid date.
 */
const SORTED_CELL_DATA_TYPES_FOR_MATCHING: readonly Exclude<BaseCellDataType, 'dateTime' | 'object'>[] = [
    'dateTimeString',
    'dateString',
    'text',
    'number',
    'bigint',
    'boolean',
    'date',
] as const;

/** A column property preventing cell data type inference, set on the column, a column type or the default. */
const INFER_FLAG_CELL_RENDERER = 0x00000001;
const INFER_FLAG_VALUE_GETTER = 0x00000002;
const INFER_FLAG_VALUE_PARSER = 0x00000004;
const INFER_FLAG_REF_DATA = 0x00000008;
const INFER_MASK_ALL = 0x0000000f;

// Properties that the data-type service may implicitly set when cellDataType is applied.
// Keep this list aligned with columnDefinitionPropsPerDataType and data type value parsers/formatters.
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const DATA_TYPE_DERIVED_COL_DEF_PROPERTIES = [
    'cellRenderer',
    'cellEditorParams',
    'comparator',
    'getFindText',
    'getQuickFilterText',
    'keyCreator',
    'suppressKeyboardEvent',
    'valueFormatter',
    'valueParser',
] as const satisfies readonly (keyof ColDef)[];

const isDateString = (value: any): boolean => typeof value === 'string' && _isValidDate(value);

/** The options {@link DataTypeService.applyOptions} follows, applied by the column model's options pass. */
const DATA_TYPE_OPTION_REACTIONS = { definitions: ['dataTypeDefinitions'] } satisfies GridOptionReactions;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class DataTypeService extends BeanStub implements NamedBean {
    beanName = 'dataTypeSvc' as const;

    public optionReactions: ReactionSlot<typeof DATA_TYPE_OPTION_REACTIONS>;

    private colModel: ColumnModel;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(DATA_TYPE_OPTION_REACTIONS, ['columns']);
        this.colModel = beans.colModel;
    }

    private defaultDataTypes: CoreDataTypeDefMap;
    private dataTypeDefinitions: DataTypeDefinitionMap = {};
    /** The data types inference tries, in order. */
    private dataTypeMatchers: DataTypeMatcher[];
    private formatValueFuncs: { [cellDataType: string]: DataTypeFormatValueFunc };
    /** One key creator per data type, as rows are grouped again when a column's changes. */
    private keyCreators: { [cellDataType: string]: DataTypeFormatValueFunc };
    /**
     * Makes an `object` column's filter, when it is not a Set Filter, filter by the value's formatted text. It is one
     * function for the whole grid, so the grid can tell it apart from a `filterValueGetter` the user gave.
     */
    public readonly objectFilterValueGetter: ValueGetterFunc = ({ column, node }) => {
        const col = column as AgColumn;
        const formatValueFuncs = this.formatValueFuncs;
        const value = node ? this.beans.valueSvc.getValueFromData(col, node) : undefined;
        // a definition from `getColumnDefs()` set again with another data type, or none, still carries this getter
        const baseDataType = this.getBaseDataType(col);
        if (baseDataType && baseDataType !== 'object') {
            return value;
        }
        const formatValue = formatValueFuncs[col.colDef.cellDataType as string] ?? formatValueFuncs.object;
        return formatValue({ column, node, value });
    };
    /** Makes the Quick Filter match a date column's displayed text rather than `Date.toString()`. */
    private readonly dateQuickFilterText: GetQuickFilterText = ({ column, node, value }) => {
        const col = column as AgColumn;
        // a definition from `getColumnDefs()` set again with another data type still carries this callback
        const baseDataType = this.getBaseDataType(col);
        // a missing date is formatted too, as the cell shows whatever the formatter gives it (e.g. a placeholder)
        // and so is a group's date average, which holds its date in an aggregation result
        if (
            !baseDataType ||
            (value != null && !isDateValueOfBaseDataType(baseDataType, value) && !_isDateAggResult(value))
        ) {
            return value;
        }
        // a string or missing value from a `filterValueGetter` cannot be told apart from what the cell displays
        if ((value == null || typeof value === 'string') && this.beans.filterValueSvc?.getFilterValueGetter(col)) {
            return value;
        }
        return this.beans.valueSvc.formatValue(col, node, value) ?? value;
    };
    public isPendingInference: boolean = false;
    /** Whether a client-side grid has no rows yet: state the app sets now is kept by the inference its rows start. */
    public recordsStateBeforeData: boolean = false;
    private hasObjectValueParser: boolean;
    private hasObjectValueFormatter: boolean;
    private initialData: any[] | null | undefined;
    /** The `object` comparators made here, weak, each with the formatter it reads: kept only while that is current. */
    private readonly objectComparators = new WeakMap<object, DataTypeFormatValueFunc>();
    /** The `rowData` option as a transaction found it: the rows it lists are no longer the grid's. */
    private transactedRowData: any[] | null | undefined = undefined;
    private isColumnTypeOverrideInDataTypeDefinitions: boolean = false;
    /** The columns waiting for row data to infer their data types. */
    private readonly colIdsPendingInference = new Set<string>();
    /** The state keys set on each column before its data type is inferred, kept by a later build keeping the column. */
    private stateSetBeforeInference = new WeakMap<AgColumn, Set<keyof ColumnStateParams>>();
    /** Whether `dataTypeDefinitions` overrode column types when inference started waiting for row data. */
    private pendingColumnTypeOverrides = false;

    public postConstruct(): void {
        this.applyOptions();
        this.recordsStateBeforeData = _isClientSideRowModel(this.gos) && !this.getInitialRowData();
    }

    /** Reads `dataTypeDefinitions`: at start, and for an options change before the column model rebuilds columns. */
    public applyOptions(): void {
        const defaultDataTypes = this.getDefaultDataTypes();
        const newDataTypeDefinitions: DataTypeDefinitionMap = {};
        const newFormatValueFuncs: { [cellDataType: string]: DataTypeFormatValueFunc } = {};
        const newKeyCreators: { [cellDataType: string]: DataTypeFormatValueFunc } = {};
        // other row models send Set Filter keys to the server, which knows only the strings it provided
        const canonicalKeyTypes = _isClientSideRowModel(this.gos) ? defaultDataTypes : undefined;
        const generateFormatValueFunc = (
            dataTypeDefinition: (DataTypeDefinition | CoreDataTypeDefinition) & GroupSafeValueFormatter
        ): DataTypeFormatValueFunc => {
            return (params) => {
                const { column, node, value } = params;
                let valueFormatter = column.getColDef().valueFormatter;
                if (valueFormatter === dataTypeDefinition.groupSafeValueFormatter) {
                    valueFormatter = dataTypeDefinition.valueFormatter;
                }
                return this.beans.valueSvc.formatValue(column as AgColumn, node, value, valueFormatter as any)!;
            };
        };

        for (const cellDataType of Object.keys(defaultDataTypes) as BaseCellDataType[]) {
            const defaultDataTypeDef = defaultDataTypes[cellDataType];
            const mergedDataTypeDefinition = {
                ...defaultDataTypeDef,
                groupSafeValueFormatter: createGroupSafeValueFormatter(defaultDataTypeDef, this.gos),
            };
            newDataTypeDefinitions[cellDataType] = mergedDataTypeDefinition;
            const formatValue = generateFormatValueFunc(mergedDataTypeDefinition);
            newFormatValueFuncs[cellDataType] = formatValue;
            newKeyCreators[cellDataType] = createKeyCreator(mergedDataTypeDefinition, formatValue, canonicalKeyTypes);
        }

        const userDataTypeDefs = this.gos.get('dataTypeDefinitions') ?? {};
        const newDataTypeMatchers = {} as { [cellDataType in BaseCellDataType]: ((value: any) => boolean) | undefined };

        for (const cellDataType of Object.keys(userDataTypeDefs) as BaseCellDataType[]) {
            const userDataTypeDef = userDataTypeDefs[cellDataType];
            const mergedDataTypeDefinition = this.processDataTypeDefinition(
                userDataTypeDef,
                userDataTypeDefs,
                [cellDataType],
                defaultDataTypes
            );
            if (mergedDataTypeDefinition) {
                newDataTypeDefinitions[cellDataType] = mergedDataTypeDefinition;
                if (userDataTypeDef.dataTypeMatcher) {
                    newDataTypeMatchers[cellDataType] = userDataTypeDef.dataTypeMatcher;
                }
                const formatValue = generateFormatValueFunc(mergedDataTypeDefinition);
                newFormatValueFuncs[cellDataType] = formatValue;
                newKeyCreators[cellDataType] = createKeyCreator(
                    mergedDataTypeDefinition,
                    formatValue,
                    canonicalKeyTypes
                );
            }
        }
        const { valueParser: defaultValueParser, valueFormatter: defaultValueFormatter } = defaultDataTypes.object;
        const { valueParser: userValueParser, valueFormatter: userValueFormatter } = newDataTypeDefinitions.object;

        this.hasObjectValueParser = userValueParser !== defaultValueParser;
        this.hasObjectValueFormatter = userValueFormatter !== defaultValueFormatter;
        this.formatValueFuncs = newFormatValueFuncs;
        this.defaultDataTypes = defaultDataTypes;
        this.keyCreators = newKeyCreators;
        this.dataTypeDefinitions = newDataTypeDefinitions;
        this.dataTypeMatchers = orderDataTypeMatchers(newDataTypeMatchers, defaultDataTypes);
    }

    private processDataTypeDefinition(
        userDataTypeDef: DataTypeDefinition,
        userDataTypeDefs: { [key: string]: DataTypeDefinition },
        alreadyProcessedDataTypes: string[],
        defaultDataTypes: CoreDataTypeDefMap
    ): (DataTypeDefinition & GroupSafeValueFormatter) | undefined {
        let mergedDataTypeDefinition: DataTypeDefinition;
        const extendsCellDataType = userDataTypeDef.extendsDataType;

        if (userDataTypeDef.columnTypes) {
            this.isColumnTypeOverrideInDataTypeDefinitions = true;
        }

        if (userDataTypeDef.extendsDataType === userDataTypeDef.baseDataType) {
            let baseDataTypeDefinition = defaultDataTypes[extendsCellDataType as BaseCellDataType];
            const overriddenBaseDataTypeDefinition = userDataTypeDefs[extendsCellDataType];
            if (baseDataTypeDefinition && overriddenBaseDataTypeDefinition) {
                // only if it's valid do we override with a provided one
                baseDataTypeDefinition = overriddenBaseDataTypeDefinition;
            }
            if (
                !validateDataTypeDefinition(
                    this.beans.log,
                    userDataTypeDef,
                    baseDataTypeDefinition,
                    extendsCellDataType
                )
            ) {
                return undefined;
            }
            mergedDataTypeDefinition = mergeDataTypeDefinitions(baseDataTypeDefinition, userDataTypeDef);
        } else {
            if (alreadyProcessedDataTypes.includes(extendsCellDataType)) {
                this.warn(44);
                return undefined;
            }
            const extendedDataTypeDefinition = userDataTypeDefs[extendsCellDataType];
            if (
                !validateDataTypeDefinition(
                    this.beans.log,
                    userDataTypeDef,
                    extendedDataTypeDefinition,
                    extendsCellDataType
                )
            ) {
                return undefined;
            }
            const mergedExtendedDataTypeDefinition = this.processDataTypeDefinition(
                extendedDataTypeDefinition,
                userDataTypeDefs,
                [...alreadyProcessedDataTypes, extendsCellDataType],
                defaultDataTypes
            );
            if (!mergedExtendedDataTypeDefinition) {
                return undefined;
            }
            mergedDataTypeDefinition = mergeDataTypeDefinitions(mergedExtendedDataTypeDefinition, userDataTypeDef);
        }

        return {
            ...mergedDataTypeDefinition,
            groupSafeValueFormatter: createGroupSafeValueFormatter(mergedDataTypeDefinition, this.gos),
        };
    }

    public updateColDefAndGetColumnType(
        colDef: ColDef,
        userColDef: ColDef,
        colId: string
    ): string | string[] | undefined {
        let cellDataType = getRequestedCellDataType(userColDef, colDef);

        const { field } = userColDef;

        if (cellDataType == null || cellDataType === true) {
            cellDataType = this.canInferCellDataType(colDef, userColDef) ? this.inferCellDataType(field, colId) : false;
        }

        this.addFormulaCellEditorToColDef(colDef, userColDef);

        if (!cellDataType) {
            colDef.cellDataType = false;
            return undefined;
        }
        const dataTypeDefinition = this.dataTypeDefinitions[cellDataType];
        if (!dataTypeDefinition) {
            this.warn(47, { cellDataType });
            return undefined;
        }

        colDef.cellDataType = cellDataType;

        if (dataTypeDefinition.groupSafeValueFormatter) {
            colDef.valueFormatter = dataTypeDefinition.groupSafeValueFormatter;
        }
        if (dataTypeDefinition.valueParser) {
            colDef.valueParser = dataTypeDefinition.valueParser;
        }
        if (!dataTypeDefinition.suppressDefaultProperties) {
            this.setColDefPropertiesForBaseDataType(colDef, cellDataType, dataTypeDefinition, colId);
        }
        return dataTypeDefinition.columnTypes;
    }

    private addFormulaCellEditorToColDef(colDef: ColDef, userColDef: ColDef): void {
        const allowFormula = userColDef.allowFormula ?? colDef.allowFormula;

        if (!allowFormula || userColDef.cellEditor) {
            return;
        }

        colDef.cellEditor = 'agFormulaCellEditor';
    }

    /** Records a state key set on a column before its data type is inferred, which inference then keeps. */
    public columnStateUpdated(column: AgColumn, key: keyof ColumnStateParams): void {
        const stateSet = this.stateSetBeforeInference;
        let keys = stateSet.get(column);
        if (!keys) {
            keys = new Set();
            stateSet.set(column, keys);
        }
        keys.add(key);
    }

    private canInferCellDataType(colDef: ColDef, userColDef: ColDef): boolean {
        const { gos } = this;
        if (!_isClientSideRowModel(gos)) {
            return false;
        }
        let checked = inferencePropsLeftToCheck(userColDef, INFER_MASK_ALL);
        const columnTypes = userColDef.type === null ? colDef.type : userColDef.type;
        if (checked >= 0 && columnTypes) {
            const columnTypeDefs = gos.get('columnTypes');
            const typeKeys = convertColumnTypes(columnTypes);
            for (let i = 0, len = typeKeys.length; checked >= 0 && i < len; ++i) {
                const columnTypeDef = columnTypeDefs?.[typeKeys[i].trim()];
                if (columnTypeDef) {
                    checked = inferencePropsLeftToCheck(columnTypeDef, checked);
                }
            }
        }
        return checked >= 0 && inferencePropsLeftToCheck(colDef, checked) >= 0;
    }

    private inferCellDataType(field: string | undefined, colId: string): string | undefined {
        if (!field) {
            return undefined;
        }
        const fieldPath = field.includes('.') && !this.gos.get('suppressFieldDotNotation') ? field.split('.') : null;
        if (_isProtoField(field, fieldPath)) {
            return undefined;
        }
        let value: any;
        const rowData = this.getInitialRowData();
        if (rowData) {
            for (let i = 0, len = rowData.length; value == null && i < len; ++i) {
                value = readFieldValue(rowData[i], field, fieldPath);
            }
        } else {
            const rowNodes = (this.beans.rowModel as IClientSideRowModel).rootNode?._leafs;
            if (!rowNodes?.length) {
                this.initWaitForRowData(colId);
                return undefined;
            }
            for (let i = 0, len = rowNodes.length; value == null && i < len; ++i) {
                value = readFieldValue(rowNodes[i].data, field, fieldPath);
            }
        }

        if (value == null) {
            return undefined;
        }
        const matchers = this.dataTypeMatchers;
        for (let i = 0, len = matchers.length; i < len; ++i) {
            const matcher = matchers[i];
            if (matcher.matches!(value)) {
                return matcher.cellDataType;
            }
        }
        return 'object';
    }

    private getInitialRowData(): any[] | null {
        const rowData = this.gos.get('rowData');
        if (rowData?.length && rowData !== this.transactedRowData) {
            return rowData;
        }
        return this.initialData?.length ? this.initialData : null;
    }

    private initWaitForRowData(colId: string): void {
        this.colIdsPendingInference.add(colId);
        this.isPendingInference = true;
        // re-read at each wait: dataTypeDefinitions set before the data arrives may add column types
        if (this.pendingColumnTypeOverrides || !this.isColumnTypeOverrideInDataTypeDefinitions) {
            return;
        }
        this.pendingColumnTypeOverrides = true;
        const colAutosize = this.beans.colAutosize;
        if (colAutosize) {
            colAutosize.shouldQueueResizeOperations = true;
        }
    }

    /** Called as client-side rows load (a transaction's after its removals); their first rows infer waiting types. */
    public onRowDataUpdateStarted(rowData: any[] | null, transaction: boolean): void {
        this.transactedRowData = transaction ? this.gos.get('rowData') : undefined;
        const wasRecording = this.recordsStateBeforeData;
        if (!rowData?.length) {
            // data replacing every row starts the recording, and so does a transaction leaving no row
            this.recordsStateBeforeData =
                wasRecording || !transaction || !(this.beans.rowModel as IClientSideRowModel).rootNode?._leafs?.length;
            return;
        }
        this.recordsStateBeforeData = false;
        if (!this.isPendingInference) {
            if (wasRecording) {
                this.stateSetBeforeInference = new WeakMap();
            }
            return;
        }
        this.isPendingInference = false;
        const columnTypeOverridesExist = this.pendingColumnTypeOverrides;
        this.pendingColumnTypeOverrides = false;
        this.processColumnsPendingInference(rowData, columnTypeOverridesExist);
        this.colIdsPendingInference.clear();
        this.stateSetBeforeInference = new WeakMap();
        if (columnTypeOverridesExist) {
            this.beans.colAutosize?.processResizeOperations();
        }
    }

    private processColumnsPendingInference(rowData: any[], columnTypeOverridesExist: boolean): void {
        this.initialData = rowData;
        // in the update the client-side row model holds the load in, so the filters' changes join its rows refresh
        this.applyInferredColDefs(columnTypeOverridesExist);
        this.beans.filterManager?.onDataTypesInferred();
        this.initialData = null;
    }

    private applyInferredColDefs(columnTypeOverridesExist: boolean): void {
        const beans = this.beans;
        const state: ColumnState[] = [];
        const rowGroupColumnStateWithoutIndex: { [colId: string]: ColumnState } = Object.create(null);
        const pivotColumnStateWithoutIndex: { [colId: string]: ColumnState } = Object.create(null);
        const colsById = this.colModel.colsById;
        let autoColPending = false;
        for (const colId of this.colIdsPendingInference) {
            const column = colsById[colId];
            if (!column) {
                continue;
            }
            if (column.colKind === 'auto-group') {
                autoColPending = true;
                continue;
            }
            const updatedColumnState = this.resetColDefAndGetColumnState(column, columnTypeOverridesExist);
            if (!updatedColumnState) {
                continue;
            }
            if (updatedColumnState.rowGroup && updatedColumnState.rowGroupIndex == null) {
                rowGroupColumnStateWithoutIndex[colId] = updatedColumnState;
            }
            if (updatedColumnState.pivot && updatedColumnState.pivotIndex == null) {
                pivotColumnStateWithoutIndex[colId] = updatedColumnState;
            }
            state.push(updatedColumnState);
        }

        if (columnTypeOverridesExist) {
            const accumulator: { [colId: string]: ColumnState } = Object.create(null);
            beans.rowGroupColsSvc?.restoreColumnOrder(rowGroupColumnStateWithoutIndex, accumulator);
            beans.pivotColsSvc?.restoreColumnOrder(pivotColumnStateWithoutIndex, accumulator);
            const keys = Object.keys(accumulator);
            for (let i = 0, len = keys.length; i < len; ++i) {
                state.push(accumulator[keys[i]]);
            }
        }
        if (autoColPending) {
            // an auto column's definition is its service's to derive, now from the rows
            beans.autoColSvc?.applyAutoGroupColumnDef('cellDataTypeInferred');
        }
        if (state.length) {
            _applyColumnState(beans, { state }, 'cellDataTypeInferred', true);
        }
    }

    private resetColDefAndGetColumnState(column: AgColumn, columnTypeOverridesExist: boolean): ColumnState | null {
        const oldColDef = column.colDef;
        if (!this.resetColDefIntoCol(column, 'cellDataTypeInferred')) {
            return null;
        }
        const newColDef = column.colDef;
        if (!columnTypeOverridesExist || !newColDef.type || newColDef.type === oldColDef.type) {
            return null;
        }
        const stateSet = this.stateSetBeforeInference.get(column);
        return stateSet
            ? getUpdatedColumnState(this.beans, column, stateSet)
            : getColumnStateFromColDef(this.beans, column);
    }

    private resetColDefIntoCol(column: AgColumn, source: ColumnEventType): boolean {
        const userColDef = column.getUserProvidedColDef();
        if (!userColDef) {
            return false;
        }
        const newColDef = _addColumnDefaultAndTypes(this.beans, userColDef, column.colId, false);
        column.setColDef(newColDef, userColDef, source);
        return true;
    }

    private getDateStringTypeDefinition(column?: AgColumn | null): DateStringDataTypeDefinition {
        const { dateString } = this.dataTypeDefinitions;
        if (!column) {
            return dateString as DateStringDataTypeDefinition;
        }
        return (this.getDataTypeDefinition(column) ?? dateString) as DateStringDataTypeDefinition;
    }

    public getDateParserFunction(column?: AgColumn | null): (value: string | undefined) => Date | undefined {
        return this.getDateStringTypeDefinition(column).dateParser!;
    }

    /** Returns the column's date string to epoch milliseconds conversion, which gives `NaN` for invalid values. */
    public getDateStringToTimeFunction(column: AgColumn): (value: string) => number {
        return getDateStringToTime(this.getDateParserFunction(column));
    }

    public getDateFormatterFunction(column?: AgColumn | null): (value: Date | undefined) => string | undefined {
        return this.getDateStringTypeDefinition(column).dateFormatter!;
    }

    public getDateIncludesTimeFlag(cellDataType?: any): boolean {
        return cellDataType === 'dateTime' || cellDataType === 'dateTimeString';
    }

    public getDataTypeDefinition(column: AgColumn): DataTypeDefinition | CoreDataTypeDefinition | undefined {
        const colDef = column.colDef;
        if (!colDef.cellDataType) {
            return undefined;
        }
        return this.dataTypeDefinitions[colDef.cellDataType as string];
    }

    public getBaseDataType(column: AgColumn): BaseCellDataType | undefined {
        return this.getDataTypeDefinition(column)?.baseDataType;
    }

    public isDefaultValueFormatter(column: AgColumn): boolean {
        const { cellDataType, valueFormatter } = column.colDef;
        return (
            typeof cellDataType === 'string' &&
            !this.gos.get('dataTypeDefinitions')?.[cellDataType] &&
            valueFormatter === this.dataTypeDefinitions[cellDataType]?.groupSafeValueFormatter
        );
    }

    /** Whether the column holds `Date` objects, i.e. its base data type is `date` or `dateTime`. */
    public isDateObjectColumn(column: AgColumn): boolean {
        const baseDataType = this.getBaseDataType(column);
        return baseDataType === 'date' || baseDataType === 'dateTime';
    }

    /** Whether the column parses with its base data type's own parser, including through a custom data type that inherits it. */
    public usesBaseValueParser(column: AgColumn): boolean {
        const baseDataType = this.getBaseDataType(column);
        return !!baseDataType && column.colDef.valueParser === this.defaultDataTypes[baseDataType].valueParser;
    }

    /** As `usesBaseValueParser`, for the formatter. */
    public usesBaseValueFormatter(column: AgColumn): boolean {
        const definition = this.dataTypeDefinitions[column.colDef.cellDataType as string];
        return (
            !!definition &&
            column.colDef.valueFormatter === definition.groupSafeValueFormatter &&
            definition.valueFormatter === this.defaultDataTypes[definition.baseDataType].valueFormatter
        );
    }

    public isNumericBaseDataType(column: AgColumn): boolean {
        return isNumberOrBigintBaseDataType(this.getBaseDataType(column));
    }

    public isDateBaseDataType(column: AgColumn): boolean {
        const baseDataType = this.getBaseDataType(column);
        return (
            baseDataType === 'date' ||
            baseDataType === 'dateTime' ||
            baseDataType === 'dateString' ||
            baseDataType === 'dateTimeString'
        );
    }

    public checkType(column: AgColumn, value: any): boolean {
        if (value == null) {
            return true;
        }
        const dataTypeMatcher = this.getDataTypeDefinition(column)?.dataTypeMatcher;
        if (!dataTypeMatcher) {
            return true;
        }

        // skip type checking for formulas
        if (column.allowFormula && this.beans.formula?.isFormula(value)) {
            return true;
        }
        if (!dataTypeMatcher(value)) {
            return false;
        }
        // inference matches a date-time to `dateString`, so only a column typed `dateString` by the app rejects one
        return dataTypeMatcher !== isDateString || value.length === 10 || !this.isCellDataTypeExplicit(column);
    }

    private isCellDataTypeExplicit(column: AgColumn): boolean {
        const requested = getRequestedCellDataType(column.getUserProvidedColDef(), this.gos.get('defaultColDef'));
        return typeof requested === 'string';
    }

    public validateColDef(colDef: ColDef, userColDef?: ColDef, defaultColDef?: ColDef, colId?: string): void {
        if (colDef.cellDataType === 'object') {
            const wasInferred = (colDef?: ColDef) => {
                return colDef?.cellDataType == null || colDef?.cellDataType === true;
            };
            const inferred = wasInferred(userColDef) && wasInferred(defaultColDef);
            const warning = (property: 'Formatter' | 'Parser') => this.warn(48, { property, inferred, colId });
            const { object } = this.dataTypeDefinitions;
            if (colDef.valueFormatter === object.groupSafeValueFormatter && !this.hasObjectValueFormatter) {
                warning('Formatter');
            }
            if (colDef.editable && colDef.valueParser === object.valueParser && !this.hasObjectValueParser) {
                warning('Parser');
            }
        }
    }

    public postProcess(colDef: ColDef, colId: string): void {
        const cellDataType = colDef.cellDataType;
        if (!cellDataType || typeof cellDataType !== 'string') {
            return;
        }
        const { dataTypeDefinitions, beans, formatValueFuncs } = this;
        const dataTypeDefinition = dataTypeDefinitions[cellDataType];
        const colFilter = beans.colFilter;
        if (!dataTypeDefinition || !colFilter) {
            return;
        }
        const ownFilterParams = colDef.filterParams;
        colFilter.setColDefPropsForDataType(colDef, dataTypeDefinition, formatValueFuncs[cellDataType]);
        const filterParams = colDef.filterParams;
        const filters = filterParams !== ownFilterParams ? filterParams?.filters : undefined;
        if (Array.isArray(filters)) {
            // a Multi Filter's children are made again at each definition: the column keeps its own while equal
            const kept = this.colModel.getNonPivotColById(colId)?.colDef.filterParams?.filters;
            if (kept !== filters && _areEqual(kept, filters, _mergedEqual)) {
                filterParams.filters = kept;
            }
        }
    }

    // noinspection JSUnusedGlobalSymbols
    public getFormatValue(cellDataType: string): DataTypeFormatValueFunc | undefined {
        return this.formatValueFuncs[cellDataType];
    }

    /** The key creator the data type gives its columns. */
    public getKeyCreator(cellDataType: string): DataTypeFormatValueFunc | undefined {
        return this.keyCreators[cellDataType];
    }

    /** Whether the column definitions are being updated with the data types inferred from the first row data. */
    public isInferring(): boolean {
        return this.initialData != null;
    }

    public isDataTypeRegistered(cellDataType: string): boolean {
        return this.dataTypeDefinitions[cellDataType] != null;
    }

    public isColPendingInference(colId: string): boolean {
        return this.isPendingInference && this.colIdsPendingInference.has(colId);
    }

    // using an object here to enforce dev to not forget to implement new types as they are added
    private readonly columnDefinitionPropsPerDataType: Record<
        BaseCellDataType,
        (args: {
            colDef: ColDef;
            cellDataType: string;
            dataTypeDefinition: (DataTypeDefinition | CoreDataTypeDefinition) & GroupSafeValueFormatter;
            colId: string;
            formatValue: DataTypeFormatValueFunc;
            keyCreator: DataTypeFormatValueFunc;
            filterModuleBean: BeanCollection['filterManager'];
            dateQuickFilterProps: Pick<ColDef, 'getQuickFilterText'> | undefined;
        }) => Partial<ColDef>
    > = {
        number() {
            return { cellEditor: 'agNumberCellEditor' };
        },
        bigint({ filterModuleBean }) {
            if (filterModuleBean) {
                return {
                    cellEditor: 'agTextCellEditor',
                };
            }
            return {
                cellEditor: 'agTextCellEditor',
                // a copy, as the colDef merge writes a column's own comparator entries into it
                comparator: { ...BIGINT_COMPARATORS },
            };
        },
        boolean() {
            return {
                cellEditor: 'agCheckboxCellEditor',
                cellRenderer: 'agCheckboxCellRenderer',
                getFindText: getNoFindText,
                suppressKeyboardEvent: suppressSpaceOnEditableCheckbox,
            };
        },
        date({ keyCreator, dateQuickFilterProps }) {
            return { cellEditor: 'agDateCellEditor', keyCreator, ...dateQuickFilterProps };
        },
        dateString({ colDef, dataTypeDefinition, keyCreator, dateQuickFilterProps }) {
            return {
                cellEditor: 'agDateStringCellEditor',
                keyCreator,
                // a `defaultColDef.comparator` is merged in before this; a column's own is merged over it
                comparator:
                    colDef.comparator ??
                    getDateStringComparator((dataTypeDefinition as DateStringDataTypeDefinition).dateParser),
                ...dateQuickFilterProps,
            };
        },
        dateTime(args) {
            return this.date(args);
        },
        dateTimeString(args) {
            return this.dateString(args);
        },
        object: ({ formatValue, keyCreator, colId }) => ({
            cellEditorParams: {
                useFormatter: true,
            },
            comparator: this.getObjectComparator(colId, formatValue),
            keyCreator,
        }),
        text() {
            return {};
        },
    };

    /** The column's own when made here, so a column defined again keeps an equal comparator. */
    private getObjectComparator(colId: string, formatValue: DataTypeFormatValueFunc): SortComparatorFn {
        const colModel = this.colModel;
        const objectComparators = this.objectComparators;
        const kept = colModel.getNonPivotColById(colId)?.colDef.comparator;
        if (kept != null && objectComparators.get(kept) === formatValue) {
            return kept as SortComparatorFn; // in the map only as made below
        }
        const formula = this.beans.formula;
        // as with the default comparator, `NaN` and formula errors are equal to each other and sort
        // after all other values ascending, before them descending
        const isError = (column: AgColumn, value: any, node: IRowNode | undefined) =>
            Number.isNaN(value) || !!formula?.isFormulaErrorValue(column, node ?? null, value);
        const comparator: SortComparatorFn = (a, b, nodeA, nodeB) => {
            const column = colModel.getNonPivotColById(colId);
            if (!column?.colDef) {
                return 0;
            }
            const errorA = isError(column, a, nodeA);
            const errorB = isError(column, b, nodeB);
            if (errorA || errorB) {
                return Number(errorA) - Number(errorB);
            }
            const valA = a == null ? '' : formatValue({ column, node: null, value: a });
            const valB = b == null ? '' : formatValue({ column, node: null, value: b });
            if (valA === valB) {
                return 0;
            }
            return valA > valB ? 1 : -1;
        };
        objectComparators.set(comparator, formatValue);
        return _markBuiltInSortComparator(comparator);
    }

    private setColDefPropertiesForBaseDataType(
        colDef: ColDef,
        cellDataType: string,
        dataTypeDefinition: (DataTypeDefinition | CoreDataTypeDefinition) & GroupSafeValueFormatter,
        colId: string
    ): void {
        const formatValue = this.formatValueFuncs[cellDataType];
        // without the Quick Filter module the property fails validation; one from `defaultColDef` is kept
        const dateQuickFilterProps =
            this.beans.quickFilter && !colDef.getQuickFilterText
                ? { getQuickFilterText: this.dateQuickFilterText }
                : undefined;
        const partialColDef = this.columnDefinitionPropsPerDataType[dataTypeDefinition.baseDataType]({
            colDef,
            cellDataType,
            dataTypeDefinition,
            colId,
            formatValue,
            keyCreator: this.keyCreators[cellDataType],
            filterModuleBean: this.beans.filterManager,
            dateQuickFilterProps,
        });

        // if the user enabled formula and did not manually provide an editor
        // we should keep `agFormulaCellEditor` as the default editor.
        if (colDef.cellEditor === 'agFormulaCellEditor' && partialColDef.cellEditor !== colDef.cellEditor) {
            partialColDef.cellEditor = colDef.cellEditor;
        }

        Object.assign(colDef, partialColDef);
    }

    private getDateObjectTypeDef<T extends 'date' | 'dateTime'>(baseDataType: T) {
        const translate = this.getLocaleTextFunc();
        const includeTime = this.getDateIncludesTimeFlag(baseDataType);
        return {
            baseDataType,
            valueParser: (params: ValueParserLiteParams<any, Date>) =>
                _parseDateTimeFromString(params.newValue && String(params.newValue)),
            valueFormatter: (params: ValueFormatterLiteParams<any, Date>) => {
                if (params.value == null) {
                    return '';
                }
                if (!(params.value instanceof Date) || Number.isNaN(params.value.getTime())) {
                    return translate('invalidDate', 'Invalid Date');
                }
                return _serialiseDate(params.value, includeTime) ?? '';
            },
            dataTypeMatcher: (value: any) => value instanceof Date,
        };
    }

    private getDateStringTypeDef<T extends 'dateString' | 'dateTimeString'>(baseDataType: T) {
        const includeTime = this.getDateIncludesTimeFlag(baseDataType);
        return {
            baseDataType,
            dateParser: parseDateString,
            dateFormatter: (value: Date | undefined) => _serialiseDate(value ?? null, includeTime) ?? undefined,
            valueParser: (params: ValueParserLiteParams<any, string>) =>
                _isValidDate(String(params.newValue)) ? params.newValue : null,
            valueFormatter: (params: ValueFormatterLiteParams<any, string>) =>
                _isValidDate(String(params.value)) ? String(params.value) : '',
            dataTypeMatcher: isDateString,
        };
    }

    private getDefaultDataTypes(): CoreDataTypeDefMap {
        const translate = this.getLocaleTextFunc();

        return {
            number: {
                baseDataType: 'number',
                // can be empty space with legacy copy
                valueParser: (params: ValueParserLiteParams<any, number>) =>
                    params.newValue?.trim?.() === '' ? null : Number(params.newValue),
                valueFormatter: (params: ValueFormatterLiteParams<any, number>) => {
                    if (params.value == null) {
                        return '';
                    }
                    if (typeof params.value !== 'number' || Number.isNaN(params.value)) {
                        return translate('invalidNumber', 'Invalid Number');
                    }
                    return String(params.value);
                },
                dataTypeMatcher: (value: any) => typeof value === 'number',
            },
            bigint: {
                baseDataType: 'bigint',
                valueParser: (params: ValueParserLiteParams<any, bigint>) => {
                    const { newValue } = params;
                    if (newValue == null) {
                        return null;
                    }
                    if (typeof newValue === 'string' && newValue.trim() === '') {
                        return null;
                    }
                    return _parseBigIntOrNull(newValue);
                },
                valueFormatter: (params: ValueFormatterLiteParams<any, bigint>) => {
                    if (params.value == null) {
                        return '';
                    }
                    if (typeof params.value !== 'bigint') {
                        return translate('invalidBigInt', 'Invalid BigInt');
                    }
                    return String(params.value);
                },
                dataTypeMatcher: (value: any) => typeof value === 'bigint',
            },
            text: {
                baseDataType: 'text',
                valueParser: (params: ValueParserLiteParams<any, string>) =>
                    params.newValue === '' ? null : _toStringOrNull(params.newValue),
                dataTypeMatcher: (value: any) => typeof value === 'string',
            },
            boolean: {
                baseDataType: 'boolean',
                valueParser: (params: ValueParserLiteParams<any, boolean>) => {
                    if (params.newValue == null) {
                        return params.newValue;
                    }
                    // can be empty space with legacy copy
                    return params.newValue?.trim?.() === '' ? null : String(params.newValue).toLowerCase() === 'true';
                },
                valueFormatter: (params: ValueFormatterLiteParams<any, boolean>) =>
                    params.value == null ? '' : String(params.value),
                dataTypeMatcher: (value: any) => typeof value === 'boolean',
            },
            date: this.getDateObjectTypeDef('date'),
            dateString: this.getDateStringTypeDef('dateString'),
            dateTime: this.getDateObjectTypeDef('dateTime'),
            dateTimeString: {
                ...this.getDateStringTypeDef('dateTimeString'),
                dataTypeMatcher: (value: any) => typeof value === 'string' && _isValidDateTime(value),
            },
            object: {
                baseDataType: 'object',
                valueParser: () => null,
                valueFormatter: (params: ValueFormatterLiteParams<any, any>) => _toStringOrNull(params.value) ?? '',
            },
        };
    }

    public override destroy(): void {
        this.dataTypeDefinitions = {};
        this.dataTypeMatchers = [];
        this.formatValueFuncs = {};
        this.keyCreators = {};
        this.colIdsPendingInference.clear();
        super.destroy();
    }
}

/** The `cellDataType` a column asks for: its own, else the default's. `null` or `true` asks for inference. */
function getRequestedCellDataType(
    userColDef: ColDef | null | undefined,
    defaultColDef: ColDef | undefined
): ColDef['cellDataType'] {
    const cellDataType = userColDef?.cellDataType;
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an explicit null from the user means infer, not inherit
    return cellDataType === undefined ? defaultColDef?.cellDataType : cellDataType;
}

function mergeDataTypeDefinitions(
    parentDataTypeDefinition: DataTypeDefinition | CoreDataTypeDefinition,
    childDataTypeDefinition: DataTypeDefinition
): DataTypeDefinition {
    const mergedDataTypeDefinition = {
        ...parentDataTypeDefinition,
        ...childDataTypeDefinition,
    } as DataTypeDefinition;
    if (
        parentDataTypeDefinition.columnTypes &&
        childDataTypeDefinition.columnTypes &&
        (childDataTypeDefinition as any).appendColumnTypes
    ) {
        mergedDataTypeDefinition.columnTypes = [
            ...convertColumnTypes(parentDataTypeDefinition.columnTypes),
            ...convertColumnTypes(childDataTypeDefinition.columnTypes),
        ];
    }
    return mergedDataTypeDefinition;
}

function validateDataTypeDefinition(
    log: LogService,
    dataTypeDefinition: DataTypeDefinition,
    parentDataTypeDefinition: DataTypeDefinition | CoreDataTypeDefinition,
    parentCellDataType: string
): boolean {
    if (!parentDataTypeDefinition) {
        log.warn(45, { parentCellDataType });
        return false;
    }
    if (parentDataTypeDefinition.baseDataType !== dataTypeDefinition.baseDataType) {
        log.warn(46);
        return false;
    }
    return true;
}

const isNumberOrBigintType = (v: unknown) => typeof v === 'bigint' || typeof v === 'number';
const isNumberOrBigintBaseDataType = (v: string | undefined) => v === 'number' || v === 'bigint';
const isDateValueOfBaseDataType = (baseDataType: string, value: unknown): boolean => {
    switch (baseDataType) {
        case 'date':
        case 'dateTime':
            return value instanceof Date;
        case 'dateString':
        case 'dateTimeString':
            return typeof value === 'string';
        default:
            return false;
    }
};

function createGroupSafeValueFormatter(
    dataTypeDefinition: DataTypeDefinition | CoreDataTypeDefinition,
    gos: GridOptionsService
): ValueFormatterFunc | undefined {
    if (!dataTypeDefinition.valueFormatter) {
        return undefined;
    }

    return (params: ValueFormatterParams) => {
        const { node, column, value } = params;

        if (node?.group) {
            const agColumn = column as AgColumn;
            const aggFunc = (agColumn.pivotValueColumn ?? agColumn).aggFunc;
            if (aggFunc) {
                // the resulting type of these will be the same, so we call valueFormatter anyway
                if (aggFunc === 'first' || aggFunc === 'last') {
                    return dataTypeDefinition.valueFormatter!(params);
                }

                const { baseDataType } = dataTypeDefinition;

                // min / max of dates return one of the original values, so format it when the type still matches
                if ((aggFunc === 'min' || aggFunc === 'max') && isDateValueOfBaseDataType(baseDataType, value)) {
                    return dataTypeDefinition.valueFormatter!(params);
                }

                if ((baseDataType === 'date' || baseDataType === 'dateTime') && _isDateAggResult(value)) {
                    return dataTypeDefinition.valueFormatter!({ ...params, value: params.value.toDate() });
                }

                if (isNumberOrBigintBaseDataType(baseDataType) && aggFunc !== 'count') {
                    if (isNumberOrBigintType(value)) {
                        return dataTypeDefinition.valueFormatter!(params);
                    }

                    if (value == null) {
                        return undefined;
                    }

                    // unwrap an aggregation wrapper (avg/count) to its scalar before formatting
                    if (typeof value === 'object') {
                        if (typeof value.toNumber === 'function') {
                            return dataTypeDefinition.valueFormatter!({ ...params, value: value.toNumber() });
                        }
                        if ('value' in value) {
                            return dataTypeDefinition.valueFormatter!({ ...params, value: value.value });
                        }
                    }
                }

                // by default don't use value formatter for agg func as type may have changed
                return undefined as any;
            }
        } else if (gos.get('groupHideOpenParents') && params.column.isRowGroupActive()) {
            // `groupHideOpenParents` passes leaf values in the group column, so need to format still.
            // If it's not a string, we know it hasn't been formatted. Otherwise check the data type matcher.
            if (typeof params.value === 'string' && !dataTypeDefinition.dataTypeMatcher?.(params.value)) {
                return undefined as any;
            }
        }
        return dataTypeDefinition.valueFormatter!(params);
    };
}

/** The `yyyy-MM-dd` day a `dateString` value is written with, whatever its time and offset. */
const getDayKey = (value: string): string | undefined => (_isValidDate(value) ? value.slice(0, 10) : undefined);

/** The instant of a `dateTimeString` value as UTC ISO text, so that text order is chronological. */
const getInstantKey = (value: string): string | undefined => {
    const time = _parseDateTimeInstant(value);
    return Number.isNaN(time) ? undefined : new Date(time).toISOString();
};

/**
 * Keys values by their formatted text, except that date strings shown and parsed by the built-in definitions in
 * `canonicalKeyTypes` get one key per day or instant, however they are written.
 */
function createKeyCreator(
    dataTypeDefinition: (DataTypeDefinition | CoreDataTypeDefinition) & GroupSafeValueFormatter,
    formatValue: DataTypeFormatValueFunc,
    canonicalKeyTypes: CoreDataTypeDefMap | undefined
): DataTypeFormatValueFunc {
    const { baseDataType, valueFormatter, groupSafeValueFormatter } = dataTypeDefinition;
    if (!canonicalKeyTypes || (baseDataType !== 'dateString' && baseDataType !== 'dateTimeString')) {
        return formatValue;
    }
    const builtIn = canonicalKeyTypes[baseDataType] as DateStringDataTypeDefinition;
    const { dateParser } = dataTypeDefinition as DateStringDataTypeDefinition;
    if (valueFormatter !== builtIn.valueFormatter || dateParser !== builtIn.dateParser) {
        return formatValue;
    }
    const getKey = baseDataType === 'dateString' ? getDayKey : getInstantKey;
    return (params) => {
        const { column, value } = params;
        const canonical = typeof value === 'string' && column.getColDef().valueFormatter === groupSafeValueFormatter;
        return (canonical && getKey(value)) || formatValue(params);
    };
}

function getNoFindText(): null {
    return null;
}

function suppressSpaceOnEditableCheckbox({ node, event, column }: SuppressKeyboardEventParams<any, boolean>): boolean {
    return event.key === KeyCode.SPACE && column.isCellEditable(node);
}

function parseDateString(value: string | undefined): Date | undefined {
    return _parseDateTimeFromString(value) ?? undefined;
}

/** The built-in parser drops the offset, so its values are read by instant instead; a custom parser is used as is. */
function getDateStringToTime(
    dateParser: ((value: string | undefined) => Date | undefined) | undefined
): (value: string) => number {
    return !dateParser || dateParser === parseDateString
        ? _parseDateTimeInstant
        : (value) => dateParser(value)?.getTime() ?? Number.NaN;
}

/** The comparators date string data types set, which the Set Filter does not order its values by. */
const dateStringComparators = new WeakSet<SortComparatorFn>();
const dateParserComparators = new WeakMap<(value: string | undefined) => Date | undefined, SortComparatorFn>();

/**
 * Whether the comparator is the one a date string cell data type sets.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export const _isDateStringComparator = (comparator: unknown): boolean =>
    dateStringComparators.has(comparator as SortComparatorFn);

const markDateStringComparator = (comparator: SortComparatorFn): SortComparatorFn => {
    dateStringComparators.add(comparator);
    return _markBuiltInSortComparator(comparator);
};

/** Strings compare by instant; other values (such as aggregation results) as the default comparator compares them. */
const dateStringInstantComparator = markDateStringComparator((valueA: any, valueB: any) =>
    typeof valueA === 'string' && typeof valueB === 'string'
        ? _compareDateTimeInstants(valueA, valueB)
        : _defaultComparator(valueA, valueB)
);

/** Kept per parser, so a column defined again keeps an equal comparator. */
function getDateStringComparator(dateParser: ((value: string | undefined) => Date | undefined) | undefined) {
    if (!dateParser || dateParser === parseDateString) {
        return dateStringInstantComparator;
    }
    let comparator = dateParserComparators.get(dateParser);
    if (!comparator) {
        const toTime = getDateStringToTime(dateParser);
        comparator = markDateStringComparator((valueA: any, valueB: any) =>
            typeof valueA === 'string' && typeof valueB === 'string'
                ? _defaultComparator(toTime(valueA), toTime(valueB))
                : _defaultComparator(valueA, valueB)
        );
        dateParserComparators.set(dateParser, comparator);
    }
    return comparator;
}

const BIGINT_COMPARATORS = {
    default: _markBuiltInSortComparator(bigintComparator),
    absolute: _markBuiltInSortComparator(bigintAbsoluteComparator),
};

function bigintComparator(valueA: any, valueB: any): number {
    if (valueA == null) {
        return valueB == null ? 0 : -1;
    }
    if (valueB == null) {
        return 1;
    }
    const bigA = _parseBigIntOrNull(valueA);
    const bigB = _parseBigIntOrNull(valueB);
    // unparsable values (such as `NaN` or formula errors) become `NaN`, which the default comparator sorts after
    // all other values ascending, before them descending
    return _defaultComparator(bigA ?? Number.NaN, bigB ?? Number.NaN);
}

function bigintAbsoluteComparator(valueA: any, valueB: any): number {
    if (valueA == null) {
        return valueB == null ? 0 : -1;
    }
    if (valueB == null) {
        return 1;
    }
    const bigA = toAbsoluteBigInt(valueA);
    const bigB = toAbsoluteBigInt(valueB);
    // unparsable values (such as `NaN` or formula errors) become `NaN`, which the default comparator sorts after
    // all other values ascending, before them descending
    return _defaultComparator(bigA ?? Number.NaN, bigB ?? Number.NaN);
}

function toAbsoluteBigInt(value: any): bigint | null {
    const bigIntValue = _parseBigIntOrNull(value);
    if (bigIntValue == null) {
        return null;
    }
    return bigIntValue < 0n ? -bigIntValue : bigIntValue;
}

/** The user's data types first, then the built-in ones in `SORTED_CELL_DATA_TYPES_FOR_MATCHING` order. */
function orderDataTypeMatchers(
    matchers: { [cellDataType: string]: ((value: any) => boolean) | undefined },
    dataTypes: CoreDataTypeDefMap
): DataTypeMatcher[] {
    const sortedMatchers = { ...matchers };
    for (const cellDataType of SORTED_CELL_DATA_TYPES_FOR_MATCHING) {
        delete sortedMatchers[cellDataType];
        sortedMatchers[cellDataType] = matchers[cellDataType] ?? dataTypes[cellDataType].dataTypeMatcher;
    }
    const cellDataTypes = Object.keys(sortedMatchers);
    const ordered: DataTypeMatcher[] = [];
    for (let i = 0, len = cellDataTypes.length; i < len; ++i) {
        const cellDataType = cellDataTypes[i];
        ordered.push({ cellDataType, matches: sortedMatchers[cellDataType] });
    }
    return ordered;
}

function readFieldValue(data: any, field: string, fieldPath: string[] | null): any {
    if (data == null) {
        return undefined;
    }
    return fieldPath ? _getValueUsingDotPath(data, fieldPath) : data[field];
}

/** The inference props left to check past `colDef`, minus those it sets to `null`; -1 when one prevents inference. */
function inferencePropsLeftToCheck(colDef: ColDef, checked: number): number {
    if ((checked & INFER_FLAG_CELL_RENDERER) !== 0) {
        const cellRenderer = colDef.cellRenderer;
        if (cellRenderer === null) {
            checked &= ~INFER_FLAG_CELL_RENDERER;
        } else if (cellRenderer === 'agSparklineCellRenderer') {
            return -1;
        }
    }
    if ((checked & INFER_FLAG_VALUE_GETTER) !== 0) {
        const valueGetter = colDef.valueGetter;
        if (valueGetter === null) {
            checked &= ~INFER_FLAG_VALUE_GETTER;
        } else if (valueGetter) {
            return -1;
        }
    }
    if ((checked & INFER_FLAG_VALUE_PARSER) !== 0) {
        const valueParser = colDef.valueParser;
        if (valueParser === null) {
            checked &= ~INFER_FLAG_VALUE_PARSER;
        } else if (valueParser) {
            return -1;
        }
    }
    if ((checked & INFER_FLAG_REF_DATA) !== 0) {
        const refData = colDef.refData;
        if (refData === null) {
            checked &= ~INFER_FLAG_REF_DATA;
        } else if (refData) {
            return -1;
        }
    }
    return checked;
}

function getUpdatedColumnState(
    beans: BeanCollection,
    column: AgColumn,
    columnStateUpdates: Set<keyof ColumnStateParams>
): ColumnState {
    const columnState = getColumnStateFromColDef(beans, column);
    for (const key of columnStateUpdates) {
        // if the column state has been updated, don't update again
        delete columnState[key];
        if (key === 'sort') {
            delete columnState.sortType; // a sort type alone still applies as a sort, with no direction
        } else if (key === 'rowGroup') {
            delete columnState.rowGroupIndex;
        } else if (key === 'pivot') {
            delete columnState.pivotIndex;
        }
    }
    return columnState;
}
