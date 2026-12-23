import { TestGridsManager } from 'ag-test-utils';

import { ClientSideRowModelModule } from 'ag-grid-community';

describe('ag-grid overlay string templates', () => {
    const gridsManager = new TestGridsManager({ modules: [ClientSideRowModelModule] });
    const columnDefs = [{ field: 'athlete' }];

    afterEach(() => {
        gridsManager.reset();
    });

    test('overlayNoRowsTemplate renders the custom markup', () => {
        gridsManager.createGrid('myGrid', {
            columnDefs,
            rowData: [],
            overlayNoRowsTemplate: '<span class="custom-no-rows">Nothing <b>here</b></span>',
        });

        const overlay = document.querySelector('.ag-overlay-no-rows-wrapper .custom-no-rows');
        expect(overlay).not.toBeNull();
        expect(overlay!.innerHTML).toBe('Nothing <b>here</b>');
    });

    test('overlayLoadingTemplate renders the custom markup', () => {
        gridsManager.createGrid('myGrid', {
            columnDefs,
            loading: true,
            overlayLoadingTemplate: '<span class="custom-loading">Please <i>wait</i></span>',
        });

        const overlay = document.querySelector('.ag-overlay-loading-wrapper .custom-loading');
        expect(overlay).not.toBeNull();
        expect(overlay!.innerHTML).toBe('Please <i>wait</i>');
    });
});
