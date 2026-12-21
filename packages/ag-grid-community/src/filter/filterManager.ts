import { AgPromise } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { RowNode } from '../entities/rowNode';
import type { FilterChangedEvent, FilterChangedEventSourceType } from '../events';
import type { RowChanges } from '../gridChanges';
import { _getGroupAggFiltering } from '../gridOptionsUtils';
import type { AdvancedFilterModel } from '../interfaces/advancedFilterModel';
import type { IAdvancedFilterService } from '../interfaces/iAdvancedFilterService';
import type { Column } from '../interfaces/iColumn';
import type { WithoutGridCommon } from '../interfaces/iCommon';
import type { ColumnFilterState, FilterModel, IFilter } from '../interfaces/iFilter';
import type { IPinnedSectionCompHost } from '../interfaces/iPinnedSectionCompHost';
import type { IRowNode } from '../interfaces/iRowNode';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import { _mergeDeep } from '../utils/mergeDeep';
import type { ColumnFilterService } from './columnFilterService';
import type { QuickFilterService } from './quickFilterService';

const FILTER_OPTION_REACTIONS = {
    externalFilter: ['isExternalFilterPresent', 'doesExternalFilterPass'],
    groupAggFiltering: ['groupAggFiltering'],
    alwaysPassFilter: ['alwaysPassFilter'],
    // the Advanced Filter's columns, when it is registered
    advancedFilterColumns: ['includeHiddenColumnsInAdvancedFilter'],
} satisfies GridOptionReactions;
export type FilterOptionReactions = typeof FILTER_OPTION_REACTIONS;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class FilterManager extends BeanStub implements NamedBean {
    beanName = 'filterManager' as const;

    private quickFilter?: QuickFilterService;
    private advancedFilter: IAdvancedFilterService;
    private colFilter?: ColumnFilterService;
    public optionReactions: ReactionSlot<FilterOptionReactions>;

    public wireBeans(beans: BeanCollection): void {
        this.quickFilter = beans.quickFilter;
        this.advancedFilter = beans.advancedFilter;
        this.colFilter = beans.colFilter;
        this.optionReactions = beans.syncSvc.reactions.add(FILTER_OPTION_REACTIONS);
    }

    // A cached version of gridOptions.isExternalFilterPresent so its not called for every row
    private externalFilterPresent: boolean;
    /** The update's `filterChanged`, not raised yet, with its first source. */
    private listedEvent: WithoutGridCommon<FilterChangedEvent> | null = null;
    /** The columns of every change it joins, in their order. */
    private readonly listedColumns = new Set<Column>();

    private aggFiltering: boolean;

    private alwaysPassFilter?: (rowNode: IRowNode) => boolean;

    public postConstruct(): void {
        this.externalFilterPresent = this.isExternalFilterPresentCallback();
        this.updateAggFiltering();
        this.alwaysPassFilter = this.gos.get('alwaysPassFilter');
    }

    /**
     * Follows an options change after the quick filter: the filter options a call changed re-filter the rows once;
     * inside a column update, the rows refresh joins its own.
     */
    public applyOptions(): void {
        const fired = this.optionReactions.take();
        const advancedFilterChanged = !!fired.advancedFilterColumns && !!this.advancedFilter?.updateValidity();
        const groupAggFilteringFired = fired.groupAggFiltering;
        if (groupAggFilteringFired) {
            this.updateAggFiltering();
        }
        const alwaysPassFilterFired = fired.alwaysPassFilter;
        if (alwaysPassFilterFired) {
            this.alwaysPassFilter = this.gos.get('alwaysPassFilter');
        }
        const apiChanged = fired.externalFilter || alwaysPassFilterFired;
        if (advancedFilterChanged || apiChanged || groupAggFilteringFired) {
            // the event names the first of these that changed
            let source: FilterChangedEventSourceType | undefined;
            if (advancedFilterChanged) {
                source = 'advancedFilter';
            } else if (apiChanged) {
                source = 'api';
            }
            this.onFilterChanged({ source });
        }
    }

    private isExternalFilterPresentCallback() {
        const isFilterPresent = this.gos.getCallback('isExternalFilterPresent');
        return typeof isFilterPresent === 'function' && isFilterPresent({});
    }

    private doesExternalFilterPass(node: RowNode) {
        const doesFilterPass = this.gos.get('doesExternalFilterPass');
        return typeof doesFilterPass === 'function' && doesFilterPass(node);
    }

    public setFilterState(
        model: FilterModel | null,
        state: ColumnFilterState | null,
        source: FilterChangedEventSourceType = 'api'
    ) {
        if (this.isAdvFilterEnabled()) {
            return;
        }

        this.colFilter?.setState(model, state, source);
    }

    public setFilterModel(
        model: FilterModel | null,
        source: FilterChangedEventSourceType = 'api',
        skipWarning?: boolean
    ): void {
        this.beans.stateSvc?.applyInitialFilterState();
        if (this.isAdvFilterEnabled()) {
            if (!skipWarning) {
                this.warnAdvFilters();
            }
            return;
        }

        this.colFilter?.setModel(model, source);
    }

    public getFilterModel(): FilterModel {
        return this.colFilter?.getLatestModel() ?? {};
    }

    public getFilterState(): ColumnFilterState | undefined {
        return this.colFilter?.getState();
    }

    public isColumnFilterPresent(): boolean {
        return !!this.colFilter?.isFilterPresent();
    }

    public isAggregateFilterPresent(): boolean {
        return !!this.colFilter?.isAggFilterPresent();
    }

    public isChildFilterPresent(): boolean {
        return (
            this.isColumnFilterPresent() ||
            this.isQuickFilterPresent() ||
            this.externalFilterPresent ||
            this.isAdvFilterPresent()
        );
    }
    public isAnyFilterPresent(): boolean {
        return this.isChildFilterPresent() || this.isAggregateFilterPresent();
    }

    private isAdvFilterPresent(): boolean {
        return this.isAdvFilterEnabled() && this.advancedFilter.isFilterPresent();
    }

    /** Called by the Advanced Filter on a switch: on, the column filters go; off, its applied expression. */
    public onAdvFilterEnabledChanged(enabled: boolean): void {
        if (enabled) {
            if (this.colFilter?.disableFilters()) {
                this.onFilterChanged({ source: 'advancedFilter' });
            }
        } else if (this.advancedFilter?.isFilterPresent()) {
            this.advancedFilter.setModel(null);
            this.onFilterChanged({ source: 'advancedFilter' });
        }
    }

    public isAdvFilterEnabled(): boolean {
        return !!this.advancedFilter?.isEnabled();
    }

    public isAdvFilterHeaderActive(): boolean {
        return this.isAdvFilterEnabled() && this.advancedFilter.isHeaderActive();
    }

    /** Before an update's rows refresh, filters follow its columns: re-run once on a re-aggregation, show or hide. */
    public applyRowChanges(change: RowChanges, columnsVisible: boolean): void {
        this.colFilter?.applyRowChanges(change);
        // regenerated pivot value columns leave a filter classified against the old ones, whatever `groupAggFiltering`
        const reaggregates = change.pivot || ((change.values || change.pivotMode) && !!_getGroupAggFiltering(this.gos));
        if (reaggregates && this.isAnyFilterPresent()) {
            this.onFilterChanged();
        }
        if ((change.columnsLoaded || columnsVisible) && this.advancedFilter?.updateValidity()) {
            this.onFilterChanged({ source: 'advancedFilter' });
        }
        if (columnsVisible) {
            this.quickFilter?.refreshCols();
        }
    }

    /** In the update inferring the cell data types, before the rows load: the filters follow, the panel last. */
    public onDataTypesInferred(): void {
        this.colFilter?.onDataTypesInferred();
        this.advancedFilter?.onDataTypesInferred();
        this.beans.filterPanelSvc?.onDataTypesInferred();
    }

    /** Raises the update's one `filterChanged`: before its rows refresh, or the `modelUpdated` of one changing it. */
    public reportFilterChanged(): void {
        const event = this.listedEvent;
        if (event === null) {
            return;
        }
        this.listedEvent = null;
        const listedColumns = this.listedColumns;
        event.columns = Array.from(listedColumns);
        listedColumns.clear();
        this.eventSvc.dispatchEvent(event);
    }

    /** Joins a change to the update's event: a data change, or a floating filter's, only while every change is one. */
    private listFilterChanged(event: WithoutGridCommon<FilterChangedEvent>): void {
        const listedColumns = this.listedColumns;
        const columns = event.columns;
        for (let i = 0, len = columns.length; i < len; ++i) {
            listedColumns.add(columns[i]);
        }
        const listed = this.listedEvent;
        if (listed === null) {
            this.listedEvent = event;
            return;
        }
        if (!event.afterDataChange) {
            listed.afterDataChange = undefined;
        }
        if (!event.afterFloatingFilter) {
            listed.afterFloatingFilter = undefined;
        }
    }

    /** Records a filter change for the rows refresh: `modelChanged` unless after a data change. */
    public recordFilterChange(modelChanged: boolean, primary: boolean): void {
        const rowChanges = this.beans.syncSvc.changes.rowChanges;
        rowChanges.filter = true;
        rowChanges.filterModel ||= modelChanged;
        rowChanges.primaryFilter ||= primary;
    }

    /** The rows were just filtered: the changes recorded before are applied, by the running refresh when one runs. */
    public onRowsFiltered(): void {
        const syncSvc = this.beans.syncSvc;
        const pending = syncSvc.changes.rowChanges;
        if (!pending.filter) {
            return;
        }
        pending.filterModel = false;
        pending.primaryFilter = false;
        const refreshing = syncSvc.refreshingChange;
        if (refreshing !== null && refreshing !== pending) {
            refreshing.filter = true;
            pending.filter = false;
        }
    }

    public onFilterChanged(
        params: {
            source?: FilterChangedEventSourceType;
            additionalEventAttributes?: any;
            column?: AgColumn;
            columns?: AgColumn[];
        } = {}
    ): void {
        const { source, additionalEventAttributes, columns = [] } = params;
        this.externalFilterPresent = this.isExternalFilterPresentCallback();
        // the column filter events reach their listeners before the rows are filtered, so the update opens after them
        (this.colFilter ? this.colFilter.updateBeforeFilterChanged(params) : AgPromise.resolve()).then(() => {
            const filterChangedEvent: WithoutGridCommon<FilterChangedEvent> = {
                source,
                type: 'filterChanged',
                columns,
            };
            if (additionalEventAttributes) {
                _mergeDeep(filterChangedEvent, additionalEventAttributes);
            }
            const syncSvc = this.beans.syncSvc;
            syncSvc.beginUpdate();
            try {
                this.listFilterChanged(filterChangedEvent);
                const primary = columns.length === 0 || columns.some((col) => col.primary);
                this.recordFilterChange(!filterChangedEvent.afterDataChange, primary);
            } finally {
                syncSvc.endUpdate();
            }
        });
    }

    /** Cells the rows refresh of a filter change redraws do not flash: the user changed the filter, not the data. */
    public isSuppressFlashingCellsBecauseFiltering(): boolean {
        return !!this.beans.syncSvc.refreshingChange?.filterModel && !this.gos.get('allowShowChangeAfterFilter');
    }

    private isQuickFilterPresent(): boolean {
        return !!this.quickFilter?.isFilterPresent();
    }

    private updateAggFiltering(): void {
        this.aggFiltering = !!_getGroupAggFiltering(this.gos);
    }

    public isAggregateQuickFilterPresent(): boolean {
        return this.isQuickFilterPresent() && this.shouldApplyQuickFilterAfterAgg();
    }

    private isNonAggregateQuickFilterPresent(): boolean {
        return this.isQuickFilterPresent() && !this.shouldApplyQuickFilterAfterAgg();
    }

    private shouldApplyQuickFilterAfterAgg(): boolean {
        return (
            (this.aggFiltering || this.beans.colModel.pivotMode) && !this.gos.get('applyQuickFilterBeforePivotOrAgg')
        );
    }

    public doesRowPassAggregateFilters(params: { rowNode: RowNode; colIdToSkip?: string }): boolean {
        const { rowNode } = params;

        if (this.alwaysPassFilter?.(rowNode)) {
            return true;
        }

        // check quick filter
        if (this.isAggregateQuickFilterPresent() && !this.quickFilter!.doesRowPass(rowNode)) {
            return false;
        }

        if (this.isAggregateFilterPresent() && !this.colFilter!.doFiltersPass(rowNode, params.colIdToSkip, true)) {
            return false;
        }

        // got this far, all filters pass
        return true;
    }

    public doesRowPassFilter(rowNode: RowNode, colIdToSkip?: string): boolean {
        if (this.alwaysPassFilter?.(rowNode)) {
            return true;
        }

        // the row must pass ALL of the filters, so if any of them fail,
        // we return true. that means if a row passes the quick filter,
        // but fails the column filter, it fails overall
        // first up, check quick filter
        if (this.isNonAggregateQuickFilterPresent() && !this.quickFilter!.doesRowPass(rowNode)) {
            return false;
        }

        // secondly, give the client a chance to reject this row
        if (this.externalFilterPresent && !this.doesExternalFilterPass(rowNode)) {
            return false;
        }

        // lastly, check column filter
        if (this.isColumnFilterPresent() && !this.colFilter!.doFiltersPass(rowNode, colIdToSkip)) {
            return false;
        }

        if (this.isAdvFilterPresent() && !this.advancedFilter.doesFilterPass(rowNode)) {
            return false;
        }

        // got this far, all filters pass
        return true;
    }

    // for group filters, can change dynamically whether they are allowed or not
    public isFilterAllowed(column: AgColumn): boolean {
        if (this.isAdvFilterEnabled()) {
            return false;
        }
        return !!this.colFilter?.isFilterAllowed(column);
    }

    public getAdvFilterModel(): AdvancedFilterModel | null {
        return this.isAdvFilterEnabled() ? this.advancedFilter.getLatestModel() : null;
    }

    public setAdvFilterModel(
        expression: AdvancedFilterModel | null | undefined,
        source: FilterChangedEventSourceType = 'api'
    ): void {
        if (!this.isAdvFilterEnabled()) {
            return;
        }
        this.beans.stateSvc?.applyInitialFilterState();
        this.advancedFilter.setModelOrDefer(expression ?? null, source);
    }

    public toggleAdvFilterBuilder(show: boolean, source: 'api' | 'ui'): void {
        if (!this.isAdvFilterEnabled()) {
            return;
        }
        this.advancedFilter.getCtrl().toggleFilterBuilder({ source, force: show });
    }

    public hasFloatingFilters(): boolean {
        if (this.isAdvFilterEnabled()) {
            return false;
        }
        return !!this.colFilter?.hasFloatingFilters();
    }

    public getColumnFilterInstance<TFilter = IFilter>(key: string | AgColumn): Promise<TFilter | null | undefined> {
        if (this.isAdvFilterEnabled()) {
            this.warnAdvFilters();
            return Promise.resolve(undefined);
        }
        return this.colFilter?.getFilterInstance(key) ?? Promise.resolve(undefined);
    }

    private warnAdvFilters(): void {
        // Column Filter API methods have been disabled as Advanced Filters are enabled
        this.warn(68);
    }

    public mountAdvFilterTopSectionComp(host: IPinnedSectionCompHost): void {
        this.advancedFilter?.getCtrl().mountTopSectionComp(host);
    }

    public getHeaderRowCount(): number {
        return this.isAdvFilterHeaderActive() ? 1 : 0;
    }

    public getHeaderHeight(): number {
        return this.isAdvFilterHeaderActive() ? this.advancedFilter.getCtrl().getHeaderHeight() : 0;
    }

    public setColumnFilterModel(key: string | AgColumn, model: any): Promise<void> {
        this.beans.stateSvc?.applyInitialFilterState();
        if (this.isAdvFilterEnabled()) {
            this.warnAdvFilters();
            return Promise.resolve();
        }
        return this.colFilter?.setModelForColumn(key, model) ?? Promise.resolve();
    }
}
