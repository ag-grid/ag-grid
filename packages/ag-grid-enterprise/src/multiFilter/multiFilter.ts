import { LocalEventService, _removeFromArray } from 'ag-stack';

import type {
    AgColumn,
    AgFilterHandlerBaseParams,
    BaseFilterParams,
    FilterAction,
    FilterDisplayParams,
    FilterDisplayState,
    FilterGetValueFunc,
    FilterHandler,
    FilterWrapperParams,
    IDoesFilterPassParams,
    IFilter,
    IFilterComp,
    IMultiFilter,
    IMultiFilterDef,
    IMultiFilterModel,
    IProvidedFilter,
    IRowNode,
    LegacyFilterMethods,
    MultiFilterParams,
    ProvidedFilterModel,
    ResolvedFilter,
    UserCompDetails,
} from 'ag-grid-community';
import {
    AgPromise,
    FilterWrapperComp,
    ProvidedFilter,
    _getFilterModel,
    _isFilterCompActive,
    _legacyFilterMethods,
    _refreshFilterUi,
    _refreshHandlerAndUi,
    _resolveFilter,
    _updateFilterModel,
    _warnLegacyFilterMode,
} from 'ag-grid-community';

import type { BaseFilterComponent } from './baseMultiFilter';
import { BaseMultiFilter } from './baseMultiFilter';
import {
    DEFAULT_CHILD_FILTER,
    getFilterModelForIndex,
    getMultiFilterDefs,
    multiFilterChildrenChanged,
} from './multiFilterUtil';

interface MultiFilterWrapper {
    filter: IFilterComp;
    comp: BaseFilterComponent;
    /** only set for handlers */
    filterParams?: FilterDisplayParams;
    handler?: FilterHandler;
    handlerParams?: AgFilterHandlerBaseParams;
    /** only set for handlers */
    model?: any;
    state?: FilterDisplayState;
    /** A ui rebuilt for new params, installed only if nothing newer took its place while it loaded. */
    pendingUi: AgPromise<IFilterComp> | undefined;
}

/**
 * The Multi Filter instance created when `enableFilterHandlers` is not `true`.
 * @deprecated v37 Use `enableFilterHandlers`, with which the grid creates a different instance and manages the model. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/).
 */
export class MultiFilter extends BaseMultiFilter<MultiFilterWrapper> implements IFilterComp, IMultiFilter {
    public readonly filterType = 'multi' as const;

    private params: MultiFilterParams;
    private wrappers: (MultiFilterWrapper | null)[] = [];
    private filterChangedCallback: ((additionalEventAttributes?: any) => void) | null;
    private readonly activeFilterIndices: number[] = [];

    private readonly afterFiltersReadyFuncs: (() => void)[] = [];

    /** The grid calls these, so that the public methods report only the application's calls. */
    public readonly gridMethods: LegacyFilterMethods<MultiFilter> = {
        isFilterActive: () => this.isFilterActiveInternal(),
        doesFilterPass: (params, indexToSkip) => this.doesFilterPassInternal(params, indexToSkip),
        getModelFromUi: () => this.getModelFromUiInternal(),
        getModel: () => this.getModelInternal(),
        setModel: (model) => this.setModelInternal(model),
        applyModel: (source) => this.applyModelInternal(source),
    };

    public init(params: MultiFilterParams): AgPromise<void> {
        this.params = params;
        this.filterDefs = getMultiFilterDefs(params);

        const beans = this.beans;
        this.warnIfButtons(params);
        const column = params.column as AgColumn;
        const initialModel = _getFilterModel(beans.colFilter!.model, column.getColId());

        const { filterChangedCallback } = params;

        this.filterChangedCallback = filterChangedCallback;

        // this filter's own definition, as a Selectable Filter records its choice's getter only after a refresh
        const parent = _resolveFilter(beans, column);
        const filterPromises = this.filterDefs.map((filterDef, index) =>
            this.createFilter(filterDef, index, initialModel, parent)
        );

        // we have to refresh the GUI here to ensure that Angular components are not rendered in odd places
        return new AgPromise<void>((resolve) => {
            AgPromise.all(filterPromises).then((wrappers) => {
                this.wrappers = wrappers!;
                this.refreshGui('columnMenu').then(() => {
                    resolve();
                });
            });
        }).then(() => {
            for (const f of this.afterFiltersReadyFuncs) {
                f();
            }
            this.afterFiltersReadyFuncs.length = 0;
        });
    }

