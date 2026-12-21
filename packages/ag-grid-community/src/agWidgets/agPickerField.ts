import type {
    AddPopupParams,
    AgAbstractComponent,
    AgBeanCollection,
    AgElementParams,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
} from 'ag-stack';
import {
    KeyCode,
    RefPlaceholder,
    _addManagedElementListeners,
    _formatSize,
    _getAbsoluteWidth,
    _getInnerHeight,
    _getInnerWidth,
    _isNothingFocused,
    _setAriaControls,
    _setAriaDisabled,
    _setAriaExpanded,
    _setAriaRole,
    _setElementWidth,
} from 'ag-stack';

import type { AgAbstractFieldEvent } from './agAbstractField';
import { AgAbstractField } from './agAbstractField';
import agPickerFieldCSS from './agPickerField.css';
import type { AgPickerFieldParams } from './agPickerFieldParams';

type AgPickerFieldEvent = AgAbstractFieldEvent | 'pickerHidden';

const AgPickerFieldElement: AgElementParams<any> = {
    tag: 'div',
    cls: 'ag-picker-field',
    role: 'presentation',
    children: [
        { tag: 'div', ref: 'eLabel' },
        {
            tag: 'div',
            ref: 'eWrapper',
            cls: 'ag-wrapper ag-picker-field-wrapper ag-picker-collapsed',
            children: [
                { tag: 'div', ref: 'eDisplayField', cls: 'ag-picker-field-display' },
                { tag: 'div', ref: 'eIcon', cls: 'ag-picker-field-icon', attrs: { 'aria-hidden': 'true' } },
            ],
        },
    ],
};

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export abstract class AgPickerField<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
    TValue,
    TConfig extends AgPickerFieldParams<TComponentSelectorType> = AgPickerFieldParams<TComponentSelectorType>,
    TEventType extends string = AgPickerFieldEvent,
    TComponent extends AgAbstractComponent<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        TEventType | AgPickerFieldEvent
    > = AgAbstractComponent<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        TEventType | AgPickerFieldEvent
    >,
> extends AgAbstractField<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    TValue,
    TConfig,
    TEventType | AgPickerFieldEvent
