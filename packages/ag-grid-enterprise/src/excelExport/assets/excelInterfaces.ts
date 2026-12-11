import type { ExcelCell, ExcelFont, ExcelHeaderFooterImage, ExcelImage, ExcelNote } from 'ag-grid-community';

export interface InternalExcelCell extends ExcelCell {
    /** Number of additional rows a header cell spans vertically. */
    mergeDown?: number;
}

export type ImageIdMap = Map</** imageId */ string, { type: 'jpg' | 'png' | 'gif'; index: number }>;
export type BorderProperty = string | undefined;

export interface NumberFormat {
    formatCode: string;
    numFmtId: number;
}

export interface ImageColor {
    color: string;
    tint?: number;
    saturation?: number;
}

export interface ImageAnchor {
    row: number;
    col: number;
    offsetX: number;
    offsetY: number;
}

export interface ImageBoxSize {
    from: ImageAnchor;
    to: ImageAnchor;
    height: number;
    width: number;
}

export interface Border {
    style?: string;
    color?: string;
}

export interface BorderSet {
    left?: Border;
    right?: Border;
    top?: Border;
    bottom?: Border;
    diagonal?: Border;
}

export interface ExcelThemeFont extends Omit<ExcelFont, 'color' | 'underline' | 'verticalAlign'> {
    color: { rgb: string } | { theme: string };
    scheme?: string;
    underline?: Lowercase<NonNullable<ExcelFont['underline']>>;
    verticalAlign?: Lowercase<NonNullable<ExcelFont['verticalAlign']>>;
}

export interface Fill {
    patternType: string;
    fgTheme?: string;
    fgTint?: string;
    fgRgb?: string;
    bgIndexed?: string;
    bgRgb?: string;
}

type ExcelHeaderFooterSide = 'L' | 'C' | 'R';
type ExcelHeaderPosition = 'H';
type ExcelFooterPosition = 'F';
type ExcelHeaderFooterFirst = 'FIRST';
type ExcelHeaderFooterEven = 'EVEN';

export type ExcelHeaderFooterPosition =
    `${ExcelHeaderFooterSide}${ExcelHeaderPosition | ExcelFooterPosition}${ExcelHeaderFooterFirst | ExcelHeaderFooterEven | ''}`;

export interface ExcelHeaderFooterCalculatedImage extends ExcelHeaderFooterImage {
    headerFooterPosition: ExcelHeaderFooterPosition;
}

export interface ExcelCalculatedImage extends ExcelImage {
    totalWidth: number;
    totalHeight: number;
}

export interface ExcelDataTable {
    name: string;
    displayName: string;
    columns: string[];
    showFilterButtons: boolean[];
    rowRange: [number, number];
    showRowStripes: boolean;
    showColumnStripes: boolean;
    highlightFirstColumn: boolean;
    highlightLastColumn: boolean;
}

export interface ExcelComment extends ExcelNote {
    ref: string;
}
