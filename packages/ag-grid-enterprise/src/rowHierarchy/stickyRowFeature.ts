import { _last } from 'ag-stack';
import type { VerticalSection } from 'ag-stack';

import type { GridBodyCtrl, IStickyRowFeature, RowCtrl, RowNode } from 'ag-grid-community';
import { BeanStub, _getRowHeightForNode, _isClientSideRowModel, _isGroupRowsSticky } from 'ag-grid-community';

export class StickyRowFeature extends BeanStub implements IStickyRowFeature {
    public stickyTopRowCtrls: RowCtrl[] = [];
    public stickyBottomRowCtrls: RowCtrl[] = [];
    private gridBodyCtrl: GridBodyCtrl;
    private topContainerHeight: number;
    private bottomContainerHeight: number;
    private isClientSide: boolean;

    // sticky rows pulls in extra rows from other pages which impacts row position
    public extraTopHeight = 0;
    public extraBottomHeight = 0;

    constructor(
        private readonly createRowCon: (rowNode: RowNode, animate: boolean, afterScroll: boolean) => RowCtrl,
        private readonly destroyRowCtrls: (rowCtrls: RowCtrl[]) => void
    ) {
        super();
    }

    public postConstruct(): void {
        this.isClientSide = _isClientSideRowModel(this.gos);

        this.beans.ctrlsSvc.whenReady(this, (params) => {
            this.gridBodyCtrl = params.gridBodyCtrl;
        });

        this.resetStickyContainers();
    }

    private setOffsetTop(offset: number): void {
        if (this.extraTopHeight === offset) {
            return;
        }
        this.extraTopHeight = offset;
        this.eventSvc.dispatchEvent({
            type: 'stickyTopOffsetChanged',
            offset,
        });
    }

    private setOffsetBottom(offset: number): void {
        if (this.extraBottomHeight === offset) {
            return;
        }
        this.extraBottomHeight = offset;
    }

    public resetOffsets() {
        this.setOffsetBottom(0);
        this.setOffsetTop(0);
    }

    /**
     * Get the last pixel of the group, this pixel is used to push the sticky node up out of the viewport.
     */
    private getLastPixelOfGroup(row: RowNode): number {
        // grand total row at top, nothing can push it out of sticky.
        if (row.footer && row.level === -1 && row.rowIndex === 0) {
            return Number.MAX_SAFE_INTEGER;
        }
        return this.isClientSide ? getClientSideLastPixelOfGroup(row) : getServerSideLastPixelOfGroup(row);
    }

    /**
     * Get the first pixel of the group, this pixel is used to push the sticky node down out of the viewport
     */
    private getFirstPixelOfGroup(row: RowNode): number {
        const sibling = row.footer && row.sibling;
        if (sibling) {
            return sibling.rowTop! + sibling.rowHeight! - 1;
        }

        if (row.hasChildren()) {
            return row.rowTop! - 1;
        }

        // only footer nodes stick bottom, so shouldn't reach this.
        return 0;
    }

