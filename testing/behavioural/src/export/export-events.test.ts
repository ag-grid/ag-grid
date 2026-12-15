import { waitFor } from '@testing-library/dom';
import { ALL_SEVERITIES, TestGridsManager, asyncSetTimeout, objectUrls } from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, CsvExportModule, enableDevValidations, getGridElement } from 'ag-grid-community';
import {
    ColumnMenuModule,
    ColumnsToolPanelModule,
    ContextMenuModule,
    ExcelExportModule,
    PdfExportModule,
    ToolbarModule,
} from 'ag-grid-enterprise';

import { openToolPanelContextMenu } from '../columnToolPanel/toolPanelContextMenuHarness';

describe('export start and end events', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            CsvExportModule,
            ExcelExportModule,
            PdfExportModule,
            ContextMenuModule,
            ColumnMenuModule,
            ColumnsToolPanelModule,
            ToolbarModule,
        ],
    });

    beforeEach(() => {
        objectUrls.init();
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    const createGrid = async (gridOptions: GridOptions = {}) => {
        const calls: string[] = [];
        const events: any[] = [];
        const api = await gridsManager.createGridAndWait('export-events', {
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'John' }],
            ...gridOptions,
            onExportStart: (event) => {
                calls.push('start');
                events.push(event);
            },
            onExportEnd: (event) => {
                calls.push('end');
                events.push(event);
            },
        });
        return { api, calls, events };
    };

    const clickMenuItem = async (name: string) => {
        const item = await waitFor(() => {
            const options = Array.from(document.querySelectorAll<HTMLElement>('.ag-menu-option'));
            const option = options.find((el) => el.querySelector('.ag-menu-option-text')?.textContent === name);
            expect(option).toBeDefined();
            return option!;
        });
        item.click();
    };

    const expectMenuExportEvents = async (events: any[], format: string, source: string) => {
        await waitFor(() => expect(events.map((event) => event.type)).toEqual(['exportStart', 'exportEnd']));
        expect(events[0]).toMatchObject({ format, source });
        expect(events[1]).toMatchObject({ format, source, success: true });
    };

    test.each([
        { format: 'csv', run: (api: GridApi) => api.exportDataAsCsv() },
        { format: 'excel', run: (api: GridApi) => api.exportDataAsExcel() },
        { format: 'pdf', run: (api: GridApi) => api.exportDataAsPdf() },
    ])(
        '$format export delivers exportEnd before the awaited call returns, so the grid can be destroyed',
        async ({ format, run }) => {
            const { api, events } = await createGrid();

            await run(api);
            api.destroy();

            expect(events.map((event) => event.type)).toEqual(['exportStart', 'exportEnd']);
            expect(events[1]).toMatchObject({ format, success: true });
        }
    );

    test.each([
        { format: 'csv', run: (api: GridApi) => api.exportDataAsCsv({ fileName: 'athletes.csv' }) },
        { format: 'excel', run: (api: GridApi) => api.exportDataAsExcel({ fileName: 'athletes.xlsx' }) },
        { format: 'pdf', run: (api: GridApi) => api.exportDataAsPdf({ fileName: 'athletes.pdf' }) },
    ])(
        '$format export from the api fires start synchronously, then end with the file name',
        async ({ format, run }) => {
            const { api, calls, events } = await createGrid();

            const exported = run(api);
            expect(calls).toEqual(['start']);
            expect(events[0]).toMatchObject({ type: 'exportStart', format, source: 'api' });

            await exported;
            await waitFor(() => expect(calls).toEqual(['start', 'end']));
            expect(events[1]).toMatchObject({
                type: 'exportEnd',
                format,
                source: 'api',
                success: true,
                fileName: `athletes.${format === 'excel' ? 'xlsx' : format}`,
            });
            expect(events[1].api).toBe(api);
        }
    );

    test('multi sheet excel export fires start then end', async () => {
        const { api, calls, events } = await createGrid();

        const sheet = api.getSheetDataForExcel()!;

        const params = { data: [sheet], fileName: 'sheets.xlsx' };
        const exported = api.exportMultipleSheetsAsExcel(params);
        params.fileName = 'later.xlsx';
        expect(calls).toEqual(['start']);

        await exported;
        await waitFor(() => expect(calls).toEqual(['start', 'end']));
        expect(events[1]).toMatchObject({ format: 'excel', source: 'api', success: true, fileName: 'sheets.xlsx' });
    });

    test.each<{ overlay: string; gridOptions: GridOptions }>([
        { overlay: 'shown', gridOptions: {} },
        { overlay: 'suppressed', gridOptions: { suppressOverlays: ['exporting'] } },
    ])(
        'a failing export with the overlay $overlay rejects and fires end with success false',
        async ({ gridOptions }) => {
            const { api, calls, events } = await createGrid(gridOptions);

            await expect(
                api.exportDataAsCsv({
                    processCellCallback: () => {
                        throw new Error('processCellCallback failed');
                    },
                })
            ).rejects.toThrow('processCellCallback failed');

            expect(calls).toEqual(['start', 'end']);
            expect(events[1]).toMatchObject({ success: false });
            expect(events[1].fileName).toBeUndefined();
        }
    );

    test('no events are fired when the export is suppressed', async () => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [51, 160] });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        onTestFinished(() => warnSpy.mockRestore());
        const { api, calls } = await createGrid({ suppressCsvExport: true, suppressExcelExport: true });

        await api.exportDataAsCsv();
        await api.exportDataAsExcel();
        await asyncSetTimeout(0);

        expect({ calls, warned: warnSpy.mock.calls.map((args) => args[0]) }).toEqual({
            calls: [],
            warned: ['AG Grid: warning #51', 'AG Grid: warning #160'],
        });
    });

    test('data getters do not fire events', async () => {
        const { api, calls } = await createGrid();

        api.getDataAsCsv();
        api.getDataAsExcel();
        await asyncSetTimeout(0);

        expect(calls).toEqual([]);
    });

    test.each([
        { item: 'csvExport', name: 'CSV Export', format: 'csv' },
        { item: 'excelExport', name: 'Excel Export', format: 'excel' },
        { item: 'pdfExport', name: 'PDF Export', format: 'pdf' },
    ] as const)('the $item context menu item reports source ui', async ({ item, name, format }) => {
        const { api, events } = await createGrid({ getContextMenuItems: () => [item] });

        api.showContextMenu();
        await clickMenuItem(name);

        await expectMenuExportEvents(events, format, 'ui');
    });

    test.each([
        { item: 'csvExport', name: 'CSV Export', params: 'defaultCsvExportParams' },
        { item: 'excelExport', name: 'Excel Export', params: 'defaultExcelExportParams' },
        { item: 'pdfExport', name: 'PDF Export', params: 'defaultPdfExportParams' },
    ] as const)('a failing $item menu export logs error 360 instead of rejecting', async ({ item, name, params }) => {
        enableDevValidations({ throwOn: ALL_SEVERITIES, suppress: [360] });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const failure = new Error('processCellCallback failed');
        const { api, events } = await createGrid({
            getContextMenuItems: () => [item],
            [params]: {
                processCellCallback: () => {
                    throw failure;
                },
            },
        });

        api.showContextMenu();
        await clickMenuItem(name);

        await waitFor(() =>
            expect(errorSpy).toHaveBeenCalledWith('AG Grid: error #360', 'Export failed', failure, expect.any(String))
        );
        expect(events[1]).toMatchObject({ type: 'exportEnd', source: 'ui', success: false });
    });

    test('an export item in the column menu reports source ui', async () => {
        const { api, events } = await createGrid({
            columnDefs: [{ field: 'athlete', mainMenuItems: ['csvExport'] }],
        });

        api.showColumnMenu('athlete');
        await clickMenuItem('CSV Export');

        await expectMenuExportEvents(events, 'csv', 'ui');
    });

    test('an export item in the columns tool panel menu reports source ui', async () => {
        const { api, events } = await createGrid({
            columnDefs: [{ field: 'athlete', columnMenuItems: ['csvExport'] }],
            sideBar: { toolPanels: ['columns'], defaultToolPanel: 'columns' },
        });

        await openToolPanelContextMenu(
            api.getToolPanelInstance('columns'),
            getGridElement(api)! as HTMLElement,
            'Athlete'
        );
        await clickMenuItem('CSV Export');

        await expectMenuExportEvents(events, 'csv', 'ui');
    });

    test('an export item in a toolbar menu reports source ui', async () => {
        const { api, events } = await createGrid({
            toolbar: {
                items: [
                    {
                        toolbarItem: 'agMenuToolbarItem',
                        label: 'Export',
                        toolbarItemParams: { menuItems: ['excelExport'] },
                    },
                ],
            },
        });

        getGridElement(api)!.querySelector<HTMLButtonElement>('.ag-toolbar-button')!.click();
        await clickMenuItem('Excel Export');

        await expectMenuExportEvents(events, 'excel', 'ui');
    });
});
