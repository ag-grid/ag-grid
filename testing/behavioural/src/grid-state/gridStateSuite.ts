import { TestGridsManager } from 'ag-test-utils';

import { AllEnterpriseModule } from 'ag-grid-enterprise';

export const defaultRowData = [
    { id: '1', name: 'Alice', age: 30, sport: 'Football' },
    { id: '2', name: 'Bob', age: 25, sport: 'Tennis' },
    { id: '3', name: 'Charlie', age: 35, sport: 'Golf' },
    { id: '4', name: 'David', age: 28, sport: 'Basketball' },
    { id: '5', name: 'Eve', age: 32, sport: 'Swimming' },
];

export const defaultColumnDefs = [{ field: 'id' }, { field: 'name' }, { field: 'age' }, { field: 'sport' }];

/** The grids manager the grid-state suites share, reset before and after each test. */
export function setupGridStateSuite(): TestGridsManager {
    const gridsManager = new TestGridsManager({
        modules: [AllEnterpriseModule],
    });

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    return gridsManager;
}
