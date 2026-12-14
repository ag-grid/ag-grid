import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import { ModuleRegistry } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';

describe('React sidebar Tab entry', () => {
    beforeAll(() => ModuleRegistry.registerModules([AllEnterpriseModule]));

    afterEach(() => cleanup());

    test('enters the left sidebar before the grid body', async () => {
        const { container } = render(
            <AgGridReact
                columnDefs={[{ field: 'name' }]}
                rowData={[{ name: 'Alice' }]}
                sideBar={{ position: 'left', toolPanels: ['columns'], defaultToolPanel: 'columns' }}
            />
        );
        await waitFor(() => expect(container.querySelector('.ag-cell')).not.toBeNull());
        const button = container.querySelector<HTMLElement>('.ag-selected .ag-side-button-button')!;
        const guard = container.querySelector<HTMLElement>('.ag-tab-guard-top')!;

        act(() => guard.focus());

        expect(document.activeElement).toBe(button);
    });
});
