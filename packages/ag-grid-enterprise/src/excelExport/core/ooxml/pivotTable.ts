import { _escapeString } from 'ag-stack/core';

import { SPREADSHEET_NAMESPACE } from '../assets/excelConstants';
import { escapeExcelAttribute, getExcelColumnName } from '../assets/excelUtils';
import type { XmlTreeElement } from '../assets/xmlFactory';
import { createXmlPart } from '../assets/xmlFactory';
import type { PivotCalculation, PivotLine, PivotResource } from '../pivotTable';

// Office uses this item index for a field with no visible member at this position (MS-OI29500, 18.10.1.44).
const NO_ITEM = 1048832;

/** Builds the native PivotTable definition for a report and its workbook cache ID. */
export function createPivotTable(pivot: PivotResource, cacheId: number): string {
    const { config, width, height, headerRows, headerCols, rowItems, colItems } = pivot;
    const { layout, values, columns, rows } = config;
    const compact = Number(layout === 'compact');
    const outline = Number(layout !== 'tabular');
    const children: XmlTreeElement[] = [
        {
            name: 'location',
            properties: {
                rawMap: {
                    ref: `A1:${getExcelColumnName(width)}${height}`,
                    firstHeaderRow: Number(config.fieldHeaders && columns.length > 0),
                    firstDataRow: headerRows,
                    firstDataCol: headerCols,
                },
            },
        },
        pivotFields(pivot, compact, outline),
    ];
    const fieldRef = (fieldIndex: number) => ({ name: 'field', properties: { rawMap: { x: fieldIndex } } });
    if (rows.length) {
        children.push(
            collection(
                'rowFields',
                rows.map((row) => fieldRef(row.field))
            )
        );
    }
    children.push(axisItems('rowItems', rowItems));
    const columnsXml = columns.map((col) => fieldRef(col.field));
    if (values.length > 1) {
        columnsXml.push(fieldRef(-2));
    }
    if (columnsXml.length) {
        children.push(collection('colFields', columnsXml));
    }
    children.push(axisItems('colItems', colItems, values.length > 1 ? columns.length : undefined), dataFields(pivot), {
        name: 'pivotTableStyleInfo',
        properties: {
            rawMap: {
                name: _escapeString(config.style),
                showRowHeaders: 1,
                showColHeaders: 1,
                showRowStripes: 0,
                showColStripes: 0,
                showLastColumn: 1,
            },
        },
    });
    return createXmlPart({
        name: 'pivotTableDefinition',
        properties: {
            rawMap: {
                xmlns: SPREADSHEET_NAMESPACE,
                name: _escapeString(pivot.name),
                cacheId,
                dataCaption: 'Values',
                createdVersion: 6,
                updatedVersion: 6,
                minRefreshableVersion: 3,
                useAutoFormatting: 1,
                missingCaption: pivot.missingAsZero ? '0' : undefined,
                showError: values.some((measure) => measure.calculation) ? 1 : undefined,
                compact,
                compactData: compact,
                outline,
                outlineData: outline,
                // the OOXML axis names refer to the location of the total, not the values being totalled.
                rowGrandTotals: Number(config.columnGrandTotals),
                colGrandTotals: Number(config.rowGrandTotals),
                rowHeaderCaption: pivot.rowHeaderCaption && escapeExcelAttribute(pivot.rowHeaderCaption),
                colHeaderCaption: pivot.colHeaderCaption && escapeExcelAttribute(pivot.colHeaderCaption),
                showHeaders: Number(config.fieldHeaders),
                showDrill: Number(config.drillIndicators),
            },
        },
        children,
    });
}

function pivotFields({ config, fields }: PivotResource, compact: number, outline: number): XmlTreeElement {
    return collection(
        'pivotFields',
        fields.map(({ axis, items }, index) => {
            const dataField = config.values.some((value) => value.field === index) ? 1 : undefined;
            if (!axis) {
                return { name: 'pivotField', properties: { rawMap: { dataField, showAll: 0 } } };
            }
            const row = config.rows.includes(axis);
            const canCollapse = (row ? config.rows : config.columns).at(-1) !== axis;
            const members: XmlTreeElement[] = items.map((key, itemIndex) => {
                const info = axis.items?.get(String(key ?? ''));
                const expanded = info?.expanded ?? axis.expanded ?? true;
                return {
                    name: 'item',
                    properties: {
                        rawMap: {
                            x: itemIndex,
                            sd: !canCollapse || expanded ? undefined : 0,
                            n: info?.caption ? escapeExcelAttribute(info.caption) : undefined,
                        },
                    },
                };
            });
            if (axis.subtotals) {
                members.push({ name: 'item', properties: { rawMap: { t: 'default' } } });
            }
            return {
                name: 'pivotField',
                properties: {
                    rawMap: {
                        axis: row ? 'axisRow' : 'axisCol',
                        dataField,
                        showAll: 0,
                        compact,
                        outline,
                        sortType: axis.sort,
                        defaultSubtotal: Number(axis.subtotals),
                        subtotalTop: Number(row && !!outline && !axis.bottom),
                    },
                },
                children: [collection('items', members)],
            };
        })
    );
}

function axisItems(name: string, lines: PivotLine[], valuesPosition?: number): XmlTreeElement {
    // each item's r attribute counts the leading indices inherited from the preceding item.
    let previous: number[] = [];
    return collection(
        name,
        lines.map(({ type, path, measure }) => {
            let indices = path;
            if (valuesPosition != null && !type) {
                // a collapsed group still puts the measure after every column field.
                indices = path.slice();
                while (indices.length < valuesPosition) {
                    indices.push(NO_ITEM);
                }
                indices.push(measure);
            }
            let inheritedCount = 0;
            while (inheritedCount < indices.length - 1 && previous[inheritedCount] === indices[inheritedCount]) {
                inheritedCount++;
            }
            previous = indices;
            return {
                name: 'i',
                properties: { rawMap: { t: type, r: inheritedCount || undefined, i: measure || undefined } },
                children:
                    !indices.length && !type
                        ? undefined
                        : (indices.length ? indices.slice(inheritedCount) : [0]).map((itemIndex) => ({
                              name: 'x',
                              properties: { rawMap: { v: itemIndex } },
                          })),
            };
        })
    );
}

function dataFields({ config, formats }: PivotResource): XmlTreeElement {
    return collection(
        'dataFields',
        config.values.map(({ field, caption, summary, calculation }, measureIndex) => {
            const parent = calculation === 'percentOfParentRow' || calculation === 'percentOfParentCol';
            return {
                name: 'dataField',
                properties: {
                    rawMap: {
                        name: _escapeString(caption),
                        fld: field,
                        subtotal: summary,
                        showDataAs: parent ? undefined : calculation,
                        numFmtId: formats[measureIndex] || undefined,
                    },
                },
                children: parent ? [parentCalculationExtension(calculation)] : undefined,
            };
        })
    );
}

function parentCalculationExtension(calculation: PivotCalculation): XmlTreeElement {
    return {
        name: 'extLst',
        children: [
            {
                name: 'ext',
                properties: {
                    rawMap: {
                        // preserve the case of this extension URI for Excel's refresh check.
                        uri: '{E15A36E0-9728-4e99-A89B-3F7291B0FE68}',
                        'xmlns:x14': 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main',
                    },
                },
                children: [
                    {
                        name: 'x14:dataField',
                        properties: { rawMap: { pivotShowAs: calculation } },
                    },
                ],
            },
        ],
    };
}

function collection(name: string, children: XmlTreeElement[]): XmlTreeElement {
    return { name, properties: { rawMap: { count: children.length } }, children };
}
