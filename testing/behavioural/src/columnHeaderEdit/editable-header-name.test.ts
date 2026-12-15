import { findByText, getByRole, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { onTestFinished } from 'vitest';

import type {
    AgColumn,
    ColDef,
    ColGroupDef,
    GridApi,
    HeaderValueGetterParams,
    IColumnToolPanel,
} from 'ag-grid-community';
import { getGridElement } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

/**
 * Editable header name (UI): opening the editor prefills with the `headerValueGetter` output (called
 * with the `header` location) but dispatches no `columnHeaderNameChanged`. The event fires exactly
 * once, and only when the committed name differs from what the editor opened with. While the editor
 * is open, a rename underneath it (column or grid state, or the Column Definitions) refreshes the input.
 */
describe('Editable header name', () => {
    const gridMgr = new TestGridsManager({
        modules: [AllEnterpriseModule],
    });

    afterEach(() => {
        gridMgr.reset();
        vi.resetAllMocks();
        vi.clearAllMocks();
    });

    const rowData = [{ athlete: 'Michael Phelps', age: 23 }];

    async function createGrid(
        columnDefs: (ColDef | ColGroupDef)[],
        extraOptions?: Record<string, any>,
        toolPanelParams?: Record<string, unknown>
    ): Promise<{ api: GridApi; gridDiv: HTMLElement; toolPanel: IColumnToolPanel }> {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs,
            rowData,
            defaultColDef: { flex: 1, minWidth: 100 },
            ...extraOptions,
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
        // The tool panel component is attached from a promise, so it is not available synchronously.
        const toolPanel = await waitFor(() => {
            const instance = api.getToolPanelInstance('columns');
            expect(instance).toBeTruthy();
            return instance!;
        });
        return {
            api,
            gridDiv: getGridElement(api)! as HTMLElement,
            toolPanel,
        };
    }

    /** The columns tool panel entries, as the row elements its virtual list renders in a 300px viewport. */
    function toolPanelEntries(gridDiv: HTMLElement): HTMLElement[] {
        const viewport = gridDiv.querySelector<HTMLElement>('.ag-column-select-virtual-list-viewport');
        if (viewport) {
            Object.defineProperty(viewport, 'offsetHeight', { value: 300, configurable: true });
            viewport.dispatchEvent(new Event('scroll'));
        }
        return Array.from(gridDiv.querySelectorAll<HTMLElement>('.ag-column-select-list .ag-virtual-list-item'));
    }
    const entryLabel = (entry: HTMLElement) => entry.querySelector('.ag-column-select-column-label')?.textContent;
    /** The labels of the rendered entries, columns and groups, in list order. */
    const toolPanelLabels = (gridDiv: HTMLElement) => toolPanelEntries(gridDiv).map(entryLabel);

    /** Type `text` into the columns tool panel's search box. */
    async function searchToolPanel(gridDiv: HTMLElement, text: string): Promise<void> {
        const searchBox = gridDiv.querySelector<HTMLInputElement>('.ag-column-select-header-filter-wrapper input');
        expect(searchBox).toBeInstanceOf(HTMLInputElement);
        await userEvent.type(searchBox!, text);
    }

    /** Dispatch a real `contextmenu` event on the rendered tool-panel entry labelled `label`. */
    async function openContextMenu(gridDiv: HTMLElement, label: string): Promise<void> {
        const entry = await waitFor(() => {
            const found = toolPanelEntries(gridDiv).find((row) => entryLabel(row) === label);
            if (!found) {
                throw new Error(`Tool-panel entry "${label}" not rendered`);
            }
            return found;
        });
        entry.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
        );
    }

    /** The labels of the rendered column (not group) entries, in list order. */
    const childColumnLabels = (gridDiv: HTMLElement) =>
        toolPanelEntries(gridDiv)
            .filter((row) => row.querySelector('.ag-column-select-column') !== null)
            .map(entryLabel);

    /** Open the "Edit Column Name" editor for a column via its tool-panel context menu. */
    async function openEditor(gridDiv: HTMLElement, label: string): Promise<HTMLInputElement> {
        await openContextMenu(gridDiv, label);
        const menuItem = await findByText(gridDiv, 'Edit Column Name');
        await userEvent.click(menuItem);
        return waitFor(() => {
            const input = document.querySelector(
                '.ag-column-header-edit-popup-editor input'
            ) as HTMLInputElement | null;
            expect(input).toBeTruthy();
            return input!;
        });
    }

    /** The editor popup is removed from the DOM when it closes, so its absence marks the close as done. */
    const editorPopup = () => document.querySelector('.ag-column-header-edit-popup-editor');
    const waitForEditorClosed = () => waitFor(() => expect(editorPopup()).toBeNull());

    /** Commit the editor with the ENTER key (bubbles to the dialog gui listener). */
    function pressEnter(input: HTMLInputElement): void {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    }

    function pressEscape(input: HTMLInputElement): void {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    }

    // Columns and groups both notify header-name changes through the public `columnHeaderNameChanged`
    // event (carrying the renamed column or columnGroup), so capture it from the event service.
    function captureColumnHeaderNameChanged(column: AgColumn): any[] {
        const events: any[] = [];
        (column as any).beans.eventSvc.addGlobalListener((type: string, e: any) => {
            if (type === 'columnHeaderNameChanged') {
                events.push(e);
            }
        });
        return events;
    }

    test('opening the editor dispatches no columnHeaderNameChanged event', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;
        const events = captureColumnHeaderNameChanged(column);

        const input = await openEditor(gridDiv, 'Athlete');
        expect(input.value).toBe('Athlete');
        expect(events.length).toBe(0);

        pressEscape(input);
        await waitForEditorClosed();
        expect(events.length).toBe(0);
    });

    test('opening the editor prefills with the headerValueGetter output, called with the header location', async () => {
        const locations: (string | null)[] = [];
        const gridDiv = (
            await createGrid([
                {
                    field: 'athlete',
                    headerNameEditable: true,
                    headerValueGetter: (p) => {
                        locations.push(p.location);
                        return 'Athlete (custom)';
                    },
                },
            ])
        ).gridDiv;

        const input = await openEditor(gridDiv, 'Athlete (custom)');

        expect(input.value).toBe('Athlete (custom)');
        expect(locations).toContain('header');
    });

    test('an edited name wins over the headerValueGetter, which is no longer called', async () => {
        let getterCalls = 0;
        const { api, gridDiv } = await createGrid([
            {
                field: 'athlete',
                headerNameEditable: true,
                headerValueGetter: () => {
                    getterCalls++;
                    return 'From Getter';
                },
            },
        ]);
        const column = api.getColumn('athlete') as unknown as AgColumn;

        const input = await openEditor(gridDiv, 'From Getter');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        pressEnter(input);
        await waitForEditorClosed();

        const callsAfterCommit = getterCalls;
        // Resolving the display name again must return the override without consulting the getter.
        expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed');
        expect(getterCalls).toBe(callsAfterCommit);
    });

    test('committing an unchanged name dispatches no columnHeaderNameChanged event', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;
        const events = captureColumnHeaderNameChanged(column);

        const input = await openEditor(gridDiv, 'Athlete');
        pressEnter(input);
        await waitForEditorClosed();

        expect(events.length).toBe(0);
        expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete');
    });

    test('deferred mode commits a changed name once on Enter and updates the display name', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }], {
            columnHeaderEdit: { applyMode: 'deferred' },
        });
        const column = api.getColumn('athlete') as unknown as AgColumn;
        const events = captureColumnHeaderNameChanged(column);

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Competitor');
        // Deferred mode does not apply while typing.
        expect(events.length).toBe(0);
        pressEnter(input);
        await waitFor(() => expect(events.length).toBe(1));

        expect(events[0].column.getColId()).toBe('athlete');
        expect(api.getDisplayNameForColumn(column, 'header')).toBe('Competitor');
    });

    test('deferred mode: closing the editor via the close button cancels the edit', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }], {
            columnHeaderEdit: { applyMode: 'deferred' },
        });
        const column = api.getColumn('athlete') as unknown as AgColumn;
        const events = captureColumnHeaderNameChanged(column);

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Competitor');

        const closeButton = document.querySelector(
            '.ag-column-header-edit-panel .ag-panel-title-bar-button'
        ) as HTMLElement | null;
        expect(closeButton).toBeTruthy();
        await userEvent.click(closeButton!);
        await waitForEditorClosed();

        expect(events.length).toBe(0);
        expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete');
    });

    test('deferred mode: Enter on the keyboard-focused Close button cancels the edit', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }], {
            columnHeaderEdit: { applyMode: 'deferred' },
        });
        const column = api.getColumn('athlete') as unknown as AgColumn;
        const events = captureColumnHeaderNameChanged(column);

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Competitor');

        const closeButton = getByRole(input.closest<HTMLElement>('.ag-dialog')!, 'button', { name: 'Close' });
        await userEvent.tab({ shift: true });
        expect(document.activeElement).toBe(closeButton);

        await userEvent.keyboard('{Enter}');
        await waitForEditorClosed();

        expect(events.length).toBe(0);
        expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete');
    });

    test('a rename through columnDefs or column state while the editor is open refreshes the input', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const input = await openEditor(gridDiv, 'Athlete');
        expect(input.value).toBe('Athlete');

        api.setGridOption('columnDefs', [{ field: 'athlete', headerName: 'Competitor', headerNameEditable: true }]);
        await waitFor(() => expect(input.value).toBe('Competitor'));

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });

        await waitFor(() => expect(input.value).toBe('Renamed'));
    });

    test('committing the name the deferred editor followed from a columnDefs rename leaves the column without an edited name', async () => {
        const defs = (headerName: string): ColDef[] => [{ field: 'athlete', headerName, headerNameEditable: true }];
        const { api, gridDiv } = await createGrid(defs('Athlete'), { columnHeaderEdit: { applyMode: 'deferred' } });
        const input = await openEditor(gridDiv, 'Athlete');
        api.setGridOption('columnDefs', defs('Competitor'));
        await waitFor(() => expect(input.value).toBe('Competitor'));

        pressEnter(input);
        await waitForEditorClosed();
        api.setGridOption('columnDefs', defs('Champion'));

        expect(api.getDisplayNameForColumn(api.getColumn('athlete')!, 'header')).toBe('Champion');
    });

    test("renaming another column while the deferred editor is open keeps the user's unsaved text", async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }, { field: 'age' }], {
            columnHeaderEdit: { applyMode: 'deferred' },
        });
        const column = api.getColumn('athlete')!;
        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Comp');

        api.applyColumnState({ state: [{ colId: 'age', headerName: 'Years' }] });
        await waitFor(() => expect(api.getDisplayNameForColumn(api.getColumn('age')!, 'header')).toBe('Years'));
        expect(input.value).toBe('Comp');

        api.setGridOption('columnDefs', [
            { field: 'athlete', headerNameEditable: true },
            { field: 'age', headerTooltip: 'Age in years' },
        ]);
        await waitFor(() => expect(api.getColumn('age')!.getColDef().headerTooltip).toBe('Age in years'));

        expect(input.value).toBe('Comp');
        pressEnter(input);
        await waitForEditorClosed();
        expect(api.getDisplayNameForColumn(column, 'header')).toBe('Comp');
    });

    test('a group rename while the editor is open refreshes the input', async () => {
        const { api, gridDiv } = await createGrid([
            {
                groupId: 'athleteGroup',
                headerName: 'Group',
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            },
        ]);
        const input = await openEditor(gridDiv, 'Group');
        expect(input.value).toBe('Group');

        api.setState({
            columnGroup: {
                openColumnGroupIds: [],
                headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
            },
        });

        await waitFor(() => expect(input.value).toBe('Renamed'));
    });

    test('a columnDefs rename refreshes a group editor opened from the columns tool panel', async () => {
        const groupDef = (headerName: string) => [
            {
                groupId: 'athleteGroup',
                headerName,
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            },
        ];
        const { api, gridDiv } = await createGrid(groupDef('Group'));
        const input = await openEditor(gridDiv, 'Group');

        api.setGridOption('columnDefs', groupDef('Competitors'));
        await waitFor(() => expect(input.value).toBe('Competitors'));
        await userEvent.type(input, 'X');

        await waitFor(() =>
            expect(getGridElement(api)!.querySelector('.ag-header-group-cell .ag-header-group-text')?.textContent).toBe(
                'CompetitorsX'
            )
        );
    });

    test('an editor opened from the columns tool panel on a group the panel no longer shows keeps its name and renames nothing, a group re-added under its groupId included', async () => {
        const groupDef = (headerName: string) => [
            {
                groupId: 'athleteGroup',
                headerName,
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            },
        ];
        const { api, gridDiv } = await createGrid(groupDef('Group'));
        const groupHeaderText = () =>
            getGridElement(api)!.querySelector('.ag-header-group-cell .ag-header-group-text')?.textContent;
        const input = await openEditor(gridDiv, 'Group');

        api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'age' }]);
        await waitFor(() => expect(groupHeaderText()).toBeUndefined());
        await userEvent.type(input, 'X');
        api.setGridOption('columnDefs', groupDef('Other'));
        await waitFor(() => expect(groupHeaderText()).toBe('Other'));
        await userEvent.type(input, 'Y');

        expect({ input: input.value, header: groupHeaderText() }).toEqual({ input: 'GroupXY', header: 'Other' });
    });

    test('an editor opened from a custom layout in one columns tool panel stays on it when another columns tool panel rebuilds the group', async () => {
        const groupDef = (age: ColDef) => [
            {
                groupId: 'athleteGroup',
                headerName: 'Group',
                children: [{ field: 'athlete' }, { field: 'age', ...age }],
            },
        ];
        const panel = (id: string, toolPanelParams?: Record<string, unknown>) => ({
            id,
            labelDefault: id,
            labelKey: id,
            iconKey: 'columns',
            toolPanel: 'agColumnsToolPanel',
            toolPanelParams,
        });
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDef({}),
            rowData,
            sideBar: {
                toolPanels: [panel('synced'), panel('layout', { suppressSyncLayoutWithGrid: true })],
                defaultToolPanel: 'synced',
            },
        });
        const gridDiv = TestGridsManager.getHTMLElement(api)!;
        await waitFor(() => expect(toolPanelEntries(gridDiv).map(entryLabel)).toContain('Group'));
        api.openToolPanel('layout');
        const layoutPanel = await waitFor(() => {
            const instance = api.getToolPanelInstance<IColumnToolPanel>('layout');
            expect(instance).not.toBeUndefined();
            return instance!;
        });
        layoutPanel.setColumnLayout([
            {
                groupId: 'athleteGroup',
                headerName: 'Layout Group',
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            },
        ]);
        const input = await openEditor(gridDiv, 'Layout Group');

        api.setGridOption('columnDefs', groupDef({ headerTooltip: 'Age in years' }));
        await waitFor(() => expect(api.getColumn('age')!.getColDef().headerTooltip).toBe('Age in years'));

        expect(input.value).toBe('Layout Group');
    });

    test('a column editor opened from the columns tool panel keeps editing its column while a layout with a null groupId is applied again', async () => {
        const { api, gridDiv, toolPanel } = await createGrid(
            [{ field: 'athlete', headerNameEditable: true }, { field: 'age' }],
            undefined,
            { suppressSyncLayoutWithGrid: true }
        );
        const layout = [
            { groupId: null, headerName: 'Null Group', children: [{ field: 'athlete' }, { field: 'age' }] },
        ];
        toolPanel.setColumnLayout(layout);
        const input = await openEditor(gridDiv, 'Athlete');

        toolPanel.setColumnLayout(layout);
        await userEvent.type(input, 'X');

        await waitFor(() => expect(api.getDisplayNameForColumn(api.getColumn('athlete')!, 'header')).toBe('AthleteX'));
    });

    test('a columns tool panel showing the grid groups leaves an editor opened from the group header menu on the grid group when a custom layout is set', async () => {
        const { api, toolPanel } = await createGrid(
            [
                {
                    groupId: 'athleteGroup',
                    headerName: 'Group',
                    headerNameEditable: true,
                    children: [{ field: 'athlete' }, { field: 'age' }],
                },
            ],
            undefined,
            { suppressSyncLayoutWithGrid: true }
        );
        getGridElement(api)!
            .querySelector('.ag-header-group-cell')!
            .dispatchEvent(
                new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
            );
        await userEvent.click(await findByText(document.body, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            expect(el?.value).toBe('Group');
            return el!;
        });

        toolPanel.setColumnLayout([
            { groupId: 'athleteGroup', headerName: 'Layout Group', children: [{ field: 'athlete' }, { field: 'age' }] },
        ]);
        const afterLayout = input.value;
        api.setGridOption('columnDefs', [
            {
                groupId: 'athleteGroup',
                headerName: 'Renamed',
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            },
        ]);

        await waitFor(() =>
            expect({ afterLayout, afterRename: input.value }).toEqual({ afterLayout: 'Group', afterRename: 'Renamed' })
        );
    });

    test('a group collapsed in the columns tool panel stays collapsed when a columnDefs update rebuilds the panel', async () => {
        const groupDef = (headerName: string) => [
            { groupId: 'athleteGroup', headerName, children: [{ field: 'athlete' }, { field: 'age' }] },
        ];
        const { api, gridDiv, toolPanel } = await createGrid(groupDef('Group'));
        const groupExpanded = (label: string) =>
            toolPanelEntries(gridDiv)
                .find((row) => entryLabel(row) === label)
                ?.getAttribute('aria-expanded');
        await waitFor(() => expect(groupExpanded('Group')).toBe('true'));
        toolPanel.collapseColumnGroups(['athleteGroup']);
        await waitFor(() => expect(groupExpanded('Group')).toBe('false'));

        api.setGridOption('columnDefs', groupDef('Renamed'));

        await waitFor(() => expect(groupExpanded('Renamed')).toBe('false'));
    });

    test('an editor opened from a columns tool panel showing the grid groups stays on the grid group through custom layouts', async () => {
        const { api, gridDiv, toolPanel } = await createGrid(
            [
                {
                    groupId: 'athleteGroup',
                    headerName: 'Group',
                    headerNameEditable: true,
                    children: [{ field: 'athlete' }, { field: 'age' }],
                },
            ],
            undefined,
            { suppressSyncLayoutWithGrid: true }
        );
        const groupHeaderText = () =>
            getGridElement(api)!.querySelector('.ag-header-group-cell .ag-header-group-text')?.textContent;
        const input = await openEditor(gridDiv, 'Group');

        toolPanel.setColumnLayout([
            { groupId: 'athleteGroup', headerName: 'Layout Group', children: [{ field: 'athlete' }, { field: 'age' }] },
        ]);
        const afterLayout = input.value;
        toolPanel.setColumnLayout([{ field: 'athlete' }, { field: 'age' }]);
        await userEvent.type(input, 'X');

        await waitFor(() =>
            expect({ afterLayout, input: input.value, header: groupHeaderText() }).toEqual({
                afterLayout: 'Group',
                input: 'GroupX',
                header: 'GroupX',
            })
        );
    });

    test('a columnDefs update keeps the edited name of a group that exists only in a custom layout', async () => {
        const { api, gridDiv, toolPanel } = await createGrid([{ field: 'athlete' }, { field: 'age' }], undefined, {
            suppressSyncLayoutWithGrid: true,
        });
        const layout = [
            {
                groupId: 'layoutOnly',
                headerName: 'Layout Only',
                headerNameEditable: true,
                children: [{ field: 'athlete' }],
            },
        ];
        toolPanel.setColumnLayout(layout);
        const input = await openEditor(gridDiv, 'Layout Only');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        await waitFor(() => expect(toolPanelEntries(gridDiv).map(entryLabel)).toContain('Renamed'));

        api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'age', headerName: 'Years' }]);
        await waitFor(() => expect(api.getDisplayNameForColumn(api.getColumn('age')!, 'header')).toBe('Years'));
        // the panel's items are built again, reading the group's name afresh
        toolPanel.setColumnLayout(layout);

        await waitFor(() => expect(toolPanelEntries(gridDiv).map(entryLabel)).toContain('Renamed'));
    });

    test('a columnDefs update removing a grid group takes its edited name from a custom layout group sharing its groupId, in the panel and the open editor', async () => {
        const { api, gridDiv, toolPanel } = await createGrid(
            [{ groupId: 'athleteGroup', headerName: 'Group', children: [{ field: 'athlete' }, { field: 'age' }] }],
            undefined,
            { suppressSyncLayoutWithGrid: true }
        );
        toolPanel.setColumnLayout([
            {
                groupId: 'athleteGroup',
                headerName: 'Layout Group',
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            },
        ]);
        const input = await openEditor(gridDiv, 'Layout Group');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        await waitFor(() => expect(toolPanelEntries(gridDiv).map(entryLabel)).toContain('Renamed'));

        api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'age' }]);

        await waitFor(() =>
            expect({
                panel: toolPanelEntries(gridDiv).map(entryLabel).includes('Layout Group'),
                input: input.value,
            }).toEqual({
                panel: true,
                input: 'Layout Group',
            })
        );
    });

    test('resetting a renamed group that exists only in a custom layout refreshes the open editor', async () => {
        const { api, gridDiv, toolPanel } = await createGrid([{ field: 'athlete' }]);
        toolPanel.setColumnLayout([
            {
                groupId: 'layoutOnly',
                headerName: 'Layout Only',
                headerNameEditable: true,
                children: [{ field: 'athlete' }],
            },
        ]);
        const input = await openEditor(gridDiv, 'Layout Only');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');

        api.resetColumnState();

        await waitFor(() => expect(input.value).toBe('Layout Only'));
    });

    test('renaming a row group column through columnDefs or column state while the editor is open on its group column refreshes the input', async () => {
        const { api, gridDiv } = await createGrid(
            [{ field: 'athlete', rowGroup: true, hide: true }, { field: 'age' }],
            {
                groupDisplayType: 'multipleColumns',
                autoGroupColumnDef: { headerNameEditable: true },
            }
        );
        api.showColumnMenu('ag-Grid-AutoColumn-athlete');
        await userEvent.click(await findByText(gridDiv, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            expect(el?.value).toBe('Athlete');
            return el!;
        });

        api.setGridOption('columnDefs', [
            { field: 'athlete', headerName: 'Competitor', rowGroup: true, hide: true },
            { field: 'age' },
        ]);
        await waitFor(() => expect(input.value).toBe('Competitor'));

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Champion' }] });

        await waitFor(() => expect(input.value).toBe('Champion'));
    });

    test('regrouping while the editor is open refreshes the input to what a headerValueGetter reading the grouping returns, and an editor left without its column keeps its name and renames nothing, a column re-added under its colId included', async () => {
        const ageHeader = vi.fn((params: HeaderValueGetterParams) =>
            params.api.getRowGroupColumns().length ? 'Age by group' : 'Age'
        );
        const { api, gridDiv } = await createGrid([
            { field: 'athlete' },
            {
                field: 'age',
                headerNameEditable: true,
                headerValueGetter: ageHeader,
            },
        ]);
        const input = await openEditor(gridDiv, 'Age');
        expect(input.value).toBe('Age');

        api.setRowGroupColumns(['athlete']);
        await waitFor(() => expect(input.value).toBe('Age by group'));

        // removed, the column is not read again and the editor keeps the last name it had
        ageHeader.mockClear();
        api.setGridOption('columnDefs', [{ field: 'athlete' }]);
        await waitFor(() => expect(api.getColumn('age')).toBeNull());
        expect({ input: input.value, getterCalls: ageHeader.mock.calls.length }).toEqual({
            input: 'Age by group',
            getterCalls: 0,
        });

        // a column re-added under the removed colId is another column: the editor neither shows nor renames it
        api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'age', headerName: 'Years' }]);
        await waitFor(() => expect(api.getColumn('age')).not.toBeNull());
        expect(input.value).toBe('Age by group');
        const renamedIds: string[] = [];
        api.addEventListener('columnHeaderNameChanged', (event) => renamedIds.push(event.column!.getColId()));
        await userEvent.type(input, 'X');
        // the control: a column state rename raises the event after the typing
        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Control' }] });
        await waitFor(() => expect(renamedIds).toContain('athlete'));
        expect({
            input: input.value,
            age: api.getDisplayNameForColumn(api.getColumn('age')!, 'header'),
            renamedIds,
        }).toEqual({ input: 'Age by groupX', age: 'Years', renamedIds: ['athlete'] });
    });

    test('renaming a row group column from the editor renames its group column', async () => {
        const { api, gridDiv } = await createGrid(
            [{ field: 'athlete', rowGroup: true, headerNameEditable: true }, { field: 'age' }],
            { groupDisplayType: 'multipleColumns', columnHeaderEdit: { applyMode: 'deferred' } }
        );
        const groupCol = api.getColumn('ag-Grid-AutoColumn-athlete')!;
        const names = () => ({
            displayed: api.getDisplayNameForColumn(groupCol, 'header'),
            colDef: groupCol.getColDef().headerName,
        });
        expect(names()).toEqual({ displayed: 'Athlete', colDef: 'Athlete' });

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Competitor');
        pressEnter(input);

        await waitFor(() => expect(names()).toEqual({ displayed: 'Competitor', colDef: 'Competitor' }));
    });

    test('a column header name edit is saved to grid state', async () => {
        const { api } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });

        await waitFor(() =>
            expect(api.getState().columnHeaderName?.columnHeaderNames).toEqual([
                { colId: 'athlete', headerName: 'Renamed' },
            ])
        );
    });

    test('an edited column header name is restored from initialState', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: [{ field: 'athlete', headerNameEditable: true }],
            rowData,
            initialState: {
                columnHeaderName: { columnHeaderNames: [{ colId: 'athlete', headerName: 'Renamed' }] },
            },
        });

        const column = api.getColumn('athlete') as unknown as AgColumn;
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed'));
    });

    test('a saved grid state with an edited column header name round-trips through api.setState', async () => {
        const { api } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed'));
        const savedState = api.getState();

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: null }] });
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete'));

        api.setState(savedState);

        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed'));
    });

    test('applying a grid state without columnHeaderName clears a previously-edited name', async () => {
        const { api } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed'));

        api.setState({});

        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete'));
    });

    test('a reset clears the edited header name, reverting to the colDef value', async () => {
        const { api } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed'));

        api.resetColumnState();

        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete'));
    });

    test('deferred mode commits whitespace around the name verbatim (input is not trimmed)', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }], {
            columnHeaderEdit: { applyMode: 'deferred' },
        });
        const column = api.getColumn('athlete') as unknown as AgColumn;
        const events = captureColumnHeaderNameChanged(column);

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, '  Athlete  ');
        pressEnter(input);
        await waitFor(() => expect(events.length).toBe(1));

        expect(api.getDisplayNameForColumn(column, 'header')).toBe('  Athlete  ');
    });

    test('committing an empty name sets an empty header name (empty names are allowed)', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        pressEnter(input);
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe(''));

        expect(api.getState().columnHeaderName?.columnHeaderNames).toEqual([{ colId: 'athlete', headerName: '' }]);
    });

    test('applying a null header name via column state reverts to the colDef name', async () => {
        const { api } = await createGrid([{ field: 'athlete', headerNameEditable: true }]);
        const column = api.getColumn('athlete') as unknown as AgColumn;

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });
        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Renamed'));

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: null }] });

        await waitFor(() => expect(api.getDisplayNameForColumn(column, 'header')).toBe('Athlete'));
        expect(api.getState().columnHeaderName).toBeUndefined();
    });

    test('renaming a column group updates its label in the columns tool panel', async () => {
        const { api, gridDiv } = await createGrid([
            {
                groupId: 'athleteGroup',
                headerName: 'Group',
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            } as any,
        ]);

        const groupLabel = () =>
            Array.from(gridDiv.querySelectorAll('.ag-column-select-column-label')).map((el) => el.textContent);
        await waitFor(() => expect(groupLabel()).toContain('Group'));

        const events = captureColumnHeaderNameChanged(api.getColumn('athlete') as unknown as AgColumn);
        const input = await openEditor(gridDiv, 'Group');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        pressEnter(input);
        // The tool panel (and column chooser, which shares agPrimaryColsList) label reflects the new name.
        await waitFor(() => expect(groupLabel()).toContain('Renamed'));

        // The public event carries the renamed columnGroup (and no column) for a group rename.
        // Live mode (the default) dispatches per keystroke, so assert on the latest event.
        expect(events.length).toBeGreaterThan(0);
        const lastEvent = events[events.length - 1];
        expect(lastEvent.columnGroup.getGroupId()).toBe('athleteGroup');
        expect(lastEvent.column).toBeNull();

        const columnGroup = api.getColumnGroup('athleteGroup')!;
        expect(api.getDisplayNameForColumnGroup(columnGroup, 'header')).toBe('Renamed');
        // The UI-driven rename is persisted to grid state, not just reflected in the display name.
        expect(api.getState().columnGroup?.headerNames).toEqual([{ groupId: 'athleteGroup', headerName: 'Renamed' }]);
    });

    test('renaming a column group from the editor fires headerNameChanged on that group only', async () => {
        const { api, gridDiv } = await createGrid(
            [
                {
                    groupId: 'athleteGroup',
                    headerName: 'Group',
                    headerNameEditable: true,
                    children: [{ field: 'athlete' }],
                },
                { groupId: 'otherGroup', headerName: 'Other', children: [{ field: 'age' }] },
            ] as any,
            { columnHeaderEdit: { applyMode: 'deferred' } }
        );
        const countEvents = (groupId: string) => {
            const counter = { count: 0 };
            api.getColumnGroup(groupId)!
                .getProvidedColumnGroup()
                .addEventListener('headerNameChanged', () => counter.count++);
            return counter;
        };
        const renamed = countEvents('athleteGroup');
        const other = countEvents('otherGroup');

        const input = await openEditor(gridDiv, 'Group');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        pressEnter(input);
        await waitForEditorClosed();

        expect(renamed.count).toBe(1);
        expect(other.count).toBe(0);
    });

    test('an edited group label survives collapsing and expanding the group in the columns tool panel', async () => {
        const { gridDiv, toolPanel } = await createGrid([
            {
                groupId: 'athleteGroup',
                headerName: 'Group',
                headerNameEditable: true,
                children: [{ field: 'athlete' }, { field: 'age' }],
            } as any,
        ]);

        const labels = () =>
            Array.from(gridDiv.querySelectorAll('.ag-column-select-column-label')).map((el) => el.textContent);
        await waitFor(() => expect(labels()).toContain('Group'));

        const input = await openEditor(gridDiv, 'Group');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        pressEnter(input);
        await waitFor(() => expect(labels()).toContain('Renamed'));

        // Toggling destroys and recreates the row components from their tool-panel model items.
        toolPanel.collapseColumnGroups();
        await asyncSetTimeout(0);
        expect(labels()).toContain('Renamed');

        toolPanel.expandColumnGroups();
        await asyncSetTimeout(0);
        expect(labels()).toContain('Renamed');
    });

    test('an edited child column label survives collapsing and expanding its group in the columns tool panel', async () => {
        const { gridDiv, toolPanel } = await createGrid([
            {
                groupId: 'athleteGroup',
                headerName: 'Group',
                children: [{ field: 'athlete', headerNameEditable: true }, { field: 'age' }],
            } as any,
        ]);

        await waitFor(() => expect(childColumnLabels(gridDiv)).toEqual(['Athlete', 'Age']));

        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        pressEnter(input);
        await waitFor(() => expect(childColumnLabels(gridDiv)).toEqual(['Renamed', 'Age']));

        toolPanel.collapseColumnGroups();
        await asyncSetTimeout(0);
        toolPanel.expandColumnGroups();
        await asyncSetTimeout(0);

        expect(childColumnLabels(gridDiv)).toEqual(['Renamed', 'Age']);
    });

    test('the tool-panel search box matches a name edited before the search text is set', async () => {
        const { api, gridDiv } = await createGrid([{ field: 'athlete' }, { field: 'age' }]);

        const labels = () =>
            Array.from(gridDiv.querySelectorAll('.ag-column-select-column-label')).map((el) => el.textContent);
        await waitFor(() => expect(labels()).toContain('Athlete'));

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed' }] });
        await searchToolPanel(gridDiv, 'Renamed');

        await waitFor(() => expect(labels()).toEqual(['Renamed']));
    });

    test('the tool-panel search box matches a virtualised column that has never been rendered', async () => {
        const manyCols = Array.from({ length: 80 }, (_, i) => ({ field: `col${i}`, headerName: `Col ${i}` }));
        const { api, gridDiv } = await createGrid(manyCols);

        // Non-vacuous: the virtual list renders its first entries only, so the search has to reach an unrendered one.
        await waitFor(() => expect(toolPanelLabels(gridDiv)).toContain('Col 0'));
        expect(toolPanelLabels(gridDiv)).not.toContain('Col 79');

        api.applyColumnState({ state: [{ colId: 'col79', headerName: 'Renamed' }] });
        await searchToolPanel(gridDiv, 'Renamed');

        await waitFor(() => expect(toolPanelLabels(gridDiv)).toEqual(['Renamed']));
    });

    test('the tool panel resolves an unrendered group name only when something reads it', async () => {
        let innerGroupToolPanelCalls = 0;
        const { gridDiv, toolPanel } = await createGrid([
            { field: 'athlete', headerNameEditable: true },
            {
                groupId: 'outerGroup',
                headerName: 'Outer',
                children: [
                    {
                        groupId: 'innerGroup',
                        headerValueGetter: (params: HeaderValueGetterParams) => {
                            // The grid header and rendered rows re-resolve names on any rename, so the
                            // group is collapsed out of view below and only the tool panel's own
                            // resolutions are counted.
                            if (params.location === 'columnToolPanel') {
                                innerGroupToolPanelCalls++;
                            }
                            return 'Inner';
                        },
                        children: [{ field: 'age' }],
                    },
                ],
            },
        ]);

        toolPanel.collapseColumnGroups();
        await asyncSetTimeout(0);

        // Baseline before typing: `columnHeaderEdit.applyMode` defaults to `live`, so the rename
        // event fires per keystroke and a baseline taken after typing would miss the extra work.
        const callsBeforeEdit = innerGroupToolPanelCalls;
        const input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Renamed');
        pressEnter(input);
        await waitForEditorClosed();

        expect(innerGroupToolPanelCalls).toBe(callsBeforeEdit);

        // Non-vacuous: rendering the group in the panel does resolve its name once, so the assertion
        // above is about the rename doing no work, not about the getter being unreachable.
        expect(toolPanelLabels(gridDiv)).not.toContain('Inner');
        toolPanel.expandColumnGroups();
        await waitFor(() => expect(toolPanelLabels(gridDiv)).toContain('Inner'));
        expect(innerGroupToolPanelCalls).toBe(callsBeforeEdit + 1);
    });

    test('renaming one group does not recompute the header name of another group', async () => {
        let ageGroupGetterCalls = 0;
        const { api, gridDiv } = await createGrid([
            {
                groupId: 'athleteGroup',
                headerName: 'Athletes',
                headerNameEditable: true,
                children: [{ field: 'athlete' }],
            },
            {
                groupId: 'ageGroup',
                headerNameEditable: true,
                headerValueGetter: () => {
                    ageGroupGetterCalls++;
                    return 'Ages';
                },
                children: [{ field: 'age' }],
            },
        ]);

        const input = await openEditor(gridDiv, 'Athletes');
        await userEvent.clear(input);
        await userEvent.type(input, 'Swimmers');

        // Baseline captured after opening/typing so only the commit's refresh is measured.
        const callsBeforeCommit = ageGroupGetterCalls;
        pressEnter(input);
        await waitForEditorClosed();

        // The athleteGroup rename carries its groupId, so untouched groups skip the display-name recompute.
        expect(ageGroupGetterCalls).toBe(callsBeforeCommit);
        const athleteGroup = api.getColumnGroup('athleteGroup')!;
        expect(api.getDisplayNameForColumnGroup(athleteGroup, 'header')).toBe('Swimmers');

        // a rename through the column group state recomputes no other group's name either
        api.setState(
            {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Divers' }],
                },
            },
            [
                'columnOrder',
                'columnSizing',
                'columnVisibility',
                'columnPinning',
                'sort',
                'rowGroup',
                'pivot',
                'aggregation',
            ]
        );
        expect(api.getDisplayNameForColumnGroup(athleteGroup, 'header')).toBe('Divers');
        expect(ageGroupGetterCalls).toBe(callsBeforeCommit);
    });

    const headerText = () =>
        document.querySelector('.ag-header-cell[col-id="athlete"] .ag-header-cell-text')?.textContent;
    const isHighlighted = () =>
        !!document
            .querySelector('.ag-header-cell[col-id="athlete"]')
            ?.classList.contains('ag-column-header-edit-highlighted');

    test('live mode applies each change to the header as the user types', async () => {
        const gridDiv = (await createGrid([{ field: 'athlete', headerNameEditable: true }])).gridDiv;
        const input = await openEditor(gridDiv, 'Athlete');

        await userEvent.clear(input);
        await userEvent.type(input, 'Comp');
        // Live: the header reflects the in-progress edit without committing.
        await waitFor(() => expect(headerText()).toBe('Comp'));

        pressEscape(input);
        await waitForEditorClosed();
        // Escape keeps the live change (Calculated Columns parity).
        expect(headerText()).toBe('Comp');
    });

    test('deferred mode shows Apply/Cancel; Apply commits, Cancel discards', async () => {
        const gridDiv = (
            await createGrid([{ field: 'athlete', headerNameEditable: true }], {
                columnHeaderEdit: { applyMode: 'deferred' },
            })
        ).gridDiv;

        let input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Cancelled');
        // Deferred: no live preview on the header.
        expect(headerText()).toBe('Athlete');
        const cancelBtn = document.querySelector(
            '.ag-column-header-edit-action:not(.ag-column-header-edit-action-apply)'
        ) as HTMLElement;
        expect(cancelBtn).toBeTruthy();
        await userEvent.click(cancelBtn);
        await waitForEditorClosed();
        expect(headerText()).toBe('Athlete');

        input = await openEditor(gridDiv, 'Athlete');
        await userEvent.clear(input);
        await userEvent.type(input, 'Applied');
        const applyBtn = document.querySelector('.ag-column-header-edit-action-apply') as HTMLElement;
        await userEvent.click(applyBtn);
        await waitFor(() => expect(headerText()).toBe('Applied'));
    });

    test('editing highlights the header cell and clears it on close', async () => {
        const gridDiv = (await createGrid([{ field: 'athlete', headerNameEditable: true }])).gridDiv;
        expect(isHighlighted()).toBe(false);

        const input = await openEditor(gridDiv, 'Athlete');
        await waitFor(() => expect(isHighlighted()).toBe(true));

        pressEscape(input);
        await waitFor(() => expect(isHighlighted()).toBe(false));
    });

    test('suppressColumnHighlighting disables the edit highlight', async () => {
        const gridDiv = (
            await createGrid([{ field: 'athlete', headerNameEditable: true }], {
                columnHeaderEdit: { suppressColumnHighlighting: true },
            })
        ).gridDiv;

        // The highlight is toggled synchronously as the editor opens, so no further wait is needed.
        await openEditor(gridDiv, 'Athlete');
        expect(isHighlighted()).toBe(false);
    });

    const twoEditableGroups = (): ColGroupDef[] => [
        {
            groupId: 'athleteGroup',
            headerName: 'Athlete Group',
            headerNameEditable: true,
            children: [{ field: 'athlete' }],
        },
        {
            groupId: 'ageGroup',
            headerName: 'Age Group',
            headerNameEditable: true,
            children: [{ field: 'age' }],
        },
    ];
    const groupHeaderCells = () => [...document.querySelectorAll('.ag-header-group-cell')];
    const groupName = (cell: Element) => cell.querySelector('.ag-header-group-text')?.textContent;
    const groupHeaderNames = () => groupHeaderCells().map(groupName).sort();
    const highlightedGroupNames = () =>
        groupHeaderCells()
            .filter((cell) => cell.classList.contains('ag-column-header-edit-highlighted'))
            .map(groupName)
            .sort();

    /** Open the "Edit Column Name" editor from the context menu of a group's own header cell. */
    async function openGroupEditorFromHeader(name: string): Promise<HTMLInputElement> {
        const cell = groupHeaderCells().find((el) => groupName(el) === name);
        if (!cell) {
            throw new Error(`Group header cell not found for "${name}"`);
        }
        cell.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
        );
        await userEvent.click(await findByText(document.body, 'Edit Column Name'));
        return waitFor(() => {
            const input = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            if (!input) {
                throw new Error('Header name editor input not found');
            }
            return input;
        });
    }

    test('editing a group name from the columns tool panel highlights only that group header and clears it on close', async () => {
        const gridDiv = (await createGrid(twoEditableGroups())).gridDiv;
        expect({ cells: groupHeaderNames(), highlighted: highlightedGroupNames() }).toEqual({
            cells: ['Age Group', 'Athlete Group'],
            highlighted: [],
        });

        const athleteInput = await openEditor(gridDiv, 'Athlete Group');
        await waitFor(() => expect(highlightedGroupNames()).toEqual(['Athlete Group']));
        pressEscape(athleteInput);
        await waitForEditorClosed();
        await waitFor(() => expect(highlightedGroupNames()).toEqual([]));

        const ageInput = await openEditor(gridDiv, 'Age Group');
        await waitFor(() => expect(highlightedGroupNames()).toEqual(['Age Group']));
        pressEscape(ageInput);
        await waitForEditorClosed();
        await waitFor(() => expect(highlightedGroupNames()).toEqual([]));
    });

    test('editing a group name from its header menu highlights only that group header and clears it on close', async () => {
        await createGrid(twoEditableGroups());
        expect({ cells: groupHeaderNames(), highlighted: highlightedGroupNames() }).toEqual({
            cells: ['Age Group', 'Athlete Group'],
            highlighted: [],
        });

        const athleteInput = await openGroupEditorFromHeader('Athlete Group');
        await waitFor(() => expect(highlightedGroupNames()).toEqual(['Athlete Group']));
        pressEscape(athleteInput);
        await waitForEditorClosed();
        await waitFor(() => expect(highlightedGroupNames()).toEqual([]));

        const ageInput = await openGroupEditorFromHeader('Age Group');
        await waitFor(() => expect(highlightedGroupNames()).toEqual(['Age Group']));
        pressEscape(ageInput);
        await waitForEditorClosed();
        await waitFor(() => expect(highlightedGroupNames()).toEqual([]));
    });

    test('suppressColumnHighlighting leaves every group header unhighlighted whichever way the group editor opens', async () => {
        const gridDiv = (
            await createGrid(twoEditableGroups(), {
                columnHeaderEdit: { suppressColumnHighlighting: true },
            })
        ).gridDiv;

        const fromPanel = await openEditor(gridDiv, 'Athlete Group');
        expect({ cells: groupHeaderNames(), highlighted: highlightedGroupNames() }).toEqual({
            cells: ['Age Group', 'Athlete Group'],
            highlighted: [],
        });
        pressEscape(fromPanel);
        await waitForEditorClosed();

        await openGroupEditorFromHeader('Age Group');
        expect({ cells: groupHeaderNames(), highlighted: highlightedGroupNames() }).toEqual({
            cells: ['Age Group', 'Athlete Group'],
            highlighted: [],
        });
    });

    test('closing the header name editor with focus on a container around the grid gives focus back to the element that opened it', async () => {
        const container = document.createElement('div');
        container.tabIndex = -1;
        const gridHost = document.createElement('div');
        gridHost.id = 'myGrid';
        container.appendChild(gridHost);
        document.body.appendChild(container);
        onTestFinished(() => container.remove());

        const gridDiv = (await createGrid([{ field: 'athlete', headerNameEditable: true }])).gridDiv;
        const input = await openEditor(gridDiv, 'Athlete');
        await waitFor(() => expect(document.activeElement).toBe(input));
        const launcher = [...gridDiv.querySelectorAll<HTMLElement>('.ag-virtual-list-item')].find((item) =>
            item.textContent?.includes('Athlete')
        );
        expect(launcher).toBeInstanceOf(HTMLElement);

        container.focus();
        expect(document.activeElement).toBe(container);
        pressEscape(input);
        await waitForEditorClosed();

        await waitFor(() => expect(document.activeElement).toBe(launcher));
    });
});

