import { _clearElement, _focusInto, _getActiveDomElement, _setDisplayed } from 'ag-stack';

import type {
    AgColumn,
    ElementParams,
    FilterChangedEvent,
    FloatingFilterDisplayParams,
    IFilter,
    IFloatingFilterComp,
    IFloatingFilterParams,
    IMultiFilterModel,
    MultiFilterParams,
    ResolvedFilter,
    UserCompDetails,
} from 'ag-grid-community';
import {
    AgPromise,
    Component,
    _getDefaultFloatingFilterType,
    _getFloatingFilterCompDetails,
    _mergeDeep,
    _resolveFilter,
} from 'ag-grid-community';

import { MultiFilter } from './multiFilter';
import type { MultiFilterHandler } from './multiFilterHandler';
import { MultiFilterUi } from './multiFilterUi';
import {
    DEFAULT_CHILD_FILTER,
    getMultiFilterDefs,
    getUpdatedMultiFilterModel,
    resolveFilterParams,
} from './multiFilterUtil';

const MultiFloatingFilterElement: ElementParams = {
    tag: 'div',
    cls: 'ag-multi-floating-filter ag-floating-filter-input',
};

export class MultiFloatingFilterComp extends Component implements IFloatingFilterComp<MultiFilter | MultiFilterUi> {
    private floatingFilters: IFloatingFilterComp[] = [];
    private compDetailsList: UserCompDetails[] = [];
    private params: IFloatingFilterParams<MultiFilter | MultiFilterUi>;

    constructor() {
        super(MultiFloatingFilterElement);
    }

    public init(params: IFloatingFilterParams<MultiFilter | MultiFilterUi>): AgPromise<void> {
        this.params = params;

        const { compDetailsList } = this.getCompDetailsList(params);
        return this.setParams(compDetailsList);
    }

    private setParams(compDetailsList: UserCompDetails[]): AgPromise<void> {
        const floatingFilterPromises: AgPromise<IFloatingFilterComp>[] = [];

        compDetailsList.forEach((compDetails) => {
            const floatingFilterPromise = compDetails?.newAgStackInstance();

            if (floatingFilterPromise != null) {
                this.compDetailsList.push(compDetails);
                floatingFilterPromises.push(floatingFilterPromise);
            }
        });

        return AgPromise.all(floatingFilterPromises).then((floatingFilters) => {
            floatingFilters!.forEach((floatingFilter, index) => {
                this.floatingFilters.push(floatingFilter!);

                const gui = floatingFilter!.getGui();

                this.appendChild(gui);

                if (index > 0) {
                    _setDisplayed(gui, false);
                }
            });
        });
    }

    public refresh(params: IFloatingFilterParams<MultiFilter | MultiFilterUi>): void {
        this.params = params;
        const { compDetailsList: newCompDetailsList, floatingFilterParamsList } = this.getCompDetailsList(params);
        const allFloatingFilterCompsUnchanged =
            newCompDetailsList.length === this.compDetailsList.length &&
            newCompDetailsList.every(
                (newCompDetails, index) =>
                    !this.beans.colFilter?.areFilterCompsDifferent(this.compDetailsList[index], newCompDetails)
            );

        if (allFloatingFilterCompsUnchanged) {
            floatingFilterParamsList.forEach((floatingFilterParams, index) => {
                const floatingFilter = this.floatingFilters[index] as IFloatingFilterComp<IFilter>;
                floatingFilter.refresh?.(floatingFilterParams);
            });
            const reactiveParams = params as unknown as FloatingFilterDisplayParams;
            // as in `onParentModelChanged`, a child being typed into stays shown
            if (this.gos.get('enableFilterHandlers') && reactiveParams.source !== 'ui') {
                const lastActiveIndex =
                    reactiveParams.model == null
                        ? null
                        : (reactiveParams.getHandler() as MultiFilterHandler)?.getLastActiveFilterIndex?.();
                this.showFloatingFilter(lastActiveIndex ?? 0);
            }
        } else {
            _clearElement(this.getGui());
            this.destroyBeans(this.floatingFilters);
            this.floatingFilters = [];
            this.compDetailsList = [];
            this.setParams(newCompDetailsList);
        }
    }

