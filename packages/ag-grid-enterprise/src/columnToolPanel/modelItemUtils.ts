import type {
    AgColumn,
    AgProvidedColumnGroup,
    BeanCollection,
    ColumnEventType,
    ColumnState,
    DragItem,
    GridDragSource,
    IAggFunc,
    IColumnStateUpdateStrategy,
} from 'ag-grid-community';
import { DragSourceType, isProvidedColumnGroup } from 'ag-grid-community';

import type { ColumnModelItem } from './columnModelItem';
import { isDeferredMode, refreshDeferredToolPanelUi } from './toolPanelDeferredUiUtils';
import type { ColumnStateUpdateParams } from './updates/columnStateUpdateTypes';

export function selectAllChildren(
    beans: BeanCollection,
    colTree: ColumnModelItem[],
    selectAllChecked: boolean,
    eventType: ColumnEventType,
    params: ColumnStateUpdateParams
): void {
    const cols = extractAllLeafColumns(colTree);
    setAllColumns(beans, cols, selectAllChecked, eventType, params);
}

export function setAllColumns(
    beans: BeanCollection,
    cols: AgColumn[],
    selectAllChecked: boolean,
    eventType: ColumnEventType,
    params: ColumnStateUpdateParams
): void {
    const updateStrategy = beans.columnStateUpdateStrategy;
    const isPivotMode = updateStrategy.getPivotMode(isDeferredMode(params));

    if (isPivotMode) {
        setAllPivot(beans, cols, selectAllChecked, eventType, params);
    } else {
        setAllVisible(beans, cols, selectAllChecked, eventType, params);
    }
}

function extractAllLeafColumns(allItems: ColumnModelItem[]): AgColumn[] {
    const res: AgColumn[] = [];

    const recursiveFunc = (items: ColumnModelItem[]) => {
        for (const item of items) {
            if (!item.passesFilter) {
                continue;
            }
            if (item.group) {
                recursiveFunc(item.children);
            } else {
                res.push(item.column);
            }
        }
    };

    recursiveFunc(allItems);

    return res;
}

function setAllVisible(
    beans: BeanCollection,
    columns: AgColumn[],
    visible: boolean,
    eventType: ColumnEventType,
    params: ColumnStateUpdateParams
): void {
    const updateStrategy = beans.columnStateUpdateStrategy;
    const colStateItems: ColumnState[] = [];

    for (const col of columns) {
        if (col.colDef.lockVisible) {
            continue;
        }
        if (updateStrategy.isColumnVisibleInToolPanel(isDeferredMode(params), col) !== visible) {
            colStateItems.push({
                colId: col.getId(),
                hide: !visible,
            });
        }
    }

    updateStrategy.applyColumnState(isDeferredMode(params), colStateItems, eventType);
    refreshDeferredToolPanelUi(beans, params);
}

function setAllPivot(
    beans: BeanCollection,
    columns: AgColumn[],
    value: boolean,
    eventType: ColumnEventType,
    params: ColumnStateUpdateParams
): void {
    setAllPivotActive(beans, columns, value, eventType, params);
}

function setAllPivotActive(
    beans: BeanCollection,
    columns: AgColumn[],
    value: boolean,
    eventType: ColumnEventType,
    params: ColumnStateUpdateParams
): void {
    const updateStrategy = beans.columnStateUpdateStrategy;
    const colStateItems: ColumnState[] = [];

    const turnOnAction = (col: AgColumn) => {
        // don't change any column that's already got a function active
        if (updateStrategy.isColumnSelectedInPivotModeToolPanel(isDeferredMode(params), col)) {
            return;
        }

        if (col.isAllowValue()) {
            const aggFunc = typeof col.aggFunc === 'string' ? col.aggFunc : beans.aggFuncSvc?.getDefaultAggFunc(col);
            colStateItems.push({
                colId: col.getId(),
                aggFunc: aggFunc,
            });
        } else if (col.isAllowRowGroup()) {
            colStateItems.push({
                colId: col.getId(),
                rowGroup: true,
            });
        } else if (col.isAllowPivot()) {
            colStateItems.push({
                colId: col.getId(),
                pivot: true,
            });
        }
    };

    const turnOffAction = (col: AgColumn) => {
        const isActive = updateStrategy.isColumnSelectedInPivotModeToolPanel(isDeferredMode(params), col);
        if (isActive) {
            colStateItems.push({
                colId: col.getId(),
                pivot: false,
                rowGroup: false,
                aggFunc: null,
            });
        }
    };

    const action = value ? turnOnAction : turnOffAction;

    columns.forEach(action);

    updateStrategy.applyColumnState(isDeferredMode(params), colStateItems, eventType);
    refreshDeferredToolPanelUi(beans, params);
}

