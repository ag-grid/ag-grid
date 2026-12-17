import * as XLSX from 'xlsx';

import type { ExcelStyle } from 'ag-grid-community';

import { Workbook } from '../../core/workbook';
import type { PreparedExcelWorksheet } from '../adapters/excelWorksheetAdapter';
import type { ExcelGridSessionConfig } from './excelSerializingSession';
import { ExcelSerializingSession } from './excelSerializingSession';

const stubParams = (overrides: Partial<ExcelGridSessionConfig> = {}): ExcelGridSessionConfig => ({
    baseExcelStyles: [],
    styleAdapter: { adapt: () => [] },
    colModel: { isPivotActive: () => false, isPivotMode: () => false } as any,
    colNames: { getDisplayNameForColumn: () => 'A' } as any,
    valueSvc: {
        getValueForDisplay: () => ({ value: '' }),
        getDisplayValue: () => '',
        getValue: () => '',
        parseValue: () => '',
        formatValue: () => '',
    } as any,
    formulaSvc: {} as any,
    gos: { get: () => undefined, addCommon: (p: any) => p } as any,
    log: { warn: () => {}, error: () => {}, deprecated: () => {} } as any,
    rowGroupColsSvc: {} as any,
    processCellCallback: undefined,
    processHeaderCallback: undefined,
    processGroupHeaderCallback: undefined,
    processRowGroupCallback: undefined,
    pivotModeActive: false,
    ...overrides,
});

const createSession = (params: Partial<ExcelGridSessionConfig>, workbook: Workbook) =>
    new ExcelSerializingSession(
        stubParams(params),
        ({ styles, worksheet, options }) => workbook.addOwnedWorksheet(styles, worksheet, options).xml
    );

const collectSession = (params: Partial<ExcelGridSessionConfig>) =>
    new ExcelSerializingSession(stubParams(params), () => {
        throw new Error('A prepared sheet must not be registered before parse()');
    });

const createColumnStub = (colId: string, overrides: Record<string, any> = {}) =>
    ({
        getActualWidth: () => 100,
        isFilterAllowed: () => false,
        getDefinition: () => ({}),
        colDef: {},
        getColSpan: () => 1,
        getPinned: () => null,
        isAllowFormula: () => false,
        getColId: () => colId,
        ...overrides,
    }) as any;

const addColumnHeader = (row: ReturnType<ExcelSerializingSession['onNewHeaderRow']>, column: any, index: number) =>
    row.onCell({ type: 'column', column, columnIndex: index, columnSpan: 1, rowSpan: 1 });

const rowValueServiceStub = () =>
    ({
        getValueForDisplay: ({ column, node, includeValueFormatted }: any) => {
            const value = node?.data?.[column.getColId()];

            if (includeValueFormatted) {
                return { value, valueFormatted: value };
            }

            return { value };
        },
        getDisplayValue: (column: any, node: any) => node?.data?.[column.getColId()],
        getValue: (column: any, node: any) => node?.data?.[column.getColId()],
        parseValue: (_column: any, _node: any, valueToParse: any) => valueToParse,
        formatValue: (_column: any, _node: any, valueToFormat: any) => valueToFormat,
    }) as any;

const noteServiceStub = (note?: { text: string; author?: string }) =>
    ({
        hasDataSource: () => true,
        getNote: () => note,
    }) as any;

const readComments = async (workbook: Workbook): Promise<string> => {
    const bytes = await workbook.write({ author: 'Workbook Author' }).arrayBuffer();
    const zip = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });
    return new TextDecoder().decode(XLSX.CFB.find(zip, '/xl/comments1.xml').content);
};