    private getCompDetailsList(params: IFloatingFilterParams<MultiFilter | MultiFilterUi>): {
        compDetailsList: UserCompDetails[];
        floatingFilterParamsList: IFloatingFilterParams<IFilter>[];
    } {
        const compDetailsList: UserCompDetails[] = [];
        const floatingFilterParamsList: IFloatingFilterParams<IFilter>[] = [];
        const filterParams = params.filterParams as MultiFilterParams;
        const currentParentModel = params.currentParentModel;
        const { beans, gos } = this;
        const column = params.column as AgColumn;

        const filterDefs = getMultiFilterDefs(filterParams);
        for (let index = 0, len = filterDefs.length; index < len; ++index) {
            const floatingFilterParams: IFloatingFilterParams<IFilter> = {
                ...params,
                filterParams: { ...filterParams }, // one child's params are not another's
                // set the parent filter instance for each floating filter to the relevant child filter instance
                parentFilterInstance: (callback) => {
                    this.parentMultiFilterInstance((parent) => {
                        const child = parent.getChildFilterInstance(index);
                        if (child == null) {
                            return;
                        }

                        callback(child as IFilter);
                    });
                },
                // return the parent model for the specific filter
                currentParentModel: () => currentParentModel()?.filterModels?.[index] ?? null,
            };
            if (gos.get('enableFilterHandlers')) {
                const reactiveParams = floatingFilterParams as unknown as FloatingFilterDisplayParams;
                reactiveParams.model = reactiveParams.model?.filterModels?.[index] ?? null;
                const { onModelChange, getHandler } = reactiveParams;
                reactiveParams.onModelChange = (newModel, additionalEventAttributes) => {
                    (getHandler() as MultiFilterHandler).updateActiveList(index, newModel);
                    onModelChange(
                        getUpdatedMultiFilterModel(
                            (this.params as unknown as FloatingFilterDisplayParams).model,
                            filterDefs.length,
                            newModel,
                            index
                        ),
                        additionalEventAttributes
                    );
                };
                reactiveParams.getHandler = () => (getHandler() as MultiFilterHandler).getChildDisplayHandler(index)!;
            }
            const child = _resolveFilter(beans, column, filterDefs[index], DEFAULT_CHILD_FILTER);
            _mergeDeep(floatingFilterParams.filterParams, resolveFilterParams(beans, column, child.def));

            const compDetails = this.getCompDetails(child, floatingFilterParams);
            if (compDetails) {
                compDetailsList.push(compDetails);
                floatingFilterParamsList.push(floatingFilterParams);
            }
        }
        return { compDetailsList, floatingFilterParamsList };
    }

    public onParentModelChanged(model: IMultiFilterModel, event: FilterChangedEvent): void {
        // We don't want to update the floating filter if the floating filter caused the change,
        // because the UI is already in sync. if we didn't do this, the UI would behave strangely
        // as it would be updating as the user is typing
        if (event?.afterFloatingFilter) {
            return;
        }

        this.parentMultiFilterInstance((parent) => {
            // a model without child models (another filter's, or `filterModels: null`) shows as none
            const filterModels = model?.filterModels;
            const floatingFilters = this.floatingFilters;
            for (let i = 0, len = floatingFilters.length; i < len; ++i) {
                floatingFilters[i].onParentModelChanged(filterModels?.[i] ?? null, event);
            }
            this.showFloatingFilter((filterModels && parent.getLastActiveFilterIndex()) ?? 0);
        });
    }

    /** Shows one child, moving focus into it from a child it hides. */
    private showFloatingFilter(shownIndex: number): void {
        const floatingFilters = this.floatingFilters;
        const activeElement = _getActiveDomElement(this.beans);
        let hidesFocus = false;
        for (let i = 0, len = floatingFilters.length; i < len; ++i) {
            const eGui = floatingFilters[i].getGui();
            const shown = i === shownIndex;
            hidesFocus ||= !shown && eGui.contains(activeElement);
            _setDisplayed(eGui, shown);
        }
        const eShown = floatingFilters[shownIndex]?.getGui();
        if (hidesFocus && eShown) {
            _focusInto(eShown);
        } else {
            // the header keeps focus, and its children's tooltips, focused through it, follow the shown one
            this.beans.tooltipSvc?.refreshFocusedSources(this.getGui());
        }
    }

    public override destroy(): void {
        this.destroyBeans(this.floatingFilters);
        this.floatingFilters.length = 0;

        super.destroy();
    }

    private getCompDetails(child: ResolvedFilter, params: IFloatingFilterParams<IFilter>): UserCompDetails | undefined {
        const defaultComponentName = _getDefaultFloatingFilterType(child.key) ?? 'agReadOnlyFloatingFilter';
        return _getFloatingFilterCompDetails(this.beans, child.def, params, defaultComponentName);
    }

    private parentMultiFilterInstance(cb: (instance: MultiFilter | MultiFilterUi) => void): void {
        this.params.parentFilterInstance((parent) => {
            if (!(parent instanceof MultiFilter || parent instanceof MultiFilterUi)) {
                this.beans.log.error(120);
            }

            cb(parent);
        });
    }
}
