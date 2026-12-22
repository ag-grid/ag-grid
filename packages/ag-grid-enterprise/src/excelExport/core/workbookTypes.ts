import type { pageSizeMap } from './assets/excelConstants';
import type {
    DrawingImage,
    HeaderFooterImagePlacement,
    HeaderImage,
    ImageResource,
    WorksheetImage,
} from './drawingTypes';
import type { PivotResource } from './pivotTable';
import type { CellFont } from './worksheetStyle';

export type WorkbookMetadata = Record<string, string | number | boolean>;

export interface HeaderContent {
    value: string;
    image?: HeaderImage;
    position?: 'Left' | 'Center' | 'Right';
    font?: CellFont;
}

export type HeaderFooterConfig = Partial<
    Record<
        'all' | 'first' | 'even',
        {
            header?: HeaderContent[];
            footer?: HeaderContent[];
        }
    >
>;

export type PageMargins = Partial<Record<'top' | 'right' | 'bottom' | 'left' | 'header' | 'footer', number>>;

export interface PageSetup {
    orientation?: 'Portrait' | 'Landscape';
    pageSize?: keyof typeof pageSizeMap;
}

export interface SheetProtection {
    autoFilter?: boolean;
    deleteColumns?: boolean;
    deleteRows?: boolean;
    formatCells?: boolean;
    formatColumns?: boolean;
    formatRows?: boolean;
    insertColumns?: boolean;
    insertHyperlinks?: boolean;
    insertRows?: boolean;
    pivotTables?: boolean;
    selectLockedCells?: boolean;
    selectUnlockedCells?: boolean;
    password?: string;
}

export interface WorksheetOptions {
    /** RGB or ARGB colour, with an optional leading '#'. */
    tabColor?: string;
    margins?: PageMargins;
    pageSetup?: PageSetup;
    headerFooterConfig?: HeaderFooterConfig;
    suppressColumnOutline?: boolean;
    rightToLeft?: boolean;
    frozenRowCount?: number;
    frozenColumnCount?: number;
    protectSheet?: boolean | SheetProtection;
    images?: WorksheetImage[];
    table?: Omit<OoxmlTable, 'name'>;
}

export interface WorkbookOptions {
    fontSize?: number;
    author?: string;
    noteAuthor?: string;
    activeSheetIndex?: number;
    customMetadata?: WorkbookMetadata;
    suppressPrependAuthorToNotes?: boolean;
    mimeType?: string;
}

export type WorksheetReference = 'drawing' | 'legacyDrawing' | 'legacyDrawingHF' | 'tablePart';
export type WorksheetTargets = Partial<Record<WorksheetReference | 'comments' | 'pivotTable', string>>;

export interface WorksheetResources {
    references: Map<WorksheetReference, `rId${number}`>;
    images: { image: DrawingImage; relationshipIndex: number }[];
    bodyMedia: ImageResource[];
    headerFooterImages: HeaderFooterImagePlacement[];
    headerFooterMedia: ImageResource[];
    comments: WorksheetComment[];
    table?: OoxmlTable;
    pivot?: PivotResource;
}

/** Identity is the record itself, never its XML content or output position. */
export interface WorksheetHandle {
    readonly name: string;
    readonly xml: string;
}

export interface SerializedWorksheet {
    handle: WorksheetHandle;
    resources: WorksheetResources;
}

export interface WorksheetSelection {
    sheets: readonly WorksheetHandle[];
    xmlOverrides?: ReadonlyMap<WorksheetHandle, string>;
}

export interface ResolvedWorksheet {
    name: string;
    table: { columns: WorksheetColumn[]; rows: WorksheetRow[] };
}

export interface WorksheetColumn {
    outlineLevel?: number;
    width?: number;
}

export interface WorksheetRow {
    collapsed?: boolean;
    hidden?: boolean;
    height?: number;
    outlineLevel?: number;
    cells: WorksheetCell[];
}

export interface WorksheetCell {
    /** Absolute zero-based column in a sparse row. */
    columnIndex?: number;
    data?: { type: 'str' | 's' | 'f' | 'inlineStr' | 'n' | 'b' | 'd' | 'e' | 'empty'; value: string | null };
    styleId?: string;
    ref?: string;
    collapsibleRanges?: number[][];
    mergeAcross?: number;
    mergeDown?: number;
    note?: CellNote;
}

export interface OoxmlTable {
    hideHeader?: boolean;
    recordCountColumn?: number;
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

export interface CellNote {
    text: string;
    author?: string;
}

export interface WorksheetComment extends CellNote {
    ref: string;
}
