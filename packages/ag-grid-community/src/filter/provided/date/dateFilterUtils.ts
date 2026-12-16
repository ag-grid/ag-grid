import { _parseDateTimeFromString, _serialiseDate } from 'ag-stack';

import type { BeanCollection } from '../../../context/context';
import type { AgColumn } from '../../../entities/agColumn';
import type { ColDef } from '../../../entities/colDef';
import { _isTimezoneConversionEnabled } from '../../../gridOptionsUtils';
import type { Column } from '../../../interfaces/iColumn';
import type { Tuple } from '../iSimpleFilter';
import type { OptionsFactory } from '../optionsFactory';
import { getNumberOfInputs } from '../simpleFilterUtils';
import type { DateFilterModel, IDateFilterParams } from './iDateFilter';

/** Whether this filter's model values hold a time: `includeTime`, else whether the column's data type does. */
export function getDateFilterIncludesTime(beans: BeanCollection, params: IDateFilterParams, colDef: ColDef): boolean {
    return params.includeTime ?? beans.dataTypeSvc?.getDateIncludesTimeFlag(colDef.cellDataType) ?? true;
}

/**
 * Whether this filter's model holds instants: with `enableTimezoneConversion`, when its values hold a time, by
 * `includeTime`, else by the column's base data type, inferred or extended. It then writes ISO 8601 UTC and reads a
 * value ending in `Z` or an offset as that instant; a `date` or `dateString` filter reads the date it names, as in v36.
 */
export function isDateFilterModelTimezoneAware(
    beans: BeanCollection,
    params: IDateFilterParams,
    column: Column
): boolean {
    const { gos, dataTypeSvc } = beans;
    if (!_isTimezoneConversionEnabled(gos)) {
        return false;
    }
    return (
        params.includeTime ??
        dataTypeSvc?.getDateIncludesTimeFlag(dataTypeSvc.getBaseDataType(column as AgColumn)) ??
        true
    );
}

/**
 * Reads a `dateFrom` / `dateTo` value of a Date Filter model. When `timezoneAware`, a value ending in `Z` or an offset
 * is read as that instant; any other value is local time.
 */
export function parseDateFilterModelValue(
    timezoneAware: boolean,
    value: string | null | undefined,
    skipValidation?: boolean
): Date | null {
    return _parseDateTimeFromString(value, undefined, skipValidation, timezoneAware);
}

/**
 * Writes a date as a `dateFrom` / `dateTo` value of a Date Filter model: when `timezoneAware`, the ISO 8601 UTC string
 * of `Date.toISOString()`.
 */
export function serialiseDateFilterModelValue(
    timezoneAware: boolean,
    date: Date | null,
    includeTime: boolean,
    separator?: string
): string | null {
    if (date && timezoneAware) {
        return date.toISOString();
    }
    return _serialiseDate(date, includeTime, separator);
}

export function mapValuesFromDateFilterModel(
    filterModel: DateFilterModel | null,
    optionsFactory: OptionsFactory,
    timezoneAware: boolean
): Tuple<Date> {
    // unlike the other filters, we do two things here:
    // 1) allow for different attribute names (same as done for other filters) (eg the 'from' and 'to'
    //    are in different locations in Date and Number filter models)
    // 2) convert the type (because Date filter uses Dates, however model is 'string')
    //
    // NOTE: Without `enableTimezoneConversion`, the model holds local time with no timezone, so the
    //       dates recreated here are local. With it, a datetime filter reads a model value ending in `Z`
    //       or an offset as that instant.
    const { dateFrom, dateTo, type } = filterModel ?? {};
    return [
        (dateFrom && parseDateFilterModelValue(timezoneAware, dateFrom, true)) || null,
        (dateTo && parseDateFilterModelValue(timezoneAware, dateTo, true)) || null,
    ].slice(0, getNumberOfInputs(type, optionsFactory));
}
