import { _serialiseDate } from 'ag-stack';

import type { DataTypeService } from '../columns/dataTypeService';
import type { AgColumn } from '../entities/agColumn';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export function _getExportDateText(
    dataTypeSvc: DataTypeService | undefined,
    value: Date,
    typeColumn: AgColumn | null | undefined
): string | null {
    if (Number.isNaN(value.getTime())) {
        return null;
    }
    const dateOnly = !!typeColumn && dataTypeSvc?.getBaseDataType(typeColumn) === 'date';
    return _serialiseDate(value, !dateOnly);
}
