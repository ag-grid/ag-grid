import { TestGridsManager, asyncSetTimeout, nextAnimationFrame } from 'ag-test-utils';

import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';
import { ClientSideRowModelModule, PinnedRowModule, TextFilterModule } from 'ag-grid-community';
import { AdvancedFilterModule } from 'ag-grid-enterprise';

const flat: ColDef[] = [{ field: 'a' }, { field: 'b' }];
const grouped: ColGroupDef[] = [{ headerName: 'G', children: [{ field: 'a' }, { field: 'b' }] }];
const rowData = [
    { id: '0', a: 'a0', b: 'b0' },
    { id: '1', a: 'a1', b: 'b1' },
];

const settle = async (): Promise<void> => {
    await nextAnimationFrame();
    await asyncSetTimeout(0);
};

const px = (value: string | undefined): number => parseFloat(value || '0');

/** Where the body starts below the header, as the pinned rows, the scrollbar and the rows place themselves. */
function bodyGeometry(api: GridApi) {
    const root = TestGridsManager.getHTMLElement(api)!;
    const header = root.querySelector<HTMLElement>('.ag-header')!;
    const advancedFilter = root.querySelector<HTMLElement>('.ag-advanced-filter-header');
    const rowTops = Array.from(root.querySelectorAll<HTMLElement>('.ag-row[row-id]'))
        .map((row) => `${row.getAttribute('row-id')}=${row.style.top || row.style.transform}`)
        .sort();
    return {
        headerBottom: px(header.style.height) + px(advancedFilter?.style.height),
        pinnedTopTop: px(root.querySelector<HTMLElement>('.ag-grid-pinned-top-rows-container')?.style.top),
        scrollbarStart: px(root.querySelector<HTMLElement>('.ag-body-vertical-scroll-start-spacer')?.style.height),
        rowTops,
    };
}

describe('the body follows the header height', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, PinnedRowModule, TextFilterModule, AdvancedFilterModule],
    });

    afterEach(() => gridsManager.reset());

    test('pinned rows and the scrollbar start below the header, and rows keep their tops, as header rows come and go', async () => {
        const api = gridsManager.createGrid('myGrid', {
            columnDefs: flat,
            rowData,
            pinnedTopRowData: [{ id: 't', a: 'top' }],
            getRowId: (params) => params.data.id,
        });
        await settle();
        const rowTops = bodyGeometry(api).rowTops;
        const expectBelowHeader = async () => {
            await settle();
            const geometry = bodyGeometry(api);
            expect(geometry.pinnedTopTop).toBe(geometry.headerBottom);
            expect(geometry.scrollbarStart).toBe(geometry.headerBottom);
            expect(geometry.rowTops).toEqual(rowTops);
            return geometry.headerBottom;
        };
        const flatHeight = await expectBelowHeader();

        api.setGridOption('columnDefs', grouped);
        const groupedHeight = await expectBelowHeader();
        expect(groupedHeight).toBeGreaterThan(flatHeight);

        api.setGridOption('defaultColDef', { filter: true, floatingFilter: true });
        expect(await expectBelowHeader()).toBeGreaterThan(groupedHeight);

        api.updateGridOptions({ columnDefs: flat, defaultColDef: { filter: true, floatingFilter: false } });
        expect(await expectBelowHeader()).toBe(flatHeight);

        api.setGridOption('headerHeight', 70);
        expect(await expectBelowHeader()).toBeGreaterThan(flatHeight);

        api.setGridOption('enableAdvancedFilter', true);
        const withAdvancedFilter = await expectBelowHeader();
        api.setGridOption('enableAdvancedFilter', false);
        expect(await expectBelowHeader()).toBeLessThan(withAdvancedFilter);
    });
});
