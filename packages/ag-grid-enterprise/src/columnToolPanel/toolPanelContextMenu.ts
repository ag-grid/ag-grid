import { _getActiveDomElement, _isNothingFocused } from 'ag-stack';

import type {
    AgColumn,
    AgProvidedColumnGroup,
    ColDef,
    ColGroupDef,
    ColumnEventType,
    ColumnMenuItemsSource,
    DefaultColumnMenuItem,
    DefaultMenuItem,
    DefaultToolPanelItem,
    IconName,
    MenuItemDef,
} from 'ag-grid-community';
import { Component, _createIconNoSpan, isProvidedColumnGroup } from 'ag-grid-community';

import { getGridColumnGroup, getProvidedGroupDisplayName } from '../columns/providedColumnGroupUtils';
import { _resolveColumnMenuItems } from '../menu/columnMenuItemsResolver';
import { PIVOT_TOKEN, SCROLL_INTO_VIEW_TOKEN, VALUE_TOKEN, columnMenuTokenLabel } from '../menu/columnMenuTokenLabels';
import type { MenuItemMapper } from '../menu/menuItemMapper';
import { validateMenuItem } from '../menu/menuItemValidations';
import { MENU_ITEM_SEPARATOR, _normaliseSeparators } from '../menu/menuSeparators';
import type { UserColumnMenuItemKey } from '../menu/userColumnMenuItems';
import { _createUserColumnMenuItem, _getRemoveColumnToken } from '../menu/userColumnMenuItems';
import { getGroupingLocaleText, isRowGroupColLocked } from '../rowGrouping/rowGroupingUtils';
import { _showMenuListPopup } from '../widgets/menuPopupUtils';
import type { ToolPanelColumnMove } from './columnMoveUtils';
import { isMoveBlocked } from './columnMoveUtils';
import { getDeferredStaging, isDeferredMode, refreshDeferredToolPanelUi } from './toolPanelDeferredUiUtils';
import type { ColumnStateUpdateParams } from './updates/columnStateUpdateTypes';

type MenuItemProperty = {
    allowedFunction: (col: AgColumn) => boolean;
    activeFunction: (col: AgColumn) => boolean;
    activateLabel: (name: string) => string;
    activateFunction: () => void;
    deactivateLabel?: (name: string) => string;
    deActivateFunction?: () => void;
    addIcon: IconName;
    removeIcon?: IconName;
    /** Whether the item changes column state, and so must be disabled under `functionsReadOnly`. */
    mutatesState?: boolean;
};

export class ToolPanelContextMenu extends Component {
    private columns: AgColumn[];
    private allowScrollIntoView: boolean;
    private allowGrouping: boolean;
    private allowValues: boolean;
    private allowPivoting: boolean;
    private allowEditHeaderName: boolean;
    private allowDuplicate: boolean;
    private removeToken: UserColumnMenuItemKey | null;
    private menuItemMap: Map<DefaultToolPanelItem, MenuItemProperty>;
    private displayName: string | null = null;
    /** Closes the popup, which can outlive this menu. */
    public hideMenu: (() => void) | undefined;

    constructor(
        private readonly column: AgColumn | AgProvidedColumnGroup,
        private readonly trigger: MouseEvent | Touch | KeyboardEvent,
        private readonly parentEl: HTMLElement,
        private readonly params: ColumnStateUpdateParams,
        private readonly eventType: ColumnEventType,
        private readonly source: ColumnMenuItemsSource,
        private readonly columnMove?: ToolPanelColumnMove,
        private readonly refocusIfLost?: (eOldRow: HTMLElement) => void,
        private readonly findCurrentRow?: () => HTMLElement | undefined
    ) {
        super({ tag: 'div', cls: 'ag-menu' });
    }

