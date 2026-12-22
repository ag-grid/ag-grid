import { waitFor } from '@testing-library/dom';
import { TestGridsManager, clipboardUtils, waitForEvent } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, ClipboardModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, DST_TIMES, local } from '../../date-lock-in-utils';
import type { TestTimezone } from '../../timezone-test-utils';
import { describeInTimezones } from '../../timezone-test-utils';

/**
 * Locks in copying date cells as text and pasting that text back over the same row. Copied Dates are local wall-clock
 * text without an offset; strings are copied as they are.
 */

/** What pasting back the copied DST overlap row stores in the Date columns: the first occurrence of the repeated hour. */
const OVERLAP_PASTED_BACK: Record<TestTimezone, { date: string; dateTime: string } | null> = {
    UTC: null,
    'Asia/Kolkata': null,
    'America/New_York': { date: '2020-11-01T04:00:00.000Z', dateTime: '2020-11-01T05:30:00.000Z' },
    'Europe/London': { date: '2020-10-24T23:00:00.000Z', dateTime: '2020-10-25T00:30:00.000Z' },
    'Pacific/Auckland': { date: '2020-04-04T11:00:00.000Z', dateTime: '2020-04-04T13:30:00.000Z' },
    'America/Santiago': { date: '2020-04-04T03:00:00.000Z', dateTime: '2020-04-05T02:30:00.000Z' },
};

describeInTimezones('date lock-in: clipboard copy', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, ClipboardModule, CellSelectionModule],
    });

    beforeEach(() => clipboardUtils.init());
    afterEach(() => {
        gridsManager.reset();
        clipboardUtils.reset();
    });

    async function copyRow(api: GridApi, rowIndex: number): Promise<string> {
        clipboardUtils.setText('');
        api.clearCellSelection();
        api.addCellRange({ rowStartIndex: rowIndex, rowEndIndex: rowIndex, columns: [...DATE_TYPES] });
        api.copyToClipboard();
        await waitFor(() => expect(clipboardUtils.getText()).not.toBe(''));
        return clipboardUtils.getText();
    }

    test('copies local text and pastes it back', async () => {
        const withMs = local(2020, 10, 10, 23, 30, 15);
        withMs.setMilliseconds(500);
        const dst = DST_TIMES[timezone];
        const rows: Record<string, unknown>[] = [
            {
                date: withMs,
                dateString: DATE_STRINGS.dateOnly,
                dateTime: withMs,
                dateTimeString: DATE_STRINGS.positiveOffset,
            },
            {
                date: local(2020, 10, 10),
                dateString: DATE_STRINGS.dateOnly,
                dateTime: local(2020, 10, 10),
                dateTimeString: DATE_STRINGS.milliseconds,
            },
        ];
        if (dst) {
            // The second occurrence of the repeated hour: one hour after the first.
            const second = new Date(new Date(dst.overlap).getTime() + 3_600_000);
            rows.push({ date: second, dateString: dst.gap, dateTime: second, dateTimeString: dst.overlap });
        }
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: rows.map((row) => ({ ...row })),
        });

        const copied: string[] = [];
        for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            copied.push(await copyRow(api, rowIndex));
            api.setFocusedCell(rowIndex, 'date');
            const pasteEnd = waitForEvent('pasteEnd', api);
            api.pasteFromClipboard();
            await pasteEnd;
        }
        const pastedBack = rows.map((_, rowIndex) => api.getDisplayedRowAtIndex(rowIndex)!.data);

        // Columns in order: date, dateString, dateTime, dateTimeString.
        // current behaviour: milliseconds are not copied, and neither is an offset for the Date columns.
        expect(copied).toEqual([
            '2020-10-10\t2020-10-10\t2020-10-10T23:30:15\t2020-10-10T23:30:00+05:00',
            '2020-10-10\t2020-10-10\t2020-10-10T00:00:00\t2020-10-10T23:30:00.123Z',
            ...(dst ? [`${dst.overlap.slice(0, 10)}\t${dst.gap}\t${dst.overlap}\t${dst.overlap}`] : []),
        ]);
        // current behaviour: pasting back drops the time of `date` and the milliseconds of `dateTime`.
        expect(pastedBack.slice(0, 2)).toEqual([
            { ...rows[0], date: local(2020, 10, 10), dateTime: local(2020, 10, 10, 23, 30, 15) },
            rows[1],
        ]);
        if (dst) {
            // current behaviour: the second occurrence of the repeated hour comes back as the first.
            const { date, dateTime } = pastedBack[2];
            expect({ date: date.toISOString(), dateTime: dateTime.toISOString() }).toEqual(
                OVERLAP_PASTED_BACK[timezone]
            );
            expect(pastedBack[2]).toMatchObject({ dateString: dst.gap, dateTimeString: dst.overlap });
        }
    });
});
