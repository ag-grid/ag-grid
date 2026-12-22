import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';

import { AllCommunityModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what `rowNode.setDataValue` does with a string on each date column. It is checked against the cell data
 * type, not parsed: a rejected value logs warning #135 and leaves the data unchanged.
 */

const WITH_OFFSET = '2022-05-06T07:08:09+05:00';
const DATE_ONLY = '2022-05-06';

describeInTimezones('date lock-in: setDataValue with strings', () => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    test('each date type accepts or rejects the string as is', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [135] });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warn.mockRestore());

        const original: Record<DateType, unknown> = {
            date: local(2000, 1, 1),
            dateString: '2000-01-01',
            dateTime: local(2000, 1, 1, 12),
            dateTimeString: '2000-01-01T12:00:00',
        };
        const api = await gridsManager.createGridAndWait('setDataValue', {
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type })),
            rowData: [{ ...original }, { ...original }],
        });
        const [offsetRow, dateOnlyRow] = [0, 1].map((i) => api.getDisplayedRowAtIndex(i)!);

        const accepted = Object.fromEntries(
            DATE_TYPES.map((type) => [
                type,
                {
                    withOffset: offsetRow.setDataValue(type, WITH_OFFSET),
                    dateOnly: dateOnlyRow.setDataValue(type, DATE_ONLY),
                },
            ])
        );

        // current behaviour: `date` and `dateTime` never parse a string, and `dateTimeString` rejects a date-only one.
        expect(accepted).toEqual({
            date: { withOffset: false, dateOnly: false },
            dateString: { withOffset: true, dateOnly: true },
            dateTime: { withOffset: false, dateOnly: false },
            dateTimeString: { withOffset: true, dateOnly: false },
        });
        expect(offsetRow.data).toEqual({ ...original, dateString: WITH_OFFSET, dateTimeString: WITH_OFFSET });
        expect(dateOnlyRow.data).toEqual({ ...original, dateString: DATE_ONLY });
    });
});