describe('Editable group header name', () => {
    const gridMgr = new TestGridsManager({
        modules: [AllEnterpriseModule],
    });

    afterEach(() => {
        gridMgr.reset();
        vi.resetAllMocks();
        vi.clearAllMocks();
    });

    const rowData = [{ athlete: 'Michael Phelps', age: 23 }];

    const groupDefs = (extra: Record<string, any> = {}) => [
        {
            groupId: 'athleteGroup',
            headerName: 'Group',
            headerNameEditable: true,
            children: [{ field: 'athlete' }, { field: 'age' }],
            ...extra,
        },
    ];

    describe('headerNameChanged on the provided column group', () => {
        const twoGroupDefs = [
            ...groupDefs(),
            { groupId: 'otherGroup', headerName: 'Other', children: [{ field: 'country' }] },
        ];

        async function createTwoGroupGrid(extraOptions: Record<string, any> = {}) {
            const api = await gridMgr.createGridAndWait('myGrid', {
                columnDefs: twoGroupDefs,
                rowData,
                ...extraOptions,
            });
            const countEvents = (groupId: string) => {
                const counter = { count: 0 };
                api.getColumnGroup(groupId)!
                    .getProvidedColumnGroup()
                    .addEventListener('headerNameChanged', () => counter.count++);
                return counter;
            };
            return { api, renamed: countEvents('athleteGroup'), other: countEvents('otherGroup') };
        }

        const renamedState = {
            columnGroup: {
                openColumnGroupIds: [],
                headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
            },
        };

        test('fires on the renamed group only when grid state is applied', async () => {
            const { api, renamed, other } = await createTwoGroupGrid();

            api.setState(renamedState);

            await waitFor(() => expect(renamed.count).toBe(1));
            expect(other.count).toBe(0);
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Renamed');
        });

        test('tells each group applied state renames once both hold their new names', async () => {
            const { api } = await createTwoGroupGrid();
            const name = (groupId: string) => api.getDisplayNameForColumnGroup(api.getColumnGroup(groupId)!, 'header');
            const seen: string[] = [];
            for (const groupId of ['athleteGroup', 'otherGroup']) {
                api.getColumnGroup(groupId)!
                    .getProvidedColumnGroup()
                    .addEventListener('headerNameChanged', () =>
                        seen.push(`${groupId}: ${name('athleteGroup')}, ${name('otherGroup')}`)
                    );
            }

            api.setState({
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [
                        { groupId: 'athleteGroup', headerName: 'Renamed' },
                        { groupId: 'otherGroup', headerName: 'Other Renamed' },
                    ],
                },
            });
            await asyncSetTimeout(0);

            expect(seen).toEqual(['athleteGroup: Renamed, Other Renamed', 'otherGroup: Renamed, Other Renamed']);
        });

        test('does not fire when applied state leaves the name unchanged', async () => {
            const { api, renamed } = await createTwoGroupGrid({ initialState: renamedState });

            api.setState(renamedState);
            await asyncSetTimeout(0);

            expect(renamed.count).toBe(0);
        });

        test('fires on each renamed group when column state is reset', async () => {
            const { api, renamed, other } = await createTwoGroupGrid({ initialState: renamedState });

            api.resetColumnState();

            await waitFor(() => expect(renamed.count).toBe(1));
            expect(other.count).toBe(0);
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Group');
        });

        test('fires on each renamed group when column group state is reset', async () => {
            const { api, renamed, other } = await createTwoGroupGrid({ initialState: renamedState });

            api.resetColumnGroupState();

            await waitFor(() => expect(renamed.count).toBe(1));
            expect(other.count).toBe(0);
        });

        test('does not fire when a child column is renamed', async () => {
            const { api, renamed } = await createTwoGroupGrid();

            api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Renamed Athlete' }] });
            await waitFor(() =>
                expect(api.getDisplayNameForColumn(api.getColumn('athlete')!, 'header')).toBe('Renamed Athlete')
            );

            expect(renamed.count).toBe(0);
        });
    });

    test('a rename refreshes the editor opened from the group header menu', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', { columnDefs: groupDefs(), rowData });

        getGridElement(api)!
            .querySelector('.ag-header-group-cell')!
            .dispatchEvent(
                new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
            );
        await userEvent.click(await findByText(document.body, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            expect(el?.value).toBe('Group');
            return el!;
        });

        api.setState({
            columnGroup: {
                openColumnGroupIds: [],
                headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
            },
        });

        await waitFor(() => expect(input.value).toBe('Renamed'));
    });

    test('a columnDefs update keeping or rebuilding the group refreshes the editor opened from the group header menu, and an editor left without its group keeps its name and renames nothing', async () => {
        const headerValueGetter = vi.fn((params: HeaderValueGetterParams) => params.colDef?.headerName);
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs({ headerValueGetter }),
            rowData,
        });

        getGridElement(api)!
            .querySelector('.ag-header-group-cell')!
            .dispatchEvent(
                new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
            );
        await userEvent.click(await findByText(document.body, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            expect(el?.value).toBe('Group');
            return el!;
        });

        api.setGridOption('columnDefs', groupDefs({ headerName: 'Competitors', headerValueGetter }));
        await waitFor(() => expect(input.value).toBe('Competitors'));
        // a headerClass change rebuilds the group under the same groupId; the editor follows the new one
        api.setGridOption(
            'columnDefs',
            groupDefs({ headerName: 'Rebuilt', headerClass: 'rebuilt', headerValueGetter })
        );
        await waitFor(() => expect(input.value).toBe('Rebuilt'));
        api.setGridOption('columnDefs', groupDefs({ headerName: 'Kept', headerClass: 'rebuilt', headerValueGetter }));
        await waitFor(() => expect(input.value).toBe('Kept'));

        // removed, the group is not read again and the editor keeps the last name it had
        headerValueGetter.mockClear();
        api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'age' }]);
        await waitFor(() => expect(api.getColumnDefs()).toHaveLength(2));
        expect({ input: input.value, getterCalls: headerValueGetter.mock.calls.length }).toEqual({
            input: 'Kept',
            getterCalls: 0,
        });

        // another group added later under the removed groupId is not the edited one: typing leaves it alone
        api.setGridOption('columnDefs', [
            { groupId: 'athleteGroup', headerName: 'Other', children: [{ field: 'athlete' }, { field: 'age' }] },
        ]);
        const groupHeaderText = () =>
            getGridElement(api)!.querySelector('.ag-header-group-cell .ag-header-group-text')?.textContent;
        await waitFor(() => expect(groupHeaderText()).toBe('Other'));
        await userEvent.type(input, 'X');
        expect({ input: input.value, header: groupHeaderText() }).toEqual({ input: 'KeptX', header: 'Other' });
    });

    test('a group edited name stays through a columnDefs update keeping the group and leaves with the group, a group re-added under its groupId showing its own name', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', { columnDefs: groupDefs({}), rowData });
        const groupHeaderText = () =>
            getGridElement(api)!.querySelector('.ag-header-group-cell .ag-header-group-text')?.textContent;
        const editedNames = () => api.getState().columnGroup?.headerNames;
        getGridElement(api)!
            .querySelector('.ag-header-group-cell')!
            .dispatchEvent(
                new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
            );
        await userEvent.click(await findByText(document.body, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector<HTMLInputElement>('.ag-column-header-edit-popup-editor input');
            expect(el?.value).toBe('Group');
            return el!;
        });
        await userEvent.clear(input);
        await userEvent.type(input, 'Foo');
        await waitFor(() => expect(groupHeaderText()).toBe('Foo'));

        api.setGridOption('columnDefs', groupDefs({ headerClass: 'kept' }));
        await waitFor(() => expect(getGridElement(api)!.querySelector('.ag-header-group-cell.kept')).not.toBeNull());
        const kept = { header: groupHeaderText(), names: editedNames() };
        api.setGridOption('columnDefs', [{ field: 'athlete' }, { field: 'age' }]);
        await waitFor(() => expect(groupHeaderText()).toBeUndefined());
        api.setGridOption('columnDefs', groupDefs({ headerName: 'Other' }));
        await waitFor(() => expect(groupHeaderText()).not.toBeUndefined());

        expect({ kept, readded: { header: groupHeaderText(), names: editedNames() } }).toEqual({
            kept: { header: 'Foo', names: [{ groupId: 'athleteGroup', headerName: 'Foo' }] },
            readded: { header: 'Other', names: undefined },
        });
    });

    test('a columnDefs update removing one of two renamed groups drops only its name', async () => {
        const defs = (gone: Record<string, unknown> | null) => [
            { groupId: 'keptGroup', headerName: 'Kept', children: [{ field: 'athlete' }] },
            ...(gone
                ? [{ groupId: 'goneGroup', headerName: 'Gone', children: [{ field: 'age' }], ...gone }]
                : [{ field: 'age' }]),
        ];
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: defs({}),
            rowData,
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [
                        { groupId: 'keptGroup', headerName: 'Kept Edit' },
                        { groupId: 'goneGroup', headerName: 'Gone Edit' },
                    ],
                },
            },
        });
        const groupHeaderTexts = () =>
            Array.from(getGridElement(api)!.querySelectorAll('.ag-header-group-cell .ag-header-group-text')).map(
                (el) => el.textContent
            );
        await waitFor(() => expect(groupHeaderTexts()).toEqual(['Kept Edit', 'Gone Edit']));

        api.setGridOption('columnDefs', defs(null));
        await waitFor(() => expect(groupHeaderTexts()).toEqual(['Kept Edit']));
        api.setGridOption('columnDefs', defs({ headerName: 'Fresh' }));

        await waitFor(() => expect(groupHeaderTexts()).toEqual(['Kept Edit', 'Fresh']));
    });

    test('a group header built from a child column name refreshes when the child is renamed', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs({
                headerValueGetter: (params: HeaderValueGetterParams) =>
                    `${params.api.getDisplayNameForColumn(params.api.getColumn('athlete')!, 'header')} Group`,
            }),
            rowData,
        });
        const groupHeaderText = () =>
            getGridElement(api)!.querySelector('.ag-header-group-cell .ag-header-group-text')?.textContent;
        await waitFor(() => expect(groupHeaderText()).toBe('Athlete Group'));

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Swimmer' }] });

        await waitFor(() => expect(groupHeaderText()).toBe('Swimmer Group'));
    });

    test('an open group editor refreshes when a child its headerValueGetter reads is renamed', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs({
                headerValueGetter: (params: HeaderValueGetterParams) =>
                    `${params.api.getDisplayNameForColumn(params.api.getColumn('athlete')!, 'header')} Group`,
            }),
            rowData,
        });

        getGridElement(api)!
            .querySelector('.ag-header-group-cell')!
            .dispatchEvent(
                new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
            );
        await userEvent.click(await findByText(document.body, 'Edit Column Name'));
        const input = await waitFor(() => {
            const el = document.querySelector('.ag-column-header-edit-popup-editor input') as HTMLInputElement | null;
            expect(el?.value).toBe('Athlete Group');
            return el!;
        });

        api.applyColumnState({ state: [{ colId: 'athlete', headerName: 'Swimmer' }] });

        await waitFor(() => expect(input.value).toBe('Swimmer Group'));
    });

    test('a group header name from grid state overrides the colGroupDef name', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs(),
            rowData,
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
                },
            },
        });

        await waitFor(() =>
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Renamed')
        );
    });

    test('a group header name round-trips through grid state', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs(),
            rowData,
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
                },
            },
        });

        await waitFor(() =>
            expect(api.getState().columnGroup?.headerNames).toEqual([
                { groupId: 'athleteGroup', headerName: 'Renamed' },
            ])
        );
    });

    test('a saved grid state with an edited group header name round-trips through api.setState', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs(),
            rowData,
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
                },
            },
        });
        await waitFor(() =>
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Renamed')
        );
        const savedState = api.getState();

        api.resetColumnState();
        await waitFor(() =>
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Group')
        );

        api.setState(savedState);

        await waitFor(() =>
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Renamed')
        );
    });

    test('a reset clears the edited group header name, reverting to the colGroupDef value', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs(),
            rowData,
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
                },
            },
        });

        await waitFor(() =>
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Renamed')
        );

        api.resetColumnState();

        await waitFor(() =>
            expect(api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header')).toBe('Group')
        );
    });

    test('a group name cleared through state leaves no override, so a later reset tells no header name change', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', { columnDefs: groupDefs(), rowData });
        const changed: (string | null)[] = [];
        api.addEventListener('columnHeaderNameChanged', (e) => changed.push(e.columnGroup?.getGroupId() ?? null));
        const groupName = () => api.getDisplayNameForColumnGroup(api.getColumnGroup('athleteGroup')!, 'header');
        const renamed = (headerName: string) => ({
            columnGroup: { openColumnGroupIds: [], headerNames: [{ groupId: 'athleteGroup', headerName }] },
        });

        api.setState(renamed('Renamed'));
        await waitFor(() => expect(changed).toEqual(['athleteGroup']));
        expect(groupName()).toBe('Renamed');

        api.setState({ columnGroup: { openColumnGroupIds: [] } });
        await waitFor(() => expect(changed).toEqual(['athleteGroup', 'athleteGroup']));
        expect(groupName()).toBe('Group');
        expect(api.getState().columnGroup?.headerNames ?? []).toEqual([]);

        // nothing is renamed any more: the reset has no name to revert; the rename after it is the positive control
        api.resetColumnState();
        api.setState(renamed('Again'));
        await waitFor(() => expect(groupName()).toBe('Again'));
        await asyncSetTimeout(0);
        expect(changed).toEqual(['athleteGroup', 'athleteGroup', 'athleteGroup']);
    });

    test('an edited group name wins over the group headerValueGetter', async () => {
        let getterCalls = 0;
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: groupDefs({
                headerValueGetter: () => {
                    getterCalls++;
                    return 'From Getter';
                },
            }),
            rowData,
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
                },
            },
        });

        // Poll for the group itself, not its display name — resolving the name is what the test measures.
        const columnGroup = await waitFor(() => {
            const group = api.getColumnGroup('athleteGroup');
            expect(group).toBeTruthy();
            return group!;
        });
        const callsBefore = getterCalls;
        expect(api.getDisplayNameForColumnGroup(columnGroup, 'header')).toBe('Renamed');
        expect(getterCalls).toBe(callsBefore);
    });

    test('an edited group name is shared across split instances and survives re-merge', async () => {
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: [
                {
                    groupId: 'athleteGroup',
                    headerName: 'Group',
                    headerNameEditable: true,
                    children: [
                        { field: 'athlete', pinned: 'left' },
                        { field: 'age' },
                        { field: 'country', pinned: 'right' },
                    ],
                },
            ],
            rowData: [{ athlete: 'Michael Phelps', age: 23, country: 'United States' }],
            initialState: {
                columnGroup: {
                    openColumnGroupIds: [],
                    headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }],
                },
            },
        });

        // The group's children span three pinned sections, so it is replicated as one instance per section.
        // The override is keyed by groupId, so the single edited name applies to every split instance.
        const groupInstances = () =>
            [
                ...api.getLeftDisplayedColumnGroups(),
                ...api.getCenterDisplayedColumnGroups(),
                ...api.getRightDisplayedColumnGroups(),
            ].filter((cg) => (cg as any).getGroupId?.() === 'athleteGroup');
        const displayNames = () => groupInstances().map((cg) => api.getDisplayNameForColumnGroup(cg as any, 'header'));

        await waitFor(() => expect(displayNames()).toEqual(['Renamed', 'Renamed', 'Renamed']));

        // Un-pinning re-merges the children into a single instance, which keeps the edited name.
        api.applyColumnState({ defaultState: { pinned: null } });
        await waitFor(() => expect(groupInstances().length).toBe(1));

        const merged = groupInstances();
        expect(api.getDisplayNameForColumnGroup(merged[0] as any, 'header')).toBe('Renamed');
        expect(api.getState().columnGroup?.headerNames).toEqual([{ groupId: 'athleteGroup', headerName: 'Renamed' }]);
    });
});

