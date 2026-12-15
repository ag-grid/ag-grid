import type { AgColumn, BeanCollection, RowNode } from 'ag-grid-community';

import type { PivotScalar, PreparedPivot } from '../../../core/pivotTable';
import type { WorksheetCell } from '../../../core/workbookTypes';
import type { WorksheetStyle } from '../../../core/worksheetStyle';
import { ExcelStyleAdapter } from '../excelStyleAdapter';
import { ExcelSheetStyles } from './excelSheetStyles';

/** Applies Grid classes to both pivot sheets and tracks number formats shared by an entire field. */
export function createPivotStyles(beans: BeanCollection, { styles, resource }: PreparedPivot) {
    const definitions = beans.gos.get('excelStyles') ?? [];
    const adapter = new ExcelStyleAdapter(beans, definitions);
    const sheet = new ExcelSheetStyles(definitions);
    const baseStyles = new Map(styles.map((style) => [style.id, style]));
    const combinations = new Map<string, Map<string, WorksheetStyle>>();
    const { config } = resource;
    const seen = new Set<{ numberFormat?: string }>();

    // a PivotTable field has one number format, even when individual cells have different fills or fonts.
    function observe(field: { numberFormat?: string }, format: string | undefined) {
        if (!seen.has(field)) {
            field.numberFormat = format;
            seen.add(field);
        } else if (field.numberFormat !== format) {
            field.numberFormat = undefined;
        }
    }

    function apply(cell: WorksheetCell, ids: string[], measure?: number) {
        const selected = sheet.getStyleById(sheet.getStyleId(ids));
        const base = cell.styleId ?? '';
        const original = baseStyles.get(base);
        if (!selected) {
            return original?.numberFormat?.format;
        }
        let byStyle = combinations.get(base);
        if (!byStyle) {
            byStyle = new Map();
            combinations.set(base, byStyle);
        }
        let style = byStyle.get(selected.id);
        if (!style) {
            // avoid collisions between Grid style IDs and internal styles such as heading, date and value0.
            style = { ...original, ...selected, id: 'pivotCell' + styles.length };
            if (original?.font && selected.font) {
                style.font = { ...original.font, ...selected.font };
            }
            if (measure != null) {
                const def = config.values[measure];
                if (def.calculation && !selected.numberFormat?.format.includes('%')) {
                    style.numberFormat = original?.numberFormat;
                } else if (!def.calculation && config.fields[def.field].recordCount) {
                    style.numberFormat = undefined;
                }
            }
            styles.push(style);
            byStyle.set(selected.id, style);
        }
        cell.styleId = style.id;
        return style.numberFormat?.format;
    }

    return {
        header(cell: WorksheetCell, column?: AgColumn) {
            apply(cell, column ? adapter.adapt({ rowType: 'HEADER', column }) : ['header']);
        },
        body(
            cell: WorksheetCell,
            column: AgColumn,
            node: RowNode,
            rowIndex: number,
            value: PivotScalar,
            field?: number,
            measure?: number
        ) {
            const ids = adapter.adapt({ rowType: 'BODY', column, node, rowIndex, value });
            const format = apply(cell, ids, measure);
            if (field != null && typeof value === 'number') {
                observe(measure == null ? config.fields[field] : config.values[measure], format);
            }
        },
    };
}
