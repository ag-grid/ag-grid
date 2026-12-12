import type { ExcelHeaderFooterImage, ExcelImage } from 'ag-grid-community';

export interface ImageResource {
    type: ExcelImage['imageType'];
    index: number;
    base64: string;
}

export type ImageIdMap = Map<string, ImageResource>;

export interface ImageColor {
    color: string;
    tint?: number;
    saturation?: number;
}

/** Zero-based cell coordinates with offsets in EMUs. */
export interface ImageAnchor {
    row: number;
    col: number;
    offsetX: number;
    offsetY: number;
}

/** Anchors and absolute geometry in EMUs, after worksheet dimensions are resolved. */
export interface ImageAnchorBox {
    from: ImageAnchor;
    to: ImageAnchor;
    x: number;
    y: number;
    height: number;
    width: number;
}

export interface DrawingImage extends ExcelImage {
    box: ImageAnchorBox;
}

export type HeaderFooterPosition = `${'L' | 'C' | 'R'}${'H' | 'F'}${'FIRST' | 'EVEN' | ''}`;

export interface HeaderFooterImagePlacement extends ExcelHeaderFooterImage {
    headerFooterPosition: HeaderFooterPosition;
}
