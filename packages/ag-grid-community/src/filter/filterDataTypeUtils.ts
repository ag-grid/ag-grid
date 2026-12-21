import type { LocaleTextFunc } from 'ag-stack';
import { _defaultComparator, _getDateParts, _parseBigIntOrNull } from 'ag-stack';

import type { BeanCollection, UserComponentName } from '../context/context';
import type { ValueFormatterParams, ValueGetterFunc } from '../entities/colDef';
import type {
    BaseCellDataType,
    CheckDataTypes,
    CoreDataTypeDefinition,
    DataTypeFormatValueFunc,
    DateStringDataTypeDefinition,
} from '../entities/dataType';
import type { ISetFilterParams } from '../interfaces/iSetFilter';
import type { IBigIntFilterParams } from './provided/bigInt/iBigIntFilter';
import type { IDateFilterParams } from './provided/date/iDateFilter';
import type { IFilterOptionDef, ISimpleFilterParams } from './provided/iSimpleFilter';
import type { INumberFilterParams } from './provided/number/iNumberFilter';
import { _isBlank } from './provided/simpleFilterUtils';
import type { ITextFilterParams } from './provided/text/iTextFilter';

const MONTH_LOCALE_TEXT = {
    january: 'January',
    february: 'February',
    march: 'March',
    april: 'April',
    may: 'May',
    june: 'June',
    july: 'July',
    august: 'August',
    september: 'September',
    october: 'October',
    november: 'November',
    december: 'December',
};
const MONTH_KEYS: (keyof typeof MONTH_LOCALE_TEXT)[] = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
];

function setFilterNumberComparator<TValue = any>(a: TValue | null, b: TValue | null): number {
    if (a == null) {
        return -1;
    }
    if (b == null) {
        return 1;
    }
    // a plain difference is `NaN` for `NaN`, which leaves the list unsorted; the default comparator lists `NaN` last
    return _defaultComparator(Number.parseFloat(a as string), Number.parseFloat(b as string));
}

function setFilterBigIntComparator<TValue = any>(a: TValue | null, b: TValue | null): number {
    if (a == null) {
        return -1;
    }
    if (b == null) {
        return 1;
    }
    const valueA = _parseBigIntOrNull(a);
    const valueB = _parseBigIntOrNull(b);
    if (valueA != null && valueB != null) {
        if (valueA === valueB) {
            return 0;
        }
        return valueA > valueB ? 1 : -1;
    }
    return String(a).localeCompare(String(b));
}

function isValidDate(value: any): boolean {
    return value instanceof Date && !Number.isNaN(value.getTime());
}

// Laid under the author's `filterParams`, so only this tells the grid's params from the author's.
const gridSuppliedFilterParams = new WeakSet<object>();

function gridSupplied<T extends (...args: any[]) => any>(fn: T): T {
    gridSuppliedFilterParams.add(fn);
    return fn;
}

// One identity for every `date` column; the `dateString` pair closes over its definition, so it registers per call.
const gridSuppliedIsValidDate = gridSupplied(isValidDate);

