import { _getLocaleTextFunc } from 'ag-stack';

import type { AgColumn, BeanCollection, ColumnEventType, MenuItemDef } from 'ag-grid-community';
import { _createIconNoSpan } from 'ag-grid-community';

type UserColumnMenuItem = MenuItemDef & { action: () => void };

/** The menu tokens of the items acting on the columns users create. */
export type UserColumnMenuItemKey = 'duplicateColumn' | 'removeColumn' | 'removeCalculatedColumn';

/** The Remove Column token of `column` in every menu; `null` when it is neither calculated nor a copy. */
export function _getRemoveColumnToken(column: AgColumn): Exclude<UserColumnMenuItemKey, 'duplicateColumn'> | null {
    if (column.calculated) {
        return 'removeCalculatedColumn';
    }
    return column.isDuplicate() ? 'removeColumn' : null;
}

/** The Duplicate Column and Remove Column items for every menu offering them; `null` on a column they do not act on. */
export function _createUserColumnMenuItem(
    beans: BeanCollection,
    key: UserColumnMenuItemKey,
    column: AgColumn | null,
    source: ColumnEventType
): UserColumnMenuItem | null {
    const { calculatedColsSvc, duplicateColsSvc, gos } = beans;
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
                  action: () => duplicateColsSvc.duplicateColumn(duplicateSource, source),
              }
            : null;
    }
    const name = localeTextFunc('removeColumn', 'Remove Column');
    const removeToken = _getRemoveColumnToken(column);
    if (removeToken === 'removeCalculatedColumn') {
        // `calculatedColumnRemove` in an application's `localeText` or `icons` still names and marks it
        const legacyIcon = column.colDef.icons?.calculatedColumnRemove ?? gos.get('icons')?.calculatedColumnRemove;
        return {
            name: localeTextFunc('calculatedColumnRemove', name),
            icon: _createIconNoSpan(legacyIcon ? 'calculatedColumnRemove' : 'columnRemove', beans, column),
            disabled: !!column.colDef.calculatedColumnReadOnly,
            action: () => calculatedColsSvc!.removeCalculatedColumn(column),
        };
    }
    return key === 'removeColumn' && removeToken === 'removeColumn'
        ? {
              name,
              icon: _createIconNoSpan('columnRemove', beans, column),
              action: () => duplicateColsSvc!.removeDuplicate(column, source),
          }
        : null;
}
