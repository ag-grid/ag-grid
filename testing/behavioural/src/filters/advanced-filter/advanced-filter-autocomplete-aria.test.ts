import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import {
    AdvancedFilterHarness,
    TestGridsManager,
    asyncSetTimeout,
    installFilterLayoutMock,
    uninstallFilterLayoutMock,
} from 'ag-test-utils';

import type { GridOptions, SetFilterValuesFuncParams } from 'ag-grid-community';
import { ClientSideRowModelModule, NumberFilterModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule, SetFilterModule } from 'ag-grid-enterprise';

const OPTIONS: GridOptions = {
    enableAdvancedFilter: true,
    columnDefs: [
        { field: 'athlete', filter: 'agTextColumnFilter' },
        { field: 'age', filter: 'agNumberColumnFilter' },
    ],
    rowData: [{ athlete: 'Michael', age: 23 }],
};

function activeOption(input: HTMLInputElement): HTMLElement | null {
    return document.getElementById(input.getAttribute('aria-activedescendant') ?? '');
}

function expectCollapsed(input: HTMLInputElement): void {
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-controls');
    expect(input).not.toHaveAttribute('aria-activedescendant');
}

async function expectActiveOption(input: HTMLInputElement, label: string): Promise<void> {
    await waitFor(() => expect(activeOption(input)?.textContent?.trim()).toBe(label));
    const list = document.getElementById(input.getAttribute('aria-controls')!)!;
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(list).toHaveAttribute('role', 'listbox');
    expect(list).toContainElement(activeOption(input));
    expect(activeOption(input)).toHaveAttribute('role', 'option');
    expect(activeOption(input)).toHaveAttribute('aria-selected', 'true');
}

