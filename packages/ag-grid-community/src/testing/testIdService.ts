import { FAST_TEST_TIMINGS, _debounce, _getRootNode } from 'ag-stack';

import { getGridId } from '../api/coreApi';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanName } from '../context/context';
import { _getDomData } from '../gridOptionsUtils';
import type { ITestIdService } from '../interfaces/iTestIdService';
import type { ColumnFilterSpec, FilterSpec } from './testIdUtils';
import { agTestIdFor } from './testIdUtils';

const DELAYED_SETUP_DEBOUNCE = FAST_TEST_TIMINGS ? 0 : 500;
const VIRTUAL_LIST_SCROLL_DEBOUNCE = FAST_TEST_TIMINGS ? 0 : 100;

let TEST_ID_ATTR = 'data-testid';

function setTestId(element: Element | null | undefined, testId: string) {
    element?.setAttribute(TEST_ID_ATTR, testId);
}

export function setTestIdAttribute(attr: string): void {
    TEST_ID_ATTR = attr;
}

// An empty drop zone is presentational and so has no accessible name to read the zone name from.
const COLUMN_DROP_AREA_NAMES: Record<string, string> = {
    'ag-column-drop-rowgroup': 'Row Groups',
    'ag-column-drop-aggregation': 'Values',
    'ag-column-drop-pivot': 'Column Labels',
};

function getColumnDropAreaName(columnDrop: Element): string | undefined {
    const classes = Object.keys(COLUMN_DROP_AREA_NAMES);
    for (let i = 0, len = classes.length; i < len; ++i) {
        if (columnDrop.classList.contains(classes[i])) {
            return COLUMN_DROP_AREA_NAMES[classes[i]];
        }
    }
    return undefined;
}

export class TestIdService extends BeanStub implements NamedBean, ITestIdService {
    beanName: BeanName = 'testIdSvc';

    private headerObserver?: MutationObserver;
    private observedHeader?: Element;
    private popupObserver?: MutationObserver;
    private observedPopupParent?: Element;

    public postConstruct(): void {
        // Add a delayed setup that is also debounced to be more robust with Reacts async rendering.
        const delayedDebounce = _debounce(this, () => this.setupAllTestIds(), DELAYED_SETUP_DEBOUNCE);
        const setup = _debounce(
            this,
            () => {
                this.setupAllTestIds();
                delayedDebounce();
            },
            0
        );
        this.addManagedEventListeners({
            firstDataRendered: setup,
            displayedRowsChanged: setup,
            displayedColumnsChanged: setup,
            displayedColumnsWidthChanged: setup,
            virtualColumnsChanged: setup,
            columnMenuVisibleChanged: setup,
            contextMenuVisibleChanged: setup,
            advancedFilterBuilderVisibleChanged: setup,
            fieldPickerValueSelected: setup,
            modelUpdated: setup,
            sideBarUpdated: setup,
            pinnedHeightChanged: setup,
            gridReady: setup,
            overlayExclusiveChanged: setup,
            rowGroupOpened: setup,
            paginationChanged: setup,
            scrollVisibilityChanged: setup,
            gridSizeChanged: setup,
            filterOpened: setup,
            filterChanged: setup,
            filterModified: setup,
            filterUiChanged: setup,
            cellSelectionChanged: setup,
        });

        // Virtual lists in column panels/choosers create new DOM elements on scroll,
        // which lose their test IDs. Capture-phase scroll listener re-applies them.
        const root = _getRootNode(this.beans);
        const onVirtualListScroll = _debounce(this, () => this.setupAllTestIds(), VIRTUAL_LIST_SCROLL_DEBOUNCE);
        const onScroll = (e: Event) => {
            const target = e.target;
            if (
                target instanceof HTMLElement &&
                target.classList.contains('ag-virtual-list-viewport') &&
                (target.closest('.ag-column-panel') || target.closest('.ag-panel'))
            ) {
                onVirtualListScroll();
            }
        };
        root.addEventListener('scroll', onScroll, { capture: true });
        this.addDestroyFunc(() => root.removeEventListener('scroll', onScroll, { capture: true }));

        // `api.refreshHeader()` throws away the header rows and builds new ones, which drops every
        // test ID stamped on the old header DOM. No grid event reports that, so the replacement is
        // watched for in the DOM instead - the same approach as the scroll listener above.
        this.headerObserver = new MutationObserver(setup);
        this.addDestroyFunc(() => this.headerObserver?.disconnect());

        // Menus opened without a grid event (tool panel context menu, hover-opened sub menus) are still popups.
        this.popupObserver = new MutationObserver(setup);
        this.addDestroyFunc(() => this.popupObserver?.disconnect());
    }

