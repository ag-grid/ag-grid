import { _getLocaleTextFunc } from 'ag-stack';

import type { AgColumn, BeanCollection, ColumnEventType, MenuItemDef } from 'ag-grid-community';
import { _createIconNoSpan } from 'ag-grid-community';

type UserColumnMenuItem = MenuItemDef & { action: () => void };

/** The menu tokens of the items acting on the columns users create. */
export type UserColumnMenuItemKey = 'duplicateColumn' | 'removeColumn' | 'removeCalculatedColumn';

/** The Remove Column token in every menu of the column `column` shows; `null` when neither calculated nor a copy. */
export function _getRemoveColumnToken(column: AgColumn): Exclude<UserColumnMenuItemKey, 'duplicateColumn'> | null {
    const primaryColumn = column.primaryColumn;
    if (primaryColumn?.calculated) {
        return 'removeCalculatedColumn';
    }
    return primaryColumn?.isDuplicate() ? 'removeColumn' : null;
}

/** The Duplicate Column and Remove Column items for every menu offering them; `null` on a column they do not act on. */
export function _createUserColumnMenuItem(
    beans: BeanCollection,
    key: UserColumnMenuItemKey,
    column: AgColumn | null,
    source: ColumnEventType
): UserColumnMenuItem | null {
    const { duplicateColsSvc, gos } = beans;
    if (!column) {
        return null;
    }
    const localeTextFunc = _getLocaleTextFunc(beans.localeSvc);
    if (key === 'duplicateColumn') {
        if (!duplicateColsSvc) {
            return null;
        }
        const duplicateSource = duplicateColsSvc.getDuplicateSource(column);
        return duplicateSource
            ? {
                  name: duplicateSource.calculated
                      ? localeTextFunc('duplicateCalculatedColumn', 'Duplicate Calculated Column')
                      : localeTextFunc('duplicateColumn', 'Duplicate Column'),
                  icon: _createIconNoSpan('columnDuplicate', beans, column),
                  action: () => duplicateColsSvc.duplicateColumn(column, source),
              }
            : null;
    }
    const name = localeTextFunc('removeColumn', 'Remove Column');
    const removeToken = _getRemoveColumnToken(column);
    const primaryColumn = column.primaryColumn!;
    if (removeToken === 'removeCalculatedColumn') {
        // `calculatedColumnRemove` in an application's `localeText` or `icons` still names and marks it
        const legacyIcon = column.colDef.icons?.calculatedColumnRemove ?? gos.get('icons')?.calculatedColumnRemove;
        return {
            name: localeTextFunc('calculatedColumnRemove', name),
            icon: _createIconNoSpan(legacyIcon ? 'calculatedColumnRemove' : 'columnRemove', beans, column),
            disabled: !!primaryColumn.colDef.calculatedColumnReadOnly,
            action: () => _removeUserColumn(beans, column, source),
        };
    }
    return key === 'removeColumn' && removeToken === 'removeColumn'
        ? {
              name,
              icon: _createIconNoSpan('columnRemove', beans, column),
              action: () => _removeUserColumn(beans, column, source),
          }
        : null;
}

/** Remove Column on `column`; a pivot result column removes the value column behind it. */
export function _removeUserColumn(beans: BeanCollection, column: AgColumn, source: ColumnEventType): void {
    const primaryColumn = column.primaryColumn;
    if (primaryColumn?.calculated) {
        beans.calculatedColsSvc?.removeCalculatedColumn(primaryColumn);
    } else if (primaryColumn?.isDuplicate()) {
        beans.duplicateColsSvc?.removeDuplicate(primaryColumn, source);
    }
}
