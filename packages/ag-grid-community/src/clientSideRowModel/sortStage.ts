import { _reuseArrayIfEqual } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { RowNode } from '../entities/rowNode';
import type { IRowNodeSortStage } from '../interfaces/iRowNodeStage';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import type { ChangedPath } from '../utils/changedPath';
import type { ChangedRowNodes } from './changedRowNodes';
import { doDeltaSort } from './deltaSort';

const SORT_STAGE_OPTION_REACTIONS = { refresh: ['postSortRows'] } satisfies GridOptionReactions;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export const updateRowNodeAfterSort = (rowNode: RowNode): void => {
    const sibling = rowNode.sibling;
    if (sibling) {
        sibling.childrenAfterSort = rowNode.childrenAfterSort;
    }
};

export class SortStage extends BeanStub implements NamedBean, IRowNodeSortStage {
    beanName = 'sortStage' as const;

    public optionReactions: ReactionSlot<typeof SORT_STAGE_OPTION_REACTIONS>;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(SORT_STAGE_OPTION_REACTIONS, ['rows', 'rowModel']);
    }

    public execute(changedPath: ChangedPath | undefined, changedRowNodes: ChangedRowNodes | undefined): void {
        const { rowModel, sortSvc, rowNodeSorter } = this.beans;
        const rootNode = rowModel.rootNode!;
        const sortOptions = sortSvc.getSortOptions();
        const hasSortOptions = sortOptions.length > 0;
        const postSortFunc = this.gos.getCallback('postSortRows');

        // Delta sort runs only on transaction refreshes — sort/grouping changes refresh
        // without a transaction and rebuild the baseline via full sort. Disabled when
        // `postSortRows` is configured: a callback that mutates `childrenAfterSort` into
        // non-sort order corrupts `_doDeltaSort`'s merge baseline. Full sort is correct under
        // any postSortRows pattern.
        const deltaSortChangedRowNodes =
            hasSortOptions && !postSortFunc && this.gos.get('deltaSort') && changedRowNodes;

        const prevSort = rootNode.childrenAfterSort;
        const aggFilter = rootNode.childrenAfterAggFilter;
        let newChildrenAfterSort: RowNode[];
        if (hasSortOptions) {
            if (deltaSortChangedRowNodes) {
                newChildrenAfterSort = doDeltaSort(
                    rowNodeSorter,
                    rootNode,
                    deltaSortChangedRowNodes,
                    changedPath,
                    sortOptions
                );
            } else {
                newChildrenAfterSort = rowNodeSorter.doFullSortInPlace(aggFilter?.slice() ?? [], sortOptions);
            }
        } else {
            // No sort: structural filter baseline. Reuses `prevSort` by ref when contents are
            // unchanged; a `postSortRows`-reordered `prevSort` triggers a fresh slice.
            newChildrenAfterSort = _reuseArrayIfEqual(prevSort, aggFilter);
        }

        rootNode.childrenAfterSort = newChildrenAfterSort;
        updateRowNodeAfterSort(rootNode);

        postSortFunc?.({ nodes: newChildrenAfterSort });
    }
}
