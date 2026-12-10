import {
    _exists,
    _getActiveDomElement,
    _getDocument,
    _setAriaLabel,
    _setAriaLevel,
    _setAriaPosInSet,
    _setAriaSetSize,
    _translateTokens,
} from 'ag-stack';

import type {
    AbstractColDef,
    AgColumn,
    AgProvidedColumnGroup,
    BeanCollection,
    ColGroupDef,
    ColumnEventType,
    ColumnModel,
    ColumnPanelItemDragEndEvent,
    ColumnPanelItemDragStartEvent,
    ColumnSelectionPanelSource,
    ColumnToolPanelState,
    ComponentSelector,
    IDeferredColumnStaging,
} from 'ag-grid-community';
import { Component, DragSourceType, _toColumnId, isProvidedColumnGroup } from 'ag-grid-community';

import type { VirtualListModel } from '../agStack/iVirtualList';
import type { VirtualListDragItem } from '../agStack/iVirtualListDragFeature';
import { VirtualListDragFeature } from '../features/virtualListDragFeature';
import {
    syncLayoutWithColumns,
    syncLayoutWithGrid,
    toolPanelCreateColumnTree,
} from '../sideBar/common/toolPanelColDefService';
import { createLayoutGroupRenameNotifier } from '../sideBar/common/toolPanelGroupUtils';
import { NoMatchesComp } from '../widgets/noMatchesComp';
import { VirtualList } from '../widgets/virtualList';
import { ExpandState } from './agPrimaryColsHeader';
import { ColumnModelItem } from './columnModelItem';
import { getCurrentDragValue, isMoveBlocked, moveItem } from './columnMoveUtils';
import type { ToolPanelColumnCompParams } from './columnToolPanel';
import { getCurrentColumnsBeingMoved, selectAllChildren } from './modelItemUtils';
import { ToolPanelColumnComp } from './toolPanelColumnComp';
import { ToolPanelColumnGroupComp } from './toolPanelColumnGroupComp';
import { getDeferredStaging, isDeferredMode, refreshDeferredToolPanelUi } from './toolPanelDeferredUiUtils';

class UIColumnModel implements VirtualListModel {
    constructor(private readonly items: ColumnModelItem[]) {}

    public getRowCount(): number {
        return this.items.length;
    }

    public getRow(index: number): ColumnModelItem {
        return this.items[index];
    }
}

const PRIMARY_COLS_LIST_PANEL_CLASS = 'ag-column-select-list';

type AgPrimaryColsListEvent = 'groupExpanded' | 'selectionChanged' | 'noRowsToFocus';

/** What a list rebuild carries from the old group items to the new ones, matched by groupId. */
interface GroupStates {
    expanded: { [groupId: string]: boolean };
    /** The group the open header name editor edits, when this list showed it. */
    editedGroup: AgProvidedColumnGroup | null;
}
export class AgPrimaryColsList extends Component<AgPrimaryColsListEvent> {
    private colModel: ColumnModel;

    public wireBeans(beans: BeanCollection) {
        this.colModel = beans.colModel;
    }

    private allowDragging: boolean;
    private filterText: string | null;
    private expandGroupsByDefault: boolean;
    private params: ToolPanelColumnCompParams;
    private eventType: ColumnEventType;
    private source: ColumnSelectionPanelSource;

    private groupsExist: boolean;

    private virtualList: VirtualList<ToolPanelColumnGroupComp | ToolPanelColumnComp, ColumnModelItem>;
    private noMatchesComp: NoMatchesComp;

    private allColsTree: ColumnModelItem[];
    private displayedColsList: ColumnModelItem[];
    private destroyColumnItemFuncs: (() => void)[] = [];
    private layoutGroupRenameNotifiers: (() => void)[] = [];
    private hasLoadedInitialState: boolean = false;
    // expanded group ids from the restored grid state, or null when there is no state to restore
    private restoredExpandedGroupIds: Set<string> | null = null;
    private skipRefocus: boolean = false;
    private customColumnLayout: AbstractColDef[] | null = null;
    private isPreventMove: boolean = false;

