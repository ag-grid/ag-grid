import type {
    BeanCollection,
    FilterManager,
    IColsService,
    IRowModel,
    ISelectionService,
    IServerSideGroupSelectionState,
    IServerSideSelectionState,
    ISetNodesSelectedParams,
    RowNode,
    RowRangeSelectionContext,
} from 'ag-grid-community';
import { BeanStub, ROOT_NODE_ID, _isMultiRowSelection } from 'ag-grid-community';

import type { LazyStore } from '../../../stores/lazy/lazyStore';
import type { ISelectionStrategy } from './iSelectionStrategy';

interface SelectionState {
    selectAllChildren: boolean;
    toggledNodes: Map<string, SelectionState>;
}

export class GroupSelectsChildrenStrategy extends BeanStub implements ISelectionStrategy {
    private rowModel: IRowModel;
    private rowGroupColsSvc?: IColsService;
    private filterManager?: FilterManager;
    private selectionSvc: ISelectionService;

    public wireBeans(beans: BeanCollection) {
        this.rowModel = beans.rowModel;
        this.rowGroupColsSvc = beans.rowGroupColsSvc;
        this.filterManager = beans.filterManager;
        this.selectionSvc = beans.selectionSvc!;
    }

    private selectedState: SelectionState = { selectAllChildren: false, toggledNodes: new Map() };
    /**
     * The root has no route of its own, so its selection is held apart from the tree rather than keyed
     * into it, where it would share the slot of a top-level row's state.
     */
    private rootSelected = false;

    constructor(private readonly selectionCtx: RowRangeSelectionContext) {
        super();
    }

    public postConstruct(): void {
        this.addManagedEventListeners({
            // if model has updated, a store may now be fully loaded to clean up indeterminate states
            modelUpdated: () => this.removeRedundantState(),
            // when the grouping changes, the state no longer makes sense, so reset the state.
            columnRowGroupChanged: () => this.selectionSvc.reset('rowGroupChanged'),
        });
    }

    public getSelectedState(): IServerSideGroupSelectionState {
        const { gos, rowGroupColsSvc, selectedState } = this;
        const treeData = gos.get('treeData');
        const recursivelySerializeState = (state: SelectionState, level: number, nodeId?: string) => {
            const normalisedState: IServerSideGroupSelectionState = {
                nodeId,
            };

            if (treeData || (rowGroupColsSvc && level <= rowGroupColsSvc.columns.length)) {
                normalisedState.selectAllChildren = state.selectAllChildren;
            }

            // omit toggledNodes if empty
            if (state.toggledNodes.size) {
                const toggledNodes: IServerSideGroupSelectionState[] = [];
                state.toggledNodes.forEach((value, key) => {
                    const newState = recursivelySerializeState(value, level + 1, key);
                    toggledNodes.push(newState);
                });
                normalisedState.toggledNodes = toggledNodes;
            }

            return normalisedState;
        };
        const serialised = recursivelySerializeState(selectedState, 0);
        const toggled = serialised.toggledNodes;
        // the reader filters by nodeId, so a top-level row already holding the reserved id must not be doubled
        if (this.rootSelected && !toggled?.some((entry) => entry.nodeId === ROOT_NODE_ID)) {
            serialised.toggledNodes = [...(toggled ?? []), { nodeId: ROOT_NODE_ID }];
        }
        return serialised;
    }

