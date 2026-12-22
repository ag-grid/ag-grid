import { GridColumns, GridRows, TestGridsManager, applyTransactionChecked, asyncSetTimeout } from 'ag-test-utils';
import { vi } from 'vitest';
import type { MockInstance } from 'vitest';

import type { GridOptions, ICellRendererComp, ICellRendererParams, Module } from 'ag-grid-community';
import { ClientSideRowModelModule, TextEditorModule, _ColumnMoveModule, getGridElement } from 'ag-grid-community';
import { CellSelectionModule, FormulaModule } from 'ag-grid-enterprise';

const rowNumberRefreshBufferMs = 25;

describe('ag-grid formulas general behaviour', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            CellSelectionModule,
            FormulaModule,
            TextEditorModule,
            _ColumnMoveModule,
        ] as Module[],
    });

    let randomSpy: MockInstance | undefined;
    let usingFakeTimers = false;

    const useFakeTimers = () => {
        usingFakeTimers = true;
        vi.useFakeTimers();
    };

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        randomSpy?.mockRestore();
        randomSpy = undefined;
        if (usingFakeTimers) {
            vi.useRealTimers();
            usingFakeTimers = false;
        }
    });

    test.each([false, true])('preserves formula errors with a custom formatter: %s', (customFormatter) => {
        const api = gridsManager.createGrid('formula-error-formatting', {
            columnDefs: [
                {
                    field: 'value',
                    allowFormula: true,
                    cellDataType: 'number',
                    ...(customFormatter ? { valueFormatter: ({ value }) => `formatted ${value}` } : {}),
                },
                { field: 'ordinary', cellDataType: 'number' },
            ],
            rowData: [{ value: '=1 / 0', ordinary: '#DIV/0!' }],
        });
        const rowNode = api.getDisplayedRowAtIndex(0)!;
        const formatted = () => api.getCellValue({ rowNode, colKey: 'value', useFormatter: true });
        expect(formatted()).toBe('#DIV/0!');
        expect(api.getCellValue({ rowNode, colKey: 'ordinary', useFormatter: true })).toBe('Invalid Number');

        rowNode.setData({ value: '=2 * 3', ordinary: '#DIV/0!' });
        expect(formatted()).toBe(customFormatter ? 'formatted 6' : '6');

        rowNode.setData({ value: '="#DIV/0!"', ordinary: '#DIV/0!' });
        expect(formatted()).toBe(customFormatter ? 'formatted #DIV/0!' : 'Invalid Number');
    });

    test('constants and cell references evaluate correctly', async () => {
        const rowData = [
            { id: 'value-a1', value: 10 },
            { id: 'value-a2', value: 20 },
            { id: 'constant-pi', value: '=3.14' },
            { id: 'constant-hello', value: '="Hello"' },
            { id: 'constant-true', value: '=TRUE' },
            { id: 'relative-a1', value: '=REF(COLUMN("value"),ROW("value-a1"))' },
            { id: 'absolute-row-a$1', value: '=REF(COLUMN("value"),ROW("1",true))' },
            { id: 'absolute-col-$a1', value: '=REF(COLUMN("A",true),ROW("value-a1"))' },
            { id: 'absolute-both-$a$1', value: '=REF(COLUMN("A",true),ROW("1",true))' },
            { id: 'relative-a2', value: '=REF(COLUMN("value"),ROW("value-a2"))' },
            { id: 'absolute-row-a$2', value: '=REF(COLUMN("value"),ROW("2",true))' },
            { id: 'absolute-col-$a2', value: '=REF(COLUMN("A",true),ROW("value-a2"))' },
            { id: 'absolute-both-$a$2', value: '=REF(COLUMN("A",true),ROW("2",true))' },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [{ field: 'value' }],
        };

        const api = gridsManager.createGrid('formulas-constants', gridOptions);

        await asyncSetTimeout(rowNumberRefreshBufferMs);

        let gridRows = new GridRows(api, 'initial constants', {
            useFormatter: false,
        });
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:value-a1 row-number:"1" value:10
            ├── LEAF id:value-a2 row-number:"2" value:20
            ├── LEAF id:constant-pi row-number:"3" value:3.14
            ├── LEAF id:constant-hello row-number:"4" value:"Hello"
            ├── LEAF id:constant-true row-number:"5" value:true
            ├── LEAF id:relative-a1 row-number:"6" value:10
            ├── LEAF id:"absolute-row-a$1" row-number:"7" value:10
            ├── LEAF id:"absolute-col-$a1" row-number:"8" value:10
            ├── LEAF id:"absolute-both-$a$1" row-number:"9" value:10
            ├── LEAF id:relative-a2 row-number:"10" value:20
            ├── LEAF id:"absolute-row-a$2" row-number:"11" value:20
            ├── LEAF id:"absolute-col-$a2" row-number:"12" value:20
            └── LEAF id:"absolute-both-$a$2" row-number:"13" value:20
        `);

        const updatedRow2 = { ...rowData[1], value: 50 };
        applyTransactionChecked(api, { update: [updatedRow2] });
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        gridRows = new GridRows(api, 'after update', {
            useFormatter: false,
        });
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:value-a1 row-number:"1" value:10
            ├── LEAF id:value-a2 row-number:"2" value:50
            ├── LEAF id:constant-pi row-number:"3" value:3.14
            ├── LEAF id:constant-hello row-number:"4" value:"Hello"
            ├── LEAF id:constant-true row-number:"5" value:true
            ├── LEAF id:relative-a1 row-number:"6" value:10
            ├── LEAF id:"absolute-row-a$1" row-number:"7" value:10
            ├── LEAF id:"absolute-col-$a1" row-number:"8" value:10
            ├── LEAF id:"absolute-both-$a$1" row-number:"9" value:10
            ├── LEAF id:relative-a2 row-number:"10" value:50
            ├── LEAF id:"absolute-row-a$2" row-number:"11" value:50
            ├── LEAF id:"absolute-col-$a2" row-number:"12" value:50
            └── LEAF id:"absolute-both-$a$2" row-number:"13" value:50
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            └── value "Value" width:200
        `);
    });

    test('arithmetic and comparison operators produce expected results', async () => {
        const rowData = [
            {
                id: 'ops',
                A: 5,
                B: 2,
                C: 'Hi',
                add: '=REF(COLUMN("A"),ROW("ops"))+REF(COLUMN("B"),ROW("ops"))',
                subtract: '=REF(COLUMN("A"),ROW("ops"))-REF(COLUMN("B"),ROW("ops"))',
                multiply: '=REF(COLUMN("A"),ROW("ops"))*REF(COLUMN("B"),ROW("ops"))',
                divide: '=REF(COLUMN("A"),ROW("ops"))/REF(COLUMN("B"),ROW("ops"))',
                exponent: '=REF(COLUMN("A"),ROW("ops"))^REF(COLUMN("B"),ROW("ops"))',
                concat: '=REF(COLUMN("C"),ROW("ops"))&" there"',
                equal: '=REF(COLUMN("A"),ROW("ops"))=REF(COLUMN("B"),ROW("ops"))',
                notEqual: '=REF(COLUMN("A"),ROW("ops"))<>REF(COLUMN("B"),ROW("ops"))',
                greaterThan: '=REF(COLUMN("A"),ROW("ops"))>REF(COLUMN("B"),ROW("ops"))',
                lessThan: '=REF(COLUMN("A"),ROW("ops"))<REF(COLUMN("B"),ROW("ops"))',
                greaterThanOrEqual: '=REF(COLUMN("A"),ROW("ops"))>=REF(COLUMN("B"),ROW("ops"))',
                lessThanOrEqual: '=REF(COLUMN("A"),ROW("ops"))<=REF(COLUMN("B"),ROW("ops"))',
            },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [
                { field: 'A' },
                { field: 'B' },
                { field: 'C' },
                { field: 'add' },
                { field: 'subtract' },
                { field: 'multiply' },
                { field: 'divide' },
                { field: 'exponent' },
                { field: 'concat' },
                { field: 'equal' },
                { field: 'notEqual' },
                { field: 'greaterThan' },
                { field: 'lessThan' },
                { field: 'greaterThanOrEqual' },
                { field: 'lessThanOrEqual' },
            ],
        };

        const api = gridsManager.createGrid('formulas-operators', gridOptions);

        const gridRows = new GridRows(api, 'operators');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:ops row-number:"1" A:5 B:2 C:"Hi" add:7 subtract:3 multiply:10 divide:2.5 exponent:25 concat:"Hi there" equal:false notEqual:true greaterThan:true lessThan:false greaterThanOrEqual:true lessThanOrEqual:false
        `);

        await new GridColumns(api, 'columns').checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── A width:200
            ├── B width:200
            ├── C width:200
            ├── add "Add" width:200
            ├── subtract "Subtract" width:200
            ├── multiply "Multiply" width:200
            ├── divide "Divide" width:200
            ├── exponent "Exponent" width:200
            ├── concat "Concat" width:200
            ├── equal "Equal" width:200
            ├── notEqual "Not Equal" width:200
            ├── greaterThan "Greater Than" width:200
            ├── lessThan "Less Than" width:200
            ├── greaterThanOrEqual "Greater Than Or Equal" width:200
            └── lessThanOrEqual "Less Than Or Equal" width:200
        `);
    });

    test('numeric helpers and documented formulas evaluate across rows', async () => {
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.123);

        const rowData = [
            { id: 'value-a1', value: 2, altValue: 10, category: 'Low' },
            { id: 'value-a2', value: 4, altValue: 20, category: 'High' },
            { id: 'value-a3', value: 6, altValue: 30, category: 'Low' },
            { id: 'value-a4', value: 8, altValue: 40, category: 'High' },
            { id: 'sum-a1-a4', value: '=SUM(REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")))' },
            {
                id: 'sumif-a-range-gt-4',
                value: '=SUMIF(REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")),">4")',
            },
            {
                id: 'sumif-high-category-a-values',
                value: '=SUMIF(REF(COLUMN("category"),ROW("value-a1"),COLUMN("category"),ROW("value-a4")),"High",REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")))',
            },
            {
                id: 'sumif-high-category-b-values',
                value: '=SUMIF(REF(COLUMN("category"),ROW("value-a1"),COLUMN("category"),ROW("value-a4")),"High",REF(COLUMN("altValue"),ROW("value-a1"),COLUMN("altValue"),ROW("value-a4")))',
            },
            {
                id: 'minus-a3-minus-a1',
                value: '=REF(COLUMN("value"),ROW("value-a3")) - REF(COLUMN("value"),ROW("value-a1"))',
            },
            {
                id: 'multiply-a1-a2-times-2',
                value: '=REF(COLUMN("value"),ROW("value-a1")) * REF(COLUMN("value"),ROW("value-a2")) * 2',
            },
            {
                id: 'divide-a3-by-a2',
                value: '=REF(COLUMN("value"),ROW("value-a3")) / REF(COLUMN("value"),ROW("value-a2"))',
            },
            { id: 'min-a1-a4', value: '=MIN(REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")))' },
            { id: 'max-a1-a4', value: '=MAX(REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")))' },
            {
                id: 'average-a1-a4',
                value: '=AVERAGE(REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")))',
            },
            {
                id: 'median-a1-a4',
                value: '=MEDIAN(REF(COLUMN("value"),ROW("value-a1"),COLUMN("value"),ROW("value-a4")))',
            },
            { id: 'percent-b2', value: '=REF(COLUMN("altValue"),ROW("value-a2")) / 100' },
            { id: 'power-b2-squared', value: '=POWER(REF(COLUMN("altValue"),ROW("value-a2")),2)' },
            { id: 'rand-fixed', value: '=RAND()' },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [{ field: 'value' }, { field: 'altValue' }, { field: 'category' }],
        };

        const api = gridsManager.createGrid('formulas-numeric-rows', gridOptions);

        const gridRows = new GridRows(api, 'numeric helpers across rows');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:value-a1 row-number:"1" value:2 altValue:10 category:"Low"
            ├── LEAF id:value-a2 row-number:"2" value:4 altValue:20 category:"High"
            ├── LEAF id:value-a3 row-number:"3" value:6 altValue:30 category:"Low"
            ├── LEAF id:value-a4 row-number:"4" value:8 altValue:40 category:"High"
            ├── LEAF id:sum-a1-a4 row-number:"5" value:20
            ├── LEAF id:sumif-a-range-gt-4 row-number:"6" value:14
            ├── LEAF id:sumif-high-category-a-values row-number:"7" value:12
            ├── LEAF id:sumif-high-category-b-values row-number:"8" value:60
            ├── LEAF id:minus-a3-minus-a1 row-number:"9" value:4
            ├── LEAF id:multiply-a1-a2-times-2 row-number:"10" value:16
            ├── LEAF id:divide-a3-by-a2 row-number:"11" value:1.5
            ├── LEAF id:min-a1-a4 row-number:"12" value:2
            ├── LEAF id:max-a1-a4 row-number:"13" value:8
            ├── LEAF id:average-a1-a4 row-number:"14" value:5
            ├── LEAF id:median-a1-a4 row-number:"15" value:5
            ├── LEAF id:percent-b2 row-number:"16" value:0.2
            ├── LEAF id:power-b2-squared row-number:"17" value:400
            └── LEAF id:rand-fixed row-number:"18" value:0.123
        `);
    });

    test('bigint formulas resolve and coerce values per column data type', async () => {
        const rowData = [
            { id: 'row-1', total: 11n, age: 12, name: 'A' },
            { id: 'row-2', total: 3n, age: 13, name: 'B' },
            { id: 'row-3', total: 36721673247624376423n, age: 25, name: 'C' },
            {
                id: 'sum-small',
                total: '=REF(COLUMN("total"),ROW("row-1")) + REF(COLUMN("total"),ROW("row-2"))',
            },
            {
                id: 'sum-big',
                total: '=REF(COLUMN("total"),ROW("row-3")) + REF(COLUMN("total"),ROW("row-2"))',
            },
            {
                id: 'sum-mixed',
                total: '=REF(COLUMN("total"),ROW("row-3")) + REF(COLUMN("age"),ROW("row-2"))',
            },
            {
                id: 'age-mixed',
                age: '=REF(COLUMN("age"),ROW("row-1")) + REF(COLUMN("total"),ROW("row-2"))',
            },
            {
                id: 'age-big',
                age: '=REF(COLUMN("age"),ROW("row-1")) + REF(COLUMN("total"),ROW("row-3"))',
            },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [
                { field: 'total', cellDataType: 'bigint' },
                { field: 'age', cellDataType: 'number' },
                { field: 'name' },
            ],
        };

        const api = gridsManager.createGrid('formulas-bigint', gridOptions);

        const gridRows = new GridRows(api, 'bigint formulas');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:row-1 row-number:"1" total:"11n" age:12 name:"A"
            ├── LEAF id:row-2 row-number:"2" total:"3n" age:13 name:"B"
            ├── LEAF id:row-3 row-number:"3" total:"36721673247624376423n" age:25 name:"C"
            ├── LEAF id:sum-small row-number:"4" total:"14n"
            ├── LEAF id:sum-big row-number:"5" total:"36721673247624376426n"
            ├── LEAF id:sum-mixed row-number:"6" total:"36721673247624376436n"
            ├── LEAF id:age-mixed row-number:"7" age:15
            └── LEAF id:age-big row-number:"8" age:36721673247624376000
        `);
    });

    test('nested expressions respect evaluation order', async () => {
        const rowData = [
            {
                id: 'nested',
                A: 4,
                B: '=A1 * 5 + POWER(2, 3)',
                C: '=CUSTOMADD(REF(COLUMN("A"),ROW("nested")),6)',
                D: '=CUSTOMADD((REF(COLUMN("A"),ROW("nested"))+2)*3,SUM(2,REF(COLUMN("C"),ROW("nested"))),MAX(REF(COLUMN("A"),ROW("nested")),REF(COLUMN("B"),ROW("nested"))),IF(REF(COLUMN("A"),ROW("nested"))>2,1,10))',
            },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [{ field: 'A' }, { field: 'B' }, { field: 'C' }, { field: 'D' }],
            formulaFuncs: {
                CUSTOMADD: {
                    func: (params) => {
                        let total = 0;
                        const addValue = (input: unknown) => {
                            if (Array.isArray(input)) {
                                input.forEach(addValue);
                                return;
                            }
                            const numeric = Number(input);
                            if (!Number.isNaN(numeric)) {
                                total += numeric;
                            }
                        };
                        for (const value of Array.from(params.values)) {
                            addValue(value);
                        }
                        return total;
                    },
                },
            },
        };

        const api = gridsManager.createGrid('formulas-nested-order', gridOptions);

        const gridRows = new GridRows(api, 'nested evaluation order');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:nested row-number:"1" A:4 B:28 C:10 D:59
        `);
    });

    test('counting functions evaluate full ranges', async () => {
        const rowData = [
            {
                id: '1',
                A: 1,
                B: 'Alpha',
                C: 'first',
                countNumbers: '=COUNT(REF(COLUMN("A"),ROW("1"),COLUMN("A"),ROW("4")))',
                countAll: '=COUNTA(REF(COLUMN("A"),ROW("1"),COLUMN("C"),ROW("4")))',
                countBlank: '=COUNTBLANK(REF(COLUMN("A"),ROW("1"),COLUMN("C"),ROW("4")))',
                countIfAlpha: '=COUNTIF(REF(COLUMN("B"),ROW("1"),COLUMN("B"),ROW("4")),"Alpha")',
                countIfGreaterThanTwo: '=COUNTIF(REF(COLUMN("A"),ROW("1"),COLUMN("A"),ROW("4")),">2")',
            },
            { id: '2', A: 2, B: 'Bravo', C: null },
            { id: '3', A: null, B: null, C: null },
            { id: '4', A: 5, B: 'Alpha', C: '' },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [
                { field: 'A' },
                { field: 'B' },
                { field: 'C' },
                { field: 'countNumbers' },
                { field: 'countAll' },
                { field: 'countBlank' },
                { field: 'countIfAlpha' },
                { field: 'countIfGreaterThanTwo' },
            ],
        };

        const api = gridsManager.createGrid('formulas-counting', gridOptions);

        await asyncSetTimeout(rowNumberRefreshBufferMs);

        const gridRows = new GridRows(api, 'counting functions');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:1 row-number:"1" A:1 B:"Alpha" C:"first" countNumbers:3 countAll:7 countBlank:5 countIfAlpha:2 countIfGreaterThanTwo:1
            ├── LEAF id:2 row-number:"2" A:2 B:"Bravo" C:null
            ├── LEAF id:3 row-number:"3" A:null B:null C:null
            └── LEAF id:4 row-number:"4" A:5 B:"Alpha" C:""
        `);
    });

    test('logical helper functions return booleans and branches', async () => {
        const rowData = [
            {
                id: 'logic',
                A: 5,
                B: 3,
                branch: '=IF(REF(COLUMN("A"),ROW("logic"))>REF(COLUMN("B"),ROW("logic")),"High","Low")',
                equals: '=REF(COLUMN("A"),ROW("logic")) = REF(COLUMN("B"),ROW("logic"))',
                notEquals: '=REF(COLUMN("A"),ROW("logic")) <> REF(COLUMN("B"),ROW("logic"))',
                greater: '=REF(COLUMN("A"),ROW("logic")) > REF(COLUMN("B"),ROW("logic"))',
                greaterOrEqual: '=REF(COLUMN("A"),ROW("logic")) >= 5',
                less: '=REF(COLUMN("A"),ROW("logic")) < REF(COLUMN("B"),ROW("logic"))',
                lessOrEqual: '=REF(COLUMN("A"),ROW("logic")) <= 5',
            },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [
                { field: 'A' },
                { field: 'B' },
                { field: 'branch' },
                { field: 'equals' },
                { field: 'notEquals' },
                { field: 'greater' },
                { field: 'greaterOrEqual' },
                { field: 'less' },
                { field: 'lessOrEqual' },
            ],
        };

        const api = gridsManager.createGrid('formulas-logical', gridOptions);

        const gridRows = new GridRows(api, 'logical functions');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:logic row-number:"1" A:5 B:3 branch:"High" equals:false notEquals:true greater:true greaterOrEqual:true less:false lessOrEqual:true
        `);
    });

    test('date functions produce date objects', async () => {
        useFakeTimers();
        const fixedSystemTime = new Date('2024-05-17T13:24:35.456Z');
        vi.setSystemTime(fixedSystemTime);

        try {
            const gridOptions: GridOptions = {
                defaultColDef: {
                    allowFormula: true,
                },
                rowNumbers: true,
                rowData: [{ id: 'dates', today: '=TODAY()', now: '=NOW()' }],
                getRowId: (params) => params.data?.id,
                columnDefs: [{ field: 'today' }, { field: 'now' }],
            };

            const api = gridsManager.createGrid('formulas-date', gridOptions);

            const gridRows = new GridRows(api, 'date functions fixed clock');

            const rowNode = gridRows.displayedRows[0];
            const todayValue = api.getCellValue<Date>({ rowNode, colKey: 'today' })!;
            const nowValue = api.getCellValue<Date>({ rowNode, colKey: 'now' })!;

            expect(todayValue).toBeInstanceOf(Date);
            expect(nowValue).toBeInstanceOf(Date);

            const expectedToday = new Date(fixedSystemTime);
            expectedToday.setHours(0, 0, 0, 0);

            const todayIso = todayValue.toISOString();
            const nowIso = nowValue.toISOString();

            await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:dates row-number:"1" today:"2024-05-17" now:"2024-05-17"
        `);

            expect(todayIso).toBe(expectedToday.toISOString());
            expect(nowIso).toBe(fixedSystemTime.toISOString());
            expect(api.getCellValue({ rowNode, colKey: 'now', useFormatter: true })).toBe('2024-05-17');
            expect(todayValue.getHours()).toBe(0);
            expect(todayValue.getMinutes()).toBe(0);
            expect(todayValue.getSeconds()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    test('custom iterator formula aggregates values', async () => {
        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData: [
                {
                    id: 'custom',
                    A: 1,
                    B: 2,
                    result: '=CUSTOMSUM(REF(COLUMN("A"),ROW("custom"),COLUMN("B"),ROW("custom")),3)',
                },
            ],
            getRowId: (params) => params.data?.id,
            columnDefs: [{ field: 'A' }, { field: 'B' }, { field: 'result' }],
            formulaFuncs: {
                CUSTOMSUM: {
                    func: (params) => {
                        let total = 0;
                        for (const value of Array.from(params.values)) {
                            total += Number(value);
                        }
                        return total;
                    },
                },
            },
        };

        const api = gridsManager.createGrid('formulas-custom-iterator', gridOptions);

        const gridRows = new GridRows(api, 'custom function');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:custom row-number:"1" A:1 B:2 result:6
        `);
    });

    test('custom function surfaces errors to dependent cells', async () => {
        const rowData = [
            { id: 'error', A: 1, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("error")))' },
            { id: 'ok', A: 2, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("ok")))' },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [{ field: 'A' }, { field: 'result' }],
            formulaFuncs: {
                ERRORIFONE: {
                    func: (params) => {
                        for (const value of Array.from(params.values)) {
                            if (Number(value) === 1) {
                                throw new Error("Error, discovered a '1' in params");
                            }
                        }
                        return 'SUCCESS';
                    },
                },
            },
        };

        const api = gridsManager.createGrid('formulas-custom-error', gridOptions);

        const gridRows = new GridRows(api, 'custom error');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:error row-number:"1" A:1 result:"#ERROR!"
            └── LEAF id:ok row-number:"2" A:2 result:"SUCCESS"
        `);
    });

    test('contextual iterator custom function honours ranges', async () => {
        const rowData = [
            {
                id: 'range',
                A: 1,
                B: 1,
                C: 2,
                matchCount: '=COUNTEQ(REF(COLUMN("A"),ROW("range"),COLUMN("C"),ROW("range")),1)',
            },
        ];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs: [{ field: 'A' }, { field: 'B' }, { field: 'C' }, { field: 'matchCount' }],
            formulaFuncs: {
                COUNTEQ: {
                    func: (params) => {
                        const args = Array.from(params.args);
                        if (args.length !== 2) {
                            throw new Error('COUNTEQ requires exactly 2 arguments');
                        }
                        const [range, criteria] = args;
                        if (range.kind !== 'range') {
                            throw new Error('First argument to COUNTEQ must be a range');
                        }
                        if (criteria.kind !== 'value') {
                            throw new Error('Second argument to COUNTEQ must be a value');
                        }
                        const target = criteria.value;
                        let count = 0;
                        for (const value of Array.from(range)) {
                            if (value === target) {
                                count++;
                            }
                        }
                        return count;
                    },
                },
            },
        };

        const api = gridsManager.createGrid('formulas-custom-range', gridOptions);

        const gridRows = new GridRows(api, 'complex custom function');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:range row-number:"1" A:1 B:1 C:2 matchCount:2
        `);
    });

    test('long-hand REF formulas persist when data mutates', async () => {
        const rowData = [
            { id: 'base', source: 100 },
            { id: 'longhand-row', result: '=REF(COLUMN("source"),ROW("base"))' },
            { id: 'absolute-row', result: '=REF(COLUMN("A",true),ROW("1",true))' },
            { id: 'relative-row', result: '=REF(COLUMN("source"),ROW("base"))' },
        ];
        const columnDefs = [{ field: 'source', colId: 'source' }, { field: 'result' }];
        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData,
            getRowId: (params) => params.data?.id,
            columnDefs,
        };

        const api = gridsManager.createGrid('formulas-longhand', gridOptions);

        await asyncSetTimeout(rowNumberRefreshBufferMs);

        let gridRows = new GridRows(api, 'initial long-hand formulas');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:base row-number:"1" source:100
            ├── LEAF id:longhand-row row-number:"2" result:100
            ├── LEAF id:absolute-row row-number:"3" result:100
            └── LEAF id:relative-row row-number:"4" result:100
        `);

        applyTransactionChecked(api, { update: [{ id: 'base', source: 250 }] });

        await asyncSetTimeout(rowNumberRefreshBufferMs);

        gridRows = new GridRows(api, 'after base update');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:base row-number:"1" source:250
            ├── LEAF id:longhand-row row-number:"2" result:250
            ├── LEAF id:absolute-row row-number:"3" result:250
            └── LEAF id:relative-row row-number:"4" result:250
        `);

        applyTransactionChecked(api, { add: [{ id: 'prepended', source: 10 }], addIndex: 0 });

        await asyncSetTimeout(rowNumberRefreshBufferMs);

        gridRows = new GridRows(api, 'after prepending row');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:prepended row-number:"1" source:10
            ├── LEAF id:base row-number:"2" source:250
            ├── LEAF id:longhand-row row-number:"3" result:250
            ├── LEAF id:absolute-row row-number:"4" result:10
            └── LEAF id:relative-row row-number:"5" result:250
        `);
    });

    test('absolute and relative references track row and column changes', async () => {
        const initialRowData = [
            { id: 'x-base', x: 10, y: 5 },
            { id: 'relative-A1', y: 15, value: '=REF(COLUMN("x"),ROW("x-base"))' },
            { id: 'absolute-row-A$1', value: '=REF(COLUMN("x"),ROW("1",true))' },
            { id: 'absolute-col-$A1', value: '=REF(COLUMN("A",true),ROW("x-base"))' },
            { id: 'absolute-both-$A$1', value: '=REF(COLUMN("A",true),ROW("1",true))' },
            { id: 'x-middle', x: 40, y: 10 },
            { id: 'relative-forward-A6', value: '=REF(COLUMN("x"),ROW("x-middle"))' },
            { id: 'absolute-row-forward-A$6', value: '=REF(COLUMN("x"),ROW("6",true))' },
            { id: 'absolute-col-forward-$A6', value: '=REF(COLUMN("A",true),ROW("x-middle"))' },
            { id: 'absolute-both-forward-$A$6', value: '=REF(COLUMN("A",true),ROW("6",true))' },
            { id: 'relative-self-A11', x: 130, y: 17, value: '=REF(COLUMN("x"),ROW("relative-self-A11"))' },
            { id: 'absolute-row-self-A$12', x: 135, y: 18, value: '=REF(COLUMN("x"),ROW("12",true))' },
            {
                id: 'absolute-col-self-$A13',
                x: 140,
                y: 19,
                value: '=REF(COLUMN("A",true),ROW("absolute-col-self-$A13"))',
            },
            {
                id: 'absolute-mixed-A$1+$B2',
                value: '=REF(COLUMN("x"),ROW("1",true))+REF(COLUMN("B",true),ROW("relative-A1"))',
            },
        ];

        const columnDefs = [{ field: 'x' }, { field: 'y' }, { field: 'value' }];

        const gridOptions: GridOptions = {
            defaultColDef: {
                allowFormula: true,
            },
            rowNumbers: true,
            rowData: initialRowData,
            getRowId: (params) => params.data?.id,
            columnDefs,
        };

        const api = gridsManager.createGrid('formulas-abs-rel', gridOptions);

        let gridRows = new GridRows(api, 'initial absolute/relative references');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:x-base row-number:"1" x:10 y:5
            ├── LEAF id:relative-A1 row-number:"2" y:15 value:10
            ├── LEAF id:"absolute-row-A$1" row-number:"3" value:10
            ├── LEAF id:"absolute-col-$A1" row-number:"4" value:10
            ├── LEAF id:"absolute-both-$A$1" row-number:"5" value:10
            ├── LEAF id:x-middle row-number:"6" x:40 y:10
            ├── LEAF id:relative-forward-A6 row-number:"7" value:40
            ├── LEAF id:"absolute-row-forward-A$6" row-number:"8" value:40
            ├── LEAF id:"absolute-col-forward-$A6" row-number:"9" value:40
            ├── LEAF id:"absolute-both-forward-$A$6" row-number:"10" value:40
            ├── LEAF id:relative-self-A11 row-number:"11" x:130 y:17 value:130
            ├── LEAF id:"absolute-row-self-A$12" row-number:"12" x:135 y:18 value:135
            ├── LEAF id:"absolute-col-self-$A13" row-number:"13" x:140 y:19 value:140
            └── LEAF id:"absolute-mixed-A$1+$B2" row-number:"14" value:25
        `);

        const updatedRowData = [
            { id: 'x-base', x: 25, y: 7 },
            { id: 'relative-A1', y: 18, value: '=REF(COLUMN("x"),ROW("x-base"))' },
            { id: 'absolute-row-A$1', value: '=REF(COLUMN("x"),ROW("1",true))' },
            { id: 'absolute-col-$A1', value: '=REF(COLUMN("A",true),ROW("x-base"))' },
            { id: 'absolute-both-$A$1', value: '=REF(COLUMN("A",true),ROW("1",true))' },
            { id: 'x-middle', x: 60, y: 12 },
            { id: 'relative-forward-A6', value: '=REF(COLUMN("x"),ROW("x-middle"))' },
            { id: 'absolute-row-forward-A$6', value: '=REF(COLUMN("x"),ROW("6",true))' },
            { id: 'absolute-col-forward-$A6', value: '=REF(COLUMN("A",true),ROW("x-middle"))' },
            { id: 'absolute-both-forward-$A$6', value: '=REF(COLUMN("A",true),ROW("6",true))' },
            { id: 'relative-self-A11', x: 140, y: 20, value: '=REF(COLUMN("x"),ROW("relative-self-A11"))' },
            { id: 'absolute-row-self-A$12', x: 145, y: 21, value: '=REF(COLUMN("x"),ROW("12",true))' },
            {
                id: 'absolute-col-self-$A13',
                x: 150,
                y: 22,
                value: '=REF(COLUMN("A",true),ROW("absolute-col-self-$A13"))',
            },
            {
                id: 'absolute-mixed-A$1+$B2',
                value: '=REF(COLUMN("x"),ROW("1",true))+REF(COLUMN("B",true),ROW("relative-A1"))',
            },
        ];

        api.updateGridOptions({ rowData: updatedRowData });
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        gridRows = new GridRows(api, 'after setRowData update');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:x-base row-number:"1" x:25 y:7
            ├── LEAF id:relative-A1 row-number:"2" y:18 value:25
            ├── LEAF id:"absolute-row-A$1" row-number:"3" value:25
            ├── LEAF id:"absolute-col-$A1" row-number:"4" value:25
            ├── LEAF id:"absolute-both-$A$1" row-number:"5" value:25
            ├── LEAF id:x-middle row-number:"6" x:60 y:12
            ├── LEAF id:relative-forward-A6 row-number:"7" value:60
            ├── LEAF id:"absolute-row-forward-A$6" row-number:"8" value:60
            ├── LEAF id:"absolute-col-forward-$A6" row-number:"9" value:60
            ├── LEAF id:"absolute-both-forward-$A$6" row-number:"10" value:60
            ├── LEAF id:relative-self-A11 row-number:"11" x:140 y:20 value:140
            ├── LEAF id:"absolute-row-self-A$12" row-number:"12" x:145 y:21 value:145
            ├── LEAF id:"absolute-col-self-$A13" row-number:"13" x:150 y:22 value:150
            └── LEAF id:"absolute-mixed-A$1+$B2" row-number:"14" value:43
        `);

        applyTransactionChecked(api, {
            add: [{ id: 'prepended-row', x: -5, y: -2 }],
            addIndex: 0,
        });
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        gridRows = new GridRows(api, 'after inserting a new first row');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:prepended-row row-number:"1" x:-5 y:-2
            ├── LEAF id:x-base row-number:"2" x:25 y:7
            ├── LEAF id:relative-A1 row-number:"3" y:18 value:25
            ├── LEAF id:"absolute-row-A$1" row-number:"4" value:-5
            ├── LEAF id:"absolute-col-$A1" row-number:"5" value:25
            ├── LEAF id:"absolute-both-$A$1" row-number:"6" value:-5
            ├── LEAF id:x-middle row-number:"7" x:60 y:12
            ├── LEAF id:relative-forward-A6 row-number:"8" value:60
            ├── LEAF id:"absolute-row-forward-A$6" row-number:"9"
            ├── LEAF id:"absolute-col-forward-$A6" row-number:"10" value:60
            ├── LEAF id:"absolute-both-forward-$A$6" row-number:"11"
            ├── LEAF id:relative-self-A11 row-number:"12" x:140 y:20 value:140
            ├── LEAF id:"absolute-row-self-A$12" row-number:"13" x:145 y:21 value:140
            ├── LEAF id:"absolute-col-self-$A13" row-number:"14" x:150 y:22 value:150
            └── LEAF id:"absolute-mixed-A$1+$B2" row-number:"15" value:13
        `);

        api.applyColumnState({
            state: [{ colId: 'y' }, { colId: 'x' }, { colId: 'value' }],
            applyOrder: true,
        });

        gridRows = new GridRows(api, 'after column reorder');
        await gridRows.check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:prepended-row row-number:"1" y:-2 x:-5
            ├── LEAF id:x-base row-number:"2" y:7 x:25
            ├── LEAF id:relative-A1 row-number:"3" y:18 value:25
            ├── LEAF id:"absolute-row-A$1" row-number:"4" value:-5
            ├── LEAF id:"absolute-col-$A1" row-number:"5" value:7
            ├── LEAF id:"absolute-both-$A$1" row-number:"6" value:-2
            ├── LEAF id:x-middle row-number:"7" y:12 x:60
            ├── LEAF id:relative-forward-A6 row-number:"8" value:60
            ├── LEAF id:"absolute-row-forward-A$6" row-number:"9"
            ├── LEAF id:"absolute-col-forward-$A6" row-number:"10" value:12
            ├── LEAF id:"absolute-both-forward-$A$6" row-number:"11"
            ├── LEAF id:relative-self-A11 row-number:"12" y:20 x:140 value:140
            ├── LEAF id:"absolute-row-self-A$12" row-number:"13" y:21 x:145 value:140
            ├── LEAF id:"absolute-col-self-$A13" row-number:"14" y:22 x:150 value:22
            └── LEAF id:"absolute-mixed-A$1+$B2" row-number:"15" value:-5
        `);
    });

    test('a formula follows the column definitions adding, then removing, a column without formulas it references', async () => {
        const api = gridsManager.createGrid('formulas-reference-added-later', {
            rowData: [{ id: 'r1', a: 5, b: 7, out: '=REF(COLUMN("a"),ROW("r1"))+REF(COLUMN("b"),ROW("r1"))' }],
            getRowId: (params) => params.data.id,
            columnDefs: [{ field: 'a' }, { field: 'out', allowFormula: true }],
        });
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        const out = () => api.getCellValue({ rowNode: api.getRowNode('r1')!, colKey: 'out' });
        const withoutB = out();
        expect(withoutB).toMatch(/^#/);

        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'b' }, { field: 'out', allowFormula: true }]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        expect(out()).toBe(12);

        api.setGridOption('columnDefs', [{ field: 'a' }, { field: 'out', allowFormula: true }]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        expect(out()).toEqual(withoutB);
    });

    test('the column letters in the headers follow a column the column definitions insert first', async () => {
        const api = gridsManager.createGrid('formulas-letters-column-inserted', {
            rowData: [{ id: 'r1', a: 5, b: 7, out: '=REF(COLUMN("a"),ROW("r1"))' }],
            getRowId: (params) => params.data.id,
            columnDefs: [{ field: 'a' }, { field: 'out', allowFormula: true }],
        });
        const letters = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-cell[col-id] .ag-header-col-ref'), (ref) => {
                return `${ref.closest('.ag-header-cell')!.getAttribute('col-id')} ${ref.textContent}`;
            });
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        expect(letters()).toEqual(['ag-Grid-RowNumbersColumn ', 'a A', 'out B']);

        api.setGridOption('columnDefs', [{ field: 'b' }, { field: 'a' }, { field: 'out', allowFormula: true }]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        expect(letters()).toEqual(['ag-Grid-RowNumbersColumn ', 'b A', 'a B', 'out C']);
    });

    test('columnDefs updates reordering the columns and changing a formula column, then changing what a formula reads, refresh each formula cell once, showing the new results before the changed column reports it', async () => {
        const counts = { inits: 0, refreshes: 0 };
        class CountingRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                ++counts.inits;
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                ++counts.refreshes;
                this.eGui.textContent = String(params.value);
                return true;
            }
        }
        const sum = (id: string) => `=REF(COLUMN("a"),ROW("${id}"))+REF(COLUMN("b"),ROW("${id}"))`;
        const rowData = [
            { id: 'r1', a: 1, b: 10, out: sum('r1') },
            { id: 'r2', a: 2, b: 20, out: sum('r2') },
            { id: 'r3', a: 3, b: 30, out: sum('r3') },
        ];
        const api = gridsManager.createGrid('formulas-columndefs-update-refresh-once', {
            rowData,
            getRowId: (params) => params.data.id,
            columnDefs: [
                { field: 'a' },
                { field: 'b' },
                { field: 'out', headerName: 'Out', allowFormula: true, cellRenderer: CountingRenderer },
            ],
        });
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        const columnIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());
        const outHeader = () =>
            getGridElement(api)!.querySelector('.ag-header-cell[col-id="out"] .ag-header-cell-text')!.textContent;
        const outValues = () =>
            rowData.map((row) => api.getCellValue({ rowNode: api.getRowNode(row.id)!, colKey: 'out' }));
        const renderedOut = () =>
            rowData.map(
                (row) => getGridElement(api)!.querySelector(`.ag-row[row-id="${row.id}"] [col-id="out"]`)!.textContent
            );

        expect({
            columnIds: columnIds(),
            outHeader: outHeader(),
            outValues: outValues(),
            renderedOut: renderedOut(),
            inits: counts.inits,
        }).toEqual({
            columnIds: ['ag-Grid-RowNumbersColumn', 'a', 'b', 'out'],
            outHeader: 'Out',
            outValues: [11, 22, 33],
            renderedOut: ['11', '22', '33'],
            inits: 3,
        });
        let refreshesBefore = counts.refreshes;
        let initsBefore = counts.inits;

        api.setGridOption('columnDefs', [
            { field: 'out', headerName: 'Total', allowFormula: true, cellRenderer: CountingRenderer },
            { field: 'b' },
            { field: 'a' },
        ]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        expect({
            columnIds: columnIds(),
            outHeader: outHeader(),
            outValues: outValues(),
            renderedOut: renderedOut(),
            newInits: counts.inits - initsBefore,
            newRefreshes: counts.refreshes - refreshesBefore,
        }).toEqual({
            columnIds: ['ag-Grid-RowNumbersColumn', 'out', 'b', 'a'],
            outHeader: 'Total',
            outValues: [11, 22, 33],
            renderedOut: ['11', '22', '33'],
            newInits: 0,
            newRefreshes: 3,
        });
        refreshesBefore = counts.refreshes;
        initsBefore = counts.inits;
        let renderedOutAtColDefChanged: (string | null)[] | undefined;
        api.getColumn('a')!.addEventListener('colDefChanged', () => {
            renderedOutAtColDefChanged = renderedOut();
        });

        api.setGridOption('columnDefs', [
            { field: 'out', headerName: 'Total', allowFormula: true, cellRenderer: CountingRenderer },
            { field: 'b' },
            { field: 'a', valueGetter: (params) => params.data.a * 10 },
        ]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        expect(renderedOutAtColDefChanged).toEqual(['20', '40', '60']);
        expect({
            outValues: outValues(),
            renderedOut: renderedOut(),
            newInits: counts.inits - initsBefore,
            newRefreshes: counts.refreshes - refreshesBefore,
        }).toEqual({
            outValues: [20, 40, 60],
            renderedOut: ['20', '40', '60'],
            newInits: 0,
            newRefreshes: 3,
        });
    });

    test('a column listener resetting the sort during a column update leaves the formula cells reading the new first row when the API call returns', () => {
        const first = '=REF(COLUMN("a"),ROW("1",true))';
        const api = gridsManager.createGrid('formulas-listener-reset-during-column-update', {
            rowData: [
                { id: 'r1', a: 1, b: 10, out: first },
                { id: 'r2', a: 2, b: 20, out: first },
                { id: 'r3', a: 3, b: 30, out: first },
            ],
            getRowId: (params) => params.data.id,
            columnDefs: [{ field: 'a' }, { field: 'b' }, { field: 'out', allowFormula: true }],
        });
        api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
        const read = () => ({
            values: ['r1', 'r2', 'r3'].map((id) => api.getCellValue({ rowNode: api.getRowNode(id)!, colKey: 'out' })),
            rendered: ['r1', 'r2', 'r3'].map(
                (id) => getGridElement(api)!.querySelector(`.ag-row[row-id="${id}"] [col-id="out"]`)!.textContent
            ),
        });
        expect(read()).toEqual({ values: [3, 3, 3], rendered: ['3', '3', '3'] });

        let listenerRan = false;
        api.getColumn('b')!.addEventListener('visibleChanged', () => {
            if (listenerRan) {
                return;
            }
            listenerRan = true;
            api.resetColumnState();
        });

        api.setColumnsVisible(['b'], false);

        expect({ listenerRan, ...read() }).toEqual({ listenerRan: true, values: [1, 1, 1], rendered: ['1', '1', '1'] });
    });

    test('a formula cell renderer throwing during a column update throws to the caller, and the next updates move the columns with their own events', async () => {
        let armed = false;
        let throwsRaised = 0;
        class ThrowingRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                if (armed) {
                    ++throwsRaised;
                    throw new Error('renderer refresh failed');
                }
                this.eGui.textContent = String(params.value);
                return true;
            }
        }
        const first = '=REF(COLUMN("a"),ROW("1",true))';
        const createWithEvents = (id: string) => {
            const api = gridsManager.createGrid(id, {
                rowData: [
                    { id: 'r1', a: 1, b: 10, c: 100, out: first },
                    { id: 'r2', a: 2, b: 20, c: 200, out: first },
                ],
                getRowId: (params) => params.data.id,
                columnDefs: [
                    { field: 'a' },
                    { field: 'b' },
                    { field: 'c' },
                    { field: 'out', allowFormula: true, cellRenderer: ThrowingRenderer },
                ],
            });
            api.applyColumnState({ state: [{ colId: 'a', sort: 'desc' }] });
            const events: string[] = [];
            api.addGlobalListener((type: string) => {
                events.push(type);
            });
            return { api, events };
        };

        const control = createWithEvents('formulas-renderer-throw-control');
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        control.api.moveColumns(['c'], 1);
        await asyncSetTimeout(0);
        const controlOrder = control.api.getAllDisplayedColumns().map((column) => column.getColId());
        control.events.length = 0;
        control.api.moveColumns(['c'], 2);
        await asyncSetTimeout(0);
        const controlMoveEvents = [...control.events];
        gridsManager.reset();

        const { api, events } = createWithEvents('formulas-renderer-throw');
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        let listenerRan = false;
        api.getColumn('b')!.addEventListener('visibleChanged', () => {
            if (!listenerRan) {
                listenerRan = true;
                api.resetColumnState();
            }
        });

        events.length = 0;
        armed = true;
        let threw = false;
        try {
            api.setColumnsVisible(['b'], false);
        } catch {
            threw = true;
        }
        armed = false;
        await asyncSetTimeout(0);

        // the first update may also raise what the throwing call left staged
        api.moveColumns(['c'], 1);
        await asyncSetTimeout(0);
        const order = api.getAllDisplayedColumns().map((column) => column.getColId());
        events.length = 0;
        api.moveColumns(['c'], 2);
        await asyncSetTimeout(0);
        const moveEvents = [...events];

        expect({
            premises: {
                rendererThrew: throwsRaised > 0,
                listenerRan,
                controlRaisedEvents: controlMoveEvents.length > 0,
            },
            threw,
            order,
            moveEvents,
        }).toEqual({
            premises: { rendererThrew: true, listenerRan: true, controlRaisedEvents: true },
            threw: true,
            order: controlOrder,
            moveEvents: controlMoveEvents,
        });
    });

    test('after columnDefs updates reorder the columns and change a column a formula reads, the formula cells show the new results before the changed column raises colDefChanged', async () => {
        const counts = { inits: 0, refreshes: 0 };
        class CountingRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                ++counts.inits;
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                ++counts.refreshes;
                this.eGui.textContent = String(params.value);
                return true;
            }
        }
        const sum = (id: string) => `=REF(COLUMN("a"),ROW("${id}"))+REF(COLUMN("b"),ROW("${id}"))`;
        const rowData = [
            { id: 'r1', a: 1, b: 10, out: sum('r1') },
            { id: 'r2', a: 2, b: 20, out: sum('r2') },
            { id: 'r3', a: 3, b: 30, out: sum('r3') },
        ];
        const api = gridsManager.createGrid('formulas-columndefs-update-refresh-once', {
            rowData,
            getRowId: (params) => params.data.id,
            columnDefs: [
                { field: 'a' },
                { field: 'b' },
                { field: 'out', headerName: 'Out', allowFormula: true, cellRenderer: CountingRenderer },
            ],
        });
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        const columnIds = () => api.getAllDisplayedColumns().map((col) => col.getColId());
        const outHeader = () =>
            getGridElement(api)!.querySelector('.ag-header-cell[col-id="out"] .ag-header-cell-text')!.textContent;
        const outValues = () =>
            rowData.map((row) => api.getCellValue({ rowNode: api.getRowNode(row.id)!, colKey: 'out' }));
        const renderedOut = () =>
            rowData.map(
                (row) => getGridElement(api)!.querySelector(`.ag-row[row-id="${row.id}"] [col-id="out"]`)!.textContent
            );

        expect({
            columnIds: columnIds(),
            outHeader: outHeader(),
            outValues: outValues(),
            renderedOut: renderedOut(),
            inits: counts.inits,
        }).toEqual({
            columnIds: ['ag-Grid-RowNumbersColumn', 'a', 'b', 'out'],
            outHeader: 'Out',
            outValues: [11, 22, 33],
            renderedOut: ['11', '22', '33'],
            inits: 3,
        });

        api.setGridOption('columnDefs', [
            { field: 'out', headerName: 'Total', allowFormula: true, cellRenderer: CountingRenderer },
            { field: 'b' },
            { field: 'a' },
        ]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);
        let renderedOutAtColDefChanged: (string | null)[] | undefined;
        api.getColumn('a')!.addEventListener('colDefChanged', () => {
            renderedOutAtColDefChanged = renderedOut();
        });

        api.setGridOption('columnDefs', [
            { field: 'out', headerName: 'Total', allowFormula: true, cellRenderer: CountingRenderer },
            { field: 'b' },
            { field: 'a', valueGetter: (params) => params.data.a * 10 },
        ]);
        await asyncSetTimeout(rowNumberRefreshBufferMs);

        expect(renderedOutAtColDefChanged).toEqual(['20', '40', '60']);
    });
});
