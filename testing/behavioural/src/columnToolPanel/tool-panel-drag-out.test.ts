import { waitFor } from '@testing-library/dom';
import { DragEventDispatcher, TestGridsManager } from 'ag-test-utils';

import type { ColDef, ColGroupDef, GridApi, GridOptions } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

describe('columns tool panel drag out of the grid', () => {
    // Drags the tool panel item with the given label out of the grid and reads the ghost the user sees while out.
    async function dragOutOfGrid(itemSelector: string, label: string) {
        const handle = await findDragHandle(itemSelector, label);
        const dispatcher = new DragEventDispatcher('mouse', null, false);
        try {
            await dispatcher.startDrag(handle, 10, 10);
            await dispatcher.movePointer(handle, 60, 60);
            await dispatcher.movePointer(document.body, 5000, 5000);
            await waitFor(() => expect(document.querySelector('.ag-dnd-ghost-icon')).not.toBeNull());
            return readGhost();
        } finally {
            await dispatcher.finishDrag(document.body);
            await waitFor(() => expect(document.querySelector('.ag-dnd-ghost')).toBeNull());
        }
    }

    /** The icon the drag ghost shows. */
    function readGhost() {
        const ghost = document.querySelector('.ag-dnd-ghost')!;
        return {
            hideIcon: ghost.querySelector('.ag-dnd-ghost-icon .ag-icon-eye-slash') != null,
            notAllowed: ghost.classList.contains('ag-dnd-ghost-not-allowed'),
        };
    }

    // Starts a drag of the tool panel item with the given label and reads the ghost before it reaches the grid.
    async function dragStartGhost(itemSelector: string, label: string) {
        const handle = await findDragHandle(itemSelector, label);
        const dispatcher = new DragEventDispatcher('mouse', null, false);
        try {
            // the layout mock sizes the grid's root 100 by 20 at the origin; this drag stays outside it
            await dispatcher.startDrag(handle, 200, 200);
            await dispatcher.movePointer(handle, 250, 250);
            await waitFor(() => expect(document.querySelector('.ag-dnd-ghost-icon')).not.toBeNull());
            return readGhost();
        } finally {
            await dispatcher.finishDrag(document.body);
            await waitFor(() => expect(document.querySelector('.ag-dnd-ghost')).toBeNull());
        }
    }

    const notAllowed = { hideIcon: false, notAllowed: true };

    const hides = { hideIcon: true, notAllowed: false };

    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => gridMgr.reset());

    async function createGrid(
        columnDefs: (ColDef | ColGroupDef)[],
        toolPanelParams?: object,
        gridOptions?: GridOptions
    ): Promise<GridApi> {
        return gridMgr.createGridAndWait('myGrid', {
            ...gridOptions,
            columnDefs,
            rowData: [{ a: 1, b: 2, c: 3, d: 4 }],
            sideBar: {
                toolPanels: [
                    {
                        id: 'columns',
                        labelDefault: 'Columns',
                        labelKey: 'columns',
                        iconKey: 'columns',
                        toolPanel: 'agColumnsToolPanel',
                        toolPanelParams,
                    },
                ],
                defaultToolPanel: 'columns',
            },
        });
    }

    /** The drag handle of the tool panel item with the given label. */
    async function findDragHandle(itemSelector: string, label: string): Promise<Element> {
        // happy-dom gives the virtual list no height, so the viewport needs one before it renders every item
        const viewport = document.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport')!;
        Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
        viewport.dispatchEvent(new Event('scroll'));
        return waitFor(() => {
            const items = Array.from(document.querySelectorAll(itemSelector));
            const item = items.find((found) => found.textContent!.trim() === label);
            if (!item) {
                throw new Error(
                    `no tool panel item "${label}" among ${items.map((found) => found.textContent!.trim())}`
                );
            }
            return item.querySelector('[class*="-drag-handle"]')!;
        });
    }

    test('a column item dragged out of the grid hides its column, and dragged back in shows it again', async () => {
        const api = await createGrid([{ field: 'a', headerName: 'Plain' }, { field: 'b' }]);
        const handle = await findDragHandle('.ag-column-select-column', 'Plain');
        const visible = () => api.getColumn('a')!.isVisible();

        const dispatcher = new DragEventDispatcher('mouse', null, false);
        await dispatcher.startDrag(handle, 10, 10);
        const grid = document.querySelector('.ag-root-wrapper')!;
        // the layout mock sizes the grid's root 100 by 20 at the origin; this move starts the drag inside it
        await dispatcher.movePointer(grid, 40, 15);
        await dispatcher.movePointer(document.body, 5000, 5000);
        await waitFor(() => expect(visible()).toBe(false));
        await dispatcher.movePointer(grid, 10, 10);
        await waitFor(() => expect(visible()).toBe(true));
        await dispatcher.finishDrag(grid);

        expect(visible()).toBe(true);
    });

    test('a column item hidden as its drag starts and shown before it leaves the grid is hidden again', async () => {
        const api = await createGrid([{ field: 'a', headerName: 'Hidden', hide: true }, { field: 'b' }]);
        const handle = await findDragHandle('.ag-column-select-column', 'Hidden');
        const visible = () => api.getColumn('a')!.isVisible();

        const dispatcher = new DragEventDispatcher('mouse', null, false);
        await dispatcher.startDrag(handle, 10, 10);
        const grid = document.querySelector('.ag-root-wrapper')!;
        await dispatcher.movePointer(grid, 40, 15);
        // as dropping it on the grid's body does, which the layout mock cannot reach
        api.setColumnsVisible(['a'], true);
        await dispatcher.movePointer(document.body, 5000, 5000);
        await dispatcher.finishDrag(document.body);

        expect(visible()).toBe(false);
    });

    test('dragging a column item out of the grid shows the hide icon only when the drop would hide the column', async () => {
        await createGrid([
            { field: 'a', headerName: 'Locked', lockVisible: true },
            { field: 'b', headerName: 'Plain' },
            { field: 'c', headerName: 'Hidden', hide: true },
        ]);

        const locked = await dragOutOfGrid('.ag-column-select-column', 'Locked');
        const plain = await dragOutOfGrid('.ag-column-select-column', 'Plain');
        const hidden = await dragOutOfGrid('.ag-column-select-column', 'Hidden');

        expect({ locked, plain, hidden }).toEqual({ locked: notAllowed, plain: hides, hidden: notAllowed });
    });

    test('dragging a column group item out of the grid shows the hide icon only when one of its columns can be hidden', async () => {
        await createGrid([
            {
                headerName: 'AllLocked',
                groupId: 'allLocked',
                children: [
                    { field: 'a', lockVisible: true },
                    { field: 'b', lockVisible: true },
                ],
            },
            {
                headerName: 'Mixed',
                groupId: 'mixed',
                children: [{ field: 'c', lockVisible: true }, { field: 'd' }],
            },
            { headerName: 'AllHidden', groupId: 'allHidden', children: [{ field: 'e', hide: true }] },
            { headerName: 'Partly', groupId: 'partly', children: [{ field: 'f' }, { field: 'g', hide: true }] },
        ]);

        const allLocked = await dragOutOfGrid('.ag-column-select-column-group', 'AllLocked');
        const mixed = await dragOutOfGrid('.ag-column-select-column-group', 'Mixed');
        const allHidden = await dragOutOfGrid('.ag-column-select-column-group', 'AllHidden');
        const partly = await dragOutOfGrid('.ag-column-select-column-group', 'Partly');

        expect({ allLocked, mixed, allHidden, partly }).toEqual({
            allLocked: notAllowed,
            mixed: hides,
            allHidden: notAllowed,
            partly: hides,
        });
    });

    test('with apply and cancel buttons, dragging a column or group item out of the grid shows it changes nothing', async () => {
        await createGrid([{ headerName: 'Group', groupId: 'g', children: [{ field: 'a', headerName: 'Plain' }] }], {
            buttons: ['apply', 'cancel'],
        });

        const column = await dragOutOfGrid('.ag-column-select-column', 'Plain');
        const group = await dragOutOfGrid('.ag-column-select-column-group', 'Group');

        expect({ column, group }).toEqual({ column: notAllowed, group: notAllowed });
    });

    test('a second drag of an item the first drag hid starts showing the drop changes nothing', async () => {
        const api = await createGrid([
            { field: 'a', headerName: 'Plain' },
            { headerName: 'Group', groupId: 'g', children: [{ field: 'b' }] },
        ]);

        await dragOutOfGrid('.ag-column-select-column', 'Plain');
        await dragOutOfGrid('.ag-column-select-column-group', 'Group');
        const hiddenByFirstDrag = { a: api.getColumn('a')!.isVisible(), b: api.getColumn('b')!.isVisible() };
        const column = await dragStartGhost('.ag-column-select-column', 'Plain');
        const group = await dragStartGhost('.ag-column-select-column-group', 'Group');

        expect({ hiddenByFirstDrag, column, group }).toEqual({
            hiddenByFirstDrag: { a: false, b: false },
            column: notAllowed,
            group: notAllowed,
        });
    });

    test('in pivot mode, once functionsReadOnly is set, dragging a column group item out of the grid changes nothing', async () => {
        const api = await createGrid(
            [
                {
                    headerName: 'Funcs',
                    groupId: 'funcs',
                    children: [
                        { field: 'a', enableValue: true, aggFunc: 'sum' },
                        { field: 'b', enableRowGroup: true, rowGroup: true },
                    ],
                },
            ],
            undefined,
            { pivotMode: true }
        );
        api.setGridOption('functionsReadOnly', true);

        const group = await dragOutOfGrid('.ag-column-select-column-group', 'Funcs');

        expect({
            group,
            aggFunc: api.getColumn('a')!.getAggFunc(),
            rowGroups: api.getRowGroupColumns().map((col) => col.getColId()),
        }).toEqual({ group: notAllowed, aggFunc: 'sum', rowGroups: ['b'] });
    });
    test('a column group item dragged out of the grid hides its columns, and dragged back in restores each one, a hidden __proto__ id too', async () => {
        const api = await createGrid([
            {
                headerName: 'Group',
                groupId: 'g',
                children: [{ field: 'a' }, { field: 'b' }, { colId: '__proto__', field: 'd', hide: true }],
            },
            { field: 'c' },
        ]);
        const handle = await findDragHandle('.ag-column-select-column-group', 'Group');
        const visible = () => ({
            a: api.getColumn('a')!.isVisible(),
            b: api.getColumn('b')!.isVisible(),
            proto: api.getColumn('__proto__')!.isVisible(),
        });

        const dispatcher = new DragEventDispatcher('mouse', null, false);
        await dispatcher.startDrag(handle, 10, 10);
        const grid = document.querySelector('.ag-root-wrapper')!;
        await dispatcher.movePointer(grid, 40, 15);
        await dispatcher.movePointer(document.body, 5000, 5000);
        await waitFor(() => expect(visible()).toEqual({ a: false, b: false, proto: false }));
        await dispatcher.movePointer(grid, 10, 10);
        await waitFor(() => expect(visible().a).toBe(true));
        await dispatcher.finishDrag(grid);

        expect(visible()).toEqual({ a: true, b: true, proto: false });
    });

    test('once suppressDragLeaveHidesColumns is set, dragging a column or group item out of the grid changes nothing', async () => {
        const api = await createGrid([
            { field: 'a', headerName: 'Plain' },
            { headerName: 'Group', groupId: 'g', children: [{ field: 'b' }] },
        ]);
        api.setGridOption('suppressDragLeaveHidesColumns', true);

        const column = await dragOutOfGrid('.ag-column-select-column', 'Plain');
        const group = await dragOutOfGrid('.ag-column-select-column-group', 'Group');

        expect({
            column,
            group,
            a: api.getColumn('a')!.isVisible(),
            b: api.getColumn('b')!.isVisible(),
        }).toEqual({ column: notAllowed, group: notAllowed, a: true, b: true });
    });

    test('with apply and cancel buttons, dragging a column or group item out of the grid leaves the items ticked', async () => {
        await createGrid(
            [
                { field: 'a', headerName: 'Plain' },
                { headerName: 'Group', groupId: 'g', children: [{ field: 'b' }] },
            ],
            { buttons: ['apply', 'cancel'] }
        );
        const ticked = (selector: string, label: string) =>
            Array.from(document.querySelectorAll(selector))
                .find((item) => item.textContent!.trim() === label)!
                .querySelector<HTMLInputElement>('input')!.checked;

        await dragOutOfGrid('.ag-column-select-column', 'Plain');
        await dragOutOfGrid('.ag-column-select-column-group', 'Group');

        expect({
            column: ticked('.ag-column-select-column', 'Plain'),
            group: ticked('.ag-column-select-column-group', 'Group'),
        }).toEqual({ column: true, group: true });
    });
    test('with apply and cancel buttons, dragging a column or group item onto the row group panel changes no row group', async () => {
        const api = await createGrid(
            [
                { field: 'a', headerName: 'Plain', enableRowGroup: true },
                { headerName: 'Group', groupId: 'g', children: [{ field: 'b', enableRowGroup: true }] },
            ],
            { buttons: ['apply', 'cancel'] },
            { rowGroupPanelShow: 'always' }
        );
        const dropZone = document.querySelector<HTMLElement>('.ag-column-drop-horizontal-rowgroup')!;
        const rowGroups = () => api.getRowGroupColumns().map((col) => col.getColId());
        const dropOnRowGroupPanel = async (itemSelector: string, label: string) => {
            const handle = await findDragHandle(itemSelector, label);
            const dropRect = new DOMRect(100, 100, 240, 80);
            const originalRect = dropZone.getBoundingClientRect;
            dropZone.getBoundingClientRect = () => dropRect;
            const dispatcher = new DragEventDispatcher('mouse', null, false);
            try {
                await dispatcher.startDrag(handle, 10, 10);
                await dispatcher.movePointer(dropZone, 110, 110);
                await dispatcher.finishDrag(dropZone);
            } finally {
                dispatcher.reset();
                dropZone.getBoundingClientRect = originalRect;
            }
            return rowGroups();
        };

        const column = await dropOnRowGroupPanel('.ag-column-select-column', 'Plain');
        const group = await dropOnRowGroupPanel('.ag-column-select-column-group', 'Group');

        expect({ column, group }).toEqual({ column: [], group: [] });
    });
    test('when the drag out changed nothing, dragging the item back in keeps a column the grid showed meanwhile', async () => {
        const runs: [string, { visible: boolean; ticked: boolean }][] = [];
        for (const [name, toolPanelParams, gridOptions] of [
            ['suppressDragLeaveHidesColumns', undefined, { suppressDragLeaveHidesColumns: true }],
            ['apply and cancel buttons', { buttons: ['apply', 'cancel'] }, undefined],
        ] as const) {
            gridMgr.reset();
            const api = await createGrid(
                [{ field: 'a', headerName: 'Hidden', hide: true }, { field: 'b' }],
                toolPanelParams,
                gridOptions
            );
            const handle = await findDragHandle('.ag-column-select-column', 'Hidden');
            const dispatcher = new DragEventDispatcher('mouse', null, false);
            await dispatcher.startDrag(handle, 10, 10);
            const grid = document.querySelector('.ag-root-wrapper')!;
            await dispatcher.movePointer(grid, 40, 15);
            // as dropping it on the grid's body does, which the layout mock cannot reach
            api.setColumnsVisible(['a'], true);
            await dispatcher.movePointer(document.body, 5000, 5000);
            await dispatcher.movePointer(grid, 10, 10);
            await dispatcher.finishDrag(grid);
            const item = Array.from(document.querySelectorAll('.ag-column-select-column')).find(
                (found) => found.textContent!.trim() === 'Hidden'
            )!;
            runs.push([
                name,
                { visible: api.getColumn('a')!.isVisible(), ticked: item.querySelector('input')!.checked },
            ]);
        }

        expect(runs).toEqual([
            ['suppressDragLeaveHidesColumns', { visible: true, ticked: true }],
            ['apply and cancel buttons', { visible: true, ticked: true }],
        ]);
    });
});
