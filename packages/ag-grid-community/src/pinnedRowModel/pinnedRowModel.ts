import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { AgColumn } from '../entities/agColumn';
import type { RowNode } from '../entities/rowNode';
import { _getGrandTotalRow } from '../gridOptionsUtils';
import type { RowPinningState } from '../interfaces/gridState';
import type { IPinnedRowModel } from '../interfaces/iPinnedRowModel';
import type { RowPinnedType } from '../interfaces/iRowNode';
import type { GridOptionReactions, ReactionSlot } from '../reactions';
import { ManualPinnedRowModel } from './manualPinnedRowModel';
import type { PinnedRowOptionReactions } from './staticPinnedRowModel';
import { PINNED_ROW_OPTION_REACTIONS, StaticPinnedRowModel } from './staticPinnedRowModel';

/** Told before the rows refresh: the model, the grand total, and `isRowPinned` owed until the rows refreshed. */
const PINNED_ROW_MODEL_OPTION_REACTIONS = {
    model: ['enableRowPinning'],
    grandTotal: ['grandTotalRow'],
    isRowPinned: ['isRowPinned'],
} satisfies GridOptionReactions;

export class PinnedRowModel extends BeanStub implements NamedBean, IPinnedRowModel {
    beanName = 'pinnedRowModel' as const;

    public optionReactions: ReactionSlot<PinnedRowOptionReactions>;
    public modelOptionReactions: ReactionSlot<typeof PINNED_ROW_MODEL_OPTION_REACTIONS>;

    private inner: IPinnedRowModel & BeanStub;
    /** The grand total row the row model shows, set by it on every refresh; `undefined` when none. */
    public grandTotalNode: RowNode | undefined;
    /** The rows whose pin changed since the last `pinnedRowsChanged`, which is owed while this is not `null`. */
    private owedSources: Set<RowNode> | null = null;
    /** The rows whose `rowPinned` waits for the pinned rows' draw. */
    private rowPinnedOwed: Set<RowNode> | null = null;
    /** Set by an `isRowPinned` change: the next pinned step applies it, once the call's rows refreshed. */
    private isRowPinnedOwed = false;
    /** Moves with every pin change, so a reader of the pinned rows can tell whether it read the latest. */
    public pinsVersion = 0;

    public wireBeans(beans: BeanCollection): void {
        const reactions = beans.syncSvc.reactions;
        this.optionReactions = reactions.add(PINNED_ROW_OPTION_REACTIONS, ['rows']);
        this.modelOptionReactions = reactions.add(PINNED_ROW_MODEL_OPTION_REACTIONS);
    }

    public postConstruct(): void {
        this.initialiseRowModel();
    }

    /** Owes `pinnedRowsChanged` and the `rowPinned` of `sources` to the next {@link reportPinning}. */
    public owePinning(sources: RowNode[]): void {
        ++this.pinsVersion;
        this.owedSources ??= new Set();
        const owed = this.owedSources;
        for (let i = 0, len = sources.length; i < len; ++i) {
            owed.add(sources[i]);
        }
    }

    /** Applies an owed `isRowPinned`, then raises the owed pins: the end of every path that pins or unpins. */
    public reportPinning(): void {
        if (this.isRowPinnedOwed) {
            this.isRowPinnedOwed = false;
            this.inner.applyIsRowPinned?.();
        }
        this.raisePinning();
    }

    /** Raises the owed `pinnedRowsChanged`; the pinned rows' draw it owes raises their `rowPinned`. */
    public raisePinning(): void {
        const owed = this.owedSources;
        if (owed === null) {
            return;
        }
        this.owedSources = null;
        const drawn = this.rowPinnedOwed;
        if (drawn === null) {
            this.rowPinnedOwed = owed;
        } else {
            for (const source of owed) {
                drawn.add(source);
            }
        }
        this.reportHeights();
        this.beans.rowSpanSvc?.onRowsChanged(false, true);
        this.eventSvc.dispatchEvent({ type: 'pinnedRowsChanged' });
        this.beans.rowRenderer.owePinnedDraw();
    }

    /** Called once the owed pinned rows are drawn. */
    public raiseOwedRowPinned(): void {
        const owed = this.rowPinnedOwed;
        if (owed === null) {
            return;
        }
        this.rowPinnedOwed = null;
        this.beans.findSvc?.onPinsDrawn();
        for (const source of owed) {
            source.dispatchRowEvent('rowPinned');
        }
    }

    /** Called once the first rows are drawn: `isRowPinned` pins them, reported at once. */
    public applyIsRowPinned(): void {
        this.isRowPinnedOwed = true;
        this.reportPinning();
    }

    /** Called by the client-side row model's update for each row whose data it changed. */
    public onRowDataChanged(node: RowNode): void {
        this.inner.onRowDataChanged?.(node);
    }

    /** Called as the rows refresh, before `modelUpdated`, whose listeners read the pinned rows; reported after it. */
    public onRowsRefreshed(): void {
        this.raisePinning();
        this.inner.refreshAfterRows?.();
    }

    /** Called once the column model raised `columnRowGroupChanged`: the pinned group rows go, reported at once. */
    public onRowGroupsChanged(): void {
        this.inner.unpinGroupRows?.();
        this.raisePinning();
    }