    public postConstruct(): void {
        const {
            column,
            gos,
            source,
            beans: { colNames },
        } = this;
        this.initializeProperties(column);

        const staging = getDeferredStaging(this.beans, this.params);
        let displayName: string | null;
        if (column.isColumn) {
            displayName = colNames.getDisplayNameForColumn(column, 'columnToolPanel', false, staging);
        } else {
            displayName = getProvidedGroupDisplayName(this.beans, column, 'columnToolPanel', staging);
        }
        this.displayName = displayName;

        this.buildMenuItemMap();

        let col: AgColumn | null = null;
        let columnGroup: AgProvidedColumnGroup | null = null;
        let colOrGroupDef: ColDef | ColGroupDef | null;
        if (isProvidedColumnGroup(column)) {
            columnGroup = getGridColumnGroup(this.beans, column);
            colOrGroupDef = column.getColGroupDef();
        } else {
            col = column;
            colOrGroupDef = column.colDef;
        }

        const defaultItems = this.isActive() ? this.getDefaultTokens() : [];
        _normaliseSeparators(defaultItems, MENU_ITEM_SEPARATOR);

        const resolvedItems = _resolveColumnMenuItems(gos, col, columnGroup, source, defaultItems, colOrGroupDef);
        const menuItemsMapped = this.mapMenuItems(resolvedItems, col);

        // Suppress the native browser context menu only when AG Grid handles the gesture: it shows a menu, or
        // a per-column/group `columnMenuItems` is explicitly configured (including an empty array, which
        // deliberately shows nothing). A grid-level `getColumnMenuItems` that resolves to nothing for this
        // column does not suppress it, matching how the grid only blocks the browser menu when it has items.
        const handled = menuItemsMapped.length > 0 || colOrGroupDef?.columnMenuItems != null;
        if (handled) {
            const trigger = this.trigger;
            if ('preventDefault' in trigger) {
                trigger.preventDefault();
            }
        }

        if (menuItemsMapped.length === 0) {
            return;
        }

        this.displayContextMenu(menuItemsMapped, col, columnGroup);
    }

    private mapMenuItems(
        items: (DefaultColumnMenuItem | MenuItemDef)[],
        column: AgColumn | null
    ): (MenuItemDef | 'separator')[] {
        // Resolve our own tool panel tokens locally (they carry tool-panel-specific actions), preserving
        // order. Everything else (custom items, cross-surface stock tokens such as pin) is left for the mapper.
        const { menuItemMap, beans } = this;
        const expanded: (DefaultMenuItem | MenuItemDef | 'separator')[] = [];
        for (let i = 0, len = items.length; i < len; ++i) {
            const item = items[i];
            if (item === 'moveUp' || item === 'moveDown') {
                const isUp = item === 'moveUp';
                if (!this.isMoveSuppressed()) {
                    const isDisabled = () => !this.columnMove?.canMove(isUp);
                    expanded.push({
                        name: this.getLocaleTextFunc()(item, isUp ? 'Move Up' : 'Move Down'),
                        icon: _createIconNoSpan(isUp ? 'menuMoveUp' : 'menuMoveDown', this.beans, column),
                        disabled: isDisabled(),
                        action: () => {
                            if (!isDisabled()) {
                                this.columnMove?.move(isUp);
                            }
                        },
                    });
                }
                continue;
            }
            // offered only with the menu module, as the other stock items are
            if (item === 'editCalculatedColumn' && beans.menuItemMapper) {
                validateMenuItem(this.gos, item);
                const editCalculatedItem = beans.calculatedColsSvc?.getEditMenuItem(
                    column,
                    () => this.getCurrentRow(),
                    getDeferredStaging(this.beans, this.params)
                );
                if (editCalculatedItem) {
                    expanded.push(editCalculatedItem);
                }
                continue;
            }
            if (item === 'editColumnName') {
                const editColumnNameItem = beans.colHeaderEditSvc?.getEditColumnNameMenuItem(
                    this.column,
                    getDeferredStaging(this.beans, this.params)
                );
                if (editColumnNameItem) {
                    expanded.push(editColumnNameItem);
                }
                continue;
            }
            if (item === 'duplicateColumn' || item === 'removeColumn' || item === 'removeCalculatedColumn') {
                const userColumnItem = this.createUserColumnItem(item, column);
                if (userColumnItem) {
                    expanded.push(userColumnItem);
                }
                continue;
            }
            if (typeof item === 'string') {
                const token = item as DefaultToolPanelItem;
                if (menuItemMap.has(token)) {
                    expanded.push(...this.resolveToolPanelToken(token));
                    continue;
                }
            }
            expanded.push(item as DefaultMenuItem | MenuItemDef);
        }

        const menuItemMapper = this.beans.menuItemMapper as MenuItemMapper | undefined;
        // Without the menu module (which provides the mapper) any remaining stock string tokens (e.g. pin)
        // cannot be resolved, so keep the built definitions and drop the tokens.
        const mapped: (MenuItemDef | 'separator')[] = menuItemMapper
            ? menuItemMapper.mapWithStockItems(
                  expanded,
                  column,
                  null,
                  undefined,
                  () => this.getCurrentRow(),
                  this.eventType
              )
            : expanded.filter(
                  (item): item is MenuItemDef | 'separator' => typeof item !== 'string' || item === MENU_ITEM_SEPARATOR
              );

        // Collapse duplicate/stranded separators, matching the column menu (ColumnMenuFactory.getMenuItems).
        _normaliseSeparators(mapped, MENU_ITEM_SEPARATOR);
        return mapped;
    }

