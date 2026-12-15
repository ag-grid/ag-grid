import type { AgBeanCollection, AgEvent, BaseEvents, BaseProperties, IPropertiesService } from 'ag-stack';
import { AgAbstractComponent, AgTypeAhead, KeyCode, _clearElement, _isVisible, _last, _setAriaRole } from 'ag-stack';

import agListCSS from './agList.css';
import { AgListItem } from './agListItem';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface ListOption<TValue = string> {
    value: TValue;
    text?: string;
}

export type AgListEvent = 'fieldValueChanged' | 'selectedItem' | 'activeItemChanged';

export interface AgListActiveItemChangedEvent extends AgEvent<'activeItemChanged'> {
    activeId: string | null;
}

export class AgList<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
    TEventType extends string = AgListEvent,
    TValue = string,
> extends AgAbstractComponent<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    TEventType | AgListEvent
> {
    private options: ListOption<TValue>[] = [];

    private listItems: AgListItem<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        TValue
    >[] = [];
    private highlightedItem: AgListItem<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        TCommon,
        TPropertiesService,
        TComponentSelectorType,
        TValue
    > | null = null;

    private value: TValue | null;
    private displayValue: string | null;

    private readonly typeAhead = new AgTypeAhead();

    private selectedIndex = -1;

    constructor(
        private readonly cssIdentifier = 'default',
        variant?: string
    ) {
        super({
            tag: 'div',
            cls: `ag-list ag-${cssIdentifier}-list` + (variant ? ` ag-${variant}-${cssIdentifier}-list` : ''),
        });
        this.registerCSS(agListCSS);
    }

    public handleKeyDown(e: KeyboardEvent): void {
        const key = e.key;
        switch (key) {
            case KeyCode.ENTER:
                if (!this.highlightedItem) {
                    this.setValue(this.getValue());
                } else {
                    const pos = this.listItems.indexOf(this.highlightedItem);
                    this.setValueByIndex(pos);
                }
                break;
            case KeyCode.DOWN:
            case KeyCode.UP:
                e.preventDefault();
                this.navigate(key);
                break;
            case KeyCode.PAGE_DOWN:
            case KeyCode.PAGE_UP:
            case KeyCode.PAGE_HOME:
            case KeyCode.PAGE_END:
                e.preventDefault();
                this.navigateToPage(key);
                break;
        }
    }

    public hasActiveTypeAhead(): boolean {
        return this.typeAhead.isActive();
    }

    public resetInputTracking(): void {
        this.typeAhead.reset();
    }

    public typeCharacter(char: string): void {
        const { options, listItems, highlightedItem } = this;
        const highlightedIdx = highlightedItem ? listItems.indexOf(highlightedItem) : -1;
        const matchIdx = this.typeAhead.type(char, options.length, (idx) => options[idx].text, highlightedIdx);
        if (matchIdx == null) {
            return;
        }
        if (matchIdx === -1) {
            return;
        }
        this.highlightItem(listItems[matchIdx]);
    }

    public addOptions(listOptions: ListOption<TValue>[]): this {
        for (const listOption of listOptions) {
            this.addOption(listOption);
        }
        return this;
    }

    public addOption(listOption: ListOption<TValue>): this {
        const { value, text } = listOption;
        const valueToRender = String(text ?? value ?? '');

        this.options.push({ value, text: valueToRender });
        this.renderOption(value, valueToRender);

        this.updateIndices();

        return this;
    }

    public clearOptions(): void {
        this.options = [];
        this.reset(true);
        for (const item of this.listItems) {
            item.destroy();
        }

        _clearElement(this.getGui());

        this.listItems = [];
        this.refreshAriaRole();
    }

    public updateOptions(listOptions: ListOption<TValue>[]): boolean {
        const needsUpdate = this.options !== listOptions;
        if (needsUpdate) {
            this.clearOptions();
            this.addOptions(listOptions);
        }
        return needsUpdate;
    }

    public setValue(value?: TValue | null, silent?: boolean): this {
        if (this.value === value) {
            this.fireItemSelected();
            return this;
        }

        if (value == null) {
            this.reset(silent);
            return this;
        }

        const idx = this.options.findIndex((option) => option.value === value);

        if (idx !== -1) {
            const option = this.options[idx];

            this.value = option.value;
            this.displayValue = option.text!;
            this.setSelectedIndex(idx);
            this.highlightItem(this.listItems[idx]);

            if (!silent) {
                this.fireChangeEvent();
            }
        }

        return this;
    }

    public setValueByIndex(idx: number): this {
        return this.setValue(this.options[idx].value);
    }

    public getValue(): TValue | null {
        return this.value;
    }

    public getDisplayValue(): string | null {
        return this.displayValue;
    }

    public getTickWidthAdjustment(): number {
        const { listItems } = this;
        let adjustment = 0;
        for (let i = 0, len = listItems.length; i < len; ++i) {
            adjustment = Math.max(adjustment, listItems[i].getTickWidthAdjustment());
        }
        return adjustment;
    }

    public refreshHighlighted(): void {
        this.clearHighlighted();
        const item = this.listItems[Math.max(this.selectedIndex, 0)];
        if (item) {
            this.highlightItem(item);
        }
    }

    public highlightItem(
        item: AgListItem<
            TBeanCollection,
            TProperties,
            TGlobalEvents,
            TCommon,
            TPropertiesService,
            TComponentSelectorType,
            TValue
        >
    ): void {
        const itemEl = item.getGui();
        if (!_isVisible(itemEl)) {
            return;
        }

        this.setHighlightedItem(item);

        const eGui = this.getGui();

        const { scrollTop, clientHeight } = eGui;
        const { offsetTop, offsetHeight } = itemEl;

        if (offsetTop + offsetHeight > scrollTop + clientHeight || offsetTop < scrollTop) {
            itemEl.scrollIntoView({ block: 'nearest' });
        }
    }

    public hideItemTooltip(): void {
        this.highlightedItem?.tooltipFeature?.attemptToHideTooltip();
    }

    public override destroy(): void {
        this.hideItemTooltip();
        super.destroy();
    }

    private reset(silent?: boolean): void {
        this.value = null;
        this.displayValue = null;
        this.setSelectedIndex(-1);
        this.clearHighlighted();
        if (!silent) {
            this.fireChangeEvent();
        }
    }

    private setSelectedIndex(index: number): void {
        this.listItems[this.selectedIndex]?.setSelected(false);
        this.listItems[index]?.setSelected(true);
        this.selectedIndex = index;
    }

    private clearHighlighted(): void {
        this.setHighlightedItem(null);
    }

    private setHighlightedItem(
        item: AgListItem<
            TBeanCollection,
            TProperties,
            TGlobalEvents,
            TCommon,
            TPropertiesService,
            TComponentSelectorType,
            TValue
        > | null
    ): void {
        const previousItem = this.highlightedItem;
        previousItem?.setHighlighted(false);
        item?.setHighlighted(true);
        this.highlightedItem = item;

        if (previousItem !== item) {
            this.dispatchLocalEvent<AgListActiveItemChangedEvent>({
                type: 'activeItemChanged',
                activeId: item?.getId() ?? null,
            });
        }
    }

    private renderOption(value: TValue, text: string): void {
        const item = new AgListItem<
            TBeanCollection,
            TProperties,
            TGlobalEvents,
            TCommon,
            TPropertiesService,
            TComponentSelectorType,
            TValue
        >(this.cssIdentifier, text, value);
        item.setParentComponent(this);
        const listItem = this.createManagedBean(item);

        listItem.setSelected(false);
        this.listItems.push(listItem);
        this.getGui().appendChild(listItem.getGui());
    }

    private navigate(key: 'ArrowUp' | 'ArrowDown'): void {
        const isDown = key === KeyCode.DOWN;
        let itemToHighlight;

        const { listItems, highlightedItem } = this;
        if (!highlightedItem) {
            itemToHighlight = isDown ? listItems[0] : _last(listItems);
        } else {
            const currentIdx = listItems.indexOf(highlightedItem);
            let nextPos = currentIdx + (isDown ? 1 : -1);
            nextPos = Math.max(0, Math.min(nextPos, listItems.length - 1));
            itemToHighlight = listItems[nextPos];
        }
        if (itemToHighlight) {
            this.highlightItem(itemToHighlight);
        }
    }

    private navigateToPage(key: 'PageUp' | 'PageDown' | 'Home' | 'End'): void {
        const { listItems, highlightedItem } = this;
        if (!highlightedItem || listItems.length === 0) {
            return;
        }

        const currentIdx = listItems.indexOf(highlightedItem);
        const rowCount = this.options.length - 1;
        const itemHeight = listItems[0].getHeight();
        const pageSize = Math.floor(this.getGui().clientHeight / itemHeight);

        let newIndex = -1;

        if (key === KeyCode.PAGE_HOME) {
            newIndex = 0;
        } else if (key === KeyCode.PAGE_END) {
            newIndex = rowCount;
        } else if (key === KeyCode.PAGE_DOWN) {
            newIndex = Math.min(currentIdx + pageSize, rowCount);
        } else if (key === KeyCode.PAGE_UP) {
            newIndex = Math.max(currentIdx - pageSize, 0);
        }

        if (newIndex === -1) {
            return;
        }

        this.highlightItem(listItems[newIndex]);
    }

    private refreshAriaRole(): void {
        _setAriaRole(this.getGui(), this.options.length === 0 ? 'presentation' : 'listbox');
    }

    private updateIndices(): void {
        this.refreshAriaRole();

        const listItems = this.listItems;
        const len = listItems.length;

        listItems.forEach((item, idx) => {
            item.setIndex(idx + 1, len);
        });
    }

    private fireChangeEvent(): void {
        this.dispatchLocalEvent({ type: 'fieldValueChanged' });
        this.fireItemSelected();
    }

    private fireItemSelected(): void {
        this.dispatchLocalEvent({ type: 'selectedItem' });
    }
}
