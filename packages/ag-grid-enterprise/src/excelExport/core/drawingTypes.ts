interface ImageSource {
    id: string;
    base64: string;
    imageType: 'jpg' | 'png' | 'gif';
    altText?: string;
}

export interface WorksheetImage extends ImageSource {
    positioning?: 'fixed' | 'move' | 'moveAndResize';
    fitCell?: boolean;
    transparency?: number;
    rotation?: number;
    recolor?: 'Grayscale' | 'Sepia' | 'Washout';
    width?: number;
    height?: number;
    position?: {
        row?: number;
        column?: number;
        offsetX?: number;
        offsetY?: number;
    };
    /** Optional end markers in cell coordinates, checked against the final worksheet dimensions. */
    endColumn?: ImageMarker;
    endRow?: ImageMarker;
}

export interface ImageMarker {
    index: number;
    /** Pixels from the leading cell edge. */
    offset: number;
}

export interface HeaderImage extends ImageSource {
    recolor?: 'Grayscale' | 'Black & White' | 'Washout';
    width: number;
    height: number;
    brightness: number;
    contrast: number;
}

export interface ImageResource {
    type: WorksheetImage['imageType'];
    index: number;
    base64: string;
}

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

export interface DrawingImage extends WorksheetImage {
    box: ImageAnchorBox;
}

export type HeaderFooterPosition = `${'L' | 'C' | 'R'}${'H' | 'F'}${'FIRST' | 'EVEN' | ''}`;

export interface HeaderFooterImagePlacement extends HeaderImage {
    headerFooterPosition: HeaderFooterPosition;
}
