import { getFontFamilyId } from '../../../assets/excelUtils';
import type { CellFont } from '../../../worksheetStyle';
import { ARGB_BLACK, toArgb } from './styleMapping';
import type { OoxmlFont } from './styleTypes';

export const defaultFont: OoxmlFont = {
    fontName: 'Calibri',
    color: { theme: '1' },
    family: '2',
    scheme: 'minor',
};

export const toOoxmlFont = (font: CellFont): OoxmlFont => {
    const {
        fontName = 'Calibri',
        color,
        size,
        bold,
        italic,
        outline,
        shadow,
        strikeThrough,
        underline,
        verticalAlign,
    } = font;
    const family = getFontFamilyId(font.family)?.toString();

    // Only the unmodified Calibri/Swiss font inherits the workbook theme.
    if (
        fontName === 'Calibri' &&
        family === '2' &&
        color == null &&
        size == null &&
        bold == null &&
        italic == null &&
        outline == null &&
        shadow == null &&
        strikeThrough == null &&
        !underline &&
        !verticalAlign
    ) {
        return defaultFont;
    }

    return {
        fontName,
        color: { rgb: toArgb(color) ?? ARGB_BLACK },
        size,
        family,
        bold,
        italic,
        outline,
        shadow,
        strikeThrough,
        underline: underline?.toLocaleLowerCase() as OoxmlFont['underline'],
        verticalAlign: verticalAlign?.toLocaleLowerCase() as OoxmlFont['verticalAlign'],
    };
};

export const getFontKey = (font: OoxmlFont): string =>
    JSON.stringify([
        font.fontName,
        font.color,
        font.size,
        font.family,
        font.scheme,
        font.bold,
        font.italic,
        font.outline,
        font.shadow,
        font.strikeThrough,
        font.underline,
        font.verticalAlign,
    ]);