    /** Called before the rows refresh, which pins the grand total again. */
    public applyModelOptions(): void {
        const fired = this.modelOptionReactions.take();
        if (fired.isRowPinned) {
            this.isRowPinnedOwed = true;
        }
        if (!fired.model && !fired.grandTotal) {
            return;
        }
        if (this.initialiseRowModel()) {
            this.optionReactions.take(); // the new model read the call's pinned row data as it started
            this.beans.rowRenderer.owePinnedDraw();
        } else if (fired.grandTotal) {
            this.inner.resetGrandTotalPin?.(); // the user pinned it for the previous position
        }
    }

    public applyOptions(): void {
        const fired = this.optionReactions.take();
        const inner = this.inner;
        const heightsReset = fired.rowHeight;
        if (heightsReset) {
            // before the data, so the rows it adds are measured once
            inner.estimateRowHeights?.();
        }
        const rowsChanged = !!inner.applyFired?.(fired);
        if (heightsReset) {
            inner.ensureRowHeightsValid();
        }
        this.reportHeights();
        if (!rowsChanged) {
            return;
        }
        this.beans.rowSpanSvc?.onRowsChanged(false, true);
        this.eventSvc.dispatchEvent({ type: 'pinnedRowDataChanged' });
        this.beans.rowRenderer.owePinnedDraw();
    }

    public reset(): void {
        this.inner.reset?.();
    }

    /** Returns whether it created a model, which starts with the grand total pinned where `grandTotalRow` says. */
    private initialiseRowModel(): boolean {
        const gos = this.gos;
        const grandTotalRow = _getGrandTotalRow(gos);
        const isGrandTotalRowPinned = grandTotalRow === 'pinnedBottom' || grandTotalRow === 'pinnedTop';
        const useManualPinnedRowModel = !!gos.get('enableRowPinning') || isGrandTotalRowPinned;
        const inner = this.inner;
        const shouldDestroy = useManualPinnedRowModel
            ? inner instanceof StaticPinnedRowModel
            : inner instanceof ManualPinnedRowModel;
        if (inner && shouldDestroy) {
            inner.unpinAll?.(); // reported, as the rows it held leave the pinned sections
            this.destroyBean(inner);
        }
        if (shouldDestroy || !inner) {
            const created: IPinnedRowModel & BeanStub = this.createManagedBean(
                useManualPinnedRowModel ? new ManualPinnedRowModel() : new StaticPinnedRowModel()
            );
            this.inner = created;
            created.resetGrandTotalPin?.();
            return true;
        }
        return false;
    }

    public isEmpty(container: NonNullable<RowPinnedType>): boolean {
        return this.inner.isEmpty(container);
    }

    public isManual(): boolean {
        return this.inner.isManual();
    }

    public isRowsToRender(container: NonNullable<RowPinnedType>): boolean {
        return this.inner.isRowsToRender(container);
    }

    public pinRow(node: RowNode<any>, container: RowPinnedType, column?: AgColumn | null): void {
        this.inner.pinRow?.(node, container, column);
    }

    /**
     * Works out the manually pinned rows' heights again, the grand total's included; the rows of `pinnedTopRowData`
     * and `pinnedBottomRowData` keep theirs.
     */
    public resetRowHeights(): void {
        const inner = this.inner;
        if (inner.isManual()) {
            inner.estimateRowHeights?.();
            this.ensureRowHeightsValid();
        }
    }

    public ensureRowHeightsValid(): boolean {
        const inner = this.inner;
        const changed = inner.ensureRowHeightsValid();
        // a measured last row growing moves no row top, so the body compares the manual model's totals on every pass
        if (changed || inner.isManual()) {
            this.reportHeights();
        }
        return changed;
    }

    /** The grid body lays out the pinned sections again when their total heights changed. */
    private reportHeights(): void {
        this.beans.ctrlsSvc.get('gridBodyCtrl')?.onPinnedHeightsChanged();
    }

    public getPinnedRowById(id: string, container: NonNullable<RowPinnedType>): RowNode<any> | undefined {
        return this.inner.getPinnedRowById(id, container);
    }

    public getPinnedTopTotalHeight(): number {
        return this.inner.getPinnedTopTotalHeight();
    }

    public getPinnedBottomTotalHeight(): number {
        return this.inner.getPinnedBottomTotalHeight();
    }

    public getPinnedTopRowCount(): number {
        return this.inner.getPinnedTopRowCount();
    }

    public getPinnedBottomRowCount(): number {
        return this.inner.getPinnedBottomRowCount();
    }

    public getPinnedTopRow(index: number): RowNode | undefined {
        return this.inner.getPinnedTopRow(index);
    }

    public getPinnedBottomRow(index: number): RowNode | undefined {
        return this.inner.getPinnedBottomRow(index);
    }

    public forEachPinnedRow(
        container: NonNullable<RowPinnedType>,
        callback: (node: RowNode, index: number) => void
    ): void {
        return this.inner.forEachPinnedRow(container, callback);
    }

    public getPinnedState(): RowPinningState {
        return this.inner.getPinnedState?.() ?? { top: [], bottom: [] };
    }

    /** The state's pins are reported at once: it is set once its rows refreshed. */
    public setPinnedState(state: RowPinningState): void {
        this.inner.setPinnedState?.(state);
        this.reportPinning();
    }

    public getUserGrandTotalPinned(): RowPinnedType {
        return this.inner.getUserGrandTotalPinned?.();
    }

    public setGrandTotalNode(node: RowNode | undefined): void {
        this.grandTotalNode = node;
    }
}
