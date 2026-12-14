import * as XLSX from 'xlsx';

import type { ExcelStyle } from 'ag-grid-community';

import { Workbook } from '../core/workbook';
import type { ExcelGridSessionConfig } from './excelSerializingSession';
import { ExcelSerializingSession } from './excelSerializingSession';
import { getExcelWorksheetOptions } from './excelWorksheetAdapter';

const readComments = async (workbook: Workbook): Promise<string> => {
    const bytes = await workbook.write({ author: 'Workbook Author' }).arrayBuffer();
    const zip = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });
    return new TextDecoder().decode(XLSX.CFB.find(zip, '/xl/comments1.xml').content);
};

const stubParams = (
    overrides: Partial<ExcelGridSessionConfig> = {},
    workbook: Workbook = new Workbook()
): ExcelGridSessionConfig => ({
    baseExcelStyles: [],
    styleLinker: () => [],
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
    headerRowCount: 0,
    pivotModeActive: false,
    workbook,
    ...overrides,
});

const basicWorksheet = (name: string, cellValue: string = '1') => ({
    name,
    table: {
        columns: [{ width: 100, displayName: 'A', filterAllowed: true }],
        rows: [{ cells: [{ data: { type: 'n' as const, value: cellValue } }] }],
    },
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

describe('Excel serialising session', () => {
    it('adds table relationships when exporting as Excel table', () => {
        const workbook = new Workbook();
        const worksheet = basicWorksheet('TableSheet');
        const { xml: worksheetXml } = workbook.addWorksheet(
            [],
            worksheet,
            getExcelWorksheetOptions(
                worksheet,
                stubParams({ exportAsExcelTable: true, headerRowCount: 1 }, workbook),
                []
            )
        );
        expect(worksheetXml).toContain('tableParts');
        expect(worksheetXml).toContain('tablePart');
    });

    it('maps non-empty strings to shared string indices', () => {
        const workbook = new Workbook();
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    baseExcelStyles: [{ id: 'cell' }] as any,
                    styleLinker: () => ['cell'],
                },
                workbook
            )
        );

        const colStub = createColumnStub('c1');
        session.prepare([colStub]);

        session.addCustomContent([
            {
                cells: [{ data: { type: 's', value: 'Hello' }, styleId: 'cell' }],
            },
        ]);

        const worksheetXml = session.parse();

        // Shared string cells must have a numeric `<v>` index.
        expect(worksheetXml).toMatch(/t="s"[^>]*>\s*<v>0<\/v>/);
        expect(worksheetXml).not.toMatch(/t="s"[^>]*>\s*<v>\s*<\/v>/);
    });

    it('exports custom-content empty strings as blank cells', () => {
        const workbook = new Workbook();
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    baseExcelStyles: [{ id: 'cell' }] as any,
                    styleLinker: () => ['cell'],
                },
                workbook
            )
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
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    baseExcelStyles: [{ id: 'numeric', dataType: 'Number' }] as any,
                },
                workbook
            )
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
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    colNames: { getDisplayNameForColumn: (column: any) => column.getColId() } as any,
                    valueSvc: rowValueServiceStub(),
                },
                workbook
            )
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

        rowData.forEach((data) => {
            const node = { data, group: false, footer: false } as any;
            const row = session.onNewBodyRow(node);
            row.onColumn(athleteCol, 0, node);
            row.onColumn(countryCol, 1, node);
        });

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
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    baseExcelStyles: [{ id: 'header', borders: { borderBottom: { color: '#111111' } } }],
                    styleLinker: () => ['header'],
                },
                workbook
            )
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
        const createSpanningHeaderStyle = (headerStyle?: ExcelStyle): ExcelStyle => {
            const session = new ExcelSerializingSession(
                stubParams({
                    baseExcelStyles: headerStyle ? [headerStyle] : [],
                    styleLinker: () => (headerStyle ? [headerStyle.id] : []),
                })
            );
            const column = createColumnStub('gold');
            session.prepare([column]);
            session
                .onNewHeaderGroupingRow()
                .onCell({ type: 'column', column, columnIndex: 0, columnSpan: 1, rowSpan: 2 });

            const rows = (session as unknown as { rows: Array<{ cells: Array<{ styleId?: string }> }> }).rows;
            const excelStyles = (session as unknown as { excelStyles: ExcelStyle[] }).excelStyles;
            return excelStyles.find((style) => style.id === rows[0].cells[0].styleId)!;
        };

        expect(createSpanningHeaderStyle().alignment?.vertical).toBe('Center');
        expect(
            createSpanningHeaderStyle({ id: 'bottomHeader', alignment: { vertical: 'Bottom' } }).alignment?.vertical
        ).toBe('Bottom');
    });

    it('omits trailing blank cells for AG-5330 keyboard navigation semantics', () => {
        const workbook = new Workbook();
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    colNames: { getDisplayNameForColumn: (column: any) => column.getColId() } as any,
                    valueSvc: rowValueServiceStub(),
                },
                workbook
            )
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
        const session = new ExcelSerializingSession(stubParams({}, workbook));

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
        const session = new ExcelSerializingSession(stubParams({}, workbook));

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
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    notesSvc: noteServiceStub({ text: 'Grid note', author: 'Chris' }),
                },
                workbook
            )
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
        const session = new ExcelSerializingSession(
            stubParams(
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
            )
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
        const session = new ExcelSerializingSession(
            stubParams(
                {
                    suppressGridNotesExport: true,
                    processNoteCallback: () => ({
                        text: 'Injected during export',
                    }),
                },
                workbook
            )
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
        const session = new ExcelSerializingSession(stubParams({}, workbook));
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
        const session = new ExcelSerializingSession(
            stubParams({
                baseExcelStyles: baseStyles,
                styleLinker: () => ['cell', 'redFont', 'greenBackground'],
            })
        );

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

        const excelStyles = (session as unknown as { excelStyles: ExcelStyle[] }).excelStyles;
        const merged = excelStyles.find((s) => s.id?.startsWith('mixedStyle'));

        expect(merged).toBeDefined();
        expect(merged!.font!.color).toBe('#e0ffc1'); // greenBackground overrides redFont
        expect(merged!.alignment!.horizontal).toBe('Right');
        expect(merged!.alignment!.vertical).toBe('Bottom'); // override base "cell"
        expect(merged!.interior!.color).toBe('#008000');
    });

    it('retains base style when only one excelStyle is applied', () => {
        const session = new ExcelSerializingSession(
            stubParams({
                baseExcelStyles: baseStyles,
                styleLinker: () => ['redFont'],
            })
        );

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

        const excelStyles = (session as unknown as { excelStyles: ExcelStyle[] }).excelStyles;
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

        const session = new ExcelSerializingSession(
            stubParams({
                baseExcelStyles: headerStyles,
                styleLinker: (p) => {
                    if (p.rowType === 'HEADER_GROUPING') {
                        return ['header', 'headerGroup'];
                    }
                    if (p.rowType === 'HEADER') {
                        return ['header'];
                    }
                    return ['cell'];
                },
            })
        );

        const colStub = {
            getActualWidth: () => 100,
            isFilterAllowed: () => false,
            getDefinition: () => ({ headerClass: 'customHeader' }),
            getColSpan: () => 1,
            isAllowFormula: () => false,
            getColId: () => 'c1',
        } as any;
        session.prepare([colStub]);

        // Trigger header rows
        const columnGroup = {} as any;
        (session as any).extractGroupHeaderValue = () => 'Group';
        session
            .onNewHeaderGroupingRow()
            .onCell({ type: 'group', column: columnGroup, columnIndex: 0, columnSpan: 2, rowSpan: 1 });
        addColumnHeader(session.onNewHeaderRow(), colStub, 0);

        const rows = (session as any).rows as any[];
        expect(rows[0].cells[0].styleId).toContain('mixedStyle'); // merged header + headerGroup
        expect(rows[1].cells[0].styleId).toBe('header'); // plain header style
    });

    it('adds quote prefix style when value starts with apostrophe', () => {
        const session = new ExcelSerializingSession(
            stubParams({
                baseExcelStyles: baseStyles as any,
                styleLinker: () => ['cell', 'redFont'],
            })
        );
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

        const excelStyles = (session as unknown as { excelStyles: ExcelStyle[] }).excelStyles;
        const quoteStyle = excelStyles.find((s) => s.id === '_quotePrefix');
        expect(quoteStyle).toBeDefined();
    });

    it('skips Excel table when exportAsExcelTable is true but pivot mode is active', () => {
        const workbook = new Workbook();
        const warnSpy = vi.fn();
        const worksheet = basicWorksheet('TableSkip');
        const { xml: worksheetXml } = workbook.addWorksheet(
            [],
            worksheet,
            getExcelWorksheetOptions(
                worksheet,
                stubParams(
                    {
                        exportAsExcelTable: true,
                        headerRowCount: 1,
                        pivotModeActive: true,
                        log: { warn: warnSpy } as any,
                    },
                    workbook
                ),
                []
            )
        );

        // When table is skipped, there should be no tableParts rel
        expect(worksheetXml).not.toContain('tableParts');
        expect(warnSpy).toHaveBeenCalled();
    });
});
