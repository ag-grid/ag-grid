import '@testing-library/jest-dom/vitest';
import {
    ColumnFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { GridApi, ISetFilterParams } from 'ag-grid-community';
import { ClientSideRowModelModule, setupAgTestIds } from 'ag-grid-community';
import { SetFilterModule } from 'ag-grid-enterprise';

interface Row {
    id: string;
    value: string | null;
}

describe('Set Filter item accessible name', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, SetFilterModule] });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    let nextId = 0;
    const rows = (...values: (string | null)[]): Row[] => values.map((value) => ({ id: String(nextId++), value }));

    function createGrid(rowData: Row[], filterParams: ISetFilterParams = {}): GridApi<Row> {
        return gridsManager.createGrid<Row>('grid', {
            columnDefs: [{ field: 'value', filter: 'agSetColumnFilter', filterParams }],
            getRowId: ({ data }) => data.id,
            rowData,
        });
    }

    const listItems = () =>
        Array.from(document.querySelectorAll<HTMLElement>('.ag-filter-menu .ag-filter-virtual-list-item'));

    function expectAccessibleCheckboxList(names: string[]) {
        const items = listItems();
        expect(items).toHaveLength(names.length);
        const setSize = String(names.length);
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            expect(item.parentElement).toHaveAttribute('role', 'list');
            expect(item).toHaveAttribute('role', 'listitem');
            expect(item).toHaveAttribute('aria-posinset', String(i + 1));
            expect(item).toHaveAttribute('aria-setsize', setSize);
            expect(item).not.toHaveAttribute('tabindex');
            expect(item).not.toHaveAttribute('aria-label');
            expect(item).not.toHaveAttribute('aria-checked');
            expect(item.querySelector('.ag-checkbox-label')).toHaveAttribute('aria-hidden', 'true');
            expect(item.querySelector('input[type="checkbox"]')).toHaveAccessibleName(names[i]);
        }
    }

    test('(Select All), values and blanks are each named by their text', async () => {
        const api = createGrid(rows('A', 'B', null));
        await ColumnFilterHarness.open(api, 'value');

        expectAccessibleCheckboxList(['(Select All)', '(Blanks)', 'A', 'B']);
    });

    test('in Excel mode the names follow a mini filter search', async () => {
        const api = createGrid(rows('A', 'B'), { excelMode: 'windows' });
        const filter = await ColumnFilterHarness.open(api, 'value');

        await filter.miniFilterSearch('A');

        expectAccessibleCheckboxList(['(Select All Search Results)', 'Add current selection to filter', 'A']);
    });

    test('items keep their position in the current results when a mini filter reuses rows', async () => {
        const api = createGrid(rows('A', 'B', 'C'));
        const filter = await ColumnFilterHarness.open(api, 'value');

        await filter.miniFilterSearch('A');
        expectAccessibleCheckboxList(['(Select All)', 'A']);
    });

    test('a retained value takes its retained name and returns to its text', async () => {
        const api = createGrid(rows('A', 'B'), { preservePreviousValues: true });
        await asyncSetTimeout(0);
        await ColumnFilterHarness.open(api, 'value');

        api.setGridOption('rowData', rows('A'));
        await asyncSetTimeout(0);
        expectAccessibleCheckboxList(['(Select All)', 'A', 'B, not in current data']);

        api.setGridOption('rowData', rows('A', 'B'));
        await asyncSetTimeout(0);
        expectAccessibleCheckboxList(['(Select All)', 'A', 'B']);
    });

    test('an item drawn by a cell renderer is named once by its checkbox', async () => {
        const api = createGrid(rows('A'), {
            cellRenderer: (params: { value: unknown }) => `<b>${params.value}</b>`,
        });
        await ColumnFilterHarness.open(api, 'value');

        expectAccessibleCheckboxList(['(Select All)', 'A']);
    });

    test('tree list items keep their own labelling', async () => {
        const api = createGrid(rows('A'), {
            treeList: true,
            treeListPathGetter: (value: string | null) => [value ?? ''],
        });
        await ColumnFilterHarness.open(api, 'value');

        const items = listItems();
        expect(items.map((el) => el.getAttribute('aria-label'))).toEqual([
            '(Select All) Filter Value',
            'A Filter Value',
        ]);
        expect(items.map((el) => el.querySelector('.ag-checkbox-label')!.getAttribute('aria-hidden'))).toEqual([
            'false',
            'false',
        ]);
    });
});
