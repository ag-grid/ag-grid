import { _addOrRemoveAttribute, _getActiveDomElement, _setAriaColIndex, _setAriaRowIndex } from 'ag-stack';

import { _createElement, _setChildOrderKeepingFocus } from '../../utils/element';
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
import { HeaderAriaCellCtrl } from './headerAriaCellCtrl';
import type { HeaderRowCell, HeaderRowCtrl, IHeaderRowComp } from './headerRowCtrl';

export type HeaderRowType = 'group' | 'column' | 'filter';

export class HeaderRowComp extends Component {
    private headerComps: { [key: HeaderCellCtrlInstanceId]: AbstractHeaderCellComp<AbstractHeaderCellCtrl> } = {};
    private ariaCellEls: { [key: HeaderCellCtrlInstanceId]: HTMLElement } = {};
    private readonly ePinnedLeftCells: HTMLElement;
    private readonly ePinnedLeftWrapper: HTMLElement;
    private readonly eScrollingCells: HTMLElement;
    private readonly ePinnedRightCells: HTMLElement;
    private readonly ePinnedRightWrapper: HTMLElement;
    /** The element each lane's cells go in, by lane. */
    private readonly eLanes: HTMLElement[];
    /** The cell elements in column order, as last set, and where each lane's run of them starts. */
    private guis: HTMLElement[] = [];
    private laneStarts = [0, 0, 0, 0];
    /** Whether an {@link orderLanes} waits for the column move slide to end. */
    private orderQueued = false;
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

    private setHeaderCtrls(cells: HeaderRowCell[], centreStart: number, rightStart: number, forceOrder: boolean): void {
        if (!this.isAlive()) {
            return;
        }

        const oldComps = this.headerComps;
        const oldAriaCellEls = this.ariaCellEls;
        const headerComps: typeof oldComps = {};
        const ariaCellEls: typeof oldAriaCellEls = {};
        this.headerComps = headerComps;
        this.ariaCellEls = ariaCellEls;

        const eLanes = this.eLanes;
        const len = cells.length;
        const guis: HTMLElement[] = new Array(len);
        for (let i = 0; i < len; ++i) {
            const cell = cells[i];
            const id = cell.instanceId;
            let gui: HTMLElement;
            if (cell instanceof HeaderAriaCellCtrl) {
                gui = oldAriaCellEls[id] ?? this.createAriaCellEl(cell);
                delete oldAriaCellEls[id];
                ariaCellEls[id] = gui;
            } else {
                const comp = oldComps[id] ?? this.createHeaderComp(cell);
                delete oldComps[id];
                headerComps[id] = comp;
                gui = comp.getGui();
            }
            guis[i] = gui;
        }

        // a new cell goes in before the next one already drawn, as body rows do, so the lane keeps column order
        // without moving a drawn cell, which would cancel its slide transition
        const laneStarts = [0, centreStart, rightStart, len];
        this.guis = guis;
        this.laneStarts = laneStarts;
        for (let lane = 0; lane < 3; ++lane) {
            const eLane = eLanes[lane];
            let eNext: HTMLElement | null = null;
            for (let i = laneStarts[lane + 1] - 1, start = laneStarts[lane]; i >= start; --i) {
                const gui = guis[i];
                const drawn = gui.parentElement === eLane;
                if (!drawn && eNext) {
                    eNext.before(gui);
                } else if (!drawn) {
                    eLane.appendChild(gui);
                }
                eNext = gui;
            }
        }

        for (const comp of Object.values(oldComps)) {
            comp.getGui().remove();
            this.destroyBean(comp);
        }
        for (const eGui of Object.values(oldAriaCellEls)) {
            eGui.remove();
        }

        this.updatePinnedCellGroupWidths();

        if (forceOrder) {
            this.orderLanes();
        } else if (!this.isInOrder()) {
            this.queueOrderLanes();
        }
    }

    /**
     * Drawn cells keep their place while columns move, so they slide; once the slide ends they go in column order,
     * as screen readers pair each header cell with the body cell at its place in the row.
     */
    private queueOrderLanes(): void {
        if (this.orderQueued) {
            return;
        }
        this.orderQueued = true;
        const order = () => {
            this.orderQueued = false;
            if (this.isAlive()) {
                this.orderLanes();
            }
        };
        const colAnimation = this.beans.colAnimation;
        if (colAnimation) {
            colAnimation.executeLaterVMTurn(order); // at once when no slide is running
        } else {
            order();
        }
    }

    /** Each lane's cells in the order of its run of the cells last set. */
    private orderLanes(): void {
        const eActive = _getActiveDomElement(this.beans);
        const { eLanes, guis, laneStarts } = this;
        for (let lane = 0; lane < 3; ++lane) {
            _setChildOrderKeepingFocus(eLanes[lane], guis.slice(laneStarts[lane], laneStarts[lane + 1]), eActive);
        }
    }

    /** Whether each lane holds its run of the cells last set, in that order. */
    private isInOrder(): boolean {
        const { eLanes, guis, laneStarts } = this;
        for (let lane = 0; lane < 3; ++lane) {
            let eChild = eLanes[lane].firstElementChild;
            for (let i = laneStarts[lane], end = laneStarts[lane + 1]; i < end; ++i) {
                if (eChild !== guis[i]) {
                    return false;
                }
                eChild = eChild.nextElementSibling;
            }
        }
        return true;
    }

    private createAriaCellEl(ctrl: HeaderAriaCellCtrl): HTMLElement {
        const eGui = _createElement({ tag: 'div', cls: 'ag-header-aria-cell', role: 'columnheader' });
        ctrl.setComp({
            setText: (text) => (eGui.textContent = text),
            setColIndex: (ariaColIndex) => _setAriaColIndex(eGui, ariaColIndex),
            setPosition: (left, right) => {
                eGui.style.left = left;
                eGui.style.right = right;
            },
        });
        return eGui;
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
