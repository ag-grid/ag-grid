import type { ExcelBorder, ExcelInterior } from 'ag-grid-community';

import type { OoxmlBorder } from './styleTypes';

const fillPatterns: Record<ExcelInterior['pattern'], string> = {
    None: 'none',
    Solid: 'solid',
    Gray50: 'mediumGray',
    Gray75: 'darkGray',
    Gray25: 'lightGray',
    HorzStripe: 'darkHorizontal',
    VertStripe: 'darkVertical',
    ReverseDiagStripe: 'darkDown',
    DiagStripe: 'darkUp',
    DiagCross: 'darkGrid',
    ThickDiagCross: 'darkTrellis',
    ThinHorzStripe: 'lightHorizontal',
    ThinVertStripe: 'lightVertical',
    ThinReverseDiagStripe: 'lightDown',
    ThinDiagStripe: 'lightUp',
    ThinHorzCross: 'lightGrid',
    ThinDiagCross: 'lightTrellis',
    Gray125: 'gray125',
    Gray0625: 'gray0625',
};

export function getFillPattern(pattern: ExcelInterior['pattern']): string {
    // JavaScript callers can supply native OOXML pattern names outside the public union.
    return pattern ? (fillPatterns[pattern] ?? pattern) : 'none';
}

export const ARGB_BLACK = 'FF000000';

export function toArgb(color?: string): string | undefined {
    if (color == null) {
        return color;
    }
    const hex = color.startsWith('#') ? color.slice(1) : color;
    return hex.length === 6 ? 'FF' + hex : hex;
}

const continuousWeights = ['hair', 'thin', 'medium', 'thick'] as const;

function getBorderStyle({ lineStyle, weight }: ExcelBorder): string {
    switch (lineStyle) {
        case 'None':
            return 'none';
        case 'Continuous':
            return continuousWeights[weight ?? 0] ?? 'hair';
        case 'Dash':
            return weight === 2 ? 'mediumDashed' : 'dashed';
        case 'Dot':
            return 'dotted';
        case 'DashDot':
            return weight === 2 ? 'mediumDashDot' : 'dashDot';
        case 'DashDotDot':
            return weight === 2 ? 'mediumDashDotDot' : 'dashDotDot';
        case 'SlantDashDot':
            return 'slantDashDot';
        case 'Double':
            return 'double';
        default:
            return 'thin';
    }
}

export function toOoxmlBorder(border?: ExcelBorder): OoxmlBorder {
    return border ? { style: getBorderStyle(border), color: toArgb(border.color) } : {};
}
