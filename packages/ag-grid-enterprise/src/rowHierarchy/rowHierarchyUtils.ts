import type {
    Bean,
    ChangedPath,
    GridOptionsService,
    NestedDataGetter,
    RowNode,
    _FiredReactions,
    _GroupingResult,
    _RefreshModelParams,
} from 'ag-grid-community';

import type { GroupStageOptionReactions } from './groupStage';

export interface IRowGroupingStrategy<TData = any> extends Bean {
    /** Getter for grid option treeDataChildrenField, only not null for tree nested data. */
    readonly nestedDataGetter?: NestedDataGetter<TData> | null;

    /** Map of group nodes (for grouping) or filler nodes (for treeData) by their id. Used by ClientSideRowModel. */
    readonly nonLeafsById: ReadonlyMap<string, RowNode<TData>> | null;

    /** Follows the group stage's reactions fired, `null` for all. */
    onPropChange?(fired: _FiredReactions<GroupStageOptionReactions> | null): void;

    onShowRowGroupColsSetChanged(): void;

    /** Groups the rows. */
    execute(
        rootNode: RowNode<TData>,
        params: Readonly<_RefreshModelParams<TData>>,
        changedPath: ChangedPath | undefined
    ): _GroupingResult;

    /** Used to lazily compute and store groupData for a row node */
    loadGroupData(node: RowNode<TData>): Record<string, any> | null;

    /** Clears any cached group/filler nodes maintained by the strategy without dispatching position events. */
    clearNonLeafs(): void;

    /** Called when row group columns changes */
    invalidateGroupCols?(): void;

    /** Whether the row group columns differ from those the rows are grouped by. */
    isRegroupOwed?(): boolean;
}

/**
 * Returns if the node and all of its parents are all firstChild until ancestor node is reached
 * This is to check for [groupHideOpenParents] where we only show the expand controls for first child of a group
 *
 * @returns returns if node and all of its parents are first child until ancestor node is reached
 */
export function _isHiddenParent(node: RowNode, ancestor: RowNode, gos: GridOptionsService): boolean {
    let currentNode = node;

    const levelDiff = currentNode.level - ancestor.level;
    if (levelDiff <= 0) {
        return false;
    }

    const isHideOpenParents = gos.get('groupHideOpenParents');
    if (!isHideOpenParents) {
        return false;
    }

    for (let i = 0; i < levelDiff; i++) {
        const isFirstChild = currentNode.parent?.getFirstChild() === currentNode;
        if (!isFirstChild) {
            return false;
        }
        currentNode = currentNode.parent!;
    }
    return currentNode === ancestor;
}

/** Named as `filter` or by the `{ component }` form, which builds the filter it names. */
export const isGroupFilterDef = (filter: any): boolean =>
    (typeof filter === 'object' && filter !== null ? filter.component : filter) === 'agGroupColumnFilter';
