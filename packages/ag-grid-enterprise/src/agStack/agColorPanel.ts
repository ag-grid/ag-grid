import type {
    AgBeanCollection,
    AgComponentSelector,
    AgElementParams,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
} from 'ag-stack';
import {
    AgAbstractComponent,
    KeyCode,
    RefPlaceholder,
    _clearElement,
    _createAgElement,
    _exists,
    _getDocument,
    _setAriaLabel,
    _setAriaRole,
    _setDisplayed,
    _translateTokens,
} from 'ag-stack';

import type { _AgWidgetSelectorType } from 'ag-grid-community';

import { AgColor } from './agColor';
import type { AgColorInput } from './agColorInput';
import { AgColorInputSelector } from './agColorInput';
import type { AgColorPicker } from './agColorPicker';

const maxRecentColors = 8;

let sharedRecentColors: string[] = [];

const AgColorPanelElement: AgElementParams<_AgWidgetSelectorType> = {
    tag: 'div',
    cls: 'ag-color-panel',
    attrs: { tabindex: '-1' },
    children: [
        {
            tag: 'div',
            ref: 'spectrumColor',
            cls: 'ag-spectrum-color',
            children: [
                {
                    tag: 'div',
                    cls: 'ag-spectrum-sat ag-spectrum-fill',
                    children: [
                        {
                            tag: 'div',
                            ref: 'spectrumVal',
                            cls: 'ag-spectrum-val ag-spectrum-fill',
                            children: [{ tag: 'div', ref: 'spectrumDragger', cls: 'ag-spectrum-dragger' }],
                        },
                    ],
                },
            ],
        },
        {
            tag: 'div',
            cls: 'ag-spectrum-tools',
            children: [
                {
                    tag: 'div',
                    ref: 'spectrumHue',
                    cls: 'ag-spectrum-hue ag-spectrum-tool',
                    children: [
                        { tag: 'div', cls: 'ag-spectrum-hue-background' },
                        { tag: 'div', ref: 'spectrumHueSlider', cls: 'ag-spectrum-slider' },
                    ],
                },
                {
                    tag: 'div',
                    ref: 'spectrumAlpha',
                    cls: 'ag-spectrum-alpha ag-spectrum-tool',
                    children: [
                        { tag: 'div', cls: 'ag-spectrum-alpha-background' },
                        { tag: 'div', ref: 'spectrumAlphaSlider', cls: 'ag-spectrum-slider' },
                    ],
                },
                { tag: 'ag-color-input', ref: 'colorInput' },
                { tag: 'div', ref: 'recentColors', cls: 'ag-recent-colors' },
            ],
        },
    ],
};

