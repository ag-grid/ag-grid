import { KeyCode, RefPlaceholder, _clearElement, _debounce } from 'ag-stack';

import type { AgColumn } from '../../../entities/agColumn';
import type { ElementParams } from '../../../utils/element';
import type { BigIntFilterModel } from '../../provided/bigInt/iBigIntFilter';
import type { FilterOptionKey, ISimpleFilterParams } from '../../provided/iSimpleFilter';
import type { NumberFilterModel } from '../../provided/number/iNumberFilter';
import { _isUseApplyButton, getDebounceMs, getPlaceholderText } from '../../provided/providedFilterUtils';
import type {
    ITextFilterParams,
    ITextInputFloatingFilterParams,
    TextFilterModel,
} from '../../provided/text/iTextFilter';
import { trimInputForFilter } from '../../provided/text/textFilterUtils';
import type { FloatingFilterDisplayParams } from '../floatingFilter';
import { _addReadOnlyFilterInputListeners, _clearFloatingFilterModel } from '../floatingFilterUtils';
import { _addFloatingFilterValueTooltip } from '../floatingFilterValueTooltipSource';
import type { FloatingFilterValueTooltipSource } from '../floatingFilterValueTooltipSource';
import type { FloatingFilterInputService } from './iFloatingFilterInputService';
import { SimpleFloatingFilter } from './simpleFloatingFilter';

type ModelUnion = TextFilterModel | NumberFilterModel | BigIntFilterModel;

const TextInputFloatingFilterElement: ElementParams = {
    tag: 'div',
    ref: 'eFloatingFilterInputContainer',
    cls: 'ag-floating-filter-input',
    role: 'presentation',
};

export abstract class TextInputFloatingFilter<
    TParams extends ITextInputFloatingFilterParams,
    M extends ModelUnion,