    public refresh(params: MultiFilterParams): boolean {
        const newDefs = getMultiFilterDefs(params);
        if (multiFilterChildrenChanged(this.filterDefs, newDefs)) {
            return false;
        }
        // `filterDefs` is deliberately not updated: the gui is built from it once, so fresh defs beside a
        // stale gui would misreport each child's `display` to `afterGuiAttached`.
        this.params = params;
        this.warnIfButtons(params);
        const { beans, wrappers } = this;
        const colFilter = beans.colFilter!;
        const column = params.column as AgColumn;
        const parent = _resolveFilter(beans, column);
        for (let i = 0, len = wrappers.length; i < len; ++i) {
            const wrapper = wrappers[i];
            const handler = wrapper?.handler;
            if (!handler) {
                continue;
            }
            const resolved = _resolveFilter(beans, column, newDefs[i], DEFAULT_CHILD_FILTER, parent);
            const { onModelChange, doesRowPassOtherFilter } = wrapper.handlerParams!;
            const handlerParams: AgFilterHandlerBaseParams = {
                ...colFilter.createHandlerParamsForDef(column, resolved),
                onModelChange,
                doesRowPassOtherFilter,
            };
            // the ui keeps the callbacks its wrapper was built around and takes the new params
            const { getHandler, onStateChange, onAction } = wrapper.filterParams!;
            const filterParams = colFilter.createFilterComp(
                column,
                resolved,
                (defaultParams) => ({
                    ...this.createChildParams(defaultParams, true, handlerParams.getValue, i),
                    onModelChange,
                    getHandler,
                    onStateChange,
                    onAction,
                }),
                true,
                'colDef'
            )!.compDetails.params;
            this.warnIfButtons(filterParams);
            // stored first, as reconciling the model inside `refresh` refreshes the child from the wrapper
            wrapper.handlerParams = handlerParams;
            wrapper.filterParams = filterParams;
            // a child cannot be rebuilt on its own, so one refusing the new params recreates the whole filter
            if (handler.refresh?.({ ...handlerParams, model: wrapper.model ?? null, source: 'colDef' }) === false) {
                return false;
            }
            const model = wrapper.model ?? null;
            const state = wrapper.state ?? { model };
            // a ui taking these params supersedes a rebuild still loading from older ones
            wrapper.pendingUi = undefined;
            if (wrapper.filter.refresh?.({ ...filterParams, model, state, source: 'colDef' }) === false) {
                this.recreateChildUi(wrapper, i, resolved);
            }
        }
        return true;
    }

    /** A child ui that cannot take new params is rebuilt around its handler, which keeps the model. */
    private recreateChildUi(wrapper: MultiFilterWrapper, index: number, resolved: ResolvedFilter): void {
        const { handler, handlerParams } = wrapper;
        const model = wrapper.model ?? null;
        let createWrapperComp: ((filter: IFilterComp<any> | null) => FilterWrapperComp) | undefined;
        const { compDetails, createFilterUi } = this.beans.colFilter!.createFilterComp(
            this.params.column as AgColumn,
            resolved,
            (defaultParams) => {
                const params = this.createChildParams(defaultParams, true, handlerParams!.getValue, index);
                createWrapperComp = this.updateDisplayParams(
                    params as unknown as FilterDisplayParams,
                    index,
                    model,
                    () => compDetails,
                    () => handler!,
                    handlerParams!.onModelChange
                );
                return params;
            },
            true,
            'colDef'
        )!;
        const pendingUi = createFilterUi();
        wrapper.pendingUi = pendingUi;
        void pendingUi.then((filter) => {
            if (wrapper.pendingUi !== pendingUi || this.wrappers[index] !== wrapper || !this.isAlive()) {
                this.destroyBean(filter);
                return;
            }
            wrapper.pendingUi = undefined;
            const oldFilter = wrapper.filter;
            const filterParams = compDetails.params;
            wrapper.filter = filter!;
            wrapper.comp = createWrapperComp!(filter);
            wrapper.filterParams = filterParams;
            wrapper.state = { model };
            this.destroyBean(oldFilter);
            // a framework ui can resolve after the model moved on
            const currentModel = wrapper.model ?? null;
            if (currentModel !== model) {
                wrapper.state = { model: currentModel };
                _refreshFilterUi(filter as any, filterParams, currentModel, wrapper.state, 'api');
            }
            this.refreshChildGui();
        });
    }

