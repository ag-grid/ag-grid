import { AgPromise, _debounce } from 'ag-stack';

import type { AgColumn } from '../../entities/agColumn';
import type { ContainerType, IAfterGuiAttachedParams } from '../../interfaces/iAfterGuiAttachedParams';
import type { FilterDisplayState, IDoesFilterPassParams } from '../../interfaces/iFilter';
import { PositionableFeature } from '../../rendering/features/positionableFeature';
import type { ElementParams } from '../../utils/element';
import type { ComponentSelector } from '../../widgets/component';
import { Component } from '../../widgets/component';
import { _resolveFilter } from '../filterDefResolver';
import type { FilterLocaleTextKey } from '../filterLocaleText';
import { translateForFilter } from '../filterLocaleText';
import type { IProvidedFilter, ProvidedFilterDisplayParams, ProvidedFilterModel } from './iProvidedFilter';
import { _isUseApplyButton, getDebounceMs } from './providedFilterUtils';

interface RemovedMethodParams {
    colId: string;
    filterInstanceType: string;
    multiFilterMode?: 'handlers' | 'legacy';
}

/**
 * Contains common logic to all provided filters (apply button, clear button, etc).
 * All the filters that come with AG Grid extend this class. User filters do not
 * extend this class.
 *
 * @param M type of filter-model managed by the concrete sub-class that extends this type
 * @param V type of value managed by the concrete sub-class that extends this type
 */
export abstract class ProvidedFilter<
    M extends ProvidedFilterModel,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    V,
    P extends ProvidedFilterDisplayParams<any, M> = ProvidedFilterDisplayParams<any, M>,
