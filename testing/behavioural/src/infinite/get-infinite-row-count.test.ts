import { TestGridsManager, waitForMissingModuleReports } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import {
    ClientSideRowModelModule,
    InfiniteRowModelModule,
    ValidationModule,
    enableDevValidations,
} from 'ag-grid-community';

describe('api.getInfiniteRowCount', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, InfiniteRowModelModule, ValidationModule],
    });
    let warnSpy: MockInstance;
    let errorSpy: MockInstance;

    beforeEach(() => {
        enableDevValidations({ throwOn: [] });
        gridsManager.reset();
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        gridsManager.reset();
        warnSpy.mockRestore();
        errorSpy.mockRestore();
    });

    const count = (id: number) =>
        [...warnSpy.mock.calls, ...errorSpy.mock.calls].filter(([m]) => String(m).includes(`#${id}`)).length;

    test('matches the displayed row count with the infinite row model and warns once', async () => {
        const api = gridsManager.createGrid('g', {
            columnDefs: [{ field: 'a' }],
            rowModelType: 'infinite',
            datasource: {
                getRows: (p) => p.successCallback([{ a: 1 }, { a: 2 }, { a: 3 }], 3),
            },
        });
        await waitForMissingModuleReports();

        const rowCount = api.getInfiniteRowCount();
        expect(rowCount).toBe(3);
        expect(rowCount).toBe(api.getDisplayedRowCount());
        expect(count(308)).toBe(1);
    });

    test('returns undefined with the client-side row model, warns and logs no #311', () => {
        const api = gridsManager.createGrid('g', { columnDefs: [{ field: 'a' }], rowData: [{ a: 1 }] });

        expect(api.getInfiniteRowCount()).toBeUndefined();
        expect(count(308)).toBe(1);
        expect(count(311)).toBe(0);
    });
});
