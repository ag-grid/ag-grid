import type { IComponent, ITooltipFeature } from 'ag-stack';

import { _getBuiltInTooltipCompDetails } from '../components/framework/userCompUtils';
import type { BeanStub } from '../context/beanStub';
import type { BeanCollection } from '../context/context';
import type { Component } from '../widgets/component';
import { ComponentTooltipSource } from './componentTooltipSource';
import type { BuiltInTooltipControl, ITooltipParams, TooltipLocation, TooltipPosition } from './tooltipComponent';
import type { ResolvedTooltip, TooltipSource, TooltipSourceParams } from './tooltipFeature';

/**
 * A component answering for the tooltips of its built-in controls, asked as one shows.
 * @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time.
 */
export interface ControlTooltipHost {
    getTooltipLocation(): TooltipLocation;
    /** The translated name of what `control`, drawn on `eGui`, does now; undefined shows no tooltip. */
    getControlTooltip(control: BuiltInTooltipControl, eGui: HTMLElement): string | undefined;
    getTooltipParams?(): TooltipSourceParams;
    /** Hidden, the tooltip also keeps the browser from showing the title of an element around the control. */
    isControlTooltipHidden?(): boolean;
    /** The element the tooltip describes, when not the control's own. */
    getTooltipAriaElement?(): HTMLElement;
}

/** A built-in control's tooltip naming its action, as its host says when it shows. */
export class ControlTooltipSource extends ComponentTooltipSource implements TooltipSource, ResolvedTooltip {
    public value: string | undefined = undefined;
    public tooltipFeature: ITooltipFeature | undefined = undefined;
    public readonly keepsVisibleOnRefresh: boolean;

    constructor(
        private readonly beans: BeanCollection,
        private readonly host: ControlTooltipHost,
        eGui: HTMLElement,
        public readonly control: BuiltInTooltipControl,
        public readonly owner: BeanStub<any> | Component<any>
    ) {
        super(eGui);
        this.keepsVisibleOnRefresh = control === 'selectAll';
    }

    public shouldDisplayTooltip(): boolean {
        return !this.host.isControlTooltipHidden?.();
    }

    public override getAriaElement(): HTMLElement {
        return this.host.getTooltipAriaElement?.() ?? this.eGui;
    }

    public getLocation(): TooltipLocation {
        return this.host.getTooltipLocation();
    }

    public getTooltip(): ResolvedTooltip {
        this.value = this.host.getControlTooltip(this.control, this.eGui);
        return this;
    }

    public getTooltipParams(): TooltipSourceParams | undefined {
        return this.host.getTooltipParams?.();
    }

    public getDefaultTooltipPosition(): TooltipPosition {
        const { control, beans } = this;
        const rtl = beans.gos.get('enableRtl');
        if (control === 'toolPanel') {
            const visuallyOnLeft = (beans.sideBar?.comp.getSideBarPosition() === 'left') !== rtl;
            return visuallyOnLeft ? 'right' : 'left';
        }
        if (control === 'groupExpand' || control === 'selectAll') {
            return rtl ? 'left' : 'right';
        }
        return 'top';
    }

    public createTooltipComp(params: ITooltipParams, callback: (comp: IComponent<ITooltipParams>) => void): void {
        const { value, ...common } = params;
        const compDetails = _getBuiltInTooltipCompDetails(this.beans.userCompFactory, {
            ...common,
            control: this.control,
            text: String(value),
            hideTooltipCallback: params.hideTooltipCallback!,
        });
        compDetails?.newAgStackInstance().then((comp) => {
            if (!comp) {
                return;
            }
            comp.getGui().classList.add('ag-tooltip');
            callback(comp);
        });
    }
}
