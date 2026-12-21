import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import {
    ColumnFilterHarness,
    TestGridsManager,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { GridOptions, IAfterGuiAttachedParams, IDateComp } from 'ag-grid-community';
import { AgPromise, getGridElement, setupAgTestIds } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('simple filter initial focus', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    const filterTypes = ['agTextColumnFilter', 'agNumberColumnFilter', 'agDateColumnFilter'];

    test.each(filterTypes)('%s focuses its operator through every popup entry point', async (filter) => {
        const api = await gridsManager.createGridAndWait('filterFocus', {
            columnDefs: [{ field: 'value', filter }],
            rowData: [{ value: null }],
        });

        for (const from of ['header', 'floatingFilter'] as const) {
            api.setGridOption('columnDefs', [{ field: 'value', filter, floatingFilter: from === 'floatingFilter' }]);
            await ColumnFilterHarness.open(api, 'value', from);
            const popup = document.querySelector<HTMLElement>('.ag-filter-menu')!;
            const operator = popup.querySelector<HTMLElement>('.ag-filter-select [role="combobox"]')!;
            await waitFor(() => expect(operator).toHaveFocus());
            await userEvent.tab();
            expect(document.activeElement?.closest('.ag-filter-body')).not.toBeNull();
            api.hidePopupMenu();
        }
    });

    test.each(filterTypes)('%s focuses its operator through the legacy column menu', async (filter) => {
        const api = await gridsManager.createGridAndWait('legacyFilterFocus', {
            columnMenu: 'legacy',
            columnDefs: [{ field: 'value', filter, menuTabs: ['filterMenuTab'] }],
            rowData: [{ value: null }],
        });
        api.showColumnMenu('value');
        await waitFor(() => {
            const operator = document.querySelector('.ag-menu .ag-filter-select [role="combobox"]');
            expect(operator).toHaveFocus();
        });
    });

    test.each(filterTypes)('%s skips a disabled single-option dropdown', async (filter) => {
        const api = await gridsManager.createGridAndWait('singleOptionFocus', {
            columnDefs: [{ field: 'value', filter, filterParams: { filterOptions: ['equals'] } }],
            rowData: [{ value: null }],
        });
        await ColumnFilterHarness.open(api, 'value');
        await waitFor(() => expect(document.activeElement?.closest('.ag-filter-body')).not.toBeNull());
    });

    test.each([{ filterOptions: ['blank'], maxNumConditions: 1, readOnly: false }, { readOnly: true }])(
        'focuses the filter body when no interactive control is available: %j',
        async (filterParams) => {
            const api = await gridsManager.createGridAndWait('emptyFilterFocus', {
                columnDefs: [{ field: 'value', filter: 'agTextColumnFilter', filterParams }],
                rowData: [{ value: 'Ireland' }],
            });
            await ColumnFilterHarness.open(api, 'value');
            expect(document.querySelector('.ag-filter-menu .ag-simple-filter-body-wrapper')).toHaveFocus();
        }
    );

    test('an empty multi-filter child keeps initial focus within its own body', async () => {
        const api = await gridsManager.createGridAndWait('multiFilterFocus', {
            enableFilterHandlers: true,
            columnDefs: [
                {
                    field: 'value',
                    filter: 'agMultiColumnFilter',
                    filterParams: {
                        filters: [
                            {
                                filter: 'agTextColumnFilter',
                                filterParams: { filterOptions: ['blank'], maxNumConditions: 1 },
                            },
                            { filter: 'agTextColumnFilter' },
                        ],
                    },
                },
            ],
            rowData: [{ value: 'Ireland' }],
        });
        await ColumnFilterHarness.open(api, 'value');
        const children = document.querySelectorAll('.ag-filter-menu .ag-simple-filter-body-wrapper');
        expect(children).toHaveLength(2);
        expect(children[0]).toHaveFocus();
    });

    test('focuses an action button when the condition has no interactive controls', async () => {
        const api = await gridsManager.createGridAndWait('filterActionFocus', {
            enableFilterHandlers: true,
            columnDefs: [
                {
                    field: 'value',
                    filter: 'agTextColumnFilter',
                    filterParams: { filterOptions: ['blank'], maxNumConditions: 1, buttons: ['apply'] },
                },
            ],
            rowData: [{ value: 'Ireland' }],
        });
        await ColumnFilterHarness.open(api, 'value');
        expect(document.querySelector('.ag-filter-menu .ag-filter-apply-panel button')).toHaveFocus();
    });

    test.each(filterTypes)('%s focuses its operator when expanded in the filters tool panel', async (filter) => {
        const api = await gridsManager.createGridAndWait('toolPanelFocus', {
            columnDefs: [{ field: 'value', filter }],
            rowData: [{ value: null }],
            sideBar: 'filters',
        });
        const header = await waitFor(() => {
            const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-filter-toolpanel-instance-header');
            expect(header).not.toBeNull();
            return header!;
        });
        await userEvent.click(header);
        await waitFor(() => {
            const operator = getGridElement(api)!.querySelector(
                '.ag-filter-toolpanel-instance .ag-filter-select [role="combobox"]'
            );
            expect(operator).toHaveFocus();
        });
    });

    test.each(filterTypes)(
        '%s focuses its operator only on explicit expansion in the new filters tool panel',
        async (filter) => {
            const sentinel = document.createElement('button');
            document.body.appendChild(sentinel);
            sentinel.focus();
            const options: GridOptions = {
                columnDefs: [{ field: 'value', filter }],
                rowData: [{ value: null }],
                sideBar: 'filters-new',
                enableFilterHandlers: true,
                initialState: {
                    sideBar: {
                        visible: true,
                        position: 'right',
                        openToolPanel: 'filters-new',
                        toolPanels: { 'filters-new': { filters: [{ colId: 'value', expanded: true }] } },
                    },
                },
            };
            const api = await gridsManager.createGridAndWait('newToolPanelFocus', options);
            const header = await waitFor(() => {
                const header = getGridElement(api)!.querySelector<HTMLElement>('.ag-filter-card-expand');
                expect(header).not.toBeNull();
                return header!;
            });
            expect(sentinel).toHaveFocus();
            await userEvent.click(header);
            await userEvent.click(header);
            await waitFor(() => {
                const operator = getGridElement(api)!.querySelector(
                    '.ag-filter-card .ag-filter-select [role="combobox"]'
                );
                expect(operator).toHaveFocus();
            });
            sentinel.remove();
        }
    );

    test('custom date attachment cannot override operator focus when it respects suppressFocus', async () => {
        const attachments: IAfterGuiAttachedParams[] = [];
        class CustomDate implements IDateComp {
            private readonly input = document.createElement('input');
            public getGui(): HTMLElement {
                return this.input;
            }
            public getDate(): Date | null {
                return null;
            }
            public setDate(): void {}
            public afterGuiAttached(params?: IAfterGuiAttachedParams): void {
                attachments.push(params ?? {});
                if (!params?.suppressFocus) {
                    this.input.focus();
                }
            }
        }
        const api = await gridsManager.createGridAndWait('customDateFocus', {
            columnDefs: [{ field: 'value', filter: 'agDateColumnFilter' }],
            components: { agDateInput: CustomDate },
            rowData: [{ value: null }],
        });
        await ColumnFilterHarness.open(api, 'value');
        expect(attachments.length).toBeGreaterThan(0);
        expect(attachments.every((params) => params.suppressFocus)).toBe(true);
        expect(document.querySelector('.ag-filter-menu .ag-filter-select [role="combobox"]')).toHaveFocus();
    });

    test.each(['operator', 'input', 'outside'] as const)(
        'delayed date creation preserves the intended %s focus',
        async (target) => {
            const ready: (() => void)[] = [];
            class DelayedDate implements IDateComp {
                private readonly input = document.createElement('input');
                public init(): AgPromise<void> {
                    return new AgPromise<void>((resolve) => ready.push(() => resolve()));
                }
                public getGui(): HTMLElement {
                    return this.input;
                }
                public getDate(): Date | null {
                    return null;
                }
                public setDate(): void {}
                public afterGuiAttached(params?: IAfterGuiAttachedParams): void {
                    if (!params?.suppressFocus) {
                        this.input.focus();
                    }
                }
            }
            const api = await gridsManager.createGridAndWait('delayedDateFocus', {
                enableFilterHandlers: true,
                columnDefs: [
                    {
                        field: 'value',
                        filter: 'agDateColumnFilter',
                        filterParams: target === 'operator' ? {} : { filterOptions: ['equals'] },
                    },
                ],
                components: { agDateInput: DelayedDate },
                rowData: [{ value: null }],
            });
            await ColumnFilterHarness.open(api, 'value');
            const sentinel = document.createElement('button');
            document.body.appendChild(sentinel);
            if (target === 'outside') {
                sentinel.focus();
            }
            expect(ready.length).toBeGreaterThan(0);
            for (const resolve of ready) {
                resolve();
            }
            const filter = document.querySelector<HTMLElement>('.ag-filter-menu .ag-simple-filter-body-wrapper')!;
            let expected: Element | null = sentinel;
            if (target === 'operator') {
                expected = filter.querySelector('[role="combobox"]');
            } else if (target === 'input') {
                expected = filter.querySelector('input');
            }
            expect(expected).toHaveFocus();
            sentinel.remove();
        }
    );
});
