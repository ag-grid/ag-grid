import type {
    AgBeanCollection,
    AgElementParams,
    BaseEvents,
    BaseProperties,
    ComponentInstanceClaim,
    IComponent,
    IPropertiesService,
    ITooltipFeature,
} from 'ag-stack';
import {
    AgAbstractComponent,
    ComponentInstanceGuard,
    _clearElement,
    _createAgElement,
    _exists,
    _isElementOverflowingCallback,
    _setAriaSelected,
    _toString,
} from 'ag-stack';

import type { AgRichSelectParams } from 'ag-grid-community';

import type { AgRichSelectCallbacks } from './agRichSelect';
import { _bindCellRendererToHtmlElement, resolveRichSelectValueFormatter } from './agRichSelect';
import { AgRichSelectTooltipSource } from './agRichSelectTooltipSource';

interface AgRichSelectRowHost<TValue> {
    getValue(): TValue[] | TValue | null | undefined;
    setValue(value: TValue[] | TValue | null, silent?: boolean): unknown;
}

const RichSelectRowElement: AgElementParams<never> = { tag: 'div', cls: 'ag-rich-select-row', role: 'presentation' };
export class AgRichSelectRow<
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
    private value: TValue;
    private parsedValue: string | null;
    private readonly tooltipSource = new AgRichSelectTooltipSource(this, 'richSelectListItem');
    private tooltipFeature?: ITooltipFeature;
    private cellRenderer?: IComponent<any>;
    private readonly rendererGuard = new ComponentInstanceGuard();
    private readonly valueFormatter: (value: TValue | TValue[] | null | undefined) => string;

    constructor(
        private readonly params: AgRichSelectParams<TComponentSelectorType, TValue>,
        private readonly richSelectCallbacks: AgRichSelectCallbacks<TBeanCollection>
    ) {
        super(RichSelectRowElement);
        this.valueFormatter = resolveRichSelectValueFormatter<TValue>(params.valueFormatter);
    }

    public postConstruct(): void {
        this.tooltipFeature = this.beans.tooltipSvc?.addTooltip(this, this.tooltipSource);
    }

    public setState(value: TValue): void {
        const formattedValue = this.valueFormatter(value);
        const tooltipSource = this.tooltipSource;
        this.value = value;
        tooltipSource.valueFormatted = formattedValue;
        const rendererClaim = this.rendererGuard.claim();
        this.cellRenderer = this.destroyBean(this.cellRenderer);
        tooltipSource.shouldDisplay = undefined;
        this.tooltipFeature?.setTooltipAndRefresh(null);
        const eGui = this.getGui();
        _clearElement(eGui);
        const eContent = _createAgElement({ tag: 'div', cls: 'ag-rich-select-row-content' });
        eGui.appendChild(eContent);

        const rendererSuccessful = this.populateWithRenderer(value, formattedValue, rendererClaim, eContent);
        if (!rendererSuccessful) {
            this.populateWithoutRenderer(value, formattedValue, eContent);
        }
        this.appendSelectedTick();
    }

    private appendSelectedTick(): void {
        if (!this.params.selectedTick) {
            return;
        }
        const eTick = _createAgElement({
            tag: 'div',
            cls: 'ag-rich-select-row-tick',
            attrs: { 'aria-hidden': 'true' },
        });
        const eIcon = this.beans.iconSvc.createIconNoSpan('richSelectSelected');
        if (eIcon) {
            eTick.appendChild(eIcon);
        }
        this.getGui().appendChild(eTick);
    }

    public highlightString(matchString: string): void {
        const { parsedValue, richSelectCallbacks } = this;

        if (richSelectCallbacks.createValueRenderer || !_exists(parsedValue)) {
            return;
        }

        let hasMatch = _exists(matchString);

        if (hasMatch) {
            const index = parsedValue?.toLocaleLowerCase().indexOf(matchString.toLocaleLowerCase());
            if (index >= 0) {
                const highlightEndIndex = index + matchString.length;

                const child = this.getGui().querySelector('span');
                if (child) {
                    _clearElement(child);
                    child.append(
                        // Start part
                        parsedValue.slice(0, index),
                        // Highlighted part wrapped in bold tag
                        _createAgElement({
                            tag: 'span',
                            cls: 'ag-rich-select-row-text-highlight',
                            children: parsedValue.slice(index, highlightEndIndex),
                        }),
                        // End part
                        parsedValue.slice(highlightEndIndex)
                    );
                }
            } else {
                hasMatch = false;
            }
        }

        if (!hasMatch) {
            this.renderValueWithoutRenderer(parsedValue);
        }
    }

    public updateSelected(selected: boolean): void {
        const eGui = this.getGui();
        _setAriaSelected(eGui.parentElement!, selected);

        this.toggleCss('ag-rich-select-row-selected', selected);
    }

    public getValue(): TValue {
        return this.value;
    }

    public toggleHighlighted(highlighted: boolean): void {
        this.toggleCss('ag-rich-select-row-highlighted', highlighted);
        this.tooltipFeature?.setTooltipFocused(highlighted);
    }

    private populateWithoutRenderer(value: any, valueFormatted: any, eContent: HTMLElement) {
        const span = _createAgElement({ tag: 'span' });
        span.style.overflow = 'hidden';
        span.style.textOverflow = 'ellipsis';
        const parsedValue = _toString(_exists(valueFormatted) ? valueFormatted : value);
        this.parsedValue = _exists(parsedValue) ? parsedValue : null;

        eContent.appendChild(span);
        this.renderValueWithoutRenderer(parsedValue);
        const tooltipFeature = this.tooltipFeature;
        if (tooltipFeature) {
            this.tooltipSource.shouldDisplay = _isElementOverflowingCallback(() => span);
            tooltipFeature.setTooltipAndRefresh(this.parsedValue);
        }
    }

    private renderValueWithoutRenderer(value: string | null): void {
        const span = this.getGui().querySelector('span');
        if (!span) {
            return;
        }
        span.textContent = _exists(value) ? value : '\u00A0';
    }

    private populateWithRenderer(
        value: TValue,
        valueFormatted: string,
        rendererClaim: ComponentInstanceClaim,
        eContent: HTMLElement
    ): boolean {
        const richSelect = this.getParentComponent()?.getParentComponent() as AgRichSelectRowHost<TValue> | undefined;
        const cellRendererPromise = this.richSelectCallbacks.createValueRenderer?.(this.beans, {
            value,
            valueFormatted,
            getValue: () => richSelect?.getValue(),
            setValue: (value: TValue[] | TValue | null) => {
                richSelect?.setValue(value, true);
            },
            setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => {
                if (rendererClaim.isCurrent()) {
                    this.tooltipSource.shouldDisplay = shouldDisplayTooltip;
                    this.tooltipFeature?.setTooltipAndRefresh(value);
                }
            },
        });

        if (cellRendererPromise) {
            _bindCellRendererToHtmlElement(cellRendererPromise, eContent, (childComponent) => {
                if (!this.isAlive() || !rendererClaim.isCurrent()) {
                    this.destroyBean(childComponent);
                    return false;
                }
                this.cellRenderer = childComponent;
                return true;
            });
            return true;
        }
        return false;
    }

    public override destroy(): void {
        this.rendererGuard.invalidate();
        this.cellRenderer = this.destroyBean(this.cellRenderer);
        super.destroy();
    }
}
