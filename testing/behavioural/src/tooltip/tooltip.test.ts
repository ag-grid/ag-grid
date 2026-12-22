/* eslint-disable no-restricted-syntax -- each remaining sleep flushes one tick after an edit action; a "the tooltip
   has not appeared yet" window runs on a fake clock. Delay behaviour itself is asserted in `tooltip-delays.test.ts`. */
import { getByTestId, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    getAttachedTooltips,
    getGridHTMLElement,
    getVisibleTooltips as getTooltips,
    mockGridLayout,
    waitForTooltips,
    waitForTooltipsDestroyed,
} from 'ag-test-utils';

import {
    CustomEditorModule,
    InfiniteRowModelModule,
    LocaleModule,
    RenderApiModule,
    TextEditorModule,
    TooltipModule,
    _TooltipCoreModule,
    agTestIdFor,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import type {
    CellRendererSelectorResult,
    GridOptions,
    ICellEditorComp,
    ICellRendererComp,
    ICellRendererParams,
    IErrorValidationParams,
    ITooltipComp,
    ITooltipParams,
    Module,
} from 'ag-grid-community';
import { BatchEditModule, FormulaModule, RowGroupingModule } from 'ag-grid-enterprise';

import { allowLegacyTooltipProperties, resetLegacyTooltipProperties } from './legacyTooltipTestUtils';

const CONNECT_PROBE_TAG = 'ag-test-tooltip-connect-probe';
const CONNECTED = 'probe-connected';

// A tag can be defined only once per window, and a test worker keeps its window across files.
if (!customElements.get(CONNECT_PROBE_TAG)) {
    customElements.define(
        CONNECT_PROBE_TAG,
        class extends HTMLElement {
            public connectedCallback(): void {
                this.dispatchEvent(new Event(CONNECTED));
            }
        }
    );
}

describe('Tooltips', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [
            TooltipModule,
            InfiniteRowModelModule,
            FormulaModule,
            LocaleModule,
            RenderApiModule,
            TextEditorModule,
            CustomEditorModule,
            BatchEditModule,
        ] as Module[],
    });

    beforeAll(() => setupAgTestIds());
    beforeEach(() => enableDevValidations({ throwOn: ALL_SEVERITIES }));
    afterEach(() => {
        gridMgr.reset();
        vi.useRealTimers();
        resetLegacyTooltipProperties();
    });

    /** Texts of tooltips that are on screen and not fading out. */
    const visibleTooltipTexts = () => getTooltips().map((tooltip) => tooltip.textContent ?? '');
    const hasTooltipText = (text: string) => getTooltips().some((tooltip) => tooltip.textContent?.includes(text));
    /** Escape hides at once, where an unhover alone waits out the grid's real 100 ms leave grace. */
    const dismissTooltip = async (source: HTMLElement) => {
        await userEvent.keyboard('{Escape}');
        expect(getTooltips()).toEqual([]);
        await userEvent.unhover(source);
    };

    test('shows tooltip when configured', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', tooltip: 'Base tooltip' }],
            rowData: [{ A: 'value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-base', gridOptions);
        await new GridColumns(api, `shows tooltip when configured setup`).checkColumns(`
            CENTER
            └── A width:200
        `);
        await new GridRows(api, `shows tooltip when configured setup`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 A:"value"
        `);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Base tooltip');
        await new GridRows(api, `shows tooltip when configured final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 A:"value"
        `);
    });

    test('AG-17120 tooltipField cell tooltip reflects the pending value during a batch edit', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', editable: true, tooltipField: 'A' }],
            rowData: [{ A: 'value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-batch-edit-field', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

        // before any edit, the tooltip reflects the original cell value
        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('value');

        await dismissTooltip(cell);

        api.startBatchEdit();
        await asyncSetTimeout(1);

        await userEvent.dblClick(cell);
        await asyncSetTimeout(1);
        await userEvent.keyboard('edited{Enter}');
        await asyncSetTimeout(1);

        // editor is closed, the edit stays pending in the batch
        expect(api.getCellEditorInstances()).toHaveLength(0);

        // tooltip is a display feature, so it surfaces the pending batch value like cell rendering and copy
        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('edited');

        await dismissTooltip(cell);

        api.commitBatchEdit();
        await asyncSetTimeout(1);

        // once committed, the tooltip reflects the saved value
        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('edited');
        await new GridRows(api, `AG-17120 tooltipField batch edit committed final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 A:"edited"
        `);
    });

    test('AG-17120 tooltipField pointing at another column reflects that column pending batch value', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', tooltipField: 'B' },
                { field: 'B', editable: true },
            ],
            rowData: [{ A: 'a-value', B: 'b-value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-batch-edit-foreign', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cellA = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));
        const cellB = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'B')));

        // A's tooltip reads field B, initially the committed value
        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('b-value');

        await dismissTooltip(cellA);

        api.startBatchEdit();
        await asyncSetTimeout(1);

        // edit column B, leaving a pending batch value on B
        await userEvent.dblClick(cellB);
        await asyncSetTimeout(1);
        await userEvent.keyboard('b-edited{Enter}');
        await asyncSetTimeout(1);
        expect(api.getCellEditorInstances()).toHaveLength(0);

        // hovering A surfaces B's pending value, matching how copy resolves foreign fields
        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('b-edited');

        await dismissTooltip(cellA);

        api.commitBatchEdit();
        await asyncSetTimeout(1);

        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('b-edited');
        await new GridRows(api, `AG-17120 tooltipField foreign column committed final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 A:"a-value" B:"b-edited"
        `);
    });

    test('AG-17120 tooltipField reads the data field, not a matching column value getter', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', tooltipField: 'B' },
                { field: 'B', valueGetter: (params) => `${params.data.B}-computed` },
            ],
            rowData: [{ A: 'a-value', B: 'b-value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-field-value-getter', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cellA = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

        // tooltipField is a data-field lookup: A's tooltip is data.B, never column B's computed value
        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('b-value');
        expect(hasTooltipText('computed')).toBe(false);
    });

    test('AG-17120 tooltipField reads the pending data value, not a matching column value getter', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', tooltipField: 'B' },
                { field: 'B', editable: true, valueGetter: (params) => `${params.data.B}-computed` },
            ],
            rowData: [{ A: 'a-value', B: 'b-value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-field-pending-value-getter', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cellA = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));
        const cellB = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'B')));

        // baseline: A's tooltip is data.B, never column B's computed value
        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('b-value');
        expect(hasTooltipText('computed')).toBe(false);

        await dismissTooltip(cellA);

        api.startBatchEdit();
        await asyncSetTimeout(1);

        // edit column B, leaving a pending batch value on B
        await userEvent.dblClick(cellB);
        await asyncSetTimeout(1);
        await userEvent.keyboard('b-edited{Enter}');
        await asyncSetTimeout(1);
        expect(api.getCellEditorInstances()).toHaveLength(0);

        // A's tooltip surfaces B's pending data value, not the valueGetter's computed output
        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('b-edited');
        expect(hasTooltipText('computed')).toBe(false);
    });

    test('legacy tooltipField preserves its fallback precedence', async () => {
        allowLegacyTooltipProperties();
        const api = await gridMgr.createGridAndWait('myGrid-tooltip-field-precedence', {
            columnDefs: [
                {
                    field: 'A',
                    tooltipField: '',
                    tooltipValueGetter: () => 'Empty field falls through',
                },
                {
                    field: 'B',
                    tooltipField: 'missing',
                    tooltipValueGetter: () => 'Getter must not win',
                },
            ],
            rowData: [{ A: 'a-value', B: 'b-value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const emptyFieldCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));
        const missingFieldCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'B')));

        await userEvent.hover(emptyFieldCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Empty field falls through');

        await dismissTooltip(emptyFieldCell);
        await userEvent.hover(missingFieldCell);
        await asyncSetTimeout(0);
        expect(getTooltips()).toHaveLength(0);
    });

    test('legacy tooltipField falls through to tooltipValueGetter while row data is loading', async () => {
        allowLegacyTooltipProperties();
        const api = gridMgr.createGrid('myGrid-tooltip-field-loading', {
            columnDefs: [
                {
                    field: 'A',
                    tooltipField: 'note',
                    tooltipValueGetter: () => 'Loading tooltip',
                },
            ],
            rowModelType: 'infinite',
            datasource: { getRows: () => {} },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const loadingCell = await waitFor(() => {
            const cell = gridDiv.querySelector<HTMLElement>('.ag-row[row-index="0"] .ag-cell[col-id="A"]');
            expect(cell).not.toBeNull();
            return cell!;
        });

        await userEvent.hover(loadingCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Loading tooltip');
    });

    test('AG-17120 tooltipValueGetter cell tooltip reflects the pending value during a batch edit', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', editable: true, tooltipValueGetter: (params) => `Tooltip: ${params.value}` }],
            rowData: [{ A: 'value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-batch-edit-getter', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

        // before any edit, the tooltip reflects the original cell value
        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip: value');

        await dismissTooltip(cell);

        api.startBatchEdit();
        await asyncSetTimeout(1);

        await userEvent.dblClick(cell);
        await asyncSetTimeout(1);
        await userEvent.keyboard('edited{Enter}');
        await asyncSetTimeout(1);

        // editor is closed, the edit stays pending in the batch
        expect(api.getCellEditorInstances()).toHaveLength(0);

        // params.value is the cell's own display value, which shows the pending batch value
        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip: edited');

        await dismissTooltip(cell);

        api.commitBatchEdit();
        await asyncSetTimeout(1);

        // once committed, the tooltip reflects the saved value
        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip: edited');
        await new GridRows(api, `AG-17120 tooltipValueGetter batch edit committed final state`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:0 A:"edited"
        `);
    });

    test('does not leak tooltips when a setTooltip cellRenderer is refreshed repeatedly', async () => {
        // a cellRenderer whose refresh() returns false is recreated on every refresh, so its init()
        // (and therefore setTooltip) runs again each time; the cell still shows one tooltip, with the latest text.
        class TooltipRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value ?? '');
                params.setTooltip(`Tip for ${params.value}`, () => true);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
            public destroy(): void {}
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', cellRenderer: TooltipRenderer }],
            rowData: [{ A: 'value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-setTooltip-leak', gridOptions);
        const gridDiv = getGridHTMLElement(api)!;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

        // each force refresh recreates the renderer and re-runs setTooltip via the refreshCell path
        for (let i = 0; i < 5; i++) {
            api.refreshCells({ force: true });
        }

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tip for value');

        await dismissTooltip(cell);
    });

    test('a formula error shows on hover and focus while a custom inline editor started before any hover is open', async () => {
        class PlainEditor implements ICellEditorComp {
            private readonly eInput = document.createElement('input');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eInput;
            }
            public getValue(): string {
                return this.eInput.value;
            }
        }
        const api = await gridMgr.createGridAndWait('myGrid-formula-custom-editor', {
            columnDefs: [{ field: 'A' }, { field: 'result', cellEditor: PlainEditor }],
            defaultColDef: { editable: true, allowFormula: true },
            rowData: [
                { id: 'r1', A: 1 },
                { id: 'r2', A: 2, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("r1"),COLUMN("A"),ROW("r2")))' },
            ],
            getRowId: (params) => params.data?.id,
            formulaFuncs: {
                ERRORIFONE: {
                    func: (params) => {
                        for (const value of Array.from(params.values)) {
                            if (Number(value) === 1) {
                                throw new Error("Error, discovered a '1' in params");
                            }
                        }
                        return 'SUCCESS';
                    },
                },
            },
            tooltipShowDelay: 0,
            tooltipTrigger: 'hoverOrFocus',
        });
        const resultCell = await waitFor(() => getByTestId(document.body, agTestIdFor.cell('r2', 'result')));
        api.startEditingCell({ rowIndex: 1, colKey: 'result' });
        const input = await waitFor(() => {
            const editorInput = resultCell.querySelector('input');
            expect(editorInput).not.toBeNull();
            return editorInput!;
        });
        input.blur();
        await waitForTooltips(0);

        resultCell.dispatchEvent(new MouseEvent('mouseenter'));
        await waitForTooltips(1);
        expect(getTooltips().map((tooltip) => tooltip.classList.contains('ag-cell-formula-tooltip'))).toEqual([true]);
        resultCell.dispatchEvent(new MouseEvent('mouseleave'));
        await waitForTooltips(0);

        input.focus();
        await waitForTooltips(1);
        expect(getTooltips().map((tooltip) => tooltip.classList.contains('ag-cell-formula-tooltip'))).toEqual([true]);
    });

    test('hover and focus pick the same of two sources on an editing cell, and focusing it while hovered keeps the tooltip up', async () => {
        class RejectingEditor implements ICellEditorComp {
            private readonly eInput = document.createElement('input');
            public init(): void {}
            public getGui(): HTMLElement {
                return this.eInput;
            }
            public getValue(): string {
                return this.eInput.value;
            }
            public getValidationErrors(): string[] {
                return ['Rejected'];
            }
        }
        const api = await gridMgr.createGridAndWait('myGrid-formula-editor-errors', {
            columnDefs: [
                { field: 'A', headerTooltip: 'Header tip' },
                { field: 'result', cellEditor: RejectingEditor },
            ],
            defaultColDef: { editable: true, allowFormula: true },
            rowData: [
                { id: 'r1', A: 1 },
                { id: 'r2', A: 2, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("r1"),COLUMN("A"),ROW("r2")))' },
            ],
            getRowId: (params) => params.data?.id,
            formulaFuncs: {
                ERRORIFONE: {
                    func: (params) => {
                        for (const value of Array.from(params.values)) {
                            if (Number(value) === 1) {
                                throw new Error("Error, discovered a '1' in params");
                            }
                        }
                        return 'SUCCESS';
                    },
                },
            },
            tooltipShowDelay: 0,
            tooltipTrigger: 'hoverOrFocus',
        });
        const resultCell = await waitFor(() => getByTestId(document.body, agTestIdFor.cell('r2', 'result')));
        api.startEditingCell({ rowIndex: 1, colKey: 'result' });
        const input = await waitFor(() => {
            const editorInput = resultCell.querySelector('input');
            expect(editorInput).not.toBeNull();
            return editorInput!;
        });
        expect(api.validateEdit()?.map((error) => error.messages)).toEqual([['Rejected']]);
        const shown = () =>
            getTooltips().map((tooltip) => ({
                formula: tooltip.classList.contains('ag-cell-formula-tooltip'),
                text: tooltip.textContent,
            }));

        input.blur();
        await waitForTooltips(0);
        input.focus();
        // Read in the order the sources were added: the cell's own error, then the editor's.
        const descriptions = (resultCell.getAttribute('aria-describedby') ?? '')
            .split(' ')
            .map((id) => document.getElementById(id)?.textContent);
        await waitForTooltips(1);
        const focused = shown();
        input.blur();
        await waitForTooltips(0);

        const tooltipEvents: string[] = [];
        api.addEventListener('tooltipShow', () => tooltipEvents.push('show'));
        api.addEventListener('tooltipHide', () => tooltipEvents.push('hide'));
        resultCell.dispatchEvent(new MouseEvent('mouseenter'));
        await waitForTooltips(1);
        const hovered = shown();

        // Focusing the hovered cell keeps the editor's tooltip up, never handing it to the cell's source and back.
        input.focus();
        await asyncSetTimeout(0);
        const hoveredAndFocused = shown();
        input.blur();
        resultCell.dispatchEvent(new MouseEvent('mouseleave'));
        await waitForTooltips(0);
        await waitFor(() => expect(tooltipEvents.at(-1)).toBe('hide'));
        expect({ focused, hovered, hoveredAndFocused, tooltipEvents }).toEqual({
            focused: [{ formula: false, text: 'Rejected' }],
            hovered: [{ formula: false, text: 'Rejected' }],
            hoveredAndFocused: [{ formula: false, text: 'Rejected' }],
            tooltipEvents: ['show', 'hide'],
        });
        expect(descriptions).toEqual([expect.stringContaining("discovered a '1'"), 'Rejected']);

        // A still pointer leaves a focused source's tooltip up, until it moves.
        getByTestId(document.body, agTestIdFor.headerCell('A')).focus();
        await waitFor(() => expect(shown()).toEqual([{ formula: false, text: 'Header tip' }]));
        resultCell.dispatchEvent(new MouseEvent('mouseenter'));
        await asyncSetTimeout(0);
        expect(shown()).toEqual([{ formula: false, text: 'Header tip' }]);
        resultCell.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 5, clientY: 5 }));
        await waitFor(() => expect(shown()).toEqual([{ formula: false, text: 'Rejected' }]));
    });

    test('does not duplicate after formula errors toggle during edits', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', editable: true },
                { field: 'result', tooltip: 'My cell tooltip' },
            ],
            defaultColDef: {
                editable: true,
                allowFormula: true,
            },
            rowNumbers: true,
            rowData: [
                { id: 'r1', A: 1 },
                { id: 'r2', A: 2, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("r1"),COLUMN("A"),ROW("r2")))' },
            ],
            getRowId: (params) => params.data?.id,
            formulaFuncs: {
                ERRORIFONE: {
                    func: (params) => {
                        for (const value of Array.from(params.values)) {
                            if (Number(value) === 1) {
                                throw new Error("Error, discovered a '1' in params");
                            }
                        }
                        return 'SUCCESS';
                    },
                },
            },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
            tooltipHideDelay: 200,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-dup', gridOptions);
        await new GridColumns(api, `does not duplicate after formula errors toggle during edits setup`).checkColumns(
            `
                LEFT
                └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
                CENTER
                ├── A width:200 editable
                └── result "Result" width:200 editable
            `
        );
        await new GridRows(api, `does not duplicate after formula errors toggle during edits setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" A:1
            └── LEAF id:r2 row-number:"2" A:2 result:"#ERROR!"
        `);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const resultCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r2', 'result')));
        await userEvent.hover(resultCell);
        await waitForTooltips(1);
        expect(getTooltips()[0].classList.contains('ag-cell-formula-tooltip')).toBe(true);

        await dismissTooltip(resultCell);

        api.getRowNode('r1')!.setDataValue('A', 2);
        await waitFor(() => expect(resultCell).toHaveTextContent('SUCCESS'));

        await userEvent.hover(resultCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('My cell tooltip');

        await dismissTooltip(resultCell);

        api.getRowNode('r1')!.setDataValue('A', 1);
        await waitFor(() => expect(resultCell).toHaveTextContent('#ERROR!'));

        await userEvent.hover(resultCell);
        await waitForTooltips(1);
        expect(getTooltips()[0].classList.contains('ag-cell-formula-tooltip')).toBe(true);
        await new GridRows(api, `does not duplicate after formula errors toggle during edits final state`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" A:1
            └── LEAF id:r2 row-number:"2" A:2 result:"#ERROR!"
        `);
    });

    test('keeps the formula error tooltip and custom component when tooltip is false', async () => {
        // formula and validation error tooltips are not gated by the column's own tooltip config, so a
        // colDef change must leave every cell with a tooltip feature, not just tooltip-enabled columns.
        class FormulaErrorTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');

            public init(params: ITooltipParams): void {
                this.eGui.classList.add('formula-error-tooltip');
                this.eGui.textContent = String(params.value);
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A' }, { field: 'result', tooltip: false, tooltipComponent: FormulaErrorTooltip }],
            defaultColDef: {
                editable: true,
                allowFormula: true,
            },
            rowData: [
                { id: 'r1', A: 1 },
                { id: 'r2', A: 2, result: '=ERRORIFONE(REF(COLUMN("A"),ROW("r1"),COLUMN("A"),ROW("r2")))' },
            ],
            getRowId: (params) => params.data.id,
            formulaFuncs: {
                ERRORIFONE: {
                    func: (params) => {
                        for (const value of Array.from(params.values)) {
                            if (Number(value) === 1) {
                                throw new Error("Error, discovered a '1' in params");
                            }
                        }
                        return 'SUCCESS';
                    },
                },
            },
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-formula-colDefChanged', gridOptions);
        await new GridRows(api, `formula error tooltip after colDef change setup`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" A:1
            └── LEAF id:r2 row-number:"2" A:2 result:"#ERROR!"
        `);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r2', 'result'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveClass('formula-error-tooltip');

        await dismissTooltip(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r2', 'result'))));

        api.setGridOption('columnDefs', [
            { field: 'A' },
            {
                field: 'result',
                headerName: 'Renamed',
                tooltip: false,
                tooltipComponent: FormulaErrorTooltip,
            },
        ]);
        await waitFor(() =>
            expect(getByTestId(gridDiv, agTestIdFor.headerCell('result'))).toHaveTextContent('Renamed')
        );
        await new GridColumns(api, `formula error tooltip after colDef change renamed`).checkColumns(`
            LEFT
            └── ag-Grid-RowNumbersColumn width:60 !resizable !sortable suppressMovable lockPosition:left
            CENTER
            ├── A width:200 editable
            └── result "Renamed" width:200 editable
        `);
        await new GridRows(api, `formula error tooltip after colDef change renamed`).check(`
            ROOT id:ROOT_NODE_ID
            ├── LEAF id:r1 row-number:"1" A:1
            └── LEAF id:r2 row-number:"2" A:2 result:"#ERROR!"
        `);

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r2', 'result'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveClass('formula-error-tooltip');
    });

    test('keeps the row validation error tooltip and custom component when tooltip is false', async () => {
        // row validation errors surface on every cell of the row, including one that is not editing and
        // has no tooltip config of its own — the second source that ignores column.isTooltipEnabled().
        class ValidationErrorTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');

            public init(params: ITooltipParams): void {
                this.eGui.classList.add('validation-error-tooltip');
                this.eGui.textContent = String(params.value);
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const position = vi.fn(() => 'top-start' as const);
        const interaction = vi.fn(() => false);
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', editable: true },
                { field: 'B', editable: false, tooltip: false, tooltipComponent: ValidationErrorTooltip },
            ],
            rowData: [{ id: 'r1', A: 'a1', B: 'b1' }],
            getRowId: (params) => String(params.data.id),
            editType: 'fullRow',
            getFullRowEditValidationErrors: ({ editorsState }) =>
                editorsState.some((state) => String(state.newValue).includes('bad')) ? ['Row is not allowed'] : [],
            tooltipPosition: position,
            tooltipInteraction: interaction,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-row-validation-colDefChanged', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.dblClick(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await asyncSetTimeout(1);
        await userEvent.keyboard('bad');
        await asyncSetTimeout(1);

        // B is not editable, so it is not editing and resolves the row's validation error
        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'B'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveClass('validation-error-tooltip');
        expect(getTooltips()[0]).toHaveTextContent('Row is not allowed');
        const expected = expect.objectContaining({
            location: 'cellEditor',
            column: api.getColumn('B'),
            value: 'Row is not allowed',
        });
        expect(position).toHaveBeenCalledWith(expected);
        expect(interaction).toHaveBeenCalledWith(expected);

        await dismissTooltip(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'B'))));

        api.setGridOption('columnDefs', [
            { field: 'A', editable: true },
            {
                field: 'B',
                editable: false,
                headerName: 'Renamed',
                tooltip: false,
                tooltipComponent: ValidationErrorTooltip,
            },
        ]);
        await waitFor(() => expect(getByTestId(gridDiv, agTestIdFor.headerCell('B'))).toHaveTextContent('Renamed'));

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'B'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveClass('validation-error-tooltip');
        expect(getTooltips()[0]).toHaveTextContent('Row is not allowed');
    });

    test("a row validation error shows on a cell whose renderer's tooltip predicate declines its own text", async () => {
        const declines = vi.fn(() => false);
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', editable: true },
                {
                    field: 'B',
                    editable: false,
                    cellRenderer: (params: ICellRendererParams) => {
                        params.setTooltip('Renderer text', declines);
                        return String(params.value);
                    },
                },
            ],
            rowData: [{ id: 'r1', A: 'a1', B: 'b1' }],
            getRowId: (params) => String(params.data.id),
            editType: 'fullRow',
            getFullRowEditValidationErrors: (params) =>
                params.editorsState.some((state) => String(state.newValue).includes('bad'))
                    ? ['Row is not allowed']
                    : [],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-row-validation-renderer-predicate', gridOptions);
        const gridDiv = getGridHTMLElement(api)!;
        const cellB = () => getByTestId(gridDiv, agTestIdFor.cell('r1', 'B'));

        await userEvent.hover(await waitFor(cellB));
        await waitFor(() => expect(declines).toHaveBeenCalled());
        expect(getTooltips().map((element) => element.textContent)).toEqual([]);
        await userEvent.unhover(cellB());

        await userEvent.dblClick(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await asyncSetTimeout(1);
        await userEvent.keyboard('bad');
        await asyncSetTimeout(1);

        await userEvent.hover(cellB());
        await waitForTooltips(1);
        expect(getTooltips().map((element) => element.textContent)).toEqual(['Row is not allowed']);
    });

    test('uses a non-terminal locale separator between row validation tooltip errors', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', editable: true },
                { field: 'B', editable: false },
            ],
            rowData: [{ id: 'r1', A: 'a1', B: 'b1' }],
            getRowId: (params) => String(params.data.id),
            editType: 'fullRow',
            localeText: { tooltipValidationErrorSeparator: ' / ' },
            getFullRowEditValidationErrors: ({ editorsState }) =>
                editorsState.some((state) => String(state.newValue).includes('bad'))
                    ? ['First row error', 'Second row error']
                    : [],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-row-validation-separator', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.dblClick(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await asyncSetTimeout(1);
        await userEvent.keyboard('bad');
        await asyncSetTimeout(1);

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'B'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('First row error / Second row error');
    });

    test('with browser tooltips a text cell editor input has no title until a validation message shows', async () => {
        const api = await gridMgr.createGridAndWait('myGrid-tooltip-editor-input-title', {
            columnDefs: [
                {
                    field: 'A',
                    editable: true,
                    cellEditorParams: {
                        getValidationErrors: (params: IErrorValidationParams) =>
                            String(params.value).includes('bad') ? ['Rejected'] : null,
                    },
                },
            ],
            rowData: [{ id: 'r1', A: 'a1' }],
            getRowId: (params) => String(params.data.id),
            enableBrowserTooltips: true,
        });
        const gridDiv = getGridHTMLElement(api)!;

        api.startEditingCell({ rowIndex: 0, colKey: 'A' });
        const input = await waitFor(() => gridDiv.querySelector<HTMLInputElement>('.ag-cell-inline-editing input')!);
        expect(input).not.toHaveAttribute('title');

        await userEvent.type(input, 'bad');
        await waitFor(() => expect(input).toHaveAttribute('title', 'Rejected'));
    });

    test('with browser tooltips a label that previews only when truncated has an empty title until hovered', async () => {
        const api = await gridMgr.createGridAndWait('myGrid-tooltip-title-until-hovered', {
            columnDefs: [{ field: 'A' }, { field: 'B', tooltip: 'Fixed tip' }],
            rowData: [{ A: 'Displayed value', B: 'b1' }],
            tooltipShowMode: 'auto',
            enableBrowserTooltips: true,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cellA = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));
        const cellB = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'B')));
        vi.spyOn(cellA, 'clientWidth', 'get').mockReturnValue(100);
        vi.spyOn(cellA, 'scrollWidth', 'get').mockReturnValue(200);
        vi.spyOn(cellA, 'clientHeight', 'get').mockReturnValue(20);
        vi.spyOn(cellA, 'scrollHeight', 'get').mockReturnValue(20);

        // the empty title keeps an ancestor's title from showing over the label until it is hovered
        expect({ truncatable: cellA.getAttribute('title'), differing: cellB.getAttribute('title') }).toEqual({
            truncatable: '',
            differing: 'Fixed tip',
        });

        await userEvent.hover(cellA);
        await waitFor(() => expect(cellA.getAttribute('title')).toBe('Displayed value'));
    });

    test('does not leave an open colDef tooltip showing a stale value', async () => {
        // a showing tooltip renders the value it was created with, so a cell repaint that changes the
        // value has to take the tooltip down rather than leave the old text on screen.
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', tooltip: (params) => `Tip ${params.value}` }],
            rowData: [{ id: 'r1', A: 'a1' }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-stale-open', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(hasTooltipText('Tip a1')).toBe(true);

        // the value changes while the tooltip is still open
        api.getRowNode('r1')!.setDataValue('A', 'a2');
        await new GridRows(api, `open tooltip stale value`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 A:"a2"
        `);

        await waitFor(() => expect(visibleTooltipTexts()).not.toContain('Tip a1'));
    });

    test('takes down an open custom tooltip when its params change behind the same text', async () => {
        // a custom component renders data/node/valueFormatted, none of which the resolved text reflects.
        class DataTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement('div');
                this.eGui.classList.add('ag-tooltip-custom');
                this.eGui.textContent = `Data: ${params.data.A}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', tooltipComponent: DataTooltip, tooltip: 'constant' }],
            rowData: [{ id: 'r1', A: 'a1' }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-stale-params', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(visibleTooltipTexts()).toEqual(['Data: a1']);

        // the row data behind the component changes; the text the column resolves does not
        api.setGridOption('rowData', [{ id: 'r1', A: 'a2' }]);

        await waitFor(() => expect(visibleTooltipTexts()).not.toContain('Data: a1'));
    });

    test('never shows a tooltip whose source was cleared while the show delay was running', async () => {
        class TooltipRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                params.setTooltip('Renderer tip', () => true);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'A',
                    tooltip: false,
                    cellRendererSelector: (params) =>
                        params.data?.showDetail ? { component: TooltipRenderer } : undefined,
                },
            ],
            rowData: [{ id: 'r1', A: 'a1', showDetail: true }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 50,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-pending-cleared', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));
        vi.useFakeTimers();
        // the renderer and its tooltip go while the show is still waiting out its delay
        await userEvent.setup({ delay: null }).hover(cell);
        api.setGridOption('rowData', [{ id: 'r1', A: 'a2', showDetail: false }]);

        await vi.advanceTimersByTimeAsync(150);
        // Attached, not visible: a tooltip that showed and is fading would pass a visible-only check.
        expect(getAttachedTooltips()).toHaveLength(0);
    });

    test('never shows a tooltip whose predicate turned false while the show delay was running', async () => {
        class ReRegisteringRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                params.setTooltip('Same tooltip', () => !!params.data.showTip);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                this.eGui.textContent = String(params.value);
                params.setTooltip('Same tooltip', () => !!params.data.showTip);
                return true;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', cellRenderer: ReRegisteringRenderer }],
            rowData: [{ id: 'r1', A: 'a1', showTip: true }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 50,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-pending-predicate', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));
        vi.useFakeTimers();
        await userEvent.setup({ delay: null }).hover(cell);
        api.setGridOption('rowData', [{ id: 'r1', A: 'a2', showTip: false }]);

        await vi.advanceTimersByTimeAsync(150);
        // Attached, not visible: a tooltip that showed and is fading would pass a visible-only check.
        expect(getAttachedTooltips()).toHaveLength(0);
    });

    test('takes down an open tooltip when a renderer re-registers the same text behind a new predicate', async () => {
        // a renderer can re-register from refresh() without being torn down: same text, new predicate.
        class ReRegisteringRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                params.setTooltip('Same tooltip', () => !!params.data.showTip);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(params: ICellRendererParams): boolean {
                this.eGui.textContent = String(params.value);
                params.setTooltip('Same tooltip', () => !!params.data.showTip);
                return true;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', cellRenderer: ReRegisteringRenderer }],
            rowData: [{ id: 'r1', A: 'a1', showTip: true }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-reregister-same-text', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(visibleTooltipTexts()).toEqual(['Same tooltip']);

        // the renderer survives the update and re-registers the same text, now behind a false predicate
        api.setGridOption('rowData', [{ id: 'r1', A: 'a2', showTip: false }]);

        await waitFor(() => expect(visibleTooltipTexts()).toEqual([]));
    });

    test('takes down an open tooltip when a colDef change swaps the component behind the same text', async () => {
        // the shown component is a snapshot: identical text does not mean the same component or params.
        class TooltipA implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement('div');
                this.eGui.classList.add('ag-tooltip-custom');
                this.eGui.textContent = `A: ${params.value}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        class TooltipB implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement('div');
                this.eGui.classList.add('ag-tooltip-custom');
                this.eGui.textContent = `B: ${params.value}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', tooltipComponent: TooltipA, tooltip: 'same' }],
            rowData: [{ id: 'r1', A: 'a1' }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-comp-swap-same-text', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(visibleTooltipTexts()).toEqual(['A: same']);

        // the component changes while the tooltip is open, the text it resolves does not
        api.setGridOption('columnDefs', [{ field: 'A', tooltipComponent: TooltipB, tooltip: 'same' }]);

        await waitFor(() => expect(visibleTooltipTexts()).not.toContain('A: same'));
    });

    test('removes a custom tooltip that hides itself while it is being attached', async () => {
        let connections = 0;
        class SelfHidingTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement(CONNECT_PROBE_TAG);
                this.eGui.textContent = 'Hides on connect';
                this.eGui.addEventListener(CONNECTED, () => {
                    ++connections;
                    params.hideTooltipCallback!();
                });
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-hides-on-connect', {
            columnDefs: [{ field: 'A', tooltipComponent: SelfHidingTooltip, tooltip: 'text' }],
            rowData: [{ id: 'r1', A: 'a1' }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            // A focus shows it, so it comes down without a hover's fade-out.
            tooltipTrigger: 'focus',
        });

        (await waitFor(() => getByTestId(getGridHTMLElement(api)!, agTestIdFor.cell('r1', 'A')))).focus();
        await waitFor(() => expect(connections).toBe(1));

        await waitForTooltipsDestroyed();
    });

    test('takes down an open renderer tooltip when its renderer goes and the column resolves the same text', async () => {
        // the column fallback carries a different shouldDisplay, so an identical text must not stay up.
        class TooltipRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                params.setTooltip('Same tooltip', () => true);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'A',
                    tooltip: 'Same tooltip',
                    cellRendererSelector: (params) =>
                        params.data?.showDetail ? { component: TooltipRenderer } : undefined,
                },
            ],
            rowData: [{ id: 'r1', A: 'a1', showDetail: true }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-renderer-gone-same-text', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(visibleTooltipTexts()).toEqual(['Same tooltip']);

        // the renderer goes while the tooltip is open; the column resolves the same text
        api.setGridOption('rowData', [{ id: 'r1', A: 'a2', showDetail: false }]);

        await waitFor(() => expect(visibleTooltipTexts()).toEqual([]));
    });

    test('a colDef change swaps the custom tooltip component and its value', async () => {
        // the feature is no longer rebuilt on a colDef change, so the component and the params it
        // receives must be resolved per hover rather than captured when the feature was created.
        class TooltipA implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement('div');
                this.eGui.classList.add('ag-tooltip-custom');
                this.eGui.textContent = `A: ${params.value}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        class TooltipB implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement('div');
                this.eGui.classList.add('ag-tooltip-custom');
                this.eGui.textContent = `B: ${params.value}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'A', tooltipComponent: TooltipA, tooltip: 'first' }],
            rowData: [{ id: 'r1', A: 'a1' }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-custom-comp-colDefChanged', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('A: first');

        await dismissTooltip(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));

        api.setGridOption('columnDefs', [{ field: 'A', tooltipComponent: TooltipB, tooltip: 'second' }]);
        await asyncSetTimeout(0);

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A'))));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('B: second');
    });

    test.each([
        { answer: undefined, shown: ['Same'] },
        { answer: false, shown: [] },
    ])('a setTooltip display callback answering $answer replaces the show mode', async ({ answer, shown }) => {
        class Renderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams): void {
                this.eGui.textContent = params.value;
                // JavaScript applications can answer nothing.
                params.setTooltip(params.value, () => answer!);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }
        const api = await gridMgr.createGridAndWait('myGrid-tooltip-display-callback', {
            columnDefs: [{ field: 'A', cellRenderer: Renderer }],
            rowData: [{ A: 'Same' }],
            tooltipShowMode: 'auto',
            tooltipShowDelay: 0,
        });
        vi.useFakeTimers();
        getGridElement(api)!.querySelector('.ag-cell')!.dispatchEvent(new MouseEvent('mouseenter'));
        await vi.advanceTimersByTimeAsync(0);
        expect(getTooltips().map((tooltip) => tooltip.textContent)).toEqual(shown);
    });

    test('AG-17663 destroys cell renderer tooltip when the selector swaps to no renderer', async () => {
        class TooltipRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                params.setTooltip('Cell renderer tooltip', () => true);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'A',
                    valueGetter: (params) => (params.data?.showDetail ? 'detail' : 'plain'),
                    tooltip: 'ColDef tooltip',
                    cellRendererSelector: (params) =>
                        params.data?.showDetail ? { component: TooltipRenderer } : undefined,
                },
            ],
            rowData: [{ id: 'r1', showDetail: true }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-renderer-to-none', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(hasTooltipText('Cell renderer tooltip')).toBe(true);

        await dismissTooltip(cell);

        api.setGridOption('rowData', [{ id: 'r1', showDetail: false }]);
        await waitFor(() => expect(cell).toHaveTextContent('plain'));

        await userEvent.hover(cell);
        await waitFor(() => expect(hasTooltipText('ColDef tooltip')).toBe(true));

        expect(hasTooltipText('Cell renderer tooltip')).toBe(false);
        expect(getTooltips().length).toBeLessThanOrEqual(1);
        expect(getTooltips()[0]).toHaveTextContent('ColDef tooltip');
    });

    test('keeps the colDef tooltip current when a renderer that never set one is recreated', async () => {
        // refresh() returning false recreates the renderer on every update, tearing the old one down —
        // the teardown path that reverts a renderer-registered tooltip must leave colDef tooltips alone.
        class PlainRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'A', cellRenderer: PlainRenderer, tooltip: (params) => `Tip ${params.value}` },
                { field: 'B', tooltip: (params) => `Tip ${params.value}` },
            ],
            rowData: [{ id: 'r1', A: 'a1', B: 'b1' }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-renderer-without-setTooltip', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cellA = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));
        const cellB = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'B')));

        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(hasTooltipText('Tip a1')).toBe(true);

        await dismissTooltip(cellA);

        api.setGridOption('rowData', [{ id: 'r1', A: 'a2', B: 'b2' }]);
        await waitFor(() => expect(cellA).toHaveTextContent('a2'));
        await new GridRows(api, `colDef tooltip survives renderer recreation`).check(`
            ROOT id:ROOT_NODE_ID
            └── LEAF id:r1 A:"a2" B:"b2"
        `);

        // the recreated renderer set no tooltip, so the colDef tooltip must show the updated value
        await userEvent.hover(cellA);
        await waitForTooltips(1);
        expect(hasTooltipText('Tip a2')).toBe(true);

        await dismissTooltip(cellA);

        // a plain cell with no renderer at all takes the same teardown path
        await userEvent.hover(cellB);
        await waitForTooltips(1);
        expect(hasTooltipText('Tip b2')).toBe(true);
    });

    test('clears a renderer tooltip when the same renderer class is recreated without registering one', async () => {
        class ConditionalTooltipRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;

            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                if (params.data.showTooltip) {
                    params.setTooltip('Renderer tooltip', () => true);
                }
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public refresh(): boolean {
                return false;
            }
        }

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-same-renderer-recreated', {
            columnDefs: [
                {
                    field: 'A',
                    tooltip: 'Column tooltip',
                    cellRenderer: ConditionalTooltipRenderer,
                },
            ],
            rowData: [{ id: 'r1', A: 'a1', showTooltip: true }],
            getRowId: ({ data }) => data.id,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Renderer tooltip');

        await dismissTooltip(cell);
        api.setGridOption('rowData', [{ id: 'r1', A: 'a2', showTooltip: false }]);
        await waitFor(() => expect(cell).toHaveTextContent('a2'));

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Column tooltip');
        expect(hasTooltipText('Renderer tooltip')).toBe(false);
    });

    test('AG-17663 destroys cell renderer tooltip when cellRendererSelector swaps the renderer', async () => {
        class TooltipRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
                params.setTooltip('Cell renderer tooltip', () => true);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }

        class PlainRenderer implements ICellRendererComp {
            private eGui!: HTMLElement;
            public init(params: ICellRendererParams): void {
                this.eGui = document.createElement('span');
                this.eGui.textContent = String(params.value);
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
            public refresh(): boolean {
                return false;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'A',
                    valueGetter: (params) => (params.data?.showDetail ? 'detail' : 'plain'),
                    tooltip: 'ColDef tooltip',
                    cellRendererSelector: (params) =>
                        params.data?.showDetail ? { component: TooltipRenderer } : { component: PlainRenderer },
                },
            ],
            rowData: [{ id: 'r1', showDetail: true }],
            getRowId: (params) => String(params.data.id),
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-renderer-swap', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'A')));

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(hasTooltipText('Cell renderer tooltip')).toBe(true);

        await dismissTooltip(cell);

        for (let i = 0; i < 5; i++) {
            const showDetail = i % 2 === 1;
            api.setGridOption('rowData', [{ id: 'r1', showDetail }]);
            await waitFor(() => expect(cell).toHaveTextContent(showDetail ? 'detail' : 'plain'));
        }
        // final state: plain renderer (no setTooltip), so only the ColDef tooltip should remain
        api.setGridOption('rowData', [{ id: 'r1', showDetail: false }]);
        await waitFor(() => expect(cell).toHaveTextContent('plain'));

        await userEvent.hover(cell);
        await waitForTooltips(1);

        expect(hasTooltipText('Cell renderer tooltip')).toBe(false);
        expect(getTooltips()[0]).toHaveTextContent('ColDef tooltip');
    });

    test('full-width renderer kept on refresh can still set tooltips through its initial params', async () => {
        class FullWidthTooltipRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('div');
            private params!: ICellRendererParams;

            public init(params: ICellRendererParams): void {
                this.params = params;
                this.render(params);
                params.setTooltip(`Renderer: ${params.data?.value}`);
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public refresh(params: ICellRendererParams): boolean {
                this.render(params);
                // deliberately keeps its init-time params: setTooltip must still work for a kept instance
                this.params.setTooltip(`Renderer: ${params.data?.value}`);
                return true;
            }

            private render(params: ICellRendererParams): void {
                this.eGui.textContent = String(params.data?.value);
            }
        }

        const api = await gridMgr.createGridAndWait('myGrid-full-width-tooltip-kept', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ id: 'r1', value: 'before' }],
            getRowId: ({ data }) => data.id,
            isFullWidthRow: () => true,
            fullWidthCellRenderer: FullWidthTooltipRenderer,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const row = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('r1')));

        api.setGridOption('rowData', [{ id: 'r1', value: 'after' }]);
        await waitFor(() => expect(row).toHaveTextContent('after'));

        await userEvent.hover(row);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Renderer: after');
    });

    test('full-width renderer replaced by a redraw cannot set tooltips through its old params', async () => {
        let staleParams: ICellRendererParams | undefined;

        class FullWidthTooltipRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('div');

            public init(params: ICellRendererParams): void {
                this.eGui.textContent = String(params.data?.value);
                params.setTooltip(`Renderer: ${params.data?.value}`);
                staleParams ??= params;
            }

            public getGui(): HTMLElement {
                return this.eGui;
            }

            public refresh(): boolean {
                return false; // force the row (and this renderer) to be replaced
            }
        }

        const api = await gridMgr.createGridAndWait('myGrid-full-width-tooltip-replaced', {
            columnDefs: [{ field: 'value' }],
            rowData: [{ id: 'r1', value: 'before' }],
            getRowId: ({ data }) => data.id,
            isFullWidthRow: () => true,
            fullWidthCellRenderer: FullWidthTooltipRenderer,
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('r1')));

        api.setGridOption('rowData', [{ id: 'r1', value: 'after' }]);
        const row = await waitFor(() => {
            const current = getByTestId(gridDiv, agTestIdFor.rowNode('r1'));
            expect(current).toHaveTextContent('after');
            return current;
        });

        staleParams!.setTooltip('Stale renderer tooltip');

        await userEvent.hover(row);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Renderer: after');
        expect(hasTooltipText('Stale renderer tooltip')).toBe(false);
    });

    test('AG-17872 tooltipComponentSelector receives ITooltipParams and selects a component', async () => {
        // reading params.location — a field that exists only on ITooltipParams — is the compile-time
        // guard that the selector param is typed as ITooltipParams rather than cell params.
        const seenLocations: string[] = [];

        class CustomTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            public init(params: ITooltipParams): void {
                this.eGui = document.createElement('div');
                this.eGui.classList.add('ag-tooltip-custom');
                this.eGui.textContent = `Tooltip at ${params.location}`;
            }
            public getGui(): HTMLElement {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'A',
                    tooltip: 'value tooltip',
                    tooltipComponentSelector: (params) => {
                        seenLocations.push(params.location);
                        return { component: CustomTooltip };
                    },
                },
            ],
            rowData: [{ A: 'value' }],
            tooltipShowDelay: 0,
            tooltipSwitchShowDelay: 0,
        };

        const api = await gridMgr.createGridAndWait('myGrid-tooltip-selector-params', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

        await userEvent.hover(cell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip at cell');
        expect(seenLocations).toContain('cell');
    });

    describe('whenTruncated with cellRendererSelector', () => {
        beforeAll(() => {
            mockGridLayout.useRealOffsetDimensions = true;
        });
        afterAll(() => {
            mockGridLayout.useRealOffsetDimensions = false;
        });

        test('AG-17691 does not show whenTruncated tooltip for a non-truncated cell whose selector returns undefined', async () => {
            const gridOptions: GridOptions = {
                columnDefs: [
                    {
                        field: 'A',
                        width: 200,
                        tooltip: true,
                        cellRendererSelector: () => undefined,
                    },
                ],
                rowData: [{ A: 'AGE' }],
                tooltipShowMode: 'whenTruncated',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            };

            const api = await gridMgr.createGridAndWait('myGrid-tooltip-whenTruncated-notTruncated', gridOptions);
            const gridDiv = getGridElement(api)! as HTMLElement;
            const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

            vi.useFakeTimers();
            await userEvent.setup({ delay: null }).hover(cell);
            await vi.advanceTimersByTimeAsync(50);
            expect(getTooltips()).toHaveLength(0);
        });

        test('AG-17691 keeps showing whenTruncated tooltip for a column with a real cell renderer', async () => {
            class PlainRenderer implements ICellRendererComp {
                private eGui!: HTMLElement;
                public init(params: ICellRendererParams): void {
                    this.eGui = document.createElement('span');
                    this.eGui.textContent = String(params.value);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }

            const gridOptions: GridOptions = {
                columnDefs: [
                    {
                        field: 'A',
                        width: 200,
                        tooltip: 'Renderer tooltip',
                        cellRenderer: PlainRenderer,
                    },
                ],
                rowData: [{ A: 'AGE' }],
                tooltipShowMode: 'whenTruncated',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            };

            const api = await gridMgr.createGridAndWait('myGrid-tooltip-whenTruncated-realRenderer', gridOptions);
            const gridDiv = getGridElement(api)! as HTMLElement;
            const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

            await userEvent.hover(cell);
            await waitForTooltips(1);
            expect(getTooltips()[0]).toHaveTextContent('Renderer tooltip');
        });

        test('AG-17691 keeps showing whenTruncated tooltip for a renderer that registers one via setTooltip', async () => {
            class TooltipRenderer implements ICellRendererComp {
                private eGui!: HTMLElement;
                public init(params: ICellRendererParams): void {
                    this.eGui = document.createElement('span');
                    this.eGui.textContent = String(params.value);
                    params.setTooltip('Renderer set tooltip');
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }

            const gridOptions: GridOptions = {
                columnDefs: [{ field: 'A', width: 200, cellRenderer: TooltipRenderer }],
                rowData: [{ A: 'AGE' }],
                tooltipShowMode: 'whenTruncated',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            };

            const api = await gridMgr.createGridAndWait('myGrid-tooltip-whenTruncated-setTooltip', gridOptions);
            const gridDiv = getGridElement(api)! as HTMLElement;
            const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));

            await userEvent.hover(cell);
            await waitForTooltips(1);
            expect(getTooltips()[0]).toHaveTextContent('Renderer set tooltip');
        });

        test('AG-17691 gates per-cell when a selector returns a renderer for one row and undefined for another', async () => {
            class PlainRenderer implements ICellRendererComp {
                private eGui!: HTMLElement;
                public init(params: ICellRendererParams): void {
                    this.eGui = document.createElement('span');
                    this.eGui.textContent = String(params.value);
                    params.setTooltip('Selector tooltip', () => true);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(): boolean {
                    return false;
                }
            }

            const gridOptions: GridOptions = {
                columnDefs: [
                    {
                        field: 'A',
                        width: 200,
                        tooltip: true,
                        cellRendererSelector: (params): CellRendererSelectorResult | undefined =>
                            params.data.A === 'AGE' ? { component: PlainRenderer } : undefined,
                    },
                ],
                rowData: [{ A: 'AGE' }, { A: 'BEE' }],
                tooltipShowMode: 'whenTruncated',
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            };

            const api = await gridMgr.createGridAndWait('myGrid-tooltip-whenTruncated-mixedSelector', gridOptions);
            const gridDiv = getGridElement(api)! as HTMLElement;

            // The active renderer supplies its own tooltip predicate.
            const rendererCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('0', 'A')));
            await userEvent.hover(rendererCell);
            await waitForTooltips(1);
            expect(getTooltips()[0]).toHaveTextContent('Selector tooltip');

            await dismissTooltip(rendererCell);

            // Row where the selector returned undefined renders plain text: gated on overflow, and not truncated.
            const plainCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('1', 'A')));
            vi.useFakeTimers();
            await userEvent.setup({ delay: null }).hover(plainCell);
            await vi.advanceTimersByTimeAsync(50);
            expect(getTooltips()).toHaveLength(0);
        });
    });
    describe('interactive tooltips and the pointer', () => {
        const enter = (element: HTMLElement, clientX: number) =>
            element.dispatchEvent(new MouseEvent('mouseenter', { clientX, clientY: 10 }));
        const mouseDown = (element: HTMLElement) =>
            element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

        async function createCells(options: GridOptions) {
            const api = await gridMgr.createGridAndWait('myGrid-interactive-pointer', {
                columnDefs: [{ field: 'value', tooltip: (params) => `Tip ${params.value}` }],
                rowData: [{ value: 'First' }, { value: 'Second' }],
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
                ...options,
            });
            const cells = Array.from(getGridHTMLElement(api)!.querySelectorAll<HTMLElement>('.ag-cell'));
            vi.useFakeTimers();
            return cells;
        }

        test('a mousedown keeps a tooltip that tooltipInteraction makes interactive, pending or shown', async () => {
            const [first] = await createCells({ tooltipInteraction: () => true, tooltipShowDelay: 500 });
            enter(first, 10);
            await vi.advanceTimersByTimeAsync(100);
            mouseDown(first);
            await vi.advanceTimersByTimeAsync(400);
            expect(visibleTooltipTexts()).toEqual(['Tip First']);
            mouseDown(first);
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleTooltipTexts()).toEqual(['Tip First']);
        });

        test('a mousedown on a non-interactive source crossed on the way from an interactive tooltip cancels its tooltip', async () => {
            const [first, second] = await createCells({
                tooltipInteraction: (params) => params.value === 'First',
            });
            enter(first, 10);
            await vi.advanceTimersByTimeAsync(0);
            expect(getTooltips()[0]).toHaveClass('ag-tooltip-interactive');
            first.dispatchEvent(new MouseEvent('mouseleave'));
            enter(second, 50);
            mouseDown(second);
            await vi.advanceTimersByTimeAsync(500);
            expect(visibleTooltipTexts()).toEqual([]);
        });

        test.each(['mousedown', 'keydown'] as const)(
            'a %s hides a hovered tooltip even when the cell renderer stops its propagation',
            async (type) => {
                class StoppingRenderer implements ICellRendererComp {
                    private readonly eGui = document.createElement('button');
                    public init(params: ICellRendererParams): void {
                        this.eGui.textContent = String(params.value);
                        this.eGui.addEventListener(type, (event) => event.stopPropagation());
                    }
                    public getGui(): HTMLElement {
                        return this.eGui;
                    }
                    public refresh(): boolean {
                        return false;
                    }
                }
                const [first] = await createCells({
                    columnDefs: [
                        { field: 'value', tooltip: (params) => `Tip ${params.value}`, cellRenderer: StoppingRenderer },
                    ],
                });
                enter(first, 10);
                await vi.advanceTimersByTimeAsync(0);
                const shown = visibleTooltipTexts();
                const button = first.querySelector('button')!;
                button.dispatchEvent(
                    type === 'mousedown'
                        ? new MouseEvent(type, { bubbles: true })
                        : new KeyboardEvent(type, { key: 'a', bubbles: true })
                );
                await vi.advanceTimersByTimeAsync(500);
                expect({ shown, after: visibleTooltipTexts() }).toEqual({ shown: ['Tip First'], after: [] });
            }
        );

        test('a focus tooltip that replaced a hovered interactive tooltip hides on blur', async () => {
            const [first, second] = await createCells({ tooltipInteraction: true, tooltipTrigger: 'hoverOrFocus' });
            enter(first, 10);
            await vi.advanceTimersByTimeAsync(0);
            first.dispatchEvent(new MouseEvent('mouseleave'));
            getTooltips()[0].dispatchEvent(new MouseEvent('mouseenter'));
            second.focus();
            await vi.advanceTimersByTimeAsync(0);
            expect(visibleTooltipTexts()).toEqual(['Tip Second']);
            second.blur();
            await vi.advanceTimersByTimeAsync(500);
            expect(visibleTooltipTexts()).toEqual([]);
        });
    });
});

