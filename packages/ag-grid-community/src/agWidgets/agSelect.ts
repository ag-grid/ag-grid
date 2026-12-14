import type {
    AgBeanCollection,
    AgComponentSelector,
    AgCoreBean,
    AgEvent,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
    ITooltipFeature,
    TooltipCtrl,
    TooltipDetails,
} from 'ag-stack';
import {
    KeyCode,
    _addManagedElementListeners,
    _isElementOverflowingCallback,
    _isEventFromPrintableCharacter,
    _setAriaActiveDescendant,
    _setAriaLabelledBy,
    _setAriaReadOnly,
} from 'ag-stack';

import type { AgListActiveItemChangedEvent, ListOption } from './agList';
import { AgList } from './agList';
import { AgPickerField } from './agPickerField';
import type { AgPickerFieldParams } from './agPickerFieldParams';
import agSelectCSS from './agSelect.css';
import type { AgWidgetSelectorType } from './agWidgetSelectorType';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgSelectParams<TComponentSelectorType extends string, TValue = string> extends Omit<
    AgPickerFieldParams<TComponentSelectorType>,
    'pickerType' | 'pickerAriaLabelKey' | 'pickerAriaLabelValue'
> {
    options?: ListOption<TValue>[];
    pickerType?: string;
    pickerAriaLabelKey?: string;
    pickerAriaLabelValue?: string;
    placeholder?: string;
    readOnly?: boolean;
    listVariant?: string;
}
type AgSelectEvent = 'selectedItem' | 'activeItemChanged';
export interface AgSelectSelectedItemEvent extends AgEvent<'selectedItem'> {
    /** The keydown that committed the value, when committed via keyboard. Absent for mouse commits. */
    keyboardEvent?: KeyboardEvent;
}
/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgSelect<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
    TValue = string | null,
> extends AgPickerField<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    TValue,
    AgSelectParams<TComponentSelectorType, TValue> & AgPickerFieldParams<TComponentSelectorType>,
    AgSelectEvent,
    AgList<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        AgSelectEvent,
        TValue
    >
