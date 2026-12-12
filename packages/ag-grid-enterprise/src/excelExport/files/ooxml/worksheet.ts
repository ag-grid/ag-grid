import { _escapeString, _getOwn } from 'ag-stack';

import type {
    ExcelFont,
    ExcelHeaderFooterConfig,
    ExcelHeaderFooterContent,
    ExcelSheetMargin,
    ExcelSheetPageSetup,
    ExcelSheetProtection,
} from 'ag-grid-community';

import { DEFAULT_BASE_COLUMN_WIDTH, DEFAULT_ROW_HEIGHT } from '../../assets/excelConstants';
import { getExcelColumnName } from '../../assets/excelUtils';
import type { XmlFactoryElement, XmlTreeElement } from '../../assets/xmlFactory';
import type { HeaderFooterPosition } from '../../drawingTypes';
import type {
    OoxmlTable,
    ResolvedWorksheet,
    WorksheetColumn,
    WorksheetOptions,
    WorksheetResources,
    WorksheetRow,
} from '../../workbookTypes';
import colFactory from './column';
import mergeCellFactory from './mergeCell';
import rowFactory from './row';

const getMergedCellsAndAddColumnGroups = (
    rows: WorksheetRow[],
    cols: WorksheetColumn[],
    suppressColumnOutline: boolean
): string[] => {
    const mergedCells: string[] = [];
    const cellsWithCollapsibleGroups: number[][] = [];

    rows.forEach((currentRow, rowIdx) => {
        const cells = currentRow.cells;
        let merges = 0;
        let lastCol: WorksheetColumn;

        cells.forEach((currentCell, cellIdx) => {
            const min = cellIdx + merges + 1;
            const start = getExcelColumnName(min);
            const outputRow = rowIdx + 1;

            const mergeAcross = currentCell.mergeAcross ?? 0;
            const mergeDown = currentCell.mergeDown ?? 0;
            if (mergeAcross || mergeDown) {
                merges += mergeAcross;
                const end = getExcelColumnName(cellIdx + merges + 1);
                mergedCells.push(`${start}${outputRow}:${end}${outputRow + mergeDown}`);
            }

            if (!cols[min - 1]) {
                cols[min - 1] = {};
            }

            const { collapsibleRanges } = currentCell;

            if (collapsibleRanges) {
                collapsibleRanges.forEach((range) => {
                    cellsWithCollapsibleGroups.push([min + range[0], min + range[1]]);
                });
            }

            lastCol = cols[min - 1];
            lastCol.min = min;
            lastCol.max = min;
            currentCell.ref = `${start}${outputRow}`;
        });
    });

    if (!suppressColumnOutline) {
        applyColumnOutlineLevels(cols, cellsWithCollapsibleGroups);
    }

    return mergedCells;
};

// stamps `outlineLevel` on the per-column entries rather than emitting extra <col> records:
// overlapping <col> definitions are invalid OOXML and consumers resolve them inconsistently.
const applyColumnOutlineLevels = (cols: WorksheetColumn[], collapsibleRanges: number[][]): void => {
    const outlineLevelByColumn = new Map<number, number>();

    // each header row contributes one range per collapsible group, so a column covered by
    // both an outer and an inner group naturally accumulates a deeper nesting level
    for (let i = 0, len = collapsibleRanges.length; i < len; ++i) {
        const [rangeStart, rangeEnd] = collapsibleRanges[i];
        for (let column = rangeStart; column <= rangeEnd; ++column) {
            outlineLevelByColumn.set(column, (outlineLevelByColumn.get(column) ?? 0) + 1);
        }
    }

    outlineLevelByColumn.forEach((level, column) => {
        if (!cols[column - 1]) {
            cols[column - 1] = { min: column, max: column };
        }

        // Excel only supports up to 7 levels of outline
        cols[column - 1].outlineLevel = Math.min(level, 7);
    });
};

const getPageOrientation = (orientation?: 'Portrait' | 'Landscape'): 'portrait' | 'landscape' => {
    if (!orientation || (orientation !== 'Portrait' && orientation !== 'Landscape')) {
        return 'portrait';
    }

    return orientation.toLocaleLowerCase() as 'portrait' | 'landscape';
};

