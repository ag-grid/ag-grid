import type { ExcelFont } from 'ag-grid-community';

import { convertLegacyColor } from '../../../assets/excelLegacyConvert';
import { getFontFamilyId } from '../../../assets/excelUtils';
import type { OoxmlFont } from './styleTypes';

export const defaultFont: OoxmlFont = {
    fontName: 'Calibri',
    color: { theme: '1' },
    family: '2',
    scheme: 'minor',
};

export const convertLegacyFont = (font: ExcelFont): OoxmlFont => {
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

    // Historically this exact combination reused font 0. Keep its theme association,
    // but do not extend theme inheritance to other partial font definitions.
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
        color: { rgb: convertLegacyColor(color) ?? 'FF000000' },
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
