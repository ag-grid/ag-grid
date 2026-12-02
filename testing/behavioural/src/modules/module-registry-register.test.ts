import { TestGridsManager, waitForMissingModuleReports } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import {
    ClientSideRowModelModule,
    ModuleRegistry,
    PaginationModule,
    ValidationModule,
    enableDevValidations,
} from 'ag-grid-community';

describe('ModuleRegistry.register', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ValidationModule] });
    let errorSpy: MockInstance;
    let warnSpy: MockInstance;

    beforeEach(() => {
        enableDevValidations({ throwOn: [] });
        gridsManager.reset();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        gridsManager.reset();
        errorSpy.mockRestore();
        warnSpy.mockRestore();
    });

    const rowData = Array.from({ length: 10 }, (_, i) => ({ a: i }));
    const consoleOutput = () => [...errorSpy.mock.calls, ...warnSpy.mock.calls].flat().join(' ');

    test('registers a module globally for subsequent grids', async () => {
        gridsManager.createGrid('before', { columnDefs: [{ field: 'a' }], rowData, pagination: true });
        await waitForMissingModuleReports();
        expect(consoleOutput()).toContain('PaginationModule');

        errorSpy.mockClear();
        warnSpy.mockClear();
        ModuleRegistry.register(PaginationModule);

        const api = gridsManager.createGrid('after', {
            columnDefs: [{ field: 'a' }],
            rowData,
            pagination: true,
            paginationPageSize: 5,
        });
        await waitForMissingModuleReports();
        expect(consoleOutput()).not.toContain('PaginationModule');
        expect(api.paginationGetPageSize()).toBe(5);
        expect(api.paginationGetTotalPages()).toBe(2);
    });
});
