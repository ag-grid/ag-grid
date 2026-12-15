import { _escapeString } from 'ag-stack/core';

import { RELATIONSHIP_NAMESPACE, SPREADSHEET_NAMESPACE } from '../assets/excelConstants';
import { escapeExcelAttribute } from '../assets/excelUtils';
import type { XmlFactoryElement } from '../assets/xmlFactory';
import { createXmlPart } from '../assets/xmlFactory';
import type { CacheField, PivotResource, PivotScalar } from '../pivotTable';

/** Maps a cache value to its lookup key, using ISO text for dates and an empty string for blanks. */
export function pivotKey(value: PivotScalar): string {
    return value instanceof Date ? value.toISOString() : String(value ?? '');
}

/** Writes axis values as shared item indices and measures as raw values so Excel can recalculate the report. */
export function createPivotCacheRecords(
    fields: CacheField[],
    dictionaries: Map<string, number>[],
    rows: PivotScalar[][]
): string {
    function* records(): Iterable<XmlFactoryElement> {
        for (const row of rows) {
            const children = row.map((value, index) => {
                if (!fields[index].axis) {
                    return item(value);
                }
                const itemIndex = dictionaries[index].get(pivotKey(value))!;
                return { name: 'x', properties: { rawMap: { v: itemIndex } } };
            });
            yield { name: 'r', children };
        }
    }
    return createXmlPart({
        name: 'pivotCacheRecords',
        properties: { rawMap: { xmlns: SPREADSHEET_NAMESPACE, count: rows.length } },
        children: records(),
    });
}

export function createPivotCacheDefinition({ fields, count, sourceFormats }: PivotResource, table: string): string {
    return createXmlPart({
        name: 'pivotCacheDefinition',
        properties: {
            rawMap: {
                xmlns: SPREADSHEET_NAMESPACE,
                'xmlns:r': RELATIONSHIP_NAMESPACE,
                'r:id': 'rId1',
                recordCount: count,
                createdVersion: 6,
                refreshedVersion: 6,
                minRefreshableVersion: 3,
            },
        },
        children: [
            {
                name: 'cacheSource',
                properties: { rawMap: { type: 'worksheet' } },
                children: [{ name: 'worksheetSource', properties: { rawMap: { name: _escapeString(table) } } }],
            },
            {
                name: 'cacheFields',
                properties: { rawMap: { count: fields.length } },
                children: fields.map((field, fieldIndex) => ({
                    name: 'cacheField',
                    properties: {
                        rawMap: { name: _escapeString(field.header), numFmtId: sourceFormats[fieldIndex] },
                    },
                    children: [sharedItems(field)],
                })),
            },
        ],
    });
}

function item(value: PivotScalar): XmlFactoryElement {
    if (value == null) {
        return { name: 'm' };
    }
    if (value instanceof Date) {
        return { name: 'd', properties: { rawMap: { v: dateText(value.getTime()) } } };
    }
    if (typeof value === 'boolean') {
        return { name: 'b', properties: { rawMap: { v: Number(value) } } };
    }
    if (typeof value === 'number') {
        return { name: 'n', properties: { rawMap: { v: value } } };
    }
    return { name: 's', properties: { rawMap: { v: escapeExcelAttribute(value) } } };
}

function sharedItems({ kind, blank, items, min, max, fractional, longText }: CacheField): XmlFactoryElement {
    const number = kind === 'number';
    const date = kind === 'date';
    return {
        name: 'sharedItems',
        properties: {
            rawMap: {
                containsSemiMixedTypes: Number(!!blank || (!number && !date)),
                containsBlank: Number(!!blank),
                containsString: Number(kind === 'text'),
                containsNumber: Number(number),
                containsInteger: Number(number && !fractional),
                containsDate: Number(date),
                containsNonDate: Number(!date),
                minValue: number ? min : undefined,
                maxValue: number ? max : undefined,
                minDate: date ? dateText(min!) : undefined,
                maxDate: date ? dateText(max!) : undefined,
                longText: Number(!!longText),
                count: items.length || undefined,
            },
        },
        children: items.length ? items.map(item) : undefined,
    };
}

function dateText(value: number): string {
    return new Date(value).toISOString().slice(0, -1);
}
