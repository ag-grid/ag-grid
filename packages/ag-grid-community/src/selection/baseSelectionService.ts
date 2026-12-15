import { _getActiveDomElement, _setAriaSelected } from 'ag-stack';

import { isColumnSelectionCol } from '../columns/columnUtils';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { IsRowSelectable } from '../entities/gridOptions';
import type { RowNode } from '../entities/rowNode';
import { _createGlobalRowEvent } from '../entities/rowNodeUtils';
import type { SelectionEventSourceType } from '../events';
import {
    _getCheckboxes,
    _getEnableDeselection,
    _getEnableSelection,
    _getEnableSelectionWithoutKeys,
    _getGroupSelection,
    _getGroupSelectsDescendants,
    _getIsRowSelectable,
    _isClientSideRowModel,
    _isMultiRowSelection,
    _isRowSelection,
} from '../gridOptionsUtils';
import type { IRowNode } from '../interfaces/iRowNode';
import type { ISetNodesSelectedParams } from '../interfaces/iSelectionService';
import { _isManualPinnedRow } from '../pinnedRowModel/pinnedRowUtils';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import type { RowCtrl } from '../rendering/row/rowCtrl';
import type { ChangedPath } from '../utils/changedPath';
import { CheckboxSelectionComponent } from './checkboxSelectionComponent';
import { RowRangeSelectionContext } from './rowRangeSelectionContext';
import { SelectAllFeature, isCheckboxSelection } from './selectAllFeature';

