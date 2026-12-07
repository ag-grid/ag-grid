// A click selects a row, or deselects the sole selected one (v37 on); it first asks `isSoleSelection`, which walks
// the selected nodes under `groupSelects: 'descendants'`. Each call is one gesture from its state, set untimed.
import { suite } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, RowApiModule, RowSelectionModule, getGridElement } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';

import { BenchGridsManager, bench, untimedPrepare } from './bench-utils';

const modules = [ClientSideRowModelModule, RowApiModule, RowSelectionModule, RowGroupingModule];

const ROW_COUNT = 20_000;

const flatColumnDefs: ColDef[] = [{ field: 'code' }];
const groupedColumnDefs: ColDef[] = [{ field: 'country', rowGroup: true, hide: true }, { field: 'code' }];

function buildRowData(groupCount: number): { code: string; country: string }[] {
    const rowData: { code: string; country: string }[] = [];
    for (let r = 0; r < ROW_COUNT; ++r) {
        rowData.push({ code: `code-${r}`, country: `country-${r % groupCount}` });
    }
    return rowData;
}

const clickRow = (api: GridApi, rowIndex: number): void => {
    const row = getGridElement(api)?.querySelector(`[row-index="${rowIndex}"]`);
    // a missed row would measure an empty gesture and read as a very fast benchmark
    if (!row) {
        throw new Error(`row ${rowIndex} is not rendered`);
    }
    row.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

suite('row selection — click toggle', () => {
    const gridsManager = new BenchGridsManager({ modules });
    let gridSeq = 0;

    const benchClick = (name: string, gridOptions: GridOptions, rowData: any[]) => {
        const id = `RSCT${++gridSeq}`;
        let api!: GridApi;
        let clicks = 0;
        const click = () => {
            ++clicks;
            clickRow(api, 0);
            api.flushAllAnimationFrames();
        };
        // deselectAll, as v36's setNodesSelected(false) left a row a click had selected still selected.
        const setRowSelected = (selected: boolean) => {
            // A click that changed nothing would read as a very fast gesture.
            if (clicks && api.getDisplayedRowAtIndex(0)!.isSelected() === selected) {
                throw new Error(`click on row 0 did not ${selected ? 'deselect' : 'select'} it`);
            }
            if (selected) {
                api.setNodesSelected({ nodes: [api.getDisplayedRowAtIndex(0)!], newValue: true });
            } else {
                api.deselectAll();
            }
            api.flushAllAnimationFrames();
        };
        const options = {
            setup: async () => {
                clicks = 0;
                await gridsManager.reset();
                api = gridsManager.createGrid(id, { ...gridOptions, rowData });
                api.flushAllAnimationFrames();
            },
        };
        bench(
            `${name}: select`,
            untimedPrepare(
                () => setRowSelected(false),
                () => click()
            ),
            options
        );
        bench(
            `${name}: deselect the sole selected row`,
            untimedPrepare(
                () => setRowSelected(true),
                () => click()
            ),
            options
        );
    };

    benchClick(
        'flat, one row',
        {
            columnDefs: flatColumnDefs,
            rowSelection: {
                mode: 'multiRow',
                checkboxes: false,
                enableClickSelection: true,
            },
        },
        buildRowData(1)
    );

    // One group owning every row, so the click selects or deselects the largest possible subtree.
    benchClick(
        'groupSelects descendants, a group owning every row',
        {
            columnDefs: groupedColumnDefs,
            rowSelection: {
                mode: 'multiRow',
                groupSelects: 'descendants',
                checkboxes: false,
                enableClickSelection: true,
            },
        },
        buildRowData(1)
    );

    benchClick(
        'groupSelects descendants, one group of 200',
        {
            columnDefs: groupedColumnDefs,
            rowSelection: {
                mode: 'multiRow',
                groupSelects: 'descendants',
                checkboxes: false,
                enableClickSelection: true,
            },
        },
        buildRowData(100)
    );
});