    public setSelectedState(state: IServerSideSelectionState | IServerSideGroupSelectionState): void {
        if ('selectAll' in state) {
            // 'Invalid selection state. When `groupSelectsChildren` is enabled, the state must conform to `IServerSideGroupSelectionState`.'
            this.error(111);
            return;
        }

        const recursivelyDeserializeState = (
            normalisedState: IServerSideGroupSelectionState,
            parentSelected: boolean
        ): SelectionState => {
            if (typeof normalisedState !== 'object') {
                this.error(243);
                throw new Error();
            }
            if ('selectAllChildren' in normalisedState && typeof normalisedState.selectAllChildren !== 'boolean') {
                this.error(244);
                throw new Error();
            }
            if ('toggledNodes' in normalisedState) {
                if (!Array.isArray(normalisedState.toggledNodes)) {
                    this.error(245);
                    throw new Error();
                }
                const allHaveIds = normalisedState.toggledNodes.every(
                    (innerState) =>
                        typeof innerState === 'object' &&
                        'nodeId' in innerState &&
                        typeof innerState.nodeId === 'string'
                );
                if (!allHaveIds) {
                    this.error(246);
                    throw new Error();
                }
            }
            const isThisNodeSelected = normalisedState.selectAllChildren ?? !parentSelected;
            const convertedChildren = normalisedState.toggledNodes?.map<[string, SelectionState]>((innerState) => [
                innerState.nodeId!,
                recursivelyDeserializeState(innerState, isThisNodeSelected),
            ]);
            const doesRedundantStateExist = convertedChildren?.some(
                ([, innerState]) =>
                    isThisNodeSelected === innerState.selectAllChildren && innerState.toggledNodes.size === 0
            );
            if (doesRedundantStateExist) {
                this.error(247);
                throw new Error();
            }
            return {
                selectAllChildren: isThisNodeSelected,
                toggledNodes: new Map(convertedChildren),
            };
        };

        try {
            // the root's entry is not a child, so it is taken out before the tree is read
            const toggled = state.toggledNodes;
            const rootSelected = Array.isArray(toggled) && toggled.some((entry) => entry?.nodeId === ROOT_NODE_ID);
            const treeState = rootSelected
                ? { ...state, toggledNodes: toggled!.filter((entry) => entry?.nodeId !== ROOT_NODE_ID) }
                : state;

            this.selectedState = recursivelyDeserializeState(treeState, !!treeState.selectAllChildren);
            this.rootSelected = rootSelected;
        } catch {
            // do nothing - error already logged
        }
    }

    public deleteSelectionStateFromParent(removedNodeIds: string[], parentNode: RowNode): boolean {
        let parentState: SelectionState | undefined = this.selectedState;
        if (parentState.toggledNodes.size === 0) {
            return false;
        }
        const route = this.getRouteToNode(parentNode);
        for (let i = 0, len = route.length; parentState && i < len; ++i) {
            parentState = parentState.toggledNodes.get(route[i].id!);
        }

        // parent has no explicit state, nothing to remove
        if (!parentState) {
            return false;
        }

        let anyStateChanged = false;
        for (const id of removedNodeIds) {
            if (parentState?.toggledNodes.delete(id)) {
                anyStateChanged = true;
            }
        }

        if (anyStateChanged) {
            this.removeRedundantState();
        }
        return anyStateChanged;
    }

    public setNodesSelected({ nodes, newValue, clearSelection, source }: ISetNodesSelectedParams): number {
        if (nodes.length === 0) {
            return 0;
        }

        const onlyThisNode = clearSelection && newValue;
        if (!_isMultiRowSelection(this.gos) || onlyThisNode) {
            if (nodes.length > 1) {
                this.error(130);
                return 0;
            }
            const node = nodes[0].primaryRow;
            // the resolved row is what selection acts on, so a request it cannot take is dropped, not cleared
            if (node.id === undefined || (newValue && !node.selectable)) {
                return 0;
            }
            this.deselectAllRowNodes();
        }

        let updatedCount = 0;
        for (const rowNode of nodes) {
            const node = rowNode.primaryRow;
            if (node.level === -1) {
                // the root has no route of its own, so selecting it means the whole tree
                const wasSelected = this.rootSelected;
                this.selectedState = { selectAllChildren: newValue, toggledNodes: new Map() };
                this.rootSelected = newValue;
                if (newValue !== wasSelected) {
                    updatedCount++;
                }
            } else if (node.id !== undefined) {
                // the route is walked once and read either side of the mutation, not rebuilt three times
                const route = this.getRouteToNode(node);
                const state = this.selectedState;
                const wasSelected = this.isNodePathSelected(route, state);
                this.recursivelySelectNode(route, state, newValue);
                if (this.isNodePathSelected(route, state) !== wasSelected) {
                    updatedCount++;
                }
            }
        }

        this.removeRedundantState();
        // the anchor is stored by row id, which a row still loading lacks,
        // and it must be a displayed row, which the root never is
        const anchor = nodes.length === 1 && source === 'api' ? nodes[0].primaryRow : undefined;
        if (anchor && anchor.id !== undefined && anchor.level !== -1) {
            this.selectionCtx.setRoot(anchor);
        }
        return updatedCount;
    }