export class AgColorPanel<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
> extends AgAbstractComponent<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType
> {
    private H = 1; // in the [0, 1] range
    private S = 1; // in the [0, 1] range
    private B = 1; // in the [0, 1] range
    private A = 1; // in the [0, 1] range

    private spectrumValRect?: ClientRect | DOMRect;
    private isSpectrumDragging = false;

    private spectrumHueRect?: ClientRect | DOMRect;
    private isSpectrumHueDragging = false;

    private spectrumAlphaRect?: ClientRect | DOMRect;
    private isSpectrumAlphaDragging = false;

    private readonly picker: AgColorPicker<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType
    >;

    private colorChanged = false;
    private tabIndex: string;

    private readonly spectrumColor: HTMLElement = RefPlaceholder;
    private readonly spectrumVal: HTMLElement = RefPlaceholder;
    private readonly spectrumDragger: HTMLElement = RefPlaceholder;
    private readonly spectrumHue: HTMLElement = RefPlaceholder;
    private readonly spectrumHueSlider: HTMLElement = RefPlaceholder;
    private readonly spectrumAlpha: HTMLElement = RefPlaceholder;
    private readonly spectrumAlphaSlider: HTMLElement = RefPlaceholder;
    private readonly colorInput: AgColorInput<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType
    > = RefPlaceholder;
    private readonly recentColors: HTMLElement = RefPlaceholder;

    constructor(config: {
        picker: AgColorPicker<
            TBeanCollection,
            TProperties,
            TGlobalEvents,
            TCommon,
            TPropertiesService,
            TComponentSelectorType
        >;
    }) {
        super(
            AgColorPanelElement as AgElementParams<TComponentSelectorType>,
            [AgColorInputSelector] as AgComponentSelector<TComponentSelectorType>[]
        );
        this.picker = config.picker;
    }

    public postConstruct() {
        this.initTabIndex();
        this.initAria();
        this.initRecentColors();

        this.addGuiEventListener('focus', () => this.spectrumColor.focus());
        this.addGuiEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === KeyCode.ENTER && !e.defaultPrevented) {
                this.destroy();
            }
        });

        this.addManagedListeners(this.spectrumColor, { keydown: (e) => this.moveDragger(e) });
        this.addManagedListeners(this.spectrumAlphaSlider, { keydown: (e) => this.moveAlphaSlider(e) });
        this.addManagedListeners(this.spectrumHueSlider, { keydown: (e) => this.moveHueSlider(e) });

        this.addManagedListeners(this.spectrumVal, { mousedown: this.onSpectrumDraggerDown.bind(this) });
        this.addManagedListeners(this.spectrumHue, { mousedown: this.onSpectrumHueDown.bind(this) });
        this.addManagedListeners(this.spectrumAlpha, { mousedown: this.onSpectrumAlphaDown.bind(this) });

        this.addGuiEventListener('mousemove', (e: MouseEvent) => {
            this.onSpectrumDraggerMove(e);
            this.onSpectrumHueMove(e);
            this.onSpectrumAlphaMove(e);
        });

        // Listening to `mouseup` on the document on purpose. The user might release the mouse button
        // outside the UI control. When the mouse returns back to the control's area, the dragging
        // of the thumb is not expected and seen as a bug.
        this.addManagedListeners(document, { mouseup: this.onMouseUp.bind(this) });

        this.colorInput.onColorChanged(this.setColor.bind(this));

        this.addManagedListeners(this.recentColors, {
            click: this.onRecentColorClick.bind(this),
            keydown: (e: KeyboardEvent) => {
                if (e.key === KeyCode.ENTER || e.key === KeyCode.SPACE) {
                    e.preventDefault();
                    this.onRecentColorClick(e);
                }
            },
        });
    }

    private initTabIndex(): void {
        const tabIndex = (this.tabIndex = this.gos.get('tabIndex')!.toString());

        this.spectrumColor.setAttribute('tabindex', tabIndex);
        this.spectrumHueSlider.setAttribute('tabindex', tabIndex);
        this.spectrumAlphaSlider.setAttribute('tabindex', tabIndex);
    }

    private initAria(): void {
        const translate = this.getLocaleTextFunc();
        this.initAriaSlider(
            this.spectrumColor,
            translate('ariaLabelColorPickerSpectrum', 'Saturation and Brightness'),
            100
        );
        this.initAriaSlider(this.spectrumHueSlider, translate('ariaLabelColorPickerHue', 'Hue'), 360);
        this.initAriaSlider(this.spectrumAlphaSlider, translate('ariaLabelColorPickerAlpha', 'Opacity'), 100);
    }

    private initAriaSlider(slider: HTMLElement, label: string, max: number): void {
        _setAriaRole(slider, 'slider');
        _setAriaLabel(slider, label);
        slider.setAttribute('aria-valuemin', '0');
        slider.setAttribute('aria-valuemax', String(max));
    }

    private refreshAriaValues(): void {
        const saturation = String(Math.round(this.S * 100));
        const brightness = String(Math.round(this.B * 100));
        this.spectrumColor.setAttribute('aria-valuenow', saturation);
        this.spectrumColor.setAttribute(
            'aria-valuetext',
            _translateTokens(
                this.getLocaleTextFunc(),
                'ariaValueColorPickerSpectrum',
                'Saturation ${saturation}%, Brightness ${brightness}%',
                { saturation, brightness }
            )
        );
        this.spectrumHueSlider.setAttribute('aria-valuenow', String(Math.round(this.H * 360)));
        this.spectrumAlphaSlider.setAttribute('aria-valuenow', String(Math.round(this.A * 100)));
    }

    private refreshSpectrumRect() {
        return (this.spectrumValRect = this.spectrumVal.getBoundingClientRect());
    }

    private refreshHueRect() {
        return (this.spectrumHueRect = this.spectrumHue.getBoundingClientRect());
    }

    private refreshAlphaRect() {
        return (this.spectrumAlphaRect = this.spectrumAlpha.getBoundingClientRect());
    }

    private onSpectrumDraggerDown(e: MouseEvent) {
        e.preventDefault();
        this.refreshSpectrumRect();
        this.isSpectrumDragging = true;

        this.moveDragger(e);
    }

    private onSpectrumDraggerMove(e: MouseEvent) {
        if (this.isSpectrumDragging) {
            this.moveDragger(e);
        }
    }

    private onSpectrumHueDown(e: MouseEvent) {
        this.refreshHueRect();
        this.isSpectrumHueDragging = true;

        this.moveHueSlider(e);
    }

    private onSpectrumHueMove(e: MouseEvent) {
        if (this.isSpectrumHueDragging) {
            this.moveHueSlider(e);
        }
    }

    private onSpectrumAlphaDown(e: MouseEvent) {
        this.refreshAlphaRect();
        this.isSpectrumAlphaDragging = true;

        this.moveAlphaSlider(e);
    }

    private onSpectrumAlphaMove(e: MouseEvent) {
        if (this.isSpectrumAlphaDragging) {
            this.moveAlphaSlider(e);
        }
    }

    private onMouseUp() {
        this.isSpectrumDragging = false;
        this.isSpectrumHueDragging = false;
        this.isSpectrumAlphaDragging = false;
    }

    private moveDragger(e: MouseEvent | KeyboardEvent) {
        const valRect = this.spectrumValRect;
        if (!valRect) {
            return;
        }

        let x: number;
        let y: number;

        if (e instanceof MouseEvent) {
            x = e.clientX - valRect.left;
            y = e.clientY - valRect.top;
        } else {
            const isLeft = e.key === KeyCode.LEFT;
            const isRight = e.key === KeyCode.RIGHT;
            const isUp = e.key === KeyCode.UP;
            const isDown = e.key === KeyCode.DOWN;
            const isVertical = isUp || isDown;
            const isHorizontal = isLeft || isRight;

            if (!isVertical && !isHorizontal) {
                return;
            }
            e.preventDefault();

            const { x: currentX, y: currentY } = this.getSpectrumValue();
            const stepX = isLeft ? -5 : 5;
            const stepY = isUp ? -5 : 5;
            x = currentX + (isHorizontal ? stepX : 0);
            y = currentY + (isVertical ? stepY : 0);
        }

        x = Math.max(x, 0);
        x = Math.min(x, valRect.width);
        y = Math.max(y, 0);
        y = Math.min(y, valRect.height);

        this.setSpectrumValue(x / valRect.width, 1 - y / valRect.height);
    }

    private moveHueSlider(e: MouseEvent | KeyboardEvent) {
        const rect = this.spectrumHueRect;

        if (!rect) {
            return;
        }

        const x = this.moveSlider(this.spectrumHueSlider, e);

        if (x == null) {
            return;
        }

        this.H = 1 - x / rect.width;
        this.update();
    }

    private moveAlphaSlider(e: MouseEvent | KeyboardEvent) {
        const rect = this.spectrumAlphaRect;

        if (!rect) {
            return;
        }

        const x = this.moveSlider(this.spectrumAlphaSlider, e);

        if (x == null) {
            return;
        }

        this.A = x / rect.width;
        this.update();
    }

    private moveSlider(slider: HTMLElement, e: MouseEvent | KeyboardEvent): number | null {
        const sliderRect = slider.getBoundingClientRect();
        const parentRect = slider.parentElement?.getBoundingClientRect();

        if (!slider || !parentRect) {
            return null;
        }

        const offset = sliderRect.width / 2;

        let x: number;
        if (e instanceof MouseEvent) {
            x = Math.floor(e.clientX - parentRect.left);
        } else {
            const isLeft = e.key === KeyCode.LEFT;
            const isRight = e.key === KeyCode.RIGHT;
            if (!isLeft && !isRight) {
                return null;
            }
            e.preventDefault();
            const diff = isLeft ? -5 : 5;
            x = Number.parseFloat(slider.style.left) + offset + diff;
        }

        x = Math.max(x, 0);
        x = Math.min(x, parentRect.width);

        slider.style.left = x - offset + 'px';

        return x;
    }

    private update(suppressColorInputUpdate?: boolean) {
        const { A, S, B, H } = this;
        const hue = H * 360;
        const color = AgColor.fromHSB(hue, S, B, A);
        const rgbaColor = color.toRgbaString();
        const colorWithoutAlpha = AgColor.fromHSB(hue, S, B);
        const rgbaColorWithoutAlpha = colorWithoutAlpha.toRgbaString();
        const spectrumColor = AgColor.fromHSB(hue, 1, 1);
        const spectrumRgbaColor = spectrumColor.toRgbaString();

        // the recent color list needs to know color has actually changed
        const colorPicker = this.picker;

        const existingColor = AgColor.fromString(colorPicker.getValue(), _getDocument(this.beans));
        if (existingColor.toRgbaString() !== rgbaColor) {
            this.colorChanged = true;
        }

        colorPicker.setValue(rgbaColor);

        this.spectrumColor.style.backgroundColor = spectrumRgbaColor;
        this.spectrumDragger.style.backgroundColor = rgbaColorWithoutAlpha;

        this.spectrumHueSlider.style.backgroundColor = spectrumRgbaColor;

        this.spectrumAlpha.style.setProperty(
            '--ag-internal-spectrum-alpha-color-from',
            AgColor.fromHSB(hue, S, B, 0).toRgbaString()
        );
        this.spectrumAlpha.style.setProperty('--ag-internal-spectrum-alpha-color-to', rgbaColorWithoutAlpha);
        this.spectrumAlpha.style.setProperty('--ag-internal-spectrum-alpha-color', rgbaColor);

        this.refreshAriaValues();

        if (!suppressColorInputUpdate) {
            this.colorInput.setColor(color);
        }
    }

    /**
     * @param saturation In the [0, 1] interval.
     * @param brightness In the [0, 1] interval.
     */
    public setSpectrumValue(saturation: number, brightness: number, suppressColorInputUpdate?: boolean) {
        const valRect = this.spectrumValRect ?? this.refreshSpectrumRect();

        if (valRect == null) {
            return;
        }

        const dragger = this.spectrumDragger;
        const draggerRect = dragger.getBoundingClientRect();

        saturation = Math.max(0, saturation);
        saturation = Math.min(1, saturation);
        brightness = Math.max(0, brightness);
        brightness = Math.min(1, brightness);

        this.S = saturation;
        this.B = brightness;

        dragger.style.left = saturation * valRect.width - draggerRect.width / 2 + 'px';
        dragger.style.top = (1 - brightness) * valRect.height - draggerRect.height / 2 + 'px';

        this.update(suppressColorInputUpdate);
    }

    private getSpectrumValue(): { x: number; y: number } {
        const dragger = this.spectrumDragger;
        const draggerRect = dragger.getBoundingClientRect();

        const x = Number.parseFloat(dragger.style.left) + draggerRect.width / 2;
        const y = Number.parseFloat(dragger.style.top) + draggerRect.height / 2;

        return { x, y };
    }

    private initRecentColors() {
        const recentColors = sharedRecentColors;
        const eRecentColors = this.recentColors;
        _clearElement(eRecentColors);
        recentColors.forEach((color, index) => {
            const eColor = _createAgElement({
                tag: 'div',
                cls: 'ag-recent-color',
                attrs: { id: String(index), 'recent-color': color, tabindex: this.tabIndex },
            });
            // CSSOM rather than a style attribute, so a CSP without 'unsafe-inline' styles still applies them
            Object.assign(eColor.style, { backgroundColor: color, width: '15px', height: '15px' });
            eRecentColors.appendChild(eColor);
        });
        _setDisplayed(eRecentColors, !!recentColors.length);
    }

    public setValue(val: string): void {
        const color = AgColor.fromString(val, _getDocument(this.beans));
        this.setColor(color, true);
    }

    private setColor(color: AgColor, updateColorInput?: boolean): void {
        const [h, s, b] = color.toHSB();

        this.H = (Number.isNaN(h) ? 0 : h) / 360;
        this.A = color.a;

        const spectrumHueRect = this.spectrumHueRect ?? this.refreshHueRect();
        const spectrumAlphaRect = this.spectrumAlphaRect ?? this.refreshAlphaRect();

        this.spectrumHueSlider.style.left = `${(this.H - 1) * -spectrumHueRect.width - this.spectrumHueSlider.getBoundingClientRect().width / 2}px`;
        this.spectrumAlphaSlider.style.left = `${this.A * spectrumAlphaRect.width - this.spectrumAlphaSlider.getBoundingClientRect().width / 2}px`;

        this.setSpectrumValue(s, b, !updateColorInput);
    }

    private onRecentColorClick(e: MouseEvent | KeyboardEvent) {
        const target = e.target as HTMLElement;

        if (!_exists(target.id)) {
            return;
        }

        const id = Number.parseInt(target.id, 10);

        this.setValue(sharedRecentColors[id]);
        this.destroy();
    }

    private addRecentColor() {
        const color = AgColor.fromHSB(this.H * 360, this.S, this.B, this.A);
        const rgbaColor = color.toRgbaString();

        let recentColors = sharedRecentColors;

        if (!this.colorChanged || recentColors[0] === rgbaColor) {
            return;
        }

        // remove duplicate color
        recentColors = recentColors.filter((currentColor) => currentColor != rgbaColor);

        // add color to head
        recentColors = [rgbaColor].concat(recentColors);

        // ensure we don't exceed max number of recent colors
        if (recentColors.length > maxRecentColors) {
            recentColors = recentColors.slice(0, maxRecentColors);
        }

        sharedRecentColors = recentColors;
    }

    public override destroy(): void {
        this.addRecentColor();
        super.destroy();
    }
}
