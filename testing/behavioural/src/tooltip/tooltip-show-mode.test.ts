import { fireEvent } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { TestGridsManager, getVisibleTooltips } from 'ag-test-utils';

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
