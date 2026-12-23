import { waitFor } from '@testing-library/dom';
import { TestGridsManager } from 'ag-test-utils';

import type { GetDetailRowDataParams, GridOptions, IDetailCellRendererParams } from 'ag-grid-community';
import { ClientSideRowModelModule } from 'ag-grid-community';
import { MasterDetailModule } from 'ag-grid-enterprise';

describe('ag-grid master detail string template', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule, MasterDetailModule],
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const template =
        '<div class="custom-detail"><div class="custom-detail-title">Records</div><div data-ref="eDetailGrid" class="custom-detail-grid"></div></div>';

    const gridOptions = (detailTemplate: IDetailCellRendererParams['template']): GridOptions => ({
        columnDefs: [{ field: 'k' }],
        masterDetail: true,
        isMasterOpenByDefault: () => true,
        rowData: [{ k: '1', records: [{ x: 'a' }] }],
        detailCellRendererParams: {
            template: detailTemplate,
            detailGridOptions: { columnDefs: [{ field: 'x' }] },
            getDetailRowData: (params: GetDetailRowDataParams) => {
                params.successCallback(params.data.records);
            },
        },
    });

    async function expectCustomDetail() {
        const detail = await waitFor(() => {
            const el = document.querySelector('.ag-full-width-row .custom-detail');
            expect(el).not.toBeNull();
            return el!;
        });
        expect(detail.querySelector('.custom-detail-title')!.textContent).toBe('Records');
        await waitFor(() =>
            expect(detail.querySelector('.custom-detail-grid .ag-root-wrapper .ag-cell')?.textContent).toBe('a')
        );
    }

    test('a string template renders the custom markup with the detail grid inside it', async () => {
        gridsManager.createGrid('myGrid', gridOptions(template));
        await expectCustomDetail();
    });

    test('a template function result renders the custom markup with the detail grid inside it', async () => {
        gridsManager.createGrid(
            'myGrid',
            gridOptions(() => template)
        );
        await expectCustomDetail();
    });
});
