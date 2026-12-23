import { act, cleanup, render, waitFor } from '@testing-library/react';
import { asyncSetTimeout } from 'ag-test-utils';
import React, { PureComponent, memo } from 'react';

import type { GridApi, GridReadyEvent, ICellRendererParams } from 'ag-grid-community';
import { ClientSideRowModelApiModule, ClientSideRowModelModule, ModuleRegistry } from 'ag-grid-community';
import { RowGroupingModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

interface Row {
    id: string;
    country: string;
}

const ROW_DATA: Row[] = [
    { id: '1', country: 'US' },
    { id: '2', country: 'US' },
];

const CountRenderer = ({ value, node }: ICellRendererParams) => <b>{`${value} - ${node.allChildrenCount} items`}</b>;
const MemoCountRenderer = memo(CountRenderer);
class PureCountRenderer extends PureComponent<ICellRendererParams> {
    public override render() {
        return CountRenderer(this.props);
    }
}

describe('React: group row innerRenderer follows allChildrenCount', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule, ClientSideRowModelApiModule, RowGroupingModule]);
    });

    afterEach(async () => {
        await act(async () => {
            await asyncSetTimeout(0);
            cleanup();
        });
    });

    test.each([
        { name: 'function', innerRenderer: CountRenderer },
        { name: 'memo()', innerRenderer: MemoCountRenderer },
        { name: 'PureComponent', innerRenderer: PureCountRenderer },
    ])('adding leaves updates a $name component when suppressCount is set', async ({ innerRenderer }) => {
        const groupRowRendererParams = { innerRenderer, suppressCount: true };
        let api!: GridApi<Row>;
        const { container } = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact<Row>
                    rowData={ROW_DATA}
                    columnDefs={[{ field: 'country', rowGroup: true, hide: true }, { field: 'id' }]}
                    groupDisplayType="groupRows"
                    groupRowRendererParams={groupRowRendererParams}
                    getRowId={({ data }) => data.id}
                    onGridReady={(event: GridReadyEvent<Row>) => {
                        api = event.api;
                    }}
                />
            </div>
        );
        const text = () => container.querySelector('.ag-group-value')?.textContent;
        await waitFor(() => expect(text()).toBe('US - 2 items'));

        for (const count of [3, 4]) {
            await act(async () => {
                api.applyTransaction({ add: [{ id: String(count), country: 'US' }] });
            });
            await waitFor(() => expect(text()).toBe(`US - ${count} items`));
        }
    });
});
