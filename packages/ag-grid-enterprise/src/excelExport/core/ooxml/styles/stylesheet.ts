import { SPREADSHEET_NAMESPACE, numberFormatMap } from '../../assets/excelConstants';
import type { XmlTreeElement } from '../../assets/xmlFactory';
import type { CellBorders, CellFill, CellFont, WorksheetStyle } from '../../worksheetStyle';
import bordersFactory from './borders';
import cellStylesXfsFactory from './cellStyleXfs';
import cellStylesFactory from './cellStyles';
import cellXfsFactory from './cellXfs';
import fillsFactory from './fills';
import { defaultFont, getFontKey, toOoxmlFont } from './fontUtils';
import fontsFactory from './fonts';
import numberFormatsFactory from './numberFormats';
import { getFillPattern, toArgb, toOoxmlBorder } from './styleMapping';
import type {
    OoxmlBorder,
    OoxmlBorders,
    OoxmlCellFormat,
    OoxmlFill,
    OoxmlFont,
    OoxmlNamedStyle,
    OoxmlNumberFormat,
} from './styleTypes';
import { getXfKey } from './xf';

export class Stylesheet {
    private readonly fontIds: Map<string, number>;
    private readonly cellXfIds: Map<string, number>;
    private readonly registeredNumberFmts: OoxmlNumberFormat[];
    private readonly registeredFonts: OoxmlFont[];
    private readonly registeredFills: OoxmlFill[];
    private readonly registeredBorders: OoxmlBorders[];
    private readonly registeredCellStyleXfs: OoxmlCellFormat[];
    private readonly registeredCellXfs: OoxmlCellFormat[];
    private readonly registeredCellStyles: OoxmlNamedStyle[];

    public constructor() {
        this.registeredNumberFmts = [];
        this.registeredFonts = [defaultFont];
        this.fontIds = new Map([[getFontKey(defaultFont), 0]]);
        this.registeredFills = [{ patternType: 'none' }, { patternType: 'gray125' }];
        this.registeredBorders = [
            { left: undefined, right: undefined, top: undefined, bottom: undefined, diagonal: undefined },
        ];
        this.registeredCellStyleXfs = [{ borderId: 0, fillId: 0, fontId: 0, numFmtId: 0 }];
        this.registeredCellXfs = [{ borderId: 0, fillId: 0, fontId: 0, numFmtId: 0, xfId: 0 }];
        this.cellXfIds = new Map();
        this.registeredCellStyles = [{ builtinId: 0, name: 'Normal', xfId: 0 }];
    }

    public clear(): void {
        this.fontIds.clear();
        this.cellXfIds.clear();
        this.registeredNumberFmts.length = 0;
        this.registeredFonts.length = 0;
        this.registeredFills.length = 0;
        this.registeredBorders.length = 0;
        this.registeredCellStyleXfs.length = 0;
        this.registeredCellXfs.length = 0;
        this.registeredCellStyles.length = 0;
    }

    /** Maps worksheet style IDs to cell format indices shared across the workbook. */
    public registerStyles(styles: readonly WorksheetStyle[]): ReadonlyMap<string, number> {
        const stylesMap = new Map<string, number>();
        for (const style of styles) {
            this.registerStyle(style, stylesMap);
        }
        return stylesMap;
    }

    public getTemplate(defaultFontSize: number): XmlTreeElement {
        const numberFormats = numberFormatsFactory.getTemplate(this.registeredNumberFmts);
        const fonts = fontsFactory.getTemplate(
            this.registeredFonts.map((font) => ({ ...font, size: font.size ?? defaultFontSize }))
        );
        const fills = fillsFactory.getTemplate(this.registeredFills);
        const borders = bordersFactory.getTemplate(this.registeredBorders);
        const cellStylesXfs = cellStylesXfsFactory.getTemplate(this.registeredCellStyleXfs);
        const cellXfs = cellXfsFactory.getTemplate(this.registeredCellXfs);
        const cellStyles = cellStylesFactory.getTemplate(this.registeredCellStyles);

        return {
            name: 'styleSheet',
            properties: {
                rawMap: {
                    'mc:Ignorable': 'x14ac x16r2 xr',
                    xmlns: SPREADSHEET_NAMESPACE,
                    'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006',
                    'xmlns:x14ac': 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac',
                    'xmlns:x16r2': 'http://schemas.microsoft.com/office/spreadsheetml/2015/02/main',
                    'xmlns:xr': 'http://schemas.microsoft.com/office/spreadsheetml/2014/revision',
                },
            },
            children: [
                numberFormats,
                fonts,
                fills,
                borders,
                cellStylesXfs,
                cellXfs,
                cellStyles,
                {
                    name: 'tableStyles',
                    properties: {
                        rawMap: {
                            count: 0,
                            defaultPivotStyle: 'PivotStyleLight16',
                            defaultTableStyle: 'TableStyleMedium2',
                        },
                    },
                },
            ],
        };
    }