    /** Watch the popup parent for popups being added. Called on every stamping pass, as `popupParent` can change. */
    private observePopupParent(): void {
        const popupParent = this.beans.popupSvc?.getPopupParent();
        if (!popupParent || popupParent === this.observedPopupParent) {
            return;
        }
        // Child list only, so the attributes stamped on a popup's contents cannot re-trigger this.
        this.popupObserver?.disconnect();
        this.popupObserver?.observe(popupParent, { childList: true });
        this.observedPopupParent = popupParent;
    }

    /** Watch this grid's own header for rows being replaced. Called as the header is first stamped. */
    private observeHeader(gridWrapper: Element | null): void {
        const header = gridWrapper?.querySelector('.ag-header');
        if (!header || header === this.observedHeader) {
            return;
        }
        // Only child lists are observed, so the attributes stamped below cannot re-trigger this.
        this.headerObserver?.disconnect();
        this.headerObserver?.observe(header, { childList: true, subtree: true });
        this.observedHeader = header;
    }

    public setupAllTestIds(): void {
        const root = _getRootNode(this.beans);

        /** Grid wrapper */

        const gridId = getGridId(this.beans);
        const gridWrapper = root.querySelector(`[grid-id="${gridId}"]`);
        setTestId(gridWrapper, agTestIdFor.grid(gridId));

        this.observeHeader(gridWrapper);
        this.observePopupParent();

        /** Headers */

        root.querySelectorAll('.ag-header-group-cell').forEach((groupCell) => {
            setTestId(groupCell, agTestIdFor.headerGroupCell(groupCell.getAttribute('col-id')));
        });

        root.querySelectorAll('.ag-header-cell').forEach((cell) => {
            const colId = cell.getAttribute('col-id');

            const isFloatingFilter = cell.classList.contains('ag-floating-filter');
            const headerCellId = isFloatingFilter ? agTestIdFor.floatingFilter(colId) : agTestIdFor.headerCell(colId);
            setTestId(cell, headerCellId);

            setTestId(cell.querySelector('.ag-header-cell-filter-button'), agTestIdFor.headerFilterButton(colId));

            setTestId(cell.querySelector('.ag-header-cell-menu-button'), agTestIdFor.headerCellMenuButton(colId));

            setTestId(cell.querySelector('.ag-header-cell-resize'), agTestIdFor.headerResizeHandle(colId));

            setTestId(cell.querySelector('.ag-checkbox input[type=checkbox]'), agTestIdFor.headerCheckbox(colId));

            setTestId(cell.querySelector('.ag-floating-filter-button button'), agTestIdFor.floatingFilterButton(colId));

            this.setupFilterInstance(cell.querySelector('.ag-floating-filter-body'), {
                source: 'floating-filter',
                colId,
            });
        });

        /** Column Filter */

        const filterMenu = root.querySelector('.ag-filter-menu');
        this.setupFilterInstance(filterMenu, { source: 'column-filter' });

        /** Advanced Filter */

        setTestId(root.querySelector('.ag-advanced-filter input[type=text]'), agTestIdFor.advancedFilterInput());

        root.querySelectorAll('.ag-advanced-filter-buttons button').forEach((button) => {
            setTestId(button, agTestIdFor.advancedFilterButton(button.textContent));
        });

        setTestId(
            root.querySelector('button.ag-advanced-filter-builder-button'),
            agTestIdFor.advancedFilterBuilderButton()
        );

        root.querySelectorAll('.ag-panel[aria-label="Advanced Filter"] .ag-panel-title-bar-button').forEach(
            (button, i) => {
                setTestId(
                    button,
                    i === 0
                        ? agTestIdFor.advancedFilterPanelMaximiseButton()
                        : agTestIdFor.advancedFilterPanelCloseButton()
                );
            }
        );

        root.querySelectorAll('.ag-panel[aria-label="Advanced Filter"] .ag-advanced-filter-builder-pill').forEach(
            (pill) => {
                setTestId(
                    pill,
                    agTestIdFor.advancedFilterPill(pill.querySelector('.ag-picker-field-display')?.textContent)
                );
            }
        );

        setTestId(
            root.querySelector('.ag-panel[aria-label="Advanced Filter"] .ag-advanced-filter-builder-item-button'),
            agTestIdFor.advancedFilterBuilderAddItemButton()
        );

        /** Rows */

        root.querySelectorAll('.ag-row[row-id]').forEach((row) => {
            const rowId = row.getAttribute('row-id');
            setTestId(row, agTestIdFor.rowNode(rowId));

            /** Cells */

            row.querySelectorAll('.ag-cell').forEach((cell) => {
                const colId = cell.getAttribute('col-id');
                setTestId(cell, agTestIdFor.cell(rowId, colId));

                setTestId(
                    cell.querySelector('.ag-selection-checkbox input[type=checkbox]'),
                    agTestIdFor.checkbox(rowId, colId)
                );

                setTestId(cell.querySelector('.ag-drag-handle'), agTestIdFor.dragHandle(rowId, colId));

                setTestId(cell.querySelector('.ag-group-contracted'), agTestIdFor.groupContracted(rowId, colId));

                setTestId(cell.querySelector('.ag-group-expanded'), agTestIdFor.groupExpanded(rowId, colId));
            });
        });

        /** Menu */

        root.querySelectorAll('.ag-menu-list').forEach((menu) => {
            setTestId(menu, agTestIdFor.menu());

            menu.querySelectorAll('.ag-menu-option').forEach((option) => {
                setTestId(option, agTestIdFor.menuOption(option.querySelector('.ag-menu-option-text')?.textContent));
            });
        });

        /** SideBar */

        root.querySelectorAll('.ag-side-bar').forEach((sideBar) => {
            setTestId(sideBar, agTestIdFor.sideBar());

            /** SideBar buttons */

            sideBar.querySelectorAll('.ag-side-button button').forEach((button) => {
                setTestId(
                    button,
                    agTestIdFor.sideBarButton(button.querySelector('.ag-side-button-label')?.textContent)
                );
            });

            /** Column Tool Panel */

            sideBar.querySelectorAll('.ag-column-panel').forEach((panel) => {
                setTestId(panel, agTestIdFor.columnToolPanel());

                setTestId(
                    panel.querySelector('.ag-pivot-mode-select input[type=checkbox]'),
                    agTestIdFor.pivotModeSelect()
                );

                setTestId(
                    panel.querySelector('.ag-column-select-header-checkbox input[type=checkbox]'),
                    agTestIdFor.columnPanelSelectHeaderCheckbox()
                );

                setTestId(
                    panel.querySelector('.ag-column-select-header-filter-wrapper input[type=text]'),
                    agTestIdFor.columnPanelSelectHeaderFilter()
                );

                panel.querySelectorAll('.ag-column-select-list').forEach((list) => {
                    list.querySelectorAll('.ag-column-select-virtual-list-item').forEach((item) => {
                        const label = this.getColumnSelectItemLabel(item);

                        setTestId(
                            item.querySelector('.ag-column-group-closed-icon'),
                            agTestIdFor.columnSelectListItemGroupClosedIcon(label)
                        );

                        setTestId(
                            item.querySelector('.ag-column-select-checkbox input[type=checkbox]'),
                            agTestIdFor.columnSelectListItemCheckbox(label)
                        );

                        setTestId(
                            item.querySelector('.ag-drag-handle'),
                            agTestIdFor.columnSelectListItemDragHandle(label)
                        );
                    });
                });

                this.setupColumnDropArea(panel, 'toolbar');
            });

            /** Filter Tool Panel (New) */

            sideBar.querySelectorAll('.ag-filter-panel').forEach((panel) => {
                setTestId(panel, agTestIdFor.filterToolPanel());

                setTestId(
                    panel.querySelector('button.ag-filter-add-button'),
                    agTestIdFor.filterToolPanelAddFilterButton()
                );

                panel.querySelectorAll('.ag-filter-card').forEach((filterCard) => {
                    const colLabel = filterCard.querySelector('.ag-filter-card-title')?.textContent;

                    const typeSelector = filterCard.querySelector('.ag-filter-type-select');
                    setTestId(typeSelector, agTestIdFor.filterToolPanelFilterTypeSelector(colLabel));

                    filterCard
                        .querySelectorAll('.ag-filter')
                        .forEach((filter) =>
                            this.setupFilterInstance(filter, { source: 'filter-toolpanel', colLabel })
                        );
                });
            });

            /** Filter Tool Panel (Old) */

            sideBar.querySelectorAll('.ag-filter-toolpanel').forEach((panel) => {
                setTestId(
                    panel.querySelector('.ag-filter-toolpanel-search-input input[type=text]'),
                    agTestIdFor.filterToolPanelSearchInput()
                );

                panel.querySelectorAll('.ag-filter-toolpanel-group').forEach((group) => {
                    const title = group.querySelector('.ag-filter-toolpanel-group-title')?.textContent;

                    setTestId(group, agTestIdFor.filterToolPanelGroup(title));

                    setTestId(
                        group.querySelector('.ag-filter-toolpanel-group-title-bar-icon .ag-icon-tree-closed'),
                        agTestIdFor.filterToolPanelGroupCollapsedIcon(title)
                    );

                    const filterRoot = group.querySelector('.ag-filter-toolpanel-instance-filter');
                    if (filterRoot) {
                        this.setupFilterInstance(filterRoot, { source: 'filter-toolpanel', colLabel: title });
                    }
                });
            });
        });

        /** Status Bar */

        setTestId(
            root.querySelector('.ag-status-bar .ag-status-panel-total-and-filtered-row-count'),
            agTestIdFor.statusBarTotalAndFilteredRowCount()
        );
        setTestId(
            root.querySelector('.ag-status-bar .ag-status-panel-total-row-count'),
            agTestIdFor.statusBarTotalRowCount()
        );
        setTestId(
            root.querySelector('.ag-status-bar .ag-status-panel-filtered-row-count'),
            agTestIdFor.statusBarFilteredRowCount()
        );
        setTestId(
            root.querySelector('.ag-status-bar .ag-status-panel-selected-row-count'),
            agTestIdFor.statusBarSelectedRowCount()
        );
        setTestId(
            root.querySelector('.ag-status-bar .ag-status-panel-filtered-row-count'),
            agTestIdFor.statusBarAggregations()
        );

        /** Pagination */

        root.querySelectorAll('.ag-paging-panel').forEach((pagingPanel) => {
            setTestId(
                pagingPanel.querySelector('.ag-paging-page-size .ag-picker-field-display'),
                agTestIdFor.paginationPanelSizePickerDisplay(
                    pagingPanel.querySelector('.ag-paging-page-size .ag-picker-field-display')?.textContent
                )
            );

            pagingPanel.querySelectorAll<HTMLElement>('.ag-paging-row-summary-panel-number').forEach((panelNumber) => {
                const dataRef = panelNumber.dataset.ref;
                switch (dataRef) {
                    case 'lbFirstRowOnPage':
                        setTestId(panelNumber, agTestIdFor.paginationPanelFirstRowOnPage(panelNumber.textContent));
                        break;
                    case 'lbLastRowOnPage':
                        setTestId(panelNumber, agTestIdFor.paginationPanelLastRowOnPage(panelNumber.textContent));
                        break;
                    case 'lbRecordCount':
                        setTestId(panelNumber, agTestIdFor.paginationPanelRecordCount(panelNumber.textContent));
                        break;
                }
            });

            pagingPanel.querySelectorAll('.ag-paging-page-summary-panel .ag-button').forEach((pagingButton) => {
                setTestId(
                    pagingButton,
                    agTestIdFor.paginationSummaryPanelButton(pagingButton.getAttribute('aria-label')?.toLowerCase())
                );
            });

            pagingPanel
                .querySelectorAll<HTMLElement>('.ag-paging-page-summary-panel .ag-paging-number')
                .forEach((pagingNumber) => {
                    const dataRef = pagingNumber.dataset.ref;
                    switch (dataRef) {
                        case 'lbCurrentStatic':
                            setTestId(
                                pagingNumber,
                                agTestIdFor.paginationSummaryPanelCurrentPage(pagingNumber.textContent)
                            );
                            break;
                        case 'lbCurrentInput': {
                            const inputValue =
                                pagingNumber.querySelector<HTMLInputElement>('input')?.value ??
                                pagingNumber.textContent;
                            setTestId(pagingNumber, agTestIdFor.paginationSummaryPanelCurrentPage(inputValue));
                            break;
                        }
                        case 'lbTotal':
                            setTestId(
                                pagingNumber,
                                agTestIdFor.paginationSummaryPanelTotalPage(pagingNumber.textContent)
                            );
                            break;
                    }
                });

            pagingPanel.querySelectorAll('.ag-paging-page-number').forEach((pageNumber) => {
                setTestId(pageNumber, agTestIdFor.paginationPageNumber(pageNumber.textContent));
            });
        });

        setTestId(root.querySelector('.ag-fill-handle'), agTestIdFor.fillHandle());

        /** Column Chooser */

        root.querySelectorAll('.ag-panel[aria-label="Choose Columns"]').forEach((panel) => {
            setTestId(panel.querySelector('.ag-panel-title-bar-button-icon'), agTestIdFor.columnChooserCloseButton());
            setTestId(
                panel.querySelector('.ag-column-select-header-checkbox input[type="checkbox"]'),
                agTestIdFor.columnChooserSearchBarCheckbox()
            );
            setTestId(
                panel.querySelector('.ag-column-select-header-filter-wrapper input[type="text"]'),
                agTestIdFor.columnChooserSearchBarFilter()
            );
            panel.querySelectorAll('.ag-column-select-list').forEach((list) => {
                list.querySelectorAll('.ag-column-select-virtual-list-item').forEach((item) => {
                    const label = this.getColumnSelectItemLabel(item);
                    setTestId(
                        item.querySelector('.ag-column-group-closed-icon'),
                        agTestIdFor.columnChooserListItemGroupClosedIcon(label)
                    );

                    setTestId(
                        item.querySelector('.ag-column-select-checkbox input[type=checkbox]'),
                        agTestIdFor.columnChooserListItemCheckbox(label)
                    );

                    setTestId(
                        item.querySelector('.ag-drag-handle'),
                        agTestIdFor.columnChooserListItemDragHandle(label)
                    );
                });
            });
        });

        /** Overlay */

        setTestId(root.querySelector('.ag-overlay-wrapper'), agTestIdFor.overlay());

        /** Row Group Panel */

        const rowGroupPanelWrapper = root.querySelector('.ag-column-drop-wrapper');
        if (rowGroupPanelWrapper) {
            this.setupColumnDropArea(rowGroupPanelWrapper, 'panel');
        }
    }

