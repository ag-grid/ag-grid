import type { LocaleTextFunc } from 'ag-stack';

import type { AgColumn, ColAggFunc, IAggFuncService, MenuItemDef } from 'ag-grid-community';

export interface AggregationSubMenuAccess {
    isActive(): boolean;
    getAggFunc(): ColAggFunc;
    setAggFunc(func: string): void;
    remove(): void;
}

/** The Value Aggregation submenu: 'None', then the column's allowed agg funcs, with the current one checked. */
export function createAggregationSubMenu(
    column: AgColumn,
    aggFuncSvc: IAggFuncService,
    localeTextFunc: LocaleTextFunc,
    access: AggregationSubMenuAccess
): MenuItemDef[] {
    const isActive = access.isActive();
    const aggFunc = access.getAggFunc();
    const result: MenuItemDef[] = [
        {
            name: localeTextFunc('noAggregation', 'None'),
            action: () => access.remove(),
            checked: !isActive,
            menuItemRole: 'menuitemradio',
        },
    ];

    for (const funcName of aggFuncSvc.getFuncNames(column)) {
        result.push({
            name: localeTextFunc(funcName, aggFuncSvc.getDefaultFuncLabel(funcName)),
            action: () => access.setAggFunc(funcName),
            checked: isActive && aggFunc === funcName,
            menuItemRole: 'menuitemradio',
        });
    }

    return result;
}
