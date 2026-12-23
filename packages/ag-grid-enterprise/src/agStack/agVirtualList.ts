import type {
    AgBeanCollection,
    AgComponent,
    AgComponentEvent,
    AgElementParams,
    AgStylesChangedEvent,
    BaseEvents,
    BaseProperties,
    IPropertiesService,
    StopPropagationCallbacks,
} from 'ag-stack';
import {
    AgTabGuardComp,
    KeyCode,
    RefPlaceholder,
    _createAgElement,
    _observeResize,
    _requestAnimationFrame,
    _setAriaLabel,
    _setAriaPosInSet,
    _setAriaRole,
    _setAriaSetSize,
    _throttleToFrame,
} from 'ag-stack';

import agVirtualListCSS from './agVirtualList.css';
import type { VirtualListModel } from './iVirtualList';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface VirtualListParams<C> {
    cssIdentifier?: string;
    ariaRole?: string;
    /** Keep list semantics for an open, empty picker. */
    retainRoleWhenEmpty?: boolean;
    listName?: string;
    moveItemCallback?: (item: C, isUp: boolean) => void;
    /** Called after every pass that draws the visible rows, whether a scroll, a resize or a refresh triggered it. */
    onRowsDrawn?: () => void;
}

/** How long `awaitStable` polls for the container to reach its height before running the callbacks anyway. */
const AWAIT_STABLE_TIMEOUT_MS = 100;
const AWAIT_STABLE_POLL_MS = 10;

