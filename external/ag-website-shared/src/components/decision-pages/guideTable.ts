import type { GuideTableGroupRow, GuideTableRow } from './types';

/** Whether a guide table row names a group of rows rather than holding cells. */
export const isGuideTableGroupRow = (row: GuideTableRow | GuideTableGroupRow): row is GuideTableGroupRow =>
    (row as GuideTableGroupRow).group != null;

export interface GuideTableRowGroup {
    /** The group's name; rows before the table's first group row have none. */
    name?: string;
    rows: GuideTableRow[];
}

/** A table's rows split at each group row, so each group can be its own `<tbody>`. */
export function groupGuideTableRows(rows: Array<GuideTableRow | GuideTableGroupRow>): GuideTableRowGroup[] {
    const groups: GuideTableRowGroup[] = [];
    for (const row of rows) {
        if (isGuideTableGroupRow(row)) {
            groups.push({ name: row.group, rows: [] });
        } else if (groups.length === 0) {
            groups.push({ rows: [row] });
        } else {
            groups[groups.length - 1].rows.push(row);
        }
    }
    return groups;
}
