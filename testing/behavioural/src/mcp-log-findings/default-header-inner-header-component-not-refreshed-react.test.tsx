import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { ColGroupDef, GridApi, IHeaderGroupParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

/** The display name and suffix of each render, so a refresh shows as a render with the params it gave. */
let renderedWith: string[] = [];

class ReactInnerHeaderGroup extends React.Component<IHeaderGroupParams & { suffix?: string }> {
    public override render(): React.ReactNode {
        const { displayName, suffix } = this.props;
        renderedWith.push(displayName + (suffix ?? ''));
        return <span className="test-react-inner">{displayName}</span>;
    }
}

describe('React inner header group component across a header name change', () => {
    afterEach(() => cleanup());

    test('a React class inner header group component is rendered again in place with its params', async () => {
        renderedWith = [];
        const apiRef: { current?: GridApi } = {};
        const columnDefs: ColGroupDef[] = [
            {
                groupId: 'g',
                headerName: 'Name',
                headerGroupComponentParams: {
                    innerHeaderGroupComponent: ReactInnerHeaderGroup,
                    innerHeaderGroupComponentParams: { suffix: '!' },
                },
                children: [{ field: 'a' }],
            },
        ];
        const view = render(
            <React.StrictMode>
                <AgGridReact
                    rowData={[{ a: 1 }]}
                    columnDefs={columnDefs}
                    modules={[ClientSideRowModelModule, ColumnApiModule]}
                    onGridReady={(e) => (apiRef.current = e.api)}
                />
            </React.StrictMode>
        );
        const inner = () => view.container.querySelector('.ag-header-group-cell .test-react-inner');
        await waitFor(() => expect(inner()?.textContent).toBe('Name'));
        const before = inner();
        const rendersBefore = renderedWith.length;

        await act(async () => {
            apiRef.current!.applyColumnState({ state: [{ colId: 'a', headerName: 'Renamed' }] });
        });

        await waitFor(() => expect(renderedWith.length).toBeGreaterThan(rendersBefore));
        // every render, the first included, shows the group's own name with the suffix its params give
        expect(renderedWith).toEqual(Array.from({ length: renderedWith.length }, () => 'Name!'));
        expect({ kept: inner() === before, text: inner()?.textContent }).toEqual({ kept: true, text: 'Name' });
    });

    test('a column definition update renaming a group renders its React inner header group component again in place', async () => {
        renderedWith = [];
        const groupDefs = (headerName: string): ColGroupDef[] => [
            {
                groupId: 'g',
                headerName,
                headerGroupComponentParams: { innerHeaderGroupComponent: ReactInnerHeaderGroup },
                children: [{ field: 'a' }],
            },
        ];
        const grid = (headerName: string) => (
            <React.StrictMode>
                <AgGridReact
                    rowData={[{ a: 1 }]}
                    columnDefs={groupDefs(headerName)}
                    modules={[ClientSideRowModelModule, ColumnApiModule]}
                />
            </React.StrictMode>
        );
        const view = render(grid('Name'));
        const groupCell = () => view.container.querySelector('.ag-header-group-cell');
        await waitFor(() => expect(groupCell()?.textContent).toContain('Name'));
        const before = groupCell();
        const innerBefore = before?.querySelector('.test-react-inner');

        view.rerender(grid('Renamed'));

        await waitFor(() => expect(renderedWith.at(-1)).toBe('Renamed'));
        expect({
            cellKept: groupCell() === before,
            innerKept: groupCell()?.querySelector('.test-react-inner') === innerBefore,
            text: groupCell()?.querySelector('.test-react-inner')?.textContent,
        }).toEqual({ cellKept: true, innerKept: true, text: 'Renamed' });
    });
});