    private updateStickyRows(container: VerticalSection): boolean {
        const isTop = container === 'top';
        let newStickyContainerHeight = 0;

        if (!this.canRowsBeSticky()) {
            return this.refreshNodesAndContainerHeight(container, new Set(), newStickyContainerHeight);
        }

        const newStickyRows = new Set<RowNode>();

        const { rowModel, rowRenderer, pinnedRowModel, pageBounds, rowContainerHeight } = this.beans;
        const { pageFirstPixel, pageLastPixel } = pageBounds.getCurrentPagePixelRange();

        const pixelAtContainerBoundary = isTop
            ? rowRenderer.firstVisibleVPixel - this.extraTopHeight
            : rowRenderer.lastVisibleVPixel - this.extraTopHeight;

        // sticky rows overlay the viewport instead of consuming layout space, so each sticky
        // section is capped to a share of the viewport; rows that don't fit (e.g. autoHeight
        // rows taller than the grid) scroll normally instead of covering rows and header.
        // a non-positive viewport height means the grid is hidden or not laid out yet, so
        // no meaningful cap can be derived from it - skip capping rather than evict everything
        const visibleViewportHeight = rowRenderer.lastVisibleVPixel - rowRenderer.firstVisibleVPixel;
        const maxStickyHeight =
            visibleViewportHeight > 0
                ? visibleViewportHeight * this.gos.get('stickyRowsMaxViewportRatio')
                : Number.MAX_SAFE_INTEGER;

        const divStretchOffset = rowContainerHeight.divStretchOffset ?? 0;
        const pageFirstPixelWithOffset = pageFirstPixel + divStretchOffset;
        const pageLastPixelWithOffset = pageLastPixel + divStretchOffset;

        const addStickyRow = (stickyRow: RowNode) => {
            newStickyRows.add(stickyRow);

            if (isTop) {
                // get the pixel which stops this node being sticky.
                const lastChildBottom = this.getLastPixelOfGroup(stickyRow);
                const stickRowBottom = pixelAtContainerBoundary + newStickyContainerHeight + stickyRow.rowHeight!;
                if (lastChildBottom < stickRowBottom) {
                    stickyRow.stickyRowTop = newStickyContainerHeight + (lastChildBottom - stickRowBottom);
                } else {
                    stickyRow.stickyRowTop = newStickyContainerHeight;
                }
            } else {
                // get the pixel which stops this node being sticky.
                const lastChildBottom = this.getFirstPixelOfGroup(stickyRow);
                const stickRowTop = pixelAtContainerBoundary - (newStickyContainerHeight + stickyRow.rowHeight!);
                if (lastChildBottom > stickRowTop) {
                    stickyRow.stickyRowTop = newStickyContainerHeight - (lastChildBottom - stickRowTop);
                } else {
                    stickyRow.stickyRowTop = newStickyContainerHeight;
                }
            }

            // have to recalculate height after each row has been added, to allow
            // calculating the next sticky row
            newStickyContainerHeight = 0;
            newStickyRows.forEach((rowNode) => {
                const thisRowLastPx = rowNode.stickyRowTop + rowNode.rowHeight!;
                if (newStickyContainerHeight < thisRowLastPx) {
                    newStickyContainerHeight = thisRowLastPx;
                }
            });
        };

        const suppressFootersSticky = this.areFooterRowsStickySuppressed();
        const suppressGroupsSticky = this.gos.get('suppressGroupRowsSticky');
        let stickyBoundaryPixel = pixelAtContainerBoundary;
        const isRowSticky = (row: RowNode) => {
            if (!row.displayed) {
                return false;
            }

            if (row.rowHeight! > maxStickyHeight) {
                return false;
            }

            if (row.footer) {
                if (suppressFootersSticky === true) {
                    return false;
                }
                if (suppressFootersSticky === 'grand' && row.level === -1) {
                    return false;
                }
                if (suppressFootersSticky === 'group' && row.level > -1) {
                    return false;
                }
                if (row.level > -1) {
                    const siblingIndex = row.sibling?.rowIndex;
                    const rowIndex = row.rowIndex;
                    const isFooterFirstRowInGroup =
                        siblingIndex != null && rowIndex != null ? siblingIndex + 1 === rowIndex : false;
                    if (container === 'bottom' && isFooterFirstRowInGroup) {
                        return false;
                    }
                    if (container === 'top' && !isFooterFirstRowInGroup) {
                        return false;
                    }
                }
                if (row.level === -1 && pinnedRowModel?.getUserGrandTotalPinned()) {
                    return false;
                }
                if (container === 'bottom') {
                    if (row.level === -1) {
                        // Grand total footer should behave like a bottom-pinned footer in UI terms:
                        // always eligible to stick when configured as non-pinned bottom total.
                        const alreadySticking = newStickyRows.has(row);
                        return !alreadySticking;
                    } else {
                        const sibling = row.sibling;
                        const siblingIndex = sibling?.rowIndex;
                        if (!sibling || siblingIndex == null) {
                            return false;
                        }

                        const siblingBounds = rowModel.getRowBounds(siblingIndex);
                        const siblingTop = siblingBounds?.rowTop ?? sibling.rowTop;
                        const siblingHeight = siblingBounds?.rowHeight ?? sibling.rowHeight;
                        if (siblingTop == null || siblingHeight == null) {
                            return false;
                        }

                        const siblingBottomPixel = siblingTop + siblingHeight - 1;
                        // Keep the footer below its sibling row while that row is still entering.
                        if (siblingBottomPixel > stickyBoundaryPixel) {
                            return false;
                        }
                    }
                }

                const alreadySticking = newStickyRows.has(row);
                return !alreadySticking;
            }

            if (row.isExpandable()) {
                if (suppressGroupsSticky) {
                    return false;
                }
                if (container === 'bottom') {
                    // Group rows should never stick to the bottom of the viewport
                    return false;
                }
                const alreadySticking = newStickyRows.has(row);
                return !alreadySticking && !!row.expanded;
            }

            return false;
        };

        // arbitrary counter to prevent infinite loop break out of the loop when the row calculation
        // changes while rows are becoming sticky (happens with auto height)
        for (let i = 0; i < 100; i++) {
            let firstPixelAfterStickyRows = pixelAtContainerBoundary + newStickyContainerHeight;
            if (!isTop) {
                firstPixelAfterStickyRows = pixelAtContainerBoundary - newStickyContainerHeight;
            }

            // clamp to the current page range so we don't treat rows outside the page
            // as visible just because sticky rows add an offset.
            if (isTop && firstPixelAfterStickyRows < pageFirstPixelWithOffset) {
                firstPixelAfterStickyRows = pageFirstPixelWithOffset;
            } else if (!isTop && firstPixelAfterStickyRows > pageLastPixelWithOffset) {
                firstPixelAfterStickyRows = pageLastPixelWithOffset;
            }
            stickyBoundaryPixel = firstPixelAfterStickyRows;
            const firstIndex = rowModel.getRowIndexAtPixel(firstPixelAfterStickyRows);
            const firstRow = rowModel.getRow(firstIndex);

            if (firstRow == null) {
                break;
            }

            const ancestors: RowNode[] = this.getStickyAncestors(firstRow);
            const firstMissingParent = ancestors.find(
                (parent) =>
                    (isTop ? parent.rowIndex! < firstIndex : parent.rowIndex! > firstIndex) && isRowSticky(parent)
            );
            if (firstMissingParent) {
                if (newStickyContainerHeight + firstMissingParent.rowHeight! > maxStickyHeight) {
                    break;
                }
                addStickyRow(firstMissingParent);
                continue;
            }

            const isFirstRowOutsideViewport = isTop
                ? firstRow.rowTop! < firstPixelAfterStickyRows
                : firstRow.rowTop! + firstRow.rowHeight! > firstPixelAfterStickyRows;
            // if first row is an open group, and partially shown, it needs
            // to be stuck
            if (isFirstRowOutsideViewport && isRowSticky(firstRow)) {
                if (newStickyContainerHeight + firstRow.rowHeight! > maxStickyHeight) {
                    break;
                }
                addStickyRow(firstRow);
                continue;
            }

            break;
        }

        if (!isTop) {
            // Because sticky bottom rows are calculated inverted, we need to invert the top position
            newStickyRows.forEach((rowNode) => {
                rowNode.stickyRowTop = newStickyContainerHeight - (rowNode.stickyRowTop + rowNode.rowHeight!);
            });
        }

        return this.refreshNodesAndContainerHeight(container, newStickyRows, newStickyContainerHeight);
    }

