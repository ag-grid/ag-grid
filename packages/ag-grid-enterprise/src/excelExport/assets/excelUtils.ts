import { _escapeString } from 'ag-stack';

import type { RowHeightCallbackParams, XmlElement } from 'ag-grid-community';

import { INCH_TO_EMU } from './excelConstants';
import type { XmlFactoryElement } from './xmlFactory';
import { createXml, createXmlHeader } from './xmlFactory';

export const pixelsToEMU = (value: number): number => {
    return Math.ceil(value * INCH_TO_EMU);
};

export const getExcelColumnWidth = (width = 1): number => (width > 1 ? Math.ceil((width - 12) / 7 + 1) : 1);

export const getFontFamilyId = (name?: string): number | undefined => {
    if (name === undefined) {
        return;
    }

    const families = ['Automatic', 'Roman', 'Swiss', 'Modern', 'Script', 'Decorative'];
    const pos = families.indexOf(name || 'Automatic');

    return Math.max(pos, 0);
};

export const getHeightFromProperty = (
    rowIndex: number,
    height?: number | ((params: RowHeightCallbackParams) => number)
): number | undefined => {
    if (!height) {
        return;
    }

    let finalHeight: number;

    if (typeof height === 'number') {
        finalHeight = height;
    } else {
        const heightFunc = height as (params: { rowIndex: number }) => number;
        finalHeight = heightFunc({ rowIndex });
    }

    return finalHeight;
};

export const createXmlPart = (body: XmlFactoryElement, skipHeader?: boolean): string => {
    const header = createXmlHeader({
        encoding: 'UTF-8',
        standalone: 'yes',
    });

    const xmlBody = createXml(body);

    if (skipHeader) {
        return xmlBody;
    }

    return `${header}${xmlBody}`;
};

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

export const sanitizeTableName = (name: string): string => {
    return name.replaceAll('\n', '_x000a_');
};

export const replaceInvisibleCharacters = (str: string | null): string | null => {
    if (str == null) {
        return null;
    }
    // Excel breaks when characters with code below 30 are exported
    // we use the loop below to wrap these characters between _x(code)_
    let newString = '';
    for (let i = 0; i < str.length; i++) {
        const point = str.charCodeAt(i);

        if (point >= 0 && point <= 31 && point !== 10) {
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

export function* buildSharedString(strMap: Map<string, number>): Iterable<XmlElement> {
    for (const key of strMap.keys()) {
        const textNode = key.toString();

        const child: XmlElement = {
            name: 't',
            textNode: _escapeString(replaceInvisibleCharacters(textNode)),
        };

        // if we have leading or trailing spaces, instruct Excel not to trim them
        const preserveSpaces = textNode.trim().length !== textNode.length;

        if (preserveSpaces) {
            child.properties = {
                rawMap: {
                    'xml:space': 'preserve',
                },
            };
        }
        yield {
            name: 'si',
            children: [child],
        };
    }
}
