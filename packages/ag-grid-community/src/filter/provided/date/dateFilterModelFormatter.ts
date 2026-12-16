import { _dateToFormattedString } from 'ag-stack';

import type { AgColumn } from '../../../entities/agColumn';
import type { SharedFilterParams } from '../../../interfaces/iFilter';
import { translateFilterOptionKey } from '../../filterLocaleText';
import { SCALAR_FILTER_TYPE_KEYS, SimpleFilterModelFormatter } from '../simpleFilterModelFormatter';
import { isDateFilterModelTimezoneAware, parseDateFilterModelValue } from './dateFilterUtils';
import type { DateFilterModel, IDateFilterParams } from './iDateFilter';

export class DateFilterModelFormatter extends SimpleFilterModelFormatter<
    IDateFilterParams,
    typeof SCALAR_FILTER_TYPE_KEYS,
    Date
> {
    protected readonly filterTypeKeys = SCALAR_FILTER_TYPE_KEYS;
    protected override formatValue(value: Date | null = null): string {
        const { dataTypeSvc, valueSvc } = this.beans;
        const column = (this.filterParams as SharedFilterParams).column as AgColumn;
        const dateFormatFn = dataTypeSvc?.getDateFormatterFunction(column); // only exists for dateString.
        // dateString's value formatter requires a string; date's wants the original Date.
        const valueToFormat = dateFormatFn ? dateFormatFn(value ?? undefined) : value;
        return valueSvc.formatValue(column, null, valueToFormat) ?? '';
    }

    protected conditionToString(
        condition: DateFilterModel,
        forToolPanel: boolean,
        isRange: boolean,
        customDisplayKey: string | undefined,
        customDisplayName: string | undefined
    ): string {
        const { type } = condition;

        const { filterParams } = this;
        const column = (filterParams as SharedFilterParams).column as AgColumn;
        const timezoneAware = isDateFilterModelTimezoneAware(this.beans, filterParams, column.getColDef());
        const dateFrom = parseDateFilterModelValue(timezoneAware, condition.dateFrom);
        const dateTo = parseDateFilterModelValue(timezoneAware, condition.dateTo);

        const format = this.filterParams.inRangeFloatingFilterDateFormat;

        const formatDate = forToolPanel
            ? this.formatValue.bind(this)
            : (value: Date) => _dateToFormattedString(value, format);

        const formattedFrom = () => (dateFrom !== null ? formatDate(dateFrom) : 'null');
        const formattedTo = () => (dateTo !== null ? formatDate(dateTo) : 'null');

        if (dateFrom == null && dateTo == null) {
            return translateFilterOptionKey(this, type);
        }

        if (forToolPanel) {
            const valueForToolPanel = this.conditionForToolPanel(
                type,
                isRange,
                formattedFrom,
                formattedTo,
                customDisplayKey,
                customDisplayName
            );
            if (valueForToolPanel != null) {
                return valueForToolPanel;
            }
        }

        if (isRange) {
            return this.formatFloatingRange(formattedFrom(), formattedTo());
        }

        if (dateFrom != null) {
            return formatDate(dateFrom);
        }

        // cater for when the type doesn't need a value
        return translateFilterOptionKey(this, type);
    }
}
