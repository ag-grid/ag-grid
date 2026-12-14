import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import type { Component, ComponentSelector } from '../widgets/component';
import { PaginationSelector } from './paginationComp';

const DEFAULT_PAGE_SIZE = 100;

type PageSizeSource = 'autoCalculated' | 'pageSizeSelector' | 'initialState' | 'panel' | 'gridOptions';

/** The options it applies before the rows refresh of their call, which reads its pages. */
const PAGINATION_OPTION_REACTIONS = {
    active: ['pagination'],
    pageSize: ['paginationPageSize'],
    panels: ['paginationPanels'],
} satisfies GridOptionReactions;

export class PaginationService extends BeanStub implements NamedBean {
    beanName = 'pagination' as const;

    public optionReactions: ReactionSlot<typeof PAGINATION_OPTION_REACTIONS>;

    private active: boolean;
    private paginateChildRows: boolean;

    // We should track all the different sources of page size, as we can fall back to the next one if one is missing.
    // or if user preferences change (Example: disabling auto page size option should mean we get page size from
    // page size selector value - if a value was previously selected .. otherwise fall back to initial state value).
    // IMPORTANT: We should always use this.pageSize getter to get the page size instead of accessing
    // directly to these variables, as the getter takes care of returning the correct value based on precedence.
    private pageSizeAutoCalculated?: number; // When paginationAutoPageSize = true or when the pages panel is disabled
    private pageSizeFromPageSizeSelector?: number; // When user selects page size from page size selector.
    private pageSizeFromInitialState?: number; // When the initial grid state is loaded, and a page size rehydrated
    private pageSizeFromPanel?: number; // When the pageSize pagination panel config sets paginationPageSize.
    private pageSizeFromGridOptions?: number; // When user sets gridOptions.paginationPageSize.

    private totalPages: number;
    private currentPage = 0;

    private topDisplayedRowIndex = 0;
    private bottomDisplayedRowIndex = 0;

    private masterRowCount: number = 0;

    /** Set by an options call, until the pages are calculated again: by the call's rows refresh, else its report. */
    private pagesStale = false;
    /** An options call changed the page size: its report says so. */
    private newPageSizeOwed = false;
    /** An options call went back to the first page: the report of its rows refresh, else its own, says so. */
    private newPageOwed = false;

