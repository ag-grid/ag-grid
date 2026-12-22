import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { vi } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { FormulaModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in date handling in formulas today, in every test zone. `TODAY()` is local midnight. Arithmetic turns a `Date`
 * into `getTime() / 86400000` days and back, so `date + n` adds `n` whole 24-hour days, and `date - date` is fractional
 * when a DST change lies between them. The clock is fixed at `2020-10-10T23:30:00Z`.
 */

const NOW = '2020-10-10T23:30:00Z';

/** Each formula's raw result as an ISO instant (`Date`s) or as is, with `a` = local 1 September, `b` = local 30 November. */
interface FormulaResults {
    /** `TODAY()`: local midnight of the local date at {@link NOW}, which is already 11 October from London east. */
    today: string;
    /** `TODAY()+1`: 24 hours later, local midnight the next day (no zone changes DST in between). */
    todayPlusOne: string;
    /** `a+90`: 90 × 24 hours, so a DST change in between moves the local time off midnight. */
    aPlus90: string;
    /** `b-90`. */
    bMinus90: string;
    /** `b-a` in days. */
    bMinusA: number;
    /** `SUM(a,1)`: local midnight on 2 September in every zone (no DST change in between). */
    sumAOne: string;
    /** `AVERAGE(a,b)`. */
    averageAB: string;
    /** `a+90` in a `date` column and in a `dateTime` column, formatted. */
    formattedDate: string;
    formattedDateTime: string;
}

const RESULTS: Record<TestTimezone, FormulaResults> = {
    UTC: {
        today: '2020-10-10T00:00:00.000Z',
        todayPlusOne: '2020-10-11T00:00:00.000Z',
        aPlus90: '2020-11-30T00:00:00.000Z',
        bMinus90: '2020-09-01T00:00:00.000Z',
        bMinusA: 90,
        sumAOne: '2020-09-02T00:00:00.000Z',
        averageAB: '2020-10-16T00:00:00.000Z',
        formattedDate: '2020-11-30',
        formattedDateTime: '2020-11-30T00:00:00',
    },
    // current behaviour: across the November DST change, `a+90` lands at local 23:00 the day before, and `b-a` is
    // 90 days and one hour.
    'America/New_York': {
        today: '2020-10-10T04:00:00.000Z',
        todayPlusOne: '2020-10-11T04:00:00.000Z',
        aPlus90: '2020-11-30T04:00:00.000Z',
        bMinus90: '2020-09-01T05:00:00.000Z',
        bMinusA: 90.04166666666424,
        sumAOne: '2020-09-02T04:00:00.000Z',
        averageAB: '2020-10-16T04:30:00.000Z',
        formattedDate: '2020-11-29',
        formattedDateTime: '2020-11-29T23:00:00',
    },
    // current behaviour: `AVERAGE` loses a millisecond to floating-point error (`…:59.999Z`).
    'Europe/London': {
        today: '2020-10-10T23:00:00.000Z',
        todayPlusOne: '2020-10-11T23:00:00.000Z',
        aPlus90: '2020-11-29T23:00:00.000Z',
        bMinus90: '2020-09-01T00:00:00.000Z',
        bMinusA: 90.04166666666788,
        sumAOne: '2020-09-01T23:00:00.000Z',
        averageAB: '2020-10-15T23:29:59.999Z',
        formattedDate: '2020-11-29',
        formattedDateTime: '2020-11-29T23:00:00',
    },
    'Asia/Kolkata': {
        today: '2020-10-10T18:30:00.000Z',
        todayPlusOne: '2020-10-11T18:30:00.000Z',
        aPlus90: '2020-11-29T18:30:00.000Z',
        bMinus90: '2020-08-31T18:30:00.000Z',
        bMinusA: 90,
        sumAOne: '2020-09-01T18:30:00.000Z',
        averageAB: '2020-10-15T18:30:00.000Z',
        formattedDate: '2020-11-30',
        formattedDateTime: '2020-11-30T00:00:00',
    },
    // current behaviour: across the September DST change, `a+90` lands at local 01:00, and `b-a` is one hour short of
    // 90 days.
    'Pacific/Auckland': {
        today: '2020-10-10T11:00:00.000Z',
        todayPlusOne: '2020-10-11T11:00:00.000Z',
        aPlus90: '2020-11-29T12:00:00.000Z',
        bMinus90: '2020-08-31T11:00:00.000Z',
        bMinusA: 89.95833333333212,
        sumAOne: '2020-09-01T12:00:00.000Z',
        averageAB: '2020-10-15T11:29:59.999Z',
        formattedDate: '2020-11-30',
        formattedDateTime: '2020-11-30T01:00:00',
    },
    'America/Santiago': {
        today: '2020-10-10T03:00:00.000Z',
        todayPlusOne: '2020-10-11T03:00:00.000Z',
        aPlus90: '2020-11-30T04:00:00.000Z',
        bMinus90: '2020-09-01T03:00:00.000Z',
        bMinusA: 89.95833333333212,
        sumAOne: '2020-09-02T04:00:00.000Z',
        averageAB: '2020-10-16T03:30:00.000Z',
        formattedDate: '2020-11-30',
        formattedDateTime: '2020-11-30T01:00:00',
    },
};

const A = 'REF(COLUMN("a"),ROW("r"))';
const B = 'REF(COLUMN("b"),ROW("r"))';

describeInTimezones('date lock-in: formulas', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, FormulaModule] });

    afterEach(() => {
        gridsManager.reset();
        vi.useRealTimers();
    });

    async function createFormulaGrid(columns: Record<string, { value: unknown; cellDataType?: string }>) {
        const api: GridApi = await gridsManager.createGridAndWait('formulas', {
            defaultColDef: { allowFormula: true },
            getRowId: (params) => params.data.id,
            columnDefs: Object.entries(columns).map(([field, { cellDataType }]) => ({ field, cellDataType })),
            rowData: [{ id: 'r', ...Object.fromEntries(Object.entries(columns).map(([f, { value }]) => [f, value])) }],
        });
        await asyncSetTimeout(0);
        const rowNode = api.getRowNode('r')!;
        const raw = (colKey: string) => api.getCellValue({ rowNode, colKey });
        const iso = (colKey: string) => (raw(colKey) as Date).toISOString();
        const formatted = (colKey: string) => api.getCellValue({ rowNode, colKey, useFormatter: true });
        return { raw, iso, formatted };
    }

    test('date arithmetic works in whole 24-hour days', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(NOW));
        const { raw, iso, formatted } = await createFormulaGrid({
            a: { value: local(2020, 9, 1) },
            b: { value: local(2020, 11, 30) },
            today: { value: '=TODAY()' },
            todayPlusOne: { value: '=TODAY()+1' },
            aPlus90: { value: `=${A}+90` },
            bMinus90: { value: `=${B}-90` },
            bMinusA: { value: `=${B}-${A}` },
            sumAOne: { value: `=SUM(${A},1)` },
            averageAB: { value: `=AVERAGE(${A},${B})` },
            bAfterA: { value: `=${B}>${A}` },
            typedDate: { value: `=${A}+90`, cellDataType: 'date' },
            typedDateTime: { value: `=${A}+90`, cellDataType: 'dateTime' },
        });
        const expected = RESULTS[timezone];

        expect({
            today: iso('today'),
            todayPlusOne: iso('todayPlusOne'),
            aPlus90: iso('aPlus90'),
            bMinus90: iso('bMinus90'),
            bMinusA: raw('bMinusA'),
            sumAOne: iso('sumAOne'),
            averageAB: iso('averageAB'),
            formattedDate: formatted('typedDate'),
            formattedDateTime: formatted('typedDateTime'),
        }).toEqual(expected);
        expect(raw('bAfterA')).toBe(true);
        // current behaviour: a formula `Date` in a column without a date type displays with `Date.toString()`.
        expect(formatted('aPlus90')).toBe((raw('aPlus90') as Date).toString());
    });

    test('string dates are not dates to formulas', async () => {
        const { raw } = await createFormulaGrid({
            dateString: { value: '2020-10-10', cellDataType: 'dateString' },
            dateTimeString: { value: DATE_STRINGS.utc, cellDataType: 'dateTimeString' },
            dateStringPlusOne: { value: '=REF(COLUMN("dateString"),ROW("r"))+1' },
            dateTimeStringPlusOne: { value: '=REF(COLUMN("dateTimeString"),ROW("r"))+1' },
            min: { value: '=MIN(REF(COLUMN("dateString"),ROW("r")),REF(COLUMN("dateTimeString"),ROW("r")))' },
        });

        // current behaviour: `dateString` and `dateTimeString` cells stay strings, so arithmetic on them gives #VALUE!
        // and MIN returns the `dateString` text as is.
        expect(raw('dateStringPlusOne')).toBe('#VALUE!');
        expect(raw('dateTimeStringPlusOne')).toBe('#VALUE!');
        expect(raw('min')).toBe('2020-10-10');
    });
});