    /** @deprecated v37 Use `enableFilterHandlers` and check `api.getColumnFilterModel(column) != null` instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public isFilterActive(): boolean {
        _warnLegacyFilterMode(this.beans, 347);
        return this.isFilterActiveInternal();
    }

    private isFilterActiveInternal(): boolean {
        return this.wrappers.some((wrapper) => this.isChildActive(wrapper));
    }

    private isChildActive(wrapper: MultiFilterWrapper | null | undefined): boolean {
        if (!wrapper) {
            return false;
        }
        const { filter, handler, model } = wrapper;
        if (handler) {
            return model != null;
        }
        return _isFilterCompActive(this.beans, filter);
    }

    public getLastActiveFilterIndex(): number | null {
        const { activeFilterIndices, wrappers } = this;
        // a child component's own `setModel` changes its model without telling this filter
        for (let i = activeFilterIndices.length - 1; i >= 0; --i) {
            const index = activeFilterIndices[i];
            if (this.isChildActive(wrappers[index])) {
                return index;
            }
        }
        return null;
    }

    /** @deprecated v37 Use `enableFilterHandlers` and call `doesFilterPass()` on the handler from `api.getColumnFilterHandler()` instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public doesFilterPass(params: IDoesFilterPassParams, indexToSkip?: number): boolean {
        _warnLegacyFilterMode(this.beans, 347);
        return this.doesFilterPassInternal(params, indexToSkip);
    }

    private doesFilterPassInternal(params: IDoesFilterPassParams, indexToSkip?: number): boolean {
        return this.wrappers.every((wrapper, index) => {
            if (!wrapper || (indexToSkip != null && index === indexToSkip)) {
                return true;
            }
            const { handler, filter, model } = wrapper;
            if (handler) {
                return (
                    model == null ||
                    handler.doesFilterPass({
                        ...params,
                        model,
                        handlerParams: wrapper.handlerParams!,
                    })
                );
            }
            // Runs per row, so it skips the #67 warning `_isFilterCompActive` gives a child without isFilterActive.
            const childMethods = _legacyFilterMethods(filter);
            return !childMethods.isFilterActive?.() || childMethods.doesFilterPass(params);
        });
    }

    /** @deprecated v37 Use `enableFilterHandlers` and `api.getColumnFilterModel(column, true)`, which returns the unapplied model, instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public getModelFromUi(): IMultiFilterModel | null {
        _warnLegacyFilterMode(this.beans, 347);
        return this.getModelFromUiInternal();
    }

    private getModelFromUiInternal(): IMultiFilterModel | null {
        const model: IMultiFilterModel = {
            filterType: this.filterType,
            filterModels: this.wrappers.map((wrapper) => {
                if (!wrapper) {
                    return null;
                }
                const filter = wrapper.filter as IFilterComp & Pick<IProvidedFilter, 'getModelFromUi'>;

                if (typeof filter.getModelFromUi === 'function') {
                    return _legacyFilterMethods(filter).getModelFromUi();
                }

                return null;
            }),
        };

        return model;
    }

    /** @deprecated v37 Use `enableFilterHandlers` and the grid filter model API (`api.getColumnFilterModel`) instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public getModel(): ProvidedFilterModel | null {
        _warnLegacyFilterMode(this.beans, 347);
        return this.getModelInternal();
    }

    private getModelInternal(): ProvidedFilterModel | null {
        if (!this.isFilterActiveInternal()) {
            return null;
        }

        const model: IMultiFilterModel = {
            filterType: this.filterType,
            filterModels: this.wrappers.map((wrapper) => {
                if (!wrapper) {
                    return null;
                }
                const { filter, handler, model } = wrapper;
                if (handler) {
                    return model;
                }
                return _isFilterCompActive(this.beans, filter) ? _legacyFilterMethods(filter).getModel() : null;
            }),
        };

        return model;
    }

    /** @deprecated v37 Use `enableFilterHandlers` and the grid filter model API (`api.setColumnFilterModel`) instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public setModel(model: IMultiFilterModel | null): AgPromise<void> {
        _warnLegacyFilterMode(this.beans, 347);
        return this.setModelInternal(model);
    }

    private setModelInternal(model: IMultiFilterModel | null): AgPromise<void> {
        const setFilterModel = (filter: IFilterComp, filterModel: any) => {
            return new AgPromise<void>((resolve) => {
                const promise = _legacyFilterMethods(filter).setModel(filterModel);
                if (promise) {
                    promise.then(resolve);
                } else {
                    resolve();
                }
            });
        };

        const promises: AgPromise<void>[] = [];

        this.wrappers.forEach((wrapper, index) => {
            if (!wrapper) {
                return;
            }
            const modelForFilter = getFilterModelForIndex(model, index);
            const { filter, filterParams, handler, handlerParams, state } = wrapper;
            if (handler) {
                const newState = {
                    model: modelForFilter,
                    state: state?.state,
                };
                wrapper.state = newState;
                wrapper.model = modelForFilter;
                promises.push(
                    _refreshHandlerAndUi(
                        // a child refusing the model has refreshed its ui with the one it stored instead
                        () =>
                            AgPromise.resolve(
                                wrapper.state === newState
                                    ? { filter: filter as any, filterParams: filterParams as any }
                                    : undefined
                            ),
                        handler,
                        handlerParams!,
                        modelForFilter,
                        newState,
                        'api'
                    ).then(() => {
                        this.updateActiveListForHandler(index, wrapper.model);
                    })
                );
            } else {
                promises.push(
                    setFilterModel(filter, modelForFilter).then(() => {
                        this.updateActiveListForFilter(index, filter);
                    })
                );
            }
        });
        return AgPromise.all(promises).then(() => {});
    }

    /** @deprecated v37 Use `enableFilterHandlers` and `api.doFilterAction({ colId, action: 'apply' })` instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public applyModel(source?: 'api' | 'ui' | 'rowDataUpdated'): boolean {
        _warnLegacyFilterMode(this.beans, 347);
        return this.applyModelInternal(source);
    }

    private applyModelInternal(source: 'api' | 'ui' | 'rowDataUpdated' = 'api'): boolean {
        let result = false;

        for (const wrapper of this.wrappers) {
            if (wrapper) {
                const filter = wrapper.filter;
                if (filter instanceof ProvidedFilter) {
                    result = _legacyFilterMethods(filter).applyModel(source) || result;
                }
            }
        }

        return result;
    }

    public getChildFilterInstance<TFilter = IFilter>(index: number): TFilter | undefined {
        return this.wrappers[index]?.filter as TFilter;
    }

    public getNumChildFilters(): number {
        return this.wrappers.length;
    }

    public override destroy(): void {
        for (const wrapper of this.wrappers) {
            this.destroyBean(wrapper?.filter);
            this.destroyBean(wrapper?.handler);
        }

        this.wrappers.length = 0;

        super.destroy();
    }

    protected override getFilterWrappers(): (MultiFilterWrapper | null)[] {
        return this.wrappers;
    }

    protected override getFilterFromWrapper(wrapper: MultiFilterWrapper): IFilterComp<any> {
        return wrapper.filter;
    }

    protected override getCompFromWrapper(wrapper: MultiFilterWrapper): BaseFilterComponent {
        return wrapper.comp;
    }

    protected override executeOnWrapper(
        wrapper: MultiFilterWrapper,
        name: 'onAnyFilterChanged' | 'onNewRowsLoaded'
    ): void {
        wrapper.handler?.[name]?.();
    }

    /** Buttons behave differently once `enableFilterHandlers` is set, so a legacy Multi Filter or child using them warns. */
    private warnIfButtons(params: Partial<FilterWrapperParams> | undefined): void {
        if (params?.buttons?.length || params?.closeOnApply) {
            _warnLegacyFilterMode(this.beans, 346);
        }
    }

