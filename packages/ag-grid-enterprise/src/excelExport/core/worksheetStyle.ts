export interface WorksheetStyle {
    id: string;
    alignment?: CellAlignment;
    borders?: CellBorders;
    font?: CellFont;
    interior?: CellFill;
    numberFormat?: { format: string };
    protection?: CellProtection;
    quotePrefix?: 1;
}

export interface CellAlignment {
    horizontal?:
        | 'Automatic'
        | 'Left'
        | 'Center'
        | 'Right'
        | 'Fill'
        | 'Justify'
        | 'CenterAcrossSelection'
        | 'Distributed'
        | 'JustifyDistributed';
    vertical?: 'Automatic' | 'Top' | 'Bottom' | 'Center' | 'Justify' | 'Distributed' | 'JustifyDistributed';
    indent?: number;
    readingOrder?: 'RightToLeft' | 'LeftToRight' | 'Context';
    rotate?: number;
    shrinkToFit?: boolean;
    wrapText?: boolean;
}

export interface CellBorders {
    borderBottom?: CellBorder;
    borderLeft?: CellBorder;
    borderRight?: CellBorder;
    borderTop?: CellBorder;
}

export interface CellBorder {
    color?: string;
    lineStyle?: 'None' | 'Continuous' | 'Dash' | 'Dot' | 'DashDot' | 'DashDotDot' | 'SlantDashDot' | 'Double';
    weight?: 0 | 1 | 2 | 3;
}

export interface CellFont {
    bold?: boolean;
    color?: string;
    family?: string;
    fontName?: string;
    italic?: boolean;
    outline?: boolean;
    shadow?: boolean;
    size?: number;
    strikeThrough?: boolean;
    underline?: 'Single' | 'Double';
    verticalAlign?: 'Superscript' | 'Subscript';
}

export interface CellFill {
    pattern:
        | 'None'
        | 'Solid'
        | 'Gray75'
        | 'Gray50'
        | 'Gray25'
        | 'Gray125'
        | 'Gray0625'
        | 'HorzStripe'
        | 'VertStripe'
        | 'ReverseDiagStripe'
        | 'DiagStripe'
        | 'DiagCross'
        | 'ThickDiagCross'
        | 'ThinHorzStripe'
        | 'ThinVertStripe'
        | 'ThinReverseDiagStripe'
        | 'ThinDiagStripe'
        | 'ThinHorzCross'
        | 'ThinDiagCross';
    color?: string;
    patternColor?: string;
}

export interface CellProtection {
    protected?: boolean;
    hideFormula?: boolean;
}
