import { TestGridsManager } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what the built-in date editors show when they open, in every test zone. The `date` editor is a native `date`
 * input and the `dateTime` editors a `datetime-local` input: both show local wall-clock time, never an offset.
 */

/** What the `dateTimeString` editor shows for each zone's DST strings. A time in the gap moves forward by the hour skipped. */
const DST_SHOWN: Record<TestTimezone, { gap: string; overlap: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T03:30', overlap: '2020-11-01T01:30' },
    'Europe/London': { gap: '2020-03-29T02:30', overlap: '2020-10-25T01:30' },
    'Pacific/Auckland': { gap: '2020-09-27T03:30', overlap: '2020-04-05T02:30' },
    'America/Santiago': { gap: '2020-09-06T01:30', overlap: '2020-04-04T23:30' },
};

describeInTimezones('date lock-in: editor start value', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    /** Opens the editor on each value in turn and returns the input's type and the text it shows. */
    async function openEditors(type: DateType, values: Record<string, unknown>) {
        const keys = Object.keys(values);
        const api: GridApi = await gridsManager.createGridAndWait('editing', {
            columnDefs: [{ field: 'value', cellDataType: type, editable: true }],
            rowData: keys.map((key) => ({ value: values[key] })),
        });
        const shown: Record<string, string> = {};
        const inputTypes = new Set<string>();
        keys.forEach((key, rowIndex) => {
            api.startEditingCell({ rowIndex, colKey: 'value' });
            const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!;
            inputTypes.add(input.type);
            shown[key] = input.value;
            // The value the editor hands back before anything is typed is the data value itself.
            const rowNode = api.getDisplayedRowAtIndex(rowIndex)!;
            expect(api.getCellValue({ rowNode, colKey: 'value', from: 'edit' })).toBe(values[key]);
            api.stopEditing(true);
        });
        return { inputTypes: [...inputTypes], shown };
    }

    test('date shows the local date of the Date', async () => {
        const withSeconds = local(2020, 10, 10, 23, 30, 15);
        withSeconds.setMilliseconds(500);

        const result = await openEditors('date', {
            lateEvening: local(2020, 10, 10, 23, 30),
            midnight: local(2020, 10, 10),
            withSeconds,
        });

        expect(result).toEqual({
            inputTypes: ['date'],
            shown: { lateEvening: '2020-10-10', midnight: '2020-10-10', withSeconds: '2020-10-10' },
        });
    });

    test('dateTime shows the local date and time, with seconds only when they are not zero', async () => {
        const withSeconds = local(2020, 10, 10, 23, 30, 15);
        withSeconds.setMilliseconds(500);

        const result = await openEditors('dateTime', {
            lateEvening: local(2020, 10, 10, 23, 30),
            midnight: local(2020, 10, 10),
            withSeconds,
        });

        // current behaviour: milliseconds are not shown.
        expect(result).toEqual({
            inputTypes: ['datetime-local'],
            shown: {
                lateEvening: '2020-10-10T23:30',
                midnight: '2020-10-10T00:00',
                withSeconds: '2020-10-10T23:30:15',
            },
        });
    });

    test('dateString shows the wall-clock date of every string', async () => {
        const dstTimes = DST_TIMES[timezone];

        const result = await openEditors('dateString', { ...DATE_STRINGS, ...dstTimes });

        // current behaviour: the time, `Z` and offset are dropped, never converted.
        expect(result).toEqual({
            inputTypes: ['date'],
            shown: {
                dateOnly: '2020-10-10',
                noOffset: '2020-10-10',
                spaceSeparator: '2020-10-10',
                utc: '2020-10-10',
                milliseconds: '2020-10-10',
                positiveOffset: '2020-10-10',
                negativeOffset: '2020-10-10',
                shortOffset: '2020-10-10',
                ...(dstTimes ? { gap: dstTimes.gap.slice(0, 10), overlap: dstTimes.overlap.slice(0, 10) } : {}),
            },
        });
    });

    test('dateTimeString shows the wall-clock time of every string', async () => {
        const result = await openEditors('dateTimeString', { ...DATE_STRINGS, ...DST_TIMES[timezone] });

        // current behaviour: `Z`, offsets and milliseconds are dropped, never converted, and a DST gap time moves.
        expect(result).toEqual({
            inputTypes: ['datetime-local'],
            shown: {
                dateOnly: '2020-10-10T00:00',
                noOffset: '2020-10-10T23:30',
                spaceSeparator: '2020-10-10T23:30',
                utc: '2020-10-10T23:30',
                milliseconds: '2020-10-10T23:30',
                positiveOffset: '2020-10-10T23:30',
                negativeOffset: '2020-10-10T23:30',
                shortOffset: '2020-10-10T23:30',
                ...DST_SHOWN[timezone],
            },
        });
    });
});
