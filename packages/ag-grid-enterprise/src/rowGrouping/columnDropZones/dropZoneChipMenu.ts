import type { LocaleTextFunc } from 'ag-stack';

import type {
    AgColumn,
    BeanCollection,
    DefaultColumnDropZoneMenuItem,
    IconName,
    MenuItemDef,
    ShowValuesAs,
    ShowValuesAsType,
    SortDirection,
} from 'ag-grid-community';
import { _createIconNoSpan, _isSortTypeAvailable } from 'ag-grid-community';

import type { ColumnToolPanel } from '../../columnToolPanel/columnToolPanel';
import { createAggregationSubMenu } from '../../menu/aggregationSubMenu';
import { MENU_ITEM_SEPARATOR, _normaliseSeparators } from '../../menu/menuSeparators';
import type { TDropZone } from './baseDropZonePanel';

export type ChipMenuItem = DefaultColumnDropZoneMenuItem | MenuItemDef;

/** The chip's state, read once when its menu is built. */
export interface ChipMenuParams {
    beans: BeanCollection;
    column: AgColumn;
    zone: TDropZone;
    horizontal: boolean;
    deferMode: boolean;
    isEditable: boolean;
    /** The direction the chip's sort indicator shows. */
    sortDirection: SortDirection;
}

/** What the chip's menu items do; they must not hold on to the chip, which a model change destroys. */
export interface ChipMenuActions {
    sort(direction: SortDirection): void;
    moveTo(target: TDropZone): void;
    canMove(isPrevious: boolean): boolean;
    move(isPrevious: boolean): void;
    remove(): void;
    setAggFunc(func: string): void;
    setShowValuesAs(selection: ShowValuesAsType | ShowValuesAs | null): void;
}

const SORT_ITEMS = new Map<DefaultColumnDropZoneMenuItem, { label: string; icon: IconName; direction: SortDirection }>([
    ['sortAscending', { label: 'Sort Ascending', icon: 'sortAscending', direction: 'asc' }],
    ['sortDescending', { label: 'Sort Descending', icon: 'sortDescending', direction: 'desc' }],
    ['sortUnSort', { label: 'Clear Sort', icon: 'sortUnSort', direction: null }],
]);

const MOVE_TO_ITEMS = new Map<DefaultColumnDropZoneMenuItem, { label: string; icon: IconName; target: TDropZone }>([
    ['moveToRowGroups', { label: 'Move to Row Groups', icon: 'rowGroupPanel', target: 'rowGroup' }],
    ['moveToValues', { label: 'Move to Values', icon: 'valuePanel', target: 'aggregation' }],
    ['moveToColumnLabels', { label: 'Move to Column Labels', icon: 'pivotPanel', target: 'pivot' }],
]);

const TOOL_PANEL_SUPPRESS_PARAMS: Record<TDropZone, 'suppressRowGroups' | 'suppressValues' | 'suppressPivots'> = {
    rowGroup: 'suppressRowGroups',
    aggregation: 'suppressValues',
    pivot: 'suppressPivots',
};

/** The built-in items that apply to the chip, in default order. */
function getDefaultChipMenuItems(params: ChipMenuParams): DefaultColumnDropZoneMenuItem[] {
    const items: DefaultColumnDropZoneMenuItem[] = [
        ...getSortItems(params),
        MENU_ITEM_SEPARATOR,
        ...getValueItems(params),
        MENU_ITEM_SEPARATOR,
        ...getMoveToItems(params),
        MENU_ITEM_SEPARATOR,
        ...getChipMoveItems(params).keys(),
        MENU_ITEM_SEPARATOR,
        'removeField',
    ];
    _normaliseSeparators(items, MENU_ITEM_SEPARATOR);
    return items;
}

/** The chip's menu: the `getColumnDropZoneMenuItems` result, keeping only the built-in items that apply. */
export function resolveChipMenuItems(params: ChipMenuParams): ChipMenuItem[] {
    const { beans, column, zone } = params;
    const defaultItems = getDefaultChipMenuItems(params);
    const applicable = new Set<DefaultColumnDropZoneMenuItem>(defaultItems);
    const items =
        beans.gos.getCallback('getColumnDropZoneMenuItems')?.({ column, source: zone, defaultItems }) ?? defaultItems;
    const menuItems = items.filter(
        (item) => typeof item !== 'string' || item === MENU_ITEM_SEPARATOR || applicable.has(item)
    );
    _normaliseSeparators(menuItems, MENU_ITEM_SEPARATOR);
    return menuItems;
}

