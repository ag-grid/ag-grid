import type { AgEvent } from 'ag-stack';

import type { GridApi } from '../api/gridApi';
import { _setColGroupOpen } from '../columns/columnGroups/columnGroupState';
import { _applyColumnState } from '../columns/columnStateUtils';
import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type {
    AlignedGridColumnEvent,
    AlignedGridScrollEvent,
    BodyScrollEvent,
    ColumnEvent,
    ColumnGroupOpenedEvent,
    ColumnResizedEvent,
} from '../events';
import type { AlignedGrid } from '../interfaces/iAlignedGrid';
import type { WithoutGridCommon } from '../interfaces/iCommon';

export class AlignedGridsService extends BeanStub implements NamedBean {
    beanName = 'alignedGridsSvc' as const;

    // flag to mark if we are consuming. to avoid cyclic events (ie other grid firing back to master
    // while processing a master event) we mark this if consuming an event, and if we are, then
    // we don't fire back any events.
    private consuming = false;

    private getAlignedGridApis(): GridApi[] {
        let alignedGrids = this.gos.get('alignedGrids') ?? [];
        const isCallbackConfig = typeof alignedGrids === 'function';
        if (typeof alignedGrids === 'function') {
            alignedGrids = alignedGrids();
        }
        const apis = alignedGrids
            .map((alignedGrid) => {
                if (!alignedGrid) {
                    this.error(18);
                    if (!isCallbackConfig) {
                        this.error(20);
                    }
                    return;
                }
                if (this.isGridApi(alignedGrid)) {
                    return alignedGrid;
                }
                // Extract the GridApi from a ref or component
                const refOrComp = alignedGrid;
                if ('current' in refOrComp) {
                    return refOrComp.current?.api;
                }

                if (!refOrComp.api) {
                    this.error(19);
                }
                return refOrComp.api;
            })
            .filter((api) => !!api && !api.isDestroyed());

        return apis as GridApi[];
    }

    private isGridApi(ref: AlignedGrid): ref is GridApi {
        return !!ref && !!(ref as GridApi).dispatchEvent;
    }

    public postConstruct(): void {
        const fireColumnEvent = this.fireColumnEvent.bind(this);
        this.addManagedEventListeners({
            columnMoved: fireColumnEvent,
            columnVisible: fireColumnEvent,
            columnPinned: fireColumnEvent,
            columnGroupOpened: fireColumnEvent,
            columnResized: fireColumnEvent,
            bodyScroll: this.fireScrollEvent.bind(this),
            alignedGridColumn: ({ event }) => this.onColumnEvent(event),
            alignedGridScroll: ({ event }) => this.onScrollEvent(event),
        });
    }

    // common logic across all the fire methods
    private fireEvent(event: WithoutGridCommon<AlignedGridColumnEvent | AlignedGridScrollEvent>): void {
        // if we are already consuming, then we are acting on an event from a master,
        // so we don't cause a cyclic firing of events
        if (this.consuming) {
            return;
        }

        for (const api of this.getAlignedGridApis()) {
            if (api.isDestroyed()) {
                continue;
            }
            api.dispatchEvent(event);
        }
    }

    // common logic across all consume methods. very little common logic, however extracting
    // guarantees consistency across the methods.
    private onEvent(callback: () => void): void {
        this.consuming = true;
        try {
            callback();
        } finally {
            this.consuming = false;
        }
    }

    private fireColumnEvent(columnEvent: ColumnEvent | ColumnGroupOpenedEvent): void {
        this.fireEvent({
            type: 'alignedGridColumn',
            event: columnEvent,
        });
    }

    private fireScrollEvent(scrollEvent: BodyScrollEvent): void {
        if (scrollEvent.direction !== 'horizontal') {
            return;
        }
        this.fireEvent({
            type: 'alignedGridScroll',
            event: scrollEvent,
        });
    }

    private onScrollEvent(event: BodyScrollEvent): void {
        this.onEvent(() => {
            this.beans.ctrlsSvc.getScrollFeature().setHorizontalScrollPosition(event.left, true);
        });
    }

    public onColumnEvent(event: AgEvent): void {
        this.onEvent(() => {
            switch (event.type) {
                case 'columnMoved':
                case 'columnVisible':
                case 'columnPinned':
                case 'columnResized': {
                    this.processColumnEvent(event as ColumnEvent);
                    break;
                }
                case 'columnGroupOpened': {
                    this.processGroupOpenedEvent(event as ColumnGroupOpenedEvent);
                    break;
                }
                case 'columnPivotChanged':
                    // we cannot support pivoting with aligned grids as the columns will be out of sync as the
                    // grids will have columns created based on the row data of the grid.
                    this.warn(21);
                    break;
            }
        });
    }

    private processGroupOpenedEvent(groupOpenedEvent: ColumnGroupOpenedEvent): void {
        const beans = this.beans;
        const colsGroupsById = beans.colModel.colsGroupsById;
        for (const masterGroup of groupOpenedEvent.columnGroups) {
            // likewise for column group
            let otherColumnGroup: AgProvidedColumnGroup | undefined;

            if (masterGroup) {
                otherColumnGroup = colsGroupsById.get(masterGroup.getGroupId());
            }

            if (masterGroup && !otherColumnGroup) {
                continue;
            }

            _setColGroupOpen(beans, otherColumnGroup, masterGroup.isExpanded(), 'alignedGridChanged');
        }
    }