    private createFilter(
        filterDef: IMultiFilterDef,
        index: number,
        initialModel: IMultiFilterModel | null,
        parent: ResolvedFilter
    ): AgPromise<MultiFilterWrapper | null> {
        const column = this.params.column as AgColumn;

        let initialModelForFilter: any = null;
        let createWrapperComp: ((filter: IFilterComp<any> | null) => FilterWrapperComp) | undefined;
        const beans = this.beans;

        // used for handlers only
        const onModelChange = (model: any, additionalEventAttributes?: any) => {
            const wrapper = this.wrappers[index];
            if (!wrapper) {
                return;
            }
            const newState = {
                model,
                state: wrapper.state?.state,
            };
            wrapper.state = newState;
            wrapper.model = model;
            _refreshHandlerAndUi(
                () =>
                    AgPromise.resolve({
                        filter: wrapper.filter as any,
                        filterParams: wrapper.filterParams as any,
                    }),
                wrapper.handler!,
                wrapper.handlerParams!,
                model,
                newState,
                'ui'
            ).then(() => {
                this.onHandlerModelChanged(index, wrapper.model, additionalEventAttributes);
            });
        };

        const colFilter = beans.colFilter!;
        const resolved = _resolveFilter(beans, column, filterDef, DEFAULT_CHILD_FILTER, parent);
        const getValue = colFilter.createHandlerGetValue(column, resolved.filterValueGetter);
        const {
            compDetails,
            handler,
            handlerParams: originalHandlerParams,
            createFilterUi,
        } = colFilter.createFilterInstance(column, resolved, (defaultParams, isHandler) => {
            const updatedParams = this.createChildParams(defaultParams, isHandler, getValue, index);
            if (isHandler) {
                initialModelForFilter = getFilterModelForIndex(initialModel, index);
                createWrapperComp = this.updateDisplayParams(
                    updatedParams as unknown as FilterDisplayParams,
                    index,
                    initialModelForFilter,
                    () => compDetails,
                    () => handler!,
                    onModelChange
                );
            }
            return updatedParams;
        });

        this.warnIfButtons(compDetails?.params);

        if (!createFilterUi) {
            return AgPromise.resolve(null);
        }

        let handlerParams: AgFilterHandlerBaseParams | undefined;
        if (handler) {
            handlerParams = {
                ...originalHandlerParams!,
                onModelChange,
                doesRowPassOtherFilter: this.createDoesRowPassOtherFilter(index),
            };
            handler.init?.({ ...handlerParams, model: initialModelForFilter, source: 'init' });
        }

        return createFilterUi().then((filter) => {
            if (!handler) {
                return { filter: filter!, comp: filter!, pendingUi: undefined };
            }
            const filterParams = compDetails?.params;
            const comp = createWrapperComp!(filter);
            return {
                filter: filter!,
                comp,
                filterParams,
                handler,
                handlerParams,
                model: initialModelForFilter,
                pendingUi: undefined,
            };
        });
    }

