import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, waitForEvent } from 'ag-test-utils';

import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in filling date cells down with the fill handle. Dates are not a series: the selected values repeat, each one
 * passed through the column's value formatter and back through its value parser.
 */

/** What filling the DST overlap row stores in the Date columns: the first occurrence of the repeated hour. */
const OVERLAP_FILLED: Record<TestTimezone, { date: string; dateTime: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { date: '2020-11-01T04:00:00.000Z', dateTime: '2020-11-01T05:30:00.000Z' },
    'Europe/London': { date: '2020-10-24T23:00:00.000Z', dateTime: '2020-10-25T00:30:00.000Z' },
    'Pacific/Auckland': { date: '2020-04-04T11:00:00.000Z', dateTime: '2020-04-04T13:30:00.000Z' },
    'America/Santiago': { date: '2020-04-04T03:00:00.000Z', dateTime: '2020-04-05T02:30:00.000Z' },
};

describeInTimezones('date lock-in: fill handle', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, CellSelectionModule],
    });

    afterEach(() => gridsManager.reset());

    test('repeats the selected values down to the last row', async () => {
        const withMs = local(2020, 10, 10, 23, 30, 15);
        withMs.setMilliseconds(500);
        const dst = DST_TIMES[timezone];
        // The second occurrence of the repeated hour: one hour after the first.
        const second = dst ? new Date(new Date(dst.overlap).getTime() + 3_600_000) : null;
        const first = {
            date: withMs,
            dateString: DATE_STRINGS.dateOnly,
            dateTime: withMs,
            dateTimeString: DATE_STRINGS.positiveOffset,
        };
        const next = second
            ? { date: second, dateString: dst!.gap, dateTime: second, dateTimeString: dst!.overlap }
            : {
                  date: local(2020, 10, 11),
                  dateString: '2020-10-11',
                  dateTime: local(2020, 10, 11, 23, 30),
                  dateTimeString: '2020-10-11T23:30:00',
              };
        const filler = {
            date: local(1999, 1, 1),
            dateString: '1999-01-01',
            dateTime: local(1999, 1, 1),
            dateTimeString: '1999-01-01T00:00:00',
        };
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: [first, next, filler, filler, filler].map((row) => ({ ...row })),
        });

        api.addCellRange({ rowStartIndex: 0, rowEndIndex: 1, columns: [...DATE_TYPES] });
        const fillHandle = await waitFor(() => {
            const element = getGridElement(api)!.querySelector<HTMLElement>('.ag-fill-handle');
            expect(element).not.toBeNull();
            return element!;
        });
        const fillEnd = waitForEvent('fillEnd', api);
        await userEvent.dblClick(fillHandle);
        await fillEnd;
        const rows: Record<string, any>[] = [];
        api.forEachNode((node) => rows.push(node.data));

        // current behaviour: `date` loses its time and `dateTime` its milliseconds.
        const firstFilled = { ...first, date: local(2020, 10, 10), dateTime: local(2020, 10, 10, 23, 30, 15) };
        expect(rows[0]).toEqual(first);
        expect(rows[1]).toEqual(next);
        expect(rows[2]).toEqual(firstFilled);
        expect(rows[4]).toEqual(firstFilled);
        if (second) {
            // current behaviour: the second occurrence of the repeated hour is filled as the first.
            expect({ date: rows[3].date.toISOString(), dateTime: rows[3].dateTime.toISOString() }).toEqual(
                OVERLAP_FILLED[timezone]
            );
            expect(rows[3]).toMatchObject({ dateString: dst!.gap, dateTimeString: dst!.overlap });
        } else {
            expect(rows[3]).toEqual(next);
        }
    });
});