    /** Built here, as the menu modules need not be registered; a deferred panel stages its change until Apply. */
    private createUserColumnItem(key: UserColumnMenuItemKey, column: AgColumn | null): MenuItemDef | null {
        const { beans, gos, params } = this;
        validateMenuItem(gos, key);
        const item = _createUserColumnMenuItem(beans, key, column, this.eventType);
        if (!item) {
            return null;
        }
        const eventType = this.eventType;
        return {
            ...item,
            action: () => {
                if (!isDeferredMode(params)) {
                    item.action!();
                } else if (key === 'duplicateColumn') {
                    beans.columnStateUpdateStrategy.getDeferredStaging().duplicateUserColumn(column!, eventType);
                } else {
                    beans.columnStateUpdateStrategy.getDeferredStaging().removeUserColumn(column!, eventType);
                }
                refreshDeferredToolPanelUi(beans, params);
                // adding or removing a column rebuilds the list rows in either mode
                this.refocusIfLost?.(this.parentEl);
            },
        };
    }

    private initializeProperties(column: AgColumn | AgProvidedColumnGroup): void {
        const updateStrategy = this.beans.columnStateUpdateStrategy;
        let columns: AgColumn[];
        if (isProvidedColumnGroup(column)) {
            columns = column.getLeafColumns();
        } else {
            columns = [column];
        }
        this.columns = columns;

        const isPivotMode = updateStrategy.getPivotMode(isDeferredMode(this.params));

        this.allowScrollIntoView = !isPivotMode && columns.some(this.isColumnValidForScrollIntoView);
        this.allowGrouping = columns.some((col) => col.primary && col.isAllowRowGroup());
        this.allowValues = columns.some((col) => col.primary && col.isAllowValue());
        this.allowPivoting = isPivotMode && columns.some((col) => col.isPrimary() && col.isAllowPivot());
        const colHeaderEditSvc = this.beans.colHeaderEditSvc;
        this.allowEditHeaderName = !!colHeaderEditSvc?.isEditable(column);
        this.allowDuplicate = column.isColumn && this.beans.duplicateColsSvc?.getDuplicateSource(column) != null;
        this.removeToken = column.isColumn ? _getRemoveColumnToken(column) : null;
    }

