import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { it, vi } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { FormulaModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DST_TIMES, local, localIso } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const NOW = '2020-10-10T23:30:00Z';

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

    // AG-19889
    it('date arithmetic uses calendar days', async () => {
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
            bAfterA: { value: `=${B}>${A}` },
            typedDate: { value: `=${A}+90`, cellDataType: 'date' },
            typedDateTime: { value: `=${A}+90`, cellDataType: 'dateTime' },
        });
        const today = new Date(NOW);
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);
        const expected = {
            today: today.toISOString(),
            todayPlusOne: tomorrow.toISOString(),
            aPlus90: local(2020, 11, 30).toISOString(),
            bMinus90: local(2020, 9, 1).toISOString(),
            bMinusA: 90,
            sumAOne: local(2020, 9, 2).toISOString(),
            formattedDate: '2020-11-30',
            formattedDateTime: '2020-11-30T00:00:00',
        };
        expect({
            today: iso('today'),
            todayPlusOne: iso('todayPlusOne'),
            aPlus90: iso('aPlus90'),
            bMinus90: iso('bMinus90'),
            bMinusA: raw('bMinusA'),
            sumAOne: iso('sumAOne'),
            formattedDate: formatted('typedDate'),
            formattedDateTime: formatted('typedDateTime'),
        }).toEqual(expected);
        expect(raw('bAfterA')).toBe(true);
        expect(formatted('aPlus90')).toBe((raw('aPlus90') as Date).toString());
    });

    it('AVERAGE and MEDIAN of dates are exact calendar dates', async () => {
        const { raw } = await createFormulaGrid({
            a: { value: local(2020, 9, 1) },
            b: { value: local(2020, 11, 30) },
            c: { value: local(2020, 10, 10) },
            averageAB: { value: `=AVERAGE(${A},${B})` },
            medianAB: { value: `=MEDIAN(${A},${B})` },
            medianABC: { value: `=MEDIAN(${A},${B},REF(COLUMN("c"),ROW("r")))` },
        });
        expect(raw('averageAB')).toEqual(local(2020, 10, 16));
        expect(raw('medianAB')).toEqual(local(2020, 10, 16));
        expect(raw('medianABC')).toEqual(local(2020, 10, 10));
    });

    it('date arithmetic keeps the time of day to the millisecond', async () => {
        const { raw } = await createFormulaGrid({
            a: { value: new Date(2020, 9, 10, 23, 30, 15, 123) },
            b: { value: local(2020, 11, 30) },
            aPlusOne: { value: `=${A}+1` },
            bMinusA: { value: `=${B}-${A}` },
        });
        expect(raw('aPlusOne')).toEqual(new Date(2020, 9, 11, 23, 30, 15, 123));
        const wallClockDays = (Date.UTC(2020, 10, 30) - Date.UTC(2020, 9, 10, 23, 30, 15, 123)) / 86400000;
        expect(raw('bMinusA')).toBeCloseTo(wallClockDays, 9);
    });

    it('date arithmetic handles years before 100', async () => {
        const yearFifty = new Date(0);
        yearFifty.setFullYear(50, 0, 1);
        yearFifty.setHours(0, 0, 0, 0);
        const { raw } = await createFormulaGrid({
            a: { value: yearFifty },
            aPlusOne: { value: `=${A}+1` },
        });
        const result = raw('aPlusOne') as Date;
        expect([result.getFullYear(), result.getMonth(), result.getDate(), result.getHours()]).toEqual([50, 0, 2, 0]);
    });

    const dst = DST_TIMES[timezone];
    it.skipIf(!dst)('date arithmetic keeps the wall clock across DST changes', async () => {
        const gap = new Date(dst!.gap);
        const overlap = new Date(dst!.overlap);
        const { raw } = await createFormulaGrid({
            a: { value: gap },
            b: { value: overlap },
            gapPlusOne: { value: `=${A}+1` },
            gapDifference: { value: `=(${A}+1)-${A}` },
            overlapRoundTrip: { value: `=${B}+1-1` },
        });
        const gapNextDay = new Date(gap);
        gapNextDay.setDate(gap.getDate() + 1);
        expect(localIso(raw('gapPlusOne') as Date, true)).toBe(localIso(gapNextDay, true));
        expect(raw('gapDifference')).toBe(1);
        expect(localIso(raw('overlapRoundTrip') as Date, true)).toBe(localIso(overlap, true));
    });

    // AG-19889
    it.fails('AVERAGE displays a formatted date', async () => {
        const { formatted } = await createFormulaGrid({
            a: { value: local(2020, 9, 1) },
            b: { value: local(2020, 11, 30) },
            averageAB: { value: `=AVERAGE(${A},${B})` },
        });
        expect(formatted('averageAB')).toBe('2020-10-16');
    });
    // AG-19889
    it.fails('formulas treat string date types as dates', async () => {
        const { raw } = await createFormulaGrid({
            dateString: { value: '2020-10-10', cellDataType: 'dateString' },
            dateTimeString: { value: DATE_STRINGS.utc, cellDataType: 'dateTimeString' },
            dateStringPlusOne: { value: '=REF(COLUMN("dateString"),ROW("r"))+1' },
            dateTimeStringPlusOne: { value: '=REF(COLUMN("dateTimeString"),ROW("r"))+1' },
            min: { value: '=MIN(REF(COLUMN("dateString"),ROW("r")),REF(COLUMN("dateTimeString"),ROW("r")))' },
        });

        expect(raw('dateStringPlusOne')).toEqual(local(2020, 10, 11));
        expect(raw('dateTimeStringPlusOne')).toEqual(new Date('2020-10-11T23:30:00Z'));
        expect(raw('min')).toEqual(local(2020, 10, 10));
    });
});
