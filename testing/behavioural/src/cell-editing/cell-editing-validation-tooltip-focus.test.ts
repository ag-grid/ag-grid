import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout, getVisibleTooltips, waitForInput } from 'ag-test-utils';

import type { GridOptions } from 'ag-grid-community';
import { ClientSideRowModelModule, TextEditorModule, TooltipModule, getGridElement } from 'ag-grid-community';

describe('Cell editor validation tooltip with keyboard focus', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, TextEditorModule, TooltipModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const tooltipTexts = () => getVisibleTooltips().map((tooltip) => tooltip.textContent);

    async function startKeyboardEdit(tooltipTrigger: GridOptions['tooltipTrigger'], options: GridOptions = {}) {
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
            ...options,
        });
        api.setFocusedCell(0, 'value');
        const user = userEvent.setup();
        await user.keyboard('{Enter}');
        const input = await waitForInput(getGridElement(api)! as HTMLElement, undefined, {
            selector: '.ag-cell-inline-editing input',
        });
        expect(input).toHaveFocus();
        return { api, user, input };
    }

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
        expect(api.getEditingCells()).toHaveLength(1);
        expect(input).toHaveFocus();
    });

    test('in full row editing, a row error found while typing shows in the focused editor tooltip', async () => {
        const { user } = await startKeyboardEdit('focus', {
            columnDefs: [{ field: 'value', editable: true }],
            editType: 'fullRow',
            getFullRowEditValidationErrors: ({ editorsState }) =>
                editorsState.some((editor) => String(editor.newValue).includes('!')) ? ['Invalid row'] : [],
        });

        await user.keyboard('!');

        await waitFor(() => expect(tooltipTexts()).toEqual(['Invalid row']));
    });

    test('a tooltip dismissed with Escape stays hidden while typing continues', async () => {
        const { api, user } = await startKeyboardEdit('focus');
        await user.keyboard('!');
        await waitFor(() => expect(tooltipTexts()).toEqual(['Invalid value']));

        await user.keyboard('{Escape}');
        await waitFor(() => expect(tooltipTexts()).toEqual([]));
        await user.keyboard('!');
        await asyncSetTimeout(0);

        expect(tooltipTexts()).toEqual([]);
        expect(api.getEditingCells()).toHaveLength(1);
    });

    test('with tooltipTrigger hover, keyboard focus alone never shows the tooltip', async () => {
        const { api, user } = await startKeyboardEdit('hover');

        await user.keyboard('!{Enter}');
        await asyncSetTimeout(0);

        expect(tooltipTexts()).toEqual([]);
        expect(api.getEditingCells()).toHaveLength(1);
    });
});