    private createChildParams(
        defaultParams: BaseFilterParams,
        isHandler: boolean,
        getValue: FilterGetValueFunc,
        index: number
    ) {
        return {
            ...defaultParams,
            filterChangedCallback: isHandler
                ? () => {}
                : (additionalEventAttributes?: any) => {
                      this.executeWhenAllFiltersReady(() =>
                          this.onFilterModelChanged(index, additionalEventAttributes)
                      );
                  },
            doesRowPassOtherFilter: this.createDoesRowPassOtherFilter(index),
            getValue,
        };
    }

    /** The siblings count as other filters, through the tree as the other columns do. */
    private createDoesRowPassOtherFilter(index: number): (node: IRowNode) => boolean {
        return this.beans.colFilter!.createDoesRowPassOtherFilter(this.params.column as AgColumn, (node) =>
            this.doesFilterPassInternal({ node, data: node.data }, index)
        );
    }

    private updateDisplayParams(
        displayParams: FilterDisplayParams,
        index: number,
        initialModelForFilter: any,
        getCompDetails: () => UserCompDetails | null,
        getHandler: () => FilterHandler,
        onModelChange: (model: any, additionalEventAttributes?: any) => void
    ): (filter: IFilterComp<any> | null) => FilterWrapperComp {
        const column = this.params.column as AgColumn;
        const eventSvc: LocalEventService<
            'filterParamsChanged' | 'filterStateChanged' | 'filterAction' | 'filterGlobalButtons'
        > = new LocalEventService();
        displayParams.model = initialModelForFilter;
        displayParams.state = { model: initialModelForFilter };
        displayParams.onModelChange = onModelChange;
        displayParams.getHandler = getHandler;
        const updateState = (wrapper: MultiFilterWrapper, state: FilterDisplayState) => {
            wrapper.state = state;
            eventSvc.dispatchEvent({
                type: 'filterStateChanged',
                column,
                state,
            });
        };
        displayParams.onStateChange = (state) => {
            const wrapper = this.wrappers[index];
            if (!wrapper) {
                return;
            }
            updateState(wrapper, state);
            _refreshFilterUi(wrapper.filter as any, wrapper.filterParams!, wrapper.model ?? null, state, 'ui');
        };
        const updateModel = (_column: AgColumn, action: FilterAction, additionalEventAttributes?: any) => {
            const wrapper = this.wrappers[index];
            if (!wrapper) {
                return;
            }
            const getModel = () => wrapper?.model ?? null;
            _updateFilterModel({
                action,
                filterParams: wrapper.filterParams as FilterWrapperParams | undefined,
                getFilterUi: () => {
                    const promise = AgPromise.resolve(wrapper.filter as any);
                    return {
                        created: true,
                        filterParams: wrapper.filterParams!,
                        compDetails: getCompDetails()!,
                        create: () => promise,
                        promise,
                    };
                },
                getModel,
                getState: () => wrapper?.state ?? { model: getModel() },
                updateState: (state) => updateState(wrapper, state),
                updateModel: (newModel) => wrapper.filterParams?.onModelChange(newModel, additionalEventAttributes),
                processModelToApply: wrapper.handler?.processModelToApply?.bind(wrapper.handler),
            });
        };
        displayParams.onAction = (action, additionalEventAttributes, event) => {
            updateModel(column, action, additionalEventAttributes);
            eventSvc.dispatchEvent({
                type: 'filterAction',
                column,
                action,
                event,
            });
        };

        return (filter: IFilterComp<any> | null) => {
            const filterParams = getCompDetails()?.params;
            return this.createManagedBean(
                new FilterWrapperComp(
                    column,
                    {
                        comp: filter!,
                        params: filterParams!,
                        isHandler: true,
                    },
                    eventSvc,
                    updateModel,
                    false
                )
            );
        };
    }

