import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout, waitForEvent } from 'ag-test-utils';

import type { GridApi, GridOptions, ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    ROW_NUMBERS_COLUMN_ID,
    RowAutoHeightModule,
    enableDevValidations,
    getGridElement,
} from 'ag-grid-community';
import { RowNumbersModule } from 'ag-grid-enterprise';

class RowNumberRenderer implements ICellRendererComp {
    private readonly eGui = document.createElement('span');

    public init(params: ICellRendererParams): void {
        this.eGui.textContent = `#${params.value}`;
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public refresh(): boolean {
        return false;
    }
}

describe('Row numbers row resizer', () => {
    const gridMgr = new TestGridsManager({
        modules: [ClientSideRowModelModule, RowNumbersModule, RowAutoHeightModule],
    });

    const createGrid = async (gridOptions: GridOptions): Promise<GridApi> => {
        const api = gridMgr.createGrid('myGrid', {
            columnDefs: [{ field: 'sport' }],
            rowData: [{ sport: 'tennis' }, { sport: 'golf' }],
            ...gridOptions,
        });
        await waitForEvent('firstDataRendered', api);
        await asyncSetTimeout(0);
        return api;
    };

    const rowNumberCell = (api: GridApi) =>
        getGridElement(api)!.querySelector<HTMLElement>(`.ag-row[row-index="0"] [col-id="${ROW_NUMBERS_COLUMN_ID}"]`)!;

    afterEach(() => {
        gridMgr.reset();
    });

    test('a custom row number renderer keeps the row resizer', async () => {
        const api = await createGrid({
            rowNumbers: { enableRowResizer: true, cellRenderer: RowNumberRenderer },
        });

        expect(rowNumberCell(api).textContent).toBe('#1');
        expect(rowNumberCell(api).querySelector('.ag-row-numbers-resizer')).not.toBeNull();
    });

    test('an auto-height column in the grid takes the row resizer away from the row numbers', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [276] });
        const rowData = [{ sport: 'tennis' }, { sport: 'golf' }];
        const withResizer = await createGrid({ rowNumbers: { enableRowResizer: true } });
        expect(rowNumberCell(withResizer).querySelector('.ag-row-numbers-resizer')).not.toBeNull();

        const withAutoHeight = gridMgr.createGrid('autoHeightGrid', {
            columnDefs: [{ field: 'sport', autoHeight: true }],
            rowData,
            rowNumbers: { enableRowResizer: true },
        });
        await waitForEvent('firstDataRendered', withAutoHeight);
        await asyncSetTimeout(0);

        const cell = getGridElement(withAutoHeight)!.querySelector<HTMLElement>(
            `.ag-row[row-index="0"] [col-id="${ROW_NUMBERS_COLUMN_ID}"]`
        )!;
        expect(cell).not.toBeNull();
        expect(cell.querySelector('.ag-row-numbers-resizer')).toBeNull();
    });
});
