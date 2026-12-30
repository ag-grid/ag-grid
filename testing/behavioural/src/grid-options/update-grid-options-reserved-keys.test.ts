import { waitFor } from '@testing-library/dom';
import { TestGridsManager, waitForMissingModuleReports } from 'ag-test-utils';
import type { MockInstance } from 'vitest';

import type { GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, ValidationModule, enableDevValidations } from 'ag-grid-community';

const RESERVED_KEYS = ['__proto__', 'constructor', 'prototype'];

describe('updateGridOptions with keys reserved by Object', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ValidationModule] });

    let consoleWarnSpy: MockInstance<typeof console.warn>;

    const warnedReservedKeys = () =>
        consoleWarnSpy.mock.calls.map((args) => args.join(' ')).filter((msg) => msg.includes('warning #366'));

    beforeEach(() => {
        // Warning #366 is triggered on purpose here, so validations must not throw or cover the no-rows overlay.
        enableDevValidations({ throwOn: [], showOverlayOn: [] });
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        gridsManager.reset();
        consoleWarnSpy.mockRestore();
    });

    test.each(RESERVED_KEYS)('%s is ignored with a warning, and the other options in the call apply', async (key) => {
        const api = gridsManager.createGrid('myGrid', { columnDefs: [{ field: 'a' }], rowData: [{ a: 1 }] });
        const options: Partial<GridOptions> = JSON.parse(
            `{"${key}": {"overlayNoRowsTemplate": "<b class=\\"reserved\\">x</b>"}, "rowData": []}`
        );

        api.updateGridOptions(options);

        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        await waitFor(() => expect(gridDiv.querySelector('.ag-overlay-no-rows-center')).not.toBeNull());
        expect(gridDiv.querySelector('.reserved')).toBeNull();
        expect(warnedReservedKeys()).toEqual([expect.stringContaining(`\`${key}\``)]);
    });
});

describe('options named after built-in object members', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, ValidationModule] });

    let consoleErrorSpy: MockInstance<typeof console.error>;
    let consoleWarnSpy: MockInstance<typeof console.warn>;

    beforeEach(() => {
        // The unknown option names are reported as invalid, so validations must not throw or cover the grid.
        enableDevValidations({ throwOn: [], showOverlayOn: [] });
        consoleErrorSpy = vitest.spyOn(console, 'error').mockImplementation(() => {});
        consoleWarnSpy = vitest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        gridsManager.reset();
        vitest.restoreAllMocks();
    });

    /** Codes of the logged diagnostics, e.g. `#307`. */
    const loggedCodes = () =>
        [...consoleErrorSpy.mock.calls, ...consoleWarnSpy.mock.calls].map(
            (args) => /#\d+/.exec(args.join(' '))?.[0] ?? args.join(' ')
        );

    test.each(['__proto__', 'constructor', 'toString'])(
        '%s in the grid options is only reported as an invalid option',
        async (key) => {
            const options: GridOptions = JSON.parse(
                `{"${key}": {"x": 1}, "columnDefs": [{"field": "a"}], "rowData": [{"a": 1}]}`
            );
            const api = gridsManager.createGrid('myGrid', options);

            await waitForMissingModuleReports();
            expect(api.getColumnDefs()).toHaveLength(1);
            expect(loggedCodes()).toEqual(['#307', '#310']);
        }
    );

    test('toString in a column definition is only reported as an invalid property', async () => {
        const columnDefs: GridOptions['columnDefs'] = JSON.parse('[{"field": "a", "toString": "x"}]');
        const api = gridsManager.createGrid('myGrid', { columnDefs, rowData: [{ a: 1 }] });

        await waitForMissingModuleReports();
        expect(api.getColumnDefs()).toHaveLength(1);
        expect(loggedCodes()).toEqual(['#307', '#310']);
    });
});