describe('Tooltips with TooltipCoreModule alone', () => {
    const gridMgr = new TestGridsManager({ includeDefaultModules: true, modules: [FormulaModule] });

    beforeAll(() => setupAgTestIds());
    beforeEach(() => enableDevValidations({ throwOn: ALL_SEVERITIES }));
    afterEach(() => gridMgr.reset());

    const hoverFormulaError = async (id: string, tooltipModule: Module) => {
        const api = await gridMgr.createGridAndWait(
            id,
            {
                columnDefs: [{ field: 'result', allowFormula: true }],
                rowData: [{ id: 'r1', result: '=1/0' }],
                getRowId: (params) => params.data.id,
                tooltipShowDelay: 0,
            },
            { modules: [tooltipModule] }
        );
        const gridDiv = getGridHTMLElement(api)!;
        const cell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.cell('r1', 'result')));
        await userEvent.hover(cell);
        await waitForTooltips(1);
        const tooltip = getTooltips()[0];
        const shown = { formula: tooltip.classList.contains('ag-cell-formula-tooltip'), text: tooltip.textContent };
        await userEvent.keyboard('{Escape}');
        return shown;
    };

    test("a formula cell's error shows as it does with TooltipModule", async () => {
        const withTooltipModule = await hoverFormulaError('formula-error-tooltip-module', TooltipModule);
        expect(withTooltipModule.formula).toBe(true);
        expect(withTooltipModule.text).not.toBe('');
        gridMgr.reset();

        expect(await hoverFormulaError('formula-error-core-module', _TooltipCoreModule)).toEqual(withTooltipModule);
    });
});