export function createChipMenuItemDefs(
    items: ChipMenuItem[],
    params: ChipMenuParams,
    actions: ChipMenuActions,
    translate: LocaleTextFunc
): (MenuItemDef | 'separator')[] {
    const { beans, column, deferMode, isEditable } = params;
    const strategy = beans.columnStateUpdateStrategy;
    const moveItems = getChipMoveItems(params);
    const icon = (name: IconName) => _createIconNoSpan(name, beans, column);

    return items.map<MenuItemDef | 'separator'>((item) => {
        if (typeof item !== 'string' || item === MENU_ITEM_SEPARATOR) {
            return item;
        }
        if (item === 'removeField') {
            return {
                name: translate('removeField', 'Remove Field'),
                icon: icon('cancel'),
                disabled: !isEditable,
                action: () => actions.remove(),
            };
        }
        const sortItem = SORT_ITEMS.get(item);
        if (sortItem) {
            return {
                name: translate(item, sortItem.label),
                icon: icon(sortItem.icon),
                action: () => actions.sort(sortItem.direction),
            };
        }
        const moveToItem = MOVE_TO_ITEMS.get(item);
        if (moveToItem) {
            return {
                name: translate(item, moveToItem.label),
                icon: icon(moveToItem.icon),
                disabled: !isEditable,
                action: () => actions.moveTo(moveToItem.target),
            };
        }
        if (item === 'valueAggSubMenu') {
            return {
                name: translate('valueAggregation', 'Value Aggregation'),
                icon: icon('menuValue'),
                disabled: !!beans.gos.get('functionsReadOnly'),
                subMenu: createAggregationSubMenu(column, beans.aggFuncSvc!, translate, {
                    isActive: () => strategy.getValueColumns(deferMode).includes(column),
                    getAggFunc: () => strategy.getColumnAggFunc(deferMode, column),
                    setAggFunc: actions.setAggFunc,
                    remove: actions.remove,
                }),
            };
        }
        if (item === 'showValuesAsSubMenu') {
            return {
                name: translate('showValuesAs', 'Show Values As'),
                icon: icon('showValuesAs'),
                subMenu: beans.showValuesAsSvc!.getMenuItems(column, translate, {
                    getSelection: () => strategy.getColumnShowValuesAs(deferMode, column),
                    apply: actions.setShowValuesAs,
                }),
            };
        }
        // Only applicable tokens reach here, so what remains is a move item.
        const { direction, isPrevious } = moveItems.get(item)!;
        return {
            name: translate(item, `Move ${direction}`),
            icon: icon(`menuMove${direction}`),
            disabled: !actions.canMove(isPrevious),
            action: () => actions.move(isPrevious),
        };
    });
}

function getSortItems(params: ChipMenuParams): DefaultColumnDropZoneMenuItem[] {
    const { beans, column, zone, sortDirection } = params;
    if (!beans.sortSvc || !column.isSortable() || isSortSuppressed(params)) {
        return [];
    }
    // A pivot sort has no sort type, and clearing a sort works whatever its type.
    const directionItems: DefaultColumnDropZoneMenuItem[] =
        zone === 'pivot' || _isSortTypeAvailable(beans.gos, column, 'default')
            ? ['sortAscending', 'sortDescending']
            : [];
    return sortDirection ? [...directionItems, 'sortUnSort'] : directionItems;
}

function getValueItems({ beans, column, zone, deferMode }: ChipMenuParams): DefaultColumnDropZoneMenuItem[] {
    if (zone !== 'aggregation') {
        return [];
    }
    const items: DefaultColumnDropZoneMenuItem[] = [];
    if (beans.aggFuncSvc && beans.valueColsSvc) {
        items.push('valueAggSubMenu');
    }
    // A mode set on the primary column does not reach the pivot result columns, live or after Apply.
    const pivotMode = beans.colModel.pivotMode || beans.columnStateUpdateStrategy.getPivotMode(deferMode);
    if (!pivotMode && beans.showValuesAsSvc?.isMenuEligible(column)) {
        items.push('showValuesAsSubMenu');
    }
    return items;
}

