import type {
    AgBeanCollection,
    AgComponentSelector,
    AgElementParams,
    AgEvent,
    AgPromise,
    BaseEvents,
    BaseProperties,
    IComponent,
    IPropertiesService,
    ITooltipFeature,
    StopPropagationCallbacks,
    VerticalDirection,
    _SpaceKeyAction,
} from 'ag-stack';
import {
    AgTypeAhead,
    ComponentInstanceGuard,
    KeyCode,
    RefPlaceholder,
    _addManagedElementListeners,
    _addOrRemoveAttribute,
    _addSpaceKeyAction,
    _clamp,
    _clearElement,
    _debounce,
    _exists,
    _fuzzySuggestions,
    _getActiveDomElement,
    _isElementOverflowingCallback,
    _isEventFromPrintableCharacter,
    _isVisible,
    _setAriaActiveDescendant,
    _setScrollLeft,
} from 'ag-stack';

import type {
    AgInputTextField,
    AgRichSelectBaseParams,
    AgRichSelectParams,
    _AgWidgetSelectorType,
} from 'ag-grid-community';
import { AgInputTextFieldSelector, AgPickerField } from 'ag-grid-community';

import { AgPillContainer } from './agPillContainer';
import agRichSelectCSS from './agRichSelect.css';
import type { RichSelectAsyncRequestsFeature, RichSelectAsyncValuesSource } from './agRichSelectAsyncRequestsFeature';
import { createRichSelectAsyncRequestBindings } from './agRichSelectAsyncRequestsFeature';
import type { AgRichSelectListEvent } from './agRichSelectList';
import { AgRichSelectList } from './agRichSelectList';
import { AgRichSelectTooltipSource } from './agRichSelectTooltipSource';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgFieldPickerValueSelectedEvent extends AgEvent<'fieldPickerValueSelected'> {
    value: any;
    fromEnterKey: boolean;
    /** The keydown event that triggered the commit, when the value was selected via Enter. */
    keyboardEvent?: KeyboardEvent;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgRichSelectListRowSelectedEvent extends AgEvent<'richSelectListRowSelected'> {
    value: any;
    fromEnterKey: boolean;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type AgRichSelectEvent = AgRichSelectListEvent;

/**
 * What a value renderer receives, for the selected value and for each list row.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface AgRichSelectRendererParams<TValue = any> {
    value: TValue[] | TValue | null | undefined;
    valueFormatted: string;
    getValue: () => TValue[] | TValue | null | undefined;
    setValue: (value: TValue[] | TValue | null) => void;
    setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgRichSelectCallbacks<TBeanCollection> {
    stopPropagationCallbacks: StopPropagationCallbacks;
    logError: (error: unknown) => void;
    /** Renders the selected value and the list rows; without it values render as text with match highlighting. */
    createValueRenderer?: (
        beans: TBeanCollection,
        params: AgRichSelectRendererParams
    ) => AgPromise<IComponent<any> | undefined> | undefined;
}

const ON_SEARCH_CALLBACK_DEBOUNCE_DELAY = 300;

const AgRichSelectElement: AgElementParams<_AgWidgetSelectorType> = {
    tag: 'div',
    cls: 'ag-picker-field',
    role: 'presentation',
    children: [
        { tag: 'div', ref: 'eLabel' },
        {
            tag: 'div',
            ref: 'eWrapper',
            cls: 'ag-wrapper ag-picker-field-wrapper ag-rich-select-value ag-picker-collapsed',
            children: [
                { tag: 'span', ref: 'eDisplayField', cls: 'ag-picker-field-display' },
                { tag: 'ag-input-text-field', ref: 'eInput', cls: 'ag-rich-select-field-input' },
                {
                    tag: 'span',
                    ref: 'eDeselect',
                    cls: 'ag-rich-select-deselect-button ag-picker-field-icon',
                    role: 'presentation',
                },
                { tag: 'span', ref: 'eIcon', cls: 'ag-picker-field-icon', attrs: { 'aria-hidden': 'true' } },
            ],
        },
    ],
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgRichSelect<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
    TValue = any,
> extends AgPickerField<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    TValue[] | TValue | null,
    AgRichSelectParams<TComponentSelectorType, TValue>,
    AgRichSelectEvent,
    AgRichSelectList<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        TValue,
        AgRichSelectEvent
    >
> {
    private onSearchCallbackDebounced?: (searchString: string) => void;

    private searchStrings?: string[];
    private searchString = '';
    private readonly typeAhead: AgTypeAhead;
    private pendingTypeAheadChars: { char: string; typedAt: number }[] = [];
    private listComponent:
        | AgRichSelectList<
              TBeanCollection,
              TProperties,
              TGlobalEvents,
              TCommon,
              TPropertiesService,
              TComponentSelectorType,
              TValue,
              AgRichSelectEvent
          >
        | undefined;
    private spaceKeyAction: _SpaceKeyAction;
    private pillContainer: AgPillContainer<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        TValue
    > | null;
    protected values: TValue[] | undefined;
    private loadMoreRowsCallback?: (direction?: VerticalDirection) => void;
    private loadMoreRowsThreshold = 10;
    private asyncRequests?: RichSelectAsyncRequestsFeature<TValue>;
    private hasPagedAsyncSource = false;

    private searchStringCreator: ((values: TValue[]) => string[]) | null = null;
    protected readonly eInput: AgInputTextField<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType
    > = RefPlaceholder;
    private readonly eDeselect: HTMLSpanElement = RefPlaceholder;

    private ariaToggleSelection: string;
    private ariaDeselectAllItems: string;
    private ariaDeleteSelection: string;
    private skipWrapperAnnouncement?: boolean = false;
    private readonly tooltipSource = new AgRichSelectTooltipSource(this, 'richSelectValue');
    private tooltipFeature?: ITooltipFeature;
    private selectedValueRenderer?: IComponent<any>;
    private readonly selectedValueRendererGuard = new ComponentInstanceGuard();
    private readonly valueFormatter: (value: TValue | TValue[] | null | undefined) => string;

    constructor(
        config: AgRichSelectParams<TComponentSelectorType, TValue>,
        private readonly richSelectCallbacks: AgRichSelectCallbacks<TBeanCollection>
    ) {
        const valueFormatter = resolveRichSelectValueFormatter<TValue>(config?.valueFormatter);
        const inputSelector = AgInputTextFieldSelector as AgComponentSelector<TComponentSelectorType>;
        const resolvedAgComponents = config?.agComponents?.includes(inputSelector)
            ? config.agComponents
            : [inputSelector, ...(config?.agComponents ?? [])];

        super({
            ...config,
            // prevents undefined values from being passed to the picker which can cause
            // issues with the list component's value selection and highlighting logic
            pickerAriaLabelKey: config?.pickerAriaLabelKey ?? 'ariaLabelRichSelectField',
            pickerAriaLabelValue: config?.pickerAriaLabelValue ?? 'Rich Select Field',
            pickerType: config?.pickerType ?? 'ag-list',
            className: config?.className ?? 'ag-rich-select',
            pickerIcon: config?.pickerIcon ?? 'richSelectOpen',
            ariaRole: config?.ariaRole ?? 'combobox',
            template: config?.template ?? (AgRichSelectElement as AgElementParams<TComponentSelectorType>),
            agComponents: resolvedAgComponents,
            modalPicker: config?.modalPicker ?? false,
            valueFormatter,
        });
        this.valueFormatter = valueFormatter;

        const { value, valueList, searchStringCreator, onSearch } = config ?? {};

        if (value !== undefined) {
            this.value = value;
        }

        if (searchStringCreator) {
            this.searchStringCreator = searchStringCreator;
        }

        if (valueList != null) {
            this.setValueList({ valueList, isInitial: true });
        }

        this.typeAhead = new AgTypeAhead(this.config.searchDebounceDelay);

        const { searchDebounceDelay = ON_SEARCH_CALLBACK_DEBOUNCE_DELAY } = this.config;
        if (onSearch) {
            this.onSearchCallbackDebounced = _debounce(this, onSearch, searchDebounceDelay);
        }
        this.registerCSS(agRichSelectCSS);
    }

    public override postConstruct(): void {
        this.tooltipFeature = this.beans.tooltipSvc?.addTooltip(this, this.tooltipSource);
        super.postConstruct();
        this.spaceKeyAction = _addSpaceKeyAction(this, this.getAriaElement());
        this.createListComponent();

        const removeIcon = this.beans.iconSvc.createIconNoSpan('richSelectRemove');
        if (removeIcon) {
            this.eDeselect.appendChild(removeIcon);
        }

        const {
            allowTyping,
            placeholder,
            multiSelect,
            searchIcon,
            suppressDeselectAll,
            suppressMultiSelectPillRenderer,
        } = this.config;

        this.eDeselect.classList.add('ag-hidden');

        if (allowTyping) {
            this.eInput
                .setAutoComplete(false)
                .setInputPlaceholder(placeholder)
                .setSearchIcon(!!searchIcon)
                .setFrameless(true);
            if (!multiSelect) {
                this.eDisplayField.classList.add('ag-hidden');
                this.eWrapper.classList.add('ag-rich-select-typing-single');
            } else {
                this.eWrapper.classList.add('ag-rich-select-typing-multi');
                if (!suppressMultiSelectPillRenderer) {
                    this.eDisplayField.classList.add('ag-rich-select-pill-display');
                }
            }
        } else {
            this.eInput.setDisplayed(false);
        }

        this.setupAriaProperties();

        const { searchDebounceDelay = 300 } = this.config;
        this.clearSearchString = _debounce(this, this.clearSearchString.bind(this), searchDebounceDelay);

        this.renderSelectedValue();

        if (allowTyping) {
            this.eInput.onValueChange((value) => {
                this.openPickerOnTypingIfNeeded(value);
                this.updateTypingMultiSelectPlaceholder(value);
                this.searchTextFromString(value);
            });
        }

        _addManagedElementListeners(this, this.eWrapper, { focus: this.onWrapperFocus.bind(this) });
        _addManagedElementListeners(this, this.eWrapper, { focusout: this.onWrapperFocusOut.bind(this) });

        if (!suppressDeselectAll) {
            _addManagedElementListeners(this, this.eDeselect, {
                mousedown: this.onDeselectAllMouseDown.bind(this),
                click: this.onDeselectAllClick.bind(this),
            });
        }
    }

    private setupAriaProperties(): void {
        const translate = this.getLocaleTextFunc();
        this.ariaDeleteSelection = translate('ariaLabelRichSelectDeleteSelection', 'Press DELETE to deselect item');
        this.ariaDeselectAllItems = translate(
            'ariaLabelRichSelectDeselectAllItems',
            'Press DELETE to deselect all items'
        );
        this.ariaToggleSelection = translate('ariaLabelRichSelectToggleSelection', 'Press SPACE to toggle selection');
    }

    private createListComponent(): void {
        this.listComponent = this.createBean(
            new AgRichSelectList<
                TBeanCollection,
                TProperties,
                TGlobalEvents,
                TCommon,
                TPropertiesService,
                TComponentSelectorType,
                TValue,
                AgRichSelectEvent
            >(
                this.config,
                () => this.getFocusableElement(),
                () => this.searchString,
                this.richSelectCallbacks
            )
        );
        this.listComponent.setLoadMoreRowsCallback(this.loadMoreRowsCallback, this.loadMoreRowsThreshold);
        // Own key, so cancelling a stale state announcement can't drop a pending selection one.
        this.listComponent.setStateAnnouncementCallback((value: string | undefined) => {
            if (value) {
                this.beans.ariaAnnounce.announceValue(value, 'richSelectState');
            } else {
                this.beans.ariaAnnounce.cancelAnnouncement('richSelectState');
            }
        });
        this.listComponent.setParentComponent(this);
        // Gate `aria-controls` on the expand state — the list is only in the DOM while the picker is shown.
        this.setAriaControlsId(this.listComponent.getAriaElement().id);

        this.addManagedListeners(this.listComponent, {
            richSelectListRowSelected: (e: AgRichSelectListRowSelectedEvent) => {
                this.onListValueSelected(e.value, e.fromEnterKey);
            },
        });
    }

    private renderSelectedValue(fromPicker?: boolean): void {
        const { value, eDisplayField, config } = this;
        const {
            allowTyping,
            initialInputValue,
            multiSelect,
            suppressDeselectAll,
            suppressMultiSelectPillRenderer,
            onSearch,
        } = config;

        const valueFormatted = this.valueFormatter(value);
        this.tooltipSource.valueFormatted = valueFormatted;
        const isTypingMultiSelect = !!(allowTyping && multiSelect);
        const rendererClaim = this.selectedValueRendererGuard.claim();
        this.destroySelectedValueRenderer();
        this.tooltipSource.shouldDisplay = undefined;
        this.tooltipFeature?.setTooltipAndRefresh(null);

        if (allowTyping) {
            /**
             * Suppress event in full async mode when item is selected to prevent redundant async filtering call for valid options.
             */
            const inputValue = isTypingMultiSelect
                ? (initialInputValue ?? this.eInput.getValue() ?? '')
                : (initialInputValue ?? (value === '' ? '' : valueFormatted));
            this.eInput.setValue(inputValue, !!fromPicker && !!onSearch);

            if (!isTypingMultiSelect) {
                if (this.keepsDisplayFieldWhenTyping()) {
                    this.renderDisplayField(valueFormatted);
                }
                return;
            }

            this.updateTypingMultiSelectPlaceholder(inputValue);
        }

        if (multiSelect && !suppressDeselectAll) {
            const isEmpty = value == null || (Array.isArray(value) && value.length === 0);
            this.eDeselect.classList.toggle('ag-hidden', isEmpty);
        }

        if (multiSelect && !suppressMultiSelectPillRenderer) {
            this.createOrUpdatePillContainer(eDisplayField);
            return;
        }

        const cellRendererPromise = allowTyping
            ? undefined
            : this.richSelectCallbacks.createValueRenderer?.(this.beans, {
                  value,
                  valueFormatted,
                  getValue: () => this.getValue(),
                  setValue: (value: TValue[] | TValue | null) => {
                      this.setValue(value, true);
                  },
                  setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => {
                      if (rendererClaim.isCurrent()) {
                          this.tooltipSource.shouldDisplay = shouldDisplayTooltip;
                          this.tooltipFeature?.setTooltipAndRefresh(value);
                      }
                  },
              });

        if (cellRendererPromise) {
            _clearElement(eDisplayField);
            _bindCellRendererToHtmlElement(cellRendererPromise, eDisplayField, (renderer) => {
                if (!this.isAlive() || !rendererClaim.isCurrent()) {
                    this.destroyBean(renderer);
                    return false;
                }
                this.selectedValueRenderer = renderer;
                return true;
            });
        } else {
            this.renderDisplayField(valueFormatted);
        }
    }

    /** Single-select typing mode hides the display field; a subclass that shows it while the picker is closed opts in here. */
    protected keepsDisplayFieldWhenTyping(): boolean {
        return false;
    }

    private renderDisplayField(valueFormatted: string): void {
        const { value, eDisplayField, config } = this;
        if (value != null) {
            // eslint-disable-next-line no-restricted-properties -- Could swap to textContent, but could be a breaking change
            eDisplayField.innerText = valueFormatted;
            eDisplayField.classList.remove('ag-display-as-placeholder');
        } else {
            const { placeholder } = config;
            if (_exists(placeholder)) {
                eDisplayField.textContent = placeholder;
                eDisplayField.classList.add('ag-display-as-placeholder');
            } else {
                _clearElement(eDisplayField);
            }
        }

        const tooltipFeature = this.tooltipFeature;
        if (tooltipFeature) {
            this.tooltipSource.shouldDisplay = _isElementOverflowingCallback(() => this.eDisplayField);
            tooltipFeature.setTooltipAndRefresh(valueFormatted ?? null);
        }
    }

    private destroySelectedValueRenderer(): void {
        if (this.selectedValueRenderer) {
            this.selectedValueRenderer = this.destroyBean(this.selectedValueRenderer);
        }
    }

    protected createPickerComponent() {
        const { values } = this;

        if (values) {
            this.setValueList({ valueList: values });
        }

        // do not create the picker every time to save state
        return this.listComponent!;
    }

    public setListAriaLabel(label: string): void {
        this.listComponent?.setListName(label);
    }

    public setSearchStringCreator(searchStringFn: (values: TValue[]) => string[]): void {
        this.searchStringCreator = searchStringFn;
    }

    public setAsyncValuesSource(params: {
        source: RichSelectAsyncValuesSource<TValue>;
        thresholdRows?: number;
        useAsyncSearch?: boolean;
        onMisconfiguredSearchSource?: () => void;
        onFirstValuesPageLoaded?: () => void;
    }): void {
        const { source, thresholdRows, useAsyncSearch, onMisconfiguredSearchSource, onFirstValuesPageLoaded } = params;
        this.asyncRequests?.destroy();

        const asyncRequestBindings = createRichSelectAsyncRequestBindings<TValue>({
            host: {
                setValueList: (valueListParams) => this.setValueList(valueListParams),
                setIsLoading: () => this.setIsLoading(),
            },
            source,
            useAsyncSearch,
            onMisconfiguredSearchSource,
            onFirstValuesPageLoaded,
            logError: this.richSelectCallbacks.logError,
        });

        this.asyncRequests = asyncRequestBindings.controller;
        this.hasPagedAsyncSource = asyncRequestBindings.hasPagedSource;

        if (asyncRequestBindings.onSearch) {
            const { searchDebounceDelay = ON_SEARCH_CALLBACK_DEBOUNCE_DELAY } = this.config;
            this.onSearchCallbackDebounced = _debounce(this, asyncRequestBindings.onSearch, searchDebounceDelay);
        } else if (!this.config.onSearch) {
            this.onSearchCallbackDebounced = undefined;
        }

        this.setLoadMoreRowsCallback(asyncRequestBindings.onLoadMoreRows, thresholdRows ?? this.loadMoreRowsThreshold);
    }

    public resetAsyncValues(searchString = ''): void {
        if (!this.hasPagedAsyncSource) {
            return;
        }
        this.asyncRequests?.resetValuesPage(searchString);
    }

    public setLoadMoreRowsCallback(callback?: (direction?: VerticalDirection) => void, thresholdRows = 10): void {
        this.loadMoreRowsCallback = callback;
        this.loadMoreRowsThreshold = Math.max(thresholdRows, 1);
        this.listComponent?.setLoadMoreRowsCallback(this.loadMoreRowsCallback, this.loadMoreRowsThreshold);
    }

    public setIsLoading(): void {
        this.listComponent?.setIsLoading();
    }

    private setValueListInternal(params: {
        valueList: TValue[] | undefined;
        refresh?: boolean;
        isInitial?: boolean;
        scrollToCurrentValue?: boolean;
        prependedRowCount?: number;
    }): void {
        const { listComponent, isPickerDisplayed, value } = this;
        const { valueList, refresh, isInitial, scrollToCurrentValue = true, prependedRowCount = 0 } = params;
        if (isInitial) {
            this.setValues(valueList);
        }
        if (!listComponent) {
            return;
        }

        const previousScrollTop = prependedRowCount > 0 ? listComponent.getScrollTop() : undefined;

        if (prependedRowCount > 0) {
            listComponent.offsetHighlightedIndexOnPrependedRows(prependedRowCount);
        }

        // we need to update the list component even if the 'values' is undefined
        listComponent.setCurrentList(valueList);

        if (!refresh) {
            return;
        }

        if (isPickerDisplayed && previousScrollTop != null && prependedRowCount > 0) {
            listComponent.restoreScrollOnPrependedRows?.(previousScrollTop, prependedRowCount);
        }

        if (this.values) {
            listComponent.refresh(true);
            const hasCurrentValueInLoadedList = value != null && listComponent.getIndicesForValues(value).length > 0;
            if (isPickerDisplayed && hasCurrentValueInLoadedList && scrollToCurrentValue) {
                listComponent.selectValue(value);
            } else if (isPickerDisplayed && listComponent.getHighlightedIndex() < 0) {
                listComponent.highlightIndex(0);
            }
        } else if (isPickerDisplayed) {
            const hasRefreshed = listComponent.selectValue(value);
            if (!hasRefreshed) {
                listComponent.refresh();
                if (listComponent.getHighlightedIndex() < 0) {
                    listComponent.highlightIndex(0);
                }
            }
        }
        this.alignPickerToComponent();
    }

    public setValueList(params: {
        valueList: TValue[] | Promise<TValue[] | undefined> | undefined;
        refresh?: boolean;
        isInitial?: boolean;
        scrollToCurrentValue?: boolean;
        prependedRowCount?: number;
    }): void {
        const { valueList } = params;

        if (!valueList || Array.isArray(valueList)) {
            // If valueList is an array, null or undefined, apply it synchronously.
            // This lets us immediately clear the existing list and hide any status label.
            // Useful for async searches where previous results must be removed so a
            // placeholder/CTA (e.g. `Start typing...`) is shown until new results arrive.
            this.setValueListInternal(params as any);
            return;
        }

        this.listComponent?.setIsLoading();
        valueList
            .then((values) => {
                if (values !== undefined) {
                    this.setValueListInternal({ ...params, valueList: values });
                    this.applyPendingTypeAhead();
                }
            })
            .catch(() => {
                this.setValueListInternal({ ...params, valueList: [], refresh: true });
                this.applyPendingTypeAhead();
            });
    }

    /**
     * This method updates the list of select options
     */
    protected setValues(values: TValue[] | undefined): void {
        this.values = values;
        this.searchStrings = this.getSearchStringsFromValues(values ?? []);
    }

    public override showPicker() {
        const { listComponent, value } = this;

        if (!listComponent) {
            return;
        }

        super.showPicker();

        // if value is undefined, we default to null and check the list of values for null
        const valueToUse: TValue[] | TValue | null = value ?? null;

        listComponent.selectValue(valueToUse);
        const idx = listComponent.getIndicesForValues(valueToUse)[0];

        if (idx != null) {
            this.tooltipFeature?.attemptToHideTooltip();
            listComponent.highlightIndex(idx);
        } else {
            listComponent.refresh();
            listComponent.highlightIndex(0);
        }
    }

    protected override beforeHidePicker(): void {
        super.beforeHidePicker();
        this.listComponent?.cancelStateAnnouncement();
        this.typeAhead.reset();
        this.pendingTypeAheadChars = [];
    }

    private createOrUpdatePillContainer(container: HTMLElement): void {
        if (!this.pillContainer) {
            const pillContainer = (this.pillContainer = this.createBean(
                new AgPillContainer<
                    TBeanCollection,
                    TProperties,
                    TGlobalEvents,
                    TCommon,
                    TPropertiesService,
                    TComponentSelectorType,
                    TValue
                >()
            ));
            this.addDestroyFunc(() => {
                this.destroyBean(this.pillContainer);
                this.pillContainer = null;
            });

            _clearElement(container);
            container.appendChild(pillContainer.getGui());

            const { config, eWrapper, ariaDeleteSelection } = this;

            pillContainer.init({
                eWrapper,
                valueFormatter: this.valueFormatter,
                onPillMouseDown: (e: MouseEvent) => {
                    e.stopImmediatePropagation();
                },
                announceItemFocus: () => {
                    this.announceAriaValue(ariaDeleteSelection);
                },
                focusAfterDelete: config.allowTyping ? () => this.focusTypingInputAtBoundary() : undefined,
                focusAfterForwardBoundary: config.allowTyping ? () => this.focusTypingInputAtBoundary() : undefined,
                onHorizontalArrowKeyDown: this.onPillHorizontalArrowKeyDown,
                getValue: () => this.getValue() as TValue[] | null,
                setValue: (value: TValue[] | null) => this.setValue(value, true),
            });
        }

        const previousPillCount = this.pillContainer.getGui().childElementCount;
        this.doWhileBlockingAnnouncement(() => this.pillContainer?.refresh());
        this.scrollTypingMultiSelectPillsToEndOnAdd(previousPillCount);
    }

    private scrollTypingMultiSelectPillsToEndOnAdd(previousPillCount: number): void {
        const { allowTyping, multiSelect, suppressMultiSelectPillRenderer } = this.config;

        if (!allowTyping || !multiSelect || suppressMultiSelectPillRenderer) {
            return;
        }

        const ePillContainer = this.pillContainer?.getGui();
        if (!ePillContainer || ePillContainer.childElementCount <= previousPillCount) {
            return;
        }

        _setScrollLeft(ePillContainer, ePillContainer.scrollWidth, this.isRtl());
    }

    private doWhileBlockingAnnouncement(func: () => void): void {
        this.skipWrapperAnnouncement = true;
        func();
        this.skipWrapperAnnouncement = false;
    }

    private readonly onPillHorizontalArrowKeyDown = (e: KeyboardEvent): void => {
        this.handleHorizontalNavigationKey(e);
    };

    private isPreviousHorizontalNavigation(key: string): boolean {
        return (key === KeyCode.LEFT) !== this.isRtl();
    }

    private isRtl(): boolean {
        return !!this.gos?.get('enableRtl');
    }

    private isTypingInputAtPillBoundary(): boolean {
        const inputEl = this.eInput.getInputElement();
        const { selectionStart, selectionEnd, value } = inputEl;

        if (selectionStart == null || selectionEnd == null || selectionStart !== selectionEnd) {
            return false;
        }

        const isRtl = this.isRtl();
        return isRtl ? selectionStart === (value ?? '').length : selectionStart === 0;
    }

    private focusTypingInputAtBoundary(): void {
        const inputEl = this.eInput.getInputElement();
        inputEl.focus();
        const caret = this.isRtl() ? inputEl.value.length : 0;
        inputEl.setSelectionRange(caret, caret);
    }

    private getActiveElementForKeyboardNavigation(): Element | null {
        if (this.beans?.eRootDiv) {
            return _getActiveDomElement(this.beans);
        }

        const inputEl = this.getTypingInputElement();

        if (!inputEl) {
            return document.activeElement;
        }

        return inputEl.ownerDocument?.activeElement ?? document.activeElement;
    }

    private onWrapperFocus(): void {
        const { eInput, config } = this;
        const { allowTyping, multiSelect, suppressDeselectAll } = config;

        // A subclass may hide the input while its picker is closed; focus then stays on the wrapper.
        if (allowTyping && eInput.isDisplayed()) {
            const focusableEl = eInput.getFocusableElement() as HTMLInputElement;
            focusableEl.focus();
            focusableEl.select();
        } else if (multiSelect && !suppressDeselectAll && !this.skipWrapperAnnouncement) {
            this.announceAriaValue(this.ariaDeselectAllItems);
        }
    }

    private onWrapperFocusOut(e: FocusEvent): void {
        if (!this.eWrapper.contains(e.relatedTarget as Element)) {
            this.hidePicker();
        }
    }

    private onDeselectAllMouseDown(e: MouseEvent): void {
        // don't expand or collapse picker when clicking on deselect all
        e.stopImmediatePropagation();
    }

    private onDeselectAllClick(): void {
        this.setValue([], true);
    }

    private buildSearchStringFromKeyboardEvent(searchKey: KeyboardEvent) {
        let { key } = searchKey;

        if (key === KeyCode.BACKSPACE) {
            this.searchString = this.searchString.slice(0, -1);
            key = '';
        } else if (!_isEventFromPrintableCharacter(searchKey)) {
            return;
        }

        searchKey.preventDefault();

        this.searchTextFromCharacter(key);
    }

    public isTypeAheadSearch(): boolean {
        const { allowTyping, searchType, filterList } = this.config;
        return (
            !allowTyping &&
            searchType == null &&
            !filterList &&
            !this.onSearchCallbackDebounced &&
            !this.hasPagedAsyncSource
        );
    }

    public typeAheadCharacter(char: string, typedAt: number = Date.now()): void {
        const { listComponent, searchStrings } = this;
        if (!listComponent) {
            return;
        }
        if (!searchStrings) {
            this.pendingTypeAheadChars.push({ char, typedAt });
            return;
        }
        const matchIdx = this.typeAhead.type(
            char,
            searchStrings.length,
            (idx) => searchStrings[idx],
            listComponent.getHighlightedIndex(),
            typedAt
        );
        if (matchIdx == null || matchIdx === -1) {
            return;
        }
        listComponent.highlightIndex(matchIdx);
    }

    private isTypingAhead(): boolean {
        return this.typeAhead.isActive() || this.pendingTypeAheadChars.length > 0;
    }

    private applyPendingTypeAhead(): void {
        const pending = this.pendingTypeAheadChars;
        this.pendingTypeAheadChars = [];
        for (let i = 0, len = pending.length; i < len; ++i) {
            const { char, typedAt } = pending[i];
            this.typeAheadCharacter(char, typedAt);
        }
    }

    private typeAheadFromKeyboardEvent(e: KeyboardEvent): void {
        if (!_isEventFromPrintableCharacter(e)) {
            return;
        }
        e.preventDefault();
        this.typeAheadCharacter(e.key);
    }

    private searchTextFromCharacter(char: string): void {
        this.searchString += char;
        this.runSearch();
        this.clearSearchString();
    }

    public searchTextFromString(str: string | null | undefined): void {
        str ??= '';
        this.searchString = str;
        if (this.onSearchCallbackDebounced) {
            this.setValueList({ valueList: undefined, refresh: true });
        }
        this.runSearch();
    }

    private getSearchStringsFromValues(values: TValue[]): string[] | undefined {
        if (typeof values[0] === 'object' && this.searchStringCreator) {
            return this.searchStringCreator(values);
        }

        return values.map((value) => (value === '' ? '' : this.valueFormatter(value)));
    }

    private filterListModel(filteredValues: TValue[]): void {
        const { filterList } = this.config;

        if (!filterList) {
            return;
        }

        this.setValueList({ valueList: filteredValues, refresh: true });
    }

    private runSearch() {
        if (!this.listComponent) {
            return;
        }
        if (this.onSearchCallbackDebounced) {
            // this can potentially update the searchStrings synchronously and asynchronously
            this.onSearchCallbackDebounced(this.searchString);
            return;
        }
        const searchStrings = this.searchStrings;

        if (!searchStrings) {
            this.listComponent.highlightIndex(-1);
            return;
        }

        const { suggestions, filteredValues } = this.getSuggestionsAndFilteredValues(this.searchString, searchStrings);
        const { filterList, highlightMatch, searchType = 'fuzzy' } = this.config;
        const shouldFilter = !!(filterList && this.searchString !== '');

        this.filterListModel(shouldFilter ? filteredValues : (this.values ?? []));

        if (!this.highlightEmptyValue()) {
            this.highlightListValue(suggestions, filteredValues, shouldFilter);
        }

        if (highlightMatch && searchType !== 'fuzzy') {
            this.listComponent?.highlightFilterMatch(this.searchString);
        }

        this.listComponent?.toggleVisibility();
    }

    private highlightEmptyValue(): boolean {
        if (this.searchString === '') {
            const emptyIdx = this.searchStrings?.indexOf('');
            if (emptyIdx !== undefined && emptyIdx !== -1) {
                this.listComponent?.highlightIndex(emptyIdx);
                return true;
            }
        }
        return false;
    }

    private highlightListValue(suggestions: string[], filteredValues: TValue[], shouldFilter: boolean): void {
        if (suggestions.length) {
            const topSuggestionIndex = shouldFilter ? 0 : this.searchStrings?.indexOf(suggestions[0]);
            if (topSuggestionIndex !== undefined) {
                this.listComponent?.highlightIndex(topSuggestionIndex);
            }
        } else {
            this.listComponent?.highlightIndex(-1);

            if (!shouldFilter || filteredValues.length) {
                this.listComponent?.ensureIndexVisible(0);
            } else if (shouldFilter) {
                // active-descendant is managed on the focusable element (wrapper/input),
                // so clear it there to avoid stale references after filtering to no results.
                const eAriaEl = this.getFocusableElement();
                _addOrRemoveAttribute(eAriaEl, 'data-active-option', null);
                _setAriaActiveDescendant(eAriaEl, null);
            }
        }
    }

    private getSuggestionsAndFilteredValues(
        searchValue: string,
        valueList: string[]
    ): { suggestions: string[]; filteredValues: TValue[] } {
        let suggestions: string[] = [];
        const filteredValues: TValue[] = [];

        if (!searchValue.length) {
            return { suggestions, filteredValues };
        }

        const { searchType = 'fuzzy', filterList } = this.config;
        const values = this.values ?? [];
        if (searchType === 'fuzzy') {
            const fuzzySearchResult = _fuzzySuggestions({
                inputValue: searchValue,
                allSuggestions: valueList,
                hideIrrelevant: true,
            });
            suggestions = fuzzySearchResult.values;

            const indices = fuzzySearchResult.indices;
            if (filterList && indices.length) {
                for (let i = 0; i < indices.length; i++) {
                    filteredValues.push(values[indices[i]]);
                }
            }
        } else {
            suggestions = valueList.filter((val, idx) => {
                const currentValue = val.toLocaleLowerCase();
                const valueToMatch = this.searchString.toLocaleLowerCase();

                const isMatch =
                    searchType === 'match'
                        ? currentValue.startsWith(valueToMatch)
                        : currentValue.includes(valueToMatch);
                if (filterList && isMatch) {
                    filteredValues.push(values[idx]);
                }
                return isMatch;
            });
        }

        return { suggestions, filteredValues };
    }

    private clearSearchString(): void {
        this.searchString = '';
    }

    public override setValue(
        value: TValue[] | TValue | null,
        silent?: boolean,
        fromPicker?: boolean,
        skipRendering?: boolean
    ): this {
        if (this.value === value) {
            this.updateTypingMultiSelectPlaceholder();
            return this;
        }

        const isArray = Array.isArray(value);

        if (value != null) {
            if (!isArray) {
                const indices = this.listComponent?.getIndicesForValues(value);
                if (!indices?.length) {
                    return this;
                }
            }

            if (!fromPicker) {
                this.listComponent?.selectValue(value);
            }
        }

        super.setValue(value, silent);

        if (!skipRendering) {
            this.renderSelectedValue(fromPicker);
        } else {
            this.updateTypingMultiSelectPlaceholder();
        }

        return this;
    }

    private onNavigationKeyDown(event: any, key: string, announceItem: () => void): void {
        // if we don't preventDefault the page body and/or grid scroll will move.
        event.preventDefault();

        const isDown = key === KeyCode.DOWN;

        if (!this.isPickerDisplayed && isDown) {
            this.showPicker();
            return;
        }

        this.listComponent?.onNavigationKeyDown(key, announceItem);
    }

    protected onEnterKeyDown(e: KeyboardEvent): void {
        const isTypingMultiSelect = !!(this.config.allowTyping && this.config.multiSelect);

        if (!this.isPickerDisplayed) {
            if (isTypingMultiSelect) {
                e.preventDefault();
                this.dispatchPickerEventAndHidePicker(this.value, true, e);
            }
            return;
        }

        e.preventDefault();

        if (this.listComponent?.getCurrentList()) {
            const highlightedValue = this.listComponent.getHighlightedValue();

            if (isTypingMultiSelect) {
                if (highlightedValue !== undefined) {
                    const values = this.getCurrentSelectionWithAppendedItem(highlightedValue);
                    this.listComponent.selectValue(values);
                    this.setValue(values, false, true);
                    this.resetTypingMultiSelectSearchState();
                    this.hidePicker();
                }
                return;
            }

            if (this.config.multiSelect || highlightedValue === undefined) {
                this.dispatchPickerEventAndHidePicker(this.value, true, e);
            } else {
                this.onListValueSelected(new Set<TValue>([highlightedValue]), true, e);
            }
        }
    }

    private getCurrentSelectionWithAppendedItem(item: TValue): TValue[] {
        const value = this.getValue();
        const values = Array.isArray(value) ? [...value] : value != null ? [value] : [];

        if (!values.some((selectedValue) => this.areValuesEquivalent(selectedValue, item))) {
            values.push(item);
        }

        return values;
    }

    private areValuesEquivalent(left: TValue, right: TValue): boolean {
        if (left === right) {
            return true;
        }

        if (typeof left === 'object' && typeof right === 'object' && left != null && right != null) {
            return this.valueFormatter(left) === this.valueFormatter(right);
        }

        return false;
    }

    private resetTypingMultiSelectSearchState(): void {
        this.searchString = '';
        this.eInput.setValue('', true);

        if (this.onSearchCallbackDebounced) {
            this.setValueList({ valueList: undefined, refresh: true });
            return;
        }

        if (this.config.filterList && this.values) {
            this.setValueList({ valueList: this.values, refresh: true });
        }
    }

    private updateTypingMultiSelectPlaceholder(inputValue?: string | null): void {
        const { allowTyping, multiSelect, placeholder } = this.config;

        if (!allowTyping || !multiSelect) {
            return;
        }

        const currentInputValue = inputValue ?? this.eInput.getValue() ?? '';
        const hasInputValue = currentInputValue.length > 0;
        const value = this.value;
        const hasSelectedValues =
            (Array.isArray(value) ? value.length > 0 : value != null) ||
            (this.listComponent?.getSelectedItems().size ?? 0) > 0;
        const nextPlaceholder = !hasInputValue && !hasSelectedValues ? placeholder : '';

        this.eInput.setInputPlaceholder(nextPlaceholder);

        this.updateTypingMultiSelectInputSize(currentInputValue, nextPlaceholder);
    }

    private updateTypingMultiSelectInputSize(inputValue: string, placeholder?: string): void {
        const inputEl = this.getTypingInputElement();

        if (!inputEl) {
            return;
        }

        const widthSource = inputValue || placeholder || '';
        // keep the input compact beside pills but still large enough for the current text.
        const nextSize = _clamp(widthSource.length + 1, 1, 32);

        if (inputEl.size !== nextSize) {
            inputEl.size = nextSize;
        }

        if (inputValue) {
            const ePillContainer = this.pillContainer?.getGui();
            if (ePillContainer) {
                _setScrollLeft(ePillContainer, ePillContainer.scrollWidth, this.isRtl());
            }
        }
    }

    private getTypingInputElement(): HTMLInputElement | undefined {
        const getInputElement = (this.eInput as Partial<typeof this.eInput>).getInputElement;
        if (typeof getInputElement !== 'function') {
            return;
        }

        return getInputElement.call(this.eInput);
    }

    private openPickerOnTypingIfNeeded(value: string | null | undefined): void {
        const {
            isPickerDisplayed,
            config: { allowTyping, multiSelect },
        } = this;

        if (allowTyping && multiSelect && !isPickerDisplayed && !!value) {
            this.showPicker();
        }
    }

    private onDeleteKeyDown(e: KeyboardEvent): void {
        const { eWrapper, beans } = this;
        const activeEl = _getActiveDomElement(beans);

        if (activeEl === eWrapper) {
            e.preventDefault();
            this.setValue([], true);
        }
    }

    private onBackspaceKeyDown(e: KeyboardEvent): void {
        if (!this.isTypingInputAtPillBoundary()) {
            return;
        }

        const value = this.getValue();
        const selectedValues = Array.isArray(value)
            ? value
            : value != null
              ? [value]
              : Array.from(this.listComponent?.getSelectedItems() ?? []);

        if (!selectedValues.length) {
            return;
        }

        e.preventDefault();
        this.setValue(selectedValues.slice(0, -1), true);
    }

    private onTabKeyDown(): void {
        const { config, isPickerDisplayed, listComponent } = this;
        const { multiSelect } = config;

        if (!isPickerDisplayed || !listComponent) {
            return;
        }

        if (multiSelect) {
            const values = this.getValueFromSet(listComponent.getSelectedItems());

            if (values) {
                this.setValue(values, false, true, true);
            }
        } else {
            const highlightedValue = listComponent.getHighlightedValue();
            if (highlightedValue !== undefined) {
                this.setValue(highlightedValue, false, true);
            }
        }
        this.hidePicker();
    }

    private getValueFromSet(valueSet: Set<TValue>): TValue[] | TValue | null {
        const { multiSelect } = this.config;
        // keep the historical return shape for non-multi-select editors:
        // always return a scalar (or null), never an array.
        // this is also prevents a misconfiguration from leaving more than one item selected.
        if (!multiSelect) {
            return valueSet.size ? valueSet.values().next().value : null;
        }

        // preserve the exact order in which the user selected values.
        // Set iteration order is insertion order, so this keeps pill order stable:
        // selecting "Orange" then "Aqua" remains ["Orange", "Aqua"].
        const selectedValues = Array.from(valueSet);
        return selectedValues.length ? selectedValues : null;
    }

    private onListValueSelected(valueSet: Set<TValue>, fromEnterKey: boolean, keyboardEvent?: KeyboardEvent): void {
        const newValue = this.getValueFromSet(valueSet);

        this.setValue(newValue, false, true);

        const { multiSelect, allowTyping } = this.config;

        if (multiSelect && allowTyping) {
            this.resetTypingMultiSelectSearchState();
            this.hidePicker();
        } else if (!multiSelect) {
            this.dispatchPickerEventAndHidePicker(newValue, fromEnterKey, keyboardEvent);
        }
    }

    private dispatchPickerEventAndHidePicker(
        value: TValue[] | TValue | null,
        fromEnterKey: boolean,
        keyboardEvent?: KeyboardEvent
    ): void {
        const event: AgFieldPickerValueSelectedEvent = {
            type: 'fieldPickerValueSelected',
            fromEnterKey,
            value,
            keyboardEvent,
        };

        this.dispatchLocalEvent(event);
        this.hidePicker();
    }

    public override getFocusableElement(): HTMLElement {
        const { allowTyping } = this.config;

        if (allowTyping) {
            return this.eInput.getFocusableElement();
        }

        return super.getFocusableElement();
    }

    private handleHorizontalNavigationKey(e: KeyboardEvent): void {
        const { allowTyping, multiSelect } = this.config;

        if (!allowTyping) {
            e.preventDefault();
            this.listComponent?.highlightIndex(-1);
            this.pillContainer?.onNavigationKeyDown(e);
            return;
        }

        const pillContainer = this.pillContainer;
        if (!pillContainer) {
            return;
        }

        if (!multiSelect) {
            return;
        }

        const activeEl = this.getActiveElementForKeyboardNavigation();
        const isPrevious = this.isPreviousHorizontalNavigation(e.key);
        const inputEl = this.eInput.getInputElement();

        if (activeEl === inputEl) {
            if (isPrevious && this.isTypingInputAtPillBoundary()) {
                this.listComponent?.highlightIndex(-1);
                pillContainer.onNavigationKeyDown(e);
            }
            return;
        }

        if (pillContainer.getGui().contains(activeEl)) {
            this.listComponent?.highlightIndex(-1);
            const activeBefore = activeEl;
            pillContainer.onNavigationKeyDown(e);

            // Navigating forward from the last pill should move focus back into the input.
            if (!isPrevious && this.getActiveElementForKeyboardNavigation() === activeBefore) {
                this.focusTypingInputAtBoundary();
            }
        }
    }

    private handlePageNavigationKey(e: KeyboardEvent, key: string): void {
        const { allowTyping } = this.config;

        if (allowTyping && (key === KeyCode.PAGE_HOME || key === KeyCode.PAGE_END)) {
            e.preventDefault();
            const inputEl = this.eInput.getInputElement();
            const target = key === KeyCode.PAGE_HOME ? 0 : inputEl.value.length;
            inputEl.setSelectionRange(target, target);
            return;
        }

        e.preventDefault();
        if (this.pickerComponent) {
            this.listComponent?.navigateToPage(key as 'PageUp' | 'PageDown' | 'Home' | 'End');
        }
    }

    private handleVerticalNavigationKey(e: KeyboardEvent, key: string, isComposing: boolean): void {
        if (isComposing) {
            return;
        }

        this.onNavigationKeyDown(e, key, () => {
            if (this.config.multiSelect) {
                this.doWhileBlockingAnnouncement(() => this.eWrapper.focus());
                this.announceAriaValue(this.ariaToggleSelection);
            }
        });
    }

    private handleEscapeKey(e: KeyboardEvent): void {
        if (!this.isPickerDisplayed) {
            return;
        }

        if (_isVisible(this.listComponent!.getGui())) {
            e.preventDefault();
            this.richSelectCallbacks.stopPropagationCallbacks.stopPropagation(e);
        }
        this.hidePicker();
    }

    private handleEnterKey(e: KeyboardEvent, isComposing: boolean): void {
        if (isComposing) {
            e.preventDefault();
            return;
        }

        this.onEnterKeyDown(e);
    }

    private handleSpaceKey(e: KeyboardEvent, isComposing: boolean): void {
        const { allowTyping, multiSelect } = this.config;
        const { isPickerDisplayed, listComponent } = this;
        const shouldToggleSelectionWithSpace =
            !isComposing &&
            isPickerDisplayed &&
            multiSelect &&
            !!listComponent &&
            (!allowTyping || (this.eInput.getValue() ?? '') === '');

        if (!allowTyping || isComposing || shouldToggleSelectionWithSpace) {
            e.preventDefault();
        }

        if (shouldToggleSelectionWithSpace && listComponent) {
            const highlightedValue = listComponent.getHighlightedValue();
            if (highlightedValue !== undefined) {
                this.spaceKeyAction.arm(e, () => listComponent.toggleListItemSelection(highlightedValue));
            }
        } else if (!multiSelect && this.isTypingAhead() && this.isTypeAheadSearch()) {
            this.typeAheadFromKeyboardEvent(e);
        }
    }

    private handleBackspaceKey(e: KeyboardEvent, isComposing: boolean): void {
        if (!isComposing && this.config.allowTyping && this.config.multiSelect) {
            this.onBackspaceKeyDown(e);
        }
    }

    private handleDeleteKey(e: KeyboardEvent): void {
        if (this.config.multiSelect && !this.config.suppressDeselectAll) {
            this.onDeleteKeyDown(e);
        }
    }

    private handleSearchWithoutTyping(e: KeyboardEvent): void {
        if (this.config.allowTyping) {
            return;
        }
        if (this.isTypeAheadSearch()) {
            this.typeAheadFromKeyboardEvent(e);
        } else {
            // this allows searching even without the input field, this is for historical reasons
            this.buildSearchStringFromKeyboardEvent(e);
        }
    }

    protected override onKeyDown(e: KeyboardEvent): void {
        const { key, isComposing } = e;

        switch (key) {
            case KeyCode.LEFT:
            case KeyCode.RIGHT:
                this.handleHorizontalNavigationKey(e);
                break;
            case KeyCode.PAGE_HOME:
            case KeyCode.PAGE_END:
            case KeyCode.PAGE_UP:
            case KeyCode.PAGE_DOWN:
                this.handlePageNavigationKey(e, key);
                break;
            case KeyCode.DOWN:
            case KeyCode.UP:
                this.handleVerticalNavigationKey(e, key, isComposing);
                break;
            case KeyCode.ESCAPE:
                this.handleEscapeKey(e);
                break;
            case KeyCode.ENTER:
                this.handleEnterKey(e, isComposing);
                break;
            case KeyCode.SPACE:
                this.handleSpaceKey(e, isComposing);
                break;
            case KeyCode.BACKSPACE:
                this.handleBackspaceKey(e, isComposing);
                break;
            case KeyCode.TAB:
                this.onTabKeyDown();
                break;
            case KeyCode.DELETE:
                this.handleDeleteKey(e);
                break;
            default:
                this.handleSearchWithoutTyping(e);
        }
    }

    private announceAriaValue(value: string): void {
        this.beans.ariaAnnounce.announceValue(value, 'richSelect');
    }

    public override destroy(): void {
        this.selectedValueRendererGuard.invalidate();
        this.destroySelectedValueRenderer();
        this.asyncRequests?.destroy();
        this.asyncRequests = undefined;
        this.hasPagedAsyncSource = false;

        if (this.listComponent) {
            this.listComponent = this.destroyBean(this.listComponent);
        }

        this.searchStrings = undefined;

        super.destroy();
    }
}

/**
 * cell renderers are used in a few places. they bind to dom slightly differently to other cell renders as they
 * can return back strings (instead of html element) in the getGui() method. common code placed here to handle that.
 */
export function _bindCellRendererToHtmlElement(
    cellRendererPromise: AgPromise<IComponent<any> | undefined>,
    eTarget: HTMLElement,
    beforeAppend?: (cellRenderer: IComponent<any>) => boolean
) {
    cellRendererPromise.then((cellRenderer) => {
        if (!cellRenderer || (beforeAppend && !beforeAppend(cellRenderer))) {
            return;
        }
        const gui = cellRenderer.getGui();

        if (gui != null) {
            eTarget.appendChild(gui);
        }
    });
}

type RichSelectValueFormatter<TValue> = (value: TValue | TValue[] | null | undefined) => string;

export function resolveRichSelectValueFormatter<TValue>(
    valueFormatter?: AgRichSelectBaseParams<string, TValue>['valueFormatter']
): RichSelectValueFormatter<TValue> {
    return (value) => valueFormatter?.(value) ?? String(value ?? '');
}