    private areFooterRowsStickySuppressed(): boolean | 'grand' | 'group' {
        const suppressFootersSticky = this.gos.get('suppressStickyTotalRow');
        if (suppressFootersSticky === true) {
            return true;
        }

        const suppressGroupRows = suppressFootersSticky === 'group';
        const suppressGrandRows = suppressFootersSticky === 'grand';
        if (suppressGroupRows && suppressGrandRows) {
            return true;
        }

        if (suppressGrandRows) {
            return 'grand';
        }

        if (suppressGroupRows) {
            return 'group';
        }

        return false;
    }

    private canRowsBeSticky(): boolean {
        const isStickyEnabled = _isGroupRowsSticky(this.gos);
        const suppressFootersSticky = this.areFooterRowsStickySuppressed();
        const suppressGroupsSticky = this.gos.get('suppressGroupRowsSticky');
        return isStickyEnabled && (!suppressFootersSticky || !suppressGroupsSticky);
    }

    private getStickyAncestors(rowNode: RowNode): RowNode[] {
        const ancestors: RowNode[] = [];
        let p = rowNode.footer ? rowNode.sibling : rowNode.parent;
        while (p) {
            if (p.sibling) {
                ancestors.push(p.sibling);
            }
            ancestors.push(p);
            p = p.parent!;
        }
        return ancestors.reverse();
    }

    public checkStickyRows(): boolean {
        const hasTopUpdated = this.updateStickyRows('top');
        const hasBottomUpdated = this.updateStickyRows('bottom');
        return hasTopUpdated || hasBottomUpdated;
    }