>
    extends Component
    implements IProvidedFilter
{
    protected params: P;

    private applyActive = false;
    // a debounce of the apply method
    private applyDebounced: () => void;
    private debouncePending = false;
    protected state: FilterDisplayState<M>;
    protected lastContainerType?: ContainerType;

    private positionableFeature: PositionableFeature | undefined;

    constructor(
        private readonly filterNameKey: FilterLocaleTextKey,
        private readonly cssIdentifier: string
    ) {
        super();
    }

    protected abstract updateUiVisibility(): void;

    protected abstract createBodyTemplate(): ElementParams | null;
    protected abstract getAgComponents(): ComponentSelector[];
    protected abstract setModelIntoUi(model: M | null, isInitialLoad?: boolean): AgPromise<void>;
    protected abstract areNonNullModelsEqual(a: M, b: M): boolean;

    /** Used to get the filter type for filter models. */
    public abstract readonly filterType: 'text' | 'number' | 'bigint' | 'date' | 'set' | 'multi';
    /** The public type to pass to `api.getColumnFilterInstance()` for this filter. */
    protected abstract readonly filterInstanceType: 'ISimpleFilter' | 'SetFilterUi';

    public postConstruct(): void {
        const element: ElementParams = {
            tag: 'div',
            cls: `ag-filter-body-wrapper ag-${this.cssIdentifier}-body-wrapper`,
            children: [this.createBodyTemplate()],
        };
        this.setTemplate(element, this.getAgComponents());
        this.positionableFeature = this.createBean(
            new PositionableFeature(this.getPositionableElement(), {
                forcePopupParentAsOffsetParent: true,
            })
        );
    }

    // The grid calls this in both filter modes, so it becomes protected, not deleted, when legacy mode goes.
    /** @deprecated v37 Use `enableFilterHandlers` and `api.getColumnFilterModel(column, true)`, which returns the unapplied model, instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/). */
    public abstract getModelFromUi(): M | null;

    public init(params: P): void {
        this.setParams(params);

        this.setModelIntoUi(params.state.model, true).then(() => this.updateUiVisibility());
    }

    protected areStatesEqual(stateA: any, stateB: any): boolean {
        return stateA === stateB;
    }

    public refresh(newParams: P): boolean {
        const oldParams = this.params;

        this.params = newParams;

        const { source, state: newState, additionalEventAttributes } = newParams;

        if (source === 'colDef') {
            this.updateParams(newParams, oldParams);
        }

        const oldState = this.state;
        this.state = newState;

        const fromAction = additionalEventAttributes?.fromAction;

        if (
            (fromAction && fromAction !== 'apply') ||
            newState.model !== oldState.model ||
            !this.areStatesEqual(newState.state, oldState.state)
        ) {
            this.setModelIntoUi(newState.model);
        }

        return true;
    }

    /** Called on init only. Override in subclasses */
    protected setParams(params: P): void {
        this.params = params;
        this.state = params.state;
        this.commonUpdateParams(params);
    }

    /** Called on refresh only. Override in subclasses */
    protected updateParams(newParams: P, oldParams: P): void {
        this.commonUpdateParams(newParams, oldParams);
    }

    private commonUpdateParams(newParams: P, _oldParams?: P): void {
        this.applyActive = _isUseApplyButton(newParams);
        this.setupApplyDebounced();
    }

    public getFilterTitle(): string {
        return this.translate(this.filterNameKey);
    }

    // subclasses can override this to provide alternative debounce defaults
    protected defaultDebounceMs: number = 0;

    private setupApplyDebounced(): void {
        const debounceMs = getDebounceMs(this.beans.log, this.params, this.defaultDebounceMs);
        const debounceFunc = _debounce(this, this.checkApplyDebounce.bind(this), debounceMs);
        this.applyDebounced = () => {
            this.debouncePending = true;
            debounceFunc();
        };
    }

    private checkApplyDebounce(): void {
        if (this.debouncePending) {
            // May already have been applied, so don't apply again (e.g. closing filter before debounce timeout)
            this.debouncePending = false;
            this.doApplyModel();
        }
    }

    /**
     * Applies changes made in the UI to the filter, and returns true if the model has changed.
     * @deprecated v37 Use `enableFilterHandlers` and `api.doFilterAction({ colId, action: 'apply' })` instead. See [Migrating to Filter Handlers](https://www.ag-grid.com/javascript-data-grid/enable-filter-handlers-migration/).
     */
    public applyModel(_source: 'api' | 'ui' | 'rowDataUpdated' = 'api'): boolean {
        return this.doApplyModel();
    }

    /** @deprecated v37 Does nothing. Use `api.getColumnFilterModel()` instead. */
    public getModel(): null {
        this.beans.log.error(355, this.getRemovedMethodParams());
        return null;
    }

    /** @deprecated v37 Does nothing. Use `api.setColumnFilterModel()` instead. */
    public setModel(_model: unknown): AgPromise<void> {
        this.beans.log.error(356, this.getRemovedMethodParams());
        return AgPromise.resolve();
    }

    /** @deprecated v37 Does nothing. Use `api.getColumnFilterModel()` instead. */
    public isFilterActive(): boolean {
        this.beans.log.error(357, this.getRemovedMethodParams());
        return false;
    }

    /** @deprecated v37 Does nothing. Use `doesFilterPass()` on the handler from `api.getColumnFilterHandler()` instead. */
    public doesFilterPass(_params: IDoesFilterPassParams): boolean {
        this.beans.log.error(358, this.getRemovedMethodParams());
        return true;
    }

    private getRemovedMethodParams(): RemovedMethodParams {
        const beans = this.beans;
        const column = this.params.column as AgColumn;
        const params: RemovedMethodParams = {
            colId: column.getColId(),
            filterInstanceType: this.filterInstanceType,
        };
        if (_resolveFilter(beans, column).key === 'agMultiColumnFilter') {
            params.multiFilterMode = beans.gos.get('enableFilterHandlers') ? 'handlers' : 'legacy';
        }
        return params;
    }

    protected canApply(_model: M | null): boolean {
        return true;
    }

    private doApplyModel(additionalEventAttributes?: any): boolean {
        const {
            params,
            state: { valid = true, model },
        } = this;

        // Don't apply invalid model
        if (!valid) {
            return false;
        }

        const changed = !this.areModelsEqual(params.model, model);
        if (changed) {
            params.onAction('apply', additionalEventAttributes);
        }
        return changed;
    }

    /**
     * By default, if the change came from a floating filter it will be applied immediately, otherwise if there is no
     * apply button it will be applied after a debounce, otherwise it will not be applied at all. This behaviour can
     * be adjusted by using the apply parameter.
     */
    protected onUiChanged(apply?: 'immediately' | 'debounce' | 'prevent', afterFloatingFilter = false): void {
        this.updateUiVisibility();
        const model = this.getModelFromUi();
        const state = {
            model,
            state: this.getState(),
            valid: this.canApply(model),
        };
        this.state = state;

        const { params, gos, eventSvc, applyActive } = this;

        params.onStateChange(state);
        params.onUiChange(this.getUiChangeEventParams());

        if (!gos.get('enableFilterHandlers')) {
            eventSvc.dispatchEvent({
                type: 'filterModified',
                column: params.column,
                filterInstance: this,
            });
        }

        // Don't apply an invalid model
        if (!state.valid) {
            return;
        }

        apply ??= applyActive ? undefined : 'debounce';
        if (apply === 'immediately') {
            this.debouncePending = false;
            this.doApplyModel({ afterFloatingFilter, afterDataChange: false });
        } else if (apply === 'debounce') {
            this.applyDebounced();
        }
    }

    /** Removes the applied model, as the clear button on a read-only floating filter does. */
    public onFloatingFilterCleared(): void {
        this.params.onModelChange(null);
    }

    protected onUiCleared(): void {
        this.onUiChanged(this.applyActive ? 'prevent' : 'immediately');
    }

    protected getState(): any {
        return undefined;
    }

    protected getUiChangeEventParams(): any {
        return undefined;
    }

    public afterGuiAttached(params?: IAfterGuiAttachedParams): void {
        this.lastContainerType = params?.container;
        this.refreshFilterResizer(params?.container);
    }

    private refreshFilterResizer(containerType?: ContainerType): void {
        // tool panel is scrollable, so don't need to size
        const { positionableFeature, gos } = this;
        if (!positionableFeature) {
            return;
        }

        const isResizable = containerType === 'floatingFilter' || containerType === 'columnFilter';

        if (isResizable) {
            positionableFeature.restoreLastSize();
            positionableFeature.setResizable(
                gos.get('enableRtl')
                    ? { bottom: true, bottomLeft: true, left: true }
                    : { bottom: true, bottomRight: true, right: true }
            );
        } else {
            positionableFeature.removeSizeFromEl();
            positionableFeature.setResizable(false);
        }
        positionableFeature.constrainSizeToAvailableHeight(isResizable);
    }

    public afterGuiDetached(): void {
        this.checkApplyDebounce();

        this.positionableFeature?.constrainSizeToAvailableHeight(false);
    }

    public override destroy(): void {
        this.positionableFeature = this.destroyBean(this.positionableFeature);

        super.destroy();
    }

    protected translate(key: FilterLocaleTextKey, variableValues?: string[]): string {
        return translateForFilter(this, key, variableValues);
    }

    // override to control positionable feature
    protected getPositionableElement(): HTMLElement {
        return this.getGui();
    }

    private areModelsEqual(a: M | null, b: M | null): boolean {
        // same or both missing
        if (a === b || (a == null && b == null)) {
            return true;
        }

        // one is missing, other present
        if (a == null || b == null) {
            return false;
        }

        return this.areNonNullModelsEqual(a, b);
    }
}
