import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager } from 'ag-test-utils';

import { enableDevValidations } from 'ag-grid-community';
import { ColumnMenuModule } from 'ag-grid-enterprise';

const LEGACY_THEME_DEPRECATED = "`theme: 'legacy'` is deprecated";

/** Keeps the test's console warnings off the output; the returned function lists the texts of those numbered `id`. */
function captureWarnings(): (id: number) => string[] {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnSpy.mockRestore());
    return (id) => warnSpy.mock.calls.map((args) => args.join(' ')).filter((text) => text.includes(`warning #${id} `));
}

describe('styled root legacy theme classes on popups', () => {
    const gridMgr = new TestGridsManager({ modules: [ColumnMenuModule] });
    let eGridDiv: HTMLElement;

    beforeEach(() => {
        // suppress the deprecation warning that theme: 'legacy' logs
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [306] });
        eGridDiv = document.createElement('div');
        eGridDiv.className = 'ag-theme-sas';
        document.body.appendChild(eGridDiv);
    });

    afterEach(() => {
        gridMgr.reset();
        eGridDiv.remove();
    });

    test('copies the theme class to a popup styled root but not the grid root styled root', async () => {
        const warned = captureWarnings();
        const api = await gridMgr.createGridAndWait(eGridDiv, {
            theme: 'legacy',
            columnDefs: [{ field: 'make' }],
            rowData: [{ make: 'Tesla' }],
        });

        // the grid's own styled root inherits the theme from eGridDiv, so must not re-apply it
        expect(document.querySelector('.ag-styled-root.ag-theme-sas')).toBeNull();

        // popups can be mounted outside the themed element, so their styled root copies the class
        api.showColumnMenu('make');
        const menu = await waitFor(() => {
            const el = document.querySelector('.ag-menu');
            if (!el) {
                throw new Error('Column menu not shown');
            }
            return el;
        });
        expect(menu.closest('.ag-styled-root.ag-theme-sas')).not.toBeNull();
        expect(warned(306)).toEqual([expect.stringContaining(LEGACY_THEME_DEPRECATED)]);
    });

    test('updates the popup styled root when the theme class on an ancestor changes', async () => {
        captureWarnings();
        const api = await gridMgr.createGridAndWait(eGridDiv, {
            theme: 'legacy',
            columnDefs: [{ field: 'make' }],
            rowData: [{ make: 'Tesla' }],
        });
        api.showColumnMenu('make');
        const menu = await waitFor(() => {
            const el = document.querySelector('.ag-menu');
            if (!el) {
                throw new Error('Column menu not shown');
            }
            return el;
        });

        eGridDiv.className = 'ag-theme-sas-dark';

        await waitFor(() => expect(menu.closest('.ag-styled-root.ag-theme-sas-dark')).not.toBeNull());
        expect(menu.closest('.ag-styled-root.ag-theme-sas')).toBeNull();
    });
});
