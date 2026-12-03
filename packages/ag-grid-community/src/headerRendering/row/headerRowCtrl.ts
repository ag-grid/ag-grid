import type { CompBeanOwner } from '../../components/emptyBean';
import { destroyCompBean, setupCompBean } from '../../components/emptyBean';
import { BeanStub } from '../../context/beanStub';
import type { AgColumn, ColumnLane } from '../../entities/agColumn';
import { isColumn } from '../../entities/agColumn';
import type { AgColumnGroup } from '../../entities/agColumnGroup';
import { _isDomLayout } from '../../gridOptionsUtils';
import type { BrandedType } from '../../interfaces/brandedType';
import type { HeaderColumnId } from '../../interfaces/iColumn';
import { _isHeaderFocusSuppressed } from '../../utils/gridFocus';
import type { AbstractHeaderCellCtrl } from '../cells/abstractCell/abstractHeaderCellCtrl';
import { HeaderCellCtrl } from '../cells/column/headerCellCtrl';
import type { HeaderGroupCellCtrl } from '../cells/columnGroup/headerGroupCellCtrl';
import type { HeaderFilterCellCtrl } from '../cells/floatingFilter/headerFilterCellCtrl';
import {
    compareCtrlsByPinnedThenLeft,
    getColumnHeaderRowHeight,
    getFloatingFiltersHeight,
    getGroupRowsHeight,
} from '../headerUtils';
import { HeaderAriaCellCtrl } from './headerAriaCellCtrl';
import type { HeaderRowType } from './headerRowComp';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type HeaderRowCell = AbstractHeaderCellCtrl | HeaderAriaCellCtrl;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IHeaderRowComp {
    setTop(top: string): void;
    setHeight(height: string): void;
    /** The cells in column order, by lane: left pinned before `centreStart`, right pinned from `rightStart`; print
     *  layout has none pinned. */
    setHeaderCtrls(
        ctrls: HeaderRowCell[],
        centreStart: number,
        rightStart: number,
        forceOrder: boolean,
        afterScroll: boolean
    ): void;
    refreshPinnedCellGroupWidths(): void;
    setWidth(width: string): void;
    setRowIndex(rowIndex: number): void;
    setTabIndex(tabIndex: number | undefined): void;
    setAriaHidden(hidden: boolean): void;
}

/** `cols` with `col` inserted in column order, when it belongs to `lane` and is missing. */
const withColumnInLane = (cols: AgColumn[], col: AgColumn | null, lane: ColumnLane): AgColumn[] => {
    if (col?.pinnedLane !== lane || cols.includes(col)) {
        return cols;
    }
    const left = col.left ?? 0;
    let index = 0;
    while (index < cols.length && (cols[index].left ?? 0) < left) {
        ++index;
    }
    const result = cols.slice();
    result.splice(index, 0, col);
    return result;
};

