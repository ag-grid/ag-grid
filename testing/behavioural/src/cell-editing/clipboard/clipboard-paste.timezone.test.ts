import { ALL_SEVERITIES, TestGridsManager, clipboardUtils, waitForEvent } from 'ag-test-utils';

import { AllCommunityModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';
import { CellSelectionModule, ClipboardModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, DST_TIMES, local } from '../../date-lock-in-utils';
import type { TestTimezone } from '../../timezone-test-utils';
import { describeInTimezones } from '../../timezone-test-utils';

/**
 * Locks in pasting text into date cells. Each string is pasted into all four columns of its own row, in one paste.
 * The Date columns read the wall-clock part as local time; the string columns store the text as it is, or keep the old
 * value when it is not of their format.
 */

/** The instant pasted into the Date columns for each zone's DST strings. A gap time moves forward by the hour skipped. */
const DST_PASTED: Record<TestTimezone, { gap: string; overlap: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { gap: '2020-03-08T07:30:00.000Z', overlap: '2020-11-01T05:30:00.000Z' },
    'Europe/London': { gap: '2020-03-29T01:30:00.000Z', overlap: '2020-10-25T00:30:00.000Z' },
    'Pacific/Auckland': { gap: '2020-09-26T14:30:00.000Z', overlap: '2020-04-04T13:30:00.000Z' },
    'America/Santiago': { gap: '2020-09-06T04:30:00.000Z', overlap: '2020-04-05T02:30:00.000Z' },
};

const ORIGINAL = { dateString: '2000-01-01', dateTimeString: '2000-01-01T00:00:00' };

describeInTimezones('date lock-in: clipboard paste', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, ClipboardModule, CellSelectionModule],
    });

    beforeEach(() => clipboardUtils.init());
    afterEach(() => {
        gridsManager.reset();
        clipboardUtils.reset();
    });

    test('pasted text in every date column', async () => {
        // A string the `dateString` or `dateTimeString` column rejects logs warning #135.
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [135] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());

        const dst = DST_TIMES[timezone];
        const pasted: Record<string, string> = {
            ...DATE_STRINGS,
            ...dst,
            noSeconds: '2020-10-10T23:30',
            slashes: '10/10/2020',
            garbage: 'hello',
        };
        const keys = Object.keys(pasted);
        const api = await gridsManager.createGridAndWait('paste', {
            cellSelection: true,
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: keys.map(() => ({
                date: local(2000, 1, 1),
                dateString: ORIGINAL.dateString,
                dateTime: local(2000, 1, 1),
                dateTimeString: ORIGINAL.dateTimeString,
            })),
        });

        clipboardUtils.setText(keys.map((key) => DATE_TYPES.map(() => pasted[key]).join('\t')).join('\n'));
        api.setFocusedCell(0, 'date');
        const pasteEnd = waitForEvent('pasteEnd', api);
        api.pasteFromClipboard();
        await pasteEnd;
        const stored = Object.fromEntries(keys.map((key, i) => [key, api.getDisplayedRowAtIndex(i)!.data]));

        // current behaviour: `Z`, offsets and milliseconds are ignored; `date` keeps the time.
        const lateEvening = local(2020, 10, 10, 23, 30);
        for (const key of keys.filter((key) => key !== 'dateOnly' && key !== 'gap' && key !== 'overlap')) {
            const expected = key === 'slashes' || key === 'garbage' ? null : lateEvening;
            expect({ key, date: stored[key].date, dateTime: stored[key].dateTime }).toEqual({
                key,
                date: expected,
                dateTime: expected,
            });
        }
        expect(stored.dateOnly).toMatchObject({ date: local(2020, 10, 10), dateTime: local(2020, 10, 10) });
        if (dst) {
            const iso = (key: 'gap' | 'overlap') => ({
                date: stored[key].date.toISOString(),
                dateTime: stored[key].dateTime.toISOString(),
            });
            expect({ gap: iso('gap'), overlap: iso('overlap') }).toEqual({
                gap: { date: DST_PASTED[timezone]!.gap, dateTime: DST_PASTED[timezone]!.gap },
                overlap: { date: DST_PASTED[timezone]!.overlap, dateTime: DST_PASTED[timezone]!.overlap },
            });
        }

        // current behaviour: text that does not parse clears the cell; `dateTimeString` rejects a date-only or
        // seconds-less string and `dateString` rejects any time, each keeping the old value.
        const strings = Object.fromEntries(
            keys.map((key) => [key, { dateString: stored[key].dateString, dateTimeString: stored[key].dateTimeString }])
        );
        expect(strings).toEqual({
            dateOnly: { dateString: '2020-10-10', dateTimeString: ORIGINAL.dateTimeString },
            noOffset: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10T23:30:00' },
            spaceSeparator: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10 23:30:00' },
            utc: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10T23:30:00Z' },
            milliseconds: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10T23:30:00.123Z' },
            positiveOffset: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10T23:30:00+05:00' },
            negativeOffset: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10T23:30:00-07:00' },
            shortOffset: { dateString: ORIGINAL.dateString, dateTimeString: '2020-10-10T23:30:00+05' },
            ...(dst
                ? {
                      gap: { dateString: ORIGINAL.dateString, dateTimeString: dst.gap },
                      overlap: { dateString: ORIGINAL.dateString, dateTimeString: dst.overlap },
                  }
                : {}),
            noSeconds: { dateString: ORIGINAL.dateString, dateTimeString: ORIGINAL.dateTimeString },
            slashes: { dateString: null, dateTimeString: null },
            garbage: { dateString: null, dateTimeString: null },
        });
    });
});
