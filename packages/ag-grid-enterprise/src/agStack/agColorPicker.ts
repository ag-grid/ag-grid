import type { AgBeanCollection, AgComponentSelector, BaseEvents, BaseProperties, IPropertiesService } from 'ag-stack';
import { _createAgElement, _getDocument, _setAriaHasPopup } from 'ag-stack';

import type { AgPickerFieldParams, _AgWidgetSelectorType } from 'ag-grid-community';
import { AgPickerField } from 'ag-grid-community';

import { AgColor } from './agColor';
import { AgColorPanel } from './agColorPanel';
import agColorPickerCSS from './agColorPicker.css';
import type { AgDialogCallbacks } from './agDialog';
import { AgDialog } from './agDialog';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface AgColorPickerParams<TComponentSelectorType extends string> extends Omit<
    AgPickerFieldParams<TComponentSelectorType>,
    'pickerType' | 'pickerAriaLabelKey' | 'pickerAriaLabelValue'
> {
    pickerType?: string;
    pickerAriaLabelKey?: string;
    pickerAriaLabelValue?: string;
    dialogCallbacks?: AgDialogCallbacks<any, any>;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgColorPicker<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
> extends AgPickerField<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    string,
    AgColorPickerParams<TComponentSelectorType> & AgPickerFieldParams<TComponentSelectorType>,
    string,
    AgDialog<TBeanCollection, TProperties, TGlobalEvents, TCommon, TPropertiesService, TComponentSelectorType>
> {
    private isDestroyingPicker: boolean;
    private eDisplayFieldColor: HTMLElement;
    private eDisplayFieldText: HTMLElement;

    constructor(config?: AgColorPickerParams<TComponentSelectorType>) {
        super({
            pickerAriaLabelKey: 'ariaLabelColorPicker',
            pickerAriaLabelValue: 'Color Picker',
            pickerType: 'ag-list',
            className: 'ag-color-picker',
            pickerIcon: 'chartsColorPicker',
            ariaRole: 'button',
            ...config,
        });
        this.registerCSS(agColorPickerCSS);
    }

    protected override setupAria(): void {
        super.setupAria();
        _setAriaHasPopup(this.getAriaElement(), 'dialog');
    }

    public override postConstruct() {
        this.eDisplayFieldColor = _createAgElement({
            tag: 'span',
            cls: 'ag-color-picker-color',
        });
        this.eDisplayFieldText = _createAgElement({
            tag: 'span',
            cls: 'ag-color-picker-value',
        });

        this.eDisplayField.append(this.eDisplayFieldColor, this.eDisplayFieldText);

        super.postConstruct();

        if (this.value) {
            this.setValue(this.value);
        }
    }

    protected createPickerComponent() {
        const eGuiRect = this.eWrapper.getBoundingClientRect();
        const parentRect = this.beans.popupSvc!.getParentRect();

        const colorDialog = this.createBean(
            new AgDialog<
                TBeanCollection,
                TProperties,
                TGlobalEvents,
                TCommon,
                TPropertiesService,
                TComponentSelectorType
            >(
                {
                    title: this.getDialogAriaLabel(),
                    closable: false,
                    modal: true,
                    hideTitleBar: true,
                    minWidth: 190,
                    width: 190,
                    height: 250,
                    x: eGuiRect.right - parentRect.left - 190,
                    y: eGuiRect.top - parentRect.top - 250 - (this.config.pickerGap ?? 0),
                    postProcessPopupParams: {
                        type: 'colorPicker',
                        eventSource: this.eWrapper,
                    },
                },
                this.config.dialogCallbacks
            )
        );

        return colorDialog;
    }

    /** The dialog is never titled visibly, so this only names it for assistive technology. */
    private getDialogAriaLabel(): string {
        const label = this.getLabel();
        const text = (typeof label === 'string' ? label : label?.textContent)?.trim();
        return text || this.getLocaleTextFunc()('color', 'Color');
    }

    protected override renderAndPositionPicker(): () => void {
        const pickerComponent = this.pickerComponent!;
        const colorPanel = this.createBean(
            new AgColorPanel<
                TBeanCollection,
                TProperties,
                TGlobalEvents,
                TCommon,
                TPropertiesService,
                TComponentSelectorType
            >({ picker: this })
        );

        pickerComponent.addCss('ag-color-dialog');

        colorPanel.addDestroyFunc(() => {
            if (pickerComponent.isAlive()) {
                this.destroyBean(pickerComponent);
            }
        });

        pickerComponent.setParentComponent(this);
        pickerComponent.setBodyComponent(colorPanel);
        colorPanel.setValue(this.getValue());
        colorPanel.getGui().focus();

        pickerComponent.addDestroyFunc(() => {
            // here we check if the picker was already being
            // destroyed to avoid a stack overflow
            if (!this.isDestroyingPicker) {
                this.beforeHidePicker();
                this.isDestroyingPicker = true;

                if (colorPanel.isAlive()) {
                    this.destroyBean(colorPanel);
                }

                if (this.isAlive()) {
                    this.getFocusableElement().focus();
                }
            } else {
                this.isDestroyingPicker = false;
            }
        });

        return () => this.pickerComponent?.close();
    }

    public override setValue(color: string): this {
        if (this.value === color) {
            return this;
        }

        this.eDisplayFieldColor.style.backgroundColor = color;
        this.eDisplayFieldText.textContent = AgColor.fromString(color, _getDocument(this.beans))
            .toHexString()
            .toUpperCase();

        return super.setValue(color);
    }

    public override getValue(): string {
        return this.value;
    }
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const AgColorPickerSelector: AgComponentSelector<_AgWidgetSelectorType> = {
    selector: 'AG-COLOR-PICKER',
    component: AgColorPicker,
};
