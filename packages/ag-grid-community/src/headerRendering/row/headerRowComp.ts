import { _addOrRemoveAttribute, _setAriaRowIndex } from 'ag-stack';

import { _createElement } from '../../utils/element';
import { Component } from '../../widgets/component';
import type { AbstractHeaderCellComp } from '../cells/abstractCell/abstractHeaderCellComp';
import type { AbstractHeaderCellCtrl, HeaderCellCtrlInstanceId } from '../cells/abstractCell/abstractHeaderCellCtrl';
import { HeaderCellComp } from '../cells/column/headerCellComp';
import type { HeaderCellCtrl } from '../cells/column/headerCellCtrl';
import { HeaderGroupCellComp } from '../cells/columnGroup/headerGroupCellComp';
import type { HeaderGroupCellCtrl } from '../cells/columnGroup/headerGroupCellCtrl';
import { HeaderFilterCellComp } from '../cells/floatingFilter/headerFilterCellComp';
import type { HeaderFilterCellCtrl } from '../cells/floatingFilter/headerFilterCellCtrl';
import type { PinnedSectionWidthsCache } from '../headerUtils';
import { updatePinnedSectionWidths } from '../headerUtils';
import type { HeaderRowCtrl, IHeaderRowComp } from './headerRowCtrl';

export type HeaderRowType = 'group' | 'column' | 'filter';

export class HeaderRowComp extends Component {
    private headerComps: { [key: HeaderCellCtrlInstanceId]: AbstractHeaderCellComp<AbstractHeaderCellCtrl> } = {};
    private readonly ePinnedLeftCells: HTMLElement;
    private readonly ePinnedLeftWrapper: HTMLElement;
    private readonly eScrollingCells: HTMLElement;
    private readonly ePinnedRightCells: HTMLElement;
    private readonly ePinnedRightWrapper: HTMLElement;
    /** The element each lane's cells go in, by lane. */
    private readonly eLanes: HTMLElement[];
    private readonly pinnedWidthsCache: PinnedSectionWidthsCache = {
        pinnedLeftWidth: undefined,
        centerWidth: undefined,
        pinnedRightWidth: undefined,
    };

    constructor(private readonly ctrl: HeaderRowCtrl) {
        super({ tag: 'div', cls: ctrl.headerRowClass, role: 'row' });

        this.ePinnedLeftCells = _createElement({
            tag: 'div',
            cls: 'ag-grid-pinned-left-cells',
            role: 'presentation',
        });
        this.ePinnedLeftWrapper = _createElement({
            tag: 'div',
            cls: 'ag-grid-container-wrapper',
            role: 'presentation',
        });
        this.ePinnedLeftCells.appendChild(this.ePinnedLeftWrapper);

        this.eScrollingCells = _createElement({
            tag: 'div',
            cls: 'ag-grid-scrolling-cells',
            role: 'presentation',
        });

        this.ePinnedRightCells = _createElement({
            tag: 'div',
            cls: 'ag-grid-pinned-right-cells',
            role: 'presentation',
        });
        this.ePinnedRightWrapper = _createElement({
            tag: 'div',
            cls: 'ag-grid-container-wrapper',
            role: 'presentation',
        });
        this.ePinnedRightCells.appendChild(this.ePinnedRightWrapper);

        this.getGui().append(this.ePinnedLeftCells, this.eScrollingCells, this.ePinnedRightCells);
        this.eLanes = [this.ePinnedLeftWrapper, this.eScrollingCells, this.ePinnedRightWrapper];
    }