    public postConstruct() {
        const gos = this.gos;
        this.active = gos.get('pagination');
        this.pageSizeFromGridOptions = gos.get('paginationPageSize');
        this.pageSizeFromPanel = this.getPanelPageSize();
        this.paginateChildRows = this.isPaginateChildRows();
    }

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(PAGINATION_OPTION_REACTIONS);
    }

    /** Called before any rows refresh of the call, which calculates the pages it sets; see {@link reportOptions}. */
    public applyOptions(): void {
        const fired = this.optionReactions.take();
        const gos = this.gos;
        const pageSize = this.pageSize;
        const active = this.active;
        if (fired.active) {
            this.active = gos.get('pagination');
        }
        if (fired.pageSize) {
            this.storePageSize(gos.get('paginationPageSize'), 'gridOptions');
        }
        if (fired.panels) {
            const panelPageSize = this.getPanelPageSize();
            if (panelPageSize !== this.pageSizeFromPanel) {
                this.storePageSize(panelPageSize, 'panel');
            }
        }
        const pageSizeChanged = pageSize !== this.pageSize;
        // a panel or page size the effective one ignores changes no page
        this.pagesStale ||= pageSizeChanged || active !== this.active;
        this.newPageSizeOwed ||= pageSizeChanged;
    }

    /** Called after an update that set options or a page size: calculates the pages no refresh did, and reports. */
    public reportOptions(): void {
        const newPageSize = this.newPageSizeOwed;
        const newPage = this.newPageOwed;
        if (this.pagesStale) {
            this.calculatePages();
        } else if (!newPageSize && !newPage) {
            return;
        }
        this.newPageSizeOwed = false;
        this.newPageOwed = false;
        // a size alone keeps the rendered rows, otherwise every time grid is resized, we would destroy all the rows
        this.beans.pageBounds.onPageChanged({ newPage, newPageSize, keepRenderedRows: !newPage }, false);
    }

    public getPaginationSelector(): ComponentSelector<Component> {
        return PaginationSelector;
    }

    private isPaginateChildRows(): boolean {
        const gos = this.gos;
        const shouldPaginate =
            gos.get('groupHideParentOfSingleChild') ||
            // following two properties deprecated v32.3.0
            gos.get('groupRemoveSingleChildren') ||
            gos.get('groupRemoveLowestSingleChildren');
        if (shouldPaginate) {
            return true;
        }
        return gos.get('paginateChildRows');
    }

    private getPanelPageSize(): number | undefined {
        const panels = this.gos.get('paginationPanels');
        if (!panels) {
            return undefined;
        }
        for (let i = 0, len = panels.length; i < len; ++i) {
            const panel = panels[i];
            if (typeof panel === 'object' && panel.type === 'pageSize') {
                return panel.paginationPageSize;
            }
        }
        return undefined;
    }

    public goToPage(page: number): void {
        if (!this.changePage(page)) {
            return;
        }
        this.beans.pageBounds.onPageChanged({ newPage: true }, false);
    }

    /** Moves to `page` and calculates the pages, unreported; false when inactive or already there. */
    private changePage(page: number): boolean {
        const currentPage = this.currentPage;
        if (!this.active || typeof currentPage !== 'number') {
            return false;
        }
        this.beans.stateSvc?.onPageRequested();
        if (currentPage === page) {
            return false;
        }

        const { editSvc } = this.beans;

        if (editSvc?.isEditing()) {
            if (editSvc.isBatchEditing()) {
                editSvc.cleanupEditors();
            } else {
                editSvc.stopEditing(undefined, { source: 'api' });
            }
        }

        this.currentPage = page;
        this.calculatePages();
        return true;
    }

    public goToPageWithIndex(index: number): void {
        if (!this.active) {
            return;
        }

        let adjustedIndex = index;
        if (!this.paginateChildRows) {
            adjustedIndex = this.beans.rowModel.getTopLevelIndexFromDisplayedIndex?.(index) ?? index;
        }

        this.goToPage(Math.floor(adjustedIndex / this.pageSize));
    }

    public isRowInPage(rowIndex: number): boolean {
        if (!this.active) {
            return true;
        }
        return rowIndex >= this.topDisplayedRowIndex && rowIndex <= this.bottomDisplayedRowIndex;
    }

    public getCurrentPage(): number {
        return this.currentPage;
    }

    public goToNextPage(): void {
        this.goToPage(this.currentPage + 1);
    }

    public goToPreviousPage(): void {
        this.goToPage(this.currentPage - 1);
    }

    public goToFirstPage(): void {
        this.goToPage(0);
    }

    public goToLastPage(): void {
        this.goToPage(Math.max(0, this.totalPages - 1));
    }

    public getPageSize(): number {
        return this.pageSize;
    }

    public getTotalPages(): number {
        return this.totalPages;
    }

    /** This is only for state setting before data has been loaded */
    public setPage(page: number): void {
        this.currentPage = page;
    }

    private get pageSize(): number {
        const {
            pageSizeAutoCalculated,
            pageSizeFromInitialState,
            pageSizeFromPanel,
            pageSizeFromGridOptions,
            pageSizeFromPageSizeSelector,
            gos,
        } = this;

        // Explicitly check for autosize status as this can be set to false before the calculated value is cleared.
        // Due to a race condition in when event listeners are added.
        const autoValue = gos.get('paginationAutoPageSize') ? pageSizeAutoCalculated : undefined;
        return (
            autoValue ??
            pageSizeFromPageSizeSelector ??
            pageSizeFromInitialState ??
            pageSizeFromPanel ??
            pageSizeFromGridOptions ??
            DEFAULT_PAGE_SIZE
        );
    }

    public calculatePages(): void {
        this.pagesStale = false;
        if (this.active) {
            if (this.paginateChildRows) {
                this.calculatePagesAllRows();
            } else {
                this.calculatePagesMasterRowsOnly();
            }
        } else {
            this.calculatedPagesNotActive();
        }
        this.beans.pageBounds.calculateBounds(this.topDisplayedRowIndex, this.bottomDisplayedRowIndex);
    }

    public unsetAutoCalculatedPageSize(): void {
        if (this.pageSizeAutoCalculated === undefined) {
            return;
        }
        const oldPageSize = this.pageSizeAutoCalculated;

        this.pageSizeAutoCalculated = undefined;

        if (this.pageSize === oldPageSize) {
            return;
        }

        this.calculatePages();
        this.beans.pageBounds.onPageChanged({ newPage: false, newPageSize: true }, false);
    }

    public setPageSize(size: number | undefined, source: PageSizeSource): void {
        const currentSize = this.pageSize;
        this.storePageSize(size, source);
        if (source === 'pageSizeSelector') {
            this.goToFirstPage();
        }
        if (currentSize !== this.pageSize) {
            this.calculatePages();
            this.beans.pageBounds.onPageChanged({ newPage: false, newPageSize: true, keepRenderedRows: true }, false);
        }
    }

    /** Stores a page size before the update's rows refresh, which paginates with it; see {@link reportOptions}. */
    public owePageSize(size: number, source: PageSizeSource): void {
        const pageSize = this.pageSize;
        this.storePageSize(size, source);
        if (pageSize !== this.pageSize) {
            this.pagesStale = true;
            this.newPageSizeOwed = true;
        }
    }

    /** Whether the update owes a report of its page size, which the caller's `paginationChanged` now gives. */
    public takeNewPageSize(): boolean {
        const owed = this.newPageSizeOwed;
        this.newPageSizeOwed = false;
        return owed;
    }

    /** Whether the update owes a report of its return to the first page, which the caller's event now gives. */
    public takeNewPage(): boolean {
        const owed = this.newPageOwed;
        this.newPageOwed = false;
        return owed;
    }

    private storePageSize(size: number | undefined, source: PageSizeSource): void {
        switch (source) {
            case 'autoCalculated':
                this.pageSizeAutoCalculated = size;
                break;
            case 'pageSizeSelector':
                this.pageSizeFromPageSizeSelector = size;
                break;
            case 'initialState':
                this.pageSizeFromInitialState = size;
                break;
            case 'panel':
                this.pageSizeFromPanel = size;
                this.applyExplicitPageSize(size);
                break;
            case 'gridOptions':
                this.pageSizeFromGridOptions = size;
                this.applyExplicitPageSize(size);
                break;
        }
    }

    // Only a concrete page size overrides the user's selector/initial-state choice. When the override
    // is removed (size undefined), keep those values so the previously selected page size is preserved.
    private applyExplicitPageSize(size: number | undefined): void {
        if (size === undefined) {
            return;
        }
        this.pageSizeFromInitialState = undefined;
        this.pageSizeFromPageSizeSelector = undefined;
        // reported by the call's rows refresh, which reads the new rows, else by its report
        this.newPageOwed = this.changePage(0) || this.newPageOwed;
    }

    private setZeroRows(): void {
        this.masterRowCount = 0;
        this.topDisplayedRowIndex = 0;
        this.bottomDisplayedRowIndex = -1;
        this.currentPage = 0;
        this.totalPages = 0;
    }

    private adjustCurrentPageIfInvalid() {
        const totalPages = this.totalPages;
        if (this.currentPage >= totalPages) {
            this.currentPage = totalPages - 1;
        }

        const currentPage = this.currentPage;

        if (!Number.isFinite(Number(currentPage)) || Number.isNaN(Number(currentPage)) || currentPage < 0) {
            this.currentPage = 0;
        }
    }

    private calculatePagesMasterRowsOnly(): void {
        const rowModel = this.beans.rowModel;

        const masterRowCount = rowModel.getTopLevelRowCount();
        this.masterRowCount = masterRowCount;

        // we say <=0 (rather than =0) as viewport returns -1 when no rows
        if (masterRowCount <= 0) {
            this.setZeroRows();
            return;
        }

        const pageSize = this.pageSize;

        const masterLastRowIndex = masterRowCount - 1;
        this.totalPages = Math.floor(masterLastRowIndex / pageSize) + 1;

        this.adjustCurrentPageIfInvalid();

        // Read `currentPage` only after `adjustCurrentPageIfInvalid()`, as it may clamp the current
        // page (e.g. when jumping to the last page). Using the pre-clamp value here computes the
        // wrong row bounds and can leave the viewport stuck, so keep this read below the adjust call.
        const currentPage = this.currentPage;

        const masterPageStartIndex = pageSize * currentPage;
        let masterPageEndIndex = pageSize * (currentPage + 1) - 1;

        if (masterPageEndIndex > masterLastRowIndex) {
            masterPageEndIndex = masterLastRowIndex;
        }

        this.topDisplayedRowIndex = rowModel.getTopLevelRowDisplayedIndex(masterPageStartIndex);

        if (masterPageEndIndex === masterLastRowIndex) {
            // if showing the last master row, then we want to show the very last row of the model
            this.bottomDisplayedRowIndex = rowModel.getRowCount() - 1;
        } else {
            const firstIndexNotToShow = rowModel.getTopLevelRowDisplayedIndex(masterPageEndIndex + 1);
            // this gets the index of the last child - eg current row is open, we want to display all children,
            // the index of the last child is one less than the index of the next parent row.
            this.bottomDisplayedRowIndex = firstIndexNotToShow - 1;
        }
    }

    public getMasterRowCount(): number {
        return this.masterRowCount;
    }

    private calculatePagesAllRows(): void {
        const masterRowCount = this.beans.rowModel.getRowCount();
        this.masterRowCount = masterRowCount;

        if (masterRowCount === 0) {
            this.setZeroRows();
            return;
        }

        const pageSize = this.pageSize;
        const maxRowIndex = masterRowCount - 1;
        this.totalPages = Math.floor(maxRowIndex / pageSize) + 1;

        this.adjustCurrentPageIfInvalid();

        // Read `currentPage` only after `adjustCurrentPageIfInvalid()`, as it may clamp the current
        // page (e.g. when jumping to the last page). Using the pre-clamp value here computes the
        // wrong row bounds and can leave the viewport stuck, so keep this read below the adjust call.
        const currentPage = this.currentPage;
        this.topDisplayedRowIndex = pageSize * currentPage;
        this.bottomDisplayedRowIndex = pageSize * (currentPage + 1) - 1;

        if (this.bottomDisplayedRowIndex > maxRowIndex) {
            this.bottomDisplayedRowIndex = maxRowIndex;
        }
    }

    private calculatedPagesNotActive(): void {
        // when pagination is not active we don't use any page size variables,
        // however need to unset this so if enabled we recalculate.
        this.setPageSize(undefined, 'autoCalculated');
        this.totalPages = 1;
        this.currentPage = 0;
        this.topDisplayedRowIndex = 0;
        this.bottomDisplayedRowIndex = this.beans.rowModel.getRowCount() - 1;
    }
}
