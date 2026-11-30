import { TestGridsManager } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import { ClientSideRowModelModule, ValidationModule, enableDevValidations } from 'ag-grid-community';
import { ColumnsToolPanelModule, SideBarModule } from 'ag-grid-enterprise';

describe('deprecated icon keys', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, ValidationModule, SideBarModule, ColumnsToolPanelModule],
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

    const warnedText = () => [...warnSpy.mock.calls, ...errorSpy.mock.calls].flat().join(' ');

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

    test('unknown icon suggestions never recommend a deprecated key', async () => {
        gridsManager.createGrid('g', {
            columnDefs: [{ field: 'a' }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'smallDwn',
                        toolPanel: 'agColumnsToolPanel',
                    },
                ],
            },
        });
        await vi.waitFor(() => expect(warnSpy.mock.calls.flat().join(' ')).toContain('warning #134'));
        expect(warnSpy.mock.calls.flat().join(' ')).not.toContain('smallDown');
    });
});