    /** Column items store a label without the aggregation function, so their ids stay stable as it changes. */
    private getColumnSelectItemLabel(item: Element): string | null {
        return _getDomData(this.gos, item, 'testIdLabel') ?? item.getAttribute('aria-label');
    }

    private setupFilterInstance(filterRoot: Element | null, spec: FilterSpec): void {
        if (!filterRoot) {
            return;
        }

        filterRoot.querySelectorAll('.ag-filter-select .ag-picker-field-display').forEach((fieldDisplay) => {
            setTestId(fieldDisplay, agTestIdFor.filterInstancePickerDisplay(spec));
        });

        const filterClass = spec.source === 'floating-filter' ? '.ag-floating-filter-body' : '.ag-filter-body';

        filterRoot
            .querySelectorAll(`${filterClass} .ag-input-field:not(.ag-hidden) input[type="number"]`)
            .forEach((numberInput, i, array) => {
                const setIndex = array.length > 1;
                const filterSpec = setIndex ? { ...(spec as ColumnFilterSpec), index: i } : spec;
                setTestId(numberInput, agTestIdFor.numberFilterInstanceInput(filterSpec));
            });

        filterRoot
            .querySelectorAll(`${filterClass} .ag-input-field:not(.ag-hidden) input[type="text"]`)
            .forEach((textInput, i, array) => {
                const setIndex = array.length > 1;
                const filterSpec = setIndex ? { ...(spec as ColumnFilterSpec), index: i } : spec;
                setTestId(textInput, agTestIdFor.textFilterInstanceInput(filterSpec));
            });

        filterRoot
            .querySelectorAll(
                `${filterClass} .ag-input-field:not(.ag-hidden) input[type="date"], ${filterClass} .ag-input-field:not(.ag-hidden) input[type="datetime-local"]`
            )
            .forEach((dateInput, i, array) => {
                const setIndex = array.length > 1;
                const filterSpec = setIndex ? { ...(spec as ColumnFilterSpec), index: i } : spec;
                setTestId(dateInput, agTestIdFor.dateFilterInstanceInput(filterSpec));
            });

        const setMiniFilterInput = filterRoot.querySelector('.ag-mini-filter input[type="text"]');
        setTestId(setMiniFilterInput, agTestIdFor.setFilterInstanceMiniFilterInput(spec));

        filterRoot.querySelectorAll('.ag-set-filter-list .ag-set-filter-item').forEach((item) => {
            const label = item.querySelector('.ag-checkbox-label')?.textContent?.trim();
            const checkbox = item.querySelector('input[type="checkbox"]');
            setTestId(checkbox, agTestIdFor.setFilterInstanceItem(spec, label));
        });

        filterRoot.querySelectorAll('.ag-filter-apply-panel button').forEach((button) => {
            setTestId(button, agTestIdFor.setFilterApplyPanelButton(spec, button.textContent));
        });

        filterRoot.querySelectorAll('.ag-filter-condition .ag-radio-button').forEach((radioButton) => {
            const label = radioButton.querySelector('.ag-radio-button-label')?.textContent;
            setTestId(
                radioButton.querySelector('input[type=radio]'),
                agTestIdFor.filterConditionRadioButton(spec, label)
            );
        });
    }

    private setupColumnDropArea(root: Element, source: 'panel' | 'toolbar'): void {
        root.querySelectorAll('.ag-column-drop').forEach((columnDrop) => {
            const dropAreaName = getColumnDropAreaName(columnDrop);
            setTestId(columnDrop, agTestIdFor.columnDropArea(source, dropAreaName));
            columnDrop.querySelectorAll('.ag-column-drop-cell').forEach((columnDropCell) => {
                const label = columnDropCell.querySelector('.ag-column-drop-cell-text')?.textContent;
                setTestId(
                    columnDropCell.querySelector('.ag-drag-handle'),
                    agTestIdFor.columnDropCellDragHandle(source, dropAreaName, label)
                );

                setTestId(
                    columnDropCell.querySelector('.ag-column-drop-cell-button .ag-icon-cancel'),
                    agTestIdFor.columnDropCellCancelButton(source, dropAreaName, label)
                );
                setTestId(
                    columnDropCell.querySelector('.ag-column-drop-cell-menu-button'),
                    agTestIdFor.columnDropCellMenuButton(source, dropAreaName, label)
                );
            });
        });
    }
}
