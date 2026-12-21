import type { _CalculatedColumnsGridApi, _ModuleWithApi } from 'ag-grid-community';
import { ColumnApiModule, TooltipModule, _PopupModule } from 'ag-grid-community';

import { FormulaModule } from '../formula/formulaModule';
import { SharedUserColumnsModule } from '../userColumns/userColumnsModule';
import { VERSION } from '../version';
import calculatedColumnsCSS from './calculatedColumns.css';
import {
    openAddCalculatedColumnDialog,
    openCalculatedColumnDialog,
    refreshCalculatedColumns,
} from './calculatedColumnsApi';
import { CalculatedColumnsService } from './calculatedColumnsService';

/**
 * @feature Calculated Columns
 */
export const CalculatedColumnsModule: _ModuleWithApi<_CalculatedColumnsGridApi> = {
    moduleName: 'CalculatedColumns',
    version: VERSION,
    beans: [CalculatedColumnsService],
    apiFunctions: { openAddCalculatedColumnDialog, openCalculatedColumnDialog, refreshCalculatedColumns },
    // TooltipModule, not TooltipCoreModule: apps registering this module rely on its default tooltips.
    dependsOn: [FormulaModule, _PopupModule, ColumnApiModule, TooltipModule, SharedUserColumnsModule],
    css: [calculatedColumnsCSS],
};