describe('Excel serialising session', () => {
    it('hands off one worksheet without sharing sheet state or mutating the export configuration', () => {
        const config = Object.freeze(
            stubParams({
                sheetName: () => 'Results',
                freezeRows: 'headers',
                freezeColumns: 'pinned',
                exportAsExcelTable: true,
                baseExcelStyles: [{ id: 'cell' }, { id: 'highlight' }],
            })
        );
        const registerSheet = vi.fn((_sheet: PreparedExcelWorksheet) => 'worksheet XML');
        const first = new ExcelSerializingSession(config, registerSheet);
        const second = new ExcelSerializingSession(config, registerSheet);
        const column = createColumnStub('a', { pinnedLane: 0, isFilterAllowed: () => true });
        first.prepare([column]);
        second.prepare([createColumnStub('b')]);
        addColumnHeader(first.onNewHeaderRow(), column, 0);
        first.addCustomContent([{ cells: [{ data: { type: 's', value: '00123' }, styleId: ['cell', 'highlight'] }] }]);

        expect(registerSheet).not.toHaveBeenCalled();
        expect(first.parse()).toBe('worksheet XML');
        expect(second.parse()).toBe('worksheet XML');
        expect(registerSheet).toHaveBeenCalledTimes(2);
        const [a, b] = registerSheet.mock.calls.map(([sheet]) => sheet);
        expect(a.worksheet.name).toBe('Results');
        expect(a.worksheet.table.columns).toEqual([{ width: 100 }]);
        expect(a.worksheet.table.rows[1].cells[0]).toMatchObject({
            data: { type: 's', value: '00123' },
            styleId: 'mixedStyle1',
        });
        expect(a.options).toMatchObject({
            frozenRowCount: 1,
            frozenColumnCount: 1,
            table: { columns: ['A'], showFilterButtons: [true], rowRange: [1, 2] },
        });
        expect(b.options.frozenRowCount).toBeUndefined();
        expect(b.options.frozenColumnCount).toBeUndefined();
        expect(b.options.table).toBeUndefined();
        expect(b.worksheet.table.rows).toEqual([]);
        expect(b.styles.some(({ id }) => id === 'mixedStyle1')).toBe(false);
    });

    it('finishes without registering and rejects a second hand-off of the same cells', () => {
        const register = vi.fn(() => 'XML');
        const session = new ExcelSerializingSession(stubParams(), register);
        session.prepare([createColumnStub('a')]);
        session.addCustomContent([{ cells: [{ data: { type: 's', value: '00123' } }] }]);

        const { worksheet } = session.finish();

        expect(worksheet.table.rows[0].cells[0].data).toEqual({ type: 's', value: '00123' });
        expect(() => session.parse()).toThrow('state');
        expect(() => session.prepare([])).toThrow('state');
        expect(() => session.onNewBodyRow()).toThrow('state');
        expect(() => session.onNewHeaderRow()).toThrow('state');
        expect(() => session.addCustomContent([{ cells: [] }])).toThrow('state');
        expect(worksheet.table.rows).toHaveLength(1);
        expect(register).not.toHaveBeenCalled();
    });

    it('does not register a worksheet twice when the XML callback re-enters the session', () => {
        const register = vi.fn((): string => session.parse());
        const session = new ExcelSerializingSession(stubParams(), register);
        session.prepare([]);

        expect(() => session.parse()).toThrow('state');
        expect(register).toHaveBeenCalledTimes(1);
    });

    it('adds table relationships when exporting as Excel table', () => {
        const workbook = new Workbook();
        const session = createSession({ exportAsExcelTable: true }, workbook);
        const column = createColumnStub('a');
        session.prepare([column]);
        addColumnHeader(session.onNewHeaderRow(), column, 0);
        session.addCustomContent([{ cells: [{ data: { type: 'n', value: '1' } }] }]);
        const worksheetXml = session.parse();
        expect(worksheetXml).toContain('tableParts');
        expect(worksheetXml).toContain('tablePart');
    });

    it('maps non-empty strings to shared string indices', () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                baseExcelStyles: [{ id: 'cell' }] as any,
                styleAdapter: { adapt: () => ['cell'] },
            },
            workbook
        );

        const colStub = createColumnStub('c1');
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: 'Hello' }, styleId: 'cell' }],
            },
        ]);

        const worksheetXml = session.parse();

        // shared string cells must have a numeric `<v>` index.
        expect(worksheetXml).toMatch(/t="s"[^>]*>\s*<v>0<\/v>/);
        expect(worksheetXml).not.toMatch(/t="s"[^>]*>\s*<v>\s*<\/v>/);
    });

    it('exports custom-content empty strings as blank cells', () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                baseExcelStyles: [{ id: 'cell' }] as any,
                styleAdapter: { adapt: () => ['cell'] },
            },
            workbook
        );

        const colStub = createColumnStub('c1');
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: '' }, styleId: 'cell' }],
            },
        ]);

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('<c r="A1" s="1"/>');
        expect(worksheetXml).not.toContain('t="s"');
        expect(worksheetXml).not.toMatch(/<v>\s*<\/v>/);
    });

    it('exports empty numeric cells as blank styled cells', () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                baseExcelStyles: [{ id: 'numeric', dataType: 'Number' }] as any,
            },
            workbook
        );

        const colStub = createColumnStub('c1');
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { value: '' } as any, styleId: 'numeric' }],
            },
        ]);

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('<c r="A1" s="1"/>');
        expect(worksheetXml).not.toContain('t="n"');
        expect(worksheetXml).not.toMatch(/<v>\s*0\s*<\/v>/);
    });

    it('omits plain blank grid body cells for empty and missing values', () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                colNames: { getDisplayNameForColumn: (column: any) => column.getColId() } as any,
                valueSvc: rowValueServiceStub(),
            },
            workbook
        );

        const athleteCol = createColumnStub('athlete');
        const countryCol = createColumnStub('country');
        session.prepare([athleteCol, countryCol]);

        const headerRow = session.onNewHeaderRow();
        addColumnHeader(headerRow, athleteCol, 0);
        addColumnHeader(headerRow, countryCol, 1);

        const rowData = [
            { athlete: 'Natalie Coughlin', country: 'United States' },
            { athlete: 'Aleksey Nemov', country: '' },
            { athlete: 'Alicia Coutts', country: 'Australia' },
            { athlete: 'Missy Franklin' },
        ];

        for (const data of rowData) {
            const node = { data, group: false, footer: false } as any;
            const row = session.onNewBodyRow(node);
            row.onColumn(athleteCol, 0, node);
            row.onColumn(countryCol, 1, node);
        }

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('<c r="B2" t="s">');
        expect(worksheetXml).toContain('<c r="B4" t="s">');
        expect(worksheetXml).not.toContain('<c r="B3"');
        expect(worksheetXml).not.toContain('<c r="B5"');
        expect(worksheetXml).not.toMatch(/t="s"[^>]*>\s*<v>\s*<\/v>/);
        expect(worksheetXml).not.toMatch(/t="n"[^>]*>\s*<v>\s*<\/v>/);
    });

    it('writes vertical merge ranges for spanning column headers', () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                baseExcelStyles: [{ id: 'header', borders: { borderBottom: { color: '#111111' } } }],
                styleAdapter: { adapt: () => ['header'] },
            },
            workbook
        );
        const column = createColumnStub('age');
        session.prepare([column]);

        session.onNewHeaderGroupingRow().onCell({ type: 'column', column, columnIndex: 0, columnSpan: 1, rowSpan: 2 });
        session.onNewHeaderRow().onCell({ type: 'covered', columnIndex: 0, columnSpan: 1, rowSpan: 1 });

        const worksheetXml = session.parse();
        expect(worksheetXml).toContain('<mergeCell ref="A1:A2"/>');
        expect(worksheetXml).toMatch(/<c r="A2" s="\d+"\/>/);
    });

    it('centres spanning headers unless an Excel style overrides their vertical alignment', () => {
        const createSpanningHeaderStyle = (headerStyle?: ExcelStyle) => {
            const session = collectSession({
                baseExcelStyles: headerStyle ? [headerStyle] : [],
                styleAdapter: { adapt: () => (headerStyle ? [headerStyle.id] : []) },
            });
            const column = createColumnStub('gold');
            session.prepare([column]);
            session
                .onNewHeaderGroupingRow()
                .onCell({ type: 'column', column, columnIndex: 0, columnSpan: 1, rowSpan: 2 });

            const { worksheet, styles } = session.finish();
            const { styleId } = worksheet.table.rows[0].cells[0];
            return styles.find((style) => style.id === styleId)!;
        };

        expect(createSpanningHeaderStyle().alignment?.vertical).toBe('Center');
        expect(
            createSpanningHeaderStyle({ id: 'bottomHeader', alignment: { vertical: 'Bottom' } }).alignment?.vertical
        ).toBe('Bottom');
    });

    it('omits trailing blank cells for AG-5330 keyboard navigation semantics', () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                colNames: { getDisplayNameForColumn: (column: any) => column.getColId() } as any,
                valueSvc: rowValueServiceStub(),
            },
            workbook
        );

        const athleteCol = createColumnStub('athlete');
        const ageCol = createColumnStub('age');
        const countryCol = createColumnStub('country');
        const yearCol = createColumnStub('year');
        session.prepare([athleteCol, ageCol, countryCol, yearCol]);

        const headerRow = session.onNewHeaderRow();
        addColumnHeader(headerRow, athleteCol, 0);
        addColumnHeader(headerRow, ageCol, 1);
        addColumnHeader(headerRow, countryCol, 2);
        addColumnHeader(headerRow, yearCol, 3);

        const node = { data: { athlete: 'sample' }, group: false, footer: false } as any;
        const row = session.onNewBodyRow(node);
        row.onColumn(athleteCol, 0, node);
        row.onColumn(ageCol, 1, node);
        row.onColumn(countryCol, 2, node);
        row.onColumn(yearCol, 3, node);

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('<c r="A2" t="s">');
        expect(worksheetXml).not.toContain('<c r="B2"');
        expect(worksheetXml).not.toContain('<c r="C2"');
        expect(worksheetXml).not.toContain('<c r="D2"');
    });

    it('exports blank note-only cells as comment anchors', async () => {
        const workbook = new Workbook();
        const session = createSession({}, workbook);

        const colStub = createColumnStub('c1');
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ note: { text: 'Blank note' } }],
            },
        ]);

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('<c r="A1"/>');
        expect(worksheetXml).toContain('legacyDrawing');
        expect(await readComments(workbook)).toContain('Blank note');
    });

    it('exports merged blank anchors as blank cells', () => {
        const workbook = new Workbook();
        const session = createSession({}, workbook);

        const colStub = createColumnStub('c1');
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: '' }, mergeAcross: 1 }],
            },
        ]);

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('<c r="A1"/>');
        expect(worksheetXml).toContain('<mergeCell ref="A1:B1"/>');
        expect(worksheetXml).not.toContain('t="s"');
    });

    it('maps grid notes to Excel comments by default', async () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                notesSvc: noteServiceStub({ text: 'Grid note', author: 'Chris' }),
            },
            workbook
        );

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            colDef: {},
            getColSpan: () => 1,
            getPinned: () => null,
            isAllowFormula: () => false,
            getColId: () => 'c1',
        } as any;
        session.prepare([colStub]);

        session.onNewBodyRow({ data: { value: 1 } } as any).onColumn(colStub, 0, { data: { value: 1 } } as any);

        const worksheetXml = session.parse();
        const comments = await readComments(workbook);

        expect(worksheetXml).toContain('legacyDrawing');
        expect(comments).toContain('Grid note');
        expect(comments).toContain('<author>Chris</author>');
    });

    it('allows processNoteCallback to override or suppress notes', async () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                notesSvc: noteServiceStub({ text: 'Grid note', author: 'Chris' }),
                processNoteCallback: (params) => {
                    if (params.accumulatedRowIndex === 2) {
                        return null;
                    }

                    return {
                        text: `${params.excelNote?.text} (exported)`,
                    };
                },
            },
            workbook
        );

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            colDef: {},
            getColSpan: () => 1,
            getPinned: () => null,
            isAllowFormula: () => false,
            getColId: () => 'c1',
        } as any;
        session.prepare([colStub]);

        session.onNewBodyRow({ data: { value: 1 } } as any).onColumn(colStub, 0, { data: { value: 1 } } as any);
        session.onNewBodyRow({ data: { value: 2 } } as any).onColumn(colStub, 0, { data: { value: 2 } } as any);

        session.parse();

        const commentsXml = await readComments(workbook);
        expect(commentsXml).toContain('Grid note (exported)');
        expect(commentsXml).not.toContain('author>Chris</author>');
        expect(commentsXml.match(/<comment /g)?.length).toBe(1);
    });

    it('allows callback note injection when automatic grid-note export is disabled', async () => {
        const workbook = new Workbook();
        const session = createSession(
            {
                suppressGridNotesExport: true,
                processNoteCallback: () => ({
                    text: 'Injected during export',
                }),
            },
            workbook
        );

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            colDef: {},
            getColSpan: () => 1,
            getPinned: () => null,
            isAllowFormula: () => false,
            getColId: () => 'c1',
        } as any;
        session.prepare([colStub]);

        session.onNewBodyRow({ data: { value: 1 } } as any).onColumn(colStub, 0, { data: { value: 1 } } as any);

        const worksheetXml = session.parse();

        expect(worksheetXml).toContain('legacyDrawing');
        expect(await readComments(workbook)).toContain('Injected during export');
    });

    it('exports notes for custom content cells', async () => {
        const workbook = new Workbook();
        const session = createSession({}, workbook);
        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            getColSpan: () => 1,
            isAllowFormula: () => false,
        } as any;
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [
                    {
                        data: { type: 'String', value: 'Cover' },
                        note: { text: 'Export-only cover note' },
                    },
                ],
            },
        ]);

        session.parse();

        expect(await readComments(workbook)).toContain('Export-only cover note');
    });
});