function getVirtualListTemplate<TComponentSelectorType extends string>(
    cssIdentifier: string
): AgElementParams<TComponentSelectorType> {
    return {
        tag: 'div',
        cls: `ag-virtual-list-viewport ag-${cssIdentifier}-virtual-list-viewport`,
        role: 'presentation',
        children: [
            {
                tag: 'div',
                ref: 'eContainer',
                cls: `ag-virtual-list-container ag-${cssIdentifier}-virtual-list-container`,
            },
        ],
    };
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class AgVirtualList<
    TBeanCollection extends AgBeanCollection<TProperties, TGlobalEvents, TCommon, TPropertiesService>,
    TProperties extends BaseProperties,
    TGlobalEvents extends BaseEvents,
    TCommon,
    TPropertiesService extends IPropertiesService<TProperties>,
    TComponentSelectorType extends string,
    C extends AgComponent<TBeanCollection, TProperties, TGlobalEvents, any> = AgComponent<
        TBeanCollection,
        TProperties,
        TGlobalEvents,
        any
    >,
    V = any,
    TEventType extends string = AgComponentEvent,
> extends AgTabGuardComp<
    TBeanCollection,
    TProperties,
    TGlobalEvents,
    TCommon,
    TPropertiesService,
    TComponentSelectorType,
    TEventType
> {
    private readonly cssIdentifier: string;
    private readonly ariaRole: string;
    private readonly retainRoleWhenEmpty: boolean;
    private listName?: string;

    protected model: VirtualListModel;
    private readonly renderedRows = new Map<number, { rowComponent: C; eDiv: HTMLDivElement; value: V }>();
    private componentCreator: (value: V, listItemElement: HTMLElement, rowIndex: number) => C;
    private componentUpdater: (value: V, component: C) => void;
    private rowHeight = 20;
    private pageSize = -1;
    private isScrolling = false;
    private lastFocusedRowIndex: number | null;
    private isHeightFromTheme: boolean = true;
    protected readonly eContainer: HTMLElement = RefPlaceholder;
    private awaitStableCallbacks: (() => void)[] = [];
    /** 0 while nothing waits: timer handles are always positive. */
    private awaitStableInterval = 0;
    private readonly moveItemCallback?: (item: C, isUp: boolean) => void;
    private readonly onRowsDrawn?: () => void;

    constructor(
        private readonly stopPropagationCallbacks?: StopPropagationCallbacks,
        params?: VirtualListParams<C>
    ) {
        super(getVirtualListTemplate(params?.cssIdentifier || 'default'));
        this.registerCSS(agVirtualListCSS);

        const {
            cssIdentifier = 'default',
            ariaRole = 'listbox',
            listName,
            moveItemCallback,
            onRowsDrawn,
        } = params ?? {};

        this.cssIdentifier = cssIdentifier;
        this.ariaRole = ariaRole;
        this.retainRoleWhenEmpty = params?.retainRoleWhenEmpty ?? false;
        this.listName = listName;
        this.moveItemCallback = moveItemCallback;
        this.onRowsDrawn = onRowsDrawn;
    }

    public postConstruct(): void {
        this.addScrollListener();
        this.rowHeight = this.getItemHeight();
        this.addResizeObserver();

        this.initialiseTabGuard(
            {
                onFocusIn: (e: FocusEvent) => this.onFocusIn(e),
                onFocusOut: (e: FocusEvent) => this.onFocusOut(e),
                focusInnerElement: (fromBottom: boolean) => this.focusInnerElement(fromBottom),
                onTabKeyDown: (e) => this.onTabKeyDown(e),
                handleKeyDown: (e) => this.handleKeyDown(e),
            },
            this.stopPropagationCallbacks
        );

        this.refreshAriaProperties();
        this.addManagedEventListeners({ stylesChanged: this.onStylesChanged.bind(this) });
    }

    private onStylesChanged(e: AgStylesChangedEvent): void {
        if (e.listItemHeightChanged) {
            this.rowHeight = this.getItemHeight();
            this.refresh();
        }
    }

    public setListName(listName: string): void {
        this.listName = listName;
        this.refreshAriaProperties();
    }

    private refreshAriaProperties(): void {
        const translate = this.getLocaleTextFunc();
        const listName = this.listName || translate('ariaDefaultListName', 'List');
        const ariaEl = this.eContainer;

        _setAriaRole(
            ariaEl,
            this.retainRoleWhenEmpty || this.model?.getRowCount() > 0 ? this.ariaRole : 'presentation'
        );
        _setAriaLabel(ariaEl, listName);
    }

    private addResizeObserver(): void {
        // Deferred to a frame to prevent loops, and coalesced because a resize arrives in bursts.
        const destroyObserver = _observeResize(
            this.beans,
            this.getGui(),
            _throttleToFrame(
                this,
                () => this.beans,
                () => this.drawVirtualRows()
            )
        );
        this.addDestroyFunc(destroyObserver);
    }

    protected focusInnerElement(fromBottom: boolean): boolean {
        this.focusRow(fromBottom ? this.model.getRowCount() - 1 : 0);
        return true;
    }

    protected onFocusIn(e: FocusEvent): void {
        const target = e.target as HTMLElement;

        if (target.classList.contains('ag-virtual-list-item')) {
            // Tree items expose sibling positions, which can differ from their flat row indexes.
            for (const [rowIndex, row] of this.renderedRows) {
                if (row.eDiv === target) {
                    this.lastFocusedRowIndex = rowIndex;
                    break;
                }
            }
        }
    }

    protected onFocusOut(e: FocusEvent): void {
        if (!this.getFocusableElement().contains(e.relatedTarget as HTMLElement)) {
            this.lastFocusedRowIndex = null;
        }
    }

    protected handleKeyDown(e: KeyboardEvent): void {
        const { key, shiftKey } = e;

        switch (key) {
            case KeyCode.UP:
            case KeyCode.DOWN:
                {
                    const isUp = key === KeyCode.UP;
                    e.preventDefault();
                    if (shiftKey) {
                        this.moveItem(isUp);
                    } else {
                        this.navigate(isUp);
                    }
                }
                break;
            case KeyCode.PAGE_HOME:
            case KeyCode.PAGE_END:
            case KeyCode.PAGE_UP:
            case KeyCode.PAGE_DOWN:
                if (this.navigateToPage(key) !== null) {
                    e.preventDefault();
                }
                break;
        }
    }

    protected onTabKeyDown(e: KeyboardEvent): void {
        this.stopPropagationCallbacks?.stopPropagation(e);
        this.forceFocusOutOfContainer(e.shiftKey);
    }

    private getNextRow(up: boolean): number | undefined {
        if (this.lastFocusedRowIndex == null) {
            return undefined;
        }

        const nextRow = this.lastFocusedRowIndex + (up ? -1 : 1);

        if (nextRow < 0 || nextRow >= this.model.getRowCount()) {
            return undefined;
        }

        return nextRow;
    }

    private moveItem(up: boolean): void {
        if (!this.moveItemCallback) {
            return;
        }

        const item = this.getComponentAt(this.lastFocusedRowIndex!);

        if (!item) {
            return;
        }

        this.moveItemCallback(item, up);
    }

    private navigate(up: boolean): void {
        const nextRow = this.getNextRow(up);

        if (nextRow === undefined) {
            return;
        }

        this.focusRow(nextRow);
    }

    public navigateToPage(
        key: 'Home' | 'PageUp' | 'PageDown' | 'End',
        fromItem: number | 'focused' = 'focused'
    ): number | null {
        let hasFocus = false;

        if (fromItem === 'focused') {
            fromItem = this.getLastFocusedRow() as number;
            hasFocus = true;
        }

        const rowCount = this.model.getRowCount() - 1;

        let newIndex = -1;

        if (key === KeyCode.PAGE_HOME) {
            newIndex = 0;
        } else if (key === KeyCode.PAGE_END) {
            newIndex = rowCount;
        } else if (key === KeyCode.PAGE_DOWN) {
            newIndex = Math.min(fromItem + this.pageSize, rowCount);
        } else if (key === KeyCode.PAGE_UP) {
            newIndex = Math.max(fromItem - this.pageSize, 0);
        }

        if (newIndex === -1) {
            return null;
        }

        if (hasFocus) {
            this.focusRow(newIndex);
        } else {
            this.ensureIndexVisible(newIndex);
        }

        return newIndex;
    }

    public getLastFocusedRow(): number | null {
        return this.lastFocusedRowIndex;
    }

    public focusRow(rowNumber: number): void {
        if (this.isScrolling) {
            return;
        }
        this.isScrolling = true;

        this.ensureIndexVisible(rowNumber);

        _requestAnimationFrame(this.beans, () => {
            this.isScrolling = false;
            if (!this.isAlive()) {
                return;
            }
            const renderedRow = this.renderedRows.get(rowNumber);
            if (!renderedRow) {
                return;
            }

            // plain list items delegate focus to their control when it is enabled
            const target = this.ariaRole === 'list' ? renderedRow.rowComponent.getFocusableElement() : renderedRow.eDiv;
            target.focus();
        });
    }

    public getComponentAt(rowIndex: number): C | undefined {
        const comp = this.renderedRows.get(rowIndex);

        return comp?.rowComponent;
    }

    public forEachRenderedRow(func: (comp: C, idx: number) => void): void {
        this.renderedRows.forEach((value, key) => func(value.rowComponent, key));
    }

    private getItemHeight(): number {
        if (!this.isHeightFromTheme) {
            return this.rowHeight;
        }
        return this.beans.environment.getDefaultListItemHeight();
    }

    /**
     * Returns true if the view had to be scrolled, otherwise, false.
     */
    public ensureIndexVisible(index: number, scrollPartialIntoView: boolean = true): boolean {
        const lastRow = this.model.getRowCount();

        if (typeof index !== 'number' || index < 0 || index >= lastRow) {
            return false;
        }

        const rowTopPixel = this.eContainer.offsetTop + index * this.rowHeight;
        const rowBottomPixel = rowTopPixel + this.rowHeight;
        const eGui = this.getGui();

        const viewportTopPixel = eGui.scrollTop;
        const viewportHeight = eGui.offsetHeight;
        const viewportBottomPixel = viewportTopPixel + viewportHeight;

        const diff = scrollPartialIntoView ? 0 : this.rowHeight;
        const viewportScrolledPastRow = viewportTopPixel > rowTopPixel + diff;
        const viewportScrolledBeforeRow = viewportBottomPixel < rowBottomPixel - diff;

        if (viewportScrolledPastRow) {
            // if row is before, scroll up with row at top
            eGui.scrollTop = rowTopPixel;
            return true;
        }

        if (viewportScrolledBeforeRow) {
            // if row is below, scroll down with row at bottom
            const newScrollPosition = rowBottomPixel - viewportHeight;
            eGui.scrollTop = newScrollPosition;
            return true;
        }

        return false;
    }

    public setComponentCreator(
        componentCreator: (value: V, listItemElement: HTMLElement, rowIndex: number) => C
    ): void {
        this.componentCreator = componentCreator;
    }

    public setComponentUpdater(componentUpdater: (value: V, component: C) => void): void {
        this.componentUpdater = componentUpdater;
    }

    public getRowHeight(): number {
        return this.rowHeight;
    }

    public getScrollTop(): number {
        return this.getGui().scrollTop;
    }

    public setRowHeight(rowHeight: number): void {
        this.isHeightFromTheme = false;
        this.rowHeight = rowHeight;
        this.refresh();
    }

    public refresh(softRefresh?: boolean): void {
        if (this.model == null || !this.isAlive()) {
            return;
        }

        const rowCount = this.model.getRowCount();
        this.eContainer.style.height = `${rowCount * this.rowHeight}px`;

        this.refreshAriaProperties();

        // ensure height is applied before attempting to redraw rows
        this.awaitStable(() => {
            if (!this.isAlive()) {
                return;
            }

            if (this.canSoftRefresh(softRefresh)) {
                this.drawVirtualRows(true);
            } else {
                this.clearVirtualRows();
                this.drawVirtualRows();
            }
        });
    }

    public awaitStable(callback: () => void): void {
        if (!this.isAlive()) {
            return;
        }
        this.awaitStableCallbacks.push(callback);
        if (this.awaitStableCallbacks.length > 1) {
            return;
        }
        const rowCount = this.model.getRowCount();
        const startTime = Date.now();
        const runIfStable = (): boolean => {
            if (
                this.eContainer.clientHeight < rowCount * this.rowHeight &&
                Date.now() - startTime <= AWAIT_STABLE_TIMEOUT_MS
            ) {
                return false;
            }
            // Cleared before the callbacks run: one of them may start the next wait.
            window.clearInterval(this.awaitStableInterval);
            this.awaitStableInterval = 0;
            const callbacks = this.awaitStableCallbacks;
            this.awaitStableCallbacks = [];
            for (let i = 0, len = callbacks.length; i < len; ++i) {
                callbacks[i]();
            }
            return true;
        };
        if (!runIfStable()) {
            this.awaitStableInterval = window.setInterval(runIfStable, AWAIT_STABLE_POLL_MS);
        }
    }

    private canSoftRefresh(softRefresh: boolean | undefined): boolean {
        return !!(
            softRefresh &&
            this.renderedRows.size &&
            typeof this.model.areRowsEqual === 'function' &&
            this.componentUpdater
        );
    }

    private clearVirtualRows() {
        this.renderedRows.forEach((_, rowIndex) => this.removeRow(rowIndex));
    }

    protected drawVirtualRows(softRefresh?: boolean) {
        if (!this.isAlive() || !this.model) {
            return;
        }

        const gui = this.getGui();
        const topPixel = gui.scrollTop;
        const bottomPixel = topPixel + gui.offsetHeight;

        // if topPixel is the same as bottom, it means the list
        // has not size (is hidden), so we should remove the rows.
        if (topPixel === bottomPixel) {
            this.clearVirtualRows();
        } else {
            const firstRow = Math.floor(topPixel / this.rowHeight);
            const lastRow = Math.floor(bottomPixel / this.rowHeight);
            this.pageSize = Math.floor((bottomPixel - topPixel) / this.rowHeight);

            this.ensureRowsRendered(firstRow, lastRow, softRefresh);
        }

        this.onRowsDrawn?.();
    }

    private ensureRowsRendered(start: number, finish: number, softRefresh?: boolean) {
        // remove any rows that are no longer required
        this.renderedRows.forEach((_, rowIndex) => {
            if ((rowIndex < start || rowIndex > finish) && rowIndex !== this.lastFocusedRowIndex) {
                this.removeRow(rowIndex);
            }
        });

        if (softRefresh) {
            // refresh any existing rows
            this.refreshRows();
        }

        // insert any required new rows
        for (let rowIndex = start; rowIndex <= finish; rowIndex++) {
            if (this.renderedRows.has(rowIndex)) {
                continue;
            }

            // check this row actually exists (in case overflow buffer window exceeds real data)
            if (rowIndex < this.model.getRowCount()) {
                this.insertRow(rowIndex);
            }
        }
    }

    private insertRow(rowIndex: number): void {
        const { model } = this;

        if (rowIndex < 0 || rowIndex >= model.getRowCount()) {
            return;
        }

        const { cssIdentifier, ariaRole, renderedRows, eContainer } = this;
        const value = model.getRow(rowIndex);
        const eDiv = _createAgElement<HTMLDivElement>({
            tag: 'div',
            cls: `ag-virtual-list-item ag-${cssIdentifier}-virtual-list-item`,
            role: getItemRole(ariaRole),
            attrs: ariaRole === 'list' ? undefined : { tabindex: '-1' },
        });

        _setAriaSetSize(eDiv, model.getRowCount());
        _setAriaPosInSet(eDiv, rowIndex + 1);

        const rowHeight = this.rowHeight;

        eDiv.style.height = `${rowHeight}px`;
        eDiv.style.top = `${rowHeight * rowIndex}px`;

        const rowComponent = this.componentCreator(value, eDiv, rowIndex);

        rowComponent.addGuiEventListener('focusin', () => (this.lastFocusedRowIndex = rowIndex));

        eDiv.appendChild(rowComponent.getGui());

        // keep the DOM order consistent with the order of the rows
        if (renderedRows.has(rowIndex - 1)) {
            renderedRows.get(rowIndex - 1)!.eDiv.insertAdjacentElement('afterend', eDiv);
        } else if (renderedRows.has(rowIndex + 1)) {
            renderedRows.get(rowIndex + 1)!.eDiv.insertAdjacentElement('beforebegin', eDiv);
        } else {
            eContainer.appendChild(eDiv);
        }

        renderedRows.set(rowIndex, { rowComponent, eDiv, value });
    }

    private removeRow(rowIndex: number) {
        const component = this.renderedRows.get(rowIndex)!;

        component.eDiv.remove();
        this.destroyBean(component.rowComponent);
        this.renderedRows.delete(rowIndex);
    }

    private refreshRows(): void {
        const { model, renderedRows } = this;
        const rowCount = model.getRowCount();
        const expectedSetSize = this.ariaRole === 'list' ? String(rowCount) : null;

        for (const [rowIndex, row] of renderedRows) {
            if (rowIndex >= rowCount) {
                this.removeRow(rowIndex);
                continue;
            }

            const newValue = model.getRow(rowIndex);
            if (!model.areRowsEqual?.(row.value, newValue)) {
                this.removeRow(rowIndex);
                continue;
            }

            // filtering can change the total number of items without changing this item's position
            if (expectedSetSize !== null && row.eDiv.getAttribute('aria-setsize') !== expectedSetSize) {
                _setAriaSetSize(row.eDiv, rowCount);
            }
            this.componentUpdater(newValue, row.rowComponent);
        }
    }

    private addScrollListener() {
        this.addGuiEventListener('scroll', () => this.drawVirtualRows(), { passive: true });
    }

    public setModel(model: VirtualListModel): void {
        this.model = model;
    }

    public override getAriaElement(): Element {
        return this.eContainer;
    }

    public override destroy(): void {
        if (!this.isAlive()) {
            return;
        }

        this.clearVirtualRows();
        window.clearInterval(this.awaitStableInterval);
        this.awaitStableInterval = 0;
        this.awaitStableCallbacks.length = 0;
        super.destroy();
    }
}

function getItemRole(ariaRole: string): 'listitem' | 'treeitem' | 'option' {
    if (ariaRole === 'list') {
        return 'listitem';
    }
    return ariaRole === 'tree' ? 'treeitem' : 'option';
}
