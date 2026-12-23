import { fireEvent, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { TestGridsManager, getVisibleTooltips } from 'ag-test-utils';

import type { ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import { TooltipModule, getGridElement } from 'ag-grid-community';

import { allowLegacyTooltipProperties, resetLegacyTooltipProperties } from './legacyTooltipTestUtils';
import {
    FITTING_VALUE_CASES,
    SHOW_MODE_CASES,
    SHOW_MODE_COLUMN_DEFS,
    SHOW_MODE_DEFAULT_COL_DEF,
    TRUNCATED_NAME,
    checkShowModeTooltip,
    getCellTextElement,
    measureByText,
    setTruncated,
} from './showModeTooltipTestUtils';

class LabelRenderer implements ICellRendererComp {
    private readonly label = document.createElement('span');

    public init(params: ICellRendererParams): void {
        this.label.textContent = params.value;
        params.setTooltipTruncationCheck(() => this.checkTruncation());
    }

    public getGui(): HTMLElement {
        return this.label;
    }

    public refresh(): boolean {
        return false;
    }

    public checkTruncation(): boolean | undefined {
        return this.label.scrollWidth > this.label.clientWidth;
    }
}

describe('Tooltip show modes', () => {
    const grids = new TestGridsManager({ modules: [TooltipModule] });

    afterEach(() => {
        grids.reset();
        resetLegacyTooltipProperties();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    test.each(SHOW_MODE_CASES.flatMap((scenario) => [false, true].map((native) => ({ ...scenario, native }))))(
        '$mode checks configured cell and header content (truncated=$truncated, native=$native)',
        async ({ mode, truncated, visible, native }) => {
            allowLegacyTooltipProperties();
            const api = await grids.createGridAndWait('show-modes', {
                defaultColDef: SHOW_MODE_DEFAULT_COL_DEF,
                columnDefs: SHOW_MODE_COLUMN_DEFS,
                rowData: [{ value: 'Displayed value' }],
                tooltipShowMode: mode,
                enableBrowserTooltips: native,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const grid = getGridElement(api)!;
            vi.useFakeTimers();
            for (const { colId: id } of SHOW_MODE_COLUMN_DEFS) {
                const cell = grid.querySelector<HTMLElement>(`.ag-cell[col-id="${id}"]`)!;
                const header = grid.querySelector<HTMLElement>(`.ag-header-cell[col-id="${id}"]`)!;
                setTruncated(cell, truncated);
                setTruncated(header.querySelector<HTMLElement>('.ag-header-cell-text')!, truncated);
                const text = id === 'different' ? 'Additional information' : 'Displayed value';
                const expected = visible.includes(id) ? text : undefined;
                await checkShowModeTooltip(cell, native, expected);
                await checkShowModeTooltip(header, native, expected);
            }
        }
    );

    test.each(SHOW_MODE_CASES.flatMap((scenario) => [false, true].map((native) => ({ ...scenario, native }))))(
        '$mode checks renderer truncation only when needed (truncated=$truncated, native=$native)',
        async ({ mode, truncated, visible, native }) => {
            allowLegacyTooltipProperties();
            const measure = vi.spyOn(LabelRenderer.prototype, 'checkTruncation');
            const api = await grids.createGridAndWait('renderer-modes', {
                defaultColDef: { ...SHOW_MODE_DEFAULT_COL_DEF, cellRenderer: LabelRenderer },
                columnDefs: SHOW_MODE_COLUMN_DEFS,
                rowData: [{ value: 'Displayed value' }],
                tooltipShowMode: mode,
                enableBrowserTooltips: native,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const grid = getGridElement(api)!;
            vi.useFakeTimers();
            expect(measure).not.toHaveBeenCalled();
            for (const { colId: id } of SHOW_MODE_COLUMN_DEFS) {
                const cell = grid.querySelector<HTMLElement>(`.ag-cell[col-id="${id}"]`)!;
                setTruncated(cell, !truncated);
                setTruncated(cell.querySelector('span')!, truncated);
                const text = id === 'different' ? 'Additional information' : 'Displayed value';
                measure.mockClear();
                await checkShowModeTooltip(cell, native, visible.includes(id) ? text : undefined);
                const needsMeasurement =
                    (mode === 'auto' && ['automatic', 'same', 'legacy'].includes(id)) ||
                    (mode === 'whenTruncated' && ['same', 'different', 'legacy'].includes(id));
                if (!needsMeasurement) {
                    expect(measure).not.toHaveBeenCalled();
                }
            }
        }
    );

    test.each(['auto', 'whenTruncated'] as const)('%s preserves the unmeasured fallback', async (mode) => {
        class UnmeasuredRenderer {
            public getGui(): HTMLElement {
                return document.createElement('span');
            }
        }
        vi.spyOn(LabelRenderer.prototype, 'checkTruncation').mockReturnValue(undefined);
        const api = await grids.createGridAndWait('renderer-fallback', {
            defaultColDef: { field: 'value', tooltip: true },
            columnDefs: [
                { colId: 'unknown', cellRenderer: LabelRenderer },
                { colId: 'unregistered', cellRenderer: UnmeasuredRenderer },
                { colId: 'markup', cellRenderer: () => '<b>Displayed value</b>' },
                { colId: 'element', cellRenderer: () => document.createElement('span') },
            ],
            rowData: [{ value: 'Displayed value' }],
            tooltipShowMode: mode,
            enableBrowserTooltips: true,
        });
        vi.useFakeTimers();
        const cells = getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-cell');
        expect(cells).toHaveLength(4);
        for (const cell of cells) {
            setTruncated(cell, mode === 'auto');
            await checkShowModeTooltip(cell, true, mode === 'whenTruncated' ? 'Displayed value' : undefined);
        }
    });

    test('a plain text function renderer does not opt into automatic previews of the underlying value', async () => {
        const api = await grids.createGridAndWait('function-auto', {
            columnDefs: [{ field: 'value', cellRenderer: () => 'Rendered text' }],
            rowData: [{ value: 'Underlying value' }],
            tooltipShowMode: 'auto',
            enableBrowserTooltips: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        expect(cell).toHaveTextContent('Rendered text');
        setTruncated(cell, true);
        vi.useFakeTimers();
        await checkShowModeTooltip(cell, true);
    });

    test.each([false, true])(
        "a function renderer's own truncation check takes precedence over the measured text (truncated=%s)",
        async (truncated) => {
            const api = await grids.createGridAndWait('function-own-check', {
                columnDefs: [
                    {
                        field: 'value',
                        tooltip: true,
                        cellRenderer: (params: ICellRendererParams) => {
                            params.setTooltipTruncationCheck(() => truncated);
                            return 'Rendered text';
                        },
                    },
                ],
                rowData: [{ value: 'Underlying value' }],
                tooltipShowMode: 'whenTruncated',
                enableBrowserTooltips: true,
            });
            const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
            expect(cell).toHaveTextContent('Rendered text');
            setTruncated(cell, !truncated);
            vi.useFakeTimers();
            await checkShowModeTooltip(cell, true, truncated ? 'Underlying value' : undefined);
        }
    );

    test('a deferred renderer does not keep the truncation check of its loading renderer', async () => {
        const registerLoading = vi.fn();
        class LoadingRenderer implements ICellRendererComp {
            public init(params: ICellRendererParams): void {
                registerLoading();
                params.setTooltipTruncationCheck(() => false);
            }
            public getGui(): HTMLElement {
                return document.createElement('i');
            }
            public refresh(): boolean {
                return false;
            }
        }
        class DeferredRenderer implements ICellRendererComp {
            public getGui(): HTMLElement {
                const gui = document.createElement('b');
                gui.textContent = 'Deferred';
                return gui;
            }
            public refresh(): boolean {
                return false;
            }
        }
        const api = await grids.createGridAndWait('deferred-renderer', {
            columnDefs: [
                {
                    field: 'value',
                    tooltip: true,
                    cellRenderer: DeferredRenderer,
                    cellRendererParams: { deferRender: true },
                    loadingCellRenderer: LoadingRenderer,
                },
            ],
            rowData: [{ value: 'Displayed value' }],
            tooltipShowMode: 'whenTruncated',
            enableBrowserTooltips: true,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        await waitFor(() => expect(cell).toHaveTextContent('Deferred'));
        expect(registerLoading).toHaveBeenCalled();
        vi.useFakeTimers();
        // an unmeasured renderer shows its tooltip
        await checkShowModeTooltip(cell, true, 'Displayed value');
    });

    test('a full-width renderer can measure a tooltip it registered without a predicate', async () => {
        class FullWidthRenderer extends LabelRenderer {
            public override init(params: ICellRendererParams): void {
                super.init(params);
                this.getGui().textContent = params.data.value;
                params.setTooltip('Details');
            }
        }
        const api = await grids.createGridAndWait('full-width-renderer', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ value: 'Displayed value' }],
            isFullWidthRow: () => true,
            fullWidthCellRenderer: FullWidthRenderer,
            tooltipShowMode: 'whenTruncated',
            enableBrowserTooltips: true,
        });
        const source = getGridElement(api)!.querySelector<HTMLElement>('.ag-full-width-row')!;
        const label = source.querySelector('span')!;
        vi.useFakeTimers();
        setTruncated(label, false);
        await checkShowModeTooltip(source, true);
        setTruncated(label, true);
        await checkShowModeTooltip(source, true, 'Details');
    });

    test('a setTooltip predicate takes precedence over the renderer measurement on each hover', async () => {
        let show = true;
        const measure = vi.spyOn(LabelRenderer.prototype, 'checkTruncation');
        class Renderer extends LabelRenderer {
            public override init(params: ICellRendererParams): void {
                super.init(params);
                params.setTooltip('Details', () => show);
            }
        }
        const api = await grids.createGridAndWait('renderer-override', {
            columnDefs: [{ field: 'value', cellRenderer: Renderer }],
            rowData: [{ value: 'Displayed value' }],
            tooltipShowMode: 'whenTruncated',
            tooltipShowDelay: 0,
        });
        const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell')!;
        vi.useFakeTimers();
        await checkShowModeTooltip(cell, false, 'Details');
        show = false;
        await checkShowModeTooltip(cell, false);
        expect(measure).not.toHaveBeenCalled();
    });

    test.each(['auto', 'whenDifferent'] as const)(
        '%s compares against the default formatted tooltip value',
        async (mode) => {
            const api = await grids.createGridAndWait('formatted-show-mode', {
                defaultColDef: { field: 'price', valueFormatter: ({ value }) => `£${value.toFixed(2)}` },
                columnDefs: [
                    { colId: 'raw', tooltip: ({ value }) => String(value) },
                    { colId: 'formatted', tooltip: true },
                    { colId: 'automatic' },
                ],
                rowData: [{ price: 10 }],
                tooltipShowMode: mode,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const grid = getGridElement(api)!;
            vi.useFakeTimers();
            for (const id of ['raw', 'formatted', 'automatic']) {
                const cell = grid.querySelector<HTMLElement>(`.ag-cell[col-id="${id}"]`)!;
                expect(cell).toHaveTextContent('£10.00');
                setTruncated(cell, false);
                await checkShowModeTooltip(cell, false, id === 'raw' ? '10' : undefined);
            }
        }
    );

    test.each(FITTING_VALUE_CASES)(
        'a %s tooltip (%s) of a cell closes when a new value of the cell fits',
        async (mode, tooltip) => {
            const api = await grids.createGridAndWait('fitting-value', {
                columnDefs: [{ field: 'name', width: 135, tooltip }],
                rowData: [{ id: 'r1', name: TRUNCATED_NAME }],
                getRowId: (params) => params.data.id,
                tooltipShowMode: mode,
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const cell = getGridElement(api)!.querySelector<HTMLElement>('.ag-cell[col-id="name"]')!;
            const text = getCellTextElement(cell);
            measureByText(text);
            vi.useFakeTimers();
            fireEvent.mouseEnter(cell);
            await vi.advanceTimersByTimeAsync(1);
            expect(getVisibleTooltips().map((element) => element.textContent)).toEqual([tooltip ?? TRUNCATED_NAME]);

            api.getRowNode('r1')!.setDataValue('name', 'Bob');
            await vi.advanceTimersByTimeAsync(1);
            expect({
                text: text.textContent,
                shown: getVisibleTooltips().map((element) => element.textContent),
            }).toEqual({
                text: 'Bob',
                shown: [],
            });
        }
    );
});