> {
    protected listComponent:
        | AgList<
              TBeanCollection,
              TProperties,
              TGlobalEvents,
              TCommon,
              TPropertiesService,
              TComponentSelectorType,
              AgSelectEvent,
              TValue
          >
        | undefined;
    private tooltipFeature?: ITooltipFeature;
    private commitKeyboardEvent?: KeyboardEvent;
    private readOnly = false;

    constructor(config?: AgSelectParams<TComponentSelectorType, TValue>) {
        super({
            pickerAriaLabelKey: 'ariaLabelSelectField',
            pickerAriaLabelValue: 'Select Field',
            pickerType: 'ag-list',
            className: 'ag-select',
            pickerIcon: 'selectOpen',
            ariaRole: 'combobox',
            ...config,
        });
        this.registerCSS(agSelectCSS);
    }

    public override postConstruct(): void {
        this.tooltipFeature = this.createOptionalManagedBean(
            this.beans.registry.createDynamicBean<ITooltipFeature & AgCoreBean<TBeanCollection>>(
                'tooltipFeature',
                false,
                {
                    shouldDisplayTooltip: _isElementOverflowingCallback(() => this.eDisplayField),
                    getGui: () => this.getGui(),
                    getLocation: () => 'select',
                    getTooltip: () => ({
                        params: {
                            value: this.listComponent?.getValue(),
                            valueFormatted: this.listComponent?.getDisplayValue(),
                        },
                    }),
                } satisfies TooltipCtrl<'select', TooltipDetails<'select'>>
            )
        );
        super.postConstruct();
        this.createListComponent();

        const { options, value, placeholder, readOnly } = this.config;
        if (options != null) {
            this.addOptions(options);
        }
        if (value != null) {
            // need to reapply value after list component created
            this.setValue(value, true);
        }
        if (placeholder && value == null) {
            this.eDisplayField.textContent = placeholder;
        }
        if (readOnly != null) {
            this.setReadOnly(readOnly);
        }

        _addManagedElementListeners(this, this.eWrapper, { focusout: this.onWrapperFocusOut.bind(this) });
    }

    private onWrapperFocusOut(e: FocusEvent): void {
        if (!this.eWrapper.contains(e.relatedTarget as Element)) {
            this.hidePicker();
        }
    }

    private createListComponent(): void {
        const listComponent = this.createBean(
            new AgList<
                TBeanCollection,
                TProperties,
                TGlobalEvents,
                TCommon,
                TPropertiesService,
                TComponentSelectorType,
                AgSelectEvent,
                TValue
            >('select', this.config.listVariant)
        );
        this.listComponent = listComponent;
        listComponent.setParentComponent(this);

        const eListAriaEl = listComponent.getAriaElement();
        const listId = `ag-select-list-${listComponent.getCompId()}`;

        eListAriaEl.setAttribute('id', listId);
        // Keep the list's `aria-labelledby` back-reference (points at the always-present wrapper, so it
        // never dangles), but gate `aria-controls` on the expand state instead of setting it up front.
        _setAriaLabelledBy(eListAriaEl, this.getAriaElement().id);
        this.setAriaControlsId(listId);

        _addManagedElementListeners(listComponent, listComponent.getGui(), {
            mousedown: (e) => {
                e?.preventDefault();
            },
        });

        listComponent.addManagedListeners(listComponent, {
            selectedItem: () => {
                this.hidePicker();
                this.dispatchLocalEvent<AgSelectSelectedItemEvent>({
                    type: 'selectedItem',
                    keyboardEvent: this.commitKeyboardEvent,
                });
            },
            fieldValueChanged: () => {
                if (!this.listComponent) {
                    return;
                }
                this.setValue(this.listComponent.getValue()!, false, true);
                this.hidePicker();
            },
            activeItemChanged: ({ activeId }: AgListActiveItemChangedEvent) => {
                _setAriaActiveDescendant(this.getAriaElement(), this.isPickerDisplayed ? activeId : null);
            },
        });
    }

    protected createPickerComponent() {
        // do not create the picker every time to save state
        return this.listComponent!;
    }

    protected override beforeHidePicker(): void {
        this.listComponent?.hideItemTooltip();
        this.listComponent?.resetInputTracking();
        _setAriaActiveDescendant(this.getAriaElement(), null);
        super.beforeHidePicker();
    }

    public setReadOnly(readOnly: boolean): this {
        this.readOnly = readOnly;
        _setAriaReadOnly(this.getAriaElement(), readOnly);
        this.toggleCss('ag-select-readonly', readOnly);
        if (readOnly) {
            this.hidePicker();
        }
        return this;
    }

    protected override onLabelOrWrapperMouseDown(e?: MouseEvent): void {
        if (this.readOnly) {
            this.eWrapper.focus();
            return;
        }
        super.onLabelOrWrapperMouseDown(e);
    }

    protected override onKeyDown(e: KeyboardEvent): void {
        if (this.readOnly) {
            if ((e.ctrlKey || e.metaKey) && e.code === KeyCode.A) {
                e.preventDefault();
                this.eDisplayField.ownerDocument.getSelection()?.selectAllChildren(this.eDisplayField);
            }
            return;
        }
        const { key } = e;

        if (key === KeyCode.TAB) {
            this.hidePicker();
        }

        switch (key) {
            case KeyCode.ENTER:
            case KeyCode.UP:
            case KeyCode.DOWN:
            case KeyCode.PAGE_UP:
            case KeyCode.PAGE_DOWN:
            case KeyCode.PAGE_HOME:
            case KeyCode.PAGE_END:
                e.preventDefault();
                if (this.isPickerDisplayed) {
                    // handleKeyDown commits synchronously, firing `selectedItem` before it returns, so
                    // stash the Enter keydown here for that dispatch to forward (e.g. for post-edit nav).
                    this.commitKeyboardEvent = key === KeyCode.ENTER ? e : undefined;
                    this.listComponent?.handleKeyDown(e);
                    this.commitKeyboardEvent = undefined;
                } else {
                    super.onKeyDown(e);
                }
                break;
            case KeyCode.ESCAPE:
                super.onKeyDown(e);
                break;
            case KeyCode.SPACE:
                if (this.isPickerDisplayed) {
                    e.preventDefault();
                    if (_isEventFromPrintableCharacter(e) && this.listComponent?.hasActiveTypeAhead()) {
                        this.typeCharacter(key);
                    }
                } else {
                    super.onKeyDown(e);
                }
                break;
            default:
                if (_isEventFromPrintableCharacter(e)) {
                    e.preventDefault();
                    this.typeCharacter(key);
                }
                break;
        }
    }

    public typeCharacter(char: string): void {
        if (this.readOnly || this.isDisabled()) {
            return;
        }
        // The list ignores highlights on hidden items, so it must be open first.
        if (!this.isPickerDisplayed) {
            this.showPicker();
        }
        this.listComponent?.typeCharacter(char);
    }

    public override showPicker() {
        const listComponent = this.listComponent;
        if (this.readOnly || !listComponent) {
            return;
        }

        super.showPicker();

        listComponent.refreshHighlighted();
    }

    protected override getPickerWidthAdjustment(): number {
        if (this.config.fitDropdownToContent || this.maxPickerWidth != null) {
            return 0;
        }
        return this.listComponent?.getTickWidthAdjustment() ?? 0;
    }

    public addOptions(options: ListOption<TValue>[]): this {
        for (const option of options) {
            this.addOption(option);
        }

        return this;
    }

    public addOption(option: ListOption<TValue>): this {
        this.listComponent!.addOption(option);

        return this;
    }

    public clearOptions(): this {
        this.listComponent?.clearOptions();
        this.setValue(undefined, true);
        return this;
    }

    public updateOptions(options: ListOption<TValue>[]): this {
        if (this.listComponent?.updateOptions(options)) {
            this.setValue(undefined, true);
        }
        return this;
    }

    public override setValue(value?: TValue, silent?: boolean, fromPicker?: boolean): this {
        const {
            listComponent,
            config: { placeholder },
            eDisplayField,
            tooltipFeature,
        } = this;
        if (this.value === value || !listComponent) {
            return this;
        }

        if (!fromPicker) {
            listComponent.setValue(value, true);
        }

        const newValue = listComponent.getValue();

        if (newValue === this.getValue()) {
            return this;
        }

        let displayValue = listComponent.getDisplayValue();
        if (displayValue == null && placeholder) {
            displayValue = placeholder;
        }

        eDisplayField.textContent = displayValue!;

        tooltipFeature?.setTooltipAndRefresh(displayValue ?? null);

        return super.setValue(value, silent);
    }

    public override destroy(): void {
        this.listComponent = this.destroyBean(this.listComponent);

        super.destroy();
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const AgSelectSelector: AgComponentSelector<AgWidgetSelectorType> = {
    selector: 'AG-SELECT',
    component: AgSelect,
};