    constructor() {
        super({ tag: 'div', cls: PRIMARY_COLS_LIST_PANEL_CLASS, role: 'presentation' });
    }

    public override destroy(): void {
        this.destroyColumnTree();
        super.destroy();
    }

    private destroyColumnTree(): void {
        this.allColsTree = [];
        this.layoutGroupRenameNotifiers = [];
        for (const f of this.destroyColumnItemFuncs) {
            f();
        }
        this.destroyColumnItemFuncs = [];
    }

    public init(
        params: ToolPanelColumnCompParams,
        allowDragging: boolean,
        eventType: ColumnEventType,
        source: ColumnSelectionPanelSource
    ): void {
        this.params = params;
        const { suppressSyncLayoutWithGrid, contractColumnSelection, suppressColumnMove } = params;
        // Drag drives drag-to-zone/hide only (in-panel reorder is blocked via `isPreventMove`), so
        // `suppressColumnMove` must not disable it; only deferred mode's decoupled layout suppresses it.
        this.allowDragging = allowDragging && !(suppressSyncLayoutWithGrid && isDeferredMode(params));
        this.eventType = eventType;
        this.source = source;

        if (!suppressSyncLayoutWithGrid) {
            this.addManagedEventListeners({ columnMoved: this.onColumnsChanged.bind(this) });
        }

        this.addManagedEventListeners({
            newColumnsLoaded: this.onColumnsChanged.bind(this),
            columnHeaderNameChanged: this.onHeaderNameChanged.bind(this),
        });

        const listener = this.fireSelectionChangedEvent.bind(this);
        this.addManagedEventListeners({
            columnPivotChanged: listener,
            columnPivotModeChanged: listener,
            columnRowGroupChanged: listener,
            columnValueChanged: listener,
            columnVisible: listener,
        });

        this.expandGroupsByDefault = !contractColumnSelection;

        this.isPreventMove = !!suppressColumnMove || !!suppressSyncLayoutWithGrid;

        this.noMatchesComp = this.createManagedBean(new NoMatchesComp('ag-column-select-no-matches'));
        this.appendChild(this.noMatchesComp);

        const virtualList = this.createManagedBean(
            new VirtualList<ToolPanelColumnGroupComp | ToolPanelColumnComp, ColumnModelItem>({
                cssIdentifier: 'column-select',
                ariaRole: 'tree',
                moveItemCallback: (item, isUp) => this.moveItems(item.modelItem, isUp),
            })
        );
        this.virtualList = virtualList;

        this.appendChild(virtualList.getGui());

        virtualList.setComponentCreator((item: ColumnModelItem, listItemElement: HTMLElement, rowIndex: number) => {
            _setAriaLevel(listItemElement, item.depth + 1);
            _setAriaPosInSet(listItemElement, item.ariaPosInSet);
            _setAriaSetSize(listItemElement, item.ariaSetSize);
            return this.createComponentFromItem(item, listItemElement, rowIndex);
        });

        if (this.colModel.ready) {
            this.onColumnsChanged();
        }

        if (this.isPreventMove) {
            return;
        }

        this.createItemDragFeature();
    }