    private executeWhenAllFiltersReady(action: () => void): void {
        if ((this.wrappers?.length ?? 0) > 0) {
            action();
        } else {
            this.afterFiltersReadyFuncs.push(action);
        }
    }

    private updateActiveListForFilter(index: number, filter?: IFilterComp): void {
        this.updateActiveList(index, _isFilterCompActive(this.beans, filter));
    }

    private updateActiveListForHandler(index: number, model?: any): void {
        this.updateActiveList(index, model != null);
    }

    private updateActiveList(index: number, isActive: boolean): void {
        const activeFilterIndices = this.activeFilterIndices;
        _removeFromArray(this.activeFilterIndices, index);

        if (isActive) {
            activeFilterIndices.push(index);
        }
    }

    /** Only called for non-handlers */
    private onFilterModelChanged(index: number, additionalEventAttributes: any): void {
        this.updateActiveListForFilter(index, this.wrappers[index]?.filter);

        this.filterChanged(index, additionalEventAttributes);
    }

    private onHandlerModelChanged(index: number, model: any, additionalEventAttributes?: any): void {
        this.updateActiveListForHandler(index, model);

        this.filterChanged(index, additionalEventAttributes);
    }

    private filterChanged(index: number, additionalEventAttributes: any): void {
        this.filterChangedCallback!(additionalEventAttributes);

        this.wrappers.forEach((wrapper, childIndex) => {
            if (index === childIndex || !wrapper) {
                return;
            }

            const { filter, handler } = wrapper;

            handler?.onAnyFilterChanged?.();
            if (typeof filter.onAnyFilterChanged === 'function') {
                filter.onAnyFilterChanged();
            }
        });
    }

    public getModelAsString(model: IMultiFilterModel): string {
        if (!model?.filterModels?.length) {
            return '';
        }
        const lastActiveIndex = this.getLastActiveFilterIndex() ?? 0;
        const activeFilter = this.wrappers[lastActiveIndex]?.filter;
        return activeFilter?.getModelAsString?.(model.filterModels[lastActiveIndex]) ?? '';
    }
}