    public isNodeSelected(node: RowNode): boolean | undefined {
        if (node.level === -1) {
            // the root's selection is its own, not derived from its descendants, as client-side
            return this.rootSelected;
        }
        const path = this.getRouteToNode(node);
        return this.isNodePathSelected(path, this.selectedState);
    }

    private isNodePathSelected([nextNode, ...nodes]: RowNode[], state: SelectionState): boolean | undefined {
        if (nodes.length === 0) {
            const isToggled = state.toggledNodes.has(nextNode.id!);
            if (nextNode.hasChildren()) {
                const groupState = state.toggledNodes.get(nextNode.id!);
                if (groupState?.toggledNodes.size) {
                    return undefined;
                }
            }
            return state.selectAllChildren ? !isToggled : isToggled;
        }

        // if there's a deeper level, check recursively
        if (state.toggledNodes.has(nextNode.id!)) {
            const nextState = state.toggledNodes.get(nextNode.id!);
            if (nextState) {
                return this.isNodePathSelected(nodes, nextState);
            }
        }

        // no deeper custom state, respect the closest default
        return state.selectAllChildren;
    }

    private getRouteToNode(node: RowNode) {
        const pathToNode = [];
        let tempNode = node;
        while (tempNode.parent) {
            pathToNode.push(tempNode);
            tempNode = tempNode.parent;
        }
        return pathToNode.reverse();
    }

    private removeRedundantState() {
        if (this.filterManager?.isAnyFilterPresent()) {
            return;
        }

        const forEachNodeStateDepthFirst = (
            state = this.selectedState,
            thisKey?: string,
            parentState?: SelectionState
        ) => {
            // clean up lowest level state first in order to calculate this levels state
            // from updated child state
            state.toggledNodes.forEach((value, key) => {
                forEachNodeStateDepthFirst(value, key, state);
            });

            if (thisKey) {
                const thisRow = this.rowModel.getRowNode(thisKey);
                const thisRowStore = thisRow?.childStore as LazyStore | undefined;
                const isStoreSizeKnown = thisRowStore?.isLastRowIndexKnown();
                if (isStoreSizeKnown) {
                    // have to check greater than, as we may have stale state still, if so all visible rows may not be
                    // toggled
                    const possibleAllNodesToggled = state.toggledNodes.size >= thisRowStore!.getChildRowCount();
                    if (possibleAllNodesToggled) {
                        // more complex checks nested for performance
                        for (const childState of state.toggledNodes.entries()) {
                            const [key, value] = childState;
                            // if any child has toggled rows, then this row is indeterminate
                            // and the state is relevant.
                            if (value.toggledNodes.size > 0) {
                                return;
                            }

                            const rowDoesNotExist = !this.rowModel.getRowNode(key);
                            if (rowDoesNotExist) {
                                // if row doesn't exist, it's not toggled.
                                return;
                            }
                        }

                        // no indeterminate rows, and all rows are toggled, flip this row state
                        // and clear child states.
                        state.selectAllChildren = !state.selectAllChildren;
                        state.toggledNodes.clear();
                    }
                }
            }

            // if this has no toggled rows, and is identical to parent state, it's redundant and can be removed.
            const hasNoToggledRows = state.toggledNodes.size === 0;
            const isIdenticalToParent = parentState?.selectAllChildren === state.selectAllChildren;
            if (hasNoToggledRows && isIdenticalToParent) {
                parentState?.toggledNodes.delete(thisKey!);
            }
        };
        forEachNodeStateDepthFirst();
    }