function getMoveToItems(params: ChipMenuParams): DefaultColumnDropZoneMenuItem[] {
    const items: DefaultColumnDropZoneMenuItem[] = [];
    for (const [item, { target }] of MOVE_TO_ITEMS) {
        if (isMoveToApplicable(params, target)) {
            items.push(item);
        }
    }
    return items;
}

function isSortSuppressed({ beans, zone, deferMode }: ChipMenuParams): boolean {
    switch (zone) {
        case 'rowGroup':
            return !!beans.gos.get('rowGroupPanelSuppressSort');
        case 'pivot':
            return !!beans.gos.get('pivotPanelSuppressSort');
        case 'aggregation':
            return beans.columnStateUpdateStrategy.getPivotMode(deferMode);
    }
}

function isMoveToApplicable({ beans, column, zone, deferMode }: ChipMenuParams, target: TDropZone): boolean {
    if (target === zone || !column.primary || !isZoneDisplayed(beans, target)) {
        return false;
    }
    const strategy = beans.columnStateUpdateStrategy;
    switch (target) {
        case 'rowGroup':
            return (
                column.isAllowRowGroup() &&
                !column.showRowGroup &&
                !strategy.getRowGroupColumns(deferMode).includes(column)
            );
        case 'aggregation':
            return column.isAllowValue() && !strategy.getValueColumns(deferMode).includes(column);
        case 'pivot':
            return (
                column.isAllowPivot() &&
                strategy.getPivotMode(deferMode) &&
                !strategy.getPivotColumns(deferMode).includes(column)
            );
    }
}

/**
 * Whether some panel shows the `target` section, as drag can only drop on a shown section. A collapsed side bar
 * counts as shown; a hidden one doesn't. Row Groups and Column Labels panels above the grid count unless set to 'never'.
 */
function isZoneDisplayed(beans: BeanCollection, target: TDropZone): boolean {
    const { gos, toolbar } = beans;
    const sideBar = beans.sideBar?.comp;
    const isInColumnsToolPanel =
        !!sideBar?.isDisplayed() &&
        !!sideBar.getDef()?.toolPanels?.some((def) => {
            if (typeof def === 'string' || def.toolPanel !== 'agColumnsToolPanel' || !sideBar.hasToolPanel(def.id)) {
                return false;
            }
            // Before the panel first opens, its sections are those its params don't suppress.
            const toolPanel = sideBar.getToolPanelInstance(def.id) as Partial<ColumnToolPanel> | undefined;
            return (
                toolPanel?.isDropZoneSectionShown?.(target) ??
                !def.toolPanelParams?.[TOOL_PANEL_SUPPRESS_PARAMS[target]]
            );
        });
    if (isInColumnsToolPanel || target === 'aggregation') {
        return isInColumnsToolPanel;
    }
    const [panelShowOption, toolbarItem] =
        target === 'rowGroup'
            ? (['rowGroupPanelShow', 'agRowGroupPanelToolbarItem'] as const)
            : (['pivotPanelShow', 'agPivotPanelToolbarItem'] as const);
    // Both the panels above the grid and the toolbar panels need this module.
    return (
        gos.isModuleRegistered('RowGroupingPanel') &&
        (gos.get(panelShowOption) !== 'never' || !!toolbar?.hasItem(toolbarItem))
    );
}

function getChipMoveItems({ beans, horizontal }: ChipMenuParams) {
    const isRtl = horizontal && !!beans.gos.get('enableRtl');
    const [previous, next] = horizontal ? (['Left', 'Right'] as const) : (['Up', 'Down'] as const);
    return new Map<DefaultColumnDropZoneMenuItem, { direction: typeof previous | typeof next; isPrevious: boolean }>([
        [`move${previous}`, { direction: previous, isPrevious: !isRtl }],
        [`move${next}`, { direction: next, isPrevious: isRtl }],
    ]);
}