/**
 * Whether a `filterParams` function is the grid's own for the cell data type, rather than the column author's.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _isGridSuppliedFilterParam(value: unknown): boolean {
    return typeof value === 'function' && gridSuppliedFilterParams.has(value);
}

type FilterParamsDefArgs = {
    formatValue: DataTypeFormatValueFunc;
    t: LocaleTextFunc;
    dataTypeDefinition: CoreDataTypeDefinition;
};

type FilterParamCallback<P extends ISimpleFilterParams, V = string> = (
    args: FilterParamsDefArgs
) => ISetFilterParams<any, V> | P | undefined;

type FilterParamsDefMap = CheckDataTypes<{
    number: FilterParamCallback<INumberFilterParams, number>;
    bigint: FilterParamCallback<IBigIntFilterParams, bigint>;
    boolean: FilterParamCallback<ITextFilterParams, boolean>;
    date: FilterParamCallback<IDateFilterParams, Date>;
    dateString: FilterParamCallback<IDateFilterParams>;
    dateTime: FilterParamCallback<IDateFilterParams, Date>;
    dateTimeString: FilterParamCallback<IDateFilterParams>;
    text: FilterParamCallback<ITextFilterParams>;
    object: FilterParamCallback<ITextFilterParams, any>;
}>;

const BOOLEAN_FILTER_OPTIONS: (string | IFilterOptionDef)[] = [
    'empty',
    {
        displayKey: 'true',
        displayName: 'True',
        predicate: (_filterValues: any[], cellValue: any) => cellValue,
        numberOfInputs: 0,
    },
    {
        displayKey: 'false',
        displayName: 'False',
        predicate: (_filterValues: any[], cellValue: any) => cellValue === false,
        numberOfInputs: 0,
    },
];

/**
 * Whether the list is still exactly what the grid supplied for the cell data type. Content rather than
 * identity, so a list edited after the fact reads as the column's and both filters go on offering the same.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export function _isGridSuppliedFilterOptions(filterOptions: unknown): boolean {
    if (!Array.isArray(filterOptions) || filterOptions.length !== BOOLEAN_FILTER_OPTIONS.length) {
        return false;
    }
    for (let i = 0, len = BOOLEAN_FILTER_OPTIONS.length; i < len; ++i) {
        if (filterOptions[i] !== BOOLEAN_FILTER_OPTIONS[i]) {
            return false;
        }
    }
    return true;
}

// using an object here to enforce dev to not forget to implement new types as they are added
const filterParamsForEachDataType: FilterParamsDefMap = {
    number: () => undefined,
    bigint: () => undefined,
    boolean: () => ({
        maxNumConditions: 1,
        debounceMs: 0,
        filterOptions: BOOLEAN_FILTER_OPTIONS,
    }),
    date: () => ({ isValidDate: gridSuppliedIsValidDate }),
    dateString: ({ dataTypeDefinition }) => ({
        comparator: gridSupplied((filterDate: Date, cellValue: string | undefined) => {
            const cellAsDate = (dataTypeDefinition as DateStringDataTypeDefinition).dateParser!(cellValue)!;
            if (cellValue == null || cellAsDate < filterDate) {
                return -1;
            }
            if (cellAsDate > filterDate) {
                return 1;
            }
            return 0;
        }),
        isValidDate: gridSupplied(
            (value: any) =>
                typeof value === 'string' &&
                isValidDate((dataTypeDefinition as DateStringDataTypeDefinition).dateParser!(value))
        ),
    }),
    dateTime: (args) => filterParamsForEachDataType.date(args),
    dateTimeString: (args) => filterParamsForEachDataType.dateString(args),
    object: () => undefined,
    text: () => undefined,
};

/** The path getter is handed the raw cell value, so anything but a `Date` has no parts. */
function dateParts(value: unknown, includeTime?: boolean): string[] | null {
    return value instanceof Date ? _getDateParts(value, includeTime) : null;
}

// using an object here to enforce dev to not forget to implement new types as they are added
const setFilterParamsForEachDataType: FilterParamsDefMap = {
    number: () => ({ comparator: setFilterNumberComparator }),
    bigint: () => ({ comparator: setFilterBigIntComparator }),
    boolean: ({ t }) => ({
        valueFormatter: (params: ValueFormatterParams<any, boolean>) => {
            const value = params.value;
            if (_isBlank(value)) {
                return t('blanks', '(Blanks)');
            }
            return t(String(value), value ? 'True' : 'False');
        },
    }),
    date: ({ formatValue, t }) => ({
        valueFormatter: (params: ValueFormatterParams) => formatValue(params) || t('blanks', '(Blanks)'),
        treeList: true,
        treeListFormatter: (pathKey: string | null, level: number) => {
            if (pathKey === 'NaN') {
                return t('invalidDate', 'Invalid Date');
            }
            if (level === 1 && pathKey != null) {
                const monthKey = MONTH_KEYS[Number(pathKey) - 1];
                return t(monthKey, MONTH_LOCALE_TEXT[monthKey]);
            }
            return pathKey ?? t('blanks', '(Blanks)');
        },
        treeListPathGetter: (date: Date | null) => dateParts(date, false),
    }),
    dateString: ({ formatValue, dataTypeDefinition, t }) => ({
        valueFormatter: (params: ValueFormatterParams) => formatValue(params) || t('blanks', '(Blanks)'),
        treeList: true,
        treeListPathGetter: (value: string | null) =>
            _getDateParts((dataTypeDefinition as DateStringDataTypeDefinition).dateParser!(value ?? undefined), false),
        treeListFormatter: (pathKey: string | null, level: number) => {
            if (level === 1 && pathKey != null) {
                const monthKey = MONTH_KEYS[Number(pathKey) - 1];
                return t(monthKey, MONTH_LOCALE_TEXT[monthKey]);
            }
            return pathKey ?? t('blanks', '(Blanks)');
        },
    }),
    dateTime: (args) => {
        const params = setFilterParamsForEachDataType.date(args) as ISetFilterParams<any, Date>;
        params.treeListPathGetter = (date: Date | null) => dateParts(date);
        return params;
    },
    dateTimeString(args) {
        const convertToDate = (args.dataTypeDefinition as DateStringDataTypeDefinition).dateParser!;
        const params = setFilterParamsForEachDataType.dateString(args) as ISetFilterParams;
        params.treeListPathGetter = (value: string | null) => _getDateParts(convertToDate(value ?? undefined));
        return params;
    },
    object: ({ formatValue, t }) => ({
        valueFormatter: (params: ValueFormatterParams) => formatValue(params) || t('blanks', '(Blanks)'),
    }),
    text: () => undefined,
};

