import type {
    ExcelCell,
    ExcelCustomMetadata,
    ExcelHeaderFooterConfig,
    ExcelImage,
    ExcelNote,
    ExcelSheetMargin,
    ExcelSheetPageSetup,
    ExcelSheetProtection,
    ExcelStyle,
} from 'ag-grid-community';

import type { DrawingImage, HeaderFooterImagePlacement } from './drawingTypes';

/** Document settings after Grid policies and callbacks have been resolved by the adapter. */
export interface WorksheetOptions {
    margins?: ExcelSheetMargin;
    pageSetup?: ExcelSheetPageSetup;
    headerFooterConfig?: ExcelHeaderFooterConfig;
    suppressColumnOutline?: boolean;
    rightToLeft?: boolean;
    frozenRowCount?: number;
    frozenColumnCount?: number;
    protectSheet?: boolean | ExcelSheetProtection;
    images?: ExcelImage[];
    legacyColumnWidths?: number[];
    table?: Omit<OoxmlTable, 'name'>;
}

export interface WorkbookOptions {
    fontSize?: number;
    author?: string;
    activeSheetIndex?: number;
    customMetadata?: ExcelCustomMetadata;
    suppressPrependAuthorToNotes?: boolean;
    mimeType?: string;
}

export interface WorksheetResources {
    images: DrawingImage[];
    imageIds: Map<string, number>;
    headerFooterImages: HeaderFooterImagePlacement[];
    comments: WorksheetComment[];
    table?: OoxmlTable;
}

/** Identity is the record itself, never its XML content or output position. */
export interface SerializedWorksheet {
    readonly name: string;
    readonly xml: string;
    readonly resources: WorksheetResources;
}

export interface WorksheetSelection {
    sheets: SerializedWorksheet[];
    xmlOverrides?: ReadonlyMap<SerializedWorksheet, string>;
}

export interface WorksheetCell extends ExcelCell {
    /** Number of additional rows a header cell spans vertically. */
    mergeDown?: number;
}

export interface WorksheetStyle extends ExcelStyle {
    quotePrefix?: 1;
}

export interface OoxmlTable {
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

export interface WorksheetComment extends ExcelNote {
    ref: string;
}
