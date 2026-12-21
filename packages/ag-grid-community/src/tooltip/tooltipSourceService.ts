import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import { _getDomData, _isClientSideLoadingRow } from '../gridOptionsUtils';
import type { AbstractHeaderCellCtrl } from '../headerRendering/cells/abstractCell/abstractHeaderCellCtrl';
import { DOM_DATA_KEY_HEADER_CTRL } from '../headerRendering/cells/abstractCell/abstractHeaderCellCtrl';
import type { HeaderCellCtrl } from '../headerRendering/cells/column/headerCellCtrl';
import type { HeaderGroupCellCtrl } from '../headerRendering/cells/columnGroup/headerGroupCellCtrl';
import type { ColumnIndicatorIcon } from '../interfaces/iColumnIndicatorIcon';
import type { CellCtrl } from '../rendering/cell/cellCtrl';
import { DOM_DATA_KEY_CELL_CTRL } from '../rendering/renderUtils';
import type { RowCtrl } from '../rendering/row/rowCtrl';
import type { Component } from '../widgets/component';
import { _hasCellTooltip } from './cellTooltipOptions';
import { CellTooltipSource } from './cellTooltipSource';
import { ColumnIndicatorTooltipSource } from './columnIndicatorTooltipSource';
import type { ColumnItemTooltipHost } from './columnItemTooltipSource';
import { ColumnItemTooltipSource } from './columnItemTooltipSource';
import type { ControlTooltipHost } from './controlTooltipSource';
import { ControlTooltipSource } from './controlTooltipSource';
import { FullWidthRowTooltips } from './fullWidthRowTooltips';
import { HeaderTooltipSource } from './headerTooltipSource';
import type { BuiltInTooltipControl, TooltipLocation } from './tooltipComponent';
import type { TooltipFeature } from './tooltipFeature';

type TooltipOwner = BeanStub<any> | Component<any>;

interface DeferredTooltipOwner {
    isAlive(): boolean;
    createTooltip(): void;
}

/** An element holding, under this grid's symbols, what creates its tooltip. */
type TooltipElement = HTMLElement & Record<symbol, any>;

/** The tooltips the grid shows by default: colDef, header, truncation and built-in control tooltips. */
export class TooltipSourceService extends BeanStub implements NamedBean {
    beanName = 'tooltipSourceSvc' as const;

    // Per grid, as a grid nested in another receives its events too.
    private readonly deferredKey = Symbol('agDeferredTooltip');
    private readonly controlKey = Symbol('agControlTooltip');

    /** Called as `autoGroupColumnDef` changes, which a group row grouped by no column, as in tree data, reads. */
    public followAutoGroupColumnDef(): void {
        const rowCtrls = this.beans.rowRenderer.getAllRowCtrls();
        for (let i = 0, len = rowCtrls.length; i < len; ++i) {
            rowCtrls[i].rowModeFeature.onGroupColRedefined?.(null);
        }
    }

    /** Has `owner` create its tooltip on `eGui`'s first hover, focus or touch, or now with browser titles. */
    public addDeferredTooltip(owner: DeferredTooltipOwner, eGui: HTMLElement): void {
        if (this.beans.tooltipSvc!.browserTooltips) {
            owner.createTooltip();
        } else {
            (eGui as TooltipElement)[this.deferredKey] = owner;
        }
    }

    /**
     * Drops the tooltip `addDeferredTooltip` or `addControlTooltip` left uncreated on `eGui`.
     * Its owner calls it as it is destroyed, which destroys a created one.
     */
    public removeTooltip(eGui: HTMLElement | null | undefined): void {
        const element = eGui as TooltipElement | null | undefined;
        if (!element) {
            return;
        }
        element[this.deferredKey] = undefined;
        element[this.controlKey] = undefined;
    }

    /** The header tooltip of `host`, a column's or group's item outside the header, shown over `eGui`. */
    public addColumnItemTooltip(
        host: Component<any> & ColumnItemTooltipHost,
        location: TooltipLocation,
        eGui: HTMLElement,
        eLabel?: HTMLElement
    ): TooltipFeature {
        return this.beans.tooltipSvc!.addTooltip(
            host,
            new ColumnItemTooltipSource(this.beans, location, host, eGui, eLabel)
        );
    }

    public initCol(column: AgColumn): void {
        let enabled = _hasCellTooltip(column.colDef);
        if (column.colKind === 'auto-group' && column.derivedFromCol === null) {
            // the single auto column shows each group row's grouped column's tooltip
            const rowGroupCols = this.beans.rowGroupColsSvc?.columns ?? [];
            for (let i = 0, len = rowGroupCols.length; i < len; ++i) {
                const rowGroupCol = rowGroupCols[i];
                enabled ||= _hasCellTooltip(rowGroupCol.colDef);
                column.followCellsRedefined(rowGroupCol);
            }
        }
        column.setTooltipEnabled(enabled);
    }

