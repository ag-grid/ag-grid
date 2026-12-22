import type { AgColumn, BeanCollection } from 'ag-grid-community';

/** The parser the chart uses for this column's time category; `undefined` means the default ISO parser. */
export function getColumnDateParser(
    beans: BeanCollection,
    column: AgColumn | null | undefined
): ((date: string | undefined) => Date | undefined) | undefined {
    if (column?.colDef.cellDataType === 'dateString') {
        return beans.dataTypeSvc?.getDateParserFunction(column);
    }
    return undefined;
}
