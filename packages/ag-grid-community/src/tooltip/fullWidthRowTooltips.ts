import type { ComponentInstanceClaim } from '../components/framework/componentInstanceGuard';
import { ComponentInstanceGuard } from '../components/framework/componentInstanceGuard';
import { BeanStub } from '../context/beanStub';
import type { RowNode } from '../entities/rowNode';
import type { RowCtrl } from '../rendering/row/rowCtrl';
import { FullWidthRowTooltipSource } from './fullWidthRowTooltipSource';
import type { TooltipFeature, TooltipSource } from './tooltipFeature';

/**
 * Tooltip state for one full-width row, keyed by the element(s) the row renders into. Owned by the
 * Tooltip module so full-width rows carry no tooltip code when the module is not registered.
 */
export class FullWidthRowTooltips extends BeanStub {
    private readonly tooltipFeatures = new Map<HTMLElement, TooltipFeature>();
    private readonly rendererGuards = new Map<HTMLElement, ComponentInstanceGuard>();

    public constructor(private readonly rowCtrl: RowCtrl) {
        super();
    }

    /**
     * `adopt` claims for a freshly mounted renderer, superseding earlier ones. A refresh claims
     * provisionally: the surviving renderer's earlier params must keep working when it is kept in place.
     */
    public claimRenderer(eGui: HTMLElement, adopt: boolean): ComponentInstanceClaim {
        const { rendererGuards } = this;
        let guard = rendererGuards.get(eGui);
        if (!guard) {
            guard = new ComponentInstanceGuard();
            rendererGuards.set(eGui, guard);
        }
        return adopt ? guard.claim() : guard.provisionalClaim();
    }

    public pruneStaleElements(): void {
        const { tooltipFeatures, rendererGuards, rowCtrl } = this;
        if (tooltipFeatures.size === 0 && rendererGuards.size === 0) {
            return;
        }

        const rowComp = rowCtrl.getCurrentRowComp();
        const currentElements = new Set<HTMLElement | undefined>([
            rowCtrl.getCurrentRowElement() ?? undefined,
            rowComp?.getPinnedLeftRowElement(),
            rowComp?.getScrollingRowElement(),
            rowComp?.getPinnedRightRowElement(),
        ]);

        for (const [element, feature] of tooltipFeatures) {
            if (!currentElements.has(element)) {
                this.destroyBean(feature);
                tooltipFeatures.delete(element);
            }
        }
        for (const [element, guard] of rendererGuards) {
            if (!currentElements.has(element)) {
                guard.invalidate();
                rendererGuards.delete(element);
            }
        }
    }

    public setRendererTooltip(
        eGui: HTMLElement,
        rowNode: RowNode,
        value: string,
        shouldDisplayTooltip: (() => boolean) | undefined,
        claim: ComponentInstanceClaim
    ): void {
        if (!this.isAlive() || !claim.isCurrent()) {
            return;
        }

        const isGroupRow = this.rowCtrl.getRowType() === 'FullWidthGroup';
        if (value == null) {
            this.clearTooltip(eGui);
            if (isGroupRow) {
                this.setupGroupRowsTooltip(rowNode, eGui);
            }
            return;
        }
        const beans = this.beans;
        const source = isGroupRow
            ? beans.autoColSvc?.createGroupRowTooltipSource(eGui, rowNode, value, shouldDisplayTooltip)
            : new FullWidthRowTooltipSource(beans, eGui, rowNode, value, shouldDisplayTooltip);
        if (source) {
            this.setupTooltip(eGui, source);
        }
    }

    /** Resolves a group row's tooltip lazily from its group column, unless its renderer set one. */
    public setupGroupRowsTooltip(rowNode: RowNode, eGui: HTMLElement): void {
        const ctrl = this.tooltipFeatures.get(eGui)?.ctrl;
        // A tooltip the renderer set through `params.setTooltip` stays over the group column's.
        if (ctrl instanceof FullWidthRowTooltipSource && ctrl.rendererValue != null) {
            return;
        }
        const source = this.beans.autoColSvc?.createGroupRowTooltipSource(eGui, rowNode, undefined, undefined);
        if (source) {
            this.setupTooltip(eGui, source);
        } else {
            this.clearTooltip(eGui);
        }
    }

    private setupTooltip(eGui: HTMLElement, source: TooltipSource): void {
        const { tooltipFeatures, rowCtrl, beans } = this;
        if (!rowCtrl.getCurrentRowElement()) {
            return;
        }
        this.destroyBean(tooltipFeatures.get(eGui));
        tooltipFeatures.set(eGui, beans.tooltipSvc!.createTooltip(source));
    }

    private clearTooltip(eGui: HTMLElement): void {
        const tooltipFeatures = this.tooltipFeatures;
        this.destroyBean(tooltipFeatures.get(eGui));
        tooltipFeatures.delete(eGui);
    }

    public override destroy(): void {
        const { tooltipFeatures, rendererGuards } = this;
        for (const feature of tooltipFeatures.values()) {
            this.destroyBean(feature);
        }
        tooltipFeatures.clear();
        for (const guard of rendererGuards.values()) {
            guard.invalidate();
        }
        rendererGuards.clear();
        super.destroy();
    }
}