    public postConstruct(): void {
        this.setRowIndex(this.ctrl.getAriaRowIndex());

        const compProxy: IHeaderRowComp = {
            setHeight: (height) => (this.getGui().style.height = height),
            setTop: (top) => (this.getGui().style.top = top),
            setHeaderCtrls: (ctrls, centreStart, rightStart, forceOrder) =>
                this.setHeaderCtrls(ctrls, centreStart, rightStart, forceOrder),
            refreshPinnedCellGroupWidths: () => this.updatePinnedCellGroupWidths(),
            setWidth: (width) => (this.getGui().style.width = width),
            setRowIndex: (rowIndex) => this.setRowIndex(rowIndex),
            setTabIndex: (tabIndex) => _addOrRemoveAttribute(this.getGui(), 'tabindex', tabIndex),
            setAriaHidden: (hidden) => _addOrRemoveAttribute(this.getGui(), 'aria-hidden', hidden ? 'true' : null),
        };

        this.ctrl.setComp(compProxy, undefined);
    }

    public override destroy(): void {
        this.setHeaderCtrls([], 0, 0, false);
        super.destroy();
    }

    private setHeaderCtrls(
        ctrls: AbstractHeaderCellCtrl[],
        centreStart: number,
        rightStart: number,
        forceOrder: boolean
    ): void {
        if (!this.isAlive()) {
            return;
        }

        const oldComps = this.headerComps;
        this.headerComps = {};

        const eLanes = this.eLanes;
        for (let i = 0, len = ctrls.length; i < len; ++i) {
            const ctrl = ctrls[i];
            const id = ctrl.instanceId;
            let comp = oldComps[id];
            delete oldComps[id];

            comp ??= this.createHeaderComp(ctrl);

            const gui = comp.getGui();
            const parent = eLanes[(i < centreStart ? 0 : 1) + (i < rightStart ? 0 : 1)];
            if (gui.parentElement !== parent) {
                parent.appendChild(gui);
            }
            this.headerComps[id] = comp;
        }

        Object.values(oldComps).forEach((comp: AbstractHeaderCellComp<AbstractHeaderCellCtrl>) => {
            comp.getGui().remove();
            this.destroyBean(comp);
        });

        this.updatePinnedCellGroupWidths();

        if (forceOrder) {
            // each lane's cells in the order of its run of `ctrls`
            const headerComps = this.headerComps;
            const laneStarts = [0, centreStart, rightStart, ctrls.length];
            for (let lane = 0; lane < 3; ++lane) {
                const eLane = eLanes[lane];
                const start = laneStarts[lane];
                for (let i = start, end = laneStarts[lane + 1]; i < end; ++i) {
                    const gui = headerComps[ctrls[i].instanceId].getGui();
                    const actual = eLane.children[i - start];
                    if (actual !== gui) {
                        actual.before(gui); // the lane holds its run's cells, so one is at each index
                    }
                }
            }
        }
    }

    private updatePinnedCellGroupWidths(): void {
        const isPrint = this.gos.get('domLayout') === 'print';
        updatePinnedSectionWidths(
            this.beans.visibleCols,
            isPrint,
            {
                ePinnedLeft: this.ePinnedLeftCells,
                eScrolling: this.eScrollingCells,
                ePinnedRight: this.ePinnedRightCells,
            },
            this.pinnedWidthsCache
        );
    }

    private setRowIndex(ariaRowIndex: number): void {
        const eGui = this.getGui();
        _setAriaRowIndex(eGui, ariaRowIndex);
        eGui.classList.toggle('ag-header-row-not-first', ariaRowIndex !== 1);
    }

    private createHeaderComp(headerCtrl: AbstractHeaderCellCtrl): AbstractHeaderCellComp<AbstractHeaderCellCtrl> {
        let result: AbstractHeaderCellComp<AbstractHeaderCellCtrl>;

        switch (this.ctrl.type) {
            case 'group':
                result = new HeaderGroupCellComp(headerCtrl as HeaderGroupCellCtrl);
                break;
            case 'filter':
                result = new HeaderFilterCellComp(headerCtrl as HeaderFilterCellCtrl);
                break;
            default:
                result = new HeaderCellComp(headerCtrl as HeaderCellCtrl);
                break;
        }

        this.createBean(result);
        result.setParentComponent(this);

        return result;
    }
}