    public destroyStickyCtrls(): void {
        this.resetStickyContainers();
    }

    private resetStickyContainers(): void {
        this.refreshNodesAndContainerHeight('top', new Set(), 0);
        this.refreshNodesAndContainerHeight('bottom', new Set(), 0);
    }

    /** Replaces the node's sticky row ctrl, built before the old one is destroyed, so a throw leaves it shown. */
    public refreshStickyNode(stickRowNode: RowNode): void {
        let ctrls = this.stickyTopRowCtrls;
        let index = indexOfRowCtrl(ctrls, stickRowNode);
        const isTop = index >= 0;
        if (!isTop) {
            ctrls = this.stickyBottomRowCtrls;
            index = indexOfRowCtrl(ctrls, stickRowNode);
            // a sticky row whose ctrl is being built has none yet
            if (index < 0) {
                return;
            }
        }

        const newCtrl = this.createRowCon(stickRowNode, false, false);
        // replaced, not written into, as a React row container keeps the array it was given
        const newCtrls = ctrls.slice();
        newCtrls[index] = newCtrl;
        if (isTop) {
            this.stickyTopRowCtrls = newCtrls;
        } else {
            this.stickyBottomRowCtrls = newCtrls;
        }
        this.destroyRowCtrls([ctrls[index]]);
    }

    /**
     * Destroy old ctrls and create new ctrls where necessary.
     */
    private refreshNodesAndContainerHeight(
        container: VerticalSection,
        newStickyNodes: Set<RowNode>,
        height: number
    ): boolean {
        const isTop = container === 'top';
        const previousCtrls = isTop ? this.stickyTopRowCtrls : this.stickyBottomRowCtrls;

        // find removed ctrls and remaining ctrls
        const removedCtrls: RowCtrl[] = [];
        const remainingCtrls: RowCtrl[] = [];
        for (let i = 0; i < previousCtrls.length; i++) {
            const node = previousCtrls[i].rowNode;
            const hasBeenRemoved = !newStickyNodes.has(node);
            if (hasBeenRemoved) {
                removedCtrls.push(previousCtrls[i]);
                continue;
            }

            remainingCtrls.push(previousCtrls[i]);
        }

        // get set of existing nodes for quick lookup
        const existingNodes = new Set<RowNode>();
        for (let i = 0; i < remainingCtrls.length; i++) {
            existingNodes.add(remainingCtrls[i].rowNode);
        }

        // find the new ctrls to add; a throw leaves the sticky rows shown as they were
        const newCtrls: RowCtrl[] = [];
        try {
            for (const node of newStickyNodes) {
                if (existingNodes.has(node)) {
                    continue;
                }
                // ensure new node is set to sticky and create the new ctrl
                node.sticky = true;
                newCtrls.push(this.createRowCon(node, false, false));
            }
        } catch (e) {
            // the nodes get their sticky flag back and the ctrls built are destroyed
            for (const node of newStickyNodes) {
                node.sticky = existingNodes.has(node);
            }
            for (let i = 0, len = newCtrls.length; i < len; ++i) {
                const rowCtrl = newCtrls[i];
                rowCtrl.destroyFirstPass();
                rowCtrl.destroySecondPass();
            }
            throw e;
        }

        for (let i = 0, len = removedCtrls.length; i < len; ++i) {
            removedCtrls[i].rowNode.sticky = false;
        }

        // check if anything has changed
        let hasSomethingChanged = !!newCtrls.length || remainingCtrls.length !== previousCtrls.length;
        if (isTop) {
            if (this.topContainerHeight !== height) {
                this.topContainerHeight = height;
                this.gridBodyCtrl.setStickyTopHeight(height);
                hasSomethingChanged = true;
            }
        } else if (this.bottomContainerHeight !== height) {
            this.bottomContainerHeight = height;
            this.gridBodyCtrl.setStickyBottomHeight(height);
            hasSomethingChanged = true;
        }

        // clean up removed ctrls
        this.destroyRowCtrls(removedCtrls);

        // set up new ctrls list
        const newCtrlsList = [...remainingCtrls, ...newCtrls];
        newCtrlsList.sort((a, b) => b.rowNode.rowIndex! - a.rowNode.rowIndex!);
        if (!isTop) {
            newCtrlsList.reverse();
        }
        for (const ctrl of newCtrlsList) {
            ctrl.setRowTop(ctrl.rowNode.stickyRowTop);
        }

        const pageBounds = this.beans.pageBounds;
        let extraHeight = 0;
        if (isTop) {
            for (const node of newStickyNodes) {
                if (node.rowIndex! < pageBounds.getFirstRow()) {
                    extraHeight += node.rowHeight!;
                }
            }
            if (extraHeight > this.topContainerHeight) {
                extraHeight = this.topContainerHeight;
            }
            this.setOffsetTop(extraHeight);
        } else {
            for (const node of newStickyNodes) {
                if (node.rowIndex! > pageBounds.getLastRow()) {
                    extraHeight += node.rowHeight!;
                }
            }
            if (extraHeight > this.bottomContainerHeight) {
                extraHeight = this.bottomContainerHeight;
            }
            this.setOffsetBottom(extraHeight);
        }

        if (!hasSomethingChanged) {
            return false;
        }

        if (isTop) {
            this.stickyTopRowCtrls = newCtrlsList;
        } else {
            this.stickyBottomRowCtrls = newCtrlsList;
        }

        return true;
    }

