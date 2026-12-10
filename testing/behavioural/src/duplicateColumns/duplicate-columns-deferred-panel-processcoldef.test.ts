import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';
import { vi } from 'vitest';

import type { ColDef, GridApi, GridOptions } from 'ag-grid-community';
import { ScrollApiModule } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { closeDialog, getExpressionInput, setExpression, setTitle } from '../formulas/calculatedColumnDialog';
import {
    applyButton,
    calculatedTitleInput,
    clickToolPanelCheckbox,
    clickToolPanelItem,
    deferredSideBar,
    findToolPanelRow,
    order,
    rowData,
    toolPanelLabels,
    toolPanelRowLabels,
} from './duplicateColumnsToolPanel';

const gridsManager = new TestGridsManager({ modules: [AllEnterpriseModule, ScrollApiModule] });

const createGrid = (id: string, opts: Partial<GridOptions>): GridApi =>
    gridsManager.createGrid(id, { getRowId: (params) => params.data.id, rowData, ...opts });

describe('duplicate columns - deferred Columns Tool Panel', () => {
    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });

    describe('calculated columns and their copies under calculatedColumns.processColDef', () => {
        const validatedColIds: (string | null)[] = [];
        /** The definition processColDef last got for each colId: the one a column's record saves. */
        const processedColDefs = new Map<string | undefined, ColDef>();
        const options: Partial<GridOptions> = {
            calculatedColumns: {
                processColDef: (params) => {
                    processedColDefs.set(params.colDef.colId, params.colDef);
                    return {
                        ...params.colDef,
                        headerName: `${params.colDef.headerName} of ${params.sourceColumn?.getColId()}`,
                    };
                },
                getValidationErrors: (params) => {
                    validatedColIds.push(params.column?.getColId() ?? null);
                    return null;
                },
            },
            columnDefs: [
                { field: 'gold' },
                { field: 'silver' },
                { colId: 'total', headerName: 'Total', calculatedExpression: '[gold] + [silver]' },
            ],
            defaultColDef: { enableDuplicate: true },
        };
        const duplicateTotal = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Total', 'Duplicate Calculated Column');
            await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(4));
        };
        const duplicateCopy = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Total of total', 'Duplicate Calculated Column');
            await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(5));
        };
        const copy = (api: GridApi) => {
            const column = api.getAllGridColumns()[3];
            return {
                colId: column?.getColId(),
                name: column && api.getDisplayNameForColumn(column, 'header'),
                expression: column && api.getColumnDef(column)?.calculatedExpression,
            };
        };
        /** Edit Calculated Column on the copy: what the dialog opens with and the columns it validates for. */
        const editCopy = async (api: GridApi) => {
            await clickToolPanelItem(api, 'Total of total', 'Edit Calculated Column');
            const opened = { title: calculatedTitleInput().value, expression: getExpressionInput().value };
            validatedColIds.length = 0;
            setExpression('[Gold] * 2');
            closeDialog();
            return { opened, validated: [...new Set(validatedColIds)] };
        };

        test('Duplicate Calculated Column shows the copy, and a copy of it, as processColDef makes them, as a panel without Apply does', async () => {
            const steps = async (api: GridApi) => {
                processedColDefs.clear();
                await duplicateTotal(api);
                const copy = toolPanelLabels(api);
                await duplicateCopy(api);
                return {
                    copy,
                    copyOfCopy: toolPanelLabels(api),
                    processed: ['calculated_1', 'calculated_2'].map((colId) => processedColDefs.get(colId)),
                };
            };
            const immediate = createGrid('processed-calculated-copy-immediate', { ...options, sideBar: 'columns' });
            const expected = await steps(immediate);
            gridsManager.reset();

            const api = createGrid('processed-calculated-copy', { ...options, sideBar: deferredSideBar });
            expect({ panel: await steps(api), grid: order(api), labels: [expected.copy, expected.copyOfCopy] }).toEqual(
                {
                    panel: expected,
                    grid: ['gold', 'silver', 'total'],
                    labels: [
                        ['Gold', 'Silver', 'Total', 'Total of total'],
                        ['Gold', 'Silver', 'Total', 'Total of total', 'Total of calculated_1'],
                    ],
                }
            );
        });

        test('Edit Calculated Column on the staged copy edits it as Apply makes it, and Apply applies the edit, as a panel without Apply does', async () => {
            const immediate = createGrid('edit-staged-calculated-copy-immediate', { ...options, sideBar: 'columns' });
            await duplicateTotal(immediate);
            const expected = { dialog: await editCopy(immediate), copy: copy(immediate) };
            gridsManager.reset();

            const api = createGrid('edit-staged-calculated-copy', { ...options, sideBar: deferredSideBar });
            await duplicateTotal(api);
            const dialog = await editCopy(api);
            expect({ dialog, grid: order(api) }).toEqual({
                dialog: expected.dialog,
                grid: ['gold', 'silver', 'total'],
            });
            applyButton(api).click();
            await waitFor(() => expect(copy(api)).toEqual(expected.copy));
        });

        test('Edit Calculated Column on a copy, staged or made, shows its title as processColDef makes it and opens with the title as written, as a panel without Apply does', async () => {
            /** Edit Calculated Column on the copy: the title it opens with, then the panel once `edit` is made. */
            const editCopyRow = async (api: GridApi, edit: () => void) => {
                const labels = toolPanelRowLabels(api, 'column');
                const label = labels[3]!;
                // the occurrence picks the copy's row while it shows its source's name
                await clickToolPanelItem(api, label, 'Edit Calculated Column', labels.indexOf(label) === 3 ? 0 : 1);
                const opened = calculatedTitleInput().value;
                edit();
                closeDialog();
                return { opened, panel: toolPanelRowLabels(api, 'column') };
            };
            const steps = async (api: GridApi, apply: () => Promise<void>) => {
                await duplicateTotal(api);
                const stagedExpression = await editCopyRow(api, () => setExpression('[Gold] * 2'));
                const stagedTitle = await editCopyRow(api, () => setTitle('Y'));
                const stagedTitleReopened = await editCopyRow(api, () => setExpression('[Gold] * 3'));
                await apply();
                const madeTitle = await editCopyRow(api, () => setTitle('Z'));
                const madeTitleReopened = await editCopyRow(api, () => setExpression('[Gold] * 4'));
                return { stagedExpression, stagedTitle, stagedTitleReopened, madeTitle, madeTitleReopened };
            };
            const immediate = createGrid('processed-calculated-copy-title-immediate', {
                ...options,
                sideBar: 'columns',
            });
            const expected = await steps(immediate, async () => {});
            gridsManager.reset();

            const api = createGrid('processed-calculated-copy-title', { ...options, sideBar: deferredSideBar });
            const actual = await steps(api, async () => {
                applyButton(api).click();
                await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'total', 'calculated_1']));
            });
            const panel = (copyName: string) => ['Gold', 'Silver', 'Total', copyName];
            expect({ actual, expected }).toEqual({
                actual: expected,
                expected: {
                    stagedExpression: { opened: 'Total', panel: panel('Total of total') },
                    stagedTitle: { opened: 'Total', panel: panel('Y of total') },
                    stagedTitleReopened: { opened: 'Y', panel: panel('Y of total') },
                    madeTitle: { opened: 'Y', panel: panel('Z of total') },
                    madeTitleReopened: { opened: 'Z', panel: panel('Z of total') },
                },
            });
        });

        /** Titles a copy by its own title and its source's. */
        const byName: Partial<GridOptions> = {
            ...options,
            calculatedColumns: {
                processColDef: (params) => ({
                    ...params.colDef,
                    headerName: params.sourceColumn
                        ? `${params.colDef.headerName} of ${params.sourceColumn.getColDef().headerName}`
                        : params.colDef.headerName,
                }),
            },
        };
        /** The panel's Apply, for a deferred panel. */
        const applyPanel = (api: GridApi) => async () => {
            applyButton(api).click();
            await waitFor(() => expect(applyButton(api).disabled).toBe(true));
        };

        test('a title staged on a copy, staged or made, follows a rename of its source made outside the panel, and one staged on the declared column shows as written, and Apply titles the copy from it, as a panel without Apply does', async () => {
            const steps = async (api: GridApi, apply: () => Promise<void>, applyStaged: () => Promise<void>) => {
                await duplicateTotal(api);
                await apply();
                await clickToolPanelItem(api, 'Total of Total', 'Edit Calculated Column');
                setTitle('Y');
                closeDialog();
                const stagedTitle = toolPanelRowLabels(api, 'column');
                api.openCalculatedColumnDialog('total');
                setTitle('Grand');
                closeDialog();
                await waitFor(() => expect(api.getColumnDef('total')?.headerName).toBe('Grand'));
                const sourceRenamed = toolPanelRowLabels(api, 'column');
                await clickToolPanelItem(api, 'Grand', 'Edit Calculated Column');
                setTitle('X');
                closeDialog();
                const declaredTitle = toolPanelRowLabels(api, 'column')[2];
                await applyStaged();
                return { stagedTitle, sourceRenamed, declaredTitle, applied: toolPanelRowLabels(api, 'column') };
            };
            const immediate = createGrid('processed-title-source-renamed-immediate', { ...byName, sideBar: 'columns' });
            const expected = await steps(
                immediate,
                async () => {},
                async () => {}
            );
            gridsManager.reset();

            const stagedCopyApi = createGrid('processed-title-source-renamed-staged', {
                ...byName,
                sideBar: deferredSideBar,
            });
            const stagedCopy = await steps(stagedCopyApi, async () => {}, applyPanel(stagedCopyApi));
            gridsManager.reset();

            const api = createGrid('processed-title-source-renamed', { ...byName, sideBar: deferredSideBar });
            const actual = await steps(
                api,
                async () => {
                    applyButton(api).click();
                    await waitFor(() => expect(order(api)).toEqual(['gold', 'silver', 'total', 'calculated_1']));
                },
                applyPanel(api)
            );
            expect({ stagedCopy, actual, expected }).toEqual({
                stagedCopy: expected,
                actual: expected,
                expected: {
                    stagedTitle: ['Gold', 'Silver', 'Total', 'Y of Total'],
                    sourceRenamed: ['Gold', 'Silver', 'Grand', 'Y of Grand'],
                    declaredTitle: 'X',
                    applied: ['Gold', 'Silver', 'X', 'Y of X'],
                },
            });
        });

        test('Apply makes the title staged on a copy, staged or made, from a title staged on its source before it, as a panel without Apply does', async () => {
            const steps = async (api: GridApi, apply: () => Promise<void>, applyStaged: () => Promise<void>) => {
                await duplicateTotal(api);
                await apply();
                await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
                setTitle('Grand');
                closeDialog();
                await clickToolPanelItem(api, toolPanelRowLabels(api, 'column')[3]!, 'Edit Calculated Column');
                setTitle('Y');
                closeDialog();
                await applyStaged();
                return toolPanelRowLabels(api, 'column');
            };
            const immediate = createGrid('processed-title-source-staged-immediate', { ...byName, sideBar: 'columns' });
            const expected = await steps(
                immediate,
                async () => {},
                async () => {}
            );
            gridsManager.reset();

            const stagedCopyApi = createGrid('processed-title-source-staged-copy', {
                ...byName,
                sideBar: deferredSideBar,
            });
            const stagedCopy = await steps(stagedCopyApi, async () => {}, applyPanel(stagedCopyApi));
            gridsManager.reset();

            const api = createGrid('processed-title-source-staged', { ...byName, sideBar: deferredSideBar });
            const made = await steps(api, applyPanel(api), applyPanel(api));
            expect({ stagedCopy, made, expected }).toEqual({
                stagedCopy: expected,
                made: expected,
                expected: ['Gold', 'Silver', 'Grand', 'Y of Grand'],
            });
        });

        test('copies titled from their source show a title staged on the source, before or after their own, as a panel without Apply does', async () => {
            /** Edit Calculated Column on the panel's `index`th column, titling it `title`; the panel's rows after. */
            const titleColumn = async (api: GridApi, index: number, title: string) => {
                await clickToolPanelItem(api, toolPanelRowLabels(api, 'column')[index]!, 'Edit Calculated Column');
                setTitle(title);
                closeDialog();
                return toolPanelRowLabels(api, 'column');
            };
            const steps = async (api: GridApi, apply: () => Promise<void>, applyStaged: () => Promise<void>) => {
                await duplicateTotal(api);
                await clickToolPanelItem(api, 'Total', 'Duplicate Calculated Column');
                await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(5));
                await apply();
                const copyTitled = await titleColumn(api, 3, 'Y');
                const sourceTitled = await titleColumn(api, 2, 'Grand');
                const sourceTypedBack = await titleColumn(api, 2, 'Total');
                await titleColumn(api, 2, 'Sum');
                const copyTitledAfter = await titleColumn(api, 4, 'Z');
                await applyStaged();
                return {
                    copyTitled,
                    sourceTitled,
                    sourceTypedBack,
                    copyTitledAfter,
                    applied: toolPanelRowLabels(api, 'column'),
                };
            };
            const immediate = createGrid('processed-title-source-staged-preview-immediate', {
                ...byName,
                sideBar: 'columns',
            });
            const expected = await steps(
                immediate,
                async () => {},
                async () => {}
            );
            gridsManager.reset();

            const stagedCopyApi = createGrid('processed-title-source-staged-preview-staged', {
                ...byName,
                sideBar: deferredSideBar,
            });
            const stagedCopy = await steps(stagedCopyApi, async () => {}, applyPanel(stagedCopyApi));
            gridsManager.reset();

            const api = createGrid('processed-title-source-staged-preview', { ...byName, sideBar: deferredSideBar });
            const made = await steps(api, applyPanel(api), applyPanel(api));
            expect({ stagedCopy, made, expected }).toEqual({
                stagedCopy: expected,
                made: expected,
                expected: {
                    copyTitled: ['Gold', 'Silver', 'Total', 'Y of Total', 'Total of Total'],
                    sourceTitled: ['Gold', 'Silver', 'Grand', 'Y of Grand', 'Total of Grand'],
                    sourceTypedBack: ['Gold', 'Silver', 'Total', 'Y of Total', 'Total of Total'],
                    copyTitledAfter: ['Gold', 'Silver', 'Sum', 'Y of Sum', 'Z of Sum'],
                    applied: ['Gold', 'Silver', 'Sum', 'Y of Sum', 'Z of Sum'],
                },
            });
        });

        test('a copy staged from a staged copy shows the title processColDef gives it once the copy it was made from is removed, as a panel without Apply does', async () => {
            const steps = async (api: GridApi) => {
                await duplicateTotal(api);
                await clickToolPanelItem(api, 'Total of Total', 'Edit Calculated Column');
                setTitle('Y');
                closeDialog();
                await clickToolPanelItem(api, 'Y of Total', 'Duplicate Calculated Column');
                await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(5));
                const copied = toolPanelRowLabels(api, 'column');
                await clickToolPanelItem(api, 'Y of Total', 'Remove Column');
                await waitFor(() => expect(toolPanelLabels(api)).toHaveLength(4));
                return { copied, removed: toolPanelRowLabels(api, 'column') };
            };
            const immediate = createGrid('processed-title-source-removed-immediate', { ...byName, sideBar: 'columns' });
            const expected = await steps(immediate);
            gridsManager.reset();

            const api = createGrid('processed-title-source-removed', { ...byName, sideBar: deferredSideBar });
            const actual = await steps(api);
            applyButton(api).click();
            const applied = api.getAllGridColumns().map((column) => api.getDisplayNameForColumn(column, 'header'));
            expect({ actual, applied, expected }).toEqual({
                actual: expected,
                applied: expected.removed,
                expected: {
                    copied: ['Gold', 'Silver', 'Total', 'Y of Total', 'Y of Y of Total'],
                    removed: ['Gold', 'Silver', 'Total', 'Y'],
                },
            });
        });

        test('a panel refresh with a title staged on a source runs processColDef no more', async () => {
            let calls = 0;
            const api = createGrid('processed-title-staged-refresh', {
                ...byName,
                calculatedColumns: {
                    processColDef: (params) => {
                        ++calls;
                        return {
                            ...params.colDef,
                            headerName: `${params.colDef.headerName} of ${params.sourceColumn?.getColDef().headerName}`,
                        };
                    },
                },
                sideBar: deferredSideBar,
            });
            await duplicateTotal(api);
            calls = 0;
            await clickToolPanelItem(api, 'Total', 'Edit Calculated Column');
            setTitle('Grand');
            closeDialog();
            await waitFor(() =>
                expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver', 'Grand', 'Total of Grand'])
            );
            const staging = calls;
            calls = 0;
            await clickToolPanelCheckbox(api, 'Silver');
            const silver = await findToolPanelRow(api, 'Silver');
            await waitFor(() =>
                expect(silver.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false)
            );
            expect({ stagingRan: staging > 0, refreshRan: calls }).toEqual({ stagingRan: true, refreshRan: 0 });
        });

        test('a calculated column added through the dialog opened from the Grid API keeps what the panel staged', async () => {
            const api = createGrid('processed-live-creation', {
                sideBar: deferredSideBar,
                calculatedColumns: { processColDef: (params) => params.colDef },
                columnDefs: [{ field: 'gold' }, { field: 'silver' }],
            });
            await waitFor(() => expect(toolPanelRowLabels(api, 'column')).toEqual(['Gold', 'Silver']));
            await clickToolPanelCheckbox(api, 'Silver');
            await waitFor(() => expect(applyButton(api).disabled).toBe(false));
            api.openAddCalculatedColumnDialog('gold');
            setExpression('[gold] * 2');
            closeDialog();
            await waitFor(() => expect(order(api)).toHaveLength(3));
            const staged = {
                applyDisabled: applyButton(api).disabled,
                silverVisible: api.getColumn('silver')!.isVisible(),
            };
            applyButton(api).click();
            await waitFor(() => expect(api.getColumn('silver')!.isVisible()).toBe(false));
            expect({ staged, order: order(api) }).toEqual({
                staged: { applyDisabled: false, silverVisible: true },
                order: ['gold', 'calculated_1', 'silver'],
            });
        });
    });
});