let instanceIdSequence = 0;
export type HeaderRowCtrlInstanceId = BrandedType<number, 'HeaderRowCtrlInstanceId'>;

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class HeaderRowCtrl extends BeanStub implements CompBeanOwner {
    public readonly instanceId: HeaderRowCtrlInstanceId = instanceIdSequence++ as HeaderRowCtrlInstanceId;

    private comp: IHeaderRowComp | null = null;
    public compBean: BeanStub | undefined = undefined;
    public headerRowClass: string;

    // Maintain a map and corresponding array of the header cell ctrls for performance
    private ctrlsById: Map<HeaderColumnId, AbstractHeaderCellCtrl> | undefined;
    private allCtrls: AbstractHeaderCellCtrl[] = [];
    /** Where the centre and the right lanes start in {@link allCtrls}. */
    private centreStart = 0;
    private rightStart = 0;
    /** What the comp draws: {@link allCtrls}, plus in a group row the aria cells, merged by lane in column order. */
    private cells: HeaderRowCell[] = [];
    private cellsCentreStart = 0;
    private cellsRightStart = 0;
    /** A group row's aria cells by the unique id of the column they sit above. */
    private ariaCells = new Map<HeaderColumnId, HeaderAriaCellCtrl>();
    /** The aria cells repeating each group's name. */
    private ariaCellsByGroup = new Map<AgColumnGroup, HeaderAriaCellCtrl[]>();
    private hasAccessibleCells = false;

    private isPrintLayout: boolean;
    private isEnsureDomOrder: boolean;
    private renderedHeaderRowsVersion = -1;
    private retainedFocusedCtrl: HeaderCellCtrl | null = null;

    constructor(
        public rowIndex: number,
        public readonly type: HeaderRowType
    ) {
        super();

        let typeClass = 'ag-header-row-column';
        if (type === 'group') {
            typeClass = 'ag-header-row-group';
        } else if (type === 'filter') {
            typeClass = 'ag-header-row-filter';
        }
        this.headerRowClass = `ag-header-row ${typeClass}`;
    }

    public setRowIndex(rowIndex: number): void {
        this.rowIndex = rowIndex;
        this.comp?.setRowIndex(this.getAriaRowIndex());
        this.onRowHeightChanged();
    }

    public postConstruct(): void {
        this.isPrintLayout = _isDomLayout(this.gos, 'print');
        this.isEnsureDomOrder = this.gos.get('ensureDomOrder');
    }

    /** Checks that every header cell that is currently visible has been rendered.
     * Can only be false under some circumstances when using React
     */
    public areCellsRendered(): boolean {
        if (!this.comp) {
            return false;
        }
        return this.allCtrls.every((ctrl) => ctrl.eGui != null);
    }

    /**
     *
     * @param comp Proxy to the actual component
     * @param initCompState Should the component be initialised with the current state of the controller. Default: true
     */
    public setComp(comp: IHeaderRowComp, compBean: BeanStub | undefined, initCompState: boolean = true): void {
        this.comp = comp;
        compBean = setupCompBean(this, compBean);

        if (initCompState) {
            this.setRowIndex(this.rowIndex);
            this.onVirtualColumnsChanged();
        }
        // width is managed directly regardless of framework and so is not included in initCompState
        // The first row of a grid mounts before any width has been pushed, and still needs its groups sized.
        const rowWidth = this.beans.ctrlsSvc.getHeaderRowContainerCtrl()?.rowWidth;
        if (rowWidth != null) {
            comp.setWidth(`${rowWidth}px`);
        }
        this.refreshPinnedCellGroupWidths();

        this.addEventListeners(compBean);
        this.refreshAccessibility();
    }

    /** A row without cells, such as padding above spanning headers, is no row to assistive technology. */
    private refreshAccessibility(): void {
        const { comp, beans, gos } = this;
        if (!comp) {
            return;
        }
        const hasCells = this.hasAccessibleCells;
        comp.setAriaHidden(!hasCells);
        comp.setTabIndex(hasCells && !_isHeaderFocusSuppressed(beans) ? gos.get('tabIndex') : undefined);
    }

    public getAriaRowIndex(): number {
        return this.rowIndex + 1;
    }

    private addEventListeners(compBean: BeanStub): void {
        const onHeightChanged = this.onRowHeightChanged.bind(this);
        const onDisplayedColumnsChanged = this.onDisplayedColumnsChanged.bind(this);
        const refreshAccessibility = this.refreshAccessibility.bind(this);
        const refreshPinnedCellGroupWidths = this.refreshPinnedCellGroupWidths.bind(this);
        compBean.addManagedEventListeners({
            displayedColumnsWidthChanged: refreshPinnedCellGroupWidths,
            leftPinnedWidthChanged: refreshPinnedCellGroupWidths,
            rightPinnedWidthChanged: refreshPinnedCellGroupWidths,
            displayedColumnsChanged: onDisplayedColumnsChanged,
            virtualColumnsChanged: (params) => this.onVirtualColumnsChanged(params.afterScroll),
            columnGroupHeaderHeightChanged: onHeightChanged,
            columnHeaderHeightChanged: onHeightChanged,
            stylesChanged: onHeightChanged,
            advancedFilterEnabledChanged: onHeightChanged,
            overlayExclusiveChanged: refreshAccessibility,
        });

        compBean.addManagedPropertyListeners(['suppressHeaderFocus'], refreshAccessibility);

        // when print layout changes, it changes what columns are in what section
        compBean.addManagedPropertyListener('domLayout', onDisplayedColumnsChanged);
        compBean.addManagedPropertyListener('ensureDomOrder', (e) => {
            this.isEnsureDomOrder = e.currentValue;
            this.onVirtualColumnsChanged(false, true);
        });

        compBean.addManagedPropertyListeners(
            [
                'headerHeight',
                'pivotHeaderHeight',
                'groupHeaderHeight',
                'pivotGroupHeaderHeight',
                'floatingFiltersHeight',
            ],
            onHeightChanged
        );
    }

    private onDisplayedColumnsChanged(): void {
        const isPrintLayout = _isDomLayout(this.gos, 'print');
        const layoutChanged = isPrintLayout !== this.isPrintLayout;
        this.isPrintLayout = isPrintLayout;
        this.onVirtualColumnsChanged(false, layoutChanged);
        if (layoutChanged) {
            this.refreshCellPositions();
        } else {
            this.refreshAriaCells();
        }
        this.onRowHeightChanged();
    }

    public setFormulaRefsShown(shown: boolean): void {
        const allCtrls = this.allCtrls;
        for (let i = 0, len = allCtrls.length; i < len; ++i) {
            const ctrl = allCtrls[i];
            if (ctrl instanceof HeaderCellCtrl) {
                ctrl.setFormulaRefShown(shown);
            }
        }
    }

    public refreshCellPositions(): void {
        const allCtrls = this.allCtrls;
        for (let i = 0, len = allCtrls.length; i < len; ++i) {
            allCtrls[i].refreshPosition();
        }
        this.refreshAriaCells();
    }

    private refreshAriaCells(): void {
        for (const ariaCell of this.ariaCells.values()) {
            ariaCell.refresh();
        }
    }

    public refreshPinnedEdges(column: AgColumn | null): void {
        const ctrl = column && this.ctrlsById?.get(column.getUniqueId());
        // ids repeat across pivot rebuilds, so the cell must be this column's
        if (ctrl instanceof HeaderCellCtrl && ctrl.column === column) {
            ctrl.refreshPinnedEdges();
        }
    }

    /** Pushed by `GridBodyCtrl.updateWidths`, so the row does not derive it from the viewport itself. */
    public setRowWidth(width: number): void {
        this.comp?.setWidth(`${width}px`);
        this.refreshPinnedCellGroupWidths();
    }

    private refreshPinnedCellGroupWidths(): void {
        this.comp?.refreshPinnedCellGroupWidths();
    }

    private onRowHeightChanged(): void {
        if (!this.comp) {
            return;
        }
        const { topOffset, rowHeight } = this.getTopAndHeight();

        // header rows must be positioned with `top`: using transforms creates a stacking context per row,
        // which breaks spanHeaderHeight clipping when header and pinned lanes share the pinned-top host.
        this.comp.setTop(`${topOffset}px`);
        this.comp.setHeight(rowHeight + 'px');
    }

    public getTopAndHeight() {
        let topOffset = 0;

        const groupHeadersHeight = getGroupRowsHeight(this.beans);
        for (let i = 0; i < groupHeadersHeight.length; i++) {
            if (i === this.rowIndex && this.type === 'group') {
                return { topOffset, rowHeight: groupHeadersHeight[i] };
            }
            topOffset += groupHeadersHeight[i];
        }

        const headerHeight = getColumnHeaderRowHeight(this.beans);
        if (this.type === 'column') {
            return { topOffset, rowHeight: headerHeight };
        }
        topOffset += headerHeight;

        const filterHeight = getFloatingFiltersHeight(this.beans);
        return { topOffset, rowHeight: filterHeight };
    }

    private onVirtualColumnsChanged(afterScroll: boolean = false, force: boolean = false): void {
        if (!this.comp) {
            return;
        }
        // Both `virtualColumnsChanged` and `displayedColumnsChanged` land here for one column change, and
        // the version covers only the rendered sections, not a ctrl kept alive for focus outside them.
        const headerRowsVersion = this.beans.colViewport.headerRowsVersion;
        if (
            !force &&
            headerRowsVersion === this.renderedHeaderRowsVersion &&
            this.retainedFocusedCtrl?.column.displayed !== false
        ) {
            return;
        }
        this.renderedHeaderRowsVersion = headerRowsVersion;

        const hadCells = this.hasAccessibleCells;
        this.updateHeaderCtrls();
        if (this.type === 'group') {
            this.updateGroupRowCells();
        } else {
            this.cells = this.allCtrls;
            this.cellsCentreStart = this.centreStart;
            this.cellsRightStart = this.rightStart;
            this.hasAccessibleCells = this.allCtrls.length > 0;
        }
        if (this.isPrintLayout) {
            this.cellsCentreStart = 0;
            this.cellsRightStart = this.cells.length;
        }
        const forceOrder = this.isEnsureDomOrder || this.isPrintLayout;
        this.comp.setHeaderCtrls(this.cells, this.cellsCentreStart, this.cellsRightStart, forceOrder, afterScroll);
        if (hadCells !== this.hasAccessibleCells) {
            this.refreshAccessibility();
        }
    }

    /** Recycles the header cell ctrls and creates new ones for the columns in the viewport, in column order by lane. */
    private updateHeaderCtrls(): void {
        const oldCtrls = this.ctrlsById;
        const ctrlsById = new Map<HeaderColumnId, AbstractHeaderCellCtrl>();
        this.ctrlsById = ctrlsById;
        const allCtrls: AbstractHeaderCellCtrl[] = [];
        const colViewport = this.beans.colViewport;
        for (let i = 0; i < 3; ++i) {
            const lane = i as ColumnLane;
            const cols =
                this.type === 'group'
                    ? colViewport.getHeadersToRender(lane, this.rowIndex)
                    : colViewport.getColumnHeadersToRender(lane);
            for (let j = 0, len = cols?.length ?? 0; j < len; ++j) {
                const ctrl = this.recycleAndCreateHeaderCtrl(cols![j], ctrlsById, oldCtrls);
                if (ctrl) {
                    allCtrls.push(ctrl);
                }
            }
            if (i === 0) {
                this.centreStart = allCtrls.length;
            } else if (i === 1) {
                this.rightStart = allCtrls.length;
            }
        }

        // keep focused (and still-displayed) header ctrls alive, otherwise keyboard navigation breaks.
        const isFocusedAndDisplayed = (ctrl: HeaderCellCtrl) => {
            return ctrl.column.displayed && this.beans.focusSvc.isHeaderWrapperFocused(ctrl);
        };

        let keptCtrlOutOfOrder: HeaderCellCtrl | null = null;
        if (oldCtrls) {
            for (const [id, oldCtrl] of oldCtrls) {
                const keepCtrl = isFocusedAndDisplayed(oldCtrl as HeaderCellCtrl);
                if (keepCtrl) {
                    ctrlsById.set(id, oldCtrl);
                    keptCtrlOutOfOrder = oldCtrl as HeaderCellCtrl;
                } else {
                    this.destroyBean(oldCtrl);
                }
            }
        }

        this.allCtrls = allCtrls;
        this.retainedFocusedCtrl = keptCtrlOutOfOrder;
        if (keptCtrlOutOfOrder) {
            // a kept-alive focused ctrl is outside the viewport: back into column order, which the DOM follows
            allCtrls.push(keptCtrlOutOfOrder);
            allCtrls.sort(compareCtrlsByPinnedThenLeft);
            const lane = keptCtrlOutOfOrder.column.pinnedLane;
            this.centreStart += lane === 0 ? 1 : 0;
            this.rightStart += lane < 2 ? 1 : 0;
        }
    }

    /** One cell per column the column header row draws: its group's cell above the first, else an aria cell. A group
     *  cell above no drawn column is hidden from assistive technology, as it would take a column. */
    private updateGroupRowCells(): void {
        const { allCtrls, ctrlsById, beans } = this;
        const colViewport = beans.colViewport;
        const oldAriaCells = this.ariaCells;
        const ariaCells = new Map<HeaderColumnId, HeaderAriaCellCtrl>();
        const ariaCellsByGroup = new Map<AgColumnGroup, HeaderAriaCellCtrl[]>();
        const cells: HeaderRowCell[] = [];
        const laneEnds = [this.centreStart, this.rightStart, allCtrls.length];
        const placed = new Set<AbstractHeaderCellCtrl>();
        const retainedColumn = this.getColumnRowRetainedColumn();
        let ctrlIndex = 0;
        for (let lane = 0; lane < 3; ++lane) {
            const laneEnd = laneEnds[lane];
            const cols = withColumnInLane(
                colViewport.getColumnHeadersToRender(lane as ColumnLane),
                retainedColumn,
                lane as ColumnLane
            );
            for (let i = 0, len = cols.length; i < len; ++i) {
                const col = cols[i];
                let group = col.parent;
                let groupCtrl: AbstractHeaderCellCtrl | undefined;
                while (group) {
                    groupCtrl = ctrlsById!.get(group.getUniqueId());
                    if (groupCtrl?.column === group) {
                        break;
                    }
                    groupCtrl = undefined;
                    group = group.parent;
                }
                if (groupCtrl && !placed.has(groupCtrl)) {
                    // group cells come in column order, so any not yet placed before this one are above no column
                    while (ctrlIndex < laneEnd && allCtrls[ctrlIndex] !== groupCtrl) {
                        cells.push(allCtrls[ctrlIndex++]);
                    }
                    if (ctrlIndex < laneEnd) {
                        ++ctrlIndex;
                    }
                    placed.add(groupCtrl);
                    cells.push(groupCtrl);
                    continue;
                }
                const id = col.getUniqueId();
                let ariaCell = oldAriaCells.get(id);
                if (ariaCell?.column === col) {
                    oldAriaCells.delete(id);
                } else {
                    ariaCell = new HeaderAriaCellCtrl(col, beans);
                }
                if (groupCtrl) {
                    const repeats = ariaCellsByGroup.get(group!);
                    if (repeats) {
                        repeats.push(ariaCell);
                    } else {
                        ariaCellsByGroup.set(group!, [ariaCell]);
                    }
                }
                let text: string | null | undefined;
                if (groupCtrl) {
                    text = (groupCtrl as HeaderGroupCellCtrl).getDisplayName();
                } else if (col === retainedColumn) {
                    text = this.getGroupNameAbove(col);
                }
                ariaCell.setText(text ?? '');
                ariaCells.set(id, ariaCell);
                cells.push(ariaCell);
            }
            while (ctrlIndex < laneEnd) {
                cells.push(allCtrls[ctrlIndex++]);
            }
            if (lane === 0) {
                this.cellsCentreStart = cells.length;
            } else if (lane === 1) {
                this.cellsRightStart = cells.length;
            }
        }

        for (let i = 0, len = allCtrls.length; i < len; ++i) {
            (allCtrls[i] as HeaderGroupCellCtrl).setHiddenFromAt(!placed.has(allCtrls[i]));
        }
        this.hasAccessibleCells = placed.size > 0;
        if (this.hasAccessibleCells) {
            this.ariaCells = ariaCells;
            this.ariaCellsByGroup = ariaCellsByGroup;
            this.cells = cells;
        } else {
            this.ariaCells = new Map();
            this.ariaCellsByGroup = new Map();
            this.cells = allCtrls;
            this.cellsCentreStart = this.centreStart;
            this.cellsRightStart = this.rightStart;
        }
    }

    /** The column the column header row keeps drawn outside the viewport because its header is focused. */
    private getColumnRowRetainedColumn(): AgColumn | null {
        const { focusSvc, visibleCols } = this.beans;
        const focused = focusSvc.focusedHeader;
        const column = focused?.column;
        if (
            focused?.headerRowIndex !== visibleCols.headerGroupRowCount ||
            !column ||
            !isColumn(column) ||
            !column.displayed
        ) {
            return null;
        }
        return column;
    }

    /** The name of `col`'s group at this row's level, for a column whose group this row does not draw. */
    private getGroupNameAbove(col: AgColumn): string | null {
        const rowIndex = this.rowIndex;
        let group = col.parent;
        while (group && group.getProvidedColumnGroup().getLevel() > rowIndex) {
            group = group.parent;
        }
        if (!group || group.isPadding() || group.getProvidedColumnGroup().getLevel() !== rowIndex) {
            return null;
        }
        return this.beans.colNames.getDisplayNameForColumnGroup(group, 'header');
    }

    /** Called by a group cell in this row when its name is set, for the aria cells repeating it. */
    public onGroupDisplayNameChanged(group: AgColumnGroup, displayName: string | null): void {
        const repeats = this.ariaCellsByGroup.get(group);
        for (let i = 0, len = repeats?.length ?? 0; i < len; ++i) {
            repeats![i].setText(displayName ?? '');
        }
    }

    /** Get the current header cell ctrls */
    public getHeaderCellCtrls(): AbstractHeaderCellCtrl[] {
        return this.allCtrls;
    }

    public getHeaderCellCtrl(column: AgColumn | AgColumnGroup): AbstractHeaderCellCtrl | undefined {
        const ctrl = this.ctrlsById?.get(column.getUniqueId());
        return ctrl?.column === column ? ctrl : undefined;
    }

    private recycleAndCreateHeaderCtrl(
        headerColumn: AgColumn | AgColumnGroup,
        currCtrls: Map<HeaderColumnId, AbstractHeaderCellCtrl>,
        oldCtrls?: Map<HeaderColumnId, AbstractHeaderCellCtrl>
    ): AbstractHeaderCellCtrl | undefined {
        // skip groups that have no displayed children. this can happen when the group is broken,
        // and this section happens to have nothing to display for the open / closed state.
        // (a broken group is one that is split, ie columns in the group have a non-group column
        // in between them)
        if (headerColumn.isEmptyGroup()) {
            return;
        }

        const idOfChild = headerColumn.getUniqueId();

        // if we already have this cell rendered, do nothing
        let headerCtrl: AbstractHeaderCellCtrl | undefined;
        if (oldCtrls) {
            headerCtrl = oldCtrls.get(idOfChild);
            oldCtrls.delete(idOfChild);
        }

        // it's possible there is a new Column with the same ID, but it's for a different Column.
        // this is common with pivoting, where the pivot cols change, but the id's are still pivot_0,
        // pivot_1 etc. so if new col but same ID, need to remove the old col here first as we are
        // about to replace it in the this.headerComps map.
        const forOldColumn = headerCtrl && headerCtrl.column != headerColumn;
        if (forOldColumn) {
            this.destroyBean(headerCtrl);
            headerCtrl = undefined;
        }

        if (headerCtrl == null) {
            switch (this.type) {
                case 'filter': {
                    headerCtrl = this.createBean(
                        this.beans.registry.createDynamicBean<HeaderFilterCellCtrl>(
                            'headerFilterCellCtrl',
                            true,
                            headerColumn as AgColumn,
                            this
                        )!
                    );
                    break;
                }
                case 'group':
                    headerCtrl = this.createBean(
                        this.beans.registry.createDynamicBean<HeaderGroupCellCtrl>(
                            'headerGroupCellCtrl',
                            true,
                            headerColumn as AgColumnGroup,
                            this
                        )!
                    );
                    break;
                default:
                    headerCtrl = this.createBean(new HeaderCellCtrl(headerColumn as AgColumn, this));
                    break;
            }
        }
        currCtrls.set(idOfChild, headerCtrl);
        return headerCtrl;
    }

    public focusHeader(column: AgColumn | AgColumnGroup, event?: KeyboardEvent): boolean {
        const ctrl = this.allCtrls.find((ctrl) => ctrl.column == column);

        if (!ctrl) {
            return false;
        }

        const focused = ctrl.focus(event);

        return focused;
    }

    public override destroy(): void {
        this.allCtrls = this.destroyBeans(this.allCtrls);
        this.cells = [];
        this.ariaCells.clear();
        this.ariaCellsByGroup.clear();
        this.ctrlsById = undefined;
        this.comp = null;
        destroyCompBean(this);
        super.destroy();
    }
}
