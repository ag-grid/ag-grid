import { TestGridsManager } from 'ag-test-utils';

import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';

import { DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what the `dateTime` and `dateTimeString` editors store when a time in a DST gap or overlap is typed. The
 * editor takes the first 16 characters of each zone's DST string, e.g. `2020-03-08T02:30`.
 */

type DstResult = { gap: string; overlap: string };

/** The instant the `dateTime` editor stores. A gap time moves forward by the hour skipped; an overlap time is the first occurrence. */
const DATE_TIME_STORED: Record<TestTimezone, DstResult | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T07:30:00.000Z', overlap: '2020-11-01T05:30:00.000Z' },
    'Europe/London': { gap: '2020-03-29T01:30:00.000Z', overlap: '2020-10-25T00:30:00.000Z' },
    'Pacific/Auckland': { gap: '2020-09-26T14:30:00.000Z', overlap: '2020-04-04T13:30:00.000Z' },
    'America/Santiago': { gap: '2020-09-06T04:30:00.000Z', overlap: '2020-04-05T02:30:00.000Z' },
};

/** The string the `dateTimeString` editor stores. */
const DATE_TIME_STRING_STORED: Record<TestTimezone, DstResult | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T03:30:00', overlap: '2020-11-01T01:30:00' },
    'Europe/London': { gap: '2020-03-29T02:30:00', overlap: '2020-10-25T01:30:00' },
    'Pacific/Auckland': { gap: '2020-09-27T03:30:00', overlap: '2020-04-05T02:30:00' },
    'America/Santiago': { gap: '2020-09-06T01:30:00', overlap: '2020-04-04T23:30:00' },
};

describeInTimezones('date lock-in: editor commit across DST', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });
    const dst = DST_TIMES[timezone];

    afterEach(() => gridsManager.reset());

    (dst ? test : test.skip)('typed gap and overlap times', async () => {
        const typed = [dst!.gap.slice(0, 16), dst!.overlap.slice(0, 16)];
        const api = await gridsManager.createGridAndWait('editing', {
            columnDefs: [
                { field: 'dateTime', cellDataType: 'dateTime', editable: true },
                { field: 'dateTimeString', cellDataType: 'dateTimeString', editable: true },
            ],
            rowData: typed.map(() => ({ dateTime: local(2000, 1, 1), dateTimeString: '2000-01-01T00:00:00' })),
        });

        for (const colKey of ['dateTime', 'dateTimeString']) {
            typed.forEach((text, rowIndex) => {
                api.startEditingCell({ rowIndex, colKey });
                const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!;
                input.value = text;
                // The input keeps the text as typed, even for a time that does not exist.
                expect(input.value).toBe(text);
                input.dispatchEvent(new Event('input', { bubbles: true }));
                api.stopEditing();
            });
        }
        const [gapRow, overlapRow] = [0, 1].map((i) => api.getDisplayedRowAtIndex(i)!.data);

        expect({ gap: gapRow.dateTime.toISOString(), overlap: overlapRow.dateTime.toISOString() }).toEqual(
            DATE_TIME_STORED[timezone]
        );
        // current behaviour: a gap time is stored an hour later than typed.
        expect({ gap: gapRow.dateTimeString, overlap: overlapRow.dateTimeString }).toEqual(
            DATE_TIME_STRING_STORED[timezone]
        );
    });
});
