import type { AgColumn, BeanCollection, DataTypeService } from 'ag-grid-community';

/** Whether the column holds dates as strings, including custom data types and overrides of the built-in ones. */
export function isDateStringColumn(column: AgColumn, dataTypeSvc: DataTypeService): boolean {
    const baseDataType = dataTypeSvc.getBaseDataType(column);
    return baseDataType === 'dateString' || baseDataType === 'dateTimeString';
}

/** The parser the chart uses for this column's time category; `undefined` means the default ISO parser. */
export function getColumnDateParser(
    { dataTypeSvc }: BeanCollection,
    column: AgColumn | null | undefined
): ((date: string | undefined) => Date | undefined) | undefined {
    if (column && dataTypeSvc && isDateStringColumn(column, dataTypeSvc)) {
        return dataTypeSvc.getDateParserFunction(column);
    }
    return undefined;
}
