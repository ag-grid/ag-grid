import type { ChangedPath, IChangedPathFactory, NamedBean } from 'ag-grid-community';
import { BeanStub } from 'ag-grid-community';

import { ChangedCellsPathImpl } from './changedCellsPath';
import { ChangedRowsPathImpl } from './changedRowsPath';

/**
 * Enterprise factory for creating `ChangedPath` instances used during incremental aggregation
 * and change detection. Registered as bean `changedPathFactory`.
 *
 * Community code accesses this via `beans.changedPathFactory?` — when enterprise modules are not
 * loaded, the factory is absent and callers fall back to full (non-incremental) processing.
 */
export class ChangedPathFactory extends BeanStub implements NamedBean, IChangedPathFactory {
    beanName = 'changedPathFactory' as const;

    /** {@inheritDoc IChangedPathFactory.newPath} */
    public newPath(trackCells: boolean): ChangedPath {
        return trackCells ? new ChangedCellsPathImpl() : new ChangedRowsPathImpl();
    }
}