    private processColumnEvent(colEvent: ColumnEvent): void {
        // the column in the event is from the master grid. need to
        // look up the equivalent from this (other) grid
        const masterColumn = colEvent.column;
        let otherColumn: AgColumn | undefined;

        const beans = this.beans;
        const { colResize, colModel, scrollVisibleSvc } = beans;
        if (masterColumn) {
            otherColumn = colModel.getNonPivotCol(masterColumn.getColId());
        }
        // if event was with respect to a master column, that is not present in this
        // grid, then we ignore the event
        if (masterColumn && !otherColumn) {
            return;
        }

        switch (colEvent.type) {
            case 'columnMoved':
                // when the user moves columns via applyColumnState, we can't depend on moving specific columns
                // to an index, as there maybe be many indexes columns moved to (as wasn't result of a mouse drag).
                // so only way to be sure is match the order of all columns using Column State.
                {
                    const srcColState = colEvent.api.getColumnState();
                    const destColState = srcColState.map((s) => ({ colId: s.colId }));
                    _applyColumnState(beans, { state: destColState, applyOrder: true }, 'alignedGridChanged');
                }
                break;
            case 'columnVisible':
                // when the user changes visibility via applyColumnState, we can't depend on visibility flag in event
                // as there maybe be mix of true/false (as wasn't result of a mouse click to set visiblity).
                // so only way to be sure is match the visibility of all columns using Column State.
                {
                    const srcColState = colEvent.api.getColumnState();
                    const destColState = srcColState.map((s) => ({ colId: s.colId, hide: s.hide }));
                    _applyColumnState(beans, { state: destColState }, 'alignedGridChanged');
                }
                break;
            case 'columnPinned':
                {
                    const srcColState = colEvent.api.getColumnState();
                    const destColState = srcColState.map((s) => ({ colId: s.colId, pinned: s.pinned }));
                    _applyColumnState(beans, { state: destColState }, 'alignedGridChanged');
                }
                break;
            case 'columnResized': {
                const { flexColumns, finished } = colEvent as ColumnResizedEvent;
                const masterColumns = colEvent.columns as AgColumn[];
                // a bounded resize or a flex pass sets `flexColumns`; for anything else, re-flex them all here
                const isResize = flexColumns != null;
                // the other grid lists the cols its pass re-flexed last; any before them it resized itself
                const resizedCount = isResize ? masterColumns.length - flexColumns.length : 0;
                const columns: AgColumn[] = [];
                const widths: number[] = [];
                // the cols the other grid resized bound this grid's flex pass as they bounded its own
                let resizingCols: AgColumn[] | undefined = isResize ? columns : undefined;
                let flexCleared = false;
                for (let i = 0, len = masterColumns.length; i < len; ++i) {
                    const column = masterColumns[i];
                    const flexedThere = isCenterFlex(column);
                    // resized there yet still flexing, so it kept its width
                    const held = flexedThere && i < resizedCount;
                    const flexed = flexedThere && !held;
                    const col = column === masterColumn ? otherColumn : colModel.getNonPivotCol(column.colId);
                    if (!col) {
                        continue;
                    }
                    if (held && isCenterFlex(col)) {
                        // here too it keeps its width and flex, and bounds the pass as it bounded the other grid's
                        if (resizingCols === columns) {
                            resizingCols = columns.slice();
                        }
                        resizingCols!.push(col);
                        continue;
                    }
                    if (isFlexedHere(column, col, flexed, isResize)) {
                        continue;
                    }
                    // ownership travels with the width, else auto-sizing here undoes the other grid's user resize
                    col.setUserSized(column.isUserSized());
                    // a copied width is a fixed one, even where it leaves this col's width as it was
                    flexCleared ||= col.flex != null;
                    col.flex = null;
                    if (flexed && resizingCols === columns) {
                        // flexed there and fixed here: its width is copied, but it bounds nothing
                        resizingCols = columns.slice();
                    } else if (!flexed && resizingCols !== columns) {
                        resizingCols?.push(col);
                    }
                    columns.push(col);
                    widths.push(column.actualWidth);
                }
                if (flexCleared) {
                    // no width may change with it: the grid state reads it as the resize's update ends
                    beans.syncSvc.changes.columnState = true;
                }
                if (columns.length !== 0) {
                    // copied widths apply at once, ending a width animation of this grid's own
                    beans.colAnimation?.cancelWidthAnimation();
                }
                colResize?.setClampedColumnWidths(columns, widths, finished, 'alignedGridChanged', resizingCols);
                break;
            }
        }
        const isVerticalScrollShowing = scrollVisibleSvc.isVerticalScrollShowing();
        for (const api of this.getAlignedGridApis()) {
            api.setGridOption('alwaysShowVerticalScroll', isVerticalScrollShowing);
        }
    }
}

function isCenterFlex(col: AgColumn): boolean {
    return (col.flex ?? 0) > 0 && col.pinnedLane === 1;
}

/** Whether this grid's own flex pass sizes `other` as the other grid's sized `column`, so its width is not copied. */
function isFlexedHere(column: AgColumn, other: AgColumn, flexedThere: boolean, isResize: boolean): boolean {
    return flexedThere && (isResize || other.flex === column.flex) && isCenterFlex(other);
}
