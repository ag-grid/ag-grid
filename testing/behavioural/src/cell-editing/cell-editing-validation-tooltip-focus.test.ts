import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout, getVisibleTooltips } from 'ag-test-utils';

import type { GridApi, GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, TextEditorModule, TooltipModule, getGridElement } from 'ag-grid-community';

describe('Cell editor validation tooltip with keyboard focus', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextEditorModule, TooltipModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const tooltipTexts = () => getVisibleTooltips().map((tooltip) => tooltip.textContent);

    async function startKeyboardEdit(tooltipTrigger: GridOptions['tooltipTrigger']) {
        const api = await gridsManager.createGridAndWait('editorTooltipFocus', {
            columnDefs: [
                {
                    field: 'value',
                    editable: true,
                    cellEditorParams: {
                        getValidationErrors: ({ value }: { value: string | null }) =>
                            value?.includes('!') ? ['Invalid value'] : null,
                    },
                },
            ],
            rowData: [{ value: 'First' }],
            tooltipShowMode: 'standard',
            tooltipTrigger,
            tooltipShowDelay: 0,
            invalidEditValueMode: 'block',
        });
        api.setFocusedCell(0, 'value');
        const user = userEvent.setup();
        await user.keyboard('{Enter}');
        const input = await waitFor(() => {
            const element = getGridElement(api)!.querySelector<HTMLInputElement>('.ag-cell-inline-editing input');
            expect(element).toHaveFocus();
            return element!;
        });
        return { api, user, input };
    }

    const editingCells = (api: GridApi) => api.getEditingCells().length;

    test.each(['hoverOrFocus', 'focus'] as const)(
        'with tooltipTrigger %s, an error found while typing shows in a tooltip',
        async (tooltipTrigger) => {
            const { user } = await startKeyboardEdit(tooltipTrigger);

            await user.keyboard('!');

            await waitFor(() => expect(tooltipTexts()).toEqual(['Invalid value']));
        }
    );

    test('with tooltipTrigger hoverOrFocus, Enter on an invalid value shows the tooltip and keeps editing', async () => {
        const { api, user, input } = await startKeyboardEdit('hoverOrFocus');

        await user.keyboard('!{Enter}');

        await waitFor(() => expect(tooltipTexts()).toEqual(['Invalid value']));
        expect(editingCells(api)).toBe(1);
        expect(input).toHaveFocus();
    });

    test('with tooltipTrigger hover, keyboard focus alone never shows the tooltip', async () => {
        const { api, user } = await startKeyboardEdit('hover');

        await user.keyboard('!{Enter}');
        await asyncSetTimeout(50);

        expect(tooltipTexts()).toEqual([]);
        expect(editingCells(api)).toBe(1);
    });
});