function updateColumns(
    beans: BeanCollection,
    params: {
        columns: AgColumn[];
        visibleState?: { [key: string]: boolean };
        pivotState?: {
            [key: string]: {
                pivot?: boolean;
                rowGroup?: boolean;
                aggFunc?: string | IAggFunc | null;
            };
        };
        eventType: ColumnEventType;
    } & ColumnStateUpdateParams
): void {
    const { columns, visibleState, pivotState, eventType } = params;
    const updateStrategy = beans.columnStateUpdateStrategy;
    const isPivotMode = updateStrategy.getPivotMode(isDeferredMode(params));
    const state: ColumnState[] = columns.map((column) => {
        const colId = column.colId;
        if (isPivotMode) {
            const pivotStateForColumn = pivotState?.[colId];
            return {
                colId,
                pivot: pivotStateForColumn?.pivot,
                rowGroup: pivotStateForColumn?.rowGroup,
                aggFunc: pivotStateForColumn?.aggFunc,
            };
        } else {
            return {
                colId,
                hide: !visibleState?.[colId],
            };
        }
    });
    updateStrategy.applyColumnState(isDeferredMode(params), state, eventType);
    refreshDeferredToolPanelUi(beans, params);
}

function createPivotState(column: AgColumn): {
    pivot?: boolean;
    rowGroup?: boolean;
    aggFunc?: string | IAggFunc | null;
} {
    return {
        pivot: column.isPivotActive(),
        rowGroup: column.isRowGroupActive(),
        aggFunc: column.isValueActive() ? column.aggFunc : undefined,
    };
}

function createPivotStateForToolPanel(
    column: AgColumn,
    updateStrategy: IColumnStateUpdateStrategy,
    deferApply: boolean
): {
    pivot?: boolean;
    rowGroup?: boolean;
    aggFunc?: string | IAggFunc | null;
} {
    if (!deferApply) {
        return createPivotState(column);
    }

    const rowGroup = updateStrategy.getRowGroupColumns(deferApply).includes(column);
    const pivot = updateStrategy.getPivotColumns(deferApply).includes(column);
    const value = updateStrategy.getValueColumns(deferApply).includes(column);

    return {
        pivot,
        rowGroup,
        aggFunc: value ? updateStrategy.getColumnAggFunc(deferApply, column) : undefined,
    };
}

export const getCurrentColumnsBeingMoved = (column: AgColumn | AgProvidedColumnGroup | null): AgColumn[] => {
    if (isProvidedColumnGroup(column)) {
        return column.getLeafColumns();
    }
    return column ? [column] : [];
};

/** A columns tool panel item, which a drag out of the grid unticks. */
export interface ToolPanelDragOutItem {
    getDisplayName(): string | null;
    isSelectable(): boolean;
    isSelected(): boolean | undefined;
    onChangeCommon(nextState: boolean): void;
}

/** Registers a columns tool panel item's drag source: a drag out of the grid unticks the item, back in restores it. */
export function addToolPanelDragSource(
    beans: BeanCollection,
    item: ToolPanelDragOutItem,
    eDragHandle: Element,
    column: AgColumn | AgProvidedColumnGroup,
    eventType: ColumnEventType,
    params: ColumnStateUpdateParams
): GridDragSource {
    const { gos, eventSvc, dragAndDrop } = beans;
    const deferred = isDeferredMode(params);
    if (deferred) {
        // the horizontal drop zones refuse a drag so marked; icons are HTML or SVG elements, both with `dataset`
        (eDragHandle as HTMLElement | SVGElement).dataset.columnToolPanelDeferred = '';
    }
    // both set by onDragStarted, which the drag service calls before anything here reads them
    let hideColumnOnExit = false;
    // leaving the grid unticks the item, so a read-only or unticked one shows it changes nothing
    let exitHides = false;
    const dragSource: GridDragSource = {
        type: DragSourceType.ToolPanel,
        eElement: eDragHandle,
        dragItemName: () => item.getDisplayName(),
        getDefaultIconName: () => (exitHides ? 'hide' : 'notAllowed'),
        getDragItem: () => {
            const columns = getCurrentColumnsBeingMoved(column);
            const visibleState: { [key: string]: boolean } = Object.create(null);
            const pivotState: NonNullable<DragItem['pivotState']> = Object.create(null);
            const updateStrategy = beans.columnStateUpdateStrategy;
            for (const col of columns) {
                const colId = col.colId;
                visibleState[colId] = col.isVisible();
                pivotState[colId] = createPivotStateForToolPanel(col, updateStrategy, deferred);
            }
            return { columns, visibleState, pivotState };
        },
        onDragStarted: () => {
            hideColumnOnExit = !deferred && !gos.get('suppressDragLeaveHidesColumns');
            exitHides = false;
            eventSvc.dispatchEvent({ type: 'columnPanelItemDragStart', column });
        },
        onDragStopped: () => eventSvc.dispatchEvent({ type: 'columnPanelItemDragEnd' }),
        onGridEnter: (dragItem: DragItem | null) => {
            if (!hideColumnOnExit) {
                return;
            }
            // when dragged into the grid, restore the state that was active pre-drag
            updateColumns(beans, {
                columns: getCurrentColumnsBeingMoved(column),
                visibleState: dragItem?.visibleState,
                pivotState: dragItem?.pivotState,
                eventType,
                buttons: params.buttons,
            });
        },
        onGridExit: () => {
            // unticked as it leaves: a column the grid showed meanwhile is hidden again
            if (hideColumnOnExit) {
                exitHides = item.isSelectable() && item.isSelected() !== false;
                // as unticking does, which in pivot mode removes the column's functions rather than hiding it
                item.onChangeCommon(false);
            }
        },
    };

    dragAndDrop!.addDragSource(dragSource, true);
    return dragSource;
}