describe('Tooltips of a tooltipField and of the single group column', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [TooltipModule, RowGroupingModule, RenderApiModule],
    });

    beforeAll(() => setupAgTestIds());
    beforeEach(() => enableDevValidations({ throwOn: ALL_SEVERITIES }));
    afterEach(() => {
        gridMgr.reset();
        resetLegacyTooltipProperties();
    });

    const shownTexts = () => getTooltips().map((tooltip) => tooltip.textContent);

    test('a numeric tooltipField from plain JavaScript reads that index of an array row: on hover, as a browser title and on a group column leaf', async () => {
        allowLegacyTooltipProperties();
        // plain JavaScript hands a number where the types say string
        const tooltipFieldTwo = () => JSON.parse('{ "tooltipField": 2 }');
        const rowData = [['Australia', 'Alice', 'Tip Alice']];
        const options = { rowData, tooltipShowDelay: 0, tooltipSwitchShowDelay: 0 };

        const hoverApi = await gridMgr.createGridAndWait('numeric-tooltip-field-hover', {
            ...options,
            columnDefs: [{ colId: 'name', field: '1', ...tooltipFieldTwo() }],
        });
        await userEvent.hover(
            await waitFor(() => getByTestId(getGridHTMLElement(hoverApi)!, agTestIdFor.cell('0', 'name')))
        );
        await waitForTooltips(1);
        const hovered = shownTexts();
        gridMgr.reset();

        const titleApi = await gridMgr.createGridAndWait('numeric-tooltip-field-title', {
            ...options,
            enableBrowserTooltips: true,
            columnDefs: [{ colId: 'name', field: '1', ...tooltipFieldTwo() }],
        });
        const titled = await waitFor(() => getByTestId(getGridHTMLElement(titleApi)!, agTestIdFor.cell('0', 'name')));
        const title = titled.getAttribute('title');
        gridMgr.reset();

        const groupApi = await gridMgr.createGridAndWait('numeric-tooltip-field-group-leaf', {
            ...options,
            columnDefs: [{ colId: 'country', field: '0', rowGroup: true, hide: true }, { field: '1' }],
            autoGroupColumnDef: tooltipFieldTwo(),
            groupDefaultExpanded: -1,
        });
        await userEvent.hover(
            await waitFor(() => getByTestId(getGridHTMLElement(groupApi)!, agTestIdFor.autoGroupCell('0')))
        );
        await waitForTooltips(1);

        expect({ hovered, title, groupLeaf: shownTexts() }).toEqual({
            hovered: ['Tip Alice'],
            title: 'Tip Alice',
            groupLeaf: ['Tip Alice'],
        });
    });

    test.each([
        { form: 'its own column', grouped: false },
        { form: 'the grouped column the single group column shows', grouped: true },
    ])(
        'a shown cell tooltip closes when new columnDefs give $form new tooltipComponentParams with the same value',
        async (scenario) => {
            const grouped = scenario.grouped;
            class PrefixTooltip implements ITooltipComp {
                private readonly eGui = document.createElement('div');

                public init(params: ITooltipParams & { prefix: string }) {
                    this.eGui.textContent = `${params.prefix}:${params.value}`;
                }

                public getGui() {
                    return this.eGui;
                }
            }
            const columnDefs = (prefix: string): GridOptions['columnDefs'] => [
                {
                    field: 'country',
                    rowGroup: grouped,
                    hide: grouped,
                    tooltip: 'Country tip',
                    tooltipComponent: PrefixTooltip,
                    tooltipComponentParams: { prefix },
                },
                { field: 'athlete' },
            ];
            const api = await gridMgr.createGridAndWait('tooltip-component-params-redefined', {
                columnDefs: columnDefs('A'),
                rowData: [{ country: 'Australia', athlete: 'Alice' }],
                tooltipShowDelay: 0,
                tooltipSwitchShowDelay: 0,
            });
            const gridDiv = getGridHTMLElement(api)!;
            const cell = () =>
                getByTestId(
                    gridDiv,
                    grouped
                        ? agTestIdFor.autoGroupCell('row-group-country-Australia')
                        : agTestIdFor.cell('0', 'country')
                );

            await userEvent.hover(await waitFor(cell));
            await waitForTooltips(1);
            const shown = shownTexts();

            api.setGridOption('columnDefs', columnDefs('B'));
            // fails naming the tooltip still shown when it never closes
            await waitFor(() => expect(shownTexts()).toEqual([]), { timeout: 2000 });

            await userEvent.unhover(await waitFor(cell));
            await userEvent.hover(await waitFor(cell));
            await waitForTooltips(1);

            expect({ shown, hoveredAgain: shownTexts() }).toEqual({
                shown: ['A:Country tip'],
                hoveredAgain: ['B:Country tip'],
            });
        }
    );
});