    /** Creates the cell's tooltip feature and resolves it; false when it has one or its row is loading. */
    public addCellTooltip(ctrl: CellCtrl): boolean {
        if (ctrl.tooltipFeature || _isClientSideLoadingRow(this.gos, ctrl.rowNode)) {
            return false;
        }
        // not a bean, as a createBean would cost on every cell render with browser tooltips
        const feature = this.beans.tooltipSvc!.createTooltipFeature(new CellTooltipSource(this.beans, ctrl));
        // held before the refresh, whose callbacks can destroy the cell and the feature with it
        ctrl.tooltipFeature = feature;
        feature.refreshTooltip();
        return true;
    }

    /** Creates the header cell's tooltip feature, at render with browser tooltips, else on first use; false if none. */
    public addHeaderTooltip(ctrl: HeaderCellCtrl | HeaderGroupCellCtrl): boolean {
        if (ctrl.tooltipFeature) {
            return false;
        }
        const beans = this.beans;
        ctrl.tooltipFeature = beans.tooltipSvc!.createTooltip(new HeaderTooltipSource(beans, ctrl));
        return true;
    }

    /** `icon`'s tooltip for `column` on `eIcon`, destroyed with `owner`. */
    public addColumnIndicatorTooltip(
        owner: TooltipOwner,
        eIcon: HTMLElement,
        icon: ColumnIndicatorIcon,
        column: AgColumn
    ): TooltipFeature {
        return this.beans.tooltipSvc!.addTooltip(owner, new ColumnIndicatorTooltipSource(eIcon, icon, column));
    }

    /** The tooltips of `rowCtrl`'s full-width renderers, for its feature to create as a bean. */
    public createFullWidthRowTooltips(rowCtrl: RowCtrl): FullWidthRowTooltips {
        return new FullWidthRowTooltips(rowCtrl);
    }

    /** `control`'s tooltip on `eGui`, made on first use, or at once with browser tooltips or a title of its own. */
    public addControlTooltip(
        host: TooltipOwner & ControlTooltipHost,
        eGui: HTMLElement,
        control: BuiltInTooltipControl,
        owner: TooltipOwner = host
    ): void {
        const element = eGui as TooltipElement;
        const controlKey = this.controlKey;
        let source: ControlTooltipSource | undefined = element[controlKey];
        if (source?.owner !== owner) {
            source = new ControlTooltipSource(this.beans, host, eGui, control, owner);
            element[controlKey] = source;
        }
        // One with a browser title of its own loses it while control tooltips are on.
        if (this.beans.tooltipSvc!.browserTooltips || eGui.hasAttribute('title')) {
            this.createControlTooltip(source);
        }
    }

    /** Called as what the tooltip of the control on `eGui` names changes. */
    public refreshControlTooltip(eGui: HTMLElement | undefined): void {
        (eGui as TooltipElement | undefined)?.[this.controlKey]?.tooltipFeature?.refreshTooltip();
    }

    private createControlTooltip(source: ControlTooltipSource): boolean {
        const owner = source.owner;
        if (source.tooltipFeature || !owner.isAlive()) {
            return false;
        }
        source.tooltipFeature = this.beans.tooltipSvc!.addTooltip(owner, source);
        return true;
    }

    /** Creates the cell, header, control or deferred item tooltip waiting for `node`'s first use; false for none. */
    public createFeatureFor(node: Node): boolean {
        const gos = this.gos;
        const cellCtrl: CellCtrl | null | undefined = _getDomData(gos, node, DOM_DATA_KEY_CELL_CTRL);
        if (cellCtrl) {
            return this.addCellTooltip(cellCtrl);
        }
        const element = node as TooltipElement;
        const deferred: DeferredTooltipOwner | undefined = element[this.deferredKey];
        if (deferred) {
            element[this.deferredKey] = undefined;
            if (deferred.isAlive()) {
                deferred.createTooltip();
            }
            return true;
        }
        const control: ControlTooltipSource | undefined = element[this.controlKey];
        if (control) {
            // Disabled control tooltips show nothing, so they wait until enabled.
            return gos.get('enableControlTooltips') && this.createControlTooltip(control);
        }
        const headerCtrl: AbstractHeaderCellCtrl | null | undefined = _getDomData(gos, node, DOM_DATA_KEY_HEADER_CTRL);
        // A floating filter cell has no tooltip of its own.
        if (!headerCtrl || headerCtrl.rowCtrl.type === 'filter') {
            return false;
        }
        // the column and group header rows hold only these
        return this.addHeaderTooltip(headerCtrl as HeaderCellCtrl | HeaderGroupCellCtrl);
    }
}
