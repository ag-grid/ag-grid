import { fireEvent, getByTestId, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    asyncSetTimeout,
    getRegisteredTooltipSources,
    getVisibleTooltips as getTooltips,
    mockGridLayout,
} from 'ag-test-utils';
import React, { forwardRef, useEffect, useImperativeHandle } from 'react';

import {
    AllCommunityModule,
    ModuleRegistry,
    agTestIdFor,
    enableDevValidations,
    setupAgTestIds,
} from 'ag-grid-community';
import type { CellRendererSelectorResult, ColDef, ColGroupDef, GridApi } from 'ag-grid-community';
import { FindModule, FormulaModule, RowGroupingModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';
import type {
    CustomCellRendererProps,
    CustomHeaderGroupProps,
    CustomHeaderProps,
    CustomTooltipProps,
} from 'ag-grid-react';

import { allowLegacyTooltipProperties, resetLegacyTooltipProperties } from './legacyTooltipTestUtils';
import {
    FITTING_VALUE_CASES,
    SHOW_MODE_CASES,
    SHOW_MODE_COLUMN_DEFS,
    SHOW_MODE_DEFAULT_COL_DEF,
    TRUNCATED_NAME,
    checkShowModeTooltip,
    getCellTextElement,
    measureByText,
    setTruncated,
} from './showModeTooltipTestUtils';

describe('Tooltips (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([AllCommunityModule, RowGroupingModule, FormulaModule]);
        setupAgTestIds();
    });
    beforeEach(() => enableDevValidations({ throwOn: ALL_SEVERITIES }));
    afterEach(() => {
        cleanup();
        resetLegacyTooltipProperties();
        vi.restoreAllMocks();
    });

    const hasTooltipText = (text: string) => getTooltips().some((tooltip) => tooltip.textContent?.includes(text));

    const TooltipRenderer = (props: CustomCellRendererProps) => {
        useEffect(() => {
            props.setTooltip('Cell renderer tooltip', () => true);
        }, []);
        return <span>{String(props.value)}</span>;
    };
    const PlainRenderer = (props: CustomCellRendererProps) => <span>{String(props.value)}</span>;
    const RendererTipRenderer = (props: CustomCellRendererProps) => {
        useEffect(() => {
            props.setTooltip('Renderer tip', () => true);
        }, []);
        return <span>{String(props.value)}</span>;
    };
    const getTooltipTexts = () => getTooltips().map((tooltip) => tooltip.textContent);

    test('a cell shows its tooltip on its first hover after StrictMode mounts it, and again after a remount', async () => {
        for (let mount = 0; mount < 2; mount++) {
            const rendered = render(
                <React.StrictMode>
                    <AgGridReact
                        columnDefs={[{ field: 'value', tooltip: true }]}
                        rowData={[{ value: 'Lazy' }]}
                        tooltipShowDelay={0}
                    />
                </React.StrictMode>
            );
            const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('0', 'value')));
            await userEvent.hover(cell);
            await waitFor(() => expect({ mount, shown: hasTooltipText('Lazy') }).toEqual({ mount, shown: true }));
            rendered.unmount();
            await waitFor(() => expect(getTooltips()).toEqual([]));
        }
    });

    test.each([false, true])(
        'a header remounted by StrictMode keeps its native tooltip current as its column changes (group=%s)',
        async (group) => {
            const columnDefs = (headerTooltip: string): (ColDef | ColGroupDef)[] =>
                group
                    ? [{ groupId: 'group', headerName: 'Group', headerTooltip, children: [{ field: 'value' }] }]
                    : [{ field: 'value', headerTooltip }];
            let api!: GridApi;
            const rendered = render(
                <React.StrictMode>
                    <AgGridReact
                        columnDefs={columnDefs('Before')}
                        rowData={[{ value: 1 }]}
                        enableBrowserTooltips
                        onGridReady={(event) => (api = event.api)}
                    />
                </React.StrictMode>
            );
            const getHeader = () =>
                group
                    ? rendered.container.querySelector('.ag-header-group-cell-with-group')
                    : getByTestId(rendered.container, agTestIdFor.headerCell('value'));
            await waitFor(() => expect(getHeader()).toHaveAttribute('title', 'Before'));
            await act(async () => api.setGridOption('columnDefs', columnDefs('After')));
            await waitFor(() => expect(getHeader()).toHaveAttribute('title', 'After'));
        }
    );

    test('a header hovered after its column is hidden, before React removes it, shows no tooltip and keeps no source', async () => {
        let api!: GridApi;
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[
                        { field: 'a', headerTooltip: 'Tip A' },
                        { field: 'b', headerTooltip: 'Tip B' },
                    ]}
                    rowData={[{ a: 1, b: 2 }]}
                    tooltipShowDelay={0}
                    onGridReady={(event) => (api = event.api)}
                />
            </React.StrictMode>
        );
        const header = await waitFor(() => getByTestId(rendered.container, agTestIdFor.headerCell('a')));

        // the column's header ctrl is destroyed at once; its element stays until React's next commit
        api.setColumnsVisible(['a'], false);
        const stillAttached = header.isConnected;
        header.dispatchEvent(new MouseEvent('mouseenter'));
        await act(async () => {
            await asyncSetTimeout(0);
        });
        const shownOnA = getTooltipTexts();
        const sourcesOnA = getRegisteredTooltipSources([header]);

        // positive control: the same hover on a live header shows its tooltip
        getByTestId(rendered.container, agTestIdFor.headerCell('b')).dispatchEvent(new MouseEvent('mouseenter'));
        await waitFor(() => expect(getTooltipTexts()).toEqual(['Tip B']));

        expect({ stillAttached, shownOnA, sourcesOnA }).toEqual({ stillAttached: true, shownOnA: [], sourcesOnA: [] });
    });

    test('a refresh that changes nothing leaves the tooltip of a React cell open', async () => {
        let api!: GridApi;
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'value', tooltip: true, cellRenderer: PlainRenderer }]}
                    rowData={[{ value: 'Plain' }]}
                    tooltipShowDelay={0}
                    onGridReady={(event) => (api = event.api)}
                />
            </React.StrictMode>
        );
        await userEvent.hover(await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('0', 'value'))));
        await waitFor(() => expect(getTooltipTexts()).toEqual(['Plain']));
        const [tooltip] = getTooltips();

        await act(async () => api.refreshCells({ force: true }));
        expect(getTooltips().map((element) => element === tooltip)).toEqual([true]);
        await act(async () => api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Changed'));
        await waitFor(() => expect(getTooltips()).toEqual([]));
    });

    test('a renderer setting its tooltip as it is first hovered shows it on that hover', async () => {
        const HoverRenderer = (props: CustomCellRendererProps) => (
            <span data-testid="hovered" onMouseEnter={() => props.setTooltip('Set on hover', () => true)}>
                {String(props.value)}
            </span>
        );
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'value', cellRenderer: HoverRenderer }]}
                    rowData={[{ value: 'Plain' }]}
                    tooltipShowDelay={50}
                />
            </React.StrictMode>
        );
        await userEvent.hover(await waitFor(() => getByTestId(rendered.container, 'hovered')));
        await waitFor(() => expect(getTooltipTexts()).toEqual(['Set on hover']));
    });

    test('a sorted header shows its column and sort tooltips at first hover after StrictMode mounts it', async () => {
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'value', headerTooltip: 'Value header', sort: 'asc' }]}
                    rowData={[{ value: 1 }]}
                    enableControlTooltips
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                />
            </React.StrictMode>
        );
        const header = await waitFor(() => getByTestId(rendered.container, agTestIdFor.headerCell('value')));
        await userEvent.hover(header);
        await waitFor(() => expect(getTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Value header']));
        const icon = header.querySelector<HTMLElement>('.ag-sort-ascending-icon')!;
        await userEvent.hover(icon);
        await waitFor(() => expect(getTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Sorted ascending']));
    });

    test('an expanded group header shows its group and collapse tooltips at first hover after StrictMode mounts it', async () => {
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[
                        {
                            groupId: 'details',
                            headerName: 'Details',
                            headerTooltip: 'Details header',
                            openByDefault: true,
                            children: [{ field: 'name' }, { field: 'value', columnGroupShow: 'open' }],
                        },
                    ]}
                    rowData={[{ name: 'One', value: 1 }]}
                    enableControlTooltips
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                />
            </React.StrictMode>
        );
        const group = await waitFor(() => {
            const element = rendered.container.querySelector<HTMLElement>('.ag-header-group-cell-with-group');
            expect(element).not.toBeNull();
            return element!;
        });
        await userEvent.hover(group);
        await waitFor(() => expect(getTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Details header']));
        const toggle = group.querySelector<HTMLElement>('.ag-header-expand-icon-expanded')!;
        await userEvent.hover(toggle);
        await waitFor(() =>
            expect(getTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Collapse column group'])
        );
    });

    test('a select-all checkbox shows its tooltip on its first focus after StrictMode mounts it', async () => {
        const matches = HTMLElement.prototype.matches;
        vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector) {
            return selector === ':focus-visible' ? document.activeElement === this : matches.call(this, selector);
        });
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'value' }]}
                    rowData={[{ value: 1 }]}
                    rowSelection={{ mode: 'multiRow' }}
                    selectionColumnDef={{ headerTooltip: 'Selection header' }}
                    enableControlTooltips
                    tooltipTrigger="hoverOrFocus"
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                />
            </React.StrictMode>
        );
        const input = await waitFor(() => {
            const element = rendered.container.querySelector<HTMLInputElement>('.ag-header-select-all input');
            expect(element).not.toBeNull();
            return element!;
        });
        act(() => input.focus());
        expect(input).toHaveFocus();
        await waitFor(() => expect(getTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Select all rows']));
    });

    test("a cell renderer's setTooltip shows at the cell's first hover after StrictMode mounts it", async () => {
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'value', cellRenderer: TooltipRenderer }]}
                    rowData={[{ value: 'Lazy' }]}
                    tooltipShowDelay={0}
                />
            </React.StrictMode>
        );
        const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('0', 'value')));
        await waitFor(() => expect(cell).toHaveTextContent('Lazy'));
        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Cell renderer tooltip')).toBe(true));
    });

    test.each([false, true])('refreshes hovered native titles after React renders (group=%s)', async (group) => {
        let api: GridApi;
        const columnDefs: ColDef[] = [{ field: 'value', cellRenderer: group ? 'agGroupCellRenderer' : undefined }];
        const createGrid = () =>
            render(
                <React.StrictMode>
                    <AgGridReact
                        columnDefs={columnDefs}
                        rowData={[{ value: 'Short' }]}
                        enableBrowserTooltips
                        tooltipShowMode="auto"
                        onGridReady={(event) => (api = event.api)}
                    />
                </React.StrictMode>
            );

        for (let mount = 0; mount < 2; mount++) {
            const rendered = createGrid();
            const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('0', 'value')));
            // Group renderers replace their text element when refreshed.
            const measure = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
                this: HTMLElement
            ) {
                return this.textContent!.length * 10;
            });
            vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
            vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(20);
            vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(20);
            fireEvent.mouseEnter(cell);
            expect(cell).toHaveAttribute('title', '');

            for (const value of ['Long displayed value which does not fit', 'Short']) {
                await act(async () => {
                    api.getDisplayedRowAtIndex(0)!.setDataValue('value', value);
                });
                await waitFor(() => {
                    expect(cell).toHaveTextContent(value);
                    expect(cell).toHaveAttribute('title', value === 'Short' ? '' : value);
                });
            }
            fireEvent.mouseLeave(cell);
            measure.mockClear();
            await act(async () => {
                api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'Another long displayed value');
            });
            await waitFor(() => expect(cell).toHaveTextContent('Another long displayed value'));
            expect(measure).not.toHaveBeenCalled();
            expect(cell).toHaveAttribute('title', '');
            fireEvent.mouseEnter(cell);
            expect(cell).toHaveAttribute('title', 'Another long displayed value');
            await act(async () => rendered.unmount());
            expect(cell).not.toHaveAttribute('title');
            vi.restoreAllMocks();
        }
    });

    test('whenTruncated checks the current React renderer and group inner renderer on hover', async () => {
        const measure = vi.fn<() => boolean | undefined>();
        const Renderer = ({ value, setTooltipTruncationCheck }: CustomCellRendererProps) => {
            useEffect(() => setTooltipTruncationCheck(measure), []);
            return <span>{value}</span>;
        };
        const row = { name: 'Alice', group: 'Australia' };
        const { container } = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[
                        { field: 'name', cellRenderer: Renderer },
                        {
                            field: 'group',
                            cellRenderer: 'agGroupCellRenderer',
                            cellRendererParams: { innerRenderer: Renderer },
                        },
                    ]}
                    defaultColDef={{ tooltip: true }}
                    rowData={[row]}
                    enableBrowserTooltips
                    tooltipShowMode="whenTruncated"
                />
            </React.StrictMode>
        );

        const group = await waitFor(() => getByTestId(container, agTestIdFor.cell('0', 'group')));
        await waitFor(() => expect(group).toHaveTextContent(row.group));
        expect(measure).not.toHaveBeenCalled();
        for (const field of ['name', 'group'] as const) {
            const cell = getByTestId(container, agTestIdFor.cell('0', field));
            for (const truncated of [false, true, undefined]) {
                measure.mockReturnValue(truncated);
                fireEvent.mouseEnter(cell);
                expect(cell).toHaveAttribute('title', truncated === false ? '' : row[field]);
                fireEvent.mouseLeave(cell);
            }
        }
    });

    describe('truncation checks of replaced renderers', () => {
        const checkTitle = (cell: HTMLElement, expected: string) => {
            fireEvent.mouseEnter(cell);
            expect(cell).toHaveAttribute('title', expected);
            fireEvent.mouseLeave(cell);
        };

        test('removing a JS renderer keeps the check of the React renderer that replaced it', async () => {
            class JsRenderer {
                private readonly eGui = document.createElement('span');
                public init(params: CustomCellRendererProps): void {
                    this.eGui.textContent = params.value;
                    params.setTooltipTruncationCheck(() => false);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }
            // an unmeasured tooltip shows, so only a surviving `false` hides it
            let api!: GridApi;
            const measure = vi.fn(() => false);
            const ReactRenderer = ({ value, setTooltipTruncationCheck }: CustomCellRendererProps) => {
                useEffect(() => setTooltipTruncationCheck(measure), []);
                return <b>{value}</b>;
            };
            const { container } = render(
                <AgGridReact
                    columnDefs={[
                        {
                            field: 'value',
                            tooltip: true,
                            cellRendererSelector: ({ value }) => ({
                                component: value === 'old' ? JsRenderer : ReactRenderer,
                            }),
                        },
                    ]}
                    rowData={[{ value: 'old' }]}
                    enableBrowserTooltips
                    tooltipShowMode="whenTruncated"
                    onGridReady={(event) => (api = event.api)}
                />
            );
            const cell = await waitFor(() => getByTestId(container, agTestIdFor.cell('0', 'value')));
            await waitFor(() => expect(cell).toHaveTextContent('old'));
            await act(async () => {
                api.getDisplayedRowAtIndex(0)!.setDataValue('value', 'new');
            });
            await waitFor(() => expect(cell.querySelector('b')).toHaveTextContent('new'));
            checkTitle(cell, '');
            expect(measure).toHaveBeenCalled();
        });

        test('a deferred renderer does not keep the check of its loading renderer', async () => {
            const registerLoading = vi.fn();
            const LoadingRenderer = ({ setTooltipTruncationCheck }: CustomCellRendererProps) => {
                useEffect(() => {
                    registerLoading();
                    setTooltipTruncationCheck(() => false);
                }, []);
                return <i>Loading</i>;
            };
            const DeferredRenderer = ({ value }: CustomCellRendererProps) => <b>{value}</b>;
            const { container } = render(
                <React.StrictMode>
                    <AgGridReact
                        columnDefs={[
                            {
                                field: 'value',
                                tooltip: true,
                                cellRenderer: DeferredRenderer,
                                cellRendererParams: { deferRender: true },
                                loadingCellRenderer: LoadingRenderer,
                            },
                        ]}
                        rowData={[{ value: 'Deferred' }]}
                        enableBrowserTooltips
                        tooltipShowMode="whenTruncated"
                    />
                </React.StrictMode>
            );
            const cell = await waitFor(() => getByTestId(container, agTestIdFor.cell('0', 'value')));
            await waitFor(() => expect(cell.querySelector('b')).toHaveTextContent('Deferred'));
            expect(registerLoading).toHaveBeenCalled();
            checkTitle(cell, 'Deferred');
        });
    });

    test('whenTruncated measures the default label of a React group cell', async () => {
        const { container } = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'country', tooltip: true, cellRenderer: 'agGroupCellRenderer' }]}
                    rowData={[{ country: 'Australia' }]}
                    enableBrowserTooltips
                    tooltipShowMode="whenTruncated"
                />
            </React.StrictMode>
        );
        const cell = await waitFor(() => getByTestId(container, agTestIdFor.cell('0', 'country')));
        await waitFor(() => expect(cell).toHaveTextContent('Australia'));
        for (const truncated of [false, true]) {
            setTruncated(cell.querySelector<HTMLElement>('.ag-group-value')!, truncated);
            fireEvent.mouseEnter(cell);
            expect(cell).toHaveAttribute('title', truncated ? 'Australia' : '');
            fireEvent.mouseLeave(cell);
        }
    });

    test.each(['singleColumn', 'groupRows'] as const)(
        'native group titles measure the current Find highlight after StrictMode renders (%s)',
        async (groupDisplayType) => {
            let api!: GridApi;
            const { container } = render(
                <React.StrictMode>
                    <AgGridReact
                        modules={[FindModule]}
                        columnDefs={[{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }]}
                        rowData={[{ country: 'Australia', athlete: 'Alice' }]}
                        groupDisplayType={groupDisplayType}
                        findSearchValue="Aus"
                        enableBrowserTooltips
                        tooltipShowMode="auto"
                        onGridReady={(event) => (api = event.api)}
                    />
                </React.StrictMode>
            );

            const checkTitle = async (match: string, truncated: boolean) => {
                await waitFor(() => expect(container.querySelector('.ag-find-match')).toHaveTextContent(match));
                const label = container.querySelector<HTMLElement>('.ag-group-value')!;
                const source = label.closest<HTMLElement>(
                    groupDisplayType === 'groupRows' ? '.ag-full-width-row' : '.ag-cell'
                )!;
                setTruncated(label, false);
                setTruncated(label.querySelector<HTMLElement>('.ag-find-cell')!, truncated);
                fireEvent.mouseEnter(source);
                expect(source).toHaveAttribute('title', truncated ? 'Australia' : '');
                fireEvent.mouseLeave(source);
            };

            await checkTitle('Aus', true);
            await act(async () => api.setGridOption('findSearchValue', 'lia'));
            await checkTitle('lia', false);
            await checkTitle('lia', true);
        }
    );

    test("a custom header's setTooltip reads shouldDisplay at each hover after StrictMode mounts it, and a later setTooltip replaces it", async () => {
        let display = false;
        let setTooltip: CustomHeaderProps['setTooltip'] | undefined;
        let effectRuns = 0;
        const Header = (props: CustomHeaderProps) => {
            useEffect(() => {
                effectRuns++;
                setTooltip = props.setTooltip;
                props.setTooltip('First tip', () => display);
            }, []);
            return <span>{props.displayName}</span>;
        };
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[{ field: 'value', headerComponent: Header }, { field: 'other' }]}
                    rowData={[{ value: 1, other: 2 }]}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                />
            </React.StrictMode>
        );
        const header = await waitFor(() => getByTestId(rendered.container, agTestIdFor.headerCell('value')));
        const other = getByTestId(rendered.container, agTestIdFor.headerCell('other'));
        await waitFor(() => expect(effectRuns).toBe(2));
        await userEvent.hover(header);
        await act(async () => {
            // A sample after the zero-delay show timer; the hover below with display on is its positive control.
            await asyncSetTimeout(0);
        });
        expect(getTooltipTexts()).toEqual([]);
        await userEvent.hover(other);
        display = true;
        await userEvent.hover(header);
        await waitFor(() => expect(getTooltipTexts()).toEqual(['First tip']));
        await userEvent.hover(other);
        await waitFor(() => expect(getTooltipTexts()).toEqual([]));
        await act(async () => setTooltip!('Second tip', () => true));
        await userEvent.hover(header);
        await waitFor(() => expect(getTooltipTexts()).toEqual(['Second tip']));
    });

    test.each(['column', 'group'] as const)(
        "a %s header component remounted by pinning, whose new instance sets no tooltip, shows the column tooltip and not its predecessor's",
        async (kind) => {
            let api: GridApi | undefined;
            let mounts = 0;
            const Header = (props: { setTooltip: (value: string) => void; pinned: boolean }) => {
                useEffect(() => {
                    mounts++;
                    if (!props.pinned) {
                        props.setTooltip('Centre tip');
                    }
                }, []);
                return <span>Header</span>;
            };
            const ColumnHeader = (props: CustomHeaderProps) => (
                <Header setTooltip={props.setTooltip} pinned={props.column.isPinned()} />
            );
            const GroupHeader = (props: CustomHeaderGroupProps) => (
                <Header setTooltip={props.setTooltip} pinned={!!props.columnGroup.getPinned()} />
            );
            const columnDefs: (ColDef | ColGroupDef)[] =
                kind === 'column'
                    ? [{ field: 'value', headerTooltip: 'Plain', headerComponent: ColumnHeader }, { field: 'other' }]
                    : [
                          {
                              groupId: 'g',
                              headerTooltip: 'Plain',
                              headerGroupComponent: GroupHeader,
                              children: [{ field: 'value' }],
                          },
                          { field: 'other' },
                      ];
            const rendered = render(
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={[{ value: 1, other: 2 }]}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={(event) => (api = event.api)}
                />
            );
            const header = () =>
                rendered.container.querySelector<HTMLElement>(
                    kind === 'column' ? '.ag-header-cell[col-id="value"]' : '.ag-header-group-cell[col-id^="g"]'
                )!;
            const other = await waitFor(() => getByTestId(rendered.container, agTestIdFor.headerCell('other')));
            await waitFor(() => expect(mounts).toBe(1));
            await userEvent.hover(header());
            await waitFor(() => expect(getTooltipTexts()).toEqual(['Centre tip']));
            await userEvent.hover(other);
            await waitFor(() => expect(getTooltipTexts()).toEqual([]));

            await act(async () => api!.setColumnsPinned(['value'], 'left'));
            await waitFor(() => expect(mounts).toBe(2));
            await userEvent.hover(header());
            await waitFor(() => expect(getTooltipTexts()).toEqual(['Plain']));
        }
    );

    test('browser tooltips set the title of a tooltip getter cell and of a renderer setTooltip cell after StrictMode mounts them', async () => {
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[
                        { field: 'value', tooltip: () => 'Getter tip' },
                        { field: 'rendered', cellRenderer: RendererTipRenderer },
                    ]}
                    rowData={[{ value: 1, rendered: 2 }]}
                    enableBrowserTooltips
                />
            </React.StrictMode>
        );
        const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('0', 'value')));
        const rendererCell = getByTestId(rendered.container, agTestIdFor.cell('0', 'rendered'));
        await waitFor(() =>
            expect({ value: cell.getAttribute('title'), rendered: rendererCell.getAttribute('title') }).toEqual({
                value: 'Getter tip',
                rendered: 'Renderer tip',
            })
        );
    });

    test('a whenTruncated header tooltip after StrictMode mounts it shows only for the header whose text is truncated at hover', async () => {
        vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.textContent!.length * 10;
        });
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(20);
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(20);
        const rendered = render(
            <React.StrictMode>
                <AgGridReact
                    columnDefs={[
                        { field: 'a', headerName: 'A long header name that does not fit', headerTooltip: 'Long tip' },
                        { field: 'b', headerName: 'Short', headerTooltip: 'Short tip' },
                    ]}
                    rowData={[{ a: 1, b: 2 }]}
                    tooltipShowMode="whenTruncated"
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                />
            </React.StrictMode>
        );
        const longHeader = await waitFor(() => getByTestId(rendered.container, agTestIdFor.headerCell('a')));
        const shortHeader = getByTestId(rendered.container, agTestIdFor.headerCell('b'));
        await userEvent.hover(shortHeader);
        await act(async () => {
            // A sample after the zero-delay show timer; the truncated header below is its positive control.
            await asyncSetTimeout(0);
        });
        expect(getTooltipTexts()).toEqual([]);
        await userEvent.hover(longHeader);
        await waitFor(() => expect(getTooltipTexts()).toEqual(['Long tip']));
    });

    test('renders a structured tooltip payload for a numeric column', async () => {
        type RowData = { amount: number };
        type Context = { prefix: string };
        type Payload = { label: string };
        const Tooltip = (props: CustomTooltipProps<RowData, number, Context, Payload>) => {
            expectTypeOf(props.value).toEqualTypeOf<Payload | null | undefined>();
            expectTypeOf<CustomTooltipProps<RowData, number, Context>['value']>().toEqualTypeOf<
                number | null | undefined
            >();
            return (
                <span>
                    {props.context.prefix}
                    {props.value?.label}
                </span>
            );
        };
        const columnDefs: ColDef<RowData, number>[] = [
            {
                field: 'amount',
                tooltip: ({ value }) => ({ label: `$${value}.00` }),
                tooltipComponent: Tooltip,
            },
        ];
        const rendered = render(
            <AgGridReact<RowData>
                columnDefs={columnDefs}
                rowData={[{ amount: 7 }]}
                context={{ prefix: 'Amount: ' }}
                tooltipShowDelay={0}
            />
        );
        const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('0', 'amount')));
        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Amount: $7.00')).toBe(true));
    });

    test('AG-17663 destroys cell renderer tooltip when cellRendererSelector swaps the renderer (React)', async () => {
        let api: GridApi | undefined;
        const columnDefs: ColDef[] = [
            {
                field: 'A',
                valueGetter: (params) => (params.data?.showDetail ? 'detail' : 'plain'),
                tooltip: 'ColDef tooltip',
                cellRendererSelector: (params): CellRendererSelectorResult =>
                    params.data?.showDetail ? { component: TooltipRenderer } : { component: PlainRenderer },
            },
        ];

        const rendered = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={[{ id: 'r1', showDetail: true }]}
                    getRowId={(params) => String(params.data.id)}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={(params) => {
                        api = params.api;
                    }}
                />
            </div>
        );

        const gridDiv = rendered.container;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Cell renderer tooltip')).toBe(true));

        await userEvent.unhover(cell);
        await waitFor(() => expect(getTooltips().length).toBe(0));

        act(() => {
            api!.setGridOption('rowData', [{ id: 'r1', showDetail: false }]);
        });
        await waitFor(() => expect(getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))).toHaveTextContent('plain'));

        await userEvent.hover(cell);
        // the ColDef tooltip can only render once the show delay has fired, so it proves the window elapsed
        await waitFor(() => expect(hasTooltipText('ColDef tooltip')).toBe(true));

        expect(hasTooltipText('Cell renderer tooltip')).toBe(false);
        expect(getTooltips().length).toBeLessThanOrEqual(1);
        expect(getTooltips()[0]).toHaveTextContent('ColDef tooltip');
    });

    test('AG-17663 destroys cell renderer tooltip when the selector swaps to no renderer (React)', async () => {
        let api: GridApi | undefined;
        const columnDefs: ColDef[] = [
            {
                field: 'A',
                valueGetter: (params) => (params.data?.showDetail ? 'detail' : 'plain'),
                tooltip: 'ColDef tooltip',
                cellRendererSelector: (params): CellRendererSelectorResult | undefined =>
                    params.data?.showDetail ? { component: TooltipRenderer } : undefined,
            },
        ];

        const rendered = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={[{ id: 'r1', showDetail: true }]}
                    getRowId={(params) => String(params.data.id)}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={(params) => {
                        api = params.api;
                    }}
                />
            </div>
        );

        const gridDiv = rendered.container;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Cell renderer tooltip')).toBe(true));

        await userEvent.unhover(cell);
        await waitFor(() => expect(getTooltips().length).toBe(0));

        act(() => {
            api!.setGridOption('rowData', [{ id: 'r1', showDetail: false }]);
        });
        await waitFor(() => expect(getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))).toHaveTextContent('plain'));

        await userEvent.hover(cell);
        // the ColDef tooltip can only render once the show delay has fired, so it proves the window elapsed
        await waitFor(() => expect(hasTooltipText('ColDef tooltip')).toBe(true));

        expect(hasTooltipText('Cell renderer tooltip')).toBe(false);
        expect(getTooltips().length).toBeLessThanOrEqual(1);
        expect(getTooltips()[0]).toHaveTextContent('ColDef tooltip');
    });

    test('re-registers the renderer tooltip when refresh() returning false remounts the renderer (React)', async () => {
        // React answers a refresh() of false by resetting the renderer tooltip and remounting under a new
        // render key, so the tooltip registered by the outgoing renderer must be replaced, not duplicated.
        const RefreshingTooltipRenderer = forwardRef<{ refresh: () => boolean }, CustomCellRendererProps>(
            (props, ref) => {
                useImperativeHandle(ref, () => ({ refresh: () => false }));
                useEffect(() => {
                    props.setTooltip(`Tip ${props.value}`, () => true);
                }, []);
                return <span>{String(props.value)}</span>;
            }
        );

        let api: GridApi | undefined;

        const rendered = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    columnDefs={[{ field: 'A', cellRenderer: RefreshingTooltipRenderer }]}
                    rowData={[{ id: 'r1', A: 'a1' }]}
                    getRowId={(params) => String(params.data.id)}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={(params) => {
                        api = params.api;
                    }}
                />
            </div>
        );

        const gridDiv = rendered.container;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Tip a1')).toBe(true));

        await userEvent.unhover(cell);
        await waitFor(() => expect(getTooltips().length).toBe(0));

        act(() => {
            api!.setGridOption('rowData', [{ id: 'r1', A: 'a2' }]);
        });
        await waitFor(() => expect(getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))).toHaveTextContent('a2'));

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitFor(() => expect(hasTooltipText('Tip a2')).toBe(true));
        expect(getTooltips()).toHaveLength(1);
    });

    test('clears a renderer tooltip when the same React renderer remounts without registering one', async () => {
        const ConditionalTooltipRenderer = forwardRef<{ refresh: () => boolean }, CustomCellRendererProps>(
            (props, ref) => {
                useImperativeHandle(ref, () => ({ refresh: () => false }));
                useEffect(() => {
                    if (props.data.showTooltip) {
                        props.setTooltip('Renderer tooltip', () => true);
                    }
                }, []);
                return <span>{String(props.value)}</span>;
            }
        );
        let api: GridApi | undefined;

        const rendered = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    columnDefs={[{ field: 'A', tooltip: 'Column tooltip', cellRenderer: ConditionalTooltipRenderer }]}
                    rowData={[{ id: 'r1', A: 'a1', showTooltip: true }]}
                    getRowId={({ data }) => data.id}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={({ api: gridApi }) => {
                        api = gridApi;
                    }}
                />
            </div>
        );
        const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Renderer tooltip')).toBe(true));

        await userEvent.unhover(cell);
        await waitFor(() => expect(getTooltips()).toHaveLength(0));
        act(() => api!.setGridOption('rowData', [{ id: 'r1', A: 'a2', showTooltip: false }]));
        await waitFor(() => expect(cell).toHaveTextContent('a2'));

        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('Column tooltip')).toBe(true));
        expect(hasTooltipText('Renderer tooltip')).toBe(false);
    });

    test('keeps the formula error tooltip after a colDef change on a column with no tooltip config (React)', async () => {
        // formula and validation error tooltips are not gated by the column's own tooltip config, so a
        // colDef change must leave every cell with a tooltip feature, not just tooltip-enabled columns.
        let api: GridApi | undefined;

        const rendered = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    columnDefs={[{ field: 'A' }, { field: 'result' }]}
                    defaultColDef={{ editable: true, allowFormula: true }}
                    rowData={[
                        { id: 'r1', A: 1 },
                        { id: 'r2', A: 2, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("r1"),COLUMN("A"),ROW("r2")))' },
                    ]}
                    getRowId={(params) => String(params.data.id)}
                    formulaFuncs={{
                        ERRORIFONE: {
                            func: (params) => {
                                for (const value of Array.from(params.values)) {
                                    if (Number(value) === 1) {
                                        throw new Error("Error, discovered a '1' in params");
                                    }
                                }
                                return 'SUCCESS';
                            },
                        },
                    }}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={(params) => {
                        api = params.api;
                    }}
                />
            </div>
        );

        const gridDiv = rendered.container;
        const cell = await waitFor(() => {
            const el = getByTestId(gridDiv, agTestIdFor.cell('r2', 'result'));
            expect(el).toHaveTextContent('#ERROR!');
            return el;
        });

        await userEvent.hover(cell);
        await waitFor(() => expect(getTooltips()[0]?.classList.contains('ag-cell-formula-tooltip')).toBe(true));

        await userEvent.unhover(cell);
        await waitFor(() => expect(getTooltips().length).toBe(0));

        act(() => {
            api!.setGridOption('columnDefs', [{ field: 'A' }, { field: 'result', headerName: 'Renamed' }]);
        });
        await waitFor(() => expect(api!.getColumnDef('result')?.headerName).toBe('Renamed'));

        const renamedCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r2', 'result')));
        await userEvent.hover(renamedCell);
        await waitFor(() => expect(getTooltips()[0]?.classList.contains('ag-cell-formula-tooltip')).toBe(true));
    });

    test('AG-5004 legacy tooltipField uses the aggregated group-row value (React)', async () => {
        allowLegacyTooltipProperties();
        let api: GridApi | undefined;
        const columnDefs: ColDef[] = [
            { field: 'country', rowGroup: true, hide: true },
            { field: 'value', aggFunc: 'sum', tooltipField: 'value' },
        ];

        const rendered = render(
            <div style={{ height: 400, width: 600 }}>
                <AgGridReact
                    columnDefs={columnDefs}
                    rowData={[
                        { country: 'AU', value: 2 },
                        { country: 'AU', value: 4 },
                    ]}
                    tooltipShowDelay={0}
                    tooltipSwitchShowDelay={0}
                    onGridReady={(params) => {
                        api = params.api;
                    }}
                />
            </div>
        );

        const gridDiv = rendered.container;
        let groupRowId: string | undefined;
        await waitFor(() => {
            api!.forEachNode((node) => {
                if (node.group && node.key === 'AU') {
                    groupRowId = node.id ?? undefined;
                }
            });
            expect(groupRowId).toBeDefined();
        });

        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell(groupRowId!, 'value')));

        await userEvent.hover(cell);
        await waitFor(() => expect(getTooltips().length).toBe(1));
        expect(getTooltips()[0]).toHaveTextContent('6');
    });

    test("a React full-width group row renderer tooltip closes when new columnDefs drop its grouped column's tooltipComponent, and shows its own text on the next hover", async () => {
        let api!: GridApi;
        const GroupRowRenderer = (props: CustomCellRendererProps) => {
            useEffect(() => {
                props.setTooltip('R', () => true);
            }, []);
            return <span>{String(props.value)}</span>;
        };
        const ATooltip = (props: CustomTooltipProps) => <span>A:{String(props.value)}</span>;
        const rendered = render(
            <AgGridReact
                columnDefs={[
                    { field: 'country', rowGroup: true, hide: true, tooltip: 'X', tooltipComponent: ATooltip },
                    { field: 'athlete' },
                ]}
                rowData={[{ country: 'Australia', athlete: 'Alice' }]}
                groupDisplayType="groupRows"
                groupRowRenderer={GroupRowRenderer}
                tooltipShowDelay={0}
                tooltipSwitchShowDelay={0}
                onGridReady={(event) => (api = event.api)}
            />
        );
        const groupRow = () => getByTestId(rendered.container, agTestIdFor.rowNode('row-group-country-Australia'));
        const row = await waitFor(groupRow);

        await userEvent.hover(row);
        await waitFor(() => expect(getTooltipTexts()).toEqual(['A:R']), { timeout: 2000 });

        await act(async () =>
            api.setGridOption('columnDefs', [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }])
        );
        await waitFor(() => expect(getTooltipTexts()).toEqual([]), { timeout: 2000 });
        expect(groupRow()).toBe(row);

        await userEvent.unhover(row);
        await userEvent.hover(row);
        await waitFor(() => expect(getTooltipTexts()).toEqual(['R']), { timeout: 2000 });
    });

    describe('whenTruncated (React)', () => {
        beforeAll(() => {
            mockGridLayout.init();
            mockGridLayout.useRealOffsetDimensions = true;
        });
        afterAll(() => {
            mockGridLayout.useRealOffsetDimensions = false;
        });

        test('AG-17691 does not show whenTruncated tooltip for a non-truncated cell whose selector returns undefined', async () => {
            const columnDefs: ColDef[] = [
                {
                    field: 'A',
                    width: 200,
                    tooltip: true,
                    cellRendererSelector: (): CellRendererSelectorResult | undefined => undefined,
                },
            ];

            const rendered = render(
                <div style={{ height: 400, width: 600 }}>
                    <AgGridReact
                        columnDefs={columnDefs}
                        rowData={[{ id: 'r1', A: 'AGE' }]}
                        getRowId={(params) => String(params.data.id)}
                        tooltipShowMode="whenTruncated"
                        tooltipShowDelay={0}
                        tooltipSwitchShowDelay={0}
                    />
                </div>
            );

            const gridDiv = rendered.container;
            const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

            await userEvent.hover(cell);
            // eslint-disable-next-line no-restricted-syntax -- negative assertion: samples after the zero-delay timer turn to prove no whenTruncated tooltip appears
            await asyncSetTimeout(50);
            expect(getTooltips()).toHaveLength(0);
        });

        test('AG-17691 keeps showing whenTruncated tooltip for a stateless functional cell renderer', async () => {
            const columnDefs: ColDef[] = [
                {
                    field: 'A',
                    width: 200,
                    tooltip: 'Renderer tooltip',
                    cellRenderer: PlainRenderer,
                },
            ];

            const rendered = render(
                <div style={{ height: 400, width: 600 }}>
                    <AgGridReact
                        columnDefs={columnDefs}
                        rowData={[{ id: 'r1', A: 'AGE' }]}
                        getRowId={(params) => String(params.data.id)}
                        tooltipShowMode="whenTruncated"
                        tooltipShowDelay={0}
                        tooltipSwitchShowDelay={0}
                    />
                </div>
            );

            const gridDiv = rendered.container;
            const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

            await userEvent.hover(cell);
            await waitFor(() => expect(hasTooltipText('Renderer tooltip')).toBe(true));
        });

        test.each(FITTING_VALUE_CASES)(
            'a %s tooltip (%s) of a cell closes when a new value of the cell fits',
            async (mode, tooltip) => {
                let api!: GridApi;
                const rendered = render(
                    <div style={{ height: 400, width: 600 }}>
                        <AgGridReact
                            columnDefs={[{ field: 'name', width: 135, tooltip }]}
                            rowData={[{ id: 'r1', name: TRUNCATED_NAME }]}
                            getRowId={(params) => String(params.data.id)}
                            tooltipShowMode={mode}
                            tooltipShowDelay={0}
                            tooltipSwitchShowDelay={0}
                            onGridReady={(event) => (api = event.api)}
                        />
                    </div>
                );
                const cell = await waitFor(() => getByTestId(rendered.container, agTestIdFor.cell('r1', 'name')));
                const text = getCellTextElement(cell);
                measureByText(text);

                await userEvent.hover(cell);
                await waitFor(() => expect(getTooltipTexts()).toEqual([tooltip ?? TRUNCATED_NAME]));

                await act(async () => api.getRowNode('r1')!.setDataValue('name', 'Bob'));
                await waitFor(() =>
                    expect({ text: text.textContent, shown: getTooltipTexts() }).toEqual({ text: 'Bob', shown: [] })
                );
            }
        );
    });

    test.each(SHOW_MODE_CASES.flatMap((scenario) => [false, true].map((native) => ({ ...scenario, native }))))(
        '$mode checks configured cell and header content after React mounts them (truncated=$truncated, native=$native)',
        async ({ mode, truncated, visible, native }) => {
            allowLegacyTooltipProperties();
            const rendered = render(
                <div style={{ height: 400, width: 1400 }}>
                    <AgGridReact
                        defaultColDef={SHOW_MODE_DEFAULT_COL_DEF}
                        columnDefs={SHOW_MODE_COLUMN_DEFS}
                        rowData={[{ value: 'Displayed value' }]}
                        tooltipShowMode={mode}
                        enableBrowserTooltips={native}
                        tooltipShowDelay={0}
                        tooltipSwitchShowDelay={0}
                        suppressColumnVirtualisation
                    />
                </div>
            );
            const grid = rendered.container;
            await waitFor(() => expect(grid.querySelectorAll('.ag-cell')).toHaveLength(SHOW_MODE_COLUMN_DEFS.length));
            vi.useFakeTimers();
            try {
                for (const { colId: id } of SHOW_MODE_COLUMN_DEFS) {
                    const cell = grid.querySelector<HTMLElement>(`.ag-cell[col-id="${id}"]`)!;
                    const header = grid.querySelector<HTMLElement>(`.ag-header-cell[col-id="${id}"]`)!;
                    setTruncated(getCellTextElement(cell), truncated);
                    setTruncated(header.querySelector<HTMLElement>('.ag-header-cell-text')!, truncated);
                    const text = id === 'different' ? 'Additional information' : 'Displayed value';
                    const expected = visible.includes(id) ? text : undefined;
                    await checkShowModeTooltip(cell, native, expected);
                    await checkShowModeTooltip(header, native, expected);
                }
            } finally {
                vi.useRealTimers();
            }
        }
    );
});
