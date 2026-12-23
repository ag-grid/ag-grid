import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { it, vi } from 'vitest';

import type { ColDef, DataTypeDefinition, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, CsvExportModule } from 'ag-grid-community';
import { CalculatedColumnsModule, FormulaModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DST_TIMES, local, localIso } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const NOW = '2020-10-10T23:30:00Z';

const A = 'REF(COLUMN("a"),ROW("r"))';
const B = 'REF(COLUMN("b"),ROW("r"))';
const DS = 'REF(COLUMN("ds"),ROW("r"))';
const DS2 = 'REF(COLUMN("ds2"),ROW("r"))';
const DTS = 'REF(COLUMN("dts"),ROW("r"))';
const DC = 'REF(COLUMN("dc"),ROW("r"))';

describeInTimezones('date lock-in: formulas', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, CsvExportModule, FormulaModule, CalculatedColumnsModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.useRealTimers();
    });

    async function createFormulaGrid(
        columns: Record<string, { value?: unknown } & ColDef>,
        gridOptions: GridOptions = {}
    ) {
        const api: GridApi = await gridsManager.createGridAndWait('formulas', {
            defaultColDef: { allowFormula: true },
            getRowId: (params) => params.data.id,
            columnDefs: Object.entries(columns).map(([colId, { value: _value, ...colDef }]) =>
                colDef.calculatedExpression ? { colId, ...colDef } : { field: colId, ...colDef }
            ),
            rowData: [{ id: 'r', ...Object.fromEntries(Object.entries(columns).map(([f, { value }]) => [f, value])) }],
            ...gridOptions,
        });
        await asyncSetTimeout(0);
        const rowNode = api.getRowNode('r')!;
        const raw = (colKey: string) => api.getCellValue({ rowNode, colKey });
        const iso = (colKey: string) => (raw(colKey) as Date).toISOString();
        const formatted = (colKey: string) => api.getCellValue({ rowNode, colKey, useFormatter: true });
        return { api, rowNode, raw, iso, formatted };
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
        expect(formatted('aPlus90')).toBe('2020-11-30');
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
        expect(localIso(raw('aPlusOne') as Date, true)).toBe('0050-01-02T00:00:00');
    });

    const dst = DST_TIMES[timezone];
    it.skipIf(!dst)('date arithmetic keeps the wall clock across DST changes', async () => {
        const gap = new Date(dst!.gap);
        const overlap = new Date(dst!.overlap);
        // Santiago skips midnight, so its gap day starts at 01:00.
        const gapDay = new Date(gap.getFullYear(), gap.getMonth(), gap.getDate());
        const { raw } = await createFormulaGrid({
            a: { value: new Date(gap.getFullYear(), gap.getMonth(), gap.getDate() - 1) },
            b: { value: overlap },
            c: { value: gapDay },
            aPlusTwo: { value: `=${A}+2` },
            aPlusTwoMinusA: { value: `=(${A}+2)-${A}` },
            bPlusOne: { value: `=${B}+1` },
            cPlusOne: { value: '=REF(COLUMN("c"),ROW("r"))+1' },
            cPlusOneHour: { value: '=REF(COLUMN("c"),ROW("r"))+1/24' },
        });
        expect(raw('aPlusTwo')).toEqual(new Date(gap.getFullYear(), gap.getMonth(), gap.getDate() + 1));
        expect(raw('aPlusTwoMinusA')).toBe(2);
        const gapNextDay = new Date(gapDay);
        gapNextDay.setDate(gapDay.getDate() + 1);
        expect(raw('cPlusOne')).toEqual(gapNextDay);
        const gapDayPlusHour = new Date(gapDay);
        gapDayPlusHour.setHours(gapDay.getHours() + 1);
        expect(raw('cPlusOneHour')).toEqual(gapDayPlusHour);
        const overlapNextDay = new Date(overlap);
        overlapNextDay.setDate(overlap.getDate() + 1);
        expect(raw('bPlusOne')).toEqual(overlapNextDay);
    });

    // AG-19889
    it('AVERAGE displays a formatted date', async () => {
        const { formatted } = await createFormulaGrid({
            a: { value: local(2020, 9, 1) },
            b: { value: local(2020, 11, 30) },
            averageAB: { value: `=AVERAGE(${A},${B})` },
        });
        expect(formatted('averageAB')).toBe('2020-10-16');
    });

    it('formula Date results use the date format when the column has no date or user formatter', async () => {
        const average = `=AVERAGE(${A},${B})`;
        const plainDate = local(2020, 10, 16);
        const { api, rowNode, raw, formatted } = await createFormulaGrid({
            a: { value: local(2020, 9, 1) },
            b: { value: local(2020, 11, 30) },
            inferred: { value: average },
            noType: { value: average, cellDataType: false },
            text: { value: average, cellDataType: 'text' },
            boolean: { value: average, cellDataType: 'boolean' },
            number: { value: average, cellDataType: 'number' },
            date: { value: average, cellDataType: 'date' },
            dateTime: { value: average, cellDataType: 'dateTime' },
            userFormatter: { value: average, valueFormatter: () => 'user' },
            refData: { value: average, cellDataType: 'text', refData: { other: 'Other' } },
            plainDate: { value: plainDate, cellDataType: false },
        });
        expect({
            inferred: formatted('inferred'),
            noType: formatted('noType'),
            text: formatted('text'),
            boolean: formatted('boolean'),
            number: formatted('number'),
            date: formatted('date'),
            dateTime: formatted('dateTime'),
            userFormatter: formatted('userFormatter'),
            refData: formatted('refData'),
            plainDate: formatted('plainDate'),
        }).toEqual({
            inferred: '2020-10-16',
            noType: '2020-10-16',
            text: '2020-10-16',
            boolean: '2020-10-16',
            number: '2020-10-16',
            date: '2020-10-16',
            dateTime: localIso(raw('dateTime') as Date, true),
            userFormatter: 'user',
            refData: '',
            plainDate: plainDate.toString(),
        });
        expect(api.getDataAsCsv({ columnKeys: ['inferred'], skipColumnHeaders: true })).toBe('"2020-10-16"');

        rowNode.setDataValue('b', local(2020, 12, 30));
        expect(formatted('inferred')).toBe(localIso(raw('inferred') as Date));
        expect(formatted('inferred')).not.toBe('2020-10-16');
    });

    it('calculated column Date results use the date format', async () => {
        const { formatted } = await createFormulaGrid(
            {
                a: { value: local(2020, 9, 1) },
                nextDay: { calculatedExpression: '[a] + 1' },
            },
            { calculatedColumns: true }
        );
        expect(formatted('nextDay')).toBe('2020-09-02');
    });

    const stringDateColumns = () => ({
        ds: { value: '2020-10-10', cellDataType: 'dateString' },
        ds2: { value: '2020-10-12', cellDataType: 'dateString' },
        dts: { value: DATE_STRINGS.utc, cellDataType: 'dateTimeString' },
    });

    // AG-19889
    it('formulas treat string date types as dates', async () => {
        const { raw } = await createFormulaGrid({
            ...stringDateColumns(),
            dateStringPlusOne: { value: `=${DS}+1` },
            dateStringMinusOne: { value: `=${DS}-1` },
            dateTimeStringPlusOne: { value: `=${DTS}+1` },
            min: { value: `=MIN(${DS},${DTS})` },
            max: { value: `=MAX(${DS},${DTS})` },
            ifPlusOne: { value: `=IF(TRUE,${DS},${DS2})+1` },
        });

        expect(raw('dateStringPlusOne')).toEqual(local(2020, 10, 11));
        expect(raw('dateStringMinusOne')).toEqual(local(2020, 10, 9));
        // the column's dateParser drops the Z, so the value is local wall time
        expect(raw('dateTimeStringPlusOne')).toEqual(local(2020, 10, 11, 23, 30));
        expect(raw('min')).toEqual(local(2020, 10, 10));
        expect(raw('max')).toEqual(local(2020, 10, 10, 23, 30));
        expect(raw('ifPlusOne')).toEqual(local(2020, 10, 11));
    });

    it('aggregates read string dates as dates, and MIN/MAX of a range prefer dates over text', async () => {
        const range = 'REF(COLUMN("bad"),ROW("r"),COLUMN("numeric"),ROW("r"))';
        const { raw } = await createFormulaGrid({
            bad: { value: 'nope', cellDataType: 'dateString' },
            blank: { value: '', cellDataType: 'dateString' },
            ...stringDateColumns(),
            numeric: { value: '5', cellDataType: 'text' },
            sum: { value: `=SUM(${DS},1)` },
            lowerCaseSum: { value: `=sum(${DS},1)` },
            average: { value: `=AVERAGE(${DS},${DS2})` },
            count: { value: `=COUNT(${DS},${DTS})` },
            minRange: { value: `=MIN(${range})` },
            maxRange: { value: `=MAX(${range})` },
        });

        expect(raw('sum')).toEqual(local(2020, 10, 11));
        expect(raw('lowerCaseSum')).toEqual(local(2020, 10, 11));
        expect(raw('average')).toBeInstanceOf(Date);
        expect(raw('count')).toBe(2);
        expect(raw('minRange')).toEqual(local(2020, 10, 10));
        expect(raw('maxRange')).toEqual(local(2020, 10, 12));
    });

    it('a date result in a string date column is written in the column format', async () => {
        const dmy: DataTypeDefinition = {
            baseDataType: 'dateString',
            extendsDataType: 'dateString',
            dateParser: (value) => {
                const [day, month, year] = (value ?? '').split('/').map(Number);
                return year ? local(year, month, day) : undefined;
            },
            dateFormatter: (value) => value && `${value.getDate()}/${value.getMonth() + 1}/${value.getFullYear()}`,
        };
        const { raw, formatted } = await createFormulaGrid(
            {
                ...stringDateColumns(),
                dsPlusOne: { value: `=${DS}+1`, cellDataType: 'dateString' },
                dtsPlusOne: { value: `=${DTS}+1`, cellDataType: 'dateTimeString' },
                custom: { value: '11/10/2020', cellDataType: 'dmy' },
                custom2: { value: '2/10/2020', cellDataType: 'dmy' },
                customPlusOne: { value: '=REF(COLUMN("custom"),ROW("r"))+1', cellDataType: 'dmy' },
                chained: { value: '=REF(COLUMN("customPlusOne"),ROW("r"))+1' },
                customEqualsText: { value: '=REF(COLUMN("custom"),ROW("r"))="11/10/2020"' },
                customEqualsIsoText: { value: '=REF(COLUMN("custom"),ROW("r"))="2020-10-11"' },
                ifCustomEqualsText: { value: '=IF(TRUE,REF(COLUMN("custom"),ROW("r")),"")="11/10/2020"' },
                ifCustomBeforeToday: { value: '=IF(TRUE,REF(COLUMN("custom"),ROW("r")),"")<TODAY()' },
                customBeforeCustom2: { value: '=REF(COLUMN("custom"),ROW("r"))<REF(COLUMN("custom2"),ROW("r"))' },
                minEqualsCustom2: {
                    value: '=MIN(REF(COLUMN("custom"),ROW("r")),REF(COLUMN("custom2"),ROW("r")))=REF(COLUMN("custom2"),ROW("r"))',
                },
                customPlusOneAfter: { value: '=REF(COLUMN("custom"),ROW("r"))+1>REF(COLUMN("custom"),ROW("r"))' },
                customBeforeToday: { value: '=REF(COLUMN("custom"),ROW("r"))<TODAY()' },
            },
            { dataTypeDefinitions: { dmy } }
        );

        expect(raw('dsPlusOne')).toBe('2020-10-11');
        expect(formatted('dsPlusOne')).toBe('2020-10-11');
        expect(raw('dtsPlusOne')).toBe('2020-10-11T23:30:00');
        expect(formatted('dtsPlusOne')).toBe('2020-10-11T23:30:00');
        expect(raw('customPlusOne')).toBe('12/10/2020');
        expect(raw('chained')).toEqual(local(2020, 10, 13));
        expect(formatted('chained')).toBe('2020-10-13');
        expect({
            customEqualsText: raw('customEqualsText'),
            customEqualsIsoText: raw('customEqualsIsoText'),
            ifCustomEqualsText: raw('ifCustomEqualsText'),
            ifCustomBeforeToday: raw('ifCustomBeforeToday'),
            customBeforeCustom2: raw('customBeforeCustom2'),
            minEqualsCustom2: raw('minEqualsCustom2'),
            customPlusOneAfter: raw('customPlusOneAfter'),
            customBeforeToday: raw('customBeforeToday'),
        }).toEqual({
            customEqualsText: true,
            customEqualsIsoText: true,
            ifCustomEqualsText: true,
            ifCustomBeforeToday: true,
            customBeforeCustom2: false,
            minEqualsCustom2: true,
            customPlusOneAfter: true,
            customBeforeToday: true,
        });
    });

    it('comparisons treat string dates as dates and text uses still see the string', async () => {
        const { api, rowNode, raw } = await createFormulaGrid({
            ...stringDateColumns(),
            dsSame: { value: '2020-10-10', cellDataType: 'dateString' },
            dc: { value: local(2020, 10, 10), cellDataType: 'date' },
            dc2: { value: local(2020, 10, 10), cellDataType: 'date' },
            equalSameDay: { value: `=${DS}=REF(COLUMN("dsSame"),ROW("r"))` },
            equalOtherDay: { value: `=${DS}=${DS2}` },
            notEqual: { value: `=${DS}<>${DS2}` },
            equalLiteral: { value: `=${DS}="2020-10-10"` },
            afterLiteral: { value: `=${DS}>"2020-01-01"` },
            equalMidnight: { value: `=${DS}="2020-10-10T00:00:00"` },
            midnightEqual: { value: `="2020-10-10T00:00:00"=${DS}` },
            notEqualMidnight: { value: `=${DS}<>"2020-10-10T00:00:00"` },
            beforeMidnight: { value: `=${DS}<"2020-10-10T00:00:00"` },
            fromMidnight: { value: `=${DS}>="2020-10-10T00:00:00"` },
            untilMidnight: { value: `=${DS}<="2020-10-10T00:00:00"` },
            equalText: { value: `=${DS}="nope"` },
            beforeToday: { value: `=${DS}<TODAY()` },
            equalDate: { value: `=${DS}=${DC}` },
            afterDate: { value: `=${DS}>${DC}` },
            plusOneAfter: { value: `=${DS}+1>${DS}` },
            minEqual: { value: `=MIN(${DS},${DS2})=${DS}` },
            dateCellsEqual: { value: `=${DC}=REF(COLUMN("dc2"),ROW("r"))` },
            concat: { value: `=${DS}&"x"` },
            bare: { value: `=${DS}` },
            ifBare: { value: `=IF(TRUE,${DS},"")` },
            bareDts: { value: `=${DTS}`, cellDataType: 'dateTimeString' },
        });

        expect({
            equalSameDay: raw('equalSameDay'),
            equalOtherDay: raw('equalOtherDay'),
            notEqual: raw('notEqual'),
            equalLiteral: raw('equalLiteral'),
            afterLiteral: raw('afterLiteral'),
            equalMidnight: raw('equalMidnight'),
            midnightEqual: raw('midnightEqual'),
            notEqualMidnight: raw('notEqualMidnight'),
            beforeMidnight: raw('beforeMidnight'),
            fromMidnight: raw('fromMidnight'),
            untilMidnight: raw('untilMidnight'),
            equalText: raw('equalText'),
            beforeToday: raw('beforeToday'),
            equalDate: raw('equalDate'),
            afterDate: raw('afterDate'),
            plusOneAfter: raw('plusOneAfter'),
            minEqual: raw('minEqual'),
            dateCellsEqual: raw('dateCellsEqual'),
            concat: raw('concat'),
            bare: raw('bare'),
            ifBare: raw('ifBare'),
            bareDts: raw('bareDts'),
            plainCell: api.getCellValue({ rowNode, colKey: 'ds' }),
        }).toEqual({
            equalSameDay: true,
            equalOtherDay: false,
            notEqual: true,
            equalLiteral: true,
            afterLiteral: true,
            equalMidnight: true,
            midnightEqual: true,
            notEqualMidnight: false,
            beforeMidnight: false,
            fromMidnight: true,
            untilMidnight: true,
            equalText: false,
            beforeToday: true,
            equalDate: true,
            afterDate: false,
            plusOneAfter: true,
            minEqual: true,
            dateCellsEqual: true,
            concat: '2020-10-10x',
            bare: '2020-10-10',
            ifBare: '2020-10-10',
            bareDts: DATE_STRINGS.utc,
            plainCell: '2020-10-10',
        });
    });

    it('a comparison evaluates each operand once', async () => {
        const func = vi.fn(() => 'nope');
        const { raw } = await createFormulaGrid(
            {
                ...stringDateColumns(),
                nested: { value: `=(${DS}=NOPE())=(${DS}=TODAY())` },
            },
            { formulaFuncs: { NOPE: { func } } }
        );

        expect(raw('nested')).toBe(true);
        expect(func).toHaveBeenCalledTimes(1);
    });
});
