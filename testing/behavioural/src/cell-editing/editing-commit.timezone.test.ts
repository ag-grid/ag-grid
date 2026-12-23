import { TestGridsManager } from 'ag-test-utils';

import type { GridApi } from 'ag-grid-community';
import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';

import type { DateType } from '../date-lock-in-utils';
import { DATE_STRINGS, DST_TIMES, local } from '../date-lock-in-utils';
import type { TestTimezone } from '../timezone-test-utils';
import { describeInTimezones } from '../timezone-test-utils';

/**
 * Locks in what the built-in date editors store when an edit is committed, in every test zone. Typed text is read as
 * local wall-clock time.
 */

/** The instant stored when `2021-03-04` is typed into the `date` editor: local midnight. */
const TYPED_DATE: Record<TestTimezone, string> = {
    UTC: '2021-03-04T00:00:00.000Z',
    'America/New_York': '2021-03-04T05:00:00.000Z',
    'Europe/London': '2021-03-04T00:00:00.000Z',
    'Asia/Kolkata': '2021-03-03T18:30:00.000Z',
    'Pacific/Auckland': '2021-03-03T11:00:00.000Z',
    'America/Santiago': '2021-03-04T03:00:00.000Z',
};

/** The instant stored when `2021-03-04T05:06:07` is typed into the `dateTime` editor. */
const TYPED_DATE_TIME: Record<TestTimezone, string> = {
    UTC: '2021-03-04T05:06:07.000Z',
    'America/New_York': '2021-03-04T10:06:07.000Z',
    'Europe/London': '2021-03-04T05:06:07.000Z',
    'Asia/Kolkata': '2021-03-03T23:36:07.000Z',
    'Pacific/Auckland': '2021-03-03T16:06:07.000Z',
    'America/Santiago': '2021-03-04T08:06:07.000Z',
};

describeInTimezones('date lock-in: editor commit', (timezone) => {
    const gridsManager = new TestGridsManager({ modules: [AllCommunityModule, ClientSideRowModelModule] });

    afterEach(() => gridsManager.reset());

    async function createGrid(type: DateType, values: unknown[]): Promise<GridApi> {
        return gridsManager.createGridAndWait('editing', {
            columnDefs: [{ field: 'value', cellDataType: type, editable: true }],
            rowData: values.map((value) => ({ value })),
        });
    }

    /** Edits each row in turn, setting the input to `typed[rowIndex]` (or leaving it as shown), then commits. */
    function commitEdits(api: GridApi, typed: (string | undefined)[]): unknown[] {
        return typed.map((text, rowIndex) => {
            api.startEditingCell({ rowIndex, colKey: 'value' });
            const input = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!;
            if (text !== undefined) {
                input.value = text;
            }
            input.dispatchEvent(new Event('input', { bubbles: true }));
            api.stopEditing();
            return api.getDisplayedRowAtIndex(rowIndex)!.data.value;
        });
    }

    test.each(['date', 'dateTime'] as const)(
        '%s keeps the same Date when the shown value is committed',
        async (type) => {
            const withMs = local(2020, 10, 10, 23, 30, 15);
            withMs.setMilliseconds(500);
            const overlap = DST_TIMES[timezone]?.overlap;
            // The second occurrence of the repeated hour: one hour after the first.
            const values = [
                withMs,
                local(2020, 10, 10),
                ...(overlap ? [new Date(new Date(overlap).getTime() + 3_600_000)] : []),
            ];

            const api = await createGrid(type, values);
            const stored = commitEdits(
                api,
                values.map(() => undefined)
            );

            stored.forEach((value, i) => expect(value).toBe(values[i]));
        }
    );

    test.each(['dateString', 'dateTimeString'] as const)(
        '%s keeps the same string when the shown value is committed',
        async (type) => {
            const values = Object.values({ ...DATE_STRINGS, ...DST_TIMES[timezone] });

            const api = await createGrid(type, values);
            const stored = commitEdits(
                api,
                values.map(() => undefined)
            );

            // current behaviour: offsets, `Z`, times and milliseconds the editor does not show all survive.
            expect(stored).toEqual(values);
        }
    );

    test('date and dateString store a typed date as local midnight and as text', async () => {
        const dateApi = await createGrid('date', [local(2000, 1, 1)]);
        const [date] = commitEdits(dateApi, ['2021-03-04']) as Date[];
        gridsManager.reset();
        const stringApi = await createGrid('dateString', ['2000-01-01']);
        const [dateString] = commitEdits(stringApi, ['2021-03-04']);

        expect(date.toISOString()).toBe(TYPED_DATE[timezone]);
        expect(dateString).toBe('2021-03-04');
    });

    test('dateTime and dateTimeString store a typed time as local time and as text with seconds', async () => {
        const dateTimeApi = await createGrid('dateTime', [local(2000, 1, 1), local(2000, 1, 1)]);
        const [withSeconds, withoutSeconds] = commitEdits(dateTimeApi, [
            '2021-03-04T05:06:07',
            '2021-03-04T05:06',
        ]) as Date[];
        gridsManager.reset();
        const stringApi = await createGrid('dateTimeString', ['2000-01-01T00:00:00', '2000-01-01T00:00:00+05:00']);
        const strings = commitEdits(stringApi, ['2021-03-04T05:06:07', '2021-03-04T05:06']);

        expect(withSeconds.toISOString()).toBe(TYPED_DATE_TIME[timezone]);
        expect(withoutSeconds).toEqual(local(2021, 3, 4, 5, 6));
        // current behaviour: seconds are always written and the original offset is lost.
        expect(strings).toEqual(['2021-03-04T05:06:07', '2021-03-04T05:06:00']);
    });
});
