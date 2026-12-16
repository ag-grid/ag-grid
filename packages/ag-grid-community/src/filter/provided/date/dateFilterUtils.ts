import { _parseDateTimeFromString, _serialiseDate } from 'ag-stack';

import type { BeanCollection } from '../../../context/context';
import type { ColDef } from '../../../entities/colDef';
import type { GridOptionsService } from '../../../gridOptionsService';
import { _isTimezoneConversionEnabled } from '../../../gridOptionsUtils';
import type { Tuple } from '../iSimpleFilter';
import type { OptionsFactory } from '../optionsFactory';
import { getNumberOfInputs } from '../simpleFilterUtils';
import type { DateFilterModel, IDateFilterParams } from './iDateFilter';

/** Whether this filter's model values hold a time: `includeTime`, else whether the column's data type does. */
export function getDateFilterIncludesTime(beans: BeanCollection, params: IDateFilterParams, colDef: ColDef): boolean {
    return params.includeTime ?? beans.dataTypeSvc?.getDateIncludesTimeFlag(colDef.cellDataType) ?? true;
}

/**
 * Reads a `dateFrom` / `dateTo` value of a Date Filter model. With `enableTimezoneConversion`, a value ending in `Z`
 * or an offset is read as that instant; any other value is local time.
 */
export function parseDateFilterModelValue(
    gos: GridOptionsService,
    value: string | null | undefined,
    skipValidation?: boolean
): Date | null {
    return _parseDateTimeFromString(value, undefined, skipValidation, _isTimezoneConversionEnabled(gos));
}

/**
 * Writes a date as a `dateFrom` / `dateTo` value of a Date Filter model. With `enableTimezoneConversion`, a value with a
 * time is the ISO 8601 UTC string of `Date.toISOString()`.
 */
export function serialiseDateFilterModelValue(
    gos: GridOptionsService,
    date: Date | null,
    includeTime: boolean,
    separator?: string
): string | null {
    if (date && includeTime && _isTimezoneConversionEnabled(gos)) {
        return date.toISOString();
    }
    return _serialiseDate(date, includeTime, separator);
}

export function mapValuesFromDateFilterModel(
    filterModel: DateFilterModel | null,
    optionsFactory: OptionsFactory,
    gos: GridOptionsService
): Tuple<Date> {
    // unlike the other filters, we do two things here:
    // 1) allow for different attribute names (same as done for other filters) (eg the 'from' and 'to'
    //    are in different locations in Date and Number filter models)
    // 2) convert the type (because Date filter uses Dates, however model is 'string')
    //
    // NOTE: Without `enableTimezoneConversion`, the model holds local time with no timezone, so the
    //       dates recreated here are local. With it, a model value ending in `Z` or an offset is read
    //       as that instant.
    const { dateFrom, dateTo, type } = filterModel ?? {};
    return [
        (dateFrom && parseDateFilterModelValue(gos, dateFrom, true)) || null,
        (dateTo && parseDateFilterModelValue(gos, dateTo, true)) || null,
    ].slice(0, getNumberOfInputs(type, optionsFactory));
}