    private createItemDragFeature(): void {
        const { beans, virtualList } = this;
        this.createManagedBean(
            new VirtualListDragFeature<
                AgPrimaryColsList,
                ToolPanelColumnGroupComp | ToolPanelColumnComp,
                AgColumn | AgProvidedColumnGroup,
                ColumnPanelItemDragStartEvent,
                ColumnPanelItemDragEndEvent
            >(this, virtualList, {
                dragSourceType: DragSourceType.ToolPanel,
                addListeners: (parent, listItemDragStart, listItemDragEnd) => {
                    parent.addManagedEventListeners({
                        columnPanelItemDragStart: listItemDragStart,
                        columnPanelItemDragEnd: listItemDragEnd,
                    });
                },
                getCurrentDragValue: (listItemDragStartEvent: ColumnPanelItemDragStartEvent) =>
                    getCurrentDragValue(listItemDragStartEvent),
                isMoveBlocked: (currentDragValue: AgColumn | AgProvidedColumnGroup | null) =>
                    isMoveBlocked(beans, getCurrentColumnsBeingMoved(currentDragValue), this.params),
                getNumRows: (comp: AgPrimaryColsList) => comp.getDisplayedColsList().length,
                moveItem: (
                    currentDragValue: AgColumn | AgProvidedColumnGroup | null,
                    lastHoveredListItem: VirtualListDragItem<ToolPanelColumnGroupComp | ToolPanelColumnComp> | null
                ) =>
                    moveItem(
                        beans,
                        getCurrentColumnsBeingMoved(currentDragValue),
                        lastHoveredListItem,
                        this.params,
                        this.eventType
                    ),
            })
        );
    }

    private getMoveTarget(item: ColumnModelItem, isUp: boolean): { columns: AgColumn[]; toIndex: number } | null {
        const { beans, params, displayedColsList } = this;
        const columns = getCurrentColumnsBeingMoved(item.group ? item.columnGroup : item.column);
        const currentIndex = displayedColsList.indexOf(item);
        if (!this.isAlive() || currentIndex < 0 || this.isPreventMove || isMoveBlocked(beans, columns, params)) {
            return null;
        }
        const order = isDeferredMode(params)
            ? beans.columnStateUpdateStrategy.getPrimaryColumns(true)
            : beans.colModel.colsList;
        const step = isUp ? -1 : 1;
        for (let index = currentIndex + step; index >= 0 && index < displayedColsList.length; index += step) {
            const target = displayedColsList[index];
            if (target.group && target.expanded) {
                continue;
            }
            const targetColumns = getCurrentColumnsBeingMoved(target.group ? target.columnGroup : target.column);
            const move = beans.colMoves?.getColumnMoveTarget(columns, targetColumns, isUp, order);
            if (move) {
                return move;
            }
        }
        return null;
    }

    private moveItems(item: ColumnModelItem, isUp: boolean): void {
        const move = this.getMoveTarget(item, isUp);
        if (!move) {
            return;
        }
        this.skipRefocus = true;
        this.beans.columnStateUpdateStrategy.moveColumns(
            isDeferredMode(this.params),
            move.columns,
            move.toIndex,
            this.eventType
        );
        refreshDeferredToolPanelUi(this.beans, this.params);
        void this.focusRowIfAlive(this.indexOfItem(item, move.columns[0])).then(() => {
            this.skipRefocus = false;
        });
    }

    private indexOfItem(item: ColumnModelItem, leafColumn?: AgColumn): number {
        return this.displayedColsList.findIndex((next) =>
            item.group
                ? next.group &&
                  next.columnGroup.groupId === item.columnGroup.groupId &&
                  (!leafColumn || next.columnGroup.getLeafColumns().includes(leafColumn))
                : !next.group && next.column === item.column
        );
    }

    private findRowElement(item: ColumnModelItem): HTMLElement | undefined {
        const index = this.indexOfItem(item);
        return (index === -1 ? undefined : this.virtualList.getComponentAt(index)?.getGui().parentElement) ?? undefined;
    }

