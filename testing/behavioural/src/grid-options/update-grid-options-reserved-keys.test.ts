import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';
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
