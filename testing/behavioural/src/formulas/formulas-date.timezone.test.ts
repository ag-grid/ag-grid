import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { it, vi } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, CsvExportModule } from 'ag-grid-community';
import { CalculatedColumnsModule, FormulaModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, local, localIso } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const NOW = '2020-10-10T23:30:00Z';

const A = 'REF(COLUMN("a"),ROW("r"))';
const B = 'REF(COLUMN("b"),ROW("r"))';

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
            expect(formatted('aPlus90')).toBe('2020-11-30');
        }
    );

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
