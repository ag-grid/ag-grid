import type { GridApi } from 'ag-grid-community';

/**
 * Rows and expectations shared by the Date Filter timezone tests. Rows r1–r3 are fixed UTC instants (08:10:10Z,
 * 09:10:10Z, 10:10:10Z); r4 is 10:10:10 local and r5 local midnight. Expected rows are worked out from those instants,
 * so in UTC r4 matches what r3 matches.
 */
export interface Row {
    id: string;
    when: Date;
}

export function buildRows(): Row[] {
    return [
        { id: 'r1', when: new Date(Date.UTC(2020, 9, 10, 8, 10, 10)) },
        { id: 'r2', when: new Date(Date.UTC(2020, 9, 10, 9, 10, 10)) },
        { id: 'r3', when: new Date(Date.UTC(2020, 9, 10, 10, 10, 10)) },
        { id: 'r4', when: new Date(2020, 9, 10, 10, 10, 10) },
        { id: 'r5', when: new Date(2020, 9, 10) },
    ];
}

/** Local `YYYY-MM-DDThh:mm:ss`, as a `dateTimeString` cell holds it with no timezone. */
export function toLocalString(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
}

export function idsWhere(rows: Row[], predicate: (time: number) => boolean): string[] {
    return rows.filter((row) => predicate(row.when.getTime())).map((row) => row.id);
}

export function displayedIds(api: GridApi<Row>): string[] {
    const ids: string[] = [];
    api.forEachNodeAfterFilterAndSort((node) => ids.push(node.data!.id));
    return ids;
}

export const LOCAL_10_10_10 = () => new Date(2020, 9, 10, 10, 10, 10);
export const UTC_10_10_10 = Date.UTC(2020, 9, 10, 10, 10, 10);
/** `date` at local midnight, as a `date` cell holds it. */
export const toLocalMidnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Whether `time` falls on 2020-10-10 in local time. */
export const isLocal_2020_10_10 = (time: number) => toLocalString(new Date(time)).startsWith('2020-10-10');