    /** Reuses a built-in or registered number format before allocating a custom ID. */
    public registerNumberFmt(format: string): number {
        if (numberFormatMap[format]) {
            return numberFormatMap[format];
        }

        const registeredNumberFmts = this.registeredNumberFmts;
        let pos = registeredNumberFmts.findIndex((currentFormat) => currentFormat.formatCode === format);

        if (pos === -1) {
            pos = registeredNumberFmts.length + 164;
            registeredNumberFmts.push({ formatCode: format, numFmtId: pos });
        } else {
            pos = registeredNumberFmts[pos].numFmtId;
        }

        return pos;
    }

    private registerStyle(config: WorksheetStyle, stylesMap: Map<string, number>): void {
        const { alignment, borders, font, interior, numberFormat, protection, quotePrefix } = config;
        const id = config.id;
        let currentFill = 0;
        let currentBorder = 0;
        let currentFont = 0;
        let currentNumberFmt = 0;

        if (!id) {
            return;
        }

        if (stylesMap.has(id)) {
            return;
        }

        if (interior) {
            currentFill = this.registerFill(interior);
        }

        if (borders) {
            currentBorder = this.registerBorders(borders);
        }

        if (font) {
            currentFont = this.registerFont(font);
        }

        if (numberFormat) {
            currentNumberFmt = this.registerNumberFmt(numberFormat.format);
        }

        const xf: OoxmlCellFormat = {
            alignment: alignment ? { ...alignment } : undefined,
            borderId: currentBorder || 0,
            fillId: currentFill || 0,
            fontId: currentFont || 0,
            numFmtId: currentNumberFmt || 0,
            protection: protection ? { ...protection } : undefined,
            quotePrefix: quotePrefix,
            xfId: 0,
        };
        const { cellXfIds, registeredCellXfs } = this;
        const key = getXfKey(xf);
        let pos = cellXfIds.get(key);
        if (pos === undefined) {
            pos = registeredCellXfs.length;
            registeredCellXfs.push(xf);
            cellXfIds.set(key, pos);
        }
        stylesMap.set(id, pos);
    }

    private registerFill(fill: CellFill): number {
        const registeredFills = this.registeredFills;
        const convertedPattern = getFillPattern(fill.pattern);
        const convertedFillColor = toArgb(fill.color);
        const convertedPatternColor = toArgb(fill.patternColor);

        let pos = registeredFills.findIndex((currentFill) => {
            const { patternType, fgRgb, bgRgb } = currentFill;

            return !(patternType != convertedPattern || fgRgb != convertedFillColor || bgRgb != convertedPatternColor);
        });

        if (pos === -1) {
            pos = registeredFills.length;
            registeredFills.push({
                patternType: convertedPattern,
                fgRgb: convertedFillColor,
                bgRgb: convertedPatternColor,
            });
        }

        return pos;
    }

    private registerBorders(borders: CellBorders): number {
        const left = toOoxmlBorder(borders.borderLeft);
        const right = toOoxmlBorder(borders.borderRight);
        const top = toOoxmlBorder(borders.borderTop);
        const bottom = toOoxmlBorder(borders.borderBottom);
        const existing = this.registeredBorders.findIndex(
            (entry) =>
                sameBorder(entry.left, left) &&
                sameBorder(entry.right, right) &&
                sameBorder(entry.top, top) &&
                sameBorder(entry.bottom, bottom)
        );
        if (existing !== -1) {
            return existing;
        }
        return this.registeredBorders.push({ left, right, top, bottom, diagonal: {} }) - 1;
    }

    private registerFont(font: CellFont): number {
        const { fontIds, registeredFonts } = this;
        const convertedFont = toOoxmlFont(font);
        const key = getFontKey(convertedFont);
        let pos = fontIds.get(key);
        if (pos === undefined) {
            pos = registeredFonts.length;
            registeredFonts.push(convertedFont);
            fontIds.set(key, pos);
        }

        return pos;
    }
}

function sameBorder(left: OoxmlBorder | undefined, right: OoxmlBorder): boolean {
    return left?.style === right.style && left?.color === right.color;
}
