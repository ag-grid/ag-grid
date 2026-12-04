import type {
    AgColumn,
    AgProvidedColumnGroup,
    DefaultColumnMenuItem,
    DefaultMenuItem,
    MenuItemDef,
    NamedBean,
} from 'ag-grid-community';
import {
    BeanStub,
    _getDisplaySortForColumn,
    _getGrandTotalRow,
    _isClientSideRowModel,
    _isLegacyMenuEnabled,
    _isSortTypeAvailable,
} from 'ag-grid-community';

import { isRowGroupColLocked } from '../rowGrouping/rowGroupingUtils';
import { MenuList } from '../widgets/menuList';
import { _resolveColumnMenuItems } from './columnMenuItemsResolver';
import { getColumnMenuHeaderCtrl } from './columnMoveMenuUtils';
import type { MenuItemMapper } from './menuItemMapper';
import { MENU_ITEM_SEPARATOR, _normaliseSeparators } from './menuSeparators';
import { _getRemoveColumnToken } from './userColumnMenuItems';

export class ColumnMenuFactory extends BeanStub implements NamedBean {
    beanName = 'colMenuFactory' as const;

    public createMenu(
        parent: { createManagedBean(bean: MenuList): MenuList },
        menuItems: (DefaultColumnMenuItem | MenuItemDef)[],
        column: AgColumn | undefined,
        sourceElement: () => HTMLElement,
        columnGroup?: AgProvidedColumnGroup,
        role?: 'menu' | 'presentation'
    ): MenuList {
        const menuList = parent.createManagedBean(
            new MenuList(
                0,
                {
                    column: column ?? null,
                    columnGroup: columnGroup ?? null,
                    node: null,
                    value: null,
                },
                role
            )
        );

        const menuItemsMapped = (this.beans.menuItemMapper as MenuItemMapper).mapWithStockItems(
            menuItems,
            column ?? null,
            null,
            undefined,
            sourceElement,
            'columnMenu',
            columnGroup ?? null
        );

        menuList.addMenuItems(menuItemsMapped);

        return menuList;
    }

    public getMenuItems(
        column: AgColumn | null = null,
        columnGroup: AgProvidedColumnGroup | null = null,
        sourceElement?: HTMLElement
    ): (DefaultColumnMenuItem | MenuItemDef)[] {
        const defaultItems = this.getDefaultMenuOptions(column, columnGroup, sourceElement);
        // Copy so normalising never mutates a user-provided columnMenuItems/mainMenuItems array in place.
        const result = [..._resolveColumnMenuItems(this.gos, column, columnGroup, 'columnMenu', defaultItems)];

        // normalise separators after item removal so we don't leave duplicates,
        // or separators stranded at the start or end of the menu.
        _normaliseSeparators(result, MENU_ITEM_SEPARATOR);

        return result;
    }

