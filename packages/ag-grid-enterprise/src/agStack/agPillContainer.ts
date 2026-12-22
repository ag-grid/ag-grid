import type { AgBeanCollection, AgElementParams, BaseEvents, BaseProperties, IPropertiesService } from 'ag-stack';
import {
    AgAbstractComponent,
    KeyCode,
    _clearElement,
    _findFocusableElements,
    _findNextFocusableElement,
    _getActiveDomElement,
    _setAriaPosInSet,
    _setAriaRole,
    _setAriaSetSize,
} from 'ag-stack';

import { AgPill } from './agPill';

interface PillRendererParams<TValue> {
    eWrapper?: HTMLElement;
    focusAfterDelete?: () => void;
    focusAfterForwardBoundary?: () => void;
    onHorizontalArrowKeyDown?: (e: KeyboardEvent) => void;
    announceItemFocus?: () => void;
    onPillMouseDown?: (e: MouseEvent) => void;
    valueFormatter?: (value: TValue | TValue[]) => string | null;
    getValue: () => TValue[] | null;
    setValue: (value: TValue[] | null) => void;
    pillBackgroundColor: string;
    pillBorder: string;
}

const AgPillContainerElement: AgElementParams<never> = {
    tag: 'div',
    cls: 'ag-pill-container',
};
type AnyPill = AgPill<any, any, any, any, any, any>;

export class AgPillContainer<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
    TValue,
> extends AgAbstractComponent<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType
> {
    private params: PillRendererParams<TValue>;
    private pills: { pill: AnyPill; key: string }[] = [];
    private getKey: (value: TValue | TValue[]) => string | null;

    constructor() {
        super(AgPillContainerElement);
    }

    public init(params: PillRendererParams<TValue>) {
        this.params = params;
        this.getKey = params.valueFormatter ?? String;
        this.refresh();
    }

    public refresh(): void {
        this.clearPills();

        const { params, onPillKeyDown, getKey } = this;

        let values = params.getValue();

        if (!Array.isArray(values)) {
            if (values == null) {
                return;
            }
            values = [values];
        }

        const valueFormatter = params.valueFormatter ?? String;
        const len = values.length;

        _setAriaRole(this.getGui(), len === 0 ? 'presentation' : 'listbox');

        for (let i = 0; i < len; i++) {
            const value = values[i];
            const pill: AnyPill = this.createBean(
                new AgPill<
                    TBeanCollection,
                    TProperties,
                    TGlobalEvents,
                    TCommon,
                    TPropertiesService,
                    TComponentSelectorType
                >({
                    onButtonClick: () => this.onPillButtonClick(pill),
                    onKeyDown: onPillKeyDown.bind(this),
                    backgroundColor: params.pillBackgroundColor,
                    border: params.pillBorder,
                })
            );

            const pillGui = pill.getGui();

            _setAriaPosInSet(pillGui, i + 1);
            _setAriaSetSize(pillGui, len);

            if (params.onPillMouseDown) {
                pill.addGuiEventListener('mousedown', params.onPillMouseDown);
            }

            if (params.announceItemFocus) {
                pill.addGuiEventListener('focus', params.announceItemFocus);
            }

            pill.setText(valueFormatter(value) ?? '');
            pill.toggleCloseButtonClass('ag-icon-cancel', true);
            this.appendChild(pillGui);
            this.pills.push({ key: getKey(value) ?? i.toString(), pill });
        }
    }

    public onNavigationKeyDown(e: KeyboardEvent): void {
        const { key } = e;
        const isRtl = this.gos.get('enableRtl');
        const isPrevious = (!isRtl && key === KeyCode.LEFT) || (isRtl && key === KeyCode.RIGHT);
        const isNext = (!isRtl && key === KeyCode.RIGHT) || (isRtl && key === KeyCode.LEFT);

        if (!this.pills.length || (!isPrevious && !isNext)) {
            return;
        }

        e.preventDefault();

        const { beans, params } = this;
        const activeEl = _getActiveDomElement(beans);
        const eGui = this.getGui();
        const focusableElements = _findFocusableElements(eGui);

        if (eGui.contains(activeEl)) {
            // If focus is on a descendant inside a pill, normalize it to the pill element first.
            const activePill = focusableElements.find((el) => el.contains(activeEl));
            if (activePill && activePill !== activeEl) {
                activePill.focus();
            }

            const nextFocusableEl = _findNextFocusableElement({ beans, rootNode: eGui, backwards: isPrevious });

            if (nextFocusableEl) {
                nextFocusableEl.focus();
            } else if (isNext) {
                params.focusAfterForwardBoundary?.();
            }
            // Keep focus on the edge pill when there is no next target.
            // Wrapping or focus handoff is controlled by the parent rich-select.
        } else if (focusableElements.length > 0) {
            focusableElements[isNext ? 0 : focusableElements.length - 1].focus();
        }
    }

    private clearPills(): void {
        const eGui = this.getGui();

        if (eGui.contains(_getActiveDomElement(this.beans)) && this.params.eWrapper) {
            this.params.eWrapper.focus();
        }

        _clearElement(eGui);
        this.destroyBeans(this.pills.map(({ pill }) => pill));
        this.pills = [];
    }

    private onPillButtonClick(pill: AnyPill): void {
        this.deletePill(pill);
    }

    private onPillKeyDown(e: KeyboardEvent): void {
        const key = e.key;

        if (key === KeyCode.LEFT || key === KeyCode.RIGHT) {
            e.stopPropagation();
            if (this.params.onHorizontalArrowKeyDown) {
                this.params.onHorizontalArrowKeyDown(e);
            } else {
                this.onNavigationKeyDown(e);
            }
            return;
        }

        if (key !== KeyCode.DELETE && key !== KeyCode.BACKSPACE) {
            return;
        }

        e.preventDefault();

        const activeEl = _getActiveDomElement(this.beans);
        const pillIndex = this.pills.findIndex((item) => item.pill.getGui().contains(activeEl));

        if (pillIndex === -1) {
            return;
        }

        const pillObj = this.pills[pillIndex];

        if (pillObj?.pill) {
            this.deletePill(pillObj.pill, pillIndex);
        }
    }

    private deletePill(p: AnyPill, restoreFocusToIndex?: number): void {
        const { getKey, pills, params } = this;
        const pillKey = (pills[restoreFocusToIndex ?? -1] ?? pills.find(({ pill }) => pill === p))?.key;
        const values = (params.getValue() ?? []).filter((val) => getKey(val) !== pillKey);
        params.setValue(values);

        if (!values.length) {
            if (params.focusAfterDelete) {
                params.focusAfterDelete();
            } else {
                params.eWrapper?.focus();
            }
        } else if (restoreFocusToIndex != null) {
            // setValue rebuilt the pills: focus one of the new ones
            const rebuilt = this.pills;
            rebuilt[Math.min(restoreFocusToIndex, rebuilt.length - 1)]?.pill.getFocusableElement().focus();
        }
    }

    public override destroy(): void {
        this.clearPills();
        super.destroy();
    }
}
