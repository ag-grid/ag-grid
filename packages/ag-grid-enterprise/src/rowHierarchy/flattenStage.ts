import type {
    BeanCollection,
    IClientSideRowModel,
    NamedBean,
    RowNode,
    _GridOptionReactions,
    _IRowNodeFlattenStage,
    _ReactionSlot,
} from 'ag-grid-community';
import { BeanStub, _getGrandTotalPinnedFloat } from 'ag-grid-community';

import { _createRowNodeFooter, _destroyRowNodeFooter } from '../aggregation/footerUtils';
import type { FlattenDetails } from './flattenUtils';
import {
    _getFlattenDetails,
    _isRemovedLowestSingleChildrenGroup,
    _isRemovedSingleChildrenGroup,
    _shouldRowBeRendered,
} from './flattenUtils';

const FLATTEN_STAGE_OPTION_REACTIONS = {
    refresh: [
        'alwaysShowGrandTotalRow',
        'groupHideParentOfSingleChild',
        'groupRemoveSingleChildren',
        'groupRemoveLowestSingleChildren',
        'groupTotalRow',
        'masterDetail',
    ],
} satisfies _GridOptionReactions;

export class FlattenStage extends BeanStub implements _IRowNodeFlattenStage, NamedBean {
    beanName = 'flattenStage' as const;

    public optionReactions: _ReactionSlot<typeof FLATTEN_STAGE_OPTION_REACTIONS>;

    public wireBeans(beans: BeanCollection): void {
        this.optionReactions = beans.syncSvc.reactions.add(FLATTEN_STAGE_OPTION_REACTIONS, ['rows', 'rowModel']);
    }

    public execute(): RowNode[] {
        const { beans, gos } = this;

        // even if not doing grouping, we do the mapping, as the client might
        // of passed in data that already has a grouping in it somewhere
        const result: RowNode[] = [];

        const rootNode = beans.rowModel.rootNode;
        if (!rootNode) {
            return result; // destroyed
        }

        const skipLeafNodes = beans.colModel.pivotMode;
        // pivoting without grouping shows the root, the leaf group, while it passes the filters: no grand total row
        const pivotWithoutGroups = skipLeafNodes && rootNode.leafGroup;

        let topList = rootNode.childrenAfterSort;
        if (pivotWithoutGroups) {
            topList = rootNode.aggData && topList?.length ? [rootNode] : null;
        }

        const details = _getFlattenDetails(gos);

        this.recursivelyAddToRowsToDisplay(details, topList, result, skipLeafNodes, 0);

        const grandTotalRow = details.grandTotalRow;

        const includeGrandTotalRow =
            grandTotalRow &&
            !pivotWithoutGroups &&
            (result.length > 0 ||
                (gos.get('alwaysShowGrandTotalRow') && (beans.rowModel as IClientSideRowModel).rowCountReady));

        let footerNode: RowNode | undefined;
        if (includeGrandTotalRow) {
            footerNode = _createRowNodeFooter(rootNode, beans);
            if (!_getGrandTotalPinnedFloat(grandTotalRow)) {
                this.addRowNodeToRowsToDisplay(details, footerNode, result, 0, grandTotalRow === 'top');
            }
        } else if (pivotWithoutGroups || !grandTotalRow) {
            // switched off, or replaced by the root row; an emptied grid keeps it, not displayed
            _destroyRowNodeFooter(rootNode);
        }
        beans.pinnedRowModel?.setGrandTotalNode(footerNode);

        return result;
    }

    private recursivelyAddToRowsToDisplay(
        details: FlattenDetails,
        rowsToFlatten: RowNode[] | null,
        result: RowNode[],
        skipLeafNodes: boolean,
        uiLevel: number
    ) {
        if (!rowsToFlatten?.length) {
            return;
        }

        const masterDetailSvc = this.beans.masterDetailSvc;

        for (let i = 0; i < rowsToFlatten.length; i++) {
            const rowNode = rowsToFlatten[i];

            // check all these cases, for working out if this row should be included in the final mapped list
            const isParent = rowNode.hasChildren();

            const isRemovedSingleChildrenGroup = _isRemovedSingleChildrenGroup(details, rowNode, isParent);

            const isRemovedLowestSingleChildrenGroup = _isRemovedLowestSingleChildrenGroup(details, rowNode, isParent);

            const thisRowShouldBeRendered = _shouldRowBeRendered(
                details,
                rowNode,
                isParent,
                skipLeafNodes,
                isRemovedSingleChildrenGroup,
                isRemovedLowestSingleChildrenGroup
            );

            if (thisRowShouldBeRendered) {
                this.addRowNodeToRowsToDisplay(details, rowNode, result, uiLevel);
            }

            // if we are pivoting, we never map below the leaf group
            if (skipLeafNodes && rowNode.leafGroup) {
                continue;
            }

            if (isParent) {
                const excludedParent = isRemovedSingleChildrenGroup || isRemovedLowestSingleChildrenGroup;

                // we traverse the group if it is expended, however we always traverse if the parent node
                // was removed (as the group will never be opened if it is not displayed, we show the children instead)
                if (rowNode.expanded || excludedParent) {
                    const doesRowShowFooter = details.groupTotalRow({ node: rowNode });
                    if (!doesRowShowFooter) {
                        _destroyRowNodeFooter(rowNode);
                    }

                    // if the parent was excluded, then ui level is that of the parent
                    const uiLevelForChildren = excludedParent ? uiLevel : uiLevel + 1;
                    let footerNode: RowNode | undefined;
                    if (doesRowShowFooter === 'top') {
                        footerNode = _createRowNodeFooter(rowNode, this.beans);
                        this.addRowNodeToRowsToDisplay(details, footerNode, result, uiLevelForChildren);
                    }

                    const detailNode = masterDetailSvc?.getDetail(rowNode);
                    if (detailNode) {
                        this.addRowNodeToRowsToDisplay(details, detailNode, result, uiLevel);
                    }

                    this.recursivelyAddToRowsToDisplay(
                        details,
                        rowNode.childrenAfterSort,
                        result,
                        skipLeafNodes,
                        uiLevelForChildren
                    );

                    if (doesRowShowFooter === 'bottom') {
                        footerNode = _createRowNodeFooter(rowNode, this.beans);
                        this.addRowNodeToRowsToDisplay(details, footerNode, result, uiLevelForChildren);
                    }
                }
            } else {
                const detailNode = masterDetailSvc?.getDetail(rowNode);
                if (detailNode) {
                    this.addRowNodeToRowsToDisplay(details, detailNode, result, uiLevel);
                }
            }
        }
    }

    // duplicated method, it's also in floatingRowModel
    private addRowNodeToRowsToDisplay(
        details: FlattenDetails,
        rowNode: RowNode,
        result: RowNode[],
        uiLevel: number,
        addToTop?: boolean
    ): void {
        if (addToTop) {
            result.unshift(rowNode);
        } else {
            result.push(rowNode);
        }
        rowNode.setUiLevel(details.isGroupMultiAutoColumn ? 0 : uiLevel);
    }
}