    private getDefaultMenuOptions(
        column: AgColumn | null,
        columnGroup: AgProvidedColumnGroup | null = null,
        sourceElement?: HTMLElement
    ): DefaultMenuItem[] {
        const result: DefaultMenuItem[] = [];

        const { beans, gos } = this;
        const {
            colChooserFactory,
            rowGroupColsSvc,
            colModel,
            expansionSvc,
            menuSvc,
            pinnedCols,
            aggFuncSvc,
            colAutosize,
        } = beans;
        const isLegacyMenuEnabled = _isLegacyMenuEnabled(gos);

        const addColumnItems = () => {
            const headerColumn = getColumnMenuHeaderCtrl(beans, sourceElement)?.column;
            const group = headerColumn && !headerColumn.isColumn ? headerColumn : columnGroup;
            const columnsToMove = column ? [column] : group?.getLeafColumns();
            if (columnsToMove && beans.colMoves && !beans.colMoves.isMovingSuppressed(columnsToMove)) {
                result.push('moveLeft', 'moveRight', MENU_ITEM_SEPARATOR);
            }
            if (!isLegacyMenuEnabled && colChooserFactory) {
                result.push('columnChooser');
            }
            result.push('resetColumns');
        };

        if (!column) {
            if (columnGroup && beans.colHeaderEditSvc?.isEditable(columnGroup)) {
                result.push('editColumnName', MENU_ITEM_SEPARATOR);
            }
            addColumnItems();
            return result;
        }

        const { colDef } = column;
        const allowPinning = pinnedCols && !colDef.lockPinned;

        const rowGroupCount = rowGroupColsSvc?.columns.length ?? 0;
        const doingGrouping = rowGroupCount > 0;
        const grandTotalRow = _getGrandTotalRow(gos);
        const treeData = gos.get('treeData');

        const isPrimary = column.primary;

        // 1. secondary columns can always have aggValue, as it means it's a pivot value column
        // 2. otherwise, only allow aggValue if it's a value column and we're grouping or have a grand total row
        const allowValueAgg =
            !isPrimary || (aggFuncSvc && column.isAllowValue() && (doingGrouping || grandTotalRow || treeData));

        if (!isLegacyMenuEnabled && column.isSortable()) {
            const { isAbsoluteSort, isDefaultSort, isAscending, isDescending, direction } = _getDisplaySortForColumn(
                column,
                beans
            );
            if (_isSortTypeAvailable(gos, column, 'default')) {
                if (!(isAscending && isDefaultSort)) {
                    result.push('sortAscending');
                }
                if (!(isDescending && isDefaultSort)) {
                    result.push('sortDescending');
                }
            }
            if (_isSortTypeAvailable(gos, column, 'absolute')) {
                if (!(isAscending && isAbsoluteSort)) {
                    result.push('sortAbsoluteAscending');
                }
                if (!(isDescending && isAbsoluteSort)) {
                    result.push('sortAbsoluteDescending');
                }
            }
            if (direction) {
                result.push('sortUnSort');
            }
            result.push(MENU_ITEM_SEPARATOR);
        }

        if (menuSvc?.isFilterMenuItemEnabled(column)) {
            result.push('columnFilter', MENU_ITEM_SEPARATOR);
        }

        if (allowPinning) {
            result.push('pinSubMenu');
        }

        if (allowValueAgg) {
            result.push('valueAggSubMenu');
        }

        // Shown on value/numeric columns (numeric ones promote on demand) and any column opted in via config.
        if (beans.showValuesAsSvc?.isMenuEligible(column)) {
            result.push('showValuesAsSubMenu');
        }

        const calculatedColumns = beans.calculatedColsSvc?.isEnabled() === true && isPrimary;
        const duplicable = beans.duplicateColsSvc?.getDuplicateSource(column) != null;
        if (calculatedColumns || duplicable) {
            result.push(MENU_ITEM_SEPARATOR);
            if (calculatedColumns && !colModel.pivotMode) {
                result.push('calculatedColumn');
            }
            if (duplicable) {
                result.push('duplicateColumn');
            }
            result.push(MENU_ITEM_SEPARATOR);
        }

        const removeToken = _getRemoveColumnToken(column);
        if (removeToken === 'removeCalculatedColumn') {
            result.push(MENU_ITEM_SEPARATOR, 'editCalculatedColumn', removeToken, MENU_ITEM_SEPARATOR);
        } else {
            const headerEditable = beans.colHeaderEditSvc?.isEditable(column) === true;
            if (headerEditable || removeToken) {
                result.push(MENU_ITEM_SEPARATOR);
                if (headerEditable) {
                    result.push('editColumnName');
                }
                if (removeToken) {
                    result.push(removeToken);
                }
                result.push(MENU_ITEM_SEPARATOR);
            }
        }

        if (allowPinning || allowValueAgg) {
            result.push(MENU_ITEM_SEPARATOR);
        }

        if (colAutosize) {
            if (!colDef.suppressAutoSize) {
                result.push('autoSizeThis');
            }
            result.push('autoSizeAll', MENU_ITEM_SEPARATOR);
        }

        if (rowGroupColsSvc && gos.isModuleRegistered('SharedRowGrouping')) {
            const numItems = result.length;
            const showRowGroup = colDef.showRowGroup;
            if (showRowGroup) {
                result.push('rowUnGroup');
            } else if (column.isAllowRowGroup() && isPrimary) {
                if (column.isRowGroupActive()) {
                    const groupLocked = isRowGroupColLocked(column, beans);
                    if (!groupLocked) {
                        result.push('rowUnGroup');
                    }
                } else {
                    result.push('rowGroup');
                }
            }
            if (result.length > numItems) {
                // only add separator if added group items
                result.push(MENU_ITEM_SEPARATOR);
            }
        }

        addColumnItems();

        // only add grouping expand/collapse if grouping in the InMemoryRowModel or ssrmExpandAllAffectsAllRows flag is set
        // if pivoting, we only have expandable groups if grouping by 2 or more columns
        // as the lowest level group is not expandable while pivoting.
        // if not pivoting, then any active row group can be expanded.
        if (
            expansionSvc &&
            (_isClientSideRowModel(gos) || gos.get('ssrmExpandAllAffectsAllRows')) &&
            (treeData || rowGroupCount > (colModel.pivotMode ? 1 : 0))
        ) {
            result.push('expandAll', 'contractAll');
        }

        return result;
    }
}
