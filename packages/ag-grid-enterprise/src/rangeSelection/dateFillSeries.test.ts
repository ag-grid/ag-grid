import { _parseDateTimeFromString, _serialiseDate } from 'ag-stack';

import type { AgColumn, DataTypeDefinition } from 'ag-grid-community';

import { getDateFillValue } from './dateFillSeries';

describe('getDateFillValue', () => {
    const column = {} as AgColumn;
    const definition = { baseDataType: 'dateString' } as DataTypeDefinition;
    const dataTypeSvc = {
        getDataTypeDefinition: () => definition,
        getDateParserFunction: () => (value: string | undefined) => _parseDateTimeFromString(value) ?? undefined,
        getDateFormatterFunction: () => (value: Date | undefined) => _serialiseDate(value ?? null, false) ?? undefined,
    };
    /** The fill value at `position`, after the `sources` and the cells filled before it. */
    const fill = (sources: string[], position: number, altStep?: number) => {
        const filled = Array(position - sources.length).fill({ value: null, column });
        return getDateFillValue({
            dataTypeSvc,
            column,
            values: [...sources.map((value) => ({ value, column })), ...filled],
            sourceCount: sources.length,
            altStep,
        });
    };

    test('a series whose sources run backwards continues backwards', () => {
        expect(fill(['2020-10-11', '2020-10-10'], 2)).toBe('2020-10-09');
        expect(fill(['2020-10-11', '2020-10-10'], 3)).toBe('2020-10-08');
    });

    test('Alt steps a single date back one day per cell', () => {
        expect(fill(['2020-10-10T23:30:00'], 1, -1)).toBe('2020-10-09T23:30:00');
        expect(fill(['2020-10-10T23:30:00'], 2, -1)).toBe('2020-10-08T23:30:00');
    });

    test('a series that would leave four-digit years is not continued', () => {
        expect(fill(['9999-12-30', '9999-12-31'], 2)).toBeUndefined();
    });

    test('a date-time series with fractional seconds continues at their precision', () => {
        expect(fill(['2020-10-10T12:00:00.100Z', '2020-10-10T12:00:00.200Z'], 2)).toBe('2020-10-10T12:00:00.300Z');
        expect(fill(['2020-10-10T12:00:00.9', '2020-10-10T12:00:01.0'], 3)).toBe('2020-10-10T12:00:01.2');
        expect(fill(['2020-10-10T23:59:59.750', '2020-10-10T23:59:59.875'], 2)).toBe('2020-10-11T00:00:00.000');
    });
});