    public ensureRowHeightsValid(): boolean {
        let anyChange = false;
        const updateRowHeight = (ctrl: RowCtrl) => {
            const rowNode = ctrl.rowNode;
            if (rowNode.rowHeightEstimated) {
                const rowHeight = _getRowHeightForNode(this.beans, rowNode);
                rowNode.setRowHeight(rowHeight.height);
                anyChange = true;
            }
        };
        this.stickyTopRowCtrls.forEach(updateRowHeight);
        this.stickyBottomRowCtrls.forEach(updateRowHeight);
        return anyChange;
    }
}

function getServerSideLastPixelOfGroup(row: RowNode): number {
    if (row.isExpandable() || row.footer) {
        if (row.master && row.detailNode) {
            return row.detailNode.rowTop! + row.detailNode.rowHeight!;
        }

        const { sibling } = row;
        const noOrContiguousSiblings = !sibling || Math.abs(sibling.rowIndex! - row.rowIndex!) === 1;
        if (noOrContiguousSiblings) {
            let storeBounds = row.childStore?.getStoreBounds();
            if (row.footer) {
                storeBounds = sibling?.childStore?.getStoreBounds();
            }
            return (storeBounds?.heightPx ?? 0) + (storeBounds?.topPx ?? 0);
        }

        if (row.footer) {
            return row.rowTop! + row.rowHeight!;
        }

        return sibling.rowTop! + sibling.rowHeight!;
    }
    // if not a group, then this row shouldn't be sticky currently.
    return Number.MAX_SAFE_INTEGER;
}

function getClientSideLastPixelOfGroup(row: RowNode): number {
    if (row.isExpandable() || row.footer) {
        // if no siblings, we search the children for the last displayed row, to get last px.
        // equally, if sibling but sibling is contiguous ('top') then sibling cannot be used
        // to find last px
        const { sibling } = row;
        const noOrContiguousSiblings = !sibling || Math.abs(sibling.rowIndex! - row.rowIndex!) === 1;
        if (noOrContiguousSiblings) {
            let lastAncestor = (row.footer && sibling) || row;
            while (lastAncestor.isExpandable() && lastAncestor.expanded) {
                if (lastAncestor.master && lastAncestor.detailNode) {
                    lastAncestor = lastAncestor.detailNode;
                } else if (lastAncestor.childrenAfterSort) {
                    // Tree Data will have `childrenAfterSort` without any nodes, but
                    // the current node will still be marked as expansible.
                    if (lastAncestor.childrenAfterSort.length === 0) {
                        break;
                    }
                    lastAncestor = _last(lastAncestor.childrenAfterSort);
                }
            }
            return lastAncestor.rowTop! + lastAncestor.rowHeight!;
        }

        // if siblings not contiguous, footer is last row and easiest way for last px
        if (row.footer) {
            return row.rowTop! + row.rowHeight!;
        }
        return sibling.rowTop! + sibling.rowHeight!;
    }
    // if not expandable, then this row shouldn't be sticky currently.
    return Number.MAX_SAFE_INTEGER;
}

function indexOfRowCtrl(rowCtrls: RowCtrl[], rowNode: RowNode): number {
    const len = rowCtrls.length;
    let i = 0;
    while (i < len && rowCtrls[i].rowNode !== rowNode) {
        ++i;
    }
    return i < len ? i : -1;
}
