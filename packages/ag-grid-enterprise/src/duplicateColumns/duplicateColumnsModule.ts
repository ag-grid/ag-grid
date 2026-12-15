import type { _ModuleWithoutApi } from 'ag-grid-community';

import { EnterpriseCoreModule } from '../agGridEnterpriseModule';
import { ColumnHeaderEditModule } from '../columnHeaderEdit/columnHeaderEditModule';
import { SharedUserColumnsModule } from '../userColumns/userColumnsModule';
import { VERSION } from '../version';
import { DuplicateColumnsService } from './duplicateColumnsService';

/**
 * @feature Duplicate Columns
 */
export const DuplicateColumnsModule: _ModuleWithoutApi = {
    moduleName: 'DuplicateColumns',
    version: VERSION,
    beans: [DuplicateColumnsService],
    dependsOn: [EnterpriseCoreModule, SharedUserColumnsModule, ColumnHeaderEditModule],
};
