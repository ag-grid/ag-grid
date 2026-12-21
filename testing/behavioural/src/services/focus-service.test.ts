import { userEvent } from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout, waitForEvent } from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import { AllCommunityModule, ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import { ContextMenuModule } from 'ag-grid-enterprise';

describe('getFocusedCell', () => {
    const gridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule] });

    afterEach(() => {
        gridMgr.reset();
    });

    test('returns null before any cell has been focused and after the focus is cleared', async () => {
        const api = await gridMgr.createGridAndWait('focusedCellNull', {
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'Ann' }],
        });
        expect(api.getFocusedCell()).toBeNull();

        await userEvent.click(getGridElement(api)!.querySelector<HTMLElement>('.ag-cell[col-id="athlete"]')!);
        expect(api.getFocusedCell()?.column.getColId()).toBe('athlete');

        api.clearFocusedCell();
        expect(api.getFocusedCell()).toBeNull();
    });

    test('focuses a cell and shows the loading overlay while the grid is still held in a document fragment', async () => {
        const gridDiv = document.createDocumentFragment().appendChild(document.createElement('div'));
        const api = gridMgr.createGrid(gridDiv, {
            columnDefs: [{ field: 'athlete' }],
            rowData: [{ athlete: 'Ann' }],
        });
        await asyncSetTimeout(0);

        api.setFocusedCell(0, 'athlete');
        api.setGridOption('loading', true);

        expect(api.getFocusedCell()?.column.getColId()).toBe('athlete');
        expect(gridDiv.querySelector('.ag-overlay-loading-center')).not.toBeNull();
    });
});

describe('focus in a grid inside a shadow root, read as in the light DOM', () => {
    const gridMgr = new TestGridsManager({ modules: [ClientSideRowModelModule, ContextMenuModule] });

    afterEach(() => {
        gridMgr.reset();
    });

    const MOVES = [
        { moved: 'to a button outside the grid', expected: 'button' },
        { moved: 'away, leaving nothing focused', expected: 'cell' },
        { moved: 'to a focus-trap container around the grid', expected: 'cell' },
    ] as const;
    test.each(
        (['light', 'open', 'closed', 'nested'] as const).flatMap((mode) => MOVES.map((move) => ({ mode, ...move })))
    )(
        'in a $mode grid, closing the context menu with focus moved $moved leaves it on the $expected',
        async ({ mode, moved, expected }) => {
            const trap = document.body.appendChild(document.createElement('div'));
            trap.tabIndex = -1;
            onTestFinished(() => trap.remove());
            const outer =
                mode === 'nested'
                    ? trap.appendChild(document.createElement('div')).attachShadow({ mode: 'open' })
                    : null;
            const gridRoot: Document | ShadowRoot =
                mode === 'light'
                    ? document
                    : (outer ?? trap).appendChild(document.createElement('div')).attachShadow({
                          mode: mode === 'closed' ? 'closed' : 'open',
                      });
            const gridDiv = (mode === 'light' ? trap : gridRoot).appendChild(document.createElement('div'));
            const button = (outer ?? document.body).appendChild(document.createElement('button'));
            onTestFinished(() => button.remove());
            const api = gridMgr.createGrid(gridDiv, {
                columnDefs: [{ field: 'athlete' }],
                rowData: [{ athlete: 'Ann' }],
                getContextMenuItems: () => [{ name: 'Item' }],
            });
            await asyncSetTimeout(0);
            const cell = gridDiv.querySelector<HTMLElement>('.ag-cell[col-id="athlete"]')!;
            api.setFocusedCell(0, 'athlete');
            cell.focus();
            const shown = waitForEvent('contextMenuVisibleChanged', api);
            api.showContextMenu({
                rowNode: api.getDisplayedRowAtIndex(0),
                column: api.getColumn('athlete')!,
                value: 'Ann',
                source: 'api',
            });
            await shown;

            if (moved === 'to a button outside the grid') {
                button.focus();
            } else if (moved === 'to a focus-trap container around the grid') {
                trap.focus();
            } else {
                (gridRoot.activeElement as HTMLElement).blur();
            }
            api.hidePopupMenu();
            await asyncSetTimeout(0);

            if (expected === 'button') {
                expect((outer ?? document).activeElement).toBe(button);
            } else {
                expect(gridRoot.activeElement).toBe(cell);
            }
        }
    );
});

describe('the focused cell when its row moves', () => {
    const gridMgr = new TestGridsManager({ modules: [AllCommunityModule] });

    afterEach(() => {
        gridMgr.reset();
    });

    test('a transaction changing a row so it sorts elsewhere keeps the focus on the position and redraws the moved row', () => {
        const api = gridMgr.createGrid('focusedRowMoves', {
            columnDefs: [{ field: 'name' }, { field: 'gold', sort: 'asc' }],
            rowData: [
                { id: 'a', name: 'Ann', gold: 1 },
                { id: 'b', name: 'Bob', gold: 2 },
                { id: 'c', name: 'Cid', gold: 3 },
            ],
            getRowId: (params) => params.data.id,
        });
        api.setFocusedCell(0, 'gold');

        api.applyTransaction({ update: [{ id: 'a', name: 'Ann', gold: 9 }] });

        const rows = Array.from(getGridElement(api)!.querySelectorAll<HTMLElement>('.ag-row'));
        const state = rows
            .map((row) => ({
                id: row.getAttribute('row-id'),
                index: row.getAttribute('row-index'),
                ariaIndex: row.getAttribute('aria-rowindex'),
                gold: row.querySelector('[col-id="gold"]')!.textContent,
                focused: row.querySelector('[col-id="gold"]')!.classList.contains('ag-cell-focus'),
            }))
            .sort((x, y) => Number(x.index) - Number(y.index));
        expect(state).toEqual([
            { id: 'b', index: '0', ariaIndex: '2', gold: '2', focused: true },
            { id: 'c', index: '1', ariaIndex: '3', gold: '3', focused: false },
            { id: 'a', index: '2', ariaIndex: '4', gold: '9', focused: false },
        ]);
    });
});
