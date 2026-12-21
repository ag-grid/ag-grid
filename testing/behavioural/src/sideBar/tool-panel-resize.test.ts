import { fireEvent, waitFor } from '@testing-library/dom';
import { TestGridsManager, triggerResizeObservers } from 'ag-test-utils';

import type { GetLocaleTextParams, GridOptions, GridSizeChangedEvent, ToolPanelDef } from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

class CustomToolPanel {
    private readonly gui = document.createElement('input');

    public getGui(): HTMLElement {
        return this.gui;
    }

    public refresh(): boolean {
        return true;
    }
}

describe('tool panel splitter accessibility', () => {
    const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => gridsManager.reset());

    async function createGrid(localisation: Pick<GridOptions, 'localeText' | 'getLocaleText'> = {}) {
        const definition: ToolPanelDef = {
            id: 'custom',
            labelKey: 'customPanel',
            labelDefault: 'Custom panel',
            iconKey: 'columns',
            toolPanel: CustomToolPanel,
            width: 250,
        };
        const api = await gridsManager.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ name: 'Alice' }],
            localeText: { customPanel: 'Painel personalizado', renamedPanel: 'Painel atualizado' },
            ...localisation,
            sideBar: { toolPanels: [definition], defaultToolPanel: 'custom' },
        });
        const grid = getGridElement(api)!;
        const panel = grid.querySelector<HTMLElement>('.ag-tool-panel-wrapper')!;
        const sidebar = grid.querySelector<HTMLElement>('.ag-side-bar')!;
        const body = grid.querySelector<HTMLElement>('.ag-root-wrapper-body')!;
        Object.defineProperty(panel, 'offsetWidth', {
            configurable: true,
            get: () => Number.parseFloat(panel.style.getPropertyValue('--ag-horizontal-size')) || 250,
        });
        Object.defineProperty(sidebar, 'offsetWidth', { configurable: true, get: () => panel.offsetWidth + 34 });
        Object.defineProperty(body, 'clientWidth', { configurable: true, value: 800 });
        const sizeEvent: GridSizeChangedEvent = {
            type: 'gridSizeChanged',
            api,
            context: api.getGridOption('context'),
            clientWidth: 800,
            clientHeight: 500,
        };
        api.dispatchEvent(sizeEvent);
        return {
            api,
            grid,
            panel,
            definition,
            splitter: panel.querySelector<HTMLElement>('.ag-tool-panel-horizontal-resize')!,
        };
    }

    test('names the custom panel splitter and exposes its measured width and effective range', async () => {
        const { panel, splitter } = await createGrid();

        expect(splitter.getAttribute('role')).toBe('separator');
        expect(splitter.getAttribute('aria-orientation')).toBe('vertical');
        expect(splitter.getAttribute('aria-label')).toBe('Resize Painel personalizado panel');
        expect(splitter.getAttribute('aria-controls')).toBe(panel.id);
        expect(splitter.tabIndex).toBe(0);
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('250'));
        expect(splitter.getAttribute('aria-valuetext')).toBe('250 pixels');
        expect(splitter.getAttribute('aria-valuemin')).toBe('100');
        expect(splitter.getAttribute('aria-valuemax')).toBe('766');
    });

    test.each(['localeText', 'getLocaleText'])('localises the resize name and width through %s', async (source) => {
        const translations: Record<string, string> = {
            customPanel: 'Colonnes',
            ariaLabelToolPanelResize: 'Panneau ${panelName} : redimensionner',
            ariaValueToolPanelWidth: '${width} pixels de largeur',
        };
        const localisation =
            source === 'localeText'
                ? { localeText: translations }
                : { getLocaleText: ({ key, defaultValue }: GetLocaleTextParams) => translations[key] ?? defaultValue };
        const { splitter } = await createGrid(localisation);

        await waitFor(() => expect(splitter.getAttribute('aria-valuetext')).toBe('250 pixels de largeur'));
        expect(splitter.getAttribute('aria-label')).toBe('Panneau Colonnes : redimensionner');
        splitter.focus();
        fireEvent.keyDown(splitter, { key: 'ArrowLeft' });
        expect(splitter.getAttribute('aria-valuenow')).toBe('260');
        expect(splitter.getAttribute('aria-valuetext')).toBe('260 pixels de largeur');
    });

    test('refreshes the width range when the side bar widens without the panel or grid resizing', async () => {
        const { grid, panel, splitter } = await createGrid();
        await waitFor(() => expect(splitter.getAttribute('aria-valuemax')).toBe('766'));
        // Deliver every observer's pending first report, so only the side bar's change is reported below.
        triggerResizeObservers();

        // The side bar buttons widen, e.g. once a web font loads, while the panel and grid keep their size.
        const sidebar = grid.querySelector<HTMLElement>('.ag-side-bar')!;
        Object.defineProperty(sidebar, 'offsetWidth', { configurable: true, get: () => panel.offsetWidth + 36 });
        triggerResizeObservers(sidebar);

        await waitFor(() => expect(splitter.getAttribute('aria-valuemax')).toBe('764'));
        expect(splitter.getAttribute('aria-valuenow')).toBe('250');
    });

    test('returns the panel to its preferred width when grid space returns', async () => {
        const { api, grid, splitter } = await createGrid();
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('250'));

        const body = grid.querySelector<HTMLElement>('.ag-root-wrapper-body')!;
        const resizeGrid = (clientWidth: number) => {
            Object.defineProperty(body, 'clientWidth', { configurable: true, value: clientWidth });
            const sizeEvent: GridSizeChangedEvent = {
                type: 'gridSizeChanged',
                api,
                context: api.getGridOption('context'),
                clientWidth,
                clientHeight: 500,
            };
            api.dispatchEvent(sizeEvent);
        };

        resizeGrid(200);
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('166'));
        resizeGrid(800);
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('250'));

        splitter.focus();
        fireEvent.keyDown(splitter, { key: 'ArrowLeft' });
        expect(splitter.getAttribute('aria-valuenow')).toBe('260');
        resizeGrid(200);
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('166'));
        resizeGrid(800);
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('260'));
    });

    test('refreshes the name and width limits when a custom panel instance is reused', async () => {
        const { api, definition, splitter } = await createGrid();
        const instance = api.getToolPanelInstance('custom');
        await waitFor(() => expect(splitter.getAttribute('aria-valuenow')).toBe('250'));

        api.setGridOption('sideBar', {
            toolPanels: [{ ...definition, labelKey: 'renamedPanel', minWidth: 240, maxWidth: 255 }],
            defaultToolPanel: 'custom',
        });

        expect(api.getToolPanelInstance('custom')).toBe(instance);
        await waitFor(() => expect(splitter.getAttribute('aria-label')).toBe('Resize Painel atualizado panel'));
        expect(splitter.getAttribute('aria-valuemin')).toBe('240');
        expect(splitter.getAttribute('aria-valuemax')).toBe('255');
        splitter.focus();
        fireEvent.keyDown(splitter, { key: 'ArrowLeft' });
        expect(splitter.getAttribute('aria-valuenow')).toBe('255');
        expect(splitter.getAttribute('aria-valuetext')).toBe('255 pixels');
        fireEvent.keyDown(splitter, { key: 'ArrowRight' });
        fireEvent.keyDown(splitter, { key: 'ArrowRight' });
        expect(splitter.getAttribute('aria-valuenow')).toBe('240');
        expect(splitter.getAttribute('aria-valuetext')).toBe('240 pixels');
    });
});
