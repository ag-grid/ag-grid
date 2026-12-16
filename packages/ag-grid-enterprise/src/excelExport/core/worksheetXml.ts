import { RELATIONSHIP_NAMESPACE, SPREADSHEET_NAMESPACE } from './assets/excelConstants';
import { WorkbookError } from './workbookError';
import type { WorksheetResources } from './workbookTypes';

interface WorksheetElement {
    qualifiedName: string;
    name: string;
    namespaces: Map<string, string>;
    shared: boolean;
}

/** Validates worksheet references and optionally remaps shared string indices without rewriting unrelated markup. */
export function processWorksheetXml(
    xml: string,
    references: WorksheetResources['references'],
    stringCount: number,
    remap?: (id: number) => number
): string {
    const remaining = new Map(references);
    const stack: WorksheetElement[] = [];
    // scan in place so remapping indices preserves custom markup without a DOM or XML round trip.
    const token = /<!--.*?-->|<!\[CDATA\[.*?\]\]>|<\?.*?\?>|<(\/?)([^\s/<>!?]+)/sy;
    const closingEnd = /\s*>/y;
    let hasRoot = false;
    let cursor = 0;
    let copied = 0;
    let result = '';
    let valueStart = -1;

    while (cursor < xml.length) {
        const start = xml.indexOf('<', cursor);
        if (!stack.length && xml.slice(cursor, start < 0 ? xml.length : start).trim()) {
            throw new WorkbookError('sheetData');
        }
        if (start < 0) {
            break;
        }
        token.lastIndex = start;
        const match = token.exec(xml);
        if (!match) {
            throw new WorkbookError('sheetData');
        }
        cursor = token.lastIndex;
        const [, closing, qualifiedName] = match;
        if (!qualifiedName) {
            continue;
        }
        if (closing) {
            closingEnd.lastIndex = cursor;
            if (stack.pop()?.qualifiedName !== qualifiedName || !closingEnd.test(xml)) {
                throw new WorkbookError('sheetData');
            }
            cursor = closingEnd.lastIndex;
            if (valueStart >= 0) {
                const value = xml.slice(valueStart, start);
                const next = remapValue(value, stringCount, remap);
                if (next !== value) {
                    result += xml.slice(copied, valueStart) + next;
                    copied = start;
                }
                valueStart = -1;
            }
            continue;
        }

        const parent = stack[stack.length - 1];
        const element = readElement(xml, cursor, qualifiedName, parent?.namespaces ?? new Map());
        const { name, relationship, empty } = element;
        cursor = element.end;
        if (valueStart >= 0) {
            throw new WorkbookError('sheetData');
        }
        if (!parent) {
            if (hasRoot || name !== 'worksheet') {
                throw new WorkbookError('sheetData');
            }
            hasRoot = true;
        } else if (
            name === 'drawing' ||
            name === 'legacyDrawing' ||
            name === 'legacyDrawingHF' ||
            name === 'tablePart'
        ) {
            const direct =
                name === 'tablePart' ? stack.length === 2 && parent.name === 'tableParts' : stack.length === 1;
            if (!direct || !relationship || remaining.get(name) !== relationship) {
                throw new WorkbookError('sheetData');
            }
            remaining.delete(name);
        } else if (
            name === 'v' &&
            parent.name === 'c' &&
            parent.shared &&
            stack.length === 4 &&
            stack[2].name === 'row' &&
            stack[1].name === 'sheetData' &&
            !empty
        ) {
            valueStart = cursor;
        }
        if (!empty) {
            stack.push(element);
        }
    }
    if (!hasRoot || stack.length || remaining.size) {
        throw new WorkbookError('sheetData');
    }
    return result + xml.slice(copied);
}

function remapValue(raw: string, count: number, remap?: (id: number) => number): string {
    // a value can be split across text nodes. Retain the delimiters verbatim when replacing its digits.
    const parts =
        raw.includes('<') || raw.includes('&') ? raw.split(/(<!--.*?-->|<\?.*?\?>|<!\[CDATA\[|\]\]>)/s) : undefined;
    let value = raw;
    if (parts) {
        value = '';
        for (let i = 0; i < parts.length; i += 2) {
            if (parts[i - 1] !== '<![CDATA[') {
                parts[i] = decodeCharacterReferences(parts[i]);
            }
            value += parts[i];
        }
    }
    if (!value.trim()) {
        return raw;
    }
    const id = Number(value);
    if (!/^\s*\+?\d+\s*$/.test(value) || id >= count) {
        throw new WorkbookError('sheetData');
    }
    const next = remap?.(id);
    if (next === undefined || next === id) {
        return raw;
    }
    if (!parts) {
        return raw.replace(/\d+/, String(next));
    }
    let replacement = String(next);
    for (let i = 0; i < parts.length; i += 2) {
        parts[i] = parts[i].replace(/\d+/g, () => {
            const digits = replacement;
            replacement = '';
            return digits;
        });
    }
    return parts.join('');
}

function readElement(xml: string, offset: number, qualifiedName: string, inherited: Map<string, string>) {
    let namespaces = inherited;
    let shared = false;
    let ids: [string, string][] | undefined;
    const attribute = /\s+([^\s=/>]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    while (offset < xml.length) {
        attribute.lastIndex = offset;
        const match = attribute.exec(xml);
        if (!match) {
            break;
        }
        offset = attribute.lastIndex;
        const key = match[1];
        const raw = match[2] ?? match[3];
        const value = raw.includes('&#') ? decodeCharacterReferences(raw) : raw;
        if (key === 'xmlns' || key.startsWith('xmlns:')) {
            if (namespaces === inherited) {
                namespaces = new Map(inherited);
            }
            namespaces.set(key.slice(6), value);
        } else if (key === 't') {
            shared = value === 's';
        } else if (key.endsWith(':id')) {
            (ids ??= []).push([key.slice(0, -3), value]);
        }
    }

    const end = /\s*(\/?)>/y;
    end.lastIndex = offset;
    const close = end.exec(xml);
    if (!close) {
        throw new WorkbookError('sheetData');
    }
    const colon = qualifiedName.indexOf(':');
    const prefix = colon < 0 ? '' : qualifiedName.slice(0, colon);
    const name = namespaces.get(prefix) === SPREADSHEET_NAMESPACE ? qualifiedName.slice(colon + 1) : '';
    let relationship: string | undefined;
    if (ids) {
        for (const [key, value] of ids) {
            if (namespaces.get(key) === RELATIONSHIP_NAMESPACE) {
                if (relationship !== undefined) {
                    throw new WorkbookError('sheetData');
                }
                relationship = value;
            }
        }
    }
    return { qualifiedName, name, namespaces, shared, relationship, empty: !!close[1], end: end.lastIndex };
}

function decodeCharacterReferences(value: string): string {
    return value.replace(/&#(x[\da-f]+|\d+);/gi, (_, code: string) => {
        const point = Number(code[0] === 'x' ? '0' + code : code);
        if (point > 0x10ffff || Number.isNaN(point)) {
            throw new WorkbookError('sheetData');
        }
        return String.fromCodePoint(point);
    });
}