    /**
     * Only refocuses when the rebuild dropped focus, so focus an action moved on purpose (e.g. to an editor) stays put.
     * An item the rebuild removed hands focus to the row now at its index, or out of the list when none remain.
     */
    private refocusItemIfLost(item: ColumnModelItem, eOldRow: HTMLElement, oldRowIndex: number): void {
        // After the redraw `refresh` queued, and after the closing menu has restored focus.
        this.virtualList.awaitStable(() =>
            window.setTimeout(() => {
                if (eOldRow.isConnected || !this.isAlive()) {
                    return;
                }
                const activeEl = _getActiveDomElement(this.beans);
                const focusLost = !activeEl || activeEl === eOldRow || activeEl === _getDocument(this.beans).body;
                if (focusLost) {
                    // A group split by column order has several rows sharing its groupId; a leaf picks this one.
                    const leafColumn = item.group ? item.columnGroup.getLeafColumns()[0] : undefined;
                    const index = this.indexOfItem(item, leafColumn);
                    const rowCount = this.displayedColsList.length;
                    if (index === -1 && rowCount === 0) {
                        this.dispatchLocalEvent({ type: 'noRowsToFocus' });
                    } else {
                        void this.focusRowIfAlive(index === -1 ? Math.min(oldRowIndex, rowCount - 1) : index);
                    }
                }
            }, 0)
        );
    }

    /** Returns false when the list has no rows to focus, e.g. a search with no matches. */
    public focusList(): boolean {
        if (this.displayedColsList.length === 0) {
            return false;
        }
        void this.focusRowIfAlive(this.virtualList.getLastFocusedRow() ?? 0);
        return true;
    }

    private createComponentFromItem(
        item: ColumnModelItem,
        listItemElement: HTMLElement,
        rowIndex: number
    ): ToolPanelColumnGroupComp | ToolPanelColumnComp {
        const { allowDragging, eventType, params, source, groupsExist } = this;
        const columnMove = this.isPreventMove
            ? undefined
            : {
                  canMove: (isUp: boolean) => !!this.getMoveTarget(item, isUp),
                  move: (isUp: boolean) => this.moveItems(item, isUp),
              };
        const refocusIfLost = (eOldRow: HTMLElement) => this.refocusItemIfLost(item, eOldRow, rowIndex);
        if (item.group) {
            const renderedGroup = new ToolPanelColumnGroupComp(
                item,
                allowDragging,
                eventType,
                listItemElement,
                params,
                source,
                columnMove,
                refocusIfLost
            );
            this.createBean(renderedGroup);

            return renderedGroup;
        }

        const columnComp = new ToolPanelColumnComp(
            item,
            allowDragging,
            groupsExist,
            listItemElement,
            params,
            eventType,
            source,
            columnMove,
            refocusIfLost,
            () => this.findRowElement(item)
        );
        this.createBean(columnComp);

        return columnComp;
    }

    public onColumnsChanged(): void {
        const params = this.params;
        this.loadInitialState();

        const groupStates = this.getGroupStates();

        const pivotModeActive = this.colModel.pivotMode;
        const deferApply = isDeferredMode(params);
        const hasDeferredColumnOrder =
            deferApply && this.beans.columnStateUpdateStrategy.hasDeferredColumnOrder(deferApply);
        // a custom layout owns the panel, staged order included, as it does without Apply
        const shouldSyncColumnLayoutWithGrid =
            (!params.suppressSyncLayoutWithGrid && !pivotModeActive) ||
            (hasDeferredColumnOrder && !this.customColumnLayout);

        if (shouldSyncColumnLayoutWithGrid) {
            this.buildTreeFromWhatGridIsDisplaying();
        } else if (this.customColumnLayout && !pivotModeActive) {
            // A custom layout set via setColumnLayout owns the panel: grid column changes leave it untouched
            // until the app calls setColumnLayout again to pick up added/removed columns.
            if (deferApply) {
                // deferred rows show the staged state and names only on this refresh; immediate rows follow grid events
                this.syncVisibleSelectionState();
                this.refreshNames();
            }
            this.fireSelectionChangedEvent();
            return;
        } else {
            this.buildTreeFromProvidedColumnDefs();
        }

        this.setGroupStates(groupStates);

        this.markFilteredColumns();
        this.flattenAndFilterModel();
    }

