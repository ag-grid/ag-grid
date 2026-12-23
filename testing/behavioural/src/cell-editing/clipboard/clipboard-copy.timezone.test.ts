import { waitFor } from '@testing-library/dom';
import { TestGridsManager, clipboardUtils, waitForEvent } from 'ag-test-utils';
import { it } from 'vitest';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule } from 'ag-grid-community';
import { CellSelectionModule, ClipboardModule } from 'ag-grid-enterprise';

import { DATE_STRINGS, DATE_TYPES, DST_TIMES, local } from '../../date-lock-in-utils';
import { describeInTimezones } from '../../timezone-test-utils';

describeInTimezones('date lock-in: clipboard copy', (timezone) => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, ClipboardModule, CellSelectionModule],
    });

    beforeEach(() => clipboardUtils.init());
    afterEach(() => {
        gridsManager.reset();
        clipboardUtils.reset();
    });

    async function copyRow(api: GridApi, rowIndex: number): Promise<void> {
        clipboardUtils.setText('');
        api.clearCellSelection();
        api.addCellRange({ rowStartIndex: rowIndex, rowEndIndex: rowIndex, columns: [...DATE_TYPES] });
        api.copyToClipboard();
        await waitFor(() => expect(clipboardUtils.getText()).not.toBe(''));
    }

    test('with useValueFormatterForExport false, copies Dates as local ISO text', async () => {
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: DATE_TYPES.map((type) => ({
                field: type,
                cellDataType: type,
                useValueFormatterForExport: false,
            })),
            rowData: [
                {
                    date: local(2020, 10, 10),
                    dateString: DATE_STRINGS.dateOnly,
                    dateTime: local(2020, 10, 10, 23, 30, 15),
                    dateTimeString: DATE_STRINGS.positiveOffset,
                },
            ],
        });

        await copyRow(api, 0);

        expect(clipboardUtils.getText()).toBe(
            ['2020-10-10', DATE_STRINGS.dateOnly, '2020-10-10T23:30:15', DATE_STRINGS.positiveOffset].join('\t')
        );
    });

    // AG-19885
    it.fails('preserves the original values across copy and paste', async () => {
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
            rows.push({
                date: second,
                dateString: dst.gap.slice(0, 10),
                dateTime: second,
                dateTimeString: dst.overlap,
            });
        }
        const api = await gridsManager.createGridAndWait('copy', {
            cellSelection: true,
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: rows.map((row) => ({ ...row })),
        });

        for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            await copyRow(api, rowIndex);
            api.setFocusedCell(rowIndex, 'date');
            const pasteEnd = waitForEvent('pasteEnd', api);
            api.pasteFromClipboard();
            await pasteEnd;
        }
        const pastedBack = rows.map((_, rowIndex) => api.getDisplayedRowAtIndex(rowIndex)!.data);

        // Columns in order: date, dateString, dateTime, dateTimeString.
        expect(pastedBack).toEqual(rows);
    });
});