> extends SimpleFloatingFilter<TParams> {
    private readonly eFloatingFilterInputContainer: HTMLElement = RefPlaceholder;
    private inputSvc: FloatingFilterInputService;

    private applyActive: boolean;
    private pendingEdit = false;
    private editable = false;
    private tooltipSource?: FloatingFilterValueTooltipSource;

    protected abstract createFloatingFilterInputService(params: TParams): FloatingFilterInputService;

    public postConstruct(): void {
        this.setTemplate(TextInputFloatingFilterElement);
        _addReadOnlyFilterInputListeners(this, this.eFloatingFilterInputContainer, () =>
            this.params.showParentFilter()
        );
    }
    protected override defaultDebounceMs: number = 500;

    protected onModelUpdated(model: M): void {
        const { inputSvc } = this;
        this.setLastTypeFromModel(model);
        this.setEditable(this.canWeEditAfterModelFromParentFilter(model));

        // Don't clobber a keystroke the user is mid-typing: an interleaving non-floating
        // filter-changed cycle can deliver a stale model while the input is focused.
        if (inputSvc.isFocused() && this.pendingEdit) {
            return;
        }
        inputSvc.setValue(this.filterModelFormatter.getModelAsString(model));
        this.tooltipSource?.refresh();
        this.pendingEdit = false;
    }

    public getInputElement(): HTMLInputElement | null | undefined {
        return this.inputSvc.getInputElement();
    }

    protected override setParams(params: TParams): void {
        this.setupFloatingFilterInputService(params);
        super.setParams(params);
        this.setTextInputParams(params);
        const tooltipSource = _addFloatingFilterValueTooltip(this.beans, this, params.column);
        this.tooltipSource = tooltipSource;
        if (tooltipSource) {
            this.addManagedListeners(this.getGui(), { input: () => tooltipSource.refresh() });
        }
    }

    private setupFloatingFilterInputService(params: TParams): void {
        this.inputSvc = this.createFloatingFilterInputService(params);
        this.inputSvc.setupGui(this.eFloatingFilterInputContainer);
    }

    private setTextInputParams(params: TParams): void {
        const { inputSvc, defaultDebounceMs, readOnly } = this;
        const { filterPlaceholder, column, browserAutoComplete, filterParams } = params;

        const filterOptionKey = (this.lastType ?? this.optionsFactory.defaultOption!) as FilterOptionKey;
        const parentFilterPlaceholder = (params.filterParams as ISimpleFilterParams).filterPlaceholder;
        const placeholder =
            filterPlaceholder === true
                ? getPlaceholderText(this, parentFilterPlaceholder, 'filterOoo', filterOptionKey, this.optionsFactory)
                : filterPlaceholder || undefined;

        inputSvc.setParams({
            ariaLabel: this.getAriaLabel(column as AgColumn),
            autoComplete: browserAutoComplete ?? (filterParams as ITextFilterParams).browserAutoComplete,
            placeholder,
            clearButton: !readOnly,
        });

        this.applyActive = _isUseApplyButton(filterParams as ITextFilterParams);

        if (!readOnly) {
            const debounceMs = getDebounceMs(this.beans.log, filterParams as ITextFilterParams, defaultDebounceMs);
            const debouncedSync = _debounce(this, this.syncUpWithParentFilter.bind(this), debounceMs);
            let debounceTimeout: ReturnType<typeof setTimeout> | undefined;
            inputSvc.setValueChangedListener((e) => {
                this.pendingEdit = true;
                debounceTimeout = debouncedSync(e);
            });
            inputSvc.setValueClearedListener(() => {
                this.tooltipSource?.refresh();
                clearTimeout(debounceTimeout);
                if (this.editable) {
                    this.syncUpWithParentFilter();
                } else {
                    _clearFloatingFilterModel(this.beans, this.params);
                }
            });
        }
    }

    protected override updateParams(params: TParams): void {
        super.updateParams(params);
        this.setTextInputParams(params);
    }

    protected recreateFloatingFilterInputService(params: TParams): void {
        const previous = this.inputSvc;
        // The text as typed, which the widget's own reader drops once the input calls it invalid.
        const value = previous.getInputText();
        _clearElement(this.eFloatingFilterInputContainer);
        this.destroyBean(previous);
        this.setupFloatingFilterInputService(params);
        this.inputSvc.setValue(value, true);
        this.tooltipSource?.refresh();
    }

    private syncUpWithParentFilter(e?: KeyboardEvent): void {
        const isEnterKey = e?.key === KeyCode.ENTER;

        const reactive = this.reactive;
        if (reactive) {
            const reactiveParams = this.params as unknown as FloatingFilterDisplayParams<any, any, M>;
            reactiveParams.onUiChange();
        }

        if (this.applyActive && !isEnterKey) {
            return;
        }
        this.pendingEdit = false;

        const { inputSvc, params, lastType } = this;
        let value = inputSvc.getValue();

        if ((params.filterParams as ITextFilterParams).trimInput) {
            value = trimInputForFilter(value);
            inputSvc.setValue(value, true); // ensure visible value is trimmed
            this.tooltipSource?.refresh();
        }

        if (reactive) {
            const reactiveParams = params as unknown as FloatingFilterDisplayParams<any, any, M>;
            const model = reactiveParams.model;
            const parsedValue = this.convertValue(value);
            const newModel =
                parsedValue == null
                    ? null
                    : ({
                          ...(model ?? {
                              filterType: this.filterType,
                              type: lastType ?? this.optionsFactory.defaultOption,
                          }),
                          filter: parsedValue,
                      } as M);
            reactiveParams.onModelChange(newModel, { afterFloatingFilter: true });
        } else {
            params.parentFilterInstance((filterInstance) => {
                // NumberFilter is typed as number, but actually receives string values
                filterInstance?.onFloatingFilterChanged(lastType || null, (value as never) || null);
            });
        }
    }

    protected convertValue<TValue>(value: string | null | undefined): TValue | null {
        return (value as TValue) || null; // '' to null
    }

    protected refreshAriaLabel(): void {
        this.inputSvc.setAriaLabel(this.getAriaLabel(this.params.column as AgColumn));
    }

    protected setEditable(editable: boolean): void {
        this.editable = editable;
        this.inputSvc.setEditable(editable);
        this.tooltipSource?.refresh();
    }
}
