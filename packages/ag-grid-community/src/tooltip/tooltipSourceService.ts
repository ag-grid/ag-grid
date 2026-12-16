import type { TooltipCtrl } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import { _getDomData } from '../gridOptionsUtils';
import { DOM_DATA_KEY_HEADER_CTRL } from '../headerRendering/cells/abstractCell/abstractHeaderCellCtrl';
import type { HeaderCellCtrl } from '../headerRendering/cells/column/headerCellCtrl';
import type { HeaderGroupCellCtrl } from '../headerRendering/cells/columnGroup/headerGroupCellCtrl';
import type { HeaderFilterCellCtrl } from '../headerRendering/cells/floatingFilter/headerFilterCellCtrl';
import type { Component } from '../widgets/component';
import { ColumnIndicatorTooltipSource } from './columnIndicatorTooltipSource';
import type { ColumnItemTooltipHost } from './columnItemTooltipSource';
import { ColumnItemTooltipSource } from './columnItemTooltipSource';
import type { ControlTooltipHost } from './controlTooltipSource';
import { ControlTooltipSource } from './controlTooltipSource';
import { FullWidthRowTooltips } from './fullWidthRowTooltips';
import { HeaderTooltipSource } from './headerTooltipSource';
import type { BuiltInTooltipControl, TooltipLocation } from './tooltipComponent';
import type { ResolvedTooltip, TooltipFeature } from './tooltipFeature';
import { _isCellTooltipConfigured } from './tooltipValueUtils';

type TooltipOwner = BeanStub<any> | Component<any>;

/** Makes its own tooltip, on the first hover, focus or touch of its element, or at once with browser tooltips. */
interface DeferredTooltipOwner {
    isAlive(): boolean;
    createTooltip(): void;
}

/** An element holding, under this grid's symbols, what creates its tooltip. */
type TooltipElement = HTMLElement & Record<symbol, any>;

/** The tooltips the grid shows by default: colDef, header, truncation and built-in control tooltips. */
export class TooltipSourceService extends BeanStub implements NamedBean {
    beanName = 'tooltipSourceSvc' as const;

    public readonly ColumnIndicatorTooltipSource = ColumnIndicatorTooltipSource;
    public readonly FullWidthRowTooltips = FullWidthRowTooltips;
    // Per grid, as a grid nested in another receives its events too.
    private readonly deferredKey = Symbol('agDeferredTooltip');
    private readonly hostKey = Symbol('agControlTooltipHost');
    private readonly controlKey = Symbol('agControlTooltipControl');
    private readonly ownerKey = Symbol('agControlTooltipOwner');
    private readonly sourceKey = Symbol('agControlTooltipSource');

    /** `source`'s tooltip, destroyed with `owner`. */
    public addTooltip(owner: TooltipOwner, source: TooltipCtrl<TooltipLocation, ResolvedTooltip>): TooltipFeature {
        return this.beans.tooltipSvc!.addTooltip(owner, source);
    }

    /** Has `owner` create its tooltip on `eGui`'s first hover, focus or touch, or now with browser titles. */
    public deferTooltip(owner: DeferredTooltipOwner, eGui: HTMLElement): void {
        if (this.beans.tooltipSvc!.eagerFeatures) {
            owner.createTooltip();
        } else {
            (eGui as TooltipElement)[this.deferredKey] = owner;
        }
    }

    /** The header tooltip of `host`, a column's or group's item outside the header, shown over `eGui`. */
    public addColumnItemTooltip(
        host: Component<any> & ColumnItemTooltipHost,
        location: TooltipLocation,
        eGui: HTMLElement,
        eLabel?: HTMLElement
    ): TooltipFeature {
        return this.addTooltip(host, new ColumnItemTooltipSource(this.beans, location, host, eGui, eLabel));
    }

    public initCol(column: AgColumn): void {
        const colDef = column.colDef;
        column.setTooltipEnabled(
            colDef.tooltip !== false &&
                (_isCellTooltipConfigured(colDef) ||
                    colDef.tooltipComponent != null ||
                    colDef.tooltipComponentSelector != null)
        );
    }

    /** Creates the header cell's tooltip feature: at render with browser tooltips, else on hover, focus or touch. */
    public addHeaderTooltip(ctrl: HeaderCellCtrl | HeaderGroupCellCtrl): void {
        if (ctrl.tooltipFeature || !ctrl.isAlive()) {
            return;
        }
        const beans = this.beans;
        ctrl.tooltipFeature = beans.tooltipSvc!.createTooltip(new HeaderTooltipSource(beans, ctrl));
    }

    /** `control`'s tooltip on `eGui`, created on its first hover, focus or touch, or at once where it has a title. */
    public addControlTooltip(
        host: TooltipOwner & ControlTooltipHost,
        eGui: HTMLElement,
        control: BuiltInTooltipControl,
        owner: TooltipOwner = host
    ): void {
        const element = eGui as TooltipElement;
        element[this.hostKey] = host;
        element[this.controlKey] = control;
        element[this.ownerKey] = owner;
        // One with a browser title of its own loses it while control tooltips are on.
        if (this.beans.tooltipSvc!.eagerFeatures || eGui.hasAttribute('title')) {
            this.createControlTooltip(element);
        }
    }

    /** Called as what the tooltip of the control on `eGui` names changes. */
    public refreshControlTooltip(eGui: HTMLElement | undefined): void {
        (eGui as TooltipElement | undefined)?.[this.sourceKey]?.tooltipFeature?.refreshTooltip();
    }

    private createControlTooltip(element: TooltipElement): boolean {
        const owner: TooltipOwner = element[this.ownerKey];
        if (!owner.isAlive() || element[this.sourceKey]?.owner === owner) {
            return false;
        }
        const source = new ControlTooltipSource(element[this.hostKey], element, element[this.controlKey], owner);
        element[this.sourceKey] = source;
        source.tooltipFeature = this.addTooltip(owner, source);
        return true;
    }

    /** Creates the control or header tooltip waiting for `node`'s first hover, focus or touch; false when none is. */
    public createFeatureFor(node: Node): boolean {
        const gos = this.gos;
        const element = node as TooltipElement;
        const deferred: DeferredTooltipOwner | undefined = element[this.deferredKey];
        if (deferred) {
            element[this.deferredKey] = undefined;
            if (deferred.isAlive()) {
                deferred.createTooltip();
            }
            return true;
        }
        if (element[this.hostKey]) {
            // Disabled control tooltips show nothing, so they wait until enabled.
            return gos.get('enableControlTooltips') && this.createControlTooltip(element);
        }
        const headerCtrl: HeaderCellCtrl | HeaderGroupCellCtrl | HeaderFilterCellCtrl | null | undefined = _getDomData(
            gos,
            node,
            DOM_DATA_KEY_HEADER_CTRL
        );
        // A floating filter cell has no tooltip of its own.
        if (!headerCtrl || !('tooltipFeature' in headerCtrl) || headerCtrl.tooltipFeature) {
            return false;
        }
        this.addHeaderTooltip(headerCtrl);
        return true;
    }
}
