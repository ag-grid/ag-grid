import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { ALL_SEVERITIES } from 'ag-test-utils';
import React from 'react';

import { ClientSideRowModelModule, ModuleRegistry, enableDevValidations, themeQuartz } from 'ag-grid-community';
import { AgGridReact } from 'ag-grid-react';

describe('styled root themes (React)', () => {
    beforeAll(() => {
        ModuleRegistry.registerModules([ClientSideRowModelModule]);
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    test('does not re-apply a legacy theme class to the internal styled root', async () => {
        // suppress the deprecation warning that theme: 'legacy' logs
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const rendered = render(
            <AgGridReact
                className="ag-theme-sas"
                theme="legacy"
                rowData={[{ make: 'Tesla' }]}
                columnDefs={[{ field: 'make' }]}
            />
        );

        await rendered.findByText('Tesla');

        expect(rendered.container.querySelectorAll('.ag-theme-sas')).toHaveLength(1);
        expect(rendered.container.firstElementChild).toHaveClass('ag-theme-sas');
        expect(rendered.container.querySelector('.ag-styled-root.ag-theme-sas')).toBeNull();
        expect(warnSpy).toHaveBeenCalledWith(
            'AG Grid: warning #306',
            expect.stringContaining("`theme: 'legacy'` is deprecated"),
            expect.any(String)
        );
    });

    test('continues to apply Theming API classes to the internal styled root', async () => {
        const rendered = render(
            <AgGridReact
                className="customer-grid"
                theme={themeQuartz}
                rowData={[{ make: 'Tesla' }]}
                columnDefs={[{ field: 'make' }]}
            />
        );

        await rendered.findByText('Tesla');

        expect(rendered.container.querySelector('.ag-styled-root[class*="ag-theme-"]')).not.toBeNull();
    });
});
