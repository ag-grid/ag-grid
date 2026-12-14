import type { NamedBean } from '../../context/bean';
import { BeanStub } from '../../context/beanStub';
import type { RowNode } from '../../entities/rowNode';
import type { CellPosition } from '../../interfaces/iCellPosition';
import type { VerticalSection } from '../../interfaces/iGridSection';
import type { RowPinnedType } from '../../interfaces/iRowNode';
import type { CellCtrl } from '../cell/cellCtrl';
import type { RowCtrl } from '../row/rowCtrl';
import { SpannedRowCtrl } from './spannedRowCtrl';

type SpannedRowContainerType = VerticalSection | 'center';
export class SpannedRowRenderer extends BeanStub<'spannedRowsUpdated'> implements NamedBean {
    beanName = 'spannedRowRenderer' as const;

    private topCtrls = new Map<RowNode, SpannedRowCtrl>();
    private bottomCtrls = new Map<RowNode, SpannedRowCtrl>();
    private centerCtrls = new Map<RowNode, SpannedRowCtrl>();

    public createAllCtrls(): void {
        // no span is built while cell spanning is off
        if (!this.beans.rowSpanSvc?.active) {
            return;
        }
        this.createCtrls('top', false);
        this.createCtrls('bottom', false);
        this.createCtrls('center', false);
    }

    /** Updates the spanned rows to the spans; `resizeKept` when no draw follows to size the kept ones. */
    public createCtrls(ctrlsKey: SpannedRowContainerType, resizeKept: boolean): void {
        const { rowSpanSvc } = this.beans;

        const previousCtrls = this.getCtrlsMap(ctrlsKey);

        // all currently rendered row ctrls which may have spanned cells
        const rowCtrls = this.getAllRelevantRowControls(ctrlsKey);

        const newRowCtrls = new Map<RowNode, SpannedRowCtrl>();

        let hasNewSpans = false;
        // the shown ctrls are replaced only once all are built, so a throw leaves them shown and destroys the new ones
        try {
            for (const ctrl of rowCtrls) {
                // skip cells that are animating out.
                if (!ctrl.isAlive()) {
                    continue;
                }
                rowSpanSvc?.forEachSpannedColumn(ctrl.rowNode, (col, cellSpan) => {
                    // if spanned row ctrl already exists
                    if (newRowCtrls.has(cellSpan.firstNode)) {
                        return;
                    }

                    const existingCtrl = previousCtrls.get(cellSpan.firstNode);
                    if (existingCtrl) {
                        newRowCtrls.set(cellSpan.firstNode, existingCtrl);
                        if (resizeKept) {
                            existingCtrl.resizeSpans(true);
                        }
                        return;
                    }

                    hasNewSpans = true;
                    const newCtrl = new SpannedRowCtrl(cellSpan.firstNode, this.beans, false, false, false);
                    newRowCtrls.set(cellSpan.firstNode, newCtrl);
                });
            }
        } catch (e) {
            destroyCtrlsNotIn(newRowCtrls, previousCtrls);
            throw e;
        }

        // set even if no change, so the spans keep the order of the rows
        this.setCtrlsMap(ctrlsKey, newRowCtrls);

        // if no new cells, and size is equal can assume no removals either.
        const sameCount = newRowCtrls.size === previousCtrls.size;
        if (!hasNewSpans && sameCount) {
            return;
        }

        destroyCtrlsNotIn(previousCtrls, newRowCtrls);

        this.dispatchLocalEvent({
            type: `spannedRowsUpdated`,
            ctrlsKey,
        });
    }

    // cannot use getAllRowCtrls as it returns this services row ctrls.
    private getAllRelevantRowControls(ctrlsKey: SpannedRowContainerType): RowCtrl[] {
        const { rowRenderer } = this.beans;
        switch (ctrlsKey) {
            case 'top':
                return rowRenderer.topRowCtrls;
            case 'bottom':
                return rowRenderer.bottomRowCtrls;
            case 'center':
                return rowRenderer.allRowCtrls;
        }
    }

    public getCellByPosition(cellPosition: CellPosition): CellCtrl | undefined {
        const { rowSpanSvc } = this.beans;
        const cellSpan = rowSpanSvc?.getCellSpanByPosition(cellPosition);
        if (!cellSpan) {
            return undefined;
        }

        const ctrl = this.getCtrlsMap(cellPosition.rowPinned).get(cellSpan.firstNode);

        if (!ctrl) {
            return undefined;
        }

        return ctrl.getOwnCellCtrl(cellSpan.col);
    }

    /** Refreshes the rows rendering the spans `node` starts, which the row renderer does not hold. */
    public refreshRowsOf(node: RowNode): void {
        this.topCtrls.get(node)?.refreshRow();
        this.bottomCtrls.get(node)?.refreshRow();
        this.centerCtrls.get(node)?.refreshRow();
    }

    /** Sizes the spanned cells of the pinned sections in the rows made up to `rowsMade`. */
    public resizePinnedSpans(rowsMade = Infinity): void {
        resizeSpansOf(this.topCtrls, rowsMade);
        resizeSpansOf(this.bottomCtrls, rowsMade);
    }

    /** Sizes the spanned cells of the body in the rows made up to `rowsMade`. */
    public resizeBodySpans(rowsMade = Infinity): void {
        resizeSpansOf(this.centerCtrls, rowsMade);
    }

    public getCtrls(container: SpannedRowContainerType): RowCtrl[] {
        return [...this.getCtrlsMap(container).values()];
    }

    public pushAllCtrls(res: RowCtrl[]): void {
        for (const ctrl of this.topCtrls.values()) {
            res.push(ctrl);
        }
        for (const ctrl of this.bottomCtrls.values()) {
            res.push(ctrl);
        }
        for (const ctrl of this.centerCtrls.values()) {
            res.push(ctrl);
        }
    }

    private destroyRowCtrls(container: SpannedRowContainerType): void {
        for (const ctrl of this.getCtrlsMap(container).values()) {
            ctrl.destroyFirstPass(true);
            ctrl.destroySecondPass();
        }
        this.setCtrlsMap(container, new Map());
    }

    private getCtrlsMap(container: RowPinnedType | 'center'): Map<RowNode, SpannedRowCtrl> {
        switch (container) {
            case 'top':
                return this.topCtrls;
            case 'bottom':
                return this.bottomCtrls;
            default:
                return this.centerCtrls;
        }
    }
    private setCtrlsMap(container: RowPinnedType | 'center', map: Map<RowNode, SpannedRowCtrl>): void {
        switch (container) {
            case 'top':
                this.topCtrls = map;
                break;
            case 'bottom':
                this.bottomCtrls = map;
                break;
            default:
                this.centerCtrls = map;
                break;
        }
    }

    public override destroy(): void {
        super.destroy();
        this.destroyRowCtrls('top');
        this.destroyRowCtrls('bottom');
        this.destroyRowCtrls('center');
    }
}

function resizeSpansOf(ctrls: Map<RowNode, SpannedRowCtrl>, rowsMade: number): void {
    for (const ctrl of ctrls.values()) {
        if (ctrl.madeAt > rowsMade) {
            continue;
        }
        ctrl.resizeSpans(false);
    }
}

function destroyCtrlsNotIn(ctrls: Map<RowNode, SpannedRowCtrl>, kept: Map<RowNode, SpannedRowCtrl>): void {
    for (const ctrl of ctrls.values()) {
        if (kept.get(ctrl.rowNode) === ctrl) {
            continue;
        }
        ctrl.destroyFirstPass(true);
        ctrl.destroySecondPass();
    }
}
