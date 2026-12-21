import { TestGridsManager } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import { ClientSideRowModelModule, ValidationModule, _errMsg, enableDevValidations } from 'ag-grid-community';
import { GridChartsModule } from 'ag-grid-enterprise';

describe('deprecated GridChartsModule', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ValidationModule, GridChartsModule],
    });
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

    test('logs error #334 naming IntegratedChartsModule', () => {
        gridsManager.createGrid('g', { columnDefs: [{ field: 'a' }], rowData: [{ a: 1 }] });
        const output = errorSpy.mock.calls.flat().join(' ');
        expect(output).toContain('error #334');
        expect(_errMsg(334)).toContain('IntegratedChartsModule');
    });
});
