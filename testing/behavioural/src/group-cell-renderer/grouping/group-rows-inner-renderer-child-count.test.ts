import { TestGridsManager, asyncSetTimeout, getRowHtmlElement } from 'ag-test-utils';

import type { GridApi, GridOptions, ICellRendererComp, ICellRendererParams } from 'ag-grid-community';
import {
    ClientSideRowModelApiModule,
    ExternalFilterModule,
    NumberFilterModule,
    PinnedRowModule,
} from 'ag-grid-community';
import { RowGroupingModule, TreeDataModule } from 'ag-grid-enterprise';

interface Row {
    id: string;
    country: string;
    sport?: string;
    amount?: number;
}

/** A custom inner renderer that shows the group's child count itself. */
const countInnerRenderer = (params: ICellRendererParams) => `${params.value} - ${params.node.allChildrenCount} items`;

const US = 'row-group-country-US';
const US_FOOTER = `rowGroupFooter_${US}`;

function groupValueText(api: GridApi<Row>, rowId: string, colId?: string): string | null {
    const row = getRowHtmlElement(api, rowId);
    const cell = colId ? row?.querySelector(`[col-id="${colId}"]`) : row;
    return cell?.querySelector('.ag-group-value')?.textContent ?? null;
}

describe('group cell: custom innerRenderer follows allChildrenCount', () => {
    const gridsManager = new TestGridsManager({
        modules: [
            ClientSideRowModelApiModule,
            ExternalFilterModule,
            NumberFilterModule,
            PinnedRowModule,
            RowGroupingModule,
            TreeDataModule,
        ],
    });

    beforeEach(() => gridsManager.reset());
    afterEach(() => gridsManager.reset());

    const createGrid = async (options: GridOptions<Row>): Promise<GridApi<Row>> => {
        const api = gridsManager.createGrid<Row>('grid', {
            columnDefs: [{ field: 'country', rowGroup: true, hide: true }, { field: 'id' }],
            getRowId: ({ data }) => data.id,
            rowData: [
                { id: '1', country: 'US' },
                { id: '2', country: 'US' },
            ],
            ...options,
        });
        await asyncSetTimeout(0);
        return api;
    };

    const addLeaf = async (api: GridApi<Row>, id: string) => {
        api.applyTransaction({ add: [{ id, country: 'US' }] });
        await asyncSetTimeout(0);
    };

    const removeLeaf = async (api: GridApi<Row>, id: string) => {
        api.applyTransaction({ remove: [{ id, country: 'US' }] });
        await asyncSetTimeout(0);
    };

    test.each([false, true])(
        'groupRows: adding and removing a leaf updates the inner renderer (suppressCount=%s)',
        async (suppressCount) => {
            const api = await createGrid({
                groupDisplayType: 'groupRows',
                groupRowRendererParams: { innerRenderer: countInnerRenderer, suppressCount },
            });
            expect(groupValueText(api, US)).toBe('US - 2 items');

            await addLeaf(api, '3');
            expect(groupValueText(api, US)).toBe('US - 3 items');

            await removeLeaf(api, '1');
            expect(groupValueText(api, US)).toBe('US - 2 items');
        }
    );

    test('auto group column: filtering updates the group row and its total row', async () => {
        let filterActive = false;
        const api = await createGrid({
            autoGroupColumnDef: { cellRendererParams: { innerRenderer: countInnerRenderer } },
            groupTotalRow: 'bottom',
            groupDefaultExpanded: -1,
            isExternalFilterPresent: () => filterActive,
            doesExternalFilterPass: ({ data }) => data?.id === '1',
        });
        expect(groupValueText(api, US)).toBe('US - 2 items');

        filterActive = true;
        api.onFilterChanged();
        await asyncSetTimeout(0);

        expect(groupValueText(api, US)).toBe('US - 1 items');
        expect(api.getRowNode(US_FOOTER)!.allChildrenCount).toBe(1);
        expect(groupValueText(api, US_FOOTER)).toBe('US - 1 items');
    });

    test('total rows: adding and removing a leaf updates the count and the inner renderer', async () => {
        const api = await createGrid({
            autoGroupColumnDef: { cellRendererParams: { innerRenderer: countInnerRenderer } },
            groupTotalRow: 'bottom',
            grandTotalRow: 'pinnedBottom',
            groupDefaultExpanded: -1,
        });
        const totals = () =>
            [api.getRowNode(US_FOOTER)!, api.getPinnedBottomRow(0)!].map((node) => [
                node.allChildrenCount,
                groupValueText(api, node.id!),
            ]);
        const expected = (count: number) => [
            [count, `US - ${count} items`],
            [count, `null - ${count} items`],
        ];
        expect(totals()).toEqual(expected(2));

        await addLeaf(api, '3');
        expect(totals()).toEqual(expected(3));

        await removeLeaf(api, '1');
        expect(totals()).toEqual(expected(2));
    });

    test('tree data: adding a child updates the group row and its total row', async () => {
        const api = await createGrid({
            columnDefs: [{ field: 'id' }],
            treeData: true,
            getDataPath: ({ country, id }) => [country, id],
            autoGroupColumnDef: { cellRendererParams: { innerRenderer: countInnerRenderer } },
            groupTotalRow: 'bottom',
            groupDefaultExpanded: -1,
        });
        const groupId = api.getDisplayedRowAtIndex(0)!.id!;
        const texts = () => [groupId, `rowGroupFooter_${groupId}`].map((id) => groupValueText(api, id));
        expect(texts()).toEqual(['US - 2 items', 'US - 2 items']);

        await addLeaf(api, '3');
        expect(texts()).toEqual(['US - 3 items', 'US - 3 items']);
    });

    test('showOpenedGroup: a cell showing its parent group follows the count of its own row', async () => {
        const rowData: Row[] = [
            { id: '1', country: 'US', sport: 'Golf' },
            { id: '2', country: 'US', sport: 'Golf' },
            { id: '3', country: 'US', sport: 'Rowing' },
        ];
        const api = await createGrid({
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'sport', rowGroup: true, hide: true },
                { field: 'id' },
            ],
            groupDisplayType: 'multipleColumns',
            autoGroupColumnDef: { cellRendererParams: { innerRenderer: countInnerRenderer } },
            showOpenedGroup: true,
            groupDefaultExpanded: 1,
            rowData,
        });
        const golf = `${US}-sport-Golf`;
        const countryColId = 'ag-Grid-AutoColumn-country';
        expect(groupValueText(api, golf, countryColId)).toBe('US - 2 items');

        // moving a leaf within the country leaves the country's own count unchanged
        api.applyTransaction({ update: [{ id: '2', country: 'US', sport: 'Rowing' }] });
        await asyncSetTimeout(0);

        expect(api.getRowNode(US)!.allChildrenCount).toBe(3);
        expect(groupValueText(api, golf, countryColId)).toBe('US - 1 items');
    });

    test('groupHideOpenParents: a leaf cell showing its hidden parent follows the count of that parent', async () => {
        const api = await createGrid({
            groupDisplayType: 'multipleColumns',
            autoGroupColumnDef: {
                cellRendererParams: {
                    innerRenderer: ({ value, node }: ICellRendererParams) =>
                        `${value} - ${node.parent!.allChildrenCount} items`,
                },
            },
            groupHideOpenParents: true,
            groupDefaultExpanded: -1,
        });
        const text = () => groupValueText(api, '1', 'ag-Grid-AutoColumn-country');
        expect(text()).toBe('US - 2 items');

        await addLeaf(api, '3');
        expect(text()).toBe('US - 3 items');
    });

    test.each([
        { refreshResult: true, created: 1, destroyed: 0 },
        { refreshResult: undefined, created: 1, destroyed: 0 },
        { refreshResult: false, created: 3, destroyed: 2 },
    ])(
        'a class renderer whose refresh() returns $refreshResult is created $created time(s)',
        async ({ refreshResult, created, destroyed }) => {
            const calls = { created: 0, destroyed: 0 };
            class CountRenderer implements ICellRendererComp {
                private readonly eGui = document.createElement('b');
                public init(params: ICellRendererParams): void {
                    calls.created++;
                    this.eGui.textContent = countInnerRenderer(params);
                }
                public getGui(): HTMLElement {
                    return this.eGui;
                }
                public refresh(params: ICellRendererParams): boolean {
                    this.eGui.textContent = countInnerRenderer(params);
                    return refreshResult as boolean;
                }
                public destroy(): void {
                    calls.destroyed++;
                }
            }
            const api = await createGrid({
                groupDisplayType: 'groupRows',
                groupRowRendererParams: { innerRenderer: CountRenderer },
            });

            await addLeaf(api, '3');
            await addLeaf(api, '4');

            expect(groupValueText(api, US)).toBe('US - 4 items');
            expect(calls).toEqual({ created, destroyed });

            gridsManager.reset();
            expect(calls).toEqual({ created, destroyed: created });
        }
    );

    test('aggregate filtering: an update that leaves the count as it was does not re-render', async () => {
        const rendered: (number | null)[] = [];
        const api = await createGrid({
            columnDefs: [
                { field: 'country', rowGroup: true, hide: true },
                { field: 'amount', aggFunc: 'sum', filter: true },
            ],
            groupDisplayType: 'groupRows',
            groupAggFiltering: true,
            groupRowRendererParams: {
                innerRenderer: (params: ICellRendererParams) => {
                    rendered.push(params.node.allChildrenCount);
                    return countInnerRenderer(params);
                },
            },
            rowData: [
                { id: '1', country: 'US', amount: 10 },
                { id: '2', country: 'US', amount: 10 },
            ],
        });
        // only the group's total passes, not its leaves
        api.setFilterModel({ amount: { filterType: 'number', type: 'greaterThan', filter: 15 } });
        await asyncSetTimeout(0);
        rendered.length = 0;

        api.applyTransaction({ update: [{ id: '1', country: 'US', amount: 11 }] });
        await asyncSetTimeout(0);

        expect(rendered).toEqual([]);
        expect(groupValueText(api, US)).toBe('US - 2 items');
    });

    test('innerRendererSelector switches between plain text and a component as the count changes', async () => {
        const api = await createGrid({
            groupDisplayType: 'groupRows',
            groupRowRendererParams: {
                innerRendererSelector: ({ node }: ICellRendererParams) =>
                    node.allChildrenCount! > 2 ? { component: countInnerRenderer } : undefined,
            },
        });
        expect(groupValueText(api, US)).toBe('US');

        await addLeaf(api, '3');
        expect(groupValueText(api, US)).toBe('US - 3 items');

        await removeLeaf(api, '3');
        expect(groupValueText(api, US)).toBe('US');
    });
});
