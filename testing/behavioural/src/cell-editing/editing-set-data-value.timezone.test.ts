import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';
import { it } from 'vitest';

import { AllCommunityModule, ClientSideRowModelModule, enableDevValidations } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

const WITH_OFFSET = '2022-05-06T07:08:09+05:00';
const DATE_ONLY = '2022-05-06';

describeInTimezones('date lock-in: setDataValue with strings', () => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    // AG-19891
    for (const type of DATE_TYPES) {
        const check = type === 'dateString' ? it.fails : it;
        check(type + ' validates the date format on setDataValue', async () => {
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

            const dateOnly = dateOnlyRow.setDataValue(type, DATE_ONLY);
            expect(dateOnly).toBe(type === 'dateString');
            expect(dateOnlyRow.data).toEqual(type === 'dateString' ? { ...original, dateString: DATE_ONLY } : original);
            const withOffset = offsetRow.setDataValue(type, WITH_OFFSET);
            expect({ withOffset, data: offsetRow.data }).toEqual({
                withOffset: type === 'dateTimeString',
                data: type === 'dateTimeString' ? { ...original, dateTimeString: WITH_OFFSET } : original,
            });
        });
    }
});
