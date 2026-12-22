import type { AgColumn, GridOptionsService, IRowNode } from 'ag-grid-community';

import { AggFuncService } from '../aggregation/aggFuncService';
import { mock } from '../test-utils/mock';
import { numericOrNull, readAggScalar, unwrapAggValue } from './showValuesAsValueReaders';

const aggFuncSvc = new AggFuncService() as any;
aggFuncSvc.gos = mock<GridOptionsService>('get');
const avg = aggFuncSvc.getAggFunc('avg');
const aggregate = (values: unknown[]) => avg({ values } as any);

describe('show values as readers', () => {
    const date = new Date(Date.UTC(2020, 9, 10));
    const dateAvg = aggregate([date]);

    it('unwraps a date average to its Date', () => {
        expect(unwrapAggValue(dateAvg)).toEqual(date);
    });

    it('treats a date average as non-numeric', () => {
        expect(numericOrNull(dateAvg)).toBeNull();
        expect(
            readAggScalar({ aggData: { col: dateAvg } } as unknown as IRowNode, { colId: 'col' } as AgColumn)
        ).toBeNull();
    });

    it('still reads a numeric average', () => {
        const numberAvg = aggregate([1, 3]);

        expect(unwrapAggValue(numberAvg)).toBe(2);
        expect(numericOrNull(numberAvg)).toBe(2);
    });
});
