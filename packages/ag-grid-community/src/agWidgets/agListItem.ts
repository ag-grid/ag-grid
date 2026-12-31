import type {
    AgBeanCollection,
    AgElementParams,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
    ITooltipFeature,
} from 'ag-stack';
import { AgAbstractComponent, RefPlaceholder, _setAriaPosInSet, _setAriaSelected, _setAriaSetSize } from 'ag-stack';

import type { AgList, AgListEvent } from './agList';

const ACTIVE_CLASS = 'ag-active-item';

const getAgListElement = <TComponentSelectorType extends string>(
    cssIdentifier: string,
    label: string
): AgElementParams<TComponentSelectorType> => ({
    tag: 'div',
    cls: `ag-list-item ag-${cssIdentifier}-list-item`,
    attrs: { role: 'option' },
    children: [
        {
            tag: 'span',
            cls: `ag-list-item-text ag-${cssIdentifier}-list-item-text`,
            ref: 'eText',
            children: label,
        },
        {
            tag: 'span',
            cls: 'ag-list-item-tick',
            ref: 'eTick',
            attrs: { 'aria-hidden': 'true' },
        },
    ],
});

export class AgListItem<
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
    private readonly eText: HTMLElement = RefPlaceholder;
    private readonly eTick: HTMLElement = RefPlaceholder;
    public tooltipFeature: ITooltipFeature | undefined;

    constructor(
        private readonly cssIdentifier: string,
        private readonly label: string,
        private readonly value: TValue
    ) {
        super(getAgListElement(cssIdentifier, label));
    }

    public postConstruct() {
        this.getGui().id = `ag-${this.cssIdentifier}-list-item-${this.getCompId()}`;
        const eIcon = this.beans.iconSvc.createIconNoSpan('selectSelected');
        if (eIcon) {
            this.eTick.appendChild(eIcon);
        }
        const tooltipSvc = this.beans.tooltipSvc;
        this.tooltipFeature = tooltipSvc?.addTooltip(
            this,
            new tooltipSvc.AgListItemTooltipSource(this.getGui(), this.eText, this.label, this.value)
        );
        this.addEventListeners();
    }

    public setHighlighted(highlighted: boolean) {
        const eGui = this.getGui();
        eGui.classList.toggle(ACTIVE_CLASS, highlighted);
        this.tooltipFeature?.setTooltipFocused(highlighted);
    }

    public setSelected(selected: boolean): void {
        const eGui = this.getGui();
        eGui.classList.toggle('ag-selected-item', selected);
        _setAriaSelected(eGui, selected);
    }

    public getId(): string {
        return this.getGui().id;
    }

    public getHeight(): number {
        return this.getGui().clientHeight;
    }

    public getTickWidthAdjustment(): number {
        const { eText, eTick } = this;
        const overflow = eText.scrollWidth - eText.clientWidth;
        // Only recover text that would fit without the selection tick's reserved space.
        return overflow > 0 && overflow <= eTick.clientWidth ? overflow : 0;
    }

    public setIndex(idx: number, setSize: number): void {
        const eGui = this.getGui();
        _setAriaPosInSet(eGui, idx);
        _setAriaSetSize(eGui, setSize);
    }

    private addEventListeners(): void {
        const parentComponent =
            this.getParentComponent<
                AgList<
                    TBeanCollection,
                    TProperties,
                    TGlobalEvents,
                    TCommon,
                    TPropertiesService,
                    TComponentSelectorType,
                    AgListEvent,
                    TValue
                >
            >();

        if (!parentComponent) {
            return;
        }

        this.addGuiEventListener('mousedown', (e: MouseEvent) => {
            e.preventDefault();
            // `setValue` will already close the list popup, without stopPropagation
            // the mousedown event will close popups that own AgSelect
            e.stopPropagation();
            parentComponent.setValue(this.value);
        });
    }
}