    private loadInitialState(): void {
        if (this.hasLoadedInitialState) {
            return;
        }
        this.hasLoadedInitialState = true;
        const initialState = this.params.initialState as ColumnToolPanelState | undefined;
        if (initialState) {
            this.restoredExpandedGroupIds = new Set(initialState.expandedGroupIds);
        }
    }

    public getDisplayedColsList(): ColumnModelItem[] {
        return this.displayedColsList;
    }

    private getGroupStates(): GroupStates {
        const res: { [id: string]: boolean } = {};
        const editTarget = this.beans.colHeaderEditSvc?.getEditedPanelGroup() ?? null;
        let editedGroup: AgProvidedColumnGroup | null = null;

        if (this.allColsTree) {
            this.forEachItem((item) => {
                if (!item.group) {
                    return;
                }
                const colGroup = item.columnGroup;
                if (colGroup) {
                    // group should always exist, this is defensive
                    res[colGroup.groupId] = item.expanded;
                    if (colGroup === editTarget) {
                        editedGroup = colGroup;
                    }
                }
            });
        }

        // Groups the current tree does not contain fall back to the restored state, so it survives until the
        // layout that owns them exists - a custom layout can introduce groups the grid layout never has.
        const restoredIds = this.restoredExpandedGroupIds;
        if (restoredIds) {
            for (const id of restoredIds) {
                res[id] ??= true;
            }
        }

        return { expanded: res, editedGroup };
    }

    private setGroupStates({ expanded: states, editedGroup }: GroupStates): void {
        let followedGroup: AgProvidedColumnGroup | null = null;

        // the restored state only names expanded groups, so every group it omits is collapsed
        const hasRestoredState = !!this.restoredExpandedGroupIds;
        this.forEachItem((item) => {
            if (!item.group) {
                return;
            }
            const colGroup = item.columnGroup;
            if (colGroup) {
                // group should always exist, this is defensive
                const expanded = states[colGroup.groupId];
                const groupExistedLastTime = expanded != null;
                if (groupExistedLastTime || hasRestoredState) {
                    item.expanded = !!expanded;
                }
                if (colGroup.groupId === editedGroup?.groupId) {
                    followedGroup = colGroup;
                }
            }
        });
        // an editor opened on a group this panel showed edits the group now in its place, or detaches
        if (editedGroup) {
            this.beans.colHeaderEditSvc?.followPanelGroup(followedGroup);
        }
    }

    private buildTreeFromWhatGridIsDisplaying(): void {
        const deferApply = isDeferredMode(this.params);
        if (deferApply && this.beans.columnStateUpdateStrategy.hasDeferredColumnOrder(deferApply)) {
            const columnOrder = this.beans.columnStateUpdateStrategy.getPrimaryColumns(deferApply);
            if (columnOrder.length > 0) {
                syncLayoutWithColumns(columnOrder, this.applyColumnLayout.bind(this));
                return;
            }
        }
        if (this.params.suppressSyncLayoutWithGrid) {
            this.buildTreeFromProvidedColumnDefs();
            return;
        }
        syncLayoutWithGrid(this.colModel, this.applyColumnLayout.bind(this));
    }

    public setColumnLayout(colDefs: AbstractColDef[]): void {
        // Marks the panel as owned by a custom layout so later grid column changes leave it frozen.
        this.customColumnLayout = colDefs;
        this.loadInitialState();

        const groupStates = this.getGroupStates();
        this.applyColumnLayout(colDefs);
        // the rebuilt tree defaults every group to `expandGroupsByDefault`, so expansion - live, or
        // restored from grid state - has to be re-applied and the list re-flattened
        this.setGroupStates(groupStates);
        this.markFilteredColumns();
        this.flattenAndFilterModel();
    }

