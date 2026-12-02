import { _addManagedElementListeners } from 'ag-stack';

import type { ColumnMoveService } from '../../columnMove/columnMoveService';
import { BeanStub } from '../../context/beanStub';
import type { AgColumn } from '../../entities/agColumn';
import type { AgColumnGroup } from '../../entities/agColumnGroup';
import type { FocusService } from '../../focusService';
import type { ScrollPartner } from '../../gridBodyComp/gridBodyScrollFeature';
import type { HeaderPosition } from '../../interfaces/iHeaderPosition';
import type { AbstractHeaderCellCtrl } from '../cells/abstractCell/abstractHeaderCellCtrl';
import type { HeaderFilterCellCtrl } from '../cells/floatingFilter/headerFilterCellCtrl';
import type { HeaderRowType } from '../row/headerRowComp';
import { HeaderRowCtrl } from '../row/headerRowCtrl';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export interface IHeaderRowsComp {
    setViewportScrollLeft(left: number): void;
    setCtrls(ctrls: HeaderRowCtrl[]): void;
}

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class HeaderRowContainerCtrl extends BeanStub implements ScrollPartner {
    public comp: IHeaderRowsComp;
    private includeFloatingFilter: boolean = false;

    private filtersRowCtrl: HeaderRowCtrl | undefined;
    /** Whether the column headers show their formula reference: a formula cell is being edited. Read by new cells. */
    public formulaRefsShown = false;
    private columnsRowCtrl: HeaderRowCtrl | undefined;
    private groupsRowCtrls: HeaderRowCtrl[] = [];
    /** The last width pushed here, so a group or floating-filter row arriving later can size itself from
     *  it rather than ask the grid body to recompute. `null` until the first push. */
    public rowWidth: number | null = null;
    public eViewport: HTMLElement;

    public setComp(comp: IHeaderRowsComp, eGui: HTMLElement, eScrollViewport: HTMLElement = eGui): void {
        this.comp = comp;
        this.eViewport = eScrollViewport;

        const { ctrlsSvc, colModel, colMoves } = this.beans;

        this.setupDragAndDrop(colMoves, eGui);

        const onDisplayedColsChanged = this.refresh.bind(this, true);
        this.addManagedEventListeners({
            displayedColumnsChanged: onDisplayedColsChanged,
            advancedFilterEnabledChanged: onDisplayedColsChanged,
        });

        ctrlsSvc.register('headerRowContainerCtrl', this);

        if (colModel.ready) {
            this.refresh();
        }
    }

    /** A cell edit started or stopped: column headers show their formula reference while a formula cell is edited. */
    public onCellEditingChanged(started: boolean): void {
        const shown =
            started &&
            !!this.beans.editModelSvc
                ?.getEditPositions()
                ?.some((position) => (position.column as AgColumn).allowFormula);
        // the cells are walked only when the answer flips: an edit of a plain cell walks none
        if (shown === this.formulaRefsShown) {
            return;
        }
        this.formulaRefsShown = shown;
        this.columnsRowCtrl?.setFormulaRefsShown(shown);
    }

    /** Pushed by `GridBodyCtrl.updateWidths`. Walks the fields rather than `getAllCtrls`, which
     *  allocates, because this runs on every column width change. */
    public setRowWidths(width: number): void {
        // Several events report one column change, and a row created later reads `rowWidth` itself.
        if (width === this.rowWidth) {
            return;
        }
        this.rowWidth = width;
        const groupsRowCtrls = this.groupsRowCtrls;
        for (let i = 0, len = groupsRowCtrls.length; i < len; ++i) {
            groupsRowCtrls[i].setRowWidth(width);
        }
        this.columnsRowCtrl?.setRowWidth(width);
        this.filtersRowCtrl?.setRowWidth(width);
    }

    public refreshCellPositions(): void {
        const groupsRowCtrls = this.groupsRowCtrls;
        for (let i = 0, len = groupsRowCtrls.length; i < len; ++i) {
            groupsRowCtrls[i].refreshCellPositions();
        }
        this.columnsRowCtrl?.refreshCellPositions();
        this.filtersRowCtrl?.refreshCellPositions();
    }

    /** Called by the visible columns with the columns that left or reached a pinned edge, null where none did. */
    public refreshPinnedEdgeCells(
        fromLastLeft: AgColumn | null,
        toLastLeft: AgColumn | null,
        fromFirstRight: AgColumn | null,
        toFirstRight: AgColumn | null
    ): void {
        const columnsRowCtrl = this.columnsRowCtrl;
        if (columnsRowCtrl) {
            columnsRowCtrl.refreshPinnedEdges(fromLastLeft);
            columnsRowCtrl.refreshPinnedEdges(toLastLeft);
            columnsRowCtrl.refreshPinnedEdges(fromFirstRight);
            columnsRowCtrl.refreshPinnedEdges(toFirstRight);
        }
    }

    public getAllCtrls(): HeaderRowCtrl[] {
        const res: HeaderRowCtrl[] = [...this.groupsRowCtrls];

        if (this.columnsRowCtrl) {
            res.push(this.columnsRowCtrl);
        }

        if (this.filtersRowCtrl) {
            res.push(this.filtersRowCtrl);
        }

        return res;
    }

    public refresh(keepColumns = false): void {
        const { focusSvc, filterManager, visibleCols } = this.beans;
        let sequence = 0;
        const focusedHeaderPosition = focusSvc.getFocusHeaderToUseAfterRefresh();

        const refreshColumnGroups = () => {
            const groupRowCount = visibleCols.headerGroupRowCount;

            sequence = groupRowCount;

            if (!keepColumns) {
                this.groupsRowCtrls = this.destroyBeans(this.groupsRowCtrls);
            }

            const currentGroupCount = this.groupsRowCtrls.length;
            if (currentGroupCount === groupRowCount) {
                return;
            }

            if (currentGroupCount > groupRowCount) {
                for (let i = groupRowCount; i < currentGroupCount; i++) {
                    this.destroyBean(this.groupsRowCtrls[i]);
                }
                this.groupsRowCtrls.length = groupRowCount;
                return;
            }

            for (let i = currentGroupCount; i < groupRowCount; i++) {
                const ctrl = this.createBean(new HeaderRowCtrl(i, 'group'));
                this.groupsRowCtrls.push(ctrl);
            }
        };

        const refreshColumns = () => {
            const rowIndex = sequence++;
            if (this.columnsRowCtrl == null || !keepColumns) {
                this.columnsRowCtrl = this.destroyBean(this.columnsRowCtrl);
                this.columnsRowCtrl = this.createBean(new HeaderRowCtrl(rowIndex, 'column'));
            } else if (this.columnsRowCtrl.rowIndex !== rowIndex) {
                this.columnsRowCtrl.setRowIndex(rowIndex);
            }
        };

        const refreshFilters = () => {
            this.includeFloatingFilter = !!filterManager?.hasFloatingFilters();

            const destroyPreviousComp = () => {
                this.filtersRowCtrl = this.destroyBean(this.filtersRowCtrl);
            };

            if (!this.includeFloatingFilter) {
                destroyPreviousComp();
                return;
            }

            if (!keepColumns) {
                destroyPreviousComp();
            }

            const rowIndex = sequence++;

            if (this.filtersRowCtrl) {
                const rowIndexMismatch = this.filtersRowCtrl.rowIndex !== rowIndex;
                if (rowIndexMismatch) {
                    this.filtersRowCtrl.setRowIndex(rowIndex);
                }
            } else {
                this.filtersRowCtrl = this.createBean(new HeaderRowCtrl(rowIndex, 'filter'));
            }
        };

        const oldCtrls = this.getAllCtrls();

        refreshColumnGroups();
        refreshColumns();
        refreshFilters();

        const allCtrls = this.getAllCtrls();
        this.comp.setCtrls(allCtrls);

        this.restoreFocusOnHeader(focusSvc, focusedHeaderPosition);

        // Re-size the header when the row types change, not only their count (e.g. [column, filter] -> [group, column])
        if (oldCtrls.length !== allCtrls.length || oldCtrls.some((ctrl, i) => ctrl.type !== allCtrls[i].type)) {
            this.beans.eventSvc.dispatchEvent({
                type: 'headerRowsChanged',
            });
        }
    }

    public getHeaderCtrlForColumn(column: AgColumn | AgColumnGroup): AbstractHeaderCellCtrl | undefined {
        const findCtrl = (ctrl: HeaderRowCtrl | undefined) =>
            ctrl?.getHeaderCellCtrls().find((ctrl) => ctrl.column === column);

        if (column.isColumn) {
            return findCtrl(this.columnsRowCtrl);
        }

        if (this.groupsRowCtrls.length === 0) {
            return;
        }

        for (let i = 0; i < this.groupsRowCtrls.length; i++) {
            const ctrl = findCtrl(this.groupsRowCtrls[i]);

            if (ctrl) {
                return ctrl;
            }
        }
    }

    public getFloatingFilterCtrlForColumn(column: AgColumn): HeaderFilterCellCtrl | undefined {
        return this.filtersRowCtrl?.getHeaderCellCtrl(column) as HeaderFilterCellCtrl | undefined;
    }

    public getHtmlElementForColumnHeader(column: AgColumn | AgColumnGroup): HTMLElement | null {
        return this.getHeaderCtrlForColumn(column)?.eGui ?? null;
    }

    public getRowType(rowIndex: number): HeaderRowType | undefined {
        return this.getAllCtrls()[rowIndex]?.type;
    }

    public focusHeader(rowIndex: number, column: AgColumn | AgColumnGroup, event?: KeyboardEvent): boolean {
        const allCtrls = this.getAllCtrls();
        const ctrl = allCtrls[rowIndex];
        if (!ctrl) {
            return false;
        }

        return ctrl.focusHeader(column, event);
    }

    public getGroupRowCount(): number {
        return this.groupsRowCtrls.length;
    }

    public getGroupRowCtrlAtIndex(index: number): HeaderRowCtrl {
        return this.groupsRowCtrls[index];
    }

    public getRowCount(): number {
        return this.groupsRowCtrls.length + (this.columnsRowCtrl ? 1 : 0) + (this.filtersRowCtrl ? 1 : 0);
    }

    public setHorizontalScroll(offset: number): void {
        this.comp.setViewportScrollLeft(offset);
    }

    public onScrollCallback(fn: () => void): void {
        _addManagedElementListeners(this, this.eViewport, { scroll: fn });
    }

    public override destroy(): void {
        this.filtersRowCtrl = this.destroyBean(this.filtersRowCtrl);

        this.columnsRowCtrl = this.destroyBean(this.columnsRowCtrl);

        this.groupsRowCtrls = this.destroyBeans(this.groupsRowCtrls);

        super.destroy();
    }

    private setupDragAndDrop(colMoves: ColumnMoveService | undefined, dropContainer: HTMLElement): void {
        const bodyDropTarget = colMoves?.createBodyDropTarget(dropContainer);
        if (bodyDropTarget) {
            this.createManagedBean(bodyDropTarget);
        }
    }

    private restoreFocusOnHeader(focusSvc: FocusService, position: HeaderPosition | null): void {
        if (!position) {
            return;
        }

        focusSvc.focusHeaderPosition({ headerPosition: position, scroll: false });
    }
}
