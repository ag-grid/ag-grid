import { fireEvent, waitFor } from '@testing-library/dom';
import { TestGridsManager, waitForEvent } from 'ag-test-utils';
import { it } from 'vitest';

import type { ColDef, GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

import { DATE_TYPES, DST_TIMES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const DATE_COLUMNS: ColDef[] = DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true }));

function day(n: number) {
    const date = local(2020, 10, n, 23, 30, 15);
    date.setMilliseconds(500);
    const dateString = `2020-10-${n}`;
    return { date, dateString, dateTime: new Date(date), dateTimeString: `${dateString}T23:30:15` };
}

function filler() {
    return {
        date: local(1999, 1, 1),
        dateString: '1999-01-01',
        dateTime: local(1999, 1, 1),
        dateTimeString: '1999-01-01T00:00:00',
    };
}

function timeOfDay(date: Date): string {
    return `${date.getHours()}:${date.getMinutes()}:${date.getSeconds()}.${date.getMilliseconds()}`;
}

async function dblClickFillHandle(api: GridApi, altKey = false): Promise<Record<string, any>[]> {
    const fillHandle = await waitFor(() => {
        const element = getGridElement(api)!.querySelector<HTMLElement>('.ag-fill-handle');
        expect(element).not.toBeNull();
        return element!;
    });
    const fillEnd = waitForEvent('fillEnd', api);
    fireEvent.dblClick(fillHandle, { altKey });
    await fillEnd;
    const rows: Record<string, any>[] = [];
    api.forEachNode((node) => rows.push(node.data));
    return rows;
}

describeInTimezones('date lock-in: fill handle', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, CellSelectionModule],
    });

    afterEach(() => gridsManager.reset());

    // AG-19886
    it.fails('continues a daily series and preserves the time', async () => {
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            columnDefs: DATE_COLUMNS,
            rowData: [day(10), day(11), filler(), filler(), filler()],
        });
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: [...DATE_TYPES] });

        expect(await dblClickFillHandle(api)).toEqual([10, 11, 12, 13, 14].map(day));
    });

    test('multi-row fill keeps the time and milliseconds', async () => {
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            columnDefs: DATE_COLUMNS,
            rowData: [day(10), day(11), filler(), filler(), filler()],
        });
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: [...DATE_TYPES] });

        const filled = (await dblClickFillHandle(api)).slice(2);

        for (const row of filled) {
            expect(timeOfDay(row.date)).toBe('23:30:15.500');
            expect(timeOfDay(row.dateTime)).toBe('23:30:15.500');
            expect(row.dateTimeString).toMatch(/T23:30:15$/);
        }
    });

    test.each([
        ['single-cell fill', false, [0, 0]],
        ['Alt fill', true, [0, 1]],
    ] as const)('%s copies the exact source values', async (_name, altKey, sourceIndexes) => {
        const sources = [day(10), day(11)];
        const sourceRows = altKey ? sources : sources.slice(0, 1);
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            columnDefs: [
                ...DATE_COLUMNS,
                { field: 'unformatted', cellDataType: 'dateTime', editable: true, useValueFormatterForExport: false },
            ],
            rowData: [...sourceRows, filler(), filler()].map((row) => ({ ...row, unformatted: new Date(row.date) })),
        });
        api.addCellRange({
            rowStartIndex: 0,
            rowEndIndex: sourceRows.length - 1,
            columns: [...DATE_TYPES, 'unformatted'],
        });

        const rows = await dblClickFillHandle(api, altKey);

        sourceIndexes.forEach((sourceIndex, offset) => {
            const row = rows[sourceRows.length + offset];
            const expected = rows[sourceIndex];
            for (const field of ['date', 'dateTime', 'unformatted']) {
                expect(row[field].getTime()).toBe(sources[sourceIndex].date.getTime());
                expect(row[field]).not.toBe(expected[field]);
            }
            expect(row.dateString).toBe(expected.dateString);
            expect(row.dateTimeString).toBe(expected.dateTimeString);
        });
    });

    (DST_TIMES[timezone] ? test : test.skip)('dateTime fill keeps the second DST-overlap instant', async () => {
        const first = new Date(DST_TIMES[timezone]!.overlap);
        const second = new Date(first.getTime() + 60 * 60 * 1000);
        expect(timeOfDay(second)).toBe(timeOfDay(first));
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            columnDefs: [{ field: 'dateTime', cellDataType: 'dateTime', editable: true }],
            rowData: [{ dateTime: second }, { dateTime: local(1999, 1, 1) }],
        });
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columns: ['dateTime'] });

        const rows = await dblClickFillHandle(api);

        expect(rows[1].dateTime.getTime()).toBe(second.getTime());
    });

    test('horizontal fill from a date cell keeps the time in dateTime cells', async () => {
        const { date } = day(10);
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill', direction: 'x' } },
            columnDefs: [
                { field: 'date', cellDataType: 'date', editable: true },
                { field: 'dateString', cellDataType: 'dateString', editable: true },
                { field: 'dateTime', cellDataType: 'dateTime', editable: true },
                { field: 'dateTime2', cellDataType: 'dateTime', editable: true },
            ],
            rowData: [{ date, dateString: '1999-01-01', dateTime: local(1999, 1, 1), dateTime2: local(1999, 1, 1) }],
        });
        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 0, columns: ['date'] });

        const [row] = await dblClickFillHandle(api);

        expect(row.dateString).toBe('2020-10-10');
        expect(row.dateTime.getTime()).toBe(date.getTime());
        expect(row.dateTime2.getTime()).toBe(date.getTime());
    });
});