> {
    protected abstract createPickerComponent(): TComponent;

    protected pickerComponent: TComponent | undefined;
    protected isPickerDisplayed: boolean = false;

    protected maxPickerHeight: string | undefined;
    protected variableWidth: boolean;
    private readonly fitDropdownToContent: boolean;
    protected minPickerWidth: string | undefined;
    protected maxPickerWidth: string | undefined;
    protected override value: TValue;

    private skipClick: boolean = false;
    private pickerGap: number = 4;

    private hideCurrentPicker: (() => void) | null = null;
    private destroyMouseWheelFunc: (() => null) | undefined;
    private readonly ariaRole?: string;
    // Id of the picker's list element. Only in the DOM while the picker is shown, so `aria-controls`
    // is gated on the expand state (see `toggleExpandedStyles`) rather than set permanently.
    private ariaControlsId?: string;

    protected readonly eLabel: HTMLElement = RefPlaceholder;
    protected readonly eWrapper: HTMLElement = RefPlaceholder;
    protected readonly eDisplayField: HTMLElement = RefPlaceholder;
    private readonly eIcon: HTMLButtonElement = RefPlaceholder;

    constructor(config?: TConfig) {
        super(config, config?.template ?? AgPickerFieldElement, config?.agComponents ?? [], config?.className);
        this.registerCSS(agPickerFieldCSS);

        this.ariaRole = config?.ariaRole;
        this.fitDropdownToContent = !!config?.fitDropdownToContent;
        this.onPickerFocusIn = this.onPickerFocusIn.bind(this);
        this.onPickerFocusOut = this.onPickerFocusOut.bind(this);

        if (!config) {
            return;
        }

        const { pickerGap, maxPickerHeight, variableWidth, minPickerWidth, maxPickerWidth } = config;

        if (pickerGap != null) {
            this.pickerGap = pickerGap;
        }

        this.variableWidth = !!variableWidth;

        if (maxPickerHeight != null) {
            this.setPickerMaxHeight(maxPickerHeight);
        }

        if (minPickerWidth != null) {
            this.setPickerMinWidth(minPickerWidth);
        }

        if (maxPickerWidth != null) {
            this.setPickerMaxWidth(maxPickerWidth);
        }
    }

    public override postConstruct() {
        super.postConstruct();

        this.setupAria();

        const displayId = `ag-${this.getCompId()}-display`;
        this.eDisplayField.setAttribute('id', displayId);

        const ariaEl = this.getAriaElement();
        _addManagedElementListeners(this, ariaEl, { keydown: this.onKeyDown.bind(this) });

        _addManagedElementListeners(this, this.eLabel, { mousedown: this.onLabelOrWrapperMouseDown.bind(this) });
        _addManagedElementListeners(this, this.eWrapper, { mousedown: this.onLabelOrWrapperMouseDown.bind(this) });

        const { pickerIcon, inputWidth } = this.config;

        if (pickerIcon) {
            const icon = this.beans.iconSvc.createIconNoSpan(pickerIcon);
            if (icon) {
                this.eIcon.appendChild(icon);
            }
        }

        if (inputWidth != null) {
            this.setInputWidth(inputWidth);
        }
    }

    protected setupAria(): void {
        const ariaEl = this.getAriaElement();

        this.refreshFocusability();

        _setAriaExpanded(ariaEl, false);

        if (this.ariaRole) {
            _setAriaRole(ariaEl, this.ariaRole);
        }
    }

    public override setDisabled(disabled: boolean): this {
        super.setDisabled(disabled);
        this.refreshFocusability();
        return this;
    }

    private refreshFocusability(): void {
        const disabled = this.isDisabled();
        const tabIndex = disabled ? '-1' : this.gos.get('tabIndex')!.toString();
        const { eWrapper } = this;
        const ariaEl = this.getAriaElement();

        ariaEl.setAttribute('tabindex', tabIndex);
        if (eWrapper !== ariaEl) {
            eWrapper.setAttribute('tabindex', tabIndex);
        }

        if (disabled) {
            _setAriaDisabled(ariaEl, true);
        } else {
            ariaEl.removeAttribute('aria-disabled');
        }
    }

    protected onLabelOrWrapperMouseDown(e?: MouseEvent): void {
        if (e) {
            const focusableEl = this.getFocusableElement();
            // if the focusableEl is not the wrapper and the mousedown
            // targets the focusableEl, we should not expand/collapse the picker.
            // Note: this will happen when AgRichSelect is set with `allowTyping=true`
            if (focusableEl !== this.eWrapper && e?.target === focusableEl) {
                return;
            }

            // this prevents a BUG where MouseDown causes the element to be focused
            // after the picker is shown and focus ends up being lost.
            e.preventDefault();
            this.getFocusableElement().focus();
        }

        if (this.skipClick) {
            this.skipClick = false;
            return;
        }

        if (this.isDisabled()) {
            return;
        }

        if (this.isPickerDisplayed) {
            this.hidePicker();
        } else {
            this.showPicker();
        }
    }

    protected onKeyDown(e: KeyboardEvent): void {
        switch (e.key) {
            case KeyCode.UP:
            case KeyCode.DOWN:
            case KeyCode.ENTER:
            case KeyCode.SPACE:
                e.preventDefault();
                this.onLabelOrWrapperMouseDown();
                break;
            case KeyCode.ESCAPE:
                if (this.isPickerDisplayed) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (this.hideCurrentPicker) {
                        this.hideCurrentPicker();
                    }
                }
                break;
        }
    }

    public showPicker() {
        this.isPickerDisplayed = true;

        this.pickerComponent ??= this.createPickerComponent();

        const pickerGui = this.pickerComponent.getGui();
        pickerGui.addEventListener('focusin', this.onPickerFocusIn);
        pickerGui.addEventListener('focusout', this.onPickerFocusOut);

        this.hideCurrentPicker = this.renderAndPositionPicker();

        this.toggleExpandedStyles(true);
    }

    protected renderAndPositionPicker(): () => void {
        const ePicker = this.pickerComponent!.getGui();

        if (!this.gos.get('suppressScrollWhenPopupsAreOpen')) {
            [this.destroyMouseWheelFunc] = this.addManagedEventListeners({
                bodyScroll: () => {
                    this.hidePicker();
                },
            });
        }

        const translate = this.getLocaleTextFunc();

        const {
            config: { pickerAriaLabelKey, pickerAriaLabelValue, modalPicker = true },
            maxPickerHeight,
            minPickerWidth,
            maxPickerWidth,
            variableWidth,
            fitDropdownToContent,
            beans,
            eWrapper,
        } = this;

        const popupParams: AddPopupParams<string> = {
            modal: modalPicker,
            eChild: ePicker,
            closeOnEsc: true,
            closedCallback: () => {
                const shouldRestoreFocus = _isNothingFocused(beans);
                this.beforeHidePicker();

                if (shouldRestoreFocus && this.isAlive()) {
                    this.getFocusableElement().focus();
                }
            },
            ariaLabel: translate(pickerAriaLabelKey, pickerAriaLabelValue),
            anchorToElement: eWrapper,
        };

        // need to set position before adding to the dom
        ePicker.style.position = 'absolute';
        const popupSvc = beans.popupSvc!;
        const addPopupRes = popupSvc.addPopup(popupParams);

        if (fitDropdownToContent) {
            const { style } = ePicker;
            style.minWidth = _formatSize(_getAbsoluteWidth(eWrapper));
            style.width = 'max-content';
            style.maxWidth = maxPickerWidth ?? '';
        } else if (variableWidth) {
            if (minPickerWidth) {
                ePicker.style.minWidth = minPickerWidth;
            }
            ePicker.style.width = _formatSize(_getAbsoluteWidth(eWrapper));
            if (maxPickerWidth) {
                ePicker.style.maxWidth = maxPickerWidth;
            }
        } else {
            _setElementWidth(ePicker, maxPickerWidth ?? _getAbsoluteWidth(eWrapper));
        }

        const maxHeight = maxPickerHeight ?? `${_getInnerHeight(popupSvc.getPopupParent())}px`;

        ePicker.style.setProperty('max-height', maxHeight);

        const widthAdjustment = this.getPickerWidthAdjustment();
        if (widthAdjustment > 0) {
            const width = ePicker.offsetWidth;
            const availableWidth = Math.min(
                _getInnerWidth(popupSvc.getPopupParent()),
                eWrapper.ownerDocument.documentElement.clientWidth
            );
            if (availableWidth > width) {
                _setElementWidth(ePicker, Math.min(width + widthAdjustment, availableWidth));
            }
        }

        this.alignPickerToComponent();

        return addPopupRes.hideFunc;
    }

    protected getPickerWidthAdjustment(): number {
        return 0;
    }

    protected alignPickerToComponent(): void {
        if (!this.pickerComponent) {
            return;
        }

        const {
            pickerGap,
            config: { pickerType },
            beans: { popupSvc, gos },
            eWrapper,
            pickerComponent,
        } = this;

        const alignSide = gos.get('enableRtl') ? 'right' : 'left';

        popupSvc!.positionPopupByComponent({
            type: pickerType,
            eventSource: eWrapper,
            ePopup: pickerComponent.getGui(),
            position: 'under',
            alignSide,
            keepWithinBounds: true,
            nudgeY: pickerGap,
        });
    }

    protected beforeHidePicker(): void {
        if (this.destroyMouseWheelFunc) {
            this.destroyMouseWheelFunc();
            this.destroyMouseWheelFunc = undefined;
        }

        this.toggleExpandedStyles(false);

        const pickerGui = this.pickerComponent!.getGui();

        pickerGui.removeEventListener('focusin', this.onPickerFocusIn);
        pickerGui.removeEventListener('focusout', this.onPickerFocusOut);

        this.isPickerDisplayed = false;
        this.pickerComponent = undefined;
        this.hideCurrentPicker = null;
    }

    protected toggleExpandedStyles(expanded: boolean): void {
        if (!this.isAlive()) {
            return;
        }

        const ariaEl = this.getAriaElement();

        _setAriaExpanded(ariaEl, expanded);
        if (this.ariaControlsId != null) {
            _setAriaControls(ariaEl, expanded ? this.ariaControlsId : null);
        }

        const classList = this.eWrapper.classList;
        classList.toggle('ag-picker-expanded', expanded);
        classList.toggle('ag-picker-collapsed', !expanded);
    }

    private onPickerFocusIn(): void {
        this.togglePickerHasFocus(true);
    }

    private onPickerFocusOut(e: FocusEvent): void {
        if (!this.pickerComponent?.getGui().contains(e.relatedTarget as Element)) {
            this.togglePickerHasFocus(false);
        }
    }

    private togglePickerHasFocus(focused: boolean): void {
        if (!this.pickerComponent) {
            return;
        }

        this.eWrapper.classList.toggle('ag-picker-has-focus', focused);
    }

    public hidePicker(): void {
        if (this.hideCurrentPicker) {
            this.hideCurrentPicker();
            this.dispatchLocalEvent({
                type: 'pickerHidden',
            });
        }
    }

    public setInputWidth(width: number | 'flex'): this {
        _setElementWidth(this.eWrapper, width);
        return this;
    }

    public override getFocusableElement(): HTMLElement {
        return this.eWrapper;
    }

    // Called by subclasses once the list is created, so `aria-controls` can be gated on expand state.
    protected setAriaControlsId(controlsId: string): void {
        this.ariaControlsId = controlsId;
    }

    public setPickerGap(gap: number): this {
        this.pickerGap = gap;

        return this;
    }

    public setPickerMinWidth(width?: number | string): this {
        if (typeof width === 'number') {
            width = `${width}px`;
        }
        this.minPickerWidth = width ?? undefined;
        return this;
    }

    public setPickerMaxWidth(width?: number | string): this {
        if (typeof width === 'number') {
            width = `${width}px`;
        }
        this.maxPickerWidth = width ?? undefined;
        return this;
    }

    public setPickerMaxHeight(height?: number | string): this {
        if (typeof height === 'number') {
            height = `${height}px`;
        }

        this.maxPickerHeight = height ?? undefined;
        return this;
    }

    public override destroy(): void {
        this.hidePicker();
        super.destroy();
    }
}