describe('Editable group header name — custom header components', () => {
    const gridMgr = new TestGridsManager({ modules: [AllEnterpriseModule] });

    afterEach(() => {
        gridMgr.reset();
        vi.resetAllMocks();
    });

    // A custom group header component that supports in-place refresh.
    let refreshableInits = 0;
    let refreshableRefreshes = 0;
    class RefreshableGroupHeader {
        private eGui!: HTMLElement;
        public init(params: any): void {
            refreshableInits++;
            this.eGui = document.createElement('div');
            this.eGui.className = 'custom-group-header';
            this.eGui.textContent = params.displayName;
        }
        public refresh(params: any): boolean {
            refreshableRefreshes++;
            this.eGui.textContent = params.displayName;
            return true;
        }
        public getGui(): HTMLElement {
            return this.eGui;
        }
    }

    // A custom group header component without refresh — the grid must recreate it.
    let staticInits = 0;
    class StaticGroupHeader {
        private eGui!: HTMLElement;
        public init(params: any): void {
            staticInits++;
            this.eGui = document.createElement('div');
            this.eGui.className = 'custom-group-header';
            this.eGui.textContent = params.displayName;
        }
        public getGui(): HTMLElement {
            return this.eGui;
        }
    }

    const groupText = () => document.querySelector('.custom-group-header')?.textContent;

    test('a refreshable custom group header is refreshed in place, not recreated', async () => {
        refreshableInits = 0;
        refreshableRefreshes = 0;
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: [
                {
                    groupId: 'athleteGroup',
                    headerName: 'Group',
                    headerNameEditable: true,
                    headerGroupComponent: RefreshableGroupHeader,
                    children: [{ field: 'athlete' }],
                },
            ],
            rowData: [{ athlete: 'Michael Phelps' }],
        });
        await waitFor(() => expect(groupText()).toBe('Group'));
        const initsAfterRender = refreshableInits;

        api.setState({
            columnGroup: { openColumnGroupIds: [], headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }] },
        });
        await waitFor(() => expect(groupText()).toBe('Renamed'));

        // Refreshed in place: refresh called, no new instance created.
        expect(refreshableRefreshes).toBeGreaterThan(0);
        expect(refreshableInits).toBe(initsAfterRender);
    });

    test('a non-refreshable custom group header is recreated on rename', async () => {
        staticInits = 0;
        const api = await gridMgr.createGridAndWait('myGrid', {
            columnDefs: [
                {
                    groupId: 'athleteGroup',
                    headerName: 'Group',
                    headerNameEditable: true,
                    headerGroupComponent: StaticGroupHeader,
                    children: [{ field: 'athlete' }],
                },
            ],
            rowData: [{ athlete: 'Michael Phelps' }],
        });
        await waitFor(() => expect(groupText()).toBe('Group'));
        const initsAfterRender = staticInits;

        api.setState({
            columnGroup: { openColumnGroupIds: [], headerNames: [{ groupId: 'athleteGroup', headerName: 'Renamed' }] },
        });
        await waitFor(() => expect(groupText()).toBe('Renamed'));

        // No refresh method, so the grid recreates the component.
        expect(staticInits).toBeGreaterThan(initsAfterRender);
    });
});