    private buildMenuItemMap(): void {
        const localeTextFunc = this.getLocaleTextFunc();
        const { beans, displayName } = this;
        const updateStrategy = this.beans.columnStateUpdateStrategy;

        const menuItemMap = new Map<DefaultToolPanelItem, MenuItemProperty>();
        this.menuItemMap = menuItemMap;

        const deferMode = isDeferredMode(this.params);
        const isPivotMode = updateStrategy.getPivotMode(deferMode);
        const rowGroupColIdSet = new Set(
            updateStrategy.getRowGroupColumns(deferMode).map((col: AgColumn) => col.colId)
        );
        const valueColIdSet = new Set(updateStrategy.getValueColumns(deferMode).map((col: AgColumn) => col.colId));
        const pivotColIdSet = new Set(updateStrategy.getPivotColumns(deferMode).map((col: AgColumn) => col.colId));

        menuItemMap.set('scrollIntoView', {
            allowedFunction: (col) => !col.isPinned() && !isPivotMode && this.isColumnValidForScrollIntoView(col),
            activeFunction: () => false,
            activateLabel: () =>
                columnMenuTokenLabel(
                    localeTextFunc,
                    SCROLL_INTO_VIEW_TOKEN.key,
                    SCROLL_INTO_VIEW_TOKEN.default,
                    displayName!
                ),
            activateFunction: () => {
                const firstVisibleColumn = this.columns.find(this.isColumnValidForScrollIntoView);

                if (firstVisibleColumn) {
                    this.beans.ctrlsSvc.getScrollFeature().ensureColumnVisible(firstVisibleColumn);
                }
            },
            deActivateFunction: () => {},
            addIcon: SCROLL_INTO_VIEW_TOKEN.icon,
        });

        const rowGroupAllowed = (col: AgColumn) =>
            col.primary && col.isAllowRowGroup() && !isRowGroupColLocked(col, beans);
        menuItemMap.set('rowGroup', {
            allowedFunction: rowGroupAllowed,
            activeFunction: (col) => rowGroupColIdSet.has(col.colId),
            activateLabel: () => getGroupingLocaleText(localeTextFunc, 'groupBy', displayName!),
            deactivateLabel: () => getGroupingLocaleText(localeTextFunc, 'ungroupBy', displayName!),
            activateFunction: () => {
                const columns = this.addColumnsToList(updateStrategy.getRowGroupColumns(deferMode), rowGroupAllowed);
                updateStrategy.setRowGroupColumns(deferMode, columns, this.eventType);
                this.refreshDeferredUi();
            },
            deActivateFunction: () => {
                const columns = this.removeColumnsFromList(
                    updateStrategy.getRowGroupColumns(deferMode),
                    rowGroupAllowed
                );
                updateStrategy.setRowGroupColumns(deferMode, columns, this.eventType);
                this.refreshDeferredUi();
            },
            addIcon: 'menuAddRowGroup',
            removeIcon: 'menuRemoveRowGroup',
            mutatesState: true,
        });

        const valueAllowed = (col: AgColumn) => col.primary && col.isAllowValue();
        menuItemMap.set('value', {
            allowedFunction: valueAllowed,
            activeFunction: (col) => valueColIdSet.has(col.colId),
            activateLabel: () =>
                columnMenuTokenLabel(localeTextFunc, VALUE_TOKEN.addKey, VALUE_TOKEN.addDefault, displayName!),
            deactivateLabel: () =>
                columnMenuTokenLabel(localeTextFunc, VALUE_TOKEN.removeKey, VALUE_TOKEN.removeDefault, displayName!),
            activateFunction: () => {
                const columns = this.addColumnsToList(updateStrategy.getValueColumns(deferMode), valueAllowed);
                updateStrategy.setValueColumns(deferMode, columns, this.eventType);
                this.refreshDeferredUi();
            },
            deActivateFunction: () => {
                const columns = this.removeColumnsFromList(updateStrategy.getValueColumns(deferMode), valueAllowed);
                updateStrategy.setValueColumns(deferMode, columns, this.eventType);
                this.refreshDeferredUi();
            },
            addIcon: VALUE_TOKEN.icon,
            removeIcon: VALUE_TOKEN.icon,
            mutatesState: true,
        });

        const pivotAllowed = (col: AgColumn) => isPivotMode && col.primary && col.isAllowPivot();
        menuItemMap.set('pivot', {
            allowedFunction: pivotAllowed,
            activeFunction: (col) => pivotColIdSet.has(col.colId),
            activateLabel: () =>
                columnMenuTokenLabel(localeTextFunc, PIVOT_TOKEN.addKey, PIVOT_TOKEN.addDefault, displayName!),
            deactivateLabel: () =>
                columnMenuTokenLabel(localeTextFunc, PIVOT_TOKEN.removeKey, PIVOT_TOKEN.removeDefault, displayName!),
            activateFunction: () => {
                const columns = this.addColumnsToList(updateStrategy.getPivotColumns(deferMode), pivotAllowed);
                updateStrategy.setPivotColumns(deferMode, columns, this.eventType);
                this.refreshDeferredUi();
            },
            deActivateFunction: () => {
                const columns = this.removeColumnsFromList(updateStrategy.getPivotColumns(deferMode), pivotAllowed);
                updateStrategy.setPivotColumns(deferMode, columns, this.eventType);
                this.refreshDeferredUi();
            },
            addIcon: PIVOT_TOKEN.icon,
            removeIcon: PIVOT_TOKEN.icon,
            mutatesState: true,
        });
    }

    /** What the panel stages until Apply, with deferred updates. */

    /** Deferred updates rebuild the list rows, destroying the row this menu restores focus to. */
    private refreshDeferredUi(): void {
        refreshDeferredToolPanelUi(this.beans, this.params);
        if (isDeferredMode(this.params)) {
            this.refocusIfLost?.(this.parentEl);
        }
    }

    private isColumnValidForScrollIntoView(col: AgColumn): boolean {
        const isVisible = col.isVisible();

        if (!isVisible) {
            return false;
        }

        const parent = col.getParent();
        if (!parent) {
            return true;
        }

        return parent.getDisplayedChildren()?.includes(col) ?? true;
    }

    private addColumnsToList(columnList: AgColumn[], predicate: (col: AgColumn) => boolean): AgColumn[] {
        const existing = new Set(columnList);
        const additions: AgColumn[] = [];
        for (let i = 0, len = this.columns.length; i < len; ++i) {
            const col = this.columns[i];
            if (predicate(col) && !existing.has(col)) {
                additions.push(col);
            }
        }
        return columnList.concat(additions);
    }