    private applyColumnLayout(colDefs: AbstractColDef[]): void {
        const staging = getDeferredStaging(this.beans, this.params);
        this.buildListModel(toolPanelCreateColumnTree(this.beans, colDefs, staging), staging);

        // using col defs to check if groups exist as it could be a custom layout
        this.groupsExist = colDefs.some((colDef) => {
            return colDef && (colDef as ColGroupDef).children !== undefined;
        });
    }

    private buildTreeFromProvidedColumnDefs(): void {
        const colModel = this.colModel;
        // add column / group comps to tool panel
        this.buildListModel(colModel.colDefTree, getDeferredStaging(this.beans, this.params));
        this.groupsExist = !!colModel.colDefTreeDepth;
    }

    /** What a deferred panel shows staged, resolved once for the layout and read by each item. */

    private buildListModel(
        columnTree: (AgColumn | AgProvidedColumnGroup)[],
        staging: IDeferredColumnStaging | undefined
    ): void {
        const columnExpandedListener = this.onColumnExpanded.bind(this);
        const addListeners = (item: ColumnModelItem) => {
            item.addEventListener('expandedChanged', columnExpandedListener);
            const removeFunc = item.removeEventListener.bind(item, 'expandedChanged', columnExpandedListener);
            this.destroyColumnItemFuncs.push(removeFunc);
        };
        const beans = this.beans;

        const recursivelyBuild = (
            tree: (AgColumn | AgProvidedColumnGroup)[],
            depth: number,
            parentList: ColumnModelItem[]
        ): void => {
            for (const child of tree) {
                if (isProvidedColumnGroup(child)) {
                    createGroupItem(child, depth, parentList);
                } else {
                    createColumnItem(child, depth, parentList);
                }
            }
        };

        const createGroupItem = (
            columnGroup: AgProvidedColumnGroup,
            depth: number,
            parentList: ColumnModelItem[]
        ): void => {
            const columnGroupDef = columnGroup.getColGroupDef();
            const skipThisGroup = columnGroupDef?.suppressColumnsToolPanel;
            if (skipThisGroup) {
                return;
            }

            if (columnGroup.padding) {
                recursivelyBuild(columnGroup.children, depth, parentList);
                return;
            }

            const item: ColumnModelItem = new ColumnModelItem(
                beans,
                columnGroup,
                depth,
                true,
                this.expandGroupsByDefault,
                staging
            );

            parentList.push(item);
            addListeners(item);
            this.layoutGroupRenameNotifiers.push(createLayoutGroupRenameNotifier(beans, columnGroup));

            recursivelyBuild(columnGroup.children, depth + 1, item.children);
        };

        const createColumnItem = (column: AgColumn, depth: number, parentList: ColumnModelItem[]): void => {
            const skipThisColumn = column.colDef?.suppressColumnsToolPanel;

            if (skipThisColumn) {
                return;
            }

            parentList.push(new ColumnModelItem(beans, column, depth, false, undefined, staging));
        };

        this.destroyColumnTree();
        recursivelyBuild(columnTree, 0, this.allColsTree);
    }

    public refreshNames(): void {
        this.virtualList.forEachRenderedRow((comp) => comp.refreshName());
    }

    private onHeaderNameChanged(): void {
        for (const notify of this.layoutGroupRenameNotifiers) {
            notify();
        }
    }

    private onColumnExpanded(): void {
        this.flattenAndFilterModel();
    }