// MS-OI29500 pageSetup paperSize identifiers, not positions in the supported-size list.
const pageSizeMap: Record<NonNullable<ExcelSheetPageSetup['pageSize']>, number> = {
    Letter: 1,
    'Letter Small': 2,
    Tabloid: 3,
    Ledger: 4,
    Legal: 5,
    Statement: 6,
    Executive: 7,
    A3: 8,
    A4: 9,
    'A4 Small': 10,
    A5: 11,
    A6: 70,
    B4: 12,
    B5: 13,
    Folio: 14,
    Envelope: 36,
    'Envelope DL': 27,
    'Envelope C5': 28,
    'Envelope B5': 34,
    'Envelope C3': 29,
    'Envelope C4': 30,
    'Envelope C6': 31,
    'Envelope Monarch': 37,
    'Japanese Postcard': 43,
    'Japanese Double Postcard': 69,
};

const getPageSize = (pageSize?: string): number => {
    return pageSize == null ? 1 : (_getOwn(pageSizeMap, pageSize) ?? 1);
};

const replaceHeaderFooterTokens = (value: string): string => {
    const map = {
        '&[Page]': '&P',
        '&[Pages]': '&N',
        '&[Date]': '&D',
        '&[Time]': '&T',
        '&[Tab]': '&A',
        '&[Path]': '&Z',
        '&[File]': '&F',
        '&[Picture]': '&G',
    };

    for (const key of Object.keys(map) as (keyof typeof map)[]) {
        value = value.replace(key, map[key]);
    }

    return value;
};

const getHeaderPosition = (position?: string): 'L' | 'C' | 'R' => {
    if (position === 'Center') {
        return 'C';
    }
    if (position === 'Right') {
        return 'R';
    }

    return 'L';
};

const applyHeaderFontStyle = (headerString: string, font?: ExcelFont): string => {
    if (!font) {
        return headerString;
    }

    headerString += '&amp;&quot;';
    headerString += font.fontName || 'Calibri';

    if (font.bold !== font.italic) {
        headerString += font.bold ? ',Bold' : ',Italic';
    } else if (font.bold) {
        headerString += ',Bold Italic';
    } else {
        headerString += ',Regular';
    }
    headerString += '&quot;';

    if (font.size) {
        headerString += `&amp;${font.size}`;
    }
    if (font.strikeThrough) {
        headerString += '&amp;S';
    }
    if (font.underline) {
        headerString += `&amp;${font.underline === 'Double' ? 'E' : 'U'}`;
    }
    if (font.color) {
        headerString += `&amp;K${font.color.replace('#', '').toUpperCase()}`;
    }

    return headerString;
};

const processHeaderFooterContent = (
    content: ExcelHeaderFooterContent[],
    location: 'H' | 'F',
    rule: 'EVEN' | 'FIRST' | '',
    resources: WorksheetResources
): string =>
    content.reduce((prev, curr) => {
        const pos = getHeaderPosition(curr.position);
        const output = applyHeaderFontStyle(`${prev}&amp;${pos}`, curr.font);

        const { image } = curr;
        if (curr.value === '&[Picture]' && image) {
            const imagePosition: HeaderFooterPosition = `${pos}${location}${rule}`;
            if (!resources.headerFooterImages.some((entry) => entry.headerFooterPosition === imagePosition)) {
                const { id, imageType, base64, altText, width, height, brightness, contrast, recolor } = image;
                resources.headerFooterImages.push({
                    id,
                    imageType,
                    base64,
                    altText,
                    width,
                    height,
                    brightness,
                    contrast,
                    recolor,
                    headerFooterPosition: imagePosition,
                });
            }
        }

        return `${output}${_escapeString(replaceHeaderFooterTokens(curr.value))}`;
    }, '');

