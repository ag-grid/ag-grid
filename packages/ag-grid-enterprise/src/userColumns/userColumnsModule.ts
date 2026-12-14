import type { _ModuleWithoutApi } from 'ag-grid-community';

import { VERSION } from '../version';
import { UserColumnsService } from './userColumnsService';

/**
 * @internal
 */
export const SharedUserColumnsModule: _ModuleWithoutApi = {
    moduleName: 'SharedUserColumns',
    version: VERSION,
    beans: [UserColumnsService],
};
