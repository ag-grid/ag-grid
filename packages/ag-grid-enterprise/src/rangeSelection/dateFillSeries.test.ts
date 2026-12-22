import { _parseDateTimeFromString, _serialiseDate } from 'ag-stack';

import type { AgColumn, DataTypeDefinition } from 'ag-grid-community';

import { getDateFillValue } from './dateFillSeries';

describe('getDateFillValue dragging up or left', () => {
    const column = {} as AgColumn;
    const definition = { baseDataType: 'dateString' } as DataTypeDefinition;
    const dataTypeSvc = {
        getDataTypeDefinition: () => definition,
        getDateParserFunction: () => (value: string | undefined) => _parseDateTimeFromString(value) ?? undefined,
        getDateFormatterFunction: () => (value: Date | undefined) => _serialiseDate(value ?? null, false) ?? undefined,
    };
    const fill = (values: string[], position: number, altStep?: number) =>
        getDateFillValue({
            dataTypeSvc,
            column,
            sources: values.map((value) => ({ value, column })),
            position,
            altStep,
        });

    test('a series whose sources run backwards continues backwards', () => {
        expect(fill(['2020-10-11', '2020-10-10'], 2)).toBe('2020-10-09');
        expect(fill(['2020-10-11', '2020-10-10'], 3)).toBe('2020-10-08');
    });

    test('Alt steps a single date back one day per cell', () => {
        expect(fill(['2020-10-10T23:30:00'], 1, -1)).toBe('2020-10-09T23:30:00');
        expect(fill(['2020-10-10T23:30:00'], 2, -1)).toBe('2020-10-08T23:30:00');
    });
});