const buildHeaderFooter = (
    headerFooterConfig: ExcelHeaderFooterConfig,
    resources: WorksheetResources
): XmlTreeElement[] => {
    const rules: ['all', 'first', 'even'] = ['all', 'first', 'even'];
    const headersAndFooters = [] as XmlTreeElement[];

    rules.forEach((rule) => {
        const headerFooter = headerFooterConfig[rule];
        const namePrefix = rule === 'all' ? 'odd' : rule;

        if (!headerFooter) {
            return;
        }

        for (const key of Object.keys(headerFooter)) {
            const value: ExcelHeaderFooterContent[] = (headerFooter as any)[key];
            const nameSuffix = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
            const location: 'H' | 'F' = key[0].toUpperCase() as 'H' | 'F';

            if (value) {
                const normalizedRule: 'FIRST' | 'EVEN' | '' =
                    rule === 'all' ? '' : (rule.toUpperCase() as 'FIRST' | 'EVEN');
                headersAndFooters.push({
                    name: `${namePrefix}${nameSuffix}`,
                    properties: {
                        rawMap: { 'xml:space': 'preserve' },
                    },
                    textNode: processHeaderFooterContent(value, location, normalizedRule, resources),
                });
            }
        }
    });

    return headersAndFooters;
};

const addColumns = (columns: WorksheetColumn[]) => {
    return (params: ComposedWorksheetParams) => {
        if (columns.length) {
            params.children.push({
                name: 'cols',
                children: columns.map((column) => colFactory.getTemplate(column)),
            });
        }
        return params;
    };
};

const registerSheetComments = (resources: WorksheetResources, rows: WorksheetRow[]) => {
    const comments = [];

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
        const cells = rows[rowIndex].cells;

        for (let cellIndex = 0; cellIndex < cells.length; cellIndex++) {
            const cell = cells[cellIndex];

            if (!cell.note || !cell.ref) {
                continue;
            }

            comments.push({
                ref: cell.ref,
                text: cell.note.text,
                author: cell.note.author,
            });
        }
    }

    resources.comments = comments;
};

function* getRowTemplates(rows: WorksheetRow[], styleIds: ReadonlyMap<string, number>): Iterable<XmlTreeElement> {
    for (let i = 0, len = rows.length; i < len; ++i) {
        yield rowFactory.getTemplate(rows[i], i, styleIds);
    }
}

const addSheetData = (rows: WorksheetRow[], styleIds: ReadonlyMap<string, number>) => {
    return (params: ComposedWorksheetParams) => {
        if (rows.length) {
            params.children.push({
                name: 'sheetData',
                children: getRowTemplates(rows, styleIds),
            });
        }
        return params;
    };
};

const getPasswordHash = (password: string): string => {
    const passwordLength = password.length;
    if (!passwordLength) {
        return '';
    }

    const passwordArray = new Array<number>(passwordLength + 1);
    passwordArray[0] = passwordLength;
    for (let i = 1; i <= passwordLength; i++) {
        passwordArray[i] = password.charCodeAt(i - 1) & 0xff;
    }

    let verifier = 0x0000;
    for (let i = passwordArray.length - 1; i >= 0; i--) {
        const passwordByte = passwordArray[i];
        const intermediate1 = (verifier & 0x4000) === 0x0000 ? 0 : 1;
        const intermediate2 = (verifier << 1) & 0x7fff;
        verifier = (intermediate1 | intermediate2) ^ passwordByte;
    }

    return (verifier ^ 0xce4b).toString(16).toUpperCase().padStart(4, '0');
};

const addSheetProtection = (protectSheet?: boolean | ExcelSheetProtection) => {
    return (params: ComposedWorksheetParams) => {
        if (!protectSheet) {
            return params;
        }

        const sheetProtection: ExcelSheetProtection = typeof protectSheet === 'boolean' ? {} : protectSheet;

        const rawMap: Record<string, string | number | undefined> = {
            sheet: 1,
        };

        const passwordHash = sheetProtection.password ? getPasswordHash(sheetProtection.password) : '';
        if (passwordHash) {
            rawMap.password = passwordHash;
        }

        const defaults: Record<Exclude<keyof ExcelSheetProtection, 'password'>, boolean> = {
            autoFilter: false,
            deleteColumns: false,
            deleteRows: false,
            formatCells: false,
            formatColumns: false,
            formatRows: false,
            insertColumns: false,
            insertHyperlinks: false,
            insertRows: false,
            pivotTables: false,
            selectLockedCells: true,
            selectUnlockedCells: true,
        };

        (Object.keys(defaults) as Exclude<keyof ExcelSheetProtection, 'password'>[]).forEach(
            (key: Exclude<keyof ExcelSheetProtection, 'password'>) => {
                const allow = sheetProtection[key];
                if (allow == null || allow === defaults[key]) {
                    return;
                }

                rawMap[key] = allow ? 0 : 1;
            }
        );

        params.children.push({
            name: 'sheetProtection',
            properties: {
                rawMap,
            },
        });
        return params;
    };
};