/** The options it applies before the rows refresh of their call, which reads which rows are selectable. */
const SELECTION_OPTION_REACTIONS = {
    options: ['isRowSelectable', 'rowSelection', 'groupSelectsChildren', 'groupSelectsFiltered'],
} satisfies GridOptionReactions;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export abstract class BaseSelectionService extends BeanStub {
    public optionReactions: ReactionSlot<typeof SELECTION_OPTION_REACTIONS>;
    protected isRowSelectable?: IsRowSelectable;
    protected selectionCtx: RowRangeSelectionContext;
    /** Rendered selection checkboxes, so Space can tell where it acts as a checkbox click. */
    private readonly checkboxes = new Map<RowNode, Set<CheckboxSelectionComponent>>();
    /** The mounted select-all checkboxes, which follow the selection and the page. */
    public readonly selectAllFeatures = new Set<SelectAllFeature>();
    /** Set as the selection or the page changes inside a call: its select-all checkboxes follow as it ends. */
    public selectAllOwed = false;
    /** What the last Space hint told the focused cell, so it can be corrected when the selection changes. */
    private spaceKeyHint: { rowNode: RowNode; column: AgColumn | undefined; action: SpaceKeyAction | null } | null =
        null;
    protected selectionBatchDepth = 0;
    /** Set while a call changing the selection options with the rows runs: every row is asked as it ends. */
    protected selectableOwed = false;

    /** Opens a selection batch, closed by each row model's `endSelectionBatch` in a `finally`. */
    public beginSelectionBatch(): void {
        ++this.selectionBatchDepth;
    }

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(SELECTION_OPTION_REACTIONS);
    }

    /** Called before any rows refresh of the call, so the refresh reads the new callback and options. */
    public applyOptions(rowsChanging: boolean): void {
        const callback = _getIsRowSelectable(this.gos);
        const callbackChanged = callback !== this.isRowSelectable;
        this.isRowSelectable = callback;
        if (!this.refreshSelectionOptions() && !callbackChanged) {
            return;
        }
        if (rowsChanging) {
            // a callback for the new rows may fail on the rows the call replaces
            this.selectableOwed = true;
        } else {
            this.updateSelectable();
        }
    }

    public updateOwedSelectable(): void {
        if (!this.selectableOwed) {
            return;
        }
        this.selectableOwed = false;
        this.updateSelectable();
    }

    public postConstruct(): void {
        const { gos, beans } = this;
        this.selectionCtx = new RowRangeSelectionContext(beans.rowModel, beans.pinnedRowModel);

        this.isRowSelectable = _getIsRowSelectable(gos);

        this.addManagedEventListeners({
            selectionChanged: () => this.refreshSpaceKeyHint(),
            cellValueChanged: (e) => this.updateDataChangedRowSelectable(e.node as RowNode),
        });
    }

    public override destroy(): void {
        super.destroy();
        this.selectionCtx.reset();
        this.checkboxes.clear();
        this.spaceKeyHint = null;
    }

    public createCheckboxSelectionComponent(): CheckboxSelectionComponent {
        return new CheckboxSelectionComponent();
    }

    public registerCheckbox(rowNode: RowNode, checkbox: CheckboxSelectionComponent): void {
        const checkboxes = this.checkboxes;
        let rowCheckboxes = checkboxes.get(rowNode);
        if (!rowCheckboxes) {
            rowCheckboxes = new Set();
            checkboxes.set(rowNode, rowCheckboxes);
        }
        rowCheckboxes.add(checkbox);
    }

    public unregisterCheckbox(rowNode: RowNode, checkbox: CheckboxSelectionComponent): void {
        const rowCheckboxes = this.checkboxes.get(rowNode);
        if (rowCheckboxes?.delete(checkbox) && rowCheckboxes.size === 0) {
            this.checkboxes.delete(rowNode);
        }
    }

    public createSelectAllFeature(column: AgColumn): SelectAllFeature | undefined {
        if (isCheckboxSelection(this.beans, column)) {
            return new SelectAllFeature(column);
        }
    }

    public registerSelectAllFeature(feature: SelectAllFeature): void {
        this.selectAllFeatures.add(feature);
    }

    public unregisterSelectAllFeature(feature: SelectAllFeature): void {
        this.selectAllFeatures.delete(feature);
    }

    /** Called as the selection or the page changes with select-all checkboxes mounted: they follow as the call ends. */
    public oweSelectAllRefresh(): void {
        if (this.beans.syncSvc.drawHolds !== 0) {
            this.selectAllOwed = true;
            return;
        }
        this.refreshSelectAll();
    }

    /** Called by the header as the displayed columns change; `fromColumnMoved`: a drag moved them, unannounced. */
    public showOrHideSelectAll(fromColumnMoved: boolean): void {
        for (const feature of this.selectAllFeatures) {
            feature.showOrHideSelectAll(fromColumnMoved);
        }
    }

    /** Called by the sync service as a call that changed the selection or the page ends. */
    public refreshSelectAll(): void {
        this.selectAllOwed = false;
        for (const feature of this.selectAllFeatures) {
            feature.updateStateOfCheckbox();
        }
    }

    protected isMultiSelect(): boolean {
        return _isMultiRowSelection(this.gos);
    }

    public onRowCtrlSelected(rowCtrl: RowCtrl, hasFocusFunc: () => void): void {
        const gui = rowCtrl.getGui();
        if (!gui) {
            return;
        }

        // Treat undefined as false, if we pass undefined down it gets treated as toggle class, rather than explicitly
        // setting the required value
        const selected = !!rowCtrl.rowNode.isSelected();
        gui.rowComp.toggleCss('ag-row-selected', selected);
        _setAriaSelected(gui.element, selected);

        if (this.isRowCtrlFocused(rowCtrl)) {
            hasFocusFunc();
        }
    }

    private isRowCtrlFocused(rowCtrl: RowCtrl): boolean {
        return !!rowCtrl.getGui()?.element.contains(_getActiveDomElement(this.beans));
    }

    public announceAriaRowSelection(rowNode: RowNode, column: AgColumn | undefined): void {
        const action = this.getAnnouncedSpaceKeyAction(rowNode, column);
        const previousAction = this.spaceKeyHint?.action;
        this.spaceKeyHint = { rowNode, column, action };
        // with no action, only a hint still showing needs clearing
        if (action || previousAction) {
            this.announceSpaceKeyAction(action);
        }
    }

    /** The Space hint also depends on other rows, so a change elsewhere in the selection can make it stale. */
    private refreshSpaceKeyHint(): void {
        const hint = this.spaceKeyHint;
        if (!hint) {
            return;
        }

        const { rowNode, column } = hint;
        const { rowIndex, rowPinned } = rowNode;
        const { rowRenderer, focusSvc } = this.beans;
        const rowCtrl = rowIndex == null ? null : rowRenderer.getRowByPosition({ rowIndex, rowPinned });
        if (
            rowCtrl?.rowNode !== rowNode ||
            !this.isRowCtrlFocused(rowCtrl) ||
            (column && focusSvc.getFocusedCell()?.column !== column)
        ) {
            return;
        }

        const action = this.getAnnouncedSpaceKeyAction(rowNode, column);
        if (action !== hint.action) {
            hint.action = action;
            this.announceSpaceKeyAction(action);
        }
    }

    private announceSpaceKeyAction(action: SpaceKeyAction | null): void {
        // a blank announcement clears a hint that no longer applies
        const label = action ? this.getLocaleTextFunc()(...SPACE_KEY_ACTION_LABELS[action]) : '';
        this.beans.ariaAnnounce?.announceValue(label, 'rowSelection');
    }

    private getAnnouncedSpaceKeyAction(rowNode: RowNode, column: AgColumn | undefined): SpaceKeyAction | null {
        if (this.isRowSelectionBlocked(rowNode) || !rowNode.selectable || this.beans.editSvc?.isEditing({ rowNode })) {
            return null;
        }
        return this.getSpaceKeyAction(rowNode, column);
    }

    private getSpaceKeyAction(rowNode: RowNode, column: AgColumn | undefined): SpaceKeyAction | null {
        const isClickGated = this.isSpaceKeyClickGated('spaceKey', rowNode, column);
        const filteredGroupToggle = this.getFilteredGroupToggle(rowNode);
        let selection: Pick<SingleNodeSelection, 'newValue' | 'clearSelection'> | null;
        if (filteredGroupToggle !== null) {
            selection =
                isClickGated && this.isBlockedByClickSelection(filteredGroupToggle)
                    ? null
                    : {
                          newValue: filteredGroupToggle,
                          clearSelection: isClickGated && this.doesClickClearSelection(),
                      };
        } else if (isClickGated) {
            selection = this.inferClickSelection(rowNode, false);
        } else {
            selection = { newValue: !rowNode.isSelected(), clearSelection: false };
        }

        if (!selection) {
            return null;
        }
        if (!selection.newValue) {
            return 'deselect';
        }
        return selection.clearSelection && this.isMultiSelect() && !this.isEmpty() ? 'selectOnly' : 'select';
    }

    public updateGroupsFromChildrenSelections?(
        source: SelectionEventSourceType,
        changedPath?: ChangedPath,
        event?: Event
    ): boolean;

    public abstract setNodesSelected(params: ISetNodesSelectedParams): number;

    protected abstract isSoleSelection(node: RowNode): boolean;

    public abstract isEmpty(): boolean;

    protected abstract updateSelectable(changedPath?: ChangedPath): void;

    protected isRowSelectionBlocked(rowNode: RowNode): boolean {
        return !rowNode.selectable || (rowNode.rowPinned && !_isManualPinnedRow(rowNode)) || !_isRowSelection(this.gos);
    }

    public updateRowSelectable(rowNode: RowNode, suppressSelectionUpdate?: boolean): boolean {
        const pinnedSibling = rowNode.pinnedSibling;
        let selectable: boolean;
        if (rowNode.rowPinned && pinnedSibling) {
            // If row node is pinned sibling, copy selectable status over from sibling row node
            selectable = pinnedSibling.selectable;
        } else if (rowNode.footer) {
            // a total row selects its group or the root, so it takes their selectability
            const primary = rowNode.sibling;
            return primary ? this.updateRowSelectable(primary, suppressSelectionUpdate) : rowNode.selectable;
        } else if (rowNode.group && this.isRolledUpFromChildren()) {
            return rowNode.selectable; // groups and the root take it from their rows
        } else if (rowNode.level === -1) {
            // the grand total row selects the root, so isRowSelectable decides the root through that row
            const grandTotal = rowNode.sibling;
            selectable = grandTotal ? (this.isRowSelectable?.(grandTotal) ?? true) : true;
        } else {
            selectable = this.isRowSelectable?.(rowNode) ?? true;
        }

        this.setRowSelectable(rowNode, selectable, suppressSelectionUpdate);
        return selectable;
    }

    public onRowDataChanged(rowNode: RowNode): void {
        // a model refresh asks its rows itself
        if (!this.beans.rowModel.refreshingData) {
            this.updateDataChangedRowSelectable(rowNode);
        }
    }

    protected updateDataChangedRowSelectable(rowNode: RowNode): void {
        this.updateRowSelectable(rowNode);
    }

    /** Whether the row may show selected: a row `isRowSelectable` rejects does not. */
    protected canShowSelected(rowNode: RowNode): boolean {
        return rowNode.selectable;
    }

    /** Whether groups and the root take their selectable and selected state from their children. */
    protected isRolledUpFromChildren(): boolean {
        return false;
    }

    /** Re-reads the selection options after one changed; returns whether every row's selectability must be recomputed. */
    protected refreshSelectionOptions(): boolean {
        return false;
    }

    protected setRowSelectable(rowNode: RowNode, newVal: boolean, suppressSelectionUpdate?: boolean): void {
        if (rowNode.selectable !== newVal) {
            rowNode.selectable = newVal;
            rowNode.dispatchRowEvent('selectableChanged');

            // the total row and the pinned copies select this row, so they take its selectability
            const sibling = rowNode.sibling;
            if (sibling?.footer) {
                this.setRowSelectable(sibling, newVal, true);
            }
            const pinnedSibling = rowNode.pinnedSibling;
            if (pinnedSibling) {
                this.setRowSelectable(pinnedSibling, newVal, true);
            }

            if (suppressSelectionUpdate) {
                return;
            }

            // if row is selected but shouldn't be selectable, then deselect.
            if (rowNode.isSelected() && !rowNode.selectable) {
                this.setNodesSelected({ nodes: [rowNode], newValue: false, source: 'selectableChanged' });
            }
        }
    }

    protected calculateSelectedFromChildren(rowNode: RowNode): boolean | undefined | null {
        let atLeastOneSelected = false;
        let atLeastOneDeSelected = false;

        const children = rowNode.childrenAfterGroup;
        if (!children?.length) {
            return rowNode.selectable ? rowNode.__selected : null;
        }

        for (let i = 0, len = children.length; i < len; i++) {
            const child = children[i];

            let childState = child.isSelected();
            // non-selectable nodes must be calculated from their children, or ignored if no value results.
            if (!child.selectable) {
                const selectable = this.calculateSelectedFromChildren(child);
                if (selectable === null) {
                    continue;
                }
                childState = selectable;
            }

            switch (childState) {
                case true:
                    atLeastOneSelected = true;
                    break;
                case false:
                    atLeastOneDeSelected = true;
                    break;
                default:
                    // If any child node has an indeterminate selection state, then its parent must also have an indeterminate state
                    // regardless of the state of the other children, so we can return early here
                    return undefined;
            }
        }

        if (atLeastOneSelected && atLeastOneDeSelected) {
            return undefined;
        }

        if (atLeastOneSelected) {
            return true;
        }

        if (atLeastOneDeSelected) {
            return false;
        }

        if (!rowNode.selectable) {
            return null;
        }

        return rowNode.__selected;
    }

    public selectRowNode(
        rowNode: RowNode,
        newValue?: boolean,
        e?: Event,
        source: SelectionEventSourceType = 'api'
    ): boolean {
        if (newValue && rowNode.destroyed) {
            return false; // cannot select destroyed nodes
        }

        // we only check selectable when newValue=true (ie selecting) to allow unselecting values,
        // as selectable is dynamic, need a way to unselect rows when selectable becomes false.
        const selectionNotAllowed = newValue && !rowNode.selectable && !this.canShowSelected(rowNode);
        const selectionNotChanged = rowNode.__selected === newValue;

        if (selectionNotAllowed || selectionNotChanged) {
            return false;
        }

        rowNode.__selected = newValue;

        rowNode.dispatchRowEvent('rowSelected');

        // in case of root node, sibling may have service while this row may not
        const sibling = rowNode.sibling;
        if (sibling && sibling.footer && sibling.__localEventService) {
            sibling.dispatchRowEvent('rowSelected');
        }

        const pinnedSibling = rowNode.pinnedSibling;
        if (pinnedSibling?.rowPinned && pinnedSibling.__localEventService) {
            pinnedSibling.dispatchRowEvent('rowSelected');
        }

        this.eventSvc.dispatchEvent({
            ..._createGlobalRowEvent(rowNode, this.gos, 'rowSelected'),
            event: e ?? null,
            source,
        });

        return true;
    }

    public isCellCheckboxSelection(column: AgColumn, rowNode: IRowNode): boolean {
        const so = this.gos.get('rowSelection');

        if (so && typeof so !== 'string') {
            const checkbox = isColumnSelectionCol(column) && _getCheckboxes(so);
            return column.isColumnFunc(rowNode, checkbox);
        } else {
            return column.isColumnFunc(rowNode, column.colDef.checkboxSelection);
        }
    }

    protected inferNodeSelections(
        node: RowNode,
        shiftKey: boolean,
        metaKey: boolean,
        isRepeatClick: boolean,
        source: SelectionEventSourceType,
        column: AgColumn | undefined
    ): null | NodeSelection {
        const { gos, selectionCtx } = this;
        const currentSelection = node.isSelected();
        const groupSelectsDescendants = _getGroupSelectsDescendants(gos);
        const enableClickSelection = _getEnableSelection(gos);
        const enableDeselection = _getEnableDeselection(gos);
        const isMultiSelect = this.isMultiSelect();
        const isRowClicked = source === 'rowClicked';
        const isClickGated = isRowClicked || this.isSpaceKeyClickGated(source, node, column);

        if (isClickGated && !(enableClickSelection || enableDeselection)) {
            return null;
        }

        const isBlockedByClickSelection = (newValue: boolean) =>
            isClickGated && this.isBlockedByClickSelection(newValue);

        if (shiftKey && metaKey && isMultiSelect) {
            // SHIFT+CTRL or SHIFT+CMD is used for bulk deselection, except where the selection root
            // is still selected, in which case we default to normal bulk selection behaviour
            const root = selectionCtx.getRoot();
            if (!root) {
                // do nothing if there's no selection root
                return null;
            } else if (!root.isSelected()) {
                // range deselection mode
                const partition = selectionCtx.extend(node, groupSelectsDescendants);
                return {
                    select: [],
                    deselect: partition.keep,
                    reset: false,
                };
            } else {
                // default to range selection
                const partition = selectionCtx.isInRange(node)
                    ? selectionCtx.truncate(node)
                    : selectionCtx.extend(node, groupSelectsDescendants);
                return {
                    deselect: partition.discard,
                    select: partition.keep,
                    reset: false,
                };
            }
        } else if (shiftKey && isMultiSelect) {
            // SHIFT is used for bulk selection

            // When select-all is active either via UI or API, if there's
            // no actual selection root, we fallback to the first row node (if available)
            const fallback = selectionCtx.selectAll ? this.beans.rowModel.getRow(0) : undefined;
            const root = selectionCtx.getRoot(fallback);

            const partition = selectionCtx.isInRange(node)
                ? selectionCtx.truncate(node)
                : selectionCtx.extend(node, groupSelectsDescendants);
            return {
                select: partition.keep,
                deselect: partition.discard,
                reset: selectionCtx.selectAll || !!(root && !root.isSelected()),
            };
        } else if (metaKey) {
            // CTRL is used for deselection of a single node or adding a single node to selection
            const newValue = !currentSelection;
            if (isBlockedByClickSelection(newValue)) {
                return null;
            }

            selectionCtx.setRoot(node);

            return {
                node,
                newValue,
                clearSelection: !isRowClicked && !isMultiSelect,
            };
        } else {
            // Otherwise we just do normal selection of a single node
            selectionCtx.setRoot(node);

            const filteredGroupToggle = this.getFilteredGroupToggle(node);
            if (filteredGroupToggle !== null) {
                if (isBlockedByClickSelection(filteredGroupToggle)) {
                    return null;
                }
                return {
                    node,
                    newValue: filteredGroupToggle,
                    clearSelection: !isMultiSelect || (isClickGated && this.doesClickClearSelection()),
                    // the group's own selection is rolled up from its rows, so clearing them would undo it
                    keepDescendants: true,
                };
            }

            if (isClickGated) {
                const selection = this.inferClickSelection(node, isRepeatClick);
                return selection && { node, ...selection, keepDescendants: node.group && groupSelectsDescendants };
            }

            return {
                node,
                newValue: !currentSelection,
                clearSelection: !isMultiSelect,
            };
        }
    }

    /**
     * What a click without modifier keys does to `node`, as does Space where it obeys `enableClickSelection`.
     * `isRepeatClick` keeps the second click of a double-click from deselecting the row the first one selected.
     */
    private inferClickSelection(
        node: RowNode,
        isRepeatClick: boolean
    ): Pick<SingleNodeSelection, 'newValue' | 'clearSelection'> | null {
        const { gos } = this;
        const currentSelection = node.isSelected();
        const enableClickSelection = _getEnableSelection(gos);
        const shouldClear = this.doesClickClearSelection();
        // isSoleSelection matches by identity, so a pinned clone must resolve to its source row
        const deselects =
            _getEnableSelectionWithoutKeys(gos) || (!isRepeatClick && this.isSoleSelection(node.primaryRow));
        const newValue = currentSelection ? !deselects : enableClickSelection;

        // only transition to the same state if other selected nodes are to be cleared, which only selecting does
        const wouldStateBeUnchanged = newValue === currentSelection && !(newValue && shouldClear);
        if (wouldStateBeUnchanged || this.isBlockedByClickSelection(newValue)) {
            return null;
        }

        return { newValue, clearSelection: !this.isMultiSelect() || shouldClear };
    }

    private isBlockedByClickSelection(newValue: boolean): boolean {
        const { gos } = this;
        return newValue ? !_getEnableSelection(gos) : !_getEnableDeselection(gos);
    }

    /**
     * Under `groupSelects: 'filteredDescendants'` in CSRM, an indeterminate group selects its rows that pass the filter
     * while any of them is unselected, and otherwise deselects them. `null` where this does not apply.
     */
    private getFilteredGroupToggle(node: RowNode): boolean | null {
        const { gos } = this;
        if (
            node.isSelected() !== undefined ||
            _getGroupSelection(gos) !== 'filteredDescendants' ||
            !_isClientSideRowModel(gos)
        ) {
            return null;
        }
        return hasUnselectedFilteredRow(node);
    }

    private doesClickClearSelection(): boolean {
        const { gos } = this;
        return !_getEnableSelectionWithoutKeys(gos) || !_getEnableSelection(gos);
    }

    /** Whether Space must obey `enableClickSelection`. On a selection checkbox cell it acts like clicking the checkbox. */
    private isSpaceKeyClickGated(
        source: SelectionEventSourceType,
        rowNode: RowNode,
        column: AgColumn | undefined
    ): boolean {
        return source === 'spaceKey' && !this.isSelectionCheckboxShown(rowNode, column);
    }

    /** Whether `rowNode` shows an enabled selection checkbox in `column`, or in its full-width row when there is no `column`. */
    private isSelectionCheckboxShown(rowNode: RowNode, column: AgColumn | undefined): boolean {
        for (const checkbox of this.checkboxes.get(rowNode) ?? []) {
            if (checkbox.isEnabledIn(column)) {
                return true;
            }
        }
        return false;
    }
}

interface SingleNodeSelection {
    node: RowNode;
    newValue: boolean;
    clearSelection: boolean;
    keepDescendants?: boolean;
}

interface MultiNodeSelection {
    select: readonly RowNode[];
    deselect: readonly RowNode[];
    reset: boolean;
}
type NodeSelection = SingleNodeSelection | MultiNodeSelection;

type SpaceKeyAction = 'select' | 'deselect' | 'selectOnly';

const SPACE_KEY_ACTION_LABELS: Record<SpaceKeyAction, [key: string, defaultValue: string]> = {
    select: ['ariaRowSelect', 'Press SPACE to select this row'],
    deselect: ['ariaRowDeselect', 'Press SPACE to deselect this row'],
    selectOnly: ['ariaRowSelectOnly', 'Press SPACE to select only this row'],
};

function hasUnselectedFilteredRow(root: RowNode): boolean {
    if (root.isSelected() === false) {
        return true;
    }
    const children = root.childrenAfterFilter;
    if (children) {
        for (let i = 0, len = children.length; i < len; ++i) {
            if (hasUnselectedFilteredRow(children[i])) {
                return true;
            }
        }
    }
    return false;
}