describe('excel styles', () => {
    const baseStyles = [
        { id: 'cell', alignment: { vertical: 'Center' as const } },
        { id: 'redFont', font: { color: '#ff0000' } },
        {
            id: 'greenBackground',
            alignment: { horizontal: 'Right' as const, vertical: 'Bottom' as const },
            font: { color: '#e0ffc1' },
            interior: { color: '#008000', pattern: 'Solid' as const },
        },
    ];

    it('merges multiple excelStyles in order (later styles override earlier)', () => {
        const session = collectSession({
            baseExcelStyles: baseStyles,
            styleAdapter: { adapt: () => ['cell', 'redFont', 'greenBackground'] },
        });

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            getColSpan: () => 1,
            isAllowFormula: () => false,
        } as any;
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: 'v' }, styleId: ['cell', 'redFont', 'greenBackground'] }],
            },
        ]);

        const { styles: excelStyles } = session.finish();
        const merged = excelStyles.find((s) => s.id?.startsWith('mixedStyle'));

        expect(merged).toBeDefined();
        expect(merged!.font!.color).toBe('#e0ffc1'); // greenBackground overrides redFont
        expect(merged!.alignment!.horizontal).toBe('Right');
        expect(merged!.alignment!.vertical).toBe('Bottom'); // override base "cell"
        expect(merged!.interior!.color).toBe('#008000');
    });

    it('retains base style when only one excelStyle is applied', () => {
        const session = collectSession({
            baseExcelStyles: baseStyles,
            styleAdapter: { adapt: () => ['redFont'] },
        });

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            getColSpan: () => 1,
            isAllowFormula: () => false,
        } as any;
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: 'v' }, styleId: ['redFont'] }],
            },
        ]);

        const { styles: excelStyles } = session.finish();
        const red = excelStyles.find((s) => s.id === 'redFont');

        expect(red).toBeDefined();
        expect(red!.font!.color).toBe('#ff0000');
        expect(excelStyles.some((s) => s.id?.startsWith('mixedStyle'))).toBe(false);
    });

    it('applies header and headerGroup styles to headers', () => {
        const headerStyles = [
            { id: 'header', alignment: { vertical: 'Center' as const }, font: { color: '#111111' } },
            { id: 'headerGroup', font: { bold: true } },
        ];

        const session = collectSession({
            baseExcelStyles: headerStyles,
            processGroupHeaderCallback: () => 'Group',
            styleAdapter: {
                adapt: (p) => {
                    if (p.rowType === 'HEADER_GROUPING') {
                        return ['header', 'headerGroup'];
                    }
                    if (p.rowType === 'HEADER') {
                        return ['header'];
                    }
                    return ['cell'];
                },
            },
        });

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({ headerClass: 'customHeader' }),
            getColSpan: () => 1,
            isAllowFormula: () => false,
            getColId: () => 'c1',
        } as any;
        session.prepare([colStub]);

        // trigger header rows
        const columnGroup = {} as any;
        session
            .onNewHeaderGroupingRow()
            .onCell({ type: 'group', column: columnGroup, columnIndex: 0, columnSpan: 2, rowSpan: 1 });
        addColumnHeader(session.onNewHeaderRow(), colStub, 0);

        const { rows } = session.finish().worksheet.table;
        expect(rows[0].cells[0].styleId).toContain('mixedStyle'); // merged header + headerGroup
        expect(rows[1].cells[0].styleId).toBe('header'); // plain header style
    });

    it('adds quote prefix style when value starts with apostrophe', () => {
        const session = collectSession({
            baseExcelStyles: baseStyles as any,
            styleAdapter: { adapt: () => ['cell', 'redFont'] },
        });
        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({}),
            getColSpan: () => 1,
            isAllowFormula: () => false,
        } as any;
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: "'text" }, styleId: ['cell', 'redFont'] }],
            },
        ]);

        const { styles: excelStyles } = session.finish();
        const quoteStyle = excelStyles.find((s) => s.id === '_quotePrefix');
        expect(quoteStyle).toBeDefined();
    });

    it('skips Excel table when exportAsExcelTable is true but pivot mode is active', () => {
        const workbook = new Workbook();
        const warnSpy = vi.fn();
        const session = createSession(
            { exportAsExcelTable: true, pivotModeActive: true, log: { warn: warnSpy } as any },
            workbook
        );
        const column = createColumnStub('a');
        session.prepare([column]);
        addColumnHeader(session.onNewHeaderRow(), column, 0);
        session.addCustomContent([{ cells: [{ data: { type: 'n', value: '1' } }] }]);
        const worksheetXml = session.parse();

        // a skipped table must not leave a tableParts relationship
        expect(worksheetXml).not.toContain('tableParts');
        expect(warnSpy).toHaveBeenCalledWith(163, { featureName: 'pivot mode' });
    });
});
