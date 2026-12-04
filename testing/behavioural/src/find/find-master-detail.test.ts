import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { GetDetailRowDataParams, GetFindMatchesParams, IDetailCellRendererParams } from 'ag-grid-community';
import { FindModule, MasterDetailModule } from 'ag-grid-enterprise';

function getFindMatches({ data, getMatchesForValue }: GetFindMatchesParams): number {
    let numMatches = 0;
    const checkRow = (row: any) => {
        for (const key of Object.keys(row)) {
            if (key === 'children') {
                row.children.forEach(checkRow);
            } else {
                numMatches += getMatchesForValue(row[key]);
            }
        }
    };
    data.children.forEach(checkRow);
    return numMatches;
}

const getDetailRowData = (params: GetDetailRowDataParams) => params.successCallback(params.data.children);

describe('Find with nested master detail', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [FindModule, MasterDetailModule],
    });

    afterEach(() => {
        gridMgr.reset();
    });

    test('going to a match in a collapsed nested detail expands it and activates the match', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            rowData: [
                {
                    a1: 'level 1 - 1',
                    children: [{ a2: 'level 2 - 1', children: [{ a3: 'level 3 - 1' }, { a3: 'level 3 - 2' }] }],
                },
                {
                    a1: 'level 1 - 2',
                    children: [{ a2: 'level 2 - 2', children: [{ a3: 'level 3 - 3' }] }],
                },
            ],
            columnDefs: [{ field: 'a1', cellRenderer: 'agGroupCellRenderer' }],
            masterDetail: true,
            getRowId: ({ data }) => data.a1,
            findOptions: { searchDetail: true },
            detailCellRendererParams: {
                detailGridOptions: {
                    columnDefs: [{ field: 'a2', cellRenderer: 'agGroupCellRenderer' }],
                    masterDetail: true,
                    getRowId: ({ data }) => data.a2,
                    findOptions: { searchDetail: true },
                    detailCellRendererParams: {
                        detailGridOptions: {
                            columnDefs: [{ field: 'a3' }],
                            getRowId: ({ data }) => data.a3,
                        },
                        getDetailRowData,
                        getFindMatches,
                    } as IDetailCellRendererParams,
                },
                getDetailRowData,
                getFindMatches,
            } as IDetailCellRendererParams,
        });
        api.getDisplayedRowAtIndex(0)!.setExpanded(true);
        await waitFor(() => expect(api.getDetailGridInfo('detail_level 1 - 1')?.api).toBeDefined());
        const level2Api = api.getDetailGridInfo('detail_level 1 - 1')!.api!;

        api.setGridOption('findSearchValue', 'level 3 - 1');
        await waitFor(() => expect(api.findGetTotalMatches()).toBe(1));

        api.findNext();

        await waitFor(() => expect(level2Api.getDetailGridInfo('detail_level 2 - 1')?.api).toBeDefined());
        const level3Api = level2Api.getDetailGridInfo('detail_level 2 - 1')!.api!;
        await waitFor(() => expect(level3Api.findGetActiveMatch()?.node.data.a3).toBe('level 3 - 1'));
    });
});
