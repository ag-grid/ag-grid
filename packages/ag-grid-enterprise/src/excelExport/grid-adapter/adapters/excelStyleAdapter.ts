import type { AgColumn, AgColumnGroup, BeanCollection, ExcelStyle, RowNode } from 'ag-grid-community';
import { _addGridCommonParams, _getHeaderClassesFromColDef } from 'ag-grid-community';

import type { ExcelAdapter } from '../gridAdapterTypes';

type ExcelStyleInput =
    | { rowType: 'HEADER'; column: AgColumn }
    | { rowType: 'HEADER_GROUPING'; columnGroup?: AgColumnGroup }
    | { rowType: 'BODY'; rowIndex: number; value: any; column: AgColumn; node: RowNode };

export type GridStyleAdapter = ExcelAdapter<ExcelStyleInput, string[]>;

/** Match Grid classes in excelStyles declaration order, independently of the order CSS classes are applied. */
export class ExcelStyleAdapter implements GridStyleAdapter {
    private readonly styleOrder = new Map<string, number>();
    private readonly defaultStyles = ['cell'];

    constructor(
        private readonly beans: BeanCollection,
        styles: ExcelStyle[]
    ) {
        for (let i = 0, len = styles.length; i < len; i++) {
            this.styleOrder.set(styles[i].id, i);
        }
    }

    public adapt(params: ExcelStyleInput): string[] {
        const { beans, styleOrder, defaultStyles } = this;
        if (params.rowType !== 'BODY') {
            const column = params.rowType === 'HEADER' ? params.column : null;
            const group = params.rowType === 'HEADER_GROUPING' ? (params.columnGroup ?? null) : null;
            const headerClasses = column ? ['header'] : ['header', 'headerGroup'];
            const header = column ?? group;
            return header
                ? headerClasses.concat(_getHeaderClassesFromColDef(header.getDefinition(), beans, column, group))
                : headerClasses;
        }

        if (!styleOrder.size) {
            return defaultStyles;
        }
        const { column, rowIndex, value, node } = params;
        const colDef = column.getColDef();
        if (!colDef.cellClass && !colDef.cellClassRules) {
            return defaultStyles;
        }
        const applicableStyles = ['cell'];
        const { cellStyles, gos } = beans;
        cellStyles?.processAllCellClasses(
            colDef,
            _addGridCommonParams(gos, { value, data: node.data, node, colDef, column, rowIndex }),
            (className: string) => {
                if (!styleOrder.has(className)) {
                    return;
                }
                applicableStyles.push(className);
            }
        );
        if (applicableStyles.length > 1) {
            applicableStyles.sort((left, right) => (styleOrder.get(left) ?? -1) - (styleOrder.get(right) ?? -1));
        }
        return applicableStyles;
    }
}
