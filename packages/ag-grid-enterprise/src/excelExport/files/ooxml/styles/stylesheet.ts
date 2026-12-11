import type { ExcelBorders, ExcelFont, ExcelInterior, XmlElement } from 'ag-grid-community';

import { numberFormatMap } from '../../../assets/excelConstants';
import { convertLegacyBorder, convertLegacyColor, convertLegacyPattern } from '../../../assets/excelLegacyConvert';
import type { WorksheetStyle } from '../../../workbookTypes';
import bordersFactory from './borders';
import cellStylesXfsFactory from './cellStyleXfs';
import cellStylesFactory from './cellStyles';
import cellXfsFactory from './cellXfs';
import fillsFactory from './fills';
import { convertLegacyFont, defaultFont, getFontKey } from './fontUtils';
import fontsFactory from './fonts';
import numberFormatsFactory from './numberFormats';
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
    private readonly stylesBySheet: Map<number, Map<string, number>>;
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
        this.stylesBySheet = new Map();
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
        this.stylesBySheet.clear();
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

    public registerStyles(styles: WorksheetStyle[], currentSheet: number): void {
        const stylesMap = new Map<string, number>();
        this.stylesBySheet.set(currentSheet, stylesMap);
        for (let i = 0, len = styles.length; i < len; ++i) {
            this.registerStyle(styles[i], stylesMap);
        }
    }

    public getStyleId(name: string, currentSheet: number): number {
        return this.stylesBySheet.get(currentSheet)?.get(name) ?? 0;
    }

    public getTemplate(defaultFontSize: number): XmlElement {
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
                    xmlns: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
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

    private registerFill(fill: ExcelInterior): number {
        const registeredFills = this.registeredFills;
        const convertedPattern = convertLegacyPattern(fill.pattern);
        const convertedFillColor = convertLegacyColor(fill.color);
        const convertedPatternColor = convertLegacyColor(fill.patternColor);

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

    private registerNumberFmt(format: string): number {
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

    private registerBorders(borders: ExcelBorders): number {
        const registeredBorders = this.registeredBorders;
        const { borderBottom, borderTop, borderLeft, borderRight } = borders;
        let bottomStyle: string | undefined;
        let topStyle: string | undefined;
        let leftStyle: string | undefined;
        let rightStyle: string | undefined;
        let bottomColor: string | undefined;
        let topColor: string | undefined;
        let leftColor: string | undefined;
        let rightColor: string | undefined;

        if (borderLeft) {
            leftStyle = convertLegacyBorder(borderLeft.lineStyle, borderLeft.weight);
            leftColor = convertLegacyColor(borderLeft.color);
        }

        if (borderRight) {
            rightStyle = convertLegacyBorder(borderRight.lineStyle, borderRight.weight);
            rightColor = convertLegacyColor(borderRight.color);
        }

        if (borderBottom) {
            bottomStyle = convertLegacyBorder(borderBottom.lineStyle, borderBottom.weight);
            bottomColor = convertLegacyColor(borderBottom.color);
        }
        if (borderTop) {
            topStyle = convertLegacyBorder(borderTop.lineStyle, borderTop.weight);
            topColor = convertLegacyColor(borderTop.color);
        }

        let pos = registeredBorders.findIndex((currentBorder) => {
            const { left, right, top, bottom } = currentBorder;
            if (!left && (leftStyle || leftColor)) {
                return false;
            }
            if (!right && (rightStyle || rightColor)) {
                return false;
            }
            if (!top && (topStyle || topColor)) {
                return false;
            }
            if (!bottom && (bottomStyle || bottomColor)) {
                return false;
            }

            const { style: clS, color: clC } = left ?? ({} as OoxmlBorder);
            const { style: crS, color: crC } = right ?? ({} as OoxmlBorder);
            const { style: ctS, color: ctC } = top ?? ({} as OoxmlBorder);
            const { style: cbS, color: cbC } = bottom ?? ({} as OoxmlBorder);

            if (clS != leftStyle || clC != leftColor) {
                return false;
            }
            if (crS != rightStyle || crC != rightColor) {
                return false;
            }
            if (ctS != topStyle || ctC != topColor) {
                return false;
            }
            if (cbS != bottomStyle || cbC != bottomColor) {
                return false;
            }

            return true;
        });

        if (pos === -1) {
            pos = registeredBorders.length;
            registeredBorders.push({
                left: {
                    style: leftStyle,
                    color: leftColor,
                },
                right: {
                    style: rightStyle,
                    color: rightColor,
                },
                top: {
                    style: topStyle,
                    color: topColor,
                },
                bottom: {
                    style: bottomStyle,
                    color: bottomColor,
                },
                diagonal: {
                    style: undefined,
                    color: undefined,
                },
            });
        }

        return pos;
    }

    private registerFont(font: ExcelFont): number {
        const { fontIds, registeredFonts } = this;
        const convertedFont = convertLegacyFont(font);
        const key = getFontKey(convertedFont);
        let pos = fontIds.get(key);
        if (pos === undefined) {
            pos = registeredFonts.length;
            registeredFonts.push(convertedFont);
            fontIds.set(key, pos);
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
}