    private removeColumnsFromList(columnList: AgColumn[], predicate: (col: AgColumn) => boolean): AgColumn[] {
        const toRemove = new Set(this.columns);
        return columnList.filter((col) => !predicate(col) || !toRemove.has(col));
    }

    /** An item that outlives this menu, such as a dialog, restores focus after edits may have rebuilt the row. */
    private getCurrentRow(): HTMLElement {
        return this.parentEl.isConnected ? this.parentEl : (this.findCurrentRow?.() ?? this.parentEl);
    }

    /** Not when the chosen item moved focus elsewhere, such as into a dialog it opened. */
    private restoreFocusToRow(): void {
        if (this.getGui().contains(_getActiveDomElement(this.beans)) || _isNothingFocused(this.beans)) {
            this.parentEl.focus();
        }
    }

    private displayContextMenu(
        menuItemsMapped: (MenuItemDef | 'separator')[],
        column: AgColumn | null,
        columnGroup: AgProvidedColumnGroup | null
    ): void {
        this.hideMenu = _showMenuListPopup(this, this.beans, {
            menuItems: menuItemsMapped,
            menuContext: { column, columnGroup, node: null, value: null },
            ePopup: this.getGui(),
            positionBy: this.trigger instanceof KeyboardEvent ? this.parentEl : this.trigger,
            restoreFocus: () => this.restoreFocusToRow(),
            // the popup's own close steps, focus restore included, still run after this
            onClosed: () => this.destroyBean(this),
        });
    }

    private isActive(): boolean {
        return (
            !!this.columnMove ||
            this.allowScrollIntoView ||
            this.allowGrouping ||
            this.allowValues ||
            this.allowPivoting ||
            this.allowEditHeaderName ||
            this.allowDuplicate ||
            this.removeToken !== null
        );
    }

    private isMoveSuppressed(): boolean {
        return !this.columnMove || isMoveBlocked(this.beans, this.columns, this.params);
    }

    private getDefaultTokens(): DefaultColumnMenuItem[] {
        const tokens: DefaultColumnMenuItem[] = [];
        const { menuItemMap, columns } = this;
        // read-only functions omit grouping, aggregation and pivot actions
        const functionsReadOnly = this.gos.get('functionsReadOnly');
        for (const [key, val] of menuItemMap) {
            if ((functionsReadOnly && val.mutatesState) || !columns.some((col) => val.allowedFunction(col))) {
                continue;
            }
            tokens.push(key);
        }
        if (this.allowDuplicate) {
            tokens.push(MENU_ITEM_SEPARATOR, 'duplicateColumn');
        }
        const removeToken = this.removeToken;
        if (this.allowEditHeaderName || removeToken !== null) {
            tokens.push(MENU_ITEM_SEPARATOR);
            if (this.allowEditHeaderName) {
                tokens.push('editColumnName');
            }
            if (removeToken === 'removeCalculatedColumn') {
                tokens.push('editCalculatedColumn');
            }
            if (removeToken !== null) {
                tokens.push(removeToken);
            }
        }
        if (!this.isMoveSuppressed()) {
            tokens.push(MENU_ITEM_SEPARATOR, 'moveUp', 'moveDown');
        }
        return tokens;
    }

    private resolveToolPanelToken(key: DefaultToolPanelItem): MenuItemDef[] {
        const { menuItemMap, columns, displayName, beans } = this;
        const val = menuItemMap.get(key);
        if (!val) {
            return [];
        }

        const ret: MenuItemDef[] = [];
        const isInactive = columns.some((col) => val.allowedFunction(col) && !val.activeFunction(col));
        const isActive = columns.some((col) => val.allowedFunction(col) && val.activeFunction(col));

        // State-changing tokens are shown disabled under functionsReadOnly, matching the column menu
        // (MenuItemMapper), so an explicitly-returned token cannot be used to bypass the restriction.
        const disabled = !!val.mutatesState && this.gos.get('functionsReadOnly');

        if (isInactive) {
            ret.push({
                name: val.activateLabel(displayName!),
                icon: _createIconNoSpan(val.addIcon, beans, null),
                disabled,
                action: () => val.activateFunction(),
            });
        }

        if (isActive && val.removeIcon && val.deactivateLabel) {
            ret.push({
                name: val.deactivateLabel(displayName!),
                icon: _createIconNoSpan(val.removeIcon, beans, null),
                disabled,
                action: () => val.deActivateFunction?.(),
            });
        }

        return ret;
    }
}
