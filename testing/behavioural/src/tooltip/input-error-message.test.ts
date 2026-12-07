import { getByTestId, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    ColumnFilterHarness,
    TestGridsManager,
    getVisibleTooltips,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
    waitForTooltips,
} from 'ag-test-utils';

import type { GridOptions } from 'ag-grid-community';
import {
    ClientSideRowModelModule,
    DateFilterModule,
    NumberFilterModule,
    TextEditorModule,
    TooltipModule,
    agTestIdFor,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';

/** Options that would delay, hide or replace an ordinary tooltip, none of which apply to error messages. */
const TOOLTIP_OPTIONS: GridOptions = {
    tooltipTrigger: 'hover',
    tooltipShowDelay: 5000,
    tooltipHideDelay: 1,
    enableBrowserTooltips: true,
};

describe('Input error messages', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, NumberFilterModule, DateFilterModule, TextEditorModule, TooltipModule],
    });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => {
        gridsManager.reset();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const openRangeFilter = async (filter: 'agNumberColumnFilter' | 'agDateColumnFilter') => {
        const api = await gridsManager.createGridAndWait('input-error-message', {
            ...TOOLTIP_OPTIONS,
            columnDefs: [{ field: 'value', filter, filterParams: { filterOptions: ['inRange'] } }],
            rowData: [{ value: 1 }],
        });
        return ColumnFilterHarness.open(api, 'value');
    };

    test('shows as soon as a focused input becomes invalid, stays until it is valid, and ignores tooltip options', async () => {
        const filter = await openRangeFilter('agNumberColumnFilter');
        await filter.setNumber(5, 0);
        const to = filter.input('number', 1);
        to.focus();

        await filter.setNumber(1, 1);
        expect(getVisibleTooltips()).toHaveLength(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Must be greater than 5');
        expect(getVisibleTooltips()[0]).toHaveClass('ag-input-error-tooltip');
        expect(to).toHaveAttribute('title', '');

        vi.useFakeTimers();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(getVisibleTooltips()).toHaveLength(1);
        vi.useRealTimers();

        await filter.setNumber(6, 1);
        expect(getVisibleTooltips()).toHaveLength(0);
    });

    test('shows as soon as an invalid input is focused, and hides when focus leaves', async () => {
        const filter = await openRangeFilter('agNumberColumnFilter');
        await filter.setNumber(5, 0);
        await filter.setNumber(1, 1);
        const to = filter.input('number', 1);
        expect(to.validity.valid).toBe(false);
        expect(getVisibleTooltips()).toHaveLength(0);

        to.focus();
        await waitForTooltips(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Must be greater than 5');

        to.blur();
        await waitForTooltips(0);
    });

    test('typing after Escape shows the message again, even when it is unchanged', async () => {
        const filter = await openRangeFilter('agNumberColumnFilter');
        await filter.setNumber(5, 0);
        filter.input('number', 1).focus();
        await filter.setNumber(1, 1);
        await waitForTooltips(1);

        await userEvent.keyboard('{Escape}');
        expect(getVisibleTooltips()).toHaveLength(0);

        await filter.setNumber(2, 1);
        await waitForTooltips(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Must be greater than 5');
    });

    test('hovering an invalid input that does not have focus shows its message without the show delay', async () => {
        const filter = await openRangeFilter('agNumberColumnFilter');
        await filter.setNumber(5, 0);
        await filter.setNumber(1, 1);
        const to = filter.input('number', 1);
        to.blur();
        await waitForTooltips(0);

        await userEvent.hover(to);
        await waitForTooltips(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Must be greater than 5');
    });

    test('a date filter shows its message in the grid rather than the browser bubble', async () => {
        const reportValidity = vi.spyOn(HTMLInputElement.prototype, 'reportValidity');
        const filter = await openRangeFilter('agDateColumnFilter');
        await filter.setDate('2020-10-10', 0);
        filter.input('date', 1).focus();

        await filter.setDate('2020-09-09', 1);
        await waitForTooltips(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent(/^Date must be after /);
        expect(reportValidity).not.toHaveBeenCalled();
    });

    test('a cell editor shows its message while it has focus, without hover', async () => {
        const api = await gridsManager.createGridAndWait('cell-editor-error-message', {
            ...TOOLTIP_OPTIONS,
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditorParams: {
                        getValidationErrors: ({ value }: { value: string }) =>
                            value === 'bad' ? ['Value is not allowed'] : null,
                    },
                },
            ],
            rowData: [{ id: 'r1', value: 'good' }],
            getRowId: (params) => params.data.id,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.dblClick(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'value'))));
        await userEvent.unhover(getByTestId(gridDiv, agTestIdFor.cell('r1', 'value')));
        await userEvent.keyboard('{Control>}a{/Control}bad');

        await waitForTooltips(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Value is not allowed');
        expect(getVisibleTooltips()[0]).toHaveClass('ag-cell-editor-tooltip');

        // The first Escape dismisses the message; the second does what Escape does without one.
        await userEvent.keyboard('{Escape}');
        expect(getVisibleTooltips()).toHaveLength(0);
        expect(api.getCellEditorInstances()).toHaveLength(1);
        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(api.getCellEditorInstances()).toHaveLength(0));
        expect(api.getRowNode('r1')!.data.value).toBe('good');
    });
});

describe('Input error messages without TooltipModule registered', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule, NumberFilterModule] });

    beforeAll(() => {
        setupAgTestIds();
        installFilterLayoutMock();
    });
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('a feature with error inputs brings in TooltipModule itself', async () => {
        const api = await gridsManager.createGridAndWait('input-error-dependency', {
            columnDefs: [
                { field: 'value', filter: 'agNumberColumnFilter', filterParams: { filterOptions: ['inRange'] } },
            ],
            rowData: [{ value: 1 }],
        });
        const filter = await ColumnFilterHarness.open(api, 'value');
        await filter.setNumber(5, 0);
        filter.input('number', 1).focus();
        await filter.setNumber(1, 1);

        await waitForTooltips(1);
        expect(getVisibleTooltips()[0]).toHaveTextContent('Must be greater than 5');
    });
});
