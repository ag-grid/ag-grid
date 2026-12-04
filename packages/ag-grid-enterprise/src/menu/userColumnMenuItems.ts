import { _getLocaleTextFunc } from 'ag-stack';

import type { AgColumn, BeanCollection, ColumnEventType, MenuItemDef } from 'ag-grid-community';
import { _createIconNoSpan, _getKindColumn } from 'ag-grid-community';

type UserColumnMenuItem = MenuItemDef & { action: () => void };

/** The menu tokens of the items acting on the columns users create. */
export type UserColumnMenuItemKey = 'duplicateColumn' | 'removeColumn' | 'removeCalculatedColumn';

/** The Remove Column token in every menu of the column `column` shows; `null` when neither calculated nor a copy. */
export function _getRemoveColumnToken(column: AgColumn): Exclude<UserColumnMenuItemKey, 'duplicateColumn'> | null {
    const kindColumn = _getKindColumn(column);
    if (kindColumn?.calculated) {
        return 'removeCalculatedColumn';
    }
    return kindColumn?.isDuplicate() ? 'removeColumn' : null;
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
    // a pivot result column removes the value column behind it
    const kindColumn = _getKindColumn(column)!;
    if (removeToken === 'removeCalculatedColumn') {
        // `calculatedColumnRemove` in an application's `localeText` or `icons` still names and marks it
        const legacyIcon = column.colDef.icons?.calculatedColumnRemove ?? gos.get('icons')?.calculatedColumnRemove;
        return {
            name: localeTextFunc('calculatedColumnRemove', name),
            icon: _createIconNoSpan(legacyIcon ? 'calculatedColumnRemove' : 'columnRemove', beans, column),
            disabled: !!kindColumn.colDef.calculatedColumnReadOnly,
            action: () => calculatedColsSvc!.removeCalculatedColumn(kindColumn),
        };
    }
    return key === 'removeColumn' && removeToken === 'removeColumn'
        ? {
              name,
              icon: _createIconNoSpan('columnRemove', beans, column),
              action: () => duplicateColsSvc!.removeDuplicate(kindColumn, source),
          }
        : null;
}
