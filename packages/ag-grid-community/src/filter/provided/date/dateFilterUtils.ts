import { _parseDateTimeFromString, _serialiseDate } from 'ag-stack';

import type { DataTypeService } from '../../../columns/dataTypeService';
import type { IFilterParams } from '../../../interfaces/iFilter';
import type { Tuple } from '../iSimpleFilter';
import type { OptionsFactory } from '../optionsFactory';
import { getNumberOfInputs } from '../simpleFilterUtils';
import type { DateFilterModel, IDateFilterParams } from './iDateFilter';

export function mapValuesFromDateFilterModel(
    filterModel: DateFilterModel | null,
    optionsFactory: OptionsFactory
): Tuple<Date> {
    // unlike the other filters, we do two things here:
    // 1) allow for different attribute names (same as done for other filters) (eg the 'from' and 'to'
    //    are in different locations in Date and Number filter models)
    // 2) convert the type (because Date filter uses Dates, however model is 'string')
    //
    // NOTE: The conversion of string to date also removes the timezone - i.e. when user picks
    //       a date from the UI, it will have timezone info in it. This is lost when creating
    //       the model. When we recreate the date again here, it's without a timezone.
    const { dateFrom, dateTo, type } = filterModel ?? {};
    return [
        (dateFrom && _parseDateTimeFromString(dateFrom, undefined, true)) || null,
        (dateTo && _parseDateTimeFromString(dateTo, undefined, true)) || null,
    ].slice(0, getNumberOfInputs(type, optionsFactory));
}

/** Serialises a date filter value into the model format, honouring `includeTime`, the cell data type and `useIsoSeparator`. */
export function serialiseDateFilterValue(
    date: Date | null,
    params: IDateFilterParams & Pick<IFilterParams, 'colDef'>,
    dataTypeSvc: DataTypeService | undefined
): string | null {
    const includeTime = params.includeTime ?? dataTypeSvc?.getDateIncludesTimeFlag(params.colDef.cellDataType) ?? true;
    return _serialiseDate(date, includeTime, params.useIsoSeparator ? 'T' : ' ');
}
