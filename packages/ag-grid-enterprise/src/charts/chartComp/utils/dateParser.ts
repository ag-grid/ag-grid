import type { AgColumn, BeanCollection } from 'ag-grid-community';

/** The column's own date parser, which the chart uses in place of the default ISO parser for a time category. */
export function getColumnDateParser(
    beans: BeanCollection,
    column: AgColumn | null | undefined
): ((date: string | undefined) => Date | undefined) | undefined {
    if (column?.colDef.cellDataType === 'dateString') {
        return beans.dataTypeSvc?.getDateParserFunction(column);
    }
    return undefined;
}