    private flattenAndFilterModel(fromSearchInput = false): void {
        this.displayedColsList = [];

        const addSiblings = (items: ColumnModelItem[]) => {
            let setSize = 0;
            for (let i = 0, len = items.length; i < len; ++i) {
                if (items[i].passesFilter) {
                    ++setSize;
                }
            }

            let posInSet = 0;
            for (let i = 0, len = items.length; i < len; ++i) {
                const item = items[i];
                if (!item.passesFilter) {
                    continue;
                }
                ++posInSet;
                item.ariaPosInSet = posInSet;
                item.ariaSetSize = setSize;
                this.displayedColsList.push(item);
                if (item.group && item.expanded) {
                    addSiblings(item.children);
                }
            }
        };

        const virtualList = this.virtualList;
        addSiblings(this.allColsTree);
        virtualList.setModel(new UIColumnModel(this.displayedColsList));

        const noMatches = this.filterText != null && this.displayedColsList.length === 0;
        this.noMatchesComp.setNoMatches(noMatches, fromSearchInput);
        virtualList.setDisplayed(!noMatches);

        let focusedRow: number | null = null;

        if (!this.skipRefocus) {
            focusedRow = virtualList.getLastFocusedRow();
        }
        virtualList.refresh();

        if (focusedRow != null) {
            void this.focusRowIfAlive(focusedRow);
        }

        this.notifyListeners();
        this.refreshAriaLabel();
    }

    private refreshAriaLabel(): void {
        const translate = this.getLocaleTextFunc();
        const columnListName = translate('ariaColumnPanelList', 'Column List');
        const localeColumns = translate('columns', 'Columns');
        const items = this.displayedColsList.length;

        _setAriaLabel(
            this.virtualList.getAriaElement(),
            // Built from the existing words so a localeText without this key reads as before.
            _translateTokens(translate, 'ariaColumnPanelListCount', `${columnListName} \${count} ${localeColumns}`, {
                count: String(items),
            })
        );
    }

    private focusRowIfAlive(rowIndex: number): Promise<void> {
        if (rowIndex === -1) {
            return Promise.resolve();
        }

        return new Promise((res) => {
            window.setTimeout(() => {
                if (this.isAlive()) {
                    this.virtualList.focusRow(rowIndex);
                }
                res();
            }, 0);
        });
    }

    private forEachItem(callback: (item: ColumnModelItem) => void): void {
        const recursiveFunc = (items: ColumnModelItem[]) => {
            for (const item of items) {
                callback(item);
                if (item.group) {
                    recursiveFunc(item.children);
                }
            }
        };

        const allColsTree = this.allColsTree;
        if (!allColsTree) {
            return;
        }

        recursiveFunc(allColsTree);
    }

    public doSetExpandedAll(value: boolean): void {
        this.forEachItem((item) => {
            if (item.group) {
                item.expanded = value;
            }
        });
    }

    public setGroupsExpanded(expand: boolean, groupIds?: string[]): void {
        if (!groupIds) {
            this.doSetExpandedAll(expand);
            return;
        }

        const targetGroupIds = new Set(groupIds.map(_toColumnId));
        const expandedGroupIds = new Set<string | null>();

        this.forEachItem((item) => {
            if (!item.group) {
                return;
            }

            const groupId = item.columnGroup.groupId;
            if (targetGroupIds.has(groupId)) {
                item.expanded = expand;
                expandedGroupIds.add(groupId);
            }
        });

        const unrecognisedGroupIds = groupIds.filter((groupId) => !expandedGroupIds.has(_toColumnId(groupId)));
        if (unrecognisedGroupIds.length > 0) {
            this.beans.log.warn(157, { unrecognisedGroupIds });
        }
    }

    private getExpandState(): ExpandState {
        let expandedCount = 0;
        let notExpandedCount = 0;

        this.forEachItem((item) => {
            if (!item.group) {
                return;
            }
            if (item.expanded) {
                expandedCount++;
            } else {
                notExpandedCount++;
            }
        });

        if (expandedCount > 0 && notExpandedCount > 0) {
            return ExpandState.INDETERMINATE;
        }

        if (notExpandedCount > 0) {
            return ExpandState.COLLAPSED;
        }

        return ExpandState.EXPANDED;
    }

    public doSetSelectedAll(selectAllChecked: boolean): void {
        selectAllChildren(this.beans, this.allColsTree, selectAllChecked, this.eventType, this.params);
        this.syncVisibleSelectionState();
        this.fireSelectionChangedEvent();
    }

