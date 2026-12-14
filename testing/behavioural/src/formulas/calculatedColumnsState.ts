import type { CalculatedUserColumnState, GridState } from 'ag-grid-community';

/** The calculated-column entry `state` saves for `colId`, or its first entry when `colId` is omitted. */
export function calculatedEntryOf(state: GridState, colId?: string): CalculatedUserColumnState | undefined {
    const entries = state.userColumns;
    const entry = colId === undefined ? entries?.[0] : entries?.find((userColumn) => userColumn.colId === colId);
    return entry?.type === 'duplicate' ? undefined : entry;
}
