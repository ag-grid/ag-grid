import type { ComponentInstanceClaim } from '../components/framework/componentInstanceGuard';
import { ComponentInstanceGuard } from '../components/framework/componentInstanceGuard';
import { BeanStub } from '../context/beanStub';
import type { RowNode } from '../entities/rowNode';
import type { RowCtrl } from '../rendering/row/rowCtrl';
import { _hasCellTooltip } from './cellTooltipOptions';
import { FullWidthRowTooltipSource } from './fullWidthRowTooltipSource';
import { GroupRowTooltipSource, _getGroupRowColDef } from './groupRowTooltipSource';
import type { TooltipFeature } from './tooltipFeature';

/**
 * Tooltip state for one full-width row, keyed by the element(s) the row renders into. Owned by the
 * Tooltip module so full-width rows carry no tooltip code when the module is not registered.
 */
export class FullWidthRowTooltips extends BeanStub {
    private readonly tooltipFeatures = new Map<HTMLElement, TooltipFeature>();
    private readonly rendererGuards = new Map<HTMLElement, ComponentInstanceGuard>();
    private readonly truncationChecks = new Map<HTMLElement, () => boolean | undefined>();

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
        if (!adopt) {
            return guard.provisionalClaim();
        }
        this.truncationChecks.delete(eGui);
        return guard.claim();
    }

    public setTruncationCheck(
        eGui: HTMLElement,
        isTruncated: () => boolean | undefined,
        claim: ComponentInstanceClaim
    ): void {
        if (this.isAlive() && claim.isCurrent()) {
            this.truncationChecks.set(eGui, isTruncated);
        }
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
                this.truncationChecks.delete(element);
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

        if (value != null) {
            this.setTooltip(eGui, rowNode, value, shouldDisplayTooltip);
        } else if (this.rowCtrl.getRowType() === 'FullWidthGroup' && this.groupColHasTooltip(rowNode)) {
            this.setTooltip(eGui, rowNode, undefined, undefined);
        } else {
            this.clearTooltip(eGui);
        }
    }

    /** Resolves a group row's tooltip lazily from its group column, unless its renderer set one. */
    public setupGroupRowsTooltip(rowNode: RowNode, eGui: HTMLElement): void {
        const feature = this.tooltipFeatures.get(eGui);
        if (feature && isRendererTooltip(feature)) {
            return;
        }
        if (this.groupColHasTooltip(rowNode)) {
            this.setTooltip(eGui, rowNode, undefined, undefined);
        } else {
            this.clearTooltip(eGui);
        }
    }

    /** Adds, drops or refreshes each rendered element's tooltip by the group column's new definition. */
    public followGroupColRedefined(rowNode: RowNode): void {
        const hasTooltip = this.groupColHasTooltip(rowNode);
        const tooltipFeatures = this.tooltipFeatures;
        for (const eGui of this.rendererGuards.keys()) {
            const feature = tooltipFeatures.get(eGui);
            if (feature && isRendererTooltip(feature)) {
                // a renderer's tooltip re-reads the definition, as a cell's does
                feature.refreshTooltip();
            } else if (hasTooltip) {
                this.setTooltip(eGui, rowNode, undefined, undefined);
            } else if (feature) {
                this.clearTooltip(eGui);
            }
        }
    }

    /** Its column's own tooltip, else in `auto` mode the truncated label, unless the column turns tooltips off. */
    private groupColHasTooltip(rowNode: RowNode): boolean {
        const gos = this.beans.gos;
        const colDef = _getGroupRowColDef(gos, rowNode);
        if (colDef && _hasCellTooltip(colDef)) {
            return true;
        }
        return colDef?.tooltip !== false && gos.get('tooltipShowMode') === 'auto';
    }

    /** A kept element's source takes the renderer's value; its refresh closes an open tooltip only if that changes. */
    private setTooltip(
        eGui: HTMLElement,
        rowNode: RowNode,
        rendererValue: string | undefined,
        rendererShouldDisplay: (() => boolean) | undefined
    ): void {
        const { tooltipFeatures, rowCtrl, beans } = this;
        if (!rowCtrl.getCurrentRowElement()) {
            return;
        }
        const feature = tooltipFeatures.get(eGui);
        if (feature) {
            const source = rowSource(feature);
            source.rendererValue = rendererValue;
            source.rendererShouldDisplay = rendererShouldDisplay;
            feature.refreshTooltip();
            return;
        }
        // one source class per element, as a row's type is fixed
        const SourceClass =
            rowCtrl.getRowType() === 'FullWidthGroup' ? GroupRowTooltipSource : FullWidthRowTooltipSource;
        tooltipFeatures.set(
            eGui,
            beans.tooltipSvc!.createTooltip(
                new SourceClass(beans, eGui, rowNode, rendererValue, rendererShouldDisplay, this.truncationChecks)
            )
        );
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
        this.truncationChecks.clear();
        super.destroy();
    }
}

function isRendererTooltip(feature: TooltipFeature): boolean {
    return rowSource(feature).rendererValue != null;
}

/** `setTooltip` creates every feature this class holds, each over a full-width row source. */
function rowSource(feature: TooltipFeature): FullWidthRowTooltipSource {
    return feature.ctrl as FullWidthRowTooltipSource;
}