const addMergeCells = (mergeCells: string[]) => {
    return (params: ComposedWorksheetParams) => {
        if (mergeCells.length) {
            params.children.push({
                name: 'mergeCells',
                properties: {
                    rawMap: {
                        count: mergeCells.length,
                    },
                },
                children: mergeCells.map((mergedCell) => mergeCellFactory.getTemplate(mergedCell)),
            });
        }
        return params;
    };
};

const addPageMargins = (margins: ExcelSheetMargin) => {
    return (params: ComposedWorksheetParams) => {
        const { top = 0.75, right = 0.7, bottom = 0.75, left = 0.7, header = 0.3, footer = 0.3 } = margins;

        params.children.push({
            name: 'pageMargins',
            properties: {
                rawMap: { bottom, footer, header, left, right, top },
            },
        });

        return params;
    };
};

const addPageSetup = (pageSetup?: ExcelSheetPageSetup) => {
    return (params: ComposedWorksheetParams) => {
        if (pageSetup) {
            params.children.push({
                name: 'pageSetup',
                properties: {
                    rawMap: {
                        horizontalDpi: 0,
                        verticalDpi: 0,
                        orientation: getPageOrientation(pageSetup.orientation),
                        paperSize: getPageSize(pageSetup.pageSize),
                    },
                },
            });
        }
        return params;
    };
};

const addHeaderFooter = (resources: WorksheetResources, headerFooterConfig?: ExcelHeaderFooterConfig) => {
    return (params: ComposedWorksheetParams) => {
        if (!headerFooterConfig) {
            return params;
        }

        const differentFirst = headerFooterConfig.first != null ? 1 : 0;
        const differentOddEven = headerFooterConfig.even != null ? 1 : 0;

        params.children.push({
            name: 'headerFooter',
            properties: {
                rawMap: {
                    differentFirst,
                    differentOddEven,
                },
            },
            children: buildHeaderFooter(headerFooterConfig, resources),
        });
        return params;
    };
};

const addExcelTableRel = (excelTable?: OoxmlTable) => {
    return (params: ComposedWorksheetParams) => {
        if (excelTable) {
            params.children.push({
                name: 'tableParts',
                properties: {
                    rawMap: {
                        count: '1',
                    },
                },
                children: [
                    {
                        name: 'tablePart',
                        properties: {
                            rawMap: {
                                'r:id': `rId${++params.rIdCounter}`,
                            },
                        },
                    },
                ],
            });
        }

        return params;
    };
};

const addDrawingRel = (resources: WorksheetResources) => {
    return (params: ComposedWorksheetParams) => {
        if (resources.imageIds.size) {
            params.children.push({
                name: 'drawing',
                properties: {
                    rawMap: {
                        'r:id': `rId${++params.rIdCounter}`,
                    },
                },
            });
        }

        return params;
    };
};

const addLegacyDrawingRel = (resources: WorksheetResources) => {
    return (params: ComposedWorksheetParams) => {
        if (resources.comments.length) {
            params.children.push({
                name: 'legacyDrawing',
                properties: {
                    rawMap: {
                        'r:id': `rId${++params.rIdCounter}`,
                    },
                },
            });
        }

        return params;
    };
};

const addVmlDrawingRel = (resources: WorksheetResources) => {
    return (params: ComposedWorksheetParams) => {
        if (resources.headerFooterImages.length) {
            params.children.push({
                name: 'legacyDrawingHF',
                properties: {
                    rawMap: {
                        'r:id': `rId${++params.rIdCounter}`,
                    },
                },
            });
        }

        return params;
    };
};

const getPane = (xSplit: number = 0, ySplit: number = 0) => {
    const shouldSplit = xSplit > 0 || ySplit > 0;

    return shouldSplit
        ? [
              {
                  name: 'pane',
                  properties: {
                      rawMap: {
                          state: shouldSplit ? 'frozen' : undefined,
                          topLeftCell: shouldSplit ? `${getExcelColumnName(xSplit + 1)}${ySplit + 1}` : undefined,
                          xSplit: xSplit === 0 ? undefined : xSplit,
                          ySplit: ySplit === 0 ? undefined : ySplit,
                      },
                  },
              },
          ]
        : undefined;
};

