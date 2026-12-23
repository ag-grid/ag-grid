import { _escapeString } from 'ag-stack/core';

import { INCH_TO_EMU } from './excelConstants';
import type { XmlTreeElement } from './xmlFactory';

export const pixelsToEMU = (value: number): number => {
    return Math.ceil(value * INCH_TO_EMU);
};

/** Converts a pixel width to the character-based width stored in an Excel column definition. */
export const getExcelColumnWidth = (width = 1): number => (width > 1 ? Math.ceil((width - 12) / 7 + 1) : 1);

/** Converts a serial from Excel's 1900 date system to UTC, accounting for the fictitious leap day. */
export const dateFromExcelSerial = (serial: number): Date =>
    new Date(Math.round((serial - (serial < 60 ? 25568 : 25569)) * 86400000));

/** Writes the UTC fields of an Excel date as ISO text without a timezone suffix. */
export function formatExcelDate(date: Date): string {
    return date.toISOString().slice(0, -1);
}

export const getFontFamilyId = (name?: string): number | undefined => {
    if (name === undefined) {
        return;
    }

    const families = ['Automatic', 'Roman', 'Swiss', 'Modern', 'Script', 'Decorative'];
    const pos = families.indexOf(name || 'Automatic');

    return Math.max(pos, 0);
};

/** Converts a one-based column number to its Excel label, for example 27 to AA. */
export const getExcelColumnName = (colIdx: number): string => {
    const startCode = 65;
    const tableWidth = 26;
    const fromCharCode = String.fromCharCode;

    const pos = Math.floor(colIdx / tableWidth);
    const tableIdx = colIdx % tableWidth;

    if (!pos || colIdx === tableWidth) {
        return fromCharCode(startCode + colIdx - 1);
    }
    if (!tableIdx) {
        return getExcelColumnName(pos - 1) + 'Z';
    }
    if (pos < tableWidth) {
        return fromCharCode(startCode + pos - 1) + fromCharCode(startCode + tableIdx - 1);
    }

    return getExcelColumnName(pos) + fromCharCode(startCode + tableIdx - 1);
};

/** Reserves an Excel table or field name, leaving room for its suffix without splitting a surrogate pair. */
export function reserveExcelName(name: string, names: Set<string>, index = 0): string {
    let candidate: string;
    do {
        const suffix = index ? '_' + (index + 1) : '';
        candidate = name.slice(0, 255 - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix;
        index++;
    } while (names.has(candidate.toLowerCase()));
    names.add(candidate.toLowerCase());
    return candidate;
}

/** Encodes control characters as Excel escapes. Set preserveXmlWhitespace to retain tabs and carriage returns. */
export const replaceInvisibleCharacters = (str: string | null, preserveXmlWhitespace = false): string | null => {
    if (str == null) {
        return null;
    }
    let newString = '';
    for (let i = 0; i < str.length; i++) {
        const point = str.charCodeAt(i);

        if (point <= 31 && point !== 10 && !(preserveXmlWhitespace && (point === 9 || point === 13))) {
            const convertedCode = point.toString(16).toUpperCase();
            const paddedCode = convertedCode.padStart(4, '0');
            const newValue = `_x${paddedCode}_`;

            newString += newValue;
        } else {
            newString += str[i];
        }
    }
    return newString;
};

/** Escapes spreadsheet text for an XML attribute without losing line breaks. */
export function escapeExcelAttribute(value: string): string {
    return _escapeString(replaceInvisibleCharacters(value))!.replaceAll('\n', '&#10;');
}

/** Builds the text element shared by inline and shared strings, preserving leading and trailing whitespace. */
export function buildCellText(value: string | null): XmlTreeElement {
    const text = value?.toString() ?? null;
    const preserveSpace = text != null && text.trim() !== text;
    return {
        name: 't',
        properties: preserveSpace ? { rawMap: { 'xml:space': 'preserve' } } : undefined,
        textNode: _escapeString(replaceInvisibleCharacters(text)),
    };
}

export function* buildSharedString(strMap: Map<string, number>): Iterable<XmlTreeElement> {
    for (const key of strMap.keys()) {
        yield {
            name: 'si',
            children: [buildCellText(key)],
        };
    }
}
