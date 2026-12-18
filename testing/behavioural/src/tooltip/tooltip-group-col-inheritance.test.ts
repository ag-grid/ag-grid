import { getByTestId, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom/vitest';
import { userEvent } from '@testing-library/user-event';
import {
    ALL_SEVERITIES,
    GridColumns,
    GridRows,
    TestGridsManager,
    asyncSetTimeout,
    getGridHTMLElement,
    getVisibleTooltips as getTooltips,
    waitForTooltips,
} from 'ag-test-utils';

import {
    GROUP_AUTO_COLUMN_ID,
    RenderApiModule,
    TooltipModule,
    agTestIdFor,
    enableDevValidations,
    getGridElement,
    setupAgTestIds,
} from 'ag-grid-community';
import type {
    ColDef,
    GridApi,
    GridOptions,
    ICellRendererComp,
    ICellRendererParams,
    ITooltipComp,
    ITooltipParams,
    Module,
} from 'ag-grid-community';
import { RowGroupingModule, TreeDataModule } from 'ag-grid-enterprise';

import { allowLegacyTooltipProperties, resetLegacyTooltipProperties } from './legacyTooltipTestUtils';

describe('Tooltip inheritance in group columns', () => {
    const gridMgr = new TestGridsManager({
        includeDefaultModules: true,
        modules: [TooltipModule, RowGroupingModule, TreeDataModule, RenderApiModule] as Module[],
    });

    beforeAll(() => setupAgTestIds());
    beforeEach(() => enableDevValidations({ throwOn: ALL_SEVERITIES }));
    afterEach(() => {
        gridMgr.reset();
        resetLegacyTooltipProperties();
    });

    // 0 means 0 here. Every assertion
    // polls for the tooltip rather than sleeping past the delay.
    const TOOLTIP_SHOW_DELAY = 0;

    // TC2 – single column grouping: group cell inherits tooltipValueGetter from underlying colDef
    test('group cell inherits tooltipValueGetter when grouped (singleColumn)', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: (params) => `Tooltip: ${params.value}`,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-single', gridOptions);
        await new GridColumns(api, 'group cell inherits tooltipValueGetter (singleColumn) setup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'group cell inherits tooltipValueGetter (singleColumn) setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip: Australia');
        await new GridRows(api, 'group cell inherits tooltipValueGetter (singleColumn) final state').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    // TC2 – multiple column grouping: group cell inherits tooltipValueGetter from underlying colDef
    test('group cell inherits tooltipValueGetter when grouped (multipleColumns)', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: (params) => `Country: ${params.value}`,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'multipleColumns',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-multiple', gridOptions);
        await new GridColumns(api, 'group cell inherits tooltipValueGetter (multipleColumns) setup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-country "Country" width:200
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'group cell inherits tooltipValueGetter (multipleColumns) setup').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn-country:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const autoColId = `${GROUP_AUTO_COLUMN_ID}-country`;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.cell('row-group-country-Australia', autoColId))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Country: Australia');
        await new GridRows(api, 'group cell inherits tooltipValueGetter (multipleColumns) final state').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn-country:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    // TC2 – tooltipField is inherited (singleColumn)
    test('group cell inherits tooltipField from underlying colDef', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true, tooltipField: 'country' },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-field', gridOptions);
        await new GridColumns(api, 'group cell inherits tooltipField setup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'group cell inherits tooltipField setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Australia');
        await new GridRows(api, 'group cell inherits tooltipField final state').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    // TC4 – grouped header inherits headerTooltip from underlying colDef (multipleColumns)
    test('grouped header inherits headerTooltip from underlying colDef (multipleColumns)', async () => {
        const gridOptions: GridOptions = {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true, headerTooltip: 'Country header tooltip' },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'multipleColumns',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-header', gridOptions);
        await new GridColumns(api, 'grouped header inherits headerTooltip (multipleColumns) setup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn-country "Country" width:200
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'grouped header inherits headerTooltip (multipleColumns) setup').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn-country:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const autoColId = `${GROUP_AUTO_COLUMN_ID}-country`;
        const headerCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.headerCell(autoColId)));

        await userEvent.hover(headerCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Country header tooltip');
        await new GridRows(api, 'grouped header inherits headerTooltip (multipleColumns) final state').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn-country:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    // TC5 – leaf rows in the group column use autoGroupColumnDef tooltip settings
    test('leaf rows use autoGroupColumnDef tooltipValueGetter', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }],
            autoGroupColumnDef: {
                field: 'athlete',
                tooltipValueGetter: (params) => `Leaf: ${params.value}`,
            },
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-leaf', gridOptions);
        await new GridColumns(api, 'leaf rows use autoGroupColumnDef tooltipValueGetter setup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'leaf rows use autoGroupColumnDef tooltipValueGetter setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 ag-Grid-AutoColumn:"Alice" country:"Australia" athlete:"Alice"
        `);

        api.setRowNodeExpanded(api.getRowNode('row-group-country-Australia')!, true);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const leafCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.autoGroupCell('0')));

        await userEvent.hover(leafCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Leaf: Alice');
        await new GridRows(api, 'leaf rows use autoGroupColumnDef tooltipValueGetter final state').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF id:0 ag-Grid-AutoColumn:"Alice" country:"Australia" athlete:"Alice"
        `);
    });

    test('tree data group rows use autoGroupColumnDef tooltip', async () => {
        const gridOptions: GridOptions = {
            treeData: true,
            groupDefaultExpanded: -1,
            getDataPath: (data) => data.path,
            autoGroupColumnDef: { tooltip: (params) => `Tooltip: ${params.value}` },
            columnDefs: [{ field: 'size' }],
            rowData: [{ path: ['Desktop', 'proposal.xlsx'], size: 512 }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-tree-data-auto-col', gridOptions);
        await new GridRows(api, 'tree data auto col tooltip setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ Desktop filler id:row-group-0-Desktop ag-Grid-AutoColumn:"Desktop"
            · └── proposal.xlsx LEAF id:0 ag-Grid-AutoColumn:"proposal.xlsx" size:512
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() => getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-0-Desktop')));
        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip: Desktop');
    });

    // group rows always use underlying colDef tooltip even when autoGroupColumnDef also sets one
    test('group rows use underlying colDef tooltip, ignoring autoGroupColumnDef tooltipValueGetter', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: () => 'Inherited tooltip',
                },
                { field: 'athlete' },
            ],
            autoGroupColumnDef: {
                tooltipValueGetter: () => 'autoGroupColumnDef tooltip',
            },
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-override', gridOptions);
        await new GridColumns(api, 'group rows use underlying colDef tooltip setup').checkColumns(`
            CENTER
            ├── ag-Grid-AutoColumn "Group" width:200
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'group rows use underlying colDef tooltip setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Inherited tooltip');
        await new GridRows(api, 'group rows use underlying colDef tooltip final state').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    // tooltipComponentSelector is inherited by the auto group column (multipleColumns)
    test('group column inherits tooltipComponentSelector (multipleColumns)', async () => {
        class CustomTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            init(params: ITooltipParams) {
                this.eGui = document.createElement('div');
                this.eGui.className = 'ag-tooltip-custom custom-selector-tooltip';
                this.eGui.textContent = `selector:${params.value}`;
            }
            getGui() {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltip: (params) => params.value,
                    tooltipComponentSelector: () => ({ component: CustomTooltip }),
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'multipleColumns',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-selector-multiple', gridOptions);
        await new GridColumns(api, 'group column inherits tooltipComponentSelector (multipleColumns) setup')
            .checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn-country "Country" width:200
                └── athlete "Athlete" width:200
            `);
        await new GridRows(api, 'group column inherits tooltipComponentSelector (multipleColumns) setup').check(`
            ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn-country:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const autoColId = `${GROUP_AUTO_COLUMN_ID}-country`;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.cell('row-group-country-Australia', autoColId))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(document.querySelector('.custom-selector-tooltip')).not.toBeNull();
        expect(getTooltips()[0]).toHaveTextContent('selector:Australia');
        await new GridRows(api, 'group column inherits tooltipComponentSelector (multipleColumns) final state').check(
            `
                ROOT id:ROOT_NODE_ID ag-Grid-AutoColumn-country:null
                └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn-country:"Australia"
                · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
            `
        );
    });

    // tooltipComponentSelector on the source column is dispatched in singleColumn mode
    test('group cell uses tooltipComponentSelector from source column (singleColumn)', async () => {
        class CustomTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            init(params: ITooltipParams) {
                this.eGui = document.createElement('div');
                this.eGui.className = 'ag-tooltip-custom custom-selector-tooltip';
                this.eGui.textContent = `selector:${params.value}`;
            }
            getGui() {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltip: (params) => params.value,
                    tooltipComponentSelector: () => ({ component: CustomTooltip }),
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-selector-single', gridOptions);
        await new GridColumns(api, 'group cell uses tooltipComponentSelector from source column (singleColumn) setup')
            .checkColumns(`
                CENTER
                ├── ag-Grid-AutoColumn "Group" width:200
                └── athlete "Athlete" width:200
            `);
        await new GridRows(api, 'group cell uses tooltipComponentSelector from source column (singleColumn) setup')
            .check(`
                ROOT id:ROOT_NODE_ID
                └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
                · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
            `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(document.querySelector('.custom-selector-tooltip')).not.toBeNull();
        expect(getTooltips()[0]).toHaveTextContent('selector:Australia');
        await new GridRows(
            api,
            'group cell uses tooltipComponentSelector from source column (singleColumn) final state'
        ).check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia ag-Grid-AutoColumn:"Australia"
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    test('renderer tooltip keeps the source column component when tooltip is false (singleColumn)', async () => {
        class RuntimeTooltipRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');

            init(params: ICellRendererParams) {
                this.eGui.textContent = String(params.value);
                params.setTooltip('Renderer tooltip');
            }

            getGui() {
                return this.eGui;
            }

            refresh() {
                return false;
            }
        }

        class CustomTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');

            init(params: ITooltipParams) {
                this.eGui.className = 'runtime-group-tooltip';
                this.eGui.textContent = `custom:${params.value}`;
            }

            getGui() {
                return this.eGui;
            }
        }

        const api = await gridMgr.createGridAndWait('tooltip-group-runtime-single', {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltip: false,
                    tooltipComponent: CustomTooltip,
                },
                { field: 'athlete' },
            ],
            autoGroupColumnDef: { cellRenderer: RuntimeTooltipRenderer },
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(document.querySelector('.runtime-group-tooltip')).not.toBeNull();
        expect(getTooltips()[0]).toHaveTextContent('custom:Renderer tooltip');
    });

    test('full-width renderer tooltip keeps the source column component when tooltip is false (groupRows)', async () => {
        class RuntimeTooltipRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');

            init(params: ICellRendererParams) {
                this.eGui.textContent = String(params.value);
                params.setTooltip('Renderer tooltip');
            }

            getGui() {
                return this.eGui;
            }

            refresh() {
                return false;
            }
        }

        class CustomTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');

            init(params: ITooltipParams) {
                this.eGui.className = 'runtime-full-width-tooltip';
                this.eGui.textContent = `custom:${params.value}`;
            }

            getGui() {
                return this.eGui;
            }
        }

        let selectorParams: ITooltipParams | undefined;
        const columnDef = {
            field: 'country',
            rowGroup: true,
            hide: true,
            tooltip: false,
            tooltipComponentSelector: (params: ITooltipParams) => {
                selectorParams = params;
                return { component: CustomTooltip };
            },
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-runtime-full-width', {
            columnDefs: [columnDef, { field: 'athlete' }],
            groupDisplayType: 'groupRows',
            groupRowRenderer: RuntimeTooltipRenderer,
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia')));

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        expect(document.querySelector('.runtime-full-width-tooltip')).not.toBeNull();
        expect(getTooltips()[0]).toHaveTextContent('custom:Renderer tooltip');
        expect(selectorParams?.colDef).toMatchObject({ field: 'country' });
        expect(selectorParams?.column).toBe(api.getColumn('country'));
        expect(selectorParams?.node?.key).toBe('Australia');
        expect(selectorParams?.location).toBe('fullWidthRow');
    });

    test('a group row renderer that refreshes in place keeps the tooltip it set (groupRows)', async () => {
        class RefreshingTooltipRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');

            init(params: ICellRendererParams) {
                this.eGui.textContent = String(params.value);
                params.setTooltip('Renderer tooltip');
            }

            getGui() {
                return this.eGui;
            }

            refresh() {
                return true;
            }
        }

        const api = await gridMgr.createGridAndWait('tooltip-group-refreshing-full-width', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }],
            groupDisplayType: 'groupRows',
            groupRowRenderer: RefreshingTooltipRenderer,
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = () => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia'));
        await waitFor(groupRow);

        api.refreshCells({ rowNodes: [api.getRowNode('row-group-country-Australia')!] });
        await userEvent.hover(await waitFor(groupRow));
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Renderer tooltip');
    });

    test.each(['gains', 'changes'] as const)(
        'a group row renderer that refreshes in place shows the tooltip its column %s (groupRows)',
        async (change) => {
            allowLegacyTooltipProperties();
            class RefreshingRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');

                init(params: ICellRendererParams) {
                    this.eGui.textContent = String(params.value);
                }

                getGui() {
                    return this.eGui;
                }

                refresh() {
                    return true;
                }
            }

            const api = await gridMgr.createGridAndWait('tooltip-group-refreshing-col-tooltip', {
                columnDefs: [
                    {
                        field: 'country',
                        rowGroup: true,
                        hide: true,
                        tooltipValueGetter: change === 'changes' ? () => 'Old tooltip' : undefined,
                    },
                    { field: 'athlete' },
                ],
                groupDisplayType: 'groupRows',
                groupRowRenderer: RefreshingRenderer,
                rowData: [{ country: 'Australia', athlete: 'Alice' }],
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const gridDiv = getGridElement(api)! as HTMLElement;
            const groupRow = () => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia'));
            const eRendererGui = (await waitFor(groupRow)).querySelector('span');

            api.setGridOption('columnDefs', [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: (params) => `Tooltip: ${params.value}`,
                },
                { field: 'athlete' },
            ]);
            api.refreshCells({ rowNodes: [api.getRowNode('row-group-country-Australia')!], force: true });
            await userEvent.hover(await waitFor(groupRow));
            await waitForTooltips(1);
            expect(getTooltips()[0]).toHaveTextContent('Tooltip: Australia');
            expect(groupRow().querySelector('span')).toBe(eRendererGui);
        }
    );

    // TC3 – groupDisplayType: 'groupRows': full-width row inherits tooltipValueGetter from colDef
    test('full-width group row inherits tooltipValueGetter (groupRows)', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: (params) => `Tooltip: ${params.value}`,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-valuegetter', gridOptions);
        await new GridColumns(api, 'full-width group row inherits tooltipValueGetter (groupRows) setup').checkColumns(`
            CENTER
            └── athlete "Athlete" width:200
        `);
        await new GridRows(api, 'full-width group row inherits tooltipValueGetter (groupRows) setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia')));

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Tooltip: Australia');
        await new GridRows(api, 'full-width group row inherits tooltipValueGetter (groupRows) final state').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP collapsed id:row-group-country-Australia
            · └── LEAF hidden id:0 country:"Australia" athlete:"Alice"
        `);
    });

    // TC3 – groupDisplayType: 'groupRows': legacy precedence on group rows is tooltipValueGetter
    // first, tooltipField second — the inverse of the cell precedence
    test('full-width group row prefers tooltipValueGetter over tooltipField (groupRows)', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipField: 'country',
                    tooltipValueGetter: (params) => `Getter: ${params.value}`,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-getter-precedence', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia')));

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Getter: Australia');
    });

    // Single auto group column: the same legacy getter-first precedence applies to its dynamic tooltip
    test('auto group column group row prefers tooltipValueGetter over tooltipField', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipField: 'country',
                    tooltipValueGetter: (params) => `Getter: ${params.value}`,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-auto-col-getter-precedence', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupCell = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'))
        );

        await userEvent.hover(groupCell);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('Getter: Australia');
    });

    test.each(['groupRows', 'singleColumn'] as const)(
        'a group row with tooltip true shows its formatted group value (%s)',
        async (groupDisplayType) => {
            const gridOptions: GridOptions = {
                columnDefs: [
                    {
                        field: 'country',
                        rowGroup: true,
                        hide: true,
                        tooltip: true,
                        valueFormatter: (params) => `Country ${params.value}`,
                    },
                    { field: 'athlete' },
                ],
                rowData: [{ country: 'Australia', athlete: 'Alice' }],
                groupDisplayType,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            };

            const api = await gridMgr.createGridAndWait(
                'tooltip-group-true-formatted-' + groupDisplayType,
                gridOptions
            );
            const gridDiv = getGridHTMLElement(api)!;
            const testId =
                groupDisplayType === 'groupRows'
                    ? agTestIdFor.rowNode('row-group-country-Australia')
                    : agTestIdFor.autoGroupCell('row-group-country-Australia');
            await userEvent.hover(await waitFor(() => getByTestId(gridDiv, testId)));
            await waitForTooltips(1);
            expect(getTooltips().map((element) => element.textContent)).toEqual(['Country Australia']);
        }
    );

    // TC3 – groupDisplayType: 'groupRows': full-width row reads tooltipField from node.data,
    // not from the group display value — verified with tree data where the two differ
    test('full-width group row reads tooltipField from node.data, not display value (groupRows + tree data)', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            treeData: true,
            treeDataParentIdField: 'parentId',
            getRowId: (params) => params.data.id,
            // autoGroupColumnDef.tooltipField is 'description', distinct from the display field 'name'
            autoGroupColumnDef: {
                field: 'name',
                tooltipField: 'description',
            },
            columnDefs: [],
            rowData: [
                { id: 'au', parentId: null, name: 'Australia', description: 'Commonwealth of Australia' },
                { id: 'au-syd', parentId: 'au', name: 'Sydney', description: 'Harbour City' },
            ],
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-field', gridOptions);
        await new GridRows(api, 'full-width group row reads tooltipField from data setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ au GROUP collapsed id:au
            · └── au-syd LEAF hidden id:au-syd
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('au')));

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        // tooltip comes from data.description ('Commonwealth of Australia'), not from data.name ('Australia')
        expect(getTooltips()[0]).toHaveTextContent('Commonwealth of Australia');
        await new GridRows(api, 'full-width group row reads tooltipField from data final state').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ au GROUP collapsed id:au
            · └── au-syd LEAF hidden id:au-syd
        `);
    });

    // TC3 – groupDisplayType: 'groupRows' with regular row grouping: a group node carries no `node.data`,
    // so `tooltipField` must fall back to the group display value rather than producing no tooltip.
    test('full-width group row inherits tooltipField from underlying colDef (groupRows, regular grouping)', async () => {
        allowLegacyTooltipProperties();
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    tooltipField: 'country',
                },
                { field: 'bronze' },
            ],
            rowData: [
                { country: 'United States', bronze: 1 },
                { country: 'United States', bronze: 2 },
            ],
            groupDefaultExpanded: -1,
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-field-regular', gridOptions);
        await new GridRows(api, 'full-width group row inherits tooltipField (regular grouping) setup').check(`
            ROOT id:ROOT_NODE_ID
            └─┬ LEAF_GROUP id:"row-group-country-United States"
            · ├── LEAF id:0 country:"United States" bronze:1
            · └── LEAF id:1 country:"United States" bronze:2
        `);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-United States'))
        );

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        expect(getTooltips()[0]).toHaveTextContent('United States');
    });

    // P1 fix: tooltipValueGetter receives params.value from the owning group column, not the outer group
    test('full-width group row tooltipValueGetter receives value from the owning column (groupRows + multiple groups)', async () => {
        allowLegacyTooltipProperties();
        const countryTooltips: string[] = [];
        const yearTooltips: string[] = [];
        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: (params) => {
                        countryTooltips.push(String(params.value));
                        return `country:${params.value}`;
                    },
                },
                {
                    field: 'year',
                    rowGroup: true,
                    hide: true,
                    tooltipValueGetter: (params) => {
                        yearTooltips.push(String(params.value));
                        return `year:${params.value}`;
                    },
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', year: 2020, athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-multi-group', gridOptions);
        api.setRowNodeExpanded(api.getRowNode('row-group-country-Australia')!, true);

        const gridDiv = getGridElement(api)! as HTMLElement;
        const yearRow = await waitFor(() =>
            getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia-year-2020'))
        );

        await userEvent.hover(yearRow);
        await waitForTooltips(1);
        // The year group row must show the year value (2020), not the country value (Australia)
        expect(getTooltips()[0]).toHaveTextContent('year:2020');
    });

    // P2 fix: tooltipComponent alone receives the group display value, not undefined
    test('full-width group row passes group display value to tooltipComponent when no getter or field (groupRows)', async () => {
        let capturedValue: unknown = 'not-set';

        class CaptureTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            init(params: ITooltipParams) {
                capturedValue = params.value;
                this.eGui = document.createElement('div');
                this.eGui.className = 'ag-tooltip-custom capture-tooltip';
                this.eGui.textContent = `captured:${params.value}`;
            }
            getGui() {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    tooltipComponent: CaptureTooltip,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-component-only', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia')));

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        expect(document.querySelector('.capture-tooltip')).not.toBeNull();
        // params.value must be the group display value, not undefined
        expect(capturedValue).toBe('Australia');
    });

    // getAdditionalParams must expose the group column's formatted value to a custom tooltipComponent,
    // matching the formatter output (not the raw display value) as the standard cell tooltip path does.
    test('full-width group row passes formatted value to tooltipComponent params.valueFormatted (groupRows)', async () => {
        let capturedValueFormatted: unknown = 'not-set';

        class CaptureTooltip implements ITooltipComp {
            private eGui!: HTMLElement;
            init(params: ITooltipParams) {
                capturedValueFormatted = params.valueFormatted;
                this.eGui = document.createElement('div');
                this.eGui.className = 'ag-tooltip-custom capture-tooltip';
                this.eGui.textContent = `captured:${params.valueFormatted}`;
            }
            getGui() {
                return this.eGui;
            }
        }

        const gridOptions: GridOptions = {
            columnDefs: [
                {
                    field: 'country',
                    rowGroup: true,
                    hide: true,
                    valueFormatter: (params) => `formatted:${params.value}`,
                    tooltipComponent: CaptureTooltip,
                },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        };

        const api = await gridMgr.createGridAndWait('tooltip-group-rows-value-formatted', gridOptions);
        const gridDiv = getGridElement(api)! as HTMLElement;
        const groupRow = await waitFor(() => getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia')));

        await userEvent.hover(groupRow);
        await waitForTooltips(1);
        expect(document.querySelector('.capture-tooltip')).not.toBeNull();
        expect(capturedValueFormatted).toBe('formatted:Australia');
    });

    test('a full-width group row renderer tooltip passes the group formatted value to tooltipComponent, null when unformatted (groupRows)', async () => {
        const captureFor = async (valueFormatter: ColDef['valueFormatter']) => {
            let captured: { value: unknown; valueFormatted: unknown } | undefined;

            class SetTooltipRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('span');
                init(params: ICellRendererParams) {
                    this.eGui.textContent = String(params.value);
                    params.setTooltip('Renderer tooltip');
                }
                getGui() {
                    return this.eGui;
                }
                refresh() {
                    return false;
                }
            }

            class CaptureTooltip implements ITooltipComp {
                private readonly eGui = document.createElement('div');
                init(params: ITooltipParams) {
                    captured = { value: params.value, valueFormatted: params.valueFormatted };
                    this.eGui.className = 'ag-tooltip-custom capture-tooltip';
                    this.eGui.textContent = 'captured';
                }
                getGui() {
                    return this.eGui;
                }
            }

            const api = await gridMgr.createGridAndWait('tooltip-group-rows-renderer-formatted', {
                columnDefs: [
                    { field: 'country', rowGroup: true, hide: true, valueFormatter, tooltipComponent: CaptureTooltip },
                    { field: 'athlete' },
                ],
                rowData: [{ country: 'Australia', athlete: 'Alice' }],
                groupDisplayType: 'groupRows',
                groupRowRenderer: SetTooltipRenderer,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const gridDiv = getGridHTMLElement(api)!;
            const groupRow = await waitFor(() =>
                getByTestId(gridDiv, agTestIdFor.rowNode('row-group-country-Australia'))
            );

            await userEvent.hover(groupRow);
            await waitForTooltips(1);
            gridMgr.reset();
            return captured;
        };

        // as the group's display read gives it: the formatter's output, else null
        expect({
            unformatted: await captureFor(undefined),
            formatted: await captureFor((params) => `formatted:${params.value}`),
        }).toEqual({
            unformatted: { value: 'Renderer tooltip', valueFormatted: null },
            formatted: { value: 'Renderer tooltip', valueFormatted: 'formatted:Australia' },
        });
    });

    /** Hovers the full-width row `rowId`; reads its tooltips once `expected` shows, or after the 0 ms timer. */
    const hoverFullWidthRow = async (api: GridApi, rowId: string, expected: string[]) => {
        const row = await waitFor(() => getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode(rowId)));
        await userEvent.hover(row);
        const shownTexts = () => getTooltips().map((element) => element.textContent);
        if (expected.length) {
            await waitFor(() => expect(shownTexts()).toEqual(expected), { timeout: 2000 });
        } else {
            // a negative check: no positive signal follows a tooltip that never shows
            await asyncSetTimeout(0);
        }
        const shown = shownTexts();
        await userEvent.unhover(row);
        await waitFor(() => expect(getTooltips()).toEqual([]));
        return { row, shown };
    };

    test('a full-width group row follows new columnDefs on the same row: a tooltip added shows, tooltip false hides the truncated group label, lifting it shows the label again', async () => {
        const cases: [GridOptions['tooltipShowMode'], ColDef, string[], ColDef, string[]][] = [
            ['standard', {}, [], { tooltip: 'Y' }, ['Y']],
            ['auto', { tooltip: 'X' }, ['X'], { tooltip: false }, []],
            ['auto', {}, ['Australia'], { tooltip: false }, []],
            ['auto', { tooltip: false }, [], {}, ['Australia']],
        ];
        const results = [];
        for (const [tooltipShowMode, before, shownBefore, after, shownAfter] of cases) {
            const columnDefs = (country: ColDef): ColDef[] => [
                { field: 'country', rowGroup: true, hide: true, ...country },
                { field: 'athlete' },
            ];
            const api = await gridMgr.createGridAndWait('tooltip-group-rows-redefined', {
                columnDefs: columnDefs(before),
                rowData: [{ country: 'Australia', athlete: 'Alice' }],
                groupDisplayType: 'groupRows',
                tooltipShowMode,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const first = await hoverFullWidthRow(api, 'row-group-country-Australia', shownBefore);
            api.setGridOption('columnDefs', columnDefs(after));
            const second = await hoverFullWidthRow(api, 'row-group-country-Australia', shownAfter);
            results.push({ before: first.shown, after: second.shown, sameRow: first.row === second.row });
            gridMgr.reset();
        }

        // group rows inherit their column's tooltip, and tooltip: false turns a column's tooltips off
        expect(results).toEqual([
            { before: [], after: ['Y'], sameRow: true },
            { before: ['X'], after: [], sameRow: true },
            { before: ['Australia'], after: [], sameRow: true },
            { before: [], after: ['Australia'], sameRow: true },
        ]);
    });

    test('a full-width group row browser title follows new columnDefs on the same row', async () => {
        const columnDefs = (tooltip: string): ColDef[] => [
            { field: 'country', rowGroup: true, hide: true, tooltip },
            { field: 'athlete' },
        ];
        const api = await gridMgr.createGridAndWait('tooltip-group-rows-redefined-title', {
            columnDefs: columnDefs('X'),
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            enableBrowserTooltips: true,
        });
        const groupRow = () =>
            getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('row-group-country-Australia'));
        const before = await waitFor(groupRow);
        const titleBefore = before.getAttribute('title');
        api.setGridOption('columnDefs', columnDefs('Y'));

        expect({ titleBefore, titleAfter: groupRow().getAttribute('title'), sameRow: groupRow() === before }).toEqual({
            titleBefore: 'X',
            titleAfter: 'Y',
            sameRow: true,
        });
    });

    class GroupRowTooltipRenderer implements ICellRendererComp {
        private readonly eGui = document.createElement('span');
        init(params: ICellRendererParams) {
            this.eGui.textContent = String(params.value);
            params.setTooltip('R');
        }
        getGui() {
            return this.eGui;
        }
        refresh() {
            return false;
        }
    }

    test("a full-width group row renderer tooltip closes when new columnDefs drop its grouped column's tooltipComponent (groupRows)", async () => {
        class CompA implements ITooltipComp {
            private readonly eGui = document.createElement('div');
            init(params: ITooltipParams) {
                this.eGui.className = 'ag-tooltip-custom';
                this.eGui.textContent = `A:${params.value}`;
            }
            getGui() {
                return this.eGui;
            }
        }
        const api = await gridMgr.createGridAndWait('tooltip-group-rows-renderer-follow', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true, tooltip: 'X', tooltipComponent: CompA },
                { field: 'athlete' },
            ],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            groupRowRenderer: GroupRowTooltipRenderer,
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const groupRow = () =>
            getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('row-group-country-Australia'));
        const before = await waitFor(groupRow);
        const shownTexts = () => getTooltips().map((element) => element.textContent);

        await userEvent.hover(before);
        await waitFor(() => expect(shownTexts()).toEqual(['A:R']));

        api.setGridOption('columnDefs', [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }]);
        await waitFor(() => expect(shownTexts()).toEqual([]));
        expect(groupRow()).toBe(before);

        await userEvent.unhover(before);
        await userEvent.hover(before);
        await waitFor(() => expect(shownTexts()).toEqual(['R']));
    });

    test('a full-width group row renderer tooltip closes when its column definition changes, and shows again on the next hover after new columnDefs that give its column no tooltip (groupRows)', async () => {
        const columnDefs = (headerName: string): ColDef[] => [
            { field: 'country', rowGroup: true, hide: true, headerName },
            { field: 'athlete' },
        ];
        const api = await gridMgr.createGridAndWait('tooltip-group-rows-renderer-kept', {
            columnDefs: columnDefs('A'),
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            groupRowRenderer: GroupRowTooltipRenderer,
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const shownTexts = () => getTooltips().map((element) => element.textContent);

        // a definition change closes the open tooltip (component-tooltip/index.mdoc)
        const row = await waitFor(() =>
            getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('row-group-country-Australia'))
        );
        await userEvent.hover(row);
        await waitFor(() => expect(shownTexts()).toEqual(['R']), { timeout: 2000 });
        api.setGridOption('columnDefs', columnDefs('B'));
        await waitFor(() => expect(shownTexts()).toEqual([]), { timeout: 2000 });
        const afterOpenChange = {
            sameRow: getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('row-group-country-Australia')) === row,
        };
        await userEvent.unhover(row);

        const again = await hoverFullWidthRow(api, 'row-group-country-Australia', ['R']);
        api.setGridOption('columnDefs', columnDefs('C'));
        const afterUnhovered = await hoverFullWidthRow(api, 'row-group-country-Australia', ['R']);

        expect({
            afterOpenChange,
            again: { shown: again.shown, sameRow: again.row === row },
            afterUnhovered: { shown: afterUnhovered.shown, sameRow: afterUnhovered.row === row },
        }).toEqual({
            afterOpenChange: { sameRow: true },
            again: { shown: ['R'], sameRow: true },
            afterUnhovered: { shown: ['R'], sameRow: true },
        });
    });

    test('a tree data full-width group row follows a new autoGroupColumnDef: a tooltip added shows, tooltip false hides the truncated group label', async () => {
        const cases: [GridOptions['tooltipShowMode'], ColDef, string[], ColDef, string[]][] = [
            ['standard', {}, [], { tooltip: 'Y' }, ['Y']],
            ['auto', { tooltip: 'X' }, ['X'], { tooltip: false }, []],
        ];
        const results = [];
        for (const [tooltipShowMode, before, shownBefore, after, shownAfter] of cases) {
            const api = await gridMgr.createGridAndWait('tooltip-tree-group-rows-redefined', {
                treeData: true,
                treeDataParentIdField: 'parentId',
                getRowId: (params) => params.data.id,
                autoGroupColumnDef: { field: 'name', ...before },
                columnDefs: [],
                rowData: [
                    { id: 'au', parentId: null, name: 'Australia' },
                    { id: 'au-syd', parentId: 'au', name: 'Sydney' },
                ],
                groupDisplayType: 'groupRows',
                tooltipShowMode,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const first = await hoverFullWidthRow(api, 'au', shownBefore);
            api.setGridOption('autoGroupColumnDef', { field: 'name', ...after });
            const second = await hoverFullWidthRow(api, 'au', shownAfter);
            results.push({ before: first.shown, after: second.shown, sameRow: first.row === second.row });
            gridMgr.reset();
        }

        expect(results).toEqual([
            { before: [], after: ['Y'], sameRow: true },
            { before: ['X'], after: [], sameRow: true },
        ]);
    });

    test('redrawing a full-width row closes the tooltip its renderer shows', async () => {
        class FullWidthRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            init(params: ICellRendererParams) {
                this.eGui.textContent = String(params.data.name);
                params.setTooltip('Own tooltip');
            }
            getGui() {
                return this.eGui;
            }
            refresh() {
                return false;
            }
        }
        const api = await gridMgr.createGridAndWait('tooltip-full-width-redraw', {
            columnDefs: [{ field: 'name' }],
            rowData: [{ id: 'r1', name: 'Alice' }],
            getRowId: (params) => params.data.id,
            isFullWidthRow: () => true,
            fullWidthCellRenderer: FullWidthRenderer,
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const row = await waitFor(() => getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('r1')));
        await userEvent.hover(row);
        await waitForTooltips(1);
        expect(getTooltips().map((element) => element.textContent)).toEqual(['Own tooltip']);

        api.redrawRows({ rowNodes: [api.getRowNode('r1')!] });
        await waitForTooltips(0);
    });

    test('a full-width row that is not a group shows no autoGroupColumnDef tooltip, set at creation or later', async () => {
        class FullWidthRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            init(params: ICellRendererParams) {
                this.eGui.textContent = String(params.data.name);
                if (params.data.id === 'r2') {
                    params.setTooltip('Own tooltip');
                }
            }
            getGui() {
                return this.eGui;
            }
            refresh() {
                return false;
            }
        }
        const api = await gridMgr.createGridAndWait('tooltip-full-width-not-group', {
            columnDefs: [{ field: 'name' }],
            autoGroupColumnDef: { tooltip: 'Group tooltip' },
            rowData: [
                { id: 'r1', name: 'Alice' },
                { id: 'r2', name: 'Bob' },
            ],
            getRowId: (params) => params.data.id,
            isFullWidthRow: () => true,
            fullWidthCellRenderer: FullWidthRenderer,
            tooltipShowMode: 'auto',
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const first = await hoverFullWidthRow(api, 'r1', []);
        api.setGridOption('autoGroupColumnDef', { tooltip: 'New group tooltip' });
        const second = await hoverFullWidthRow(api, 'r1', []);
        // the control: a full-width row of the same grid shows the tooltip its renderer sets
        const control = await hoverFullWidthRow(api, 'r2', ['Own tooltip']);

        expect({
            before: first.shown,
            after: second.shown,
            sameRow: first.row === second.row,
            control: control.shown,
        }).toEqual({
            before: [],
            after: [],
            sameRow: true,
            control: ['Own tooltip'],
        });
    });

    test('a full-width renderer clearing its tooltip leaves a group row its grouped column tooltip, and no tooltip where that column has none or turns it off, or the row is not a group', async () => {
        let rendererParams: ICellRendererParams | undefined;
        class ClearingRenderer implements ICellRendererComp {
            private readonly eGui = document.createElement('span');
            public init(params: ICellRendererParams) {
                rendererParams = params;
                this.eGui.textContent = String(params.value ?? params.data?.name);
                params.setTooltip('R');
            }
            public getGui() {
                return this.eGui;
            }
            public refresh() {
                return false;
            }
        }
        const groupRows = (country: ColDef, tooltipShowMode: GridOptions['tooltipShowMode']): GridOptions => ({
            columnDefs: [{ field: 'country', rowGroup: true, hide: true, ...country }, { field: 'athlete' }],
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            groupDisplayType: 'groupRows',
            groupRowRenderer: ClearingRenderer,
            tooltipShowMode,
        });
        // the renderer's display check governs only its own text, so clearing the text drops it too
        const cases: [string, GridOptions, string, (() => boolean) | undefined][] = [
            ['column tooltip', groupRows({ tooltip: 'X' }, 'standard'), 'row-group-country-Australia', () => false],
            ['no column tooltip', groupRows({}, 'standard'), 'row-group-country-Australia', undefined],
            ['tooltip false', groupRows({ tooltip: false }, 'auto'), 'row-group-country-Australia', () => true],
            [
                'not a group',
                {
                    columnDefs: [{ field: 'name' }],
                    autoGroupColumnDef: { tooltip: 'Group tooltip' },
                    rowData: [{ id: 'r1', name: 'Alice' }],
                    getRowId: (params) => params.data.id,
                    isFullWidthRow: () => true,
                    fullWidthCellRenderer: ClearingRenderer,
                    tooltipShowMode: 'auto',
                },
                'r1',
                undefined,
            ],
        ];
        const results: { name: string; before: string[]; after: string[] }[] = [];
        for (const [name, options, rowId, shouldDisplay] of cases) {
            const api = await gridMgr.createGridAndWait('tooltip-full-width-renderer-clears', {
                ...options,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const before = await hoverFullWidthRow(api, rowId, ['R']);
            // `setTooltip` types its value as a string; JavaScript renderers clear it with undefined
            const clearTooltip: (value: string | undefined, shouldDisplayTooltip?: () => boolean) => void =
                rendererParams!.setTooltip;
            clearTooltip(undefined, shouldDisplay);
            const expectedAfter = name === 'column tooltip' ? ['X'] : [];
            const after = await hoverFullWidthRow(api, rowId, expectedAfter);
            results.push({ name, before: before.shown, after: after.shown });
            gridMgr.reset();
        }

        expect(results).toEqual([
            { name: 'column tooltip', before: ['R'], after: ['X'] },
            { name: 'no column tooltip', before: ['R'], after: [] },
            { name: 'tooltip false', before: ['R'], after: [] },
            { name: 'not a group', before: ['R'], after: [] },
        ]);
    });

    test('the single group column keeps its definition across a refresh, and its tooltip follows the grouped columns', async () => {
        const columnDefs = (): GridOptions['columnDefs'] => [
            { field: 'country', rowGroup: true, hide: true, tooltip: (params) => `Country ${params.value}` },
            { field: 'sport', hide: true },
            { field: 'athlete' },
        ];
        const api = await gridMgr.createGridAndWait('tooltip-group-single-stable', {
            columnDefs: columnDefs(),
            rowData: [{ country: 'Australia', sport: 'Swimming', athlete: 'Alice' }],
        });
        const autoCol = api.getColumn(GROUP_AUTO_COLUMN_ID)!;
        const colDef = autoCol.getColDef();
        const read = (step: string) => {
            const col = api.getColumn(GROUP_AUTO_COLUMN_ID)!;
            return { step, kept: col === autoCol && col.getColDef() === colDef, enabled: col.isTooltipEnabled() };
        };
        const states = [read('created')];
        api.setGridOption('columnDefs', columnDefs());
        states.push(read('redefined'));
        api.setRowGroupColumns(['sport']);
        states.push(read('by sport'));
        api.setRowGroupColumns(['country']);
        states.push(read('by country'));

        expect(states).toEqual([
            { step: 'created', kept: true, enabled: true },
            { step: 'redefined', kept: true, enabled: true },
            { step: 'by sport', kept: true, enabled: false },
            { step: 'by country', kept: true, enabled: true },
        ]);
    });

    test('tooltip false on autoGroupColumnDef turns its tooltipComponent off until the grouped column has a tooltip', async () => {
        class CustomTooltip implements ITooltipComp {
            private readonly eGui = document.createElement('div');

            init(params: ITooltipParams) {
                this.eGui.textContent = `custom:${params.value}`;
            }

            getGui() {
                return this.eGui;
            }
        }

        const api = await gridMgr.createGridAndWait('tooltip-group-false-component', {
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', hide: true, tooltip: (params) => `Sport ${params.value}` },
                { field: 'athlete' },
            ],
            autoGroupColumnDef: { tooltip: false, tooltipComponent: CustomTooltip },
            rowData: [{ country: 'Australia', sport: 'Swimming', athlete: 'Alice' }],
        });
        const read = (step: string) => ({ step, enabled: api.getColumn(GROUP_AUTO_COLUMN_ID)!.isTooltipEnabled() });
        const states = [read('by country')];
        api.setRowGroupColumns(['sport']);
        states.push(read('by sport'));

        expect(states).toEqual([
            { step: 'by country', enabled: false },
            { step: 'by sport', enabled: true },
        ]);
    });

    test('leaf rows of the single group column show the autoGroupColumnDef tooltipField of their own row', async () => {
        allowLegacyTooltipProperties();
        const api = await gridMgr.createGridAndWait('tooltip-group-leaf-field', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'athlete' }],
            autoGroupColumnDef: { tooltipField: 'athlete' },
            rowData: [
                { country: 'Australia', athlete: 'Alice' },
                { country: 'Australia', athlete: 'Bob' },
            ],
            groupDefaultExpanded: -1,
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const gridDiv = getGridHTMLElement(api)!;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.autoGroupCell('1'))));
        await waitForTooltips(1);
        expect(getTooltips().map((element) => element.textContent)).toEqual(['Bob']);
    });

    test('a tree data leaf reads a dotted autoGroupColumnDef tooltipField as one key with suppressFieldDotNotation', async () => {
        allowLegacyTooltipProperties();
        const api = await gridMgr.createGridAndWait('tooltip-tree-leaf-dotted-field', {
            treeData: true,
            groupDefaultExpanded: -1,
            getDataPath: (data) => data.path,
            suppressFieldDotNotation: true,
            autoGroupColumnDef: { tooltipField: 'info.name' },
            columnDefs: [{ field: 'size' }],
            rowData: [
                {
                    path: ['Desktop', 'proposal.xlsx'],
                    size: 512,
                    'info.name': 'Flat key',
                    info: { name: 'Nested path' },
                },
            ],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const gridDiv = getGridHTMLElement(api)!;

        await userEvent.hover(await waitFor(() => getByTestId(gridDiv, agTestIdFor.autoGroupCell('0'))));
        await waitForTooltips(1);
        expect(getTooltips().map((element) => element.textContent)).toEqual(['Flat key']);
    });

    test('a tree data full-width group row reads a dotted autoGroupColumnDef tooltipField as a path, and as one key with suppressFieldDotNotation', async () => {
        const shown: { suppressFieldDotNotation: boolean; texts: string[] }[] = [];
        for (const suppressFieldDotNotation of [false, true]) {
            const api = await gridMgr.createGridAndWait('tooltip-tree-group-rows-dotted-field', {
                treeData: true,
                treeDataParentIdField: 'parentId',
                getRowId: (params) => params.data.id,
                autoGroupColumnDef: { field: 'name', tooltipField: 'info.name' },
                columnDefs: [],
                rowData: [
                    { id: 'au', parentId: null, name: 'Australia', info: { name: 'Nested' }, 'info.name': 'Flat' },
                    { id: 'au-syd', parentId: 'au', name: 'Sydney' },
                ],
                groupDisplayType: 'groupRows',
                suppressFieldDotNotation,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const row = await waitFor(() => getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('au')));
            await userEvent.hover(row);
            await waitForTooltips(1);
            shown.push({
                suppressFieldDotNotation,
                texts: getTooltips().map((element) => element.textContent),
            });
            await userEvent.unhover(row);
            gridMgr.reset();
        }

        expect(shown).toEqual([
            { suppressFieldDotNotation: false, texts: ['Nested'] },
            { suppressFieldDotNotation: true, texts: ['Flat'] },
        ]);
    });

    test('a tree data full-width group row without autoGroupColumnDef previews its truncated label in auto mode, and shows nothing in standard mode', async () => {
        const shown: { tooltipShowMode: string; texts: string[] }[] = [];
        let label: string | null | undefined;
        for (const tooltipShowMode of ['auto', 'standard'] as const) {
            const api = await gridMgr.createGridAndWait('tooltip-tree-group-rows-no-auto-group-def', {
                treeData: true,
                treeDataParentIdField: 'parentId',
                getRowId: (params) => params.data.id,
                columnDefs: [{ field: 'name' }],
                rowData: [
                    { id: 'au', parentId: null, name: 'Australia' },
                    { id: 'au-syd', parentId: 'au', name: 'Sydney' },
                ],
                groupDisplayType: 'groupRows',
                tooltipShowMode,
                tooltipShowDelay: TOOLTIP_SHOW_DELAY,
                tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
            });
            const row = await waitFor(() => getByTestId(getGridHTMLElement(api)!, agTestIdFor.rowNode('au')));
            label = row.querySelector('.ag-group-value')?.textContent;
            const hovered = await hoverFullWidthRow(api, 'au', tooltipShowMode === 'auto' && label ? [label] : []);
            shown.push({ tooltipShowMode, texts: hovered.shown });
            gridMgr.reset();
        }

        // the preview is the label the row shows
        expect(label).toMatch(/\S/);
        expect(shown).toEqual([
            { tooltipShowMode: 'auto', texts: [label] },
            { tooltipShowMode: 'standard', texts: [] },
        ]);
    });

    test('a shown group cell tooltip closes when new columnDefs change its value, and the next hover shows the new value', async () => {
        const columnDefs = (prefix: string): GridOptions['columnDefs'] => [
            { field: 'country', rowGroup: true, hide: true, tooltip: (params) => `${prefix} ${params.value}` },
            { field: 'athlete' },
        ];
        const api = await gridMgr.createGridAndWait('tooltip-group-redefined-closes', {
            columnDefs: columnDefs('A'),
            rowData: [{ country: 'Australia', athlete: 'Alice' }],
            tooltipShowDelay: TOOLTIP_SHOW_DELAY,
            tooltipSwitchShowDelay: TOOLTIP_SHOW_DELAY,
        });
        const gridDiv = getGridHTMLElement(api)!;
        const groupCell = () => getByTestId(gridDiv, agTestIdFor.autoGroupCell('row-group-country-Australia'));
        const shownTexts = () => getTooltips().map((element) => element.textContent);

        await userEvent.hover(await waitFor(groupCell));
        await waitForTooltips(1);
        const shown = shownTexts();

        api.setGridOption('columnDefs', columnDefs('B'));
        // fails naming the tooltip still shown when it never closes
        await waitFor(() => expect(shownTexts()).toEqual([]), { timeout: 2000 });
        const afterUpdate = shownTexts();

        await userEvent.unhover(await waitFor(groupCell));
        await userEvent.hover(await waitFor(groupCell));
        await waitForTooltips(1);

        expect({ shown, afterUpdate, hoveredAgain: shownTexts() }).toEqual({
            shown: ['A Australia'],
            afterUpdate: [],
            hoveredAgain: ['B Australia'],
        });
    });
});