// one set per data type definition (its `formatValue`), so a column defined again gets equal params
const filterParamsCache = new WeakMap<DataTypeFormatValueFunc, any>();
const setFilterParamsCache = new WeakMap<DataTypeFormatValueFunc, any>();

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getFilterParamsForDataType(
    filter: string,
    existingFilterParams: any,
    existingFilterValueGetter: string | ValueGetterFunc | undefined,
    dataTypeDefinition: CoreDataTypeDefinition,
    formatValue: DataTypeFormatValueFunc,
    beans: BeanCollection,
    translate: LocaleTextFunc
): { filterParams?: any; filterValueGetter?: string | ValueGetterFunc } {
    let filterValueGetter: string | ValueGetterFunc | undefined = existingFilterValueGetter;
    const usingSetFilter = filter === 'agSetColumnFilter';
    const baseDataType = dataTypeDefinition.baseDataType;
    if (!filterValueGetter && baseDataType === 'object' && !usingSetFilter) {
        filterValueGetter = beans.dataTypeSvc?.objectFilterValueGetter;
    }
    // a function is laid over the data type's params when its filter is resolved
    if (typeof existingFilterParams === 'function') {
        return { filterParams: existingFilterParams, filterValueGetter };
    }
    const paramsCache = usingSetFilter ? setFilterParamsCache : filterParamsCache;
    let gridParams = paramsCache.get(formatValue);
    if (gridParams === undefined) {
        const filterParamsMap = usingSetFilter ? setFilterParamsForEachDataType : filterParamsForEachDataType;
        gridParams = filterParamsMap[baseDataType]({ dataTypeDefinition, formatValue, t: translate }) ?? null;
        paramsCache.set(formatValue, gridParams);
    }
    const hasExistingParams = typeof existingFilterParams === 'object';
    let filterParams: any;
    if (gridParams !== null) {
        // a copy per column, the grid's list too, so editing what one colDef carries cannot reach the others
        filterParams = { ...gridParams, ...(hasExistingParams ? existingFilterParams : undefined) };
        const filterOptions = filterParams.filterOptions;
        if (filterOptions !== undefined && filterOptions === gridParams.filterOptions) {
            filterParams.filterOptions = [...filterOptions];
        }
    } else if (hasExistingParams) {
        filterParams = { ...existingFilterParams };
    }
    return { filterParams, filterValueGetter };
}

const defaultFilters: Record<BaseCellDataType, UserComponentName> = {
    boolean: 'agTextColumnFilter',
    date: 'agDateColumnFilter',
    dateString: 'agDateColumnFilter',
    dateTime: 'agDateColumnFilter',
    dateTimeString: 'agDateColumnFilter',
    bigint: 'agBigIntColumnFilter',
    number: 'agNumberColumnFilter',
    object: 'agTextColumnFilter',
    text: 'agTextColumnFilter',
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getDefaultSimpleFilter(cellDataType?: BaseCellDataType): string {
    return defaultFilters[cellDataType ?? 'text'];
}
