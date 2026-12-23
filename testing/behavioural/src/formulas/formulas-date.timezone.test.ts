import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { it, vi } from 'vitest';

import type { DataTypeDefinition, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { FormulaModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const NOW = '2020-10-10T23:30:00Z';

const A = 'REF(COLUMN("a"),ROW("r"))';
const B = 'REF(COLUMN("b"),ROW("r"))';
const DS = 'REF(COLUMN("ds"),ROW("r"))';
const DS2 = 'REF(COLUMN("ds2"),ROW("r"))';
const DTS = 'REF(COLUMN("dts"),ROW("r"))';
const DC = 'REF(COLUMN("dc"),ROW("r"))';

describeInTimezones('date lock-in: formulas', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, FormulaModule] });

    afterEach(() => {
        gridsManager.reset();
        vi.useRealTimers();
    });

    async function createFormulaGrid(
        columns: Record<string, { value: unknown; cellDataType?: string }>,
        gridOptions?: Pick<GridOptions, 'dataTypeDefinitions' | 'formulaFuncs'>
    ) {
        const api: GridApi = await gridsManager.createGridAndWait('formulas', {
            ...gridOptions,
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
        return { api, rowNode, raw, iso, formatted };
    }

    // AG-19889
    (timezone === 'UTC' || timezone === 'Asia/Kolkata' ? it : it.fails)(
        'date arithmetic uses calendar days',
        async () => {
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
        }
    );

    // AG-19889
    it.fails('AVERAGE displays a formatted date', async () => {
        const { formatted } = await createFormulaGrid({
            a: { value: local(2020, 9, 1) },
            b: { value: local(2020, 11, 30) },
            averageAB: { value: `=AVERAGE(${A},${B})` },
        });
        expect(formatted('averageAB')).toBe('2020-10-16');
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
        expect(raw('customPlusOne')).toBe('12/10/2020');
        expect(raw('chained')).toEqual(local(2020, 10, 13));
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
