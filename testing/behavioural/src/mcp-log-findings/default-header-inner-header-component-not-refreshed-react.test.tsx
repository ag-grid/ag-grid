import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';

import type { ColDef, ColGroupDef, GridApi, IHeaderGroupParams, IHeaderParams } from 'ag-grid-community';
import { ClientSideRowModelModule, ColumnApiModule, TooltipModule } from 'ag-grid-community';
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

const ReactFirstInnerHeader = (props: IHeaderParams) => <span className="test-react-first">{props.displayName}</span>;
const ReactSecondInnerHeader = (props: IHeaderParams) => <span className="test-react-second">{props.displayName}</span>;

describe('React inner header component across a column definition update', () => {
    afterEach(() => cleanup());

    test('swapping the React inner header component shows the new one', async () => {
        const colDefs = (innerHeaderComponent: unknown): ColDef[] => [
            { field: 'a', headerName: 'Name', headerComponentParams: { innerHeaderComponent } },
        ];
        const grid = (innerHeaderComponent: unknown) => (
            <React.StrictMode>
                <AgGridReact
                    rowData={[{ a: 1 }]}
                    columnDefs={colDefs(innerHeaderComponent)}
                    modules={[ClientSideRowModelModule]}
                />
            </React.StrictMode>
        );
        const view = render(grid(ReactFirstInnerHeader));
        const header = () => view.container.querySelector('.ag-header-cell[col-id="a"]');
        await waitFor(() => expect(header()?.querySelector('.test-react-first')?.textContent).toBe('Name'));

        view.rerender(grid(ReactSecondInnerHeader));

        await waitFor(() =>
            expect({
                first: header()?.querySelectorAll('.test-react-first').length,
                second: header()?.querySelector('.test-react-second')?.textContent,
            }).toEqual({ first: 0, second: 'Name' })
        );
    });
});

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

const ReactTooltipInnerHeader = (props: IHeaderParams | IHeaderGroupParams) => {
    const { setTooltip } = props;
    React.useEffect(() => setTooltip('From inner header', () => true), [setTooltip]);
    return <span className="test-react-tooltip">{props.displayName}</span>;
};

describe('React inner header component tooltips', () => {
    afterEach(() => cleanup());

    test.each([false, true])(
        'removing a React inner header component that set a tooltip shows the header tooltip again (group=%s)',
        async (group) => {
            let inner: unknown = ReactTooltipInnerHeader;
            const headerTooltip = 'From column definition';
            const apiRef: { current?: GridApi } = {};
            const columnDefs: (ColDef | ColGroupDef)[] = group
                ? [
                      {
                          groupId: 'g',
                          headerName: 'Name',
                          headerTooltip,
                          headerGroupComponentParams: () => ({ innerHeaderGroupComponent: inner }),
                          children: [{ field: 'a' }],
                      },
                  ]
                : [
                      {
                          field: 'a',
                          headerName: 'Name',
                          headerTooltip,
                          headerComponentParams: () => ({ innerHeaderComponent: inner }),
                      },
                  ];
            const view = render(
                <React.StrictMode>
                    <AgGridReact
                        rowData={[{ a: 1 }]}
                        columnDefs={columnDefs}
                        enableBrowserTooltips
                        modules={[ClientSideRowModelModule, ColumnApiModule, TooltipModule]}
                        onGridReady={(e) => (apiRef.current = e.api)}
                    />
                </React.StrictMode>
            );
            const header = () =>
                view.container.querySelector<HTMLElement>(group ? '.ag-header-group-cell' : '.ag-header-cell')!;
            // hovering sets the title, so it is read once the header settles rather than polled
            const title = () => {
                fireEvent.mouseEnter(header());
                const value = header().getAttribute('title');
                fireEvent.mouseLeave(header());
                return value;
            };
            const inners = () => header()?.querySelectorAll('.test-react-tooltip').length ?? 0;
            await waitFor(() => expect(inners()).toBe(1));
            expect(title()).toBe('From inner header');

            inner = undefined;
            await act(async () => {
                apiRef.current!.applyColumnState({ state: [{ colId: 'a', headerName: 'Renamed' }] });
            });

            await waitFor(() => expect(inners()).toBe(0));
            expect(title()).toBe(headerTooltip);
        }
    );
});
