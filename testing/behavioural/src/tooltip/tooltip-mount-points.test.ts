import { waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import { DragEventDispatcher, TestGridsManager, fireGridPointerDown, getVisibleTooltips } from 'ag-test-utils';

import { getGridElement, setupAgTestIds } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('Tooltips of grid UI mounted outside the grid root', () => {
    const grids = new TestGridsManager({ modules: [AllEnterpriseModule] });
    beforeAll(() => setupAgTestIds());
    afterEach(() => {
        grids.reset();
        vi.useRealTimers();
    });

    const createParent = () => {
        const parent = document.body.appendChild(document.createElement('div'));
        onTestFinished(() => parent.remove());
        return parent;
    };

    test.each([false, true])(
        'an invalid advanced filter describes its error on focus (external parent: %s)',
        async (external) => {
            const parent = createParent();
            const api = await grids.createGridAndWait('advancedFilter', {
                columnDefs: [{ field: 'value', filter: true }],
                rowData: [{ value: 7 }],
                enableAdvancedFilter: true,
                advancedFilterParent: external ? parent : undefined,
                tooltipTrigger: 'focus',
                tooltipShowDelay: 0,
            });
            const host = external ? parent : getGridElement(api)!;
            const input = await waitFor(() => {
                const element = host.querySelector<HTMLInputElement>('.ag-advanced-filter input[type=text]');
                expect(element).not.toBeNull();
                return element!;
            });
            await userEvent.type(input, '[Missing] equals "value"');
            input.blur();
            vi.useFakeTimers();
            input.focus();
            await vi.advanceTimersByTimeAsync(1000);

            expect({
                focused: document.activeElement === input,
                described: host.querySelector('.ag-advanced-filter')!.hasAttribute('aria-describedby'),
                visible: getVisibleTooltips().map((tooltip) => tooltip.textContent),
            }).toEqual({
                focused: true,
                described: true,
                visible: ['Expression has an error. Column not found - equals "value".'],
            });
        }
    );

    test('a long press on an invalid advanced filter under its own parent shows its error', async () => {
        const parent = createParent();
        await grids.createGridAndWait('advancedFilterTouch', {
            columnDefs: [{ field: 'value', filter: true }],
            rowData: [{ value: 7 }],
            enableAdvancedFilter: true,
            advancedFilterParent: parent,
        });
        const input = await waitFor(() => {
            const element = parent.querySelector<HTMLInputElement>('.ag-advanced-filter input[type=text]');
            expect(element).not.toBeNull();
            return element!;
        });
        await userEvent.type(input, '[Missing] equals "value"');
        vi.useFakeTimers();
        const changedTouches = [new Touch({ identifier: 1, target: input, clientX: 5, clientY: 5 })];
        input.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: changedTouches, changedTouches }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual([
            'Expression has an error. Column not found - equals "value".',
        ]);
        input.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches }));
    });

    test.each([false, true])(
        'a columns tool panel item shows its header tooltip on hover (external parent: %s)',
        async (external) => {
            const parent = createParent();
            const api = await grids.createGridAndWait('toolPanel', {
                columnDefs: [{ field: 'value', headerTooltip: 'Column description' }],
                rowData: [{ value: 'First' }],
                sideBar: {
                    toolPanels: [
                        {
                            id: 'columns',
                            labelDefault: 'Columns',
                            labelKey: 'columns',
                            iconKey: 'columns',
                            toolPanel: 'agColumnsToolPanel',
                            parent: external ? parent : undefined,
                        },
                    ],
                    defaultToolPanel: 'columns',
                },
                tooltipShowDelay: 0,
            });
            const host = external ? parent : getGridElement(api)!;
            const item = await waitFor(() => {
                const element = host.querySelector('.ag-column-select-column');
                expect(element).not.toBeNull();
                return element!.closest<HTMLElement>('[role="treeitem"]')!;
            });
            vi.useFakeTimers();
            item.dispatchEvent(new MouseEvent('mouseenter', { clientX: 1, clientY: 1 }));
            await vi.advanceTimersByTimeAsync(50);

            expect(getVisibleTooltips().map((tooltip) => tooltip.textContent)).toEqual(['Column description']);
        }
    );
    test('a drag ghost or menu loading icon outside the grid holds no tooltip sources, so it routes no tooltip events, while a filter popup there does', async () => {
        const parent = createParent();
        const api = await grids.createGridAndWait('popupParentRouting', {
            columnDefs: [{ field: 'a', filter: true }, { field: 'b' }],
            rowData: [{ a: 1, b: 2 }],
            popupParent: parent,
            getContextMenuItems: () => new Promise(() => {}),
        });
        const grid = getGridElement(api)!;
        // The DOM's own EventTarget, which the global one is not under this environment.
        const added = vi.spyOn(Object.getPrototypeOf(Node.prototype), 'addEventListener');
        onTestFinished(() => added.mockRestore());
        const routesEventsOf = (element: Element | null | undefined) => {
            let root = element?.closest('.ag-styled-root');
            while (root?.parentElement?.closest('.ag-styled-root')) {
                root = root.parentElement.closest('.ag-styled-root');
            }
            // Routing hears mouseenter, which no popup listens for on its own root.
            return (
                !!root && added.mock.calls.some(([type], i) => type === 'mouseenter' && added.mock.contexts[i] === root)
            );
        };

        const dispatcher = new DragEventDispatcher('mouse', null, false);
        await dispatcher.startDrag(grid.querySelector<HTMLElement>('.ag-header-cell[col-id="b"]')!, 150, 100);
        await dispatcher.movePointer(grid.querySelector<HTMLElement>('.ag-grid-viewport')!, 20, 100);
        const ghostElement = document.querySelector('.ag-dnd-ghost');
        expect(ghostElement).not.toBeNull();
        const ghost = routesEventsOf(ghostElement);
        await dispatcher.finishDrag(document.body);
        dispatcher.reset();

        const cell = grid.querySelector<HTMLElement>('.ag-cell[col-id="a"]')!;
        fireGridPointerDown(cell, { button: 2, buttons: 2 });
        cell.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
        );
        const iconElement = document.querySelector('.ag-context-menu-loading-icon');
        expect(iconElement).not.toBeNull();
        const loadingIcon = routesEventsOf(iconElement);

        api.showColumnFilter('a');
        const filter = routesEventsOf(
            await waitFor(() => {
                const element = parent.querySelector('.ag-filter');
                expect(element).not.toBeNull();
                return element;
            })
        );
        expect({ ghost, loadingIcon, filter }).toEqual({ ghost: false, loadingIcon: false, filter: true });
    });
});
