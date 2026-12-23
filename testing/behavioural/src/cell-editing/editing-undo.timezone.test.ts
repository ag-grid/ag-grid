import { TestGridsManager } from 'ag-test-utils';

import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';

import { DATE_STRINGS, DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

/** Locks in undo and redo of a date edit: both put back the exact value, never a re-parsed copy. */
describeInTimezones('date lock-in: undo and redo of a date edit', () => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    test('restore the same value for every date type', async () => {
        const withMs = local(2020, 10, 10, 23, 30, 15);
        withMs.setMilliseconds(500);
        const original: Record<string, unknown> = {
            date: withMs,
            dateString: DATE_STRINGS.dateOnly,
            dateTime: new Date(withMs),
            dateTimeString: DATE_STRINGS.positiveOffset,
        };
        const api = await gridsManager.createGridAndWait('undo', {
            undoRedoCellEditing: true,
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: [{ ...original }],
        });
        const data = api.getDisplayedRowAtIndex(0)!.data;

        DATE_TYPES.forEach((type, i) => {
            api.startEditingCell({ rowIndex: 0, colKey: type });
            const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!;
            input.value = input.type === 'date' ? '2021-03-04' : '2021-03-04T05:06:07';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            api.stopEditing();
            const edited = data[type];

            api.undoCellEditing();
            expect(data[type]).toBe(original[type]);

            api.redoCellEditing();
            expect(data[type]).toBe(edited);
            expect(api.getCurrentUndoSize()).toBe(i + 1);
        });

        expect(data).toEqual({
            date: local(2021, 3, 4),
            dateString: '2021-03-04',
            dateTime: local(2021, 3, 4, 5, 6, 7),
            dateTimeString: '2021-03-04T05:06:07',
        });
    });
});