const addSheetViews = (rtl: boolean = false, xSplit?: number, ySplit?: number) => {
    return (params: ComposedWorksheetParams) => {
        params.children.push({
            name: 'sheetViews',
            children: [
                {
                    name: 'sheetView',
                    properties: {
                        rawMap: {
                            rightToLeft: rtl ? '1' : '0',
                            workbookViewId: '0',
                        },
                    },
                    children: getPane(xSplit, ySplit),
                },
            ],
        });
        return params;
    };
};

const addSheetPr = (tabColor?: string) => {
    return (params: ComposedWorksheetParams) => {
        const children: XmlTreeElement[] = [];
        if (tabColor) {
            children.push({ name: 'tabColor', properties: { rawMap: { rgb: tabColor } } });
        }
        children.push({ name: 'outlinePr', properties: { rawMap: { summaryBelow: 0 } } });
        params.children.push({ name: 'sheetPr', children });
        return params;
    };
};

const addSheetFormatPr = (rows: WorksheetRow[], columns: WorksheetColumn[]) => {
    return (params: ComposedWorksheetParams) => {
        const maxRowOutline = rows.reduce((prev, row) => {
            if (row.outlineLevel && row.outlineLevel > prev) {
                return row.outlineLevel;
            }
            return prev;
        }, 0);

        const maxColOutline = columns.reduce((prev: number, column: WorksheetColumn) => {
            if (column.outlineLevel && column.outlineLevel > prev) {
                return column.outlineLevel;
            }
            return prev;
        }, 0);

        params.children.push({
            name: 'sheetFormatPr',
            properties: {
                rawMap: {
                    baseColWidth: DEFAULT_BASE_COLUMN_WIDTH,
                    defaultRowHeight: DEFAULT_ROW_HEIGHT,
                    outlineLevelRow: maxRowOutline ? maxRowOutline : undefined,
                    outlineLevelCol: maxColOutline ? maxColOutline : undefined,
                },
            },
        });
        return params;
    };
};

interface ComposedWorksheetParams {
    children: XmlFactoryElement[];
    rIdCounter: number;
}

const worksheetFactory = {
    getTemplate(params: {
        worksheet: ResolvedWorksheet;
        config: WorksheetOptions;
        resources: WorksheetResources;
        styleIds: ReadonlyMap<string, number>;
    }): XmlFactoryElement {
        const { worksheet, config, resources, styleIds } = params;
        const {
            tabColor,
            margins = {},
            pageSetup,
            headerFooterConfig,
            suppressColumnOutline,
            rightToLeft,
            frozenRowCount,
            frozenColumnCount,
            protectSheet,
        } = config;

        const { table } = worksheet;
        const { rows, columns } = table;
        const mergedCells = columns?.length
            ? getMergedCellsAndAddColumnGroups(rows, columns, !!suppressColumnOutline)
            : [];
        registerSheetComments(resources, rows);

        const worksheetExcelTables = resources.table;

        const { children } = [
            addSheetPr(tabColor),
            addSheetViews(rightToLeft, frozenColumnCount, frozenRowCount),
            addSheetFormatPr(rows, columns ?? []),
            addColumns(columns),
            addSheetData(rows, styleIds),
            addSheetProtection(protectSheet),
            addMergeCells(mergedCells),
            addPageMargins(margins),
            addPageSetup(pageSetup),
            addHeaderFooter(resources, headerFooterConfig),
            addDrawingRel(resources),
            addLegacyDrawingRel(resources),
            addVmlDrawingRel(resources),
            addExcelTableRel(worksheetExcelTables),
        ].reduce((composed, f) => f(composed), { children: [], rIdCounter: 0 });

        return {
            name: 'worksheet',
            properties: {
                prefixedAttributes: [
                    {
                        prefix: 'xmlns:',
                        map: {
                            r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
                        },
                    },
                ],
                rawMap: {
                    xmlns: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
                },
            },
            children,
        };
    },
};

export default worksheetFactory;
