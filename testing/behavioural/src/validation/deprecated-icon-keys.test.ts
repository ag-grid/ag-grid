import { TestGridsManager, waitForMissingModuleReports } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { GridApi, IconName } from 'ag-grid-community';
import { ClientSideRowModelModule, ValidationModule, enableDevValidations } from 'ag-grid-community';

describe('deprecated icon keys', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ValidationModule] });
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

    const warnedText = () => [...warnSpy.mock.calls, ...errorSpy.mock.calls].flat().join(' ');

    const iconsWithoutWarningId: Record<string, string> = {
        smallUp: 'a',
        colorPicker: 'a',
        checkboxChecked: 'a',
        checkboxIndeterminate: 'a',
        checkboxUnchecked: 'a',
        radioButtonOn: 'a',
        radioButtonOff: 'a',
    };

    test.each([
        ['smallDown', 262],
        ['smallLeft', 263],
        ['smallRight', 264],
    ] as const)('grid option icons.%s warns #%i', (key, id) => {
        gridsManager.createGrid('g', { columnDefs: [{ field: 'a' }], icons: { [key]: 'x' } });
        expect(warnedText()).toContain(`error #${id} `);
    });

    test.each([
        ['smallDown', 262],
        ['smallLeft', 263],
        ['smallRight', 264],
    ] as const)('colDef icons.%s warns #%i', async (key, id) => {
        gridsManager.createGrid('g', { columnDefs: [{ field: 'a', icons: { [key]: 'x' } }], rowData: [{ a: 1 }] });
        await vi.waitFor(() => expect(warnedText()).toContain(`error #${id} `));
    });

    test('keys without a deprecation id produce no warning', async () => {
        gridsManager.createGrid('g', {
            columnDefs: [{ field: 'a', icons: iconsWithoutWarningId }],
            icons: iconsWithoutWarningId,
            rowData: [{ a: 1 }],
        });
        await waitForMissingModuleReports();
        expect(warnedText()).not.toMatch(/#(134|262|263|264)\b/);
    });

    test('unknown icon suggestions never recommend a deprecated key', () => {
        const api: GridApi = gridsManager.createGrid('g', { columnDefs: [{ field: 'a' }] });
        const validation = (api.getAllGridColumns()![0] as any).beans.validation;
        validation.validateIcon('smallDwn' as IconName);
        expect(warnSpy.mock.calls.flat().join(' ')).toContain('warning #134');
        expect(warnSpy.mock.calls.flat().join(' ')).not.toContain('smallDown');
    });
});
