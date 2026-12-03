import { TestGridsManager } from 'ag-test-utils';

import { CellStyleModule } from 'ag-grid-community';
import { FindModule, RowGroupingModule } from 'ag-grid-enterprise';

import { getTestGenerator, withValues } from '../../../util';
import { rowModelGridOptions } from '../../grid-config';
import {
    findSnapshotter,
    getGridOptions_correctValue_innerRenderer,
    getTestConcerns_correctValue,
} from '../../grouping-test-utils';

describe('ag-grid find API', () => {
    const gridsManager = new TestGridsManager({ modules: [FindModule, RowGroupingModule, CellStyleModule] });
    const createTests = getTestGenerator(gridsManager, findSnapshotter);

    beforeEach(() => {
        gridsManager.reset();
    });

    afterEach(() => {
        gridsManager.reset();
    });

    const gridOptions = rowModelGridOptions.csrm;
    describe('with rowModelType=clientSide - correct values are displayed - autoColDef inner renderer', () => {
        // Find doesn't support groupRows, so exclude it
        const concerns = getTestConcerns_correctValue(gridOptions, false);
        // Without a column valueFormatter; the cases with one are in the -col-value-formatter sibling.
        const [withoutFormatter] = concerns.find((concern) => concern.property === 'colDef[1].valueFormatter')!.values;
        createTests(
            withValues(concerns, 'colDef[1].valueFormatter', [withoutFormatter]),
            getGridOptions_correctValue_innerRenderer(gridOptions)
        );
    });
});
