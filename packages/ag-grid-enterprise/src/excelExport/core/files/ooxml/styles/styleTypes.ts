import type { CellAlignment, CellFont, CellProtection } from '../../../worksheetStyle';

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

export interface OoxmlFont extends Omit<CellFont, 'color' | 'underline' | 'verticalAlign'> {
    color: { rgb: string } | { theme: string };
    scheme?: string;
    underline?: Lowercase<NonNullable<CellFont['underline']>>;
    verticalAlign?: Lowercase<NonNullable<CellFont['verticalAlign']>>;
}

export interface OoxmlCellFormat {
    alignment?: CellAlignment;
    borderId: number;
    fillId: number;
    fontId: number;
    numFmtId: number;
    quotePrefix?: number;
    xfId?: number;
    protection?: CellProtection;
}

export interface OoxmlNamedStyle {
    builtinId: number;
    name: string;
    xfId: number;
}
