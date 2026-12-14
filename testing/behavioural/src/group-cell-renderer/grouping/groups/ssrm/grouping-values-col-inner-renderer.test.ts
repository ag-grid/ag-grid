import { TestGridsManager } from 'ag-test-utils';

import { CellStyleModule } from 'ag-grid-community';
import { RowGroupingModule, ServerSideRowModelModule } from 'ag-grid-enterprise';

import { getTestGenerator, withValues } from '../../../util';
import { rowModelGridOptions } from '../../grid-config';
import {
    getGridOptions_correctValue_colDefInnerRendererGroupCol,
    getTestConcerns_correctValue,
    groupCellSnapshotter,
} from '../../grouping-test-utils';

describe('ag-grid groupCellRenderer', () => {
    const gridsManager = new TestGridsManager({
        modules: [CellStyleModule, RowGroupingModule, ServerSideRowModelModule],
    });
    const createTests = getTestGenerator(gridsManager, groupCellSnapshotter);

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const gridOptions = rowModelGridOptions.ssrm;
    describe('with rowModelType=serverSide - correct values are displayed - with a colDef.innerRenderer on a row grouped column', () => {
        const concerns = getTestConcerns_correctValue(gridOptions);
        // Without a column valueFormatter; the cases with one are in the -col-value-formatter sibling.
        const [withoutFormatter] = concerns.find((concern) => concern.property === 'colDef[1].valueFormatter')!.values;
        createTests(
            withValues(concerns, 'colDef[1].valueFormatter', [withoutFormatter]),
            getGridOptions_correctValue_colDefInnerRendererGroupCol(gridOptions)
        );
    });
});
