import type { ExcelAlignment, ExcelFont, ExcelProtection } from 'ag-grid-community';

export interface OoxmlBorder {
    style?: string;
    color?: string;
}

export interface OoxmlBorders {
    left?: OoxmlBorder;
    right?: OoxmlBorder;
    top?: OoxmlBorder;
    bottom?: OoxmlBorder;
    diagonal?: OoxmlBorder;
}

export interface OoxmlFill {
    patternType: string;
    fgTheme?: string;
    fgTint?: string;
    fgRgb?: string;
    bgIndexed?: string;
    bgRgb?: string;
}

export interface OoxmlNumberFormat {
    formatCode: string;
    numFmtId: number;
}

export interface OoxmlFont extends Omit<ExcelFont, 'color' | 'underline' | 'verticalAlign'> {
    color: { rgb: string } | { theme: string };
    scheme?: string;
    underline?: Lowercase<NonNullable<ExcelFont['underline']>>;
    verticalAlign?: Lowercase<NonNullable<ExcelFont['verticalAlign']>>;
}

export interface OoxmlCellFormat {
    alignment?: ExcelAlignment;
    borderId: number;
    fillId: number;
    fontId: number;
    numFmtId: number;
    quotePrefix?: number;
    xfId?: number;
    protection?: ExcelProtection;
}

export interface OoxmlNamedStyle {
    builtinId: number;
    name: string;
    xfId: number;
}
