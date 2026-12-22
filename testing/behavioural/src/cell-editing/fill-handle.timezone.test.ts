import { waitFor } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, waitForEvent } from 'ag-test-utils';
import { it } from 'vitest';

import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { CellSelectionModule } from 'ag-grid-enterprise';

import { DATE_TYPES, local } from '../date-lock-in-utils';
import { describeInTimezones } from '../timezone-test-utils';

describeInTimezones('date lock-in: fill handle', () => {
    const gridsManager = new TestGridsManager({
        modules: [AllCommunityModule, ClientSideRowModelModule, CellSelectionModule],
    });

    afterEach(() => gridsManager.reset());

    // AG-19886
    it.fails('continues a daily series and preserves the time', async () => {
        function day(n: number) {
            const date = local(2020, 10, n, 23, 30, 15);
            date.setMilliseconds(500);
            const dateString = '2020-10-' + n;
            return { date, dateString, dateTime: new Date(date), dateTimeString: dateString + 'T23:30:15' };
        }
        const filler = {
            date: local(1999, 1, 1),
            dateString: '1999-01-01',
            dateTime: local(1999, 1, 1),
            dateTimeString: '1999-01-01T00:00:00',
        };
        const api = await gridsManager.createGridAndWait('fill', {
            cellSelection: { handle: { mode: 'fill' } },
            columnDefs: DATE_TYPES.map((type) => ({ field: type, cellDataType: type, editable: true })),
            rowData: [day(10), day(11), filler, filler, filler].map((row) => ({ ...row })),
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

        expect(rows).toEqual([10, 11, 12, 13, 14].map(day));
    });
});