    private syncVisibleSelectionState(): void {
        for (let i = 0; i < this.displayedColsList.length; i++) {
            const comp = this.virtualList.getComponentAt(i) as any;
            comp?.onColumnStateChanged?.();
        }
    }

    private getSelectionState(): boolean | undefined {
        let checkedCount = 0;
        let uncheckedCount = 0;

        const updateStrategy = this.beans.columnStateUpdateStrategy;
        const pivotMode = updateStrategy.getPivotMode(isDeferredMode(this.params));

        this.forEachItem((item) => {
            if (item.group) {
                return;
            }
            if (!item.passesFilter) {
                return;
            }

            const column = item.column;
            const colDef = column.colDef;

            let checked: boolean;

            if (pivotMode) {
                const noPivotModeOptionsAllowed =
                    !column.isAllowPivot() && !column.isAllowRowGroup() && !column.isAllowValue();
                if (noPivotModeOptionsAllowed) {
                    return;
                }
                checked =
                    updateStrategy.isColumnSelectedInPivotModeToolPanel(isDeferredMode(this.params), column) ?? false;
            } else {
                if (colDef.lockVisible) {
                    return;
                }

                checked = updateStrategy.isColumnVisibleInToolPanel(isDeferredMode(this.params), column) ?? false;
            }

            if (checked) {
                checkedCount++;
            } else {
                uncheckedCount++;
            }
        });

        if (checkedCount > 0 && uncheckedCount > 0) {
            return undefined;
        }

        return !(checkedCount === 0 || uncheckedCount > 0);
    }

    public setFilterText(filterText: string) {
        this.filterText = _exists(filterText) ? filterText.toLowerCase() : null;
        this.markFilteredColumns();
        this.flattenAndFilterModel(true);
    }

    private markFilteredColumns(): void {
        const passesFilter = (item: ColumnModelItem) => {
            if (!_exists(this.filterText)) {
                return true;
            }

            const name = item.nameWithoutAggFunc;

            return name?.toLowerCase().indexOf(this.filterText) !== -1;
        };

        const recursivelyCheckFilter = (item: ColumnModelItem, parentPasses: boolean): boolean => {
            let atLeastOneChildPassed = false;
            if (item.group) {
                const groupPasses = passesFilter(item);
                for (const child of item.children) {
                    const childPasses = recursivelyCheckFilter(child, groupPasses || parentPasses);
                    if (childPasses) {
                        atLeastOneChildPassed = childPasses;
                    }
                }
            }

            const filterPasses = parentPasses || atLeastOneChildPassed ? true : passesFilter(item);
            item.passesFilter = filterPasses;
            return filterPasses;
        };

        for (const item of this.allColsTree) {
            recursivelyCheckFilter(item, false);
        }
    }

    private notifyListeners(): void {
        this.fireGroupExpandedEvent();
        this.fireSelectionChangedEvent();
    }

    private fireGroupExpandedEvent(): void {
        const expandState = this.getExpandState();
        this.dispatchLocalEvent({ type: 'groupExpanded', state: expandState });
    }

    private fireSelectionChangedEvent(): void {
        if (!this.allColsTree) {
            return;
        }
        const selectionState = this.getSelectionState();
        this.dispatchLocalEvent({ type: 'selectionChanged', state: selectionState });
    }

    public getExpandedGroups(): string[] {
        const expandedGroupIds: string[] = [];

        if (!this.allColsTree) {
            return expandedGroupIds;
        }

        this.forEachItem((item) => {
            if (item.group && item.expanded) {
                expandedGroupIds.push(item.columnGroup.groupId);
            }
        });

        return expandedGroupIds;
    }
}

export const AgPrimaryColsListSelector: ComponentSelector = {
    selector: 'AG-PRIMARY-COLS-LIST',
    component: AgPrimaryColsList,
};