describe('Advanced Filter autocomplete ARIA', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelModule,
            TextFilterModule,
            NumberFilterModule,
            AdvancedFilterModule,
            SetFilterModule,
        ],
    });

    beforeAll(() => installFilterLayoutMock());
    afterAll(() => uninstallFilterLayoutMock());
    afterEach(() => gridsManager.reset());

    test('the input is a named, collapsed combobox before suggestions open', async () => {
        const api = await gridsManager.createGridAndWait('grid', OPTIONS);
        const { input } = AdvancedFilterHarness.get(api);

        expect(input).toHaveAttribute('role', 'combobox');
        expect(input).toHaveAccessibleName('Advanced Filter Input');
        expect(input).toHaveAttribute('aria-autocomplete', 'list');
        expect(input).toHaveAttribute('aria-haspopup', 'listbox');
        expect(input).toHaveAttribute('autocomplete', 'off');
        expectCollapsed(input);
    });

    test('the focused input exposes column, operator and join suggestions as they change', async () => {
        const api = await gridsManager.createGridAndWait('grid', OPTIONS);
        const af = AdvancedFilterHarness.get(api);
        const { input } = af;
        input.focus();

        await af.type('a');
        await expectActiveOption(input, 'Age');
        await af.pressKey('ArrowDown');
        await expectActiveOption(input, 'Athlete');
        const columnListId = input.getAttribute('aria-controls');

        await af.pressKey('Enter');
        expect(input.value).toBe('[Athlete] ');
        await expectActiveOption(input, 'contains');
        expect(input.getAttribute('aria-controls')).not.toBe(columnListId);
        expect(document.getElementById(columnListId!)).toBeNull();
        await af.pressKey('ArrowDown');
        await expectActiveOption(input, 'does not contain');
        await af.pressKey('ArrowUp');
        await expectActiveOption(input, 'contains');
        await af.pressKey('Tab');
        expect(input.value).toBe('[Athlete] contains "');
        expectCollapsed(input);

        await af.type('[Athlete] contains "Michael" ');
        await expectActiveOption(input, 'AND');
        await af.pressKey('ArrowDown');
        await expectActiveOption(input, 'OR');
    });

    test.each(['Escape', 'blur', 'disable', 'destroy'])(
        '%s clears the input references and removes the popup',
        async (action) => {
            const api = await gridsManager.createGridAndWait('grid', OPTIONS);
            const af = AdvancedFilterHarness.get(api);
            af.input.focus();
            await af.type('[Ath');
            await expectActiveOption(af.input, 'Athlete');
            const listId = af.input.getAttribute('aria-controls')!;

            if (action === 'Escape') {
                await af.pressKey('Escape');
            } else if (action === 'blur') {
                af.input.blur();
            } else if (action === 'disable') {
                api.setGridOption('enableAdvancedFilter', false);
            } else {
                api.destroy();
            }

            expectCollapsed(af.input);
            expect(document.getElementById(listId)).toBeNull();
            expect(document.querySelector('.ag-autocomplete-list-popup')).toBeNull();
            if (action === 'Escape') {
                expect(af.input.value).toBe('[Ath');
                await af.pressKey('ArrowDown');
                await expectActiveOption(af.input, 'Athlete');
            }
        }
    );

    test('a pending caret update cannot reopen suggestions after the input is destroyed', async () => {
        const api = await gridsManager.createGridAndWait('grid', OPTIONS);
        const af = AdvancedFilterHarness.get(api);
        af.input.focus();
        await af.type('[Ath');
        await expectActiveOption(af.input, 'Athlete');

        // Dispatch synchronously so destruction precedes the deferred caret update.
        af.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        api.setGridOption('enableAdvancedFilter', false);
        await asyncSetTimeout(0);

        expect(af.input.isConnected).toBe(false);
        expectCollapsed(af.input);
        expect(document.querySelector('.ag-autocomplete-list-popup')).toBeNull();
    });

    test('an empty result list clears the active option and recovers when matches return', async () => {
        const api = await gridsManager.createGridAndWait('grid', OPTIONS);
        const af = AdvancedFilterHarness.get(api);
        af.input.focus();
        await af.type('[Ath');
        await expectActiveOption(af.input, 'Athlete');

        await af.type('[zzzz');
        expect(af.input).not.toHaveAttribute('aria-activedescendant');
        const list = document.getElementById(af.input.getAttribute('aria-controls')!)!;
        expect(list).toHaveAttribute('role', 'listbox');
        expect(list.querySelectorAll('[role="option"]')).toHaveLength(0);

        await af.type('[Ag');
        await expectActiveOption(af.input, 'Age');
    });

    test('narrowing the search announces a suggestion that replaces another at the same position', async () => {
        const api = await gridsManager.createGridAndWait('grid', OPTIONS);
        const af = AdvancedFilterHarness.get(api);
        af.input.focus();
        await af.type('[Ag');
        await expectActiveOption(af.input, 'Age');
        const ageOptionId = af.input.getAttribute('aria-activedescendant');

        // Both matches sit at filtered position 0, so only an entry-keyed id changes between them.
        await af.type('[At');
        await expectActiveOption(af.input, 'Athlete');
        expect(af.input.getAttribute('aria-activedescendant')).not.toBe(ageOptionId);
    });

    test.each([false, true])(
        'delayed Set Filter values update ARIA only while the popup remains open (closed: %s)',
        async (closeBeforeLoading) => {
            let respond!: () => void;
            const api = await gridsManager.createGridAndWait('grid', {
                enableAdvancedFilter: true,
                columnDefs: [
                    {
                        field: 'country',
                        filter: 'agSetColumnFilter',
                        filterParams: {
                            values: (params: SetFilterValuesFuncParams) => {
                                respond = () => params.success(['Jamaica', 'Poland']);
                            },
                        },
                    },
                ],
                rowData: [{ country: 'Jamaica' }],
            });
            const af = AdvancedFilterHarness.get(api);
            af.input.focus();
            await af.type('[Country] is any of [');
            expect(af.autocompleteLoadingText()).toBe('Loading...');
            // The listbox sits aria-hidden behind the loading message, so the expanded combobox references nothing.
            expect(af.input).toHaveAttribute('aria-expanded', 'true');
            expect(af.input).not.toHaveAttribute('aria-controls');
            expect(af.input).not.toHaveAttribute('aria-activedescendant');

            if (closeBeforeLoading) {
                await af.pressKey('Escape');
            }
            respond();

            if (closeBeforeLoading) {
                await asyncSetTimeout(0);
                expectCollapsed(af.input);
                expect(af.isAutocompleteOpen()).toBe(false);
                await af.pressKey('ArrowDown');
                await expectActiveOption(af.input, 'Jamaica');
                await af.pressKey('Escape');
                expectCollapsed(af.input);
            } else {
                await expectActiveOption(af.input, 'Jamaica');
                await af.pressKey('ArrowDown');
                await expectActiveOption(af.input, 'Poland');
            }
        }
    );
});