    private recursivelySelectNode([nextNode, ...nodes]: RowNode[], selectedState: SelectionState, newValue: boolean) {
        if (!nextNode) {
            return;
        }

        // if this is the last node, hard add/remove based on its selectAllChildren state
        const isLastNode = !nodes.length;
        if (isLastNode) {
            // a node isRowSelectable rejects keeps no state of its own, except a group's deselection, which deselects its rows
            const isNodeKept = nextNode.selectable || (!newValue && nextNode.hasChildren());
            const doesNodeConform = selectedState.selectAllChildren === newValue;
            if (doesNodeConform || !isNodeKept) {
                selectedState.toggledNodes.delete(nextNode.id!);
                return;
            }
            const newState: SelectionState = {
                selectAllChildren: newValue,
                toggledNodes: new Map(),
            };
            selectedState.toggledNodes.set(nextNode.id!, newState);
            return;
        }

        const doesStateAlreadyExist = selectedState.toggledNodes.has(nextNode.id!);
        const childState: SelectionState = selectedState.toggledNodes.get(nextNode.id!) ?? {
            selectAllChildren: selectedState.selectAllChildren,
            toggledNodes: new Map(),
        };

        if (!doesStateAlreadyExist) {
            selectedState.toggledNodes.set(nextNode.id!, childState);
        }

        this.recursivelySelectNode(nodes, childState, newValue);

        // cleans out groups which have no toggled nodes and an equivalent default to its parent
        if (selectedState.selectAllChildren === childState.selectAllChildren && childState.toggledNodes.size === 0) {
            selectedState.toggledNodes.delete(nextNode.id!);
        }
    }

    public getSelectedNodes(nullWhenSelectAll = false): RowNode<any>[] | null {
        this.warn(202);
        if (this.selectedState.selectAllChildren && nullWhenSelectAll) {
            return null;
        }

        const selectedNodes: RowNode[] = [];
        this.rowModel.forEachNode((node) => {
            if (node.isSelected()) {
                selectedNodes.push(node);
            }
        });
        return selectedNodes;
    }

    public processNewRow(): void {
        // This is used for updating outdated node refs, as this model entirely uses ids it's irrelevant
    }

    public getSelectedRows(): any[] {
        const selectedNodes = this.getSelectedNodes() ?? [];
        return selectedNodes.map((node) => node.data).filter((data) => data != null);
    }

    public getSelectionCount(): number {
        return -1;
    }

    public isSoleSelection(node: RowNode): boolean {
        if (this.rootSelected || node.level === -1) {
            return false;
        }

        let state = this.selectedState;
        const route = this.getRouteToNode(node);
        for (let i = 0; i < route.length; i++) {
            // store counts are post-filter while the selection is not, so this only holds unfiltered
            if (state.selectAllChildren) {
                return (
                    !this.filterManager?.isAnyFilterPresent() &&
                    state.toggledNodes.size === 0 &&
                    route.slice(i).every((step) => this.isOnlyChild(step))
                );
            }
            if (state.toggledNodes.size !== 1) {
                return false;
            }
            const nextState = state.toggledNodes.get(route[i].id!);
            if (!nextState) {
                return false;
            }
            state = nextState;
        }

        // a selected row is written as `selectAllChildren` with no toggles; anything below is partial
        return state.selectAllChildren && state.toggledNodes.size === 0;
    }

    /** Whether `node` is the only row its parent can hold, so selecting it selects the parent whole. */
    private isOnlyChild(node: RowNode): boolean {
        const store = node.parent?.childStore as LazyStore | undefined;
        return !!store?.isLastRowIndexKnown() && store.getChildRowCount() === 1;
    }

    public isEmpty(): boolean {
        return !this.selectedState.selectAllChildren && !this.selectedState.toggledNodes?.size && !this.rootSelected;
    }

    public selectAllRowNodes(): boolean {
        return this.reset(true);
    }

    public deselectAllRowNodes(): boolean {
        return this.reset(false);
    }

    private reset(selectAllChildren: boolean): boolean {
        const state = this.selectedState;
        const changed =
            this.rootSelected || state.selectAllChildren !== selectAllChildren || state.toggledNodes.size > 0;
        this.selectedState = { selectAllChildren, toggledNodes: new Map() };
        this.rootSelected = false;
        return changed;
    }

    public getSelectAllState(): boolean | null {
        const { selectAllChildren, toggledNodes } = this.selectedState;
        if (toggledNodes.size > 0) {
            return null;
        }
        return selectAllChildren;
    }
}
