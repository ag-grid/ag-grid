import type { HighlightTooltipEventType } from 'ag-stack';
import { _clearElement, _exists, _isElementOverflowingCallback, _setAriaSelected, _toString } from 'ag-stack';

import type {
    AgPromise,
    BeanCollection,
    ComponentInstanceClaim,
    ElementParams,
    ICellRendererComp,
    IRichCellEditorRendererParams,
    RichSelectParams,
    TooltipFeature,
    UserCompDetails,
    UserComponentFactory,
} from 'ag-grid-community';
import {
    Component,
    ComponentInstanceGuard,
    _addGridCommonParams,
    _createElement,
    _createIconNoSpan,
    _getEditorRendererDetails,
} from 'ag-grid-community';

import type { AgRichSelect } from './agRichSelect';
import { _bindCellRendererToHtmlElement, resolveRichSelectValueFormatter } from './agRichSelect';

const RichSelectRowElement: ElementParams = { tag: 'div', cls: 'ag-rich-select-row', role: 'presentation' };
export class RichSelectRow<TValue> extends Component<HighlightTooltipEventType> {
    private userCompFactory: UserComponentFactory;

    public wireBeans(beans: BeanCollection) {
        this.userCompFactory = beans.userCompFactory;
    }

    private value: TValue;
    private valueFormatted: string | undefined;
    private parsedValue: string | null;
    private tooltipFeature?: TooltipFeature;
    private shouldDisplayTooltip?: () => boolean;
    private cellRenderer?: ICellRendererComp;
    private readonly rendererGuard = new ComponentInstanceGuard();
    private readonly valueFormatter: (value: TValue | TValue[] | null | undefined) => string;

    constructor(private readonly params: RichSelectParams<TValue>) {
        super(RichSelectRowElement);
        this.valueFormatter = resolveRichSelectValueFormatter<TValue>(params.valueFormatter);
    }

    public postConstruct(): void {
        this.tooltipFeature = this.createOptionalManagedBean(
            this.beans.tooltipSvc?.createHighlightTooltip(
                {
                    getGui: () => this.getGui(),
                    getAriaElement: () => this.getGui().parentElement!,
                    getLocation: () => 'richSelectListItem',
                    getTooltip: () => ({ sourceValues: { value: this.value, valueFormatted: this.valueFormatted } }),
                    shouldDisplayTooltip: () => this.shouldDisplayTooltip?.() ?? true,
                },
                this
            )
        );
    }

    public setState(value: TValue): void {
        const formattedValue = this.valueFormatter(value);
        this.value = value;
        this.valueFormatted = formattedValue;
        const rendererClaim = this.rendererGuard.claim();
        this.cellRenderer = this.destroyBean(this.cellRenderer);
        this.shouldDisplayTooltip = undefined;
        this.tooltipFeature?.setTooltipAndRefresh(null);
        const eGui = this.getGui();
        _clearElement(eGui);
        const eContent = _createElement({ tag: 'div', cls: 'ag-rich-select-row-content' });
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
        const eTick = _createElement({ tag: 'div', cls: 'ag-rich-select-row-tick', attrs: { 'aria-hidden': 'true' } });
        const eIcon = _createIconNoSpan('richSelectSelected', this.beans);
        if (eIcon) {
            eTick.appendChild(eIcon);
        }
        this.getGui().appendChild(eTick);
    }

    public highlightString(matchString: string): void {
        const { parsedValue, params } = this;

        if (params.cellRenderer || !_exists(parsedValue)) {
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
                        _createElement({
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
        this.dispatchLocalEvent({
            type: 'itemHighlighted',
            highlighted,
        });
    }

    private populateWithoutRenderer(value: any, valueFormatted: any, eContent: HTMLElement) {
        const span = _createElement({ tag: 'span' });
        span.style.overflow = 'hidden';
        span.style.textOverflow = 'ellipsis';
        const parsedValue = _toString(_exists(valueFormatted) ? valueFormatted : value);
        this.parsedValue = _exists(parsedValue) ? parsedValue : null;

        eContent.appendChild(span);
        this.renderValueWithoutRenderer(parsedValue);
        this.shouldDisplayTooltip = _isElementOverflowingCallback(() => span);
        this.tooltipFeature?.setTooltipAndRefresh(this.parsedValue);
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
        let cellRendererPromise: AgPromise<any> | undefined;
        let userCompDetails: UserCompDetails | undefined;
        const { cellRenderer, cellRendererParams } = this.params;
        if (cellRenderer) {
            const richSelect = this.getParentComponent()?.getParentComponent() as AgRichSelect;
            userCompDetails = _getEditorRendererDetails<RichSelectParams, IRichCellEditorRendererParams<TValue>>(
                this.userCompFactory,
                this.params,
                _addGridCommonParams(this.gos, {
                    value,
                    valueFormatted,
                    cellRendererParams,
                    getValue: () => richSelect?.getValue(),
                    setValue: (value: TValue[] | TValue | null) => {
                        richSelect?.setValue(value, true);
                    },
                    setTooltip: (value: string, shouldDisplayTooltip: () => boolean) => {
                        this.gos.assertModuleRegistered('Tooltip', 3);
                        if (rendererClaim.isCurrent()) {
                            this.shouldDisplayTooltip = shouldDisplayTooltip;
                            this.tooltipFeature?.setTooltipAndRefresh(value);
                        }
                    },
                })
            );
        }

        if (userCompDetails) {
            cellRendererPromise = userCompDetails.newAgStackInstance();
        }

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
